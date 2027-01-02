// Piped into node inside the lsp-proxy container by the image check. In every language: a right program has no errors, the
// place marked with @ gets suggestions, and an unknown name there is an error.
// `node --input-type=module - python,go < check.js` checks only those
const PROGRAMS = {
  c: [
    '#include <stdio.h>\nint main(void) {\n    bool right = true;\n    prin@tf("%d", right);\n}\n',
    'printf',
  ],
  cpp: [
    '#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n    vector<int> v{2, 1};\n    ranges::sort(v);\n    v.@size();\n}\n',
    'push_back',
  ],
  csharp: [
    'class Program\n{\n    static void Main()\n    {\n        var v = new List<int> { 2, 1 };\n        v.@Sort();\n        Console.WriteLine(v.Sum());\n    }\n}\n',
    'Add',
  ],
  go: [
    'package main\n\nimport (\n\t"fmt"\n\t"strings"\n)\n\nfunc main() {\n\tfmt.Println(strings.@ToUpper("a"))\n}\n',
    'Split',
  ],
  java: [
    'import java.util.*;\n\npublic class Solution {\n    public static void main(String[] args) {\n        List<Integer> v = new ArrayList<>();\n        v.@add(1);\n    }\n}\n',
    'addAll',
  ],
  python: ['import math\n\nv = [2, 1]\nv.@sort()\nprint(math.sqrt(v[0]))\n', 'append'],
  rust: [
    'use std::collections::HashMap;\n\nfn main() {\n    let mut m: HashMap<String, i32> = HashMap::new();\n    m.@insert(String::from("a"), 1);\n    let total: i32 = m.values().sum();\n    println!("{} {}", total, m.len());\n}\n',
    'remove',
  ],
  zig: [
    'const std = @import("std");\n\npub fn main() !void {\n    std.debug.@print("{d}\\n", .{1});\n}\n',
    'assert',
  ],
};

const check = (language, [marked, expected]) =>
  new Promise((resolve, reject) => {
    const started = Date.now();
    const at = marked.lastIndexOf('@');
    const text = marked.slice(0, at) + marked.slice(at + 1);
    // Pyright and zls only complain about the syntax here
    const isTyped = !['python', 'zig'].includes(language);
    const broken = isTyped ? `${text.slice(0, at)}unknown${text.slice(at)}` : `${text}\n)`;
    const before = marked.slice(0, at).split('\n');
    const position = { line: before.length - 1, character: before.at(-1).length };
    const ws = new WebSocket(
      `ws://127.0.0.1:${process.env.PORT || 3030}/?language=${encodeURIComponent(language)}`,
      { headers: { Origin: process.env.LSP_ALLOWED_ORIGINS?.split(',')[0] ?? '' } },
    );
    const fail = (reason) => {
      clearTimeout(timeout);
      ws.close();
      reject(new Error(`${language}: ${reason}`));
    };
    let step = 'the start';
    const timeout = setTimeout(() => fail(`waited too long for ${step}`), 60_000);
    const send = (message) => ws.send(JSON.stringify(message));
    let uri;
    let id = 0;
    let errors = [];
    const ask = () =>
      send({
        id: ++id,
        method: 'textDocument/completion',
        params: { textDocument: { uri }, position },
      });

    ws.onclose = () => fail('the connection was closed');
    ws.onerror = () => fail('the connection failed');
    ws.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.method === 'ready') {
        uri = message.params.uri;
        send({
          method: 'textDocument/didOpen',
          params: { textDocument: { uri, languageId: language, version: 1, text } },
        });
        step = 'suggestions';
        ask();
      } else if (message.method === 'textDocument/publishDiagnostics') {
        errors = message.params.diagnostics.filter(({ severity }) => severity === 1);
        if (step === 'an error' && errors.length > 0) {
          clearTimeout(timeout);
          ws.onclose = null;
          ws.close();
          resolve();
        }
      } else if (message.id === id && step === 'suggestions') {
        const items = message.result?.items ?? message.result ?? [];
        // A server that still reads the standard library has none yet
        if (!items.some(({ label }) => label.trim().replace('•', '').startsWith(expected))) {
          setTimeout(ask, 300);
          return;
        }
        console.log(`${language}: suggestions after ${Date.now() - started} ms`);
        step = 'the end of a right program';
        setTimeout(() => {
          if (errors.length > 0) {
            fail(`reports an error in a right program: ${errors[0].message}`);
            return;
          }
          step = 'an error';
          send({
            method: 'textDocument/didChange',
            params: { textDocument: { uri, version: 2 }, contentChanges: [{ text: broken }] },
          });
        }, 3_000);
      }
    };
  });

const only = process.argv[2]?.split(',');
let failed = false;
for (const [language, program] of Object.entries(PROGRAMS)) {
  if (only && !only.includes(language)) continue;
  try {
    await check(language, program);
  } catch (error) {
    failed = true;
    console.error(error.message);
  }
}
process.exit(failed ? 1 : 0);
