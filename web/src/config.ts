export const SENATUS_URL = import.meta.env.VITE_SENATUS_URL || 'http://localhost:1337';
export const REST_URL = `${SENATUS_URL}/api`;

// Development talks to the lsp-proxy on the developer's machine. The built app uses its own address,
// where the web server passes /lsp on to the lsp-proxy.
const sameOriginLspUrl = () =>
  `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/lsp`;

export const LSP_URL =
  import.meta.env.VITE_LSP_URL ||
  (import.meta.env.DEV ? 'ws://localhost:3030' : sameOriginLspUrl());
