# lsp-proxy

WebSocket ⇄ clangd bridge that gives the competition editor (`web/src/pages/CompetePage`) C++
IntelliSense.

```
browser Monaco  ──ws://localhost:3030──▶  lsp-proxy/server.ts  ──stdio──▶  clangd
```

Monaco speaks raw JSON-RPC over the socket; `clangd` speaks `Content-Length`-framed JSON-RPC on
stdin/stdout. This proxy adds and strips that framing, and gives every connection its own throwaway
workspace (temp dir with `compile_flags.txt`, a `bits/stdc++.h` shim, and a force-included
`prefix.h` with `using namespace std;`).

## Development: it is not in the development compose file

`npm run dev:infra` starts the database and RabbitMQ — **not this**. `lsp-proxy` runs
on the host, in its own terminal, exactly like `executioner`. If nothing is listening on `3030`,
the editor shows a red **LSP error** badge within a second (see `web/src/lib/lsp/LspClient.ts`:
a refused socket fires `error`/`close`, which `RightPanel` renders as `LSP error`).

## Requirements

- Node 26
- `clangd` on `PATH` (Windows: `winget install LLVM.LLVM` or `scoop install llvm`; Debian/Ubuntu:
  `sudo apt install clangd`; macOS: `brew install llvm`)
- Optional but recommended on Windows: a GCC on `PATH` (`MinGW`, `msys2`). clangd cannot see
  MinGW's C++ standard library headers on its own; the proxy probes `g++ -E -v` for the include
  search list and forwards it as `-isystem` flags. Without it, `<vector>` and friends do not
  resolve.

## Run

```bash
npm install
npm start        # tsx server.ts
npm run dev      # tsx watch server.ts
```

The development server of `web` connects to `ws://localhost:3030`, so start the proxy on the same
machine as the browser. `PORT` changes the port; set `VITE_LSP_URL` for `web` to match.

## Production

The image `ghcr.io/42dotmk/colosseum-lsp-proxy` (`Dockerfile`, with clangd and g++) is the service
`lsp-proxy` in `docker-compose.yml`. The built web app connects to `/lsp` on its own address, and
its nginx passes that on to `lsp-proxy:3030`, so the proxy needs no public port or address of its
own. `VITE_LSP_URL` at build time of `web` points the app somewhere else.

Anyone who can open the site can open a connection, and each one starts a clangd. Limit it:

| Variable                | Default        | Meaning                                                       |
| ----------------------- | -------------- | ------------------------------------------------------------- |
| `PORT`                  | `3030`         | Port to listen on                                             |
| `LSP_ALLOWED_ORIGINS`   | empty (any)    | Comma-separated origins that may connect                      |
| `LSP_MAX_CONNECTIONS`   | `0` (no limit) | Connections at once; more get a 503. The compose file sets 20 |
| `LSP_IDLE_TIMEOUT_MS`   | `0` (never)    | Close a connection that sent nothing for this long            |
| `LSP_MAX_MESSAGE_BYTES` | `1048576`      | Largest message from the editor                               |

The compose file also limits the memory of the container to 2 GB (`LSP_MEMORY_LIMIT`), so that suggestions cannot take
it from the rest of the server. 20 editors with a small file used about 900 MB together; raise it along with
`LSP_MAX_CONNECTIONS`. It is on a network of its own, without access to the internet, the database or the queue.

The limit of connections is for everyone together, not per visitor: participants in one room often share an address.

## Verify

```bash
curl http://localhost:3030     # → clangd LSP proxy running
```

The startup log tells you what it resolved, which is the usual source of "completions are empty":

```
[lsp-proxy] Using clangd: C:\Program Files\LLVM\bin\clangd.exe
[lsp-proxy] Using C++ stdlib: x86_64-w64-mingw32 (7 include paths)
[lsp-proxy] Listening on http://localhost:3030
```

`Using C++ stdlib` is absent when no GCC was found — install one (above). For a functional check
without a browser, drive the socket directly: send `initialize`, `initialized`,
`textDocument/didOpen` (`file:///workspace/main.cpp`) and `textDocument/completion`; a healthy
proxy answers `initialize`, pushes `publishDiagnostics`, and returns member completions for a
trailing `v.` on a `vector<int>`.

## Troubleshooting

| Symptom                                        | Cause                                                                                                       |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Red **LSP error** badge                        | Nothing listening on `3030` — start the proxy. Badge does not retry; reload + toggle.                       |
| Proxy exits on startup with "clangd not found" | `clangd` not on `PATH` and not in the hard-coded Windows candidate list.                                    |
| Completions empty, no stdlib headers           | No GCC toolchain found → no `-isystem` flags.                                                               |
| Works after reload but dies later              | Started as a child of another process (agent shell, IDE task) that exited; run it in a terminal of its own. |
