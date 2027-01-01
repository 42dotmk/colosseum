/**
 * LSP Proxy Server
 * Bridges Monaco Editor (via WebSocket) <-> clangd (via stdin/stdout)
 *
 * Protocol detail:
 *   - LSP uses Content-Length framing over stdio
 *   - Over WebSocket we send/receive raw JSON (no framing)
 *   - This proxy adds/strips the Content-Length headers
 *
 * Requires clangd to be installed and on PATH.
 * Install: sudo apt install clangd  |  brew install llvm
 */

import { WebSocketServer, WebSocket } from 'ws';
import { spawn, execSync, spawnSync, type ChildProcessWithoutNullStreams } from 'child_process';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';

// Common Windows paths where clangd might be installed
const CLANGD_CANDIDATES = [
  'clangd',
  'C:\\Program Files\\LLVM\\bin\\clangd.exe',
  'C:\\Program Files (x86)\\LLVM\\bin\\clangd.exe',
  path.join(os.homedir(), 'scoop', 'apps', 'llvm', 'current', 'bin', 'clangd.exe'),
];

function findClangd(): string {
  for (const candidate of CLANGD_CANDIDATES) {
    try {
      execSync(`"${candidate}" --version`, { stdio: 'ignore' });
      return candidate;
    } catch {
      /* try next */
    }
  }
  throw new Error(
    'clangd not found. Install LLVM:\n' +
      '  winget install LLVM.LLVM\n' +
      '  -- or --\n' +
      '  scoop install llvm\n' +
      '  -- or download from: https://github.com/llvm/llvm-project/releases',
  );
}

const GCC_CANDIDATES = [
  'g++',
  'C:\\MinGW\\bin\\g++.exe',
  'C:\\msys64\\mingw64\\bin\\g++.exe',
  'C:\\msys64\\ucrt64\\bin\\g++.exe',
  '/usr/bin/g++',
  '/usr/local/bin/g++',
];

type GccToolchain = { target: string; includes: string[] };

function findGccToolchain(): GccToolchain | null {
  for (const candidate of GCC_CANDIDATES) {
    try {
      const target = spawnSync(candidate, ['-dumpmachine'], { encoding: 'utf8' });
      if (target.status !== 0) continue;
      const probe = spawnSync(
        candidate,
        ['-E', '-v', '-x', 'c++', process.platform === 'win32' ? 'NUL' : '/dev/null'],
        { encoding: 'utf8' },
      );
      const output = `${probe.stdout ?? ''}\n${probe.stderr ?? ''}`;
      const start = output.indexOf('#include <...> search starts here:');
      const end = output.indexOf('End of search list.');
      if (start === -1 || end === -1) continue;
      const includes = output
        .slice(start + '#include <...> search starts here:'.length, end)
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith('('));
      if (includes.length === 0) continue;
      return { target: (target.stdout ?? '').trim(), includes };
    } catch {
      /* try next */
    }
  }
  return null;
}

const gccToolchain = findGccToolchain();

let clangdExe: string;
try {
  clangdExe = findClangd();
  console.log(`[lsp-proxy] Using clangd: ${clangdExe}`);
  if (gccToolchain) {
    console.log(
      `[lsp-proxy] Using C++ stdlib: ${gccToolchain.target} (${gccToolchain.includes.length} include paths)`,
    );
  }
} catch (err) {
  console.error('[lsp-proxy]', (err as Error).message);
  process.exit(1);
}

const PORT = Number(process.env.PORT) || 3030;
// Reachable from this computer only, unless it runs in its container
const HOST = process.env.HOST || '127.0.0.1';
// Limits for a proxy that strangers can reach. The defaults suit a developer's machine.
const MAX_CONNECTIONS = Number(process.env.LSP_MAX_CONNECTIONS) || 0; // 0: no limit
const IDLE_TIMEOUT_MS = Number(process.env.LSP_IDLE_TIMEOUT_MS) || 0; // 0: never
const MAX_MESSAGE_BYTES = Number(process.env.LSP_MAX_MESSAGE_BYTES) || 1024 * 1024;
// Comma-separated origins (https://example.com) that may connect. Empty: any origin, but on a developer's machine only
// pages from that machine. Otherwise every website the developer opens could read files through clangd.
const ALLOWED_ORIGINS = (process.env.LSP_ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const isAllowedOrigin = (origin?: string) => {
  if (ALLOWED_ORIGINS.length > 0) return ALLOWED_ORIGINS.includes(origin ?? '');
  // Only browsers send an origin
  return (
    HOST !== '127.0.0.1' || !origin || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  );
};

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('clangd LSP proxy running\n');
});

const wss = new WebSocketServer({
  server,
  maxPayload: MAX_MESSAGE_BYTES,
  verifyClient: ({ origin }, done) => {
    if (!isAllowedOrigin(origin)) {
      done(false, 403, 'Origin not allowed');
    } else if (MAX_CONNECTIONS > 0 && wss.clients.size >= MAX_CONNECTIONS) {
      done(false, 503, 'Too many connections');
    } else {
      done(true);
    }
  },
});

// Keep the proxy alive — log unhandled errors instead of crashing
process.on('uncaughtException', (err) => {
  console.error('[lsp-proxy] Uncaught exception:', err.message);
});
process.on('unhandledRejection', (reason) => {
  console.error('[lsp-proxy] Unhandled rejection:', reason);
});

console.log(`[lsp-proxy] Starting WebSocket server on ws://localhost:${PORT}`);

wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
  const clientIp = req.socket.remoteAddress;
  console.log(`[lsp-proxy] Client connected from ${clientIp}`);

  // Create a temp workspace directory with compile_flags.txt and bits/stdc++.h shim
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clangd-'));

  // compile_flags.txt — add -I. so the local bits/stdc++.h shim is found
  const compileFlags = ['-std=c++17', '-Wall', '-I.', '-include', path.join(workDir, 'prefix.h')];

  if (gccToolchain) {
    compileFlags.push(`--target=${gccToolchain.target}`);
    for (const includePath of gccToolchain.includes) {
      compileFlags.push('-isystem', includePath);
    }
  } else {
    compileFlags.push('-I/usr/include', '-I/usr/local/include');
  }

  fs.writeFileSync(path.join(workDir, 'compile_flags.txt'), compileFlags.join('\n'));

  // Provide a bits/stdc++.h shim — GCC-only header used heavily in competitive programming
  const bitsDir = path.join(workDir, 'bits');
  fs.mkdirSync(bitsDir);
  fs.writeFileSync(
    path.join(bitsDir, 'stdc++.h'),
    [
      '// bits/stdc++.h shim for clangd (competitive programming convenience header)',
      '#pragma once',
      '#include <algorithm>',
      '#include <array>',
      '#include <bitset>',
      '#include <cassert>',
      '#include <cctype>',
      '#include <climits>',
      '#include <cmath>',
      '#include <complex>',
      '#include <cstdio>',
      '#include <cstdlib>',
      '#include <cstring>',
      '#include <ctime>',
      '#include <deque>',
      '#include <fstream>',
      '#include <functional>',
      '#include <iomanip>',
      '#include <iostream>',
      '#include <iterator>',
      '#include <limits>',
      '#include <list>',
      '#include <map>',
      '#include <memory>',
      '#include <numeric>',
      '#include <optional>',
      '#include <queue>',
      '#include <random>',
      '#include <regex>',
      '#include <set>',
      '#include <sstream>',
      '#include <stack>',
      '#include <stdexcept>',
      '#include <string>',
      '#include <string_view>',
      '#include <tuple>',
      '#include <type_traits>',
      '#include <unordered_map>',
      '#include <unordered_set>',
      '#include <utility>',
      '#include <variant>',
      '#include <vector>',
    ].join('\n'),
  );
  fs.writeFileSync(
    path.join(workDir, 'prefix.h'),
    ['#pragma once', '#include <bits/stdc++.h>', 'using namespace std;'].join('\n'),
  );
  console.log(`[lsp-proxy] Created workspace: ${workDir}`);

  // Spawn clangd
  let clangd: ChildProcessWithoutNullStreams;
  try {
    clangd = spawn(
      clangdExe,
      [
        // One small file per clangd: no index, few threads, and nothing left in /tmp when it is killed
        '--background-index=false',
        '-j=2',
        '--pch-storage=memory',
        '--clang-tidy=false',
        '--completion-style=detailed',
        '--function-arg-placeholders=true',
        `--compile-commands-dir=${workDir}`,
        '--log=error',
      ],
      {
        cwd: workDir,
      },
    );
  } catch (err) {
    console.error('[lsp-proxy] Failed to spawn clangd:', err);
    ws.close(1011, 'clangd not found');
    return;
  }

  console.log(`[lsp-proxy] Spawned clangd PID ${clangd.pid}`);

  // ------------------------------------------------------------------
  // clangd stdout -> WebSocket  (strip Content-Length framing)
  // ------------------------------------------------------------------
  // Bytes, not text: Content-Length counts bytes, and a chunk can end in the middle of a character
  let stdoutBuf: Buffer = Buffer.alloc(0);

  clangd.stdout.on('data', (chunk: Buffer) => {
    stdoutBuf = Buffer.concat([stdoutBuf, chunk]);

    while (true) {
      // Look for the header separator
      const headerEnd = stdoutBuf.indexOf('\r\n\r\n');
      if (headerEnd === -1) break;

      const headers = stdoutBuf.subarray(0, headerEnd).toString('utf8');
      const match = headers.match(/Content-Length:\s*(\d+)/i);
      if (!match) {
        // Malformed — drop everything up to and including the separator
        stdoutBuf = stdoutBuf.subarray(headerEnd + 4);
        break;
      }

      const contentLength = parseInt(match[1], 10);
      const bodyStart = headerEnd + 4;

      if (stdoutBuf.length < bodyStart + contentLength) break; // wait for more data

      const body = stdoutBuf.subarray(bodyStart, bodyStart + contentLength).toString('utf8');
      stdoutBuf = stdoutBuf.subarray(bodyStart + contentLength);

      if (ws.readyState === WebSocket.OPEN) {
        ws.send(body);
      }
    }
  });

  clangd.stderr.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8');
    // Suppress cosmetic IncludeCleaner noise for GCC-only headers
    if (!text.includes('IncludeCleaner')) {
      process.stderr.write(`[clangd] ${text}`);
    }
  });

  // ------------------------------------------------------------------
  // WebSocket -> clangd stdin  (add Content-Length framing)
  // ------------------------------------------------------------------
  // Closes connections that send nothing for a while, so a forgotten tab does not keep a clangd
  let idleTimer: NodeJS.Timeout | undefined;
  const restartIdleTimer = () => {
    if (IDLE_TIMEOUT_MS <= 0) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => ws.close(1001, 'Idle'), IDLE_TIMEOUT_MS);
  };
  restartIdleTimer();

  ws.on('message', (raw: Buffer | string) => {
    restartIdleTimer();
    const body = raw.toString('utf8');
    const header = `Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n`;
    // Wait for a clangd that cannot keep up instead of collecting its messages in memory
    if (!clangd.stdin.write(header + body)) {
      ws.pause();
      clangd.stdin.once('drain', () => ws.resume());
    }
  });

  // ------------------------------------------------------------------
  // Cleanup helpers
  // ------------------------------------------------------------------
  let cleaned = false;

  function cleanupWorkDir(attempt = 0) {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch (err: any) {
      if ((err.code === 'EPERM' || err.code === 'EBUSY') && attempt < 5) {
        // clangd holds file locks briefly after exit on Windows — retry
        setTimeout(() => cleanupWorkDir(attempt + 1), 300 * (attempt + 1));
      } else {
        console.warn(`[lsp-proxy] Could not clean up ${workDir}: ${err.message}`);
      }
    }
  }

  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    clearTimeout(idleTimer);
    console.log(`[lsp-proxy] Client disconnected, killing clangd PID ${clangd.pid}`);
    try {
      clangd.kill();
    } catch {
      /* already dead */
    }
    // Defer deletion so clangd can release file handles
    setTimeout(() => cleanupWorkDir(), 500);
  }

  ws.on('close', cleanup);

  ws.on('error', (err) => {
    console.error('[lsp-proxy] WebSocket error:', err.message);
  });

  // For example when the container has no processes left
  clangd.on('error', (err) => {
    console.error('[lsp-proxy] clangd failed:', err.message);
    ws.close(1011, 'clangd failed');
  });

  clangd.on('exit', (code, signal) => {
    console.log(`[lsp-proxy] clangd exited (code=${code}, signal=${signal})`);
    if (ws.readyState === WebSocket.OPEN) {
      ws.close();
    } else {
      // ws.close() will trigger cleanup; if already closed, clean up directly
      if (cleaned) return;
      setTimeout(() => cleanupWorkDir(), 500);
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log(`[lsp-proxy] Listening on http://localhost:${PORT}`);
  console.log(`[lsp-proxy] WebSocket endpoint: ws://localhost:${PORT}`);
});
