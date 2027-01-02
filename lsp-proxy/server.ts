/**
 * Gives the code editor suggestions, errors while typing and information about what is under the mouse: every connection
 * gets a language server of its own. Those speak JSON-RPC with a Content-Length header on stdin and stdout, the browser
 * the same messages over a WebSocket.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { LANGUAGES, type LanguageServer } from './languages.ts';

type Message = {
  id?: number | string;
  method?: string;
  params?: any;
  result?: any;
  error?: unknown;
};

const PORT = Number(process.env.PORT) || 3030;
const IDLE_TIMEOUT_MS = Number(process.env.LSP_IDLE_TIMEOUT_MS) || 30 * 60_000;
const MAX_MESSAGE_BYTES = 1024 * 1024;
// Comma-separated origins (https://example.com) that may connect. Empty: any
const ALLOWED_ORIGINS = (process.env.LSP_ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const MAX_EDITORS_PER_USER = 3;

/** What the servers may use together, in MB: LSP_MEMORY, otherwise the limit of the container without a reserve. */
const getMemory = () => {
  if (Number(process.env.LSP_MEMORY)) return Number(process.env.LSP_MEMORY);
  try {
    const limit = Number(fs.readFileSync('/sys/fs/cgroup/memory.max', 'utf8'));
    return limit ? limit / 1024 / 1024 - 256 : Infinity;
  } catch {
    return Infinity;
  }
};
const MEMORY = getMemory();
let usedMemory = 0;
const editorsByUser = new Map<string, number>();

// A language server can run any program. The editor only needs these, and only for its own file
const ALLOWED_METHODS = new Set([
  'textDocument/didOpen',
  'textDocument/didChange',
  'textDocument/completion',
  'textDocument/hover',
  'textDocument/signatureHelp',
]);

const CAPABILITIES = {
  workspace: { configuration: true, workspaceFolders: true },
  textDocument: {
    synchronization: {},
    completion: {
      completionItem: { snippetSupport: true, documentationFormat: ['markdown', 'plaintext'] },
    },
    hover: { contentFormat: ['markdown', 'plaintext'] },
    signatureHelp: { signatureInformation: { documentationFormat: ['markdown', 'plaintext'] } },
    publishDiagnostics: {},
  },
};

/** Undefined for anything but a JSON object. */
const parseMessage = (text: string): Message | undefined => {
  try {
    const message = JSON.parse(text);
    return message && typeof message === 'object' ? message : undefined;
  } catch {
    return undefined;
  }
};

const isInstalled = ({ command: [name] }: LanguageServer) =>
  name.includes('/')
    ? fs.existsSync(name)
    : (process.env.PATH ?? '')
        .split(path.delimiter)
        .some((directory) => fs.existsSync(path.join(directory, name)));
const installed = Object.fromEntries(
  Object.entries(LANGUAGES).filter(([, language]) => isInstalled(language)),
);

const getLanguage = (request: http.IncomingMessage) => {
  const name = new URL(request.url ?? '/', 'http://localhost').searchParams.get('language') ?? '';
  return Object.hasOwn(installed, name) ? installed[name] : undefined;
};

/** Set by nginx, which asks Senatus who it is. Nobody is signed in during development. */
const getUser = (request: http.IncomingMessage) => String(request.headers['x-user-id'] ?? '');

/** Calls back with every message in the output of a language server, or once it writes something else. */
const readMessages = (
  stream: NodeJS.ReadableStream,
  onMessage: (message: Message) => void,
  onInvalid: () => void,
) => {
  // Bytes, not text: Content-Length counts bytes, and a chunk can end in the middle of a character
  let buffer: Buffer = Buffer.alloc(0);
  stream.on('data', (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      const start = buffer.indexOf('\r\n\r\n') + 4;
      if (start < 4) return;
      const length = Number(
        /Content-Length: *(\d+)/i.exec(buffer.toString('latin1', 0, start))?.[1],
      );
      if (buffer.length < start + length) return;
      const message = parseMessage(buffer.toString('utf8', start, start + length));
      if (!message) {
        stream.removeAllListeners('data');
        return onInvalid();
      }
      buffer = buffer.subarray(start + length);
      onMessage(message);
    }
  });
};

const connect = (ws: WebSocket, language: LanguageServer, user: string) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'editor-'));
  const temporary = path.join(directory, 'tmp');
  const project = path.join(directory, 'solution');
  const uri = pathToFileURL(path.join(project, language.file)).href;
  fs.mkdirSync(temporary);
  fs.mkdirSync(project);
  for (const [name, text] of Object.entries({ ...language.project, [language.file]: '' })) {
    fs.writeFileSync(path.join(project, name), text);
  }

  const [command, ...args] = language.command;
  const server = spawn(command.includes('/') ? path.resolve(command) : command, args, {
    cwd: project,
    // The servers share what they remember about the standard library
    env: { ...process.env, HOME: path.join(os.tmpdir(), 'home'), TMPDIR: temporary },
    stdio: ['pipe', 'pipe', 'ignore'],
    // A group of its own, to also stop the programs it starts
    detached: true,
  });
  usedMemory += language.memory;
  editorsByUser.set(user, (editorsByUser.get(user) ?? 0) + 1);

  const send = (message: Message) => {
    const body = JSON.stringify({ jsonrpc: '2.0', ...message });
    return server.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  };

  /** The part of the settings a server asks for, such as `python.analysis`. */
  const getSettings = (section?: string) =>
    (section?.split('.') ?? []).reduce<any>((value, key) => value?.[key], language.settings) ??
    null;

  const onMessage = ({ id, method, params, result, error }: Message) => {
    if (method && id !== undefined) {
      const isSettings = method === 'workspace/configuration';
      send({
        id,
        result: isSettings ? params.items.map((i: any) => getSettings(i.section)) : null,
      });
    } else if (id === 'initialize') {
      send({ method: 'initialized', params: {} });
      const { completionProvider, signatureHelpProvider } = result?.capabilities ?? {};
      ws.send(
        JSON.stringify({
          method: 'ready',
          params: {
            uri,
            completionTriggers: completionProvider?.triggerCharacters,
            signatureTriggers: signatureHelpProvider?.triggerCharacters,
          },
        }),
      );
    } else if (method === 'textDocument/publishDiagnostics') {
      if (params.uri !== uri) return;
      const diagnostics = params.diagnostics.filter(
        ({ code }: { code?: unknown }) => !language.ignored?.includes(String(code)),
      );
      ws.send(JSON.stringify({ method, params: { diagnostics } }));
    } else if (id !== undefined) {
      ws.send(JSON.stringify({ id, result, error }));
    }
  };
  readMessages(server.stdout, onMessage, () => {
    console.error(`${command} wrote something that is not a message`);
    ws.close(1011);
  });

  send({
    id: 'initialize',
    method: 'initialize',
    params: {
      processId: null,
      rootUri: pathToFileURL(project).href,
      workspaceFolders: [{ uri: pathToFileURL(project).href, name: 'solution' }],
      initializationOptions: language.settings,
      capabilities: CAPABILITIES,
    },
  });

  // A forgotten tab must not keep a server
  const idleTimer = setTimeout(() => ws.close(1001, 'Idle'), IDLE_TIMEOUT_MS);

  ws.on('message', (data) => {
    idleTimer.refresh();
    const message = parseMessage(data.toString());
    if (!message) return ws.close(1007);
    const { id, method, params } = message;
    if (!method || !ALLOWED_METHODS.has(method) || params?.textDocument?.uri !== uri) {
      return ws.close(1008);
    }
    // Wait for a server that cannot keep up instead of collecting its messages in memory
    if (!send({ id: Number.isInteger(id) ? id : undefined, method, params })) {
      ws.pause();
      server.stdin.once('drain', () => ws.resume());
    }
  });

  ws.on('error', () => ws.terminate());
  ws.on('close', () => {
    clearTimeout(idleTimer);
    try {
      process.kill(-server.pid!, 'SIGKILL');
    } catch {
      // It has stopped already
    }
  });

  // Writing to a server that has just stopped
  server.stdin.on('error', () => ws.close(1011));
  // For example when the container has no processes left
  server.on('error', (error) => {
    console.error(`${command} did not start: ${error.message}`);
    ws.close(1011);
  });
  server.on('close', (code) => {
    if (code) console.error(`${command} stopped with code ${code}`);
    ws.close(1011);
    usedMemory -= language.memory;
    const editors = (editorsByUser.get(user) ?? 1) - 1;
    if (editors > 0) editorsByUser.set(user, editors);
    else editorsByUser.delete(user);
    fs.rm(directory, { recursive: true, force: true, maxRetries: 3 }, () => {});
  });
};

const server = http.createServer((_request, response) => response.end('OK\n'));
const sockets = new WebSocketServer({
  server,
  maxPayload: MAX_MESSAGE_BYTES,
  verifyClient: ({ origin, req }, done) => {
    const language = getLanguage(req);
    if (ALLOWED_ORIGINS.length > 0 && !ALLOWED_ORIGINS.includes(origin)) {
      done(false, 403);
    } else if (!language) {
      done(false, 404);
    } else if (getUser(req) && (editorsByUser.get(getUser(req)) ?? 0) >= MAX_EDITORS_PER_USER) {
      done(false, 429);
    } else if (usedMemory + language.memory > MEMORY) {
      console.error(`No memory left for ${language.command[0]}`);
      done(false, 503);
    } else {
      done(true);
    }
  },
});
sockets.on('connection', (ws, request) => {
  try {
    connect(ws, getLanguage(request)!, getUser(request));
  } catch (error) {
    // For example when /tmp is full
    console.error(error);
    ws.close(1011);
  }
});

fs.mkdirSync(path.join(os.tmpdir(), 'home'), { recursive: true });
const limit = MEMORY === Infinity ? 'no memory limit' : `${Math.round(MEMORY)} MB`;
server.listen(PORT, () =>
  console.log(`Listening on port ${PORT} for ${Object.keys(installed).join(', ')}, with ${limit}`),
);
