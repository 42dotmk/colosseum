# lsp-proxy

Suggestions, errors while typing and information on hover in the code editor, for C, C++, C#, Go, Java, Python, Rust and Zig.
JavaScript and TypeScript do not need it: their help is part of the editor. SQL has none.

```
editor ──WebSocket──▶ nginx of web (/lsp) ──▶ lsp-proxy ──stdin/stdout──▶ clangd, gopls, pyright, ...
```

Every open editor gets a language server of its own, with an empty folder that is deleted afterwards. It starts when the
participant clicks into the editor and stops after 30 minutes without typing. Without it, the editor works as usual.

It is a service of its own because language servers need a lot of memory and read code from strangers: the container has no
access to the internet, the database, the queue or Docker. Participants only reach the few requests the editor needs.

## Languages

`languages.ts` lists them: the command, the memory one editor needs, and the options that make it agree with the judge.
To add one, install its server in the `Dockerfile`, add it to `languages.ts`, `check.js` and `CODE_HELP_LANGUAGES` in
`web/src/lib/lsp/codeHelp.ts`. When the judge gets a new version of a language, check that Alpine has the same one.

| Language | Memory for each editor |
| -------- | ---------------------- |
| C, C++   | 125 MB                 |
| C#       | 200 MB                 |
| Go       | 320 MB                 |
| Java     | 550 MB                 |
| Python   | 110 MB                 |
| Rust     | 900 MB                 |
| Zig      | 110 MB                 |

## Settings

| Variable              | Default                                | Meaning                                                           |
| --------------------- | -------------------------------------- | ----------------------------------------------------------------- |
| `LSP_MEMORY`          | the limit of the container less 256 MB | MB for all editors together. Further editors get no help          |
| `LSP_ALLOWED_ORIGINS` | any                                    | Comma-separated addresses of websites that may connect            |
| `LSP_IDLE_TIMEOUT_MS` | 30 minutes                             | Stops the server of an editor in which nobody typed for this long |
| `PORT`                | `3030`                                 |                                                                   |

`LSP_MEMORY_LIMIT` in the compose file is the limit of the container (6 GB). Only signed-in participants can connect, each with
three editors at most: nginx asks Senatus who it is.

## Development

`npm run dev` in the root folder builds and starts it for the languages in `LANGUAGES`. This checks every language of a running
container:

```bash
docker compose -f docker-compose.q.yml exec -T lsp-proxy node --input-type=module - cpp < lsp-proxy/check.js
```
