// Piped into node inside the lsp-proxy container by the image check: opens a C++ file through the proxy and asks for suggestions.
import WebSocket from 'ws';

const uri = 'file:///workspace/main.cpp';
const text = '#include <vector>\nint main() {\n  std::vector<int> v;\n  v.\n}\n';
const ws = new WebSocket(`ws://127.0.0.1:${process.env.PORT || 3030}`);
let asked = false;
const send = (message) => ws.send(JSON.stringify({ jsonrpc: '2.0', ...message }));

const timeout = setTimeout(() => {
  console.error('No suggestions from clangd in time');
  process.exit(1);
}, 60_000);

ws.on('error', (error) => {
  console.error(`Connection failed: ${error.message}`);
  process.exit(1);
});
ws.on('open', () => {
  send({
    id: 1,
    method: 'initialize',
    params: { processId: null, rootUri: null, capabilities: {} },
  });
});
ws.on('message', (data) => {
  const message = JSON.parse(data.toString());
  if (message.id === 1) {
    send({ method: 'initialized', params: {} });
    send({
      method: 'textDocument/didOpen',
      params: { textDocument: { uri, languageId: 'cpp', version: 1, text } },
    });
  } else if (message.method === 'textDocument/publishDiagnostics' && !asked) {
    // Before the file is parsed for the first time, clangd only suggests words from the file
    asked = true;
    send({
      id: 2,
      method: 'textDocument/completion',
      params: { textDocument: { uri }, position: { line: 3, character: 4 } },
    });
  } else if (message.id === 2) {
    const items = message.result?.items ?? [];
    if (!items.some((item) => item.label.includes('push_back'))) {
      console.error(`push_back is not among the ${items.length} suggestions`);
      process.exit(1);
    }
    console.log(`Works: clangd suggests push_back (${items.length} suggestions)`);
    clearTimeout(timeout);
    ws.close();
  }
});
