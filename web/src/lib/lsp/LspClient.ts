type Handlers = {
  /** A message that is not the answer to a request */
  onMessage: (method: string, params: unknown) => void;
  onClose: () => void;
};

type Incoming = { id?: number; method?: string; params?: unknown; result?: unknown };

/** Talks to one language server through `lsp-proxy`. */
export class LspClient {
  private readonly socket: WebSocket;
  private readonly pending = new Map<number, { resolve: (result: unknown) => void }>();
  private nextId = 1;

  constructor(url: string, protocols: string[], { onMessage, onClose }: Handlers) {
    this.socket = new WebSocket(url, protocols);
    this.socket.onmessage = ({ data }: MessageEvent<string>) => {
      const { id, method, params, result } = JSON.parse(data) as Incoming;
      if (method) {
        onMessage(method, params);
      } else if (id !== undefined) {
        this.pending.get(id)?.resolve(result);
        this.pending.delete(id);
      }
    };
    this.socket.onclose = () => {
      this.pending.forEach(({ resolve }) => resolve(null));
      this.pending.clear();
      onClose();
    };
  }

  /** Null when the server has no answer, or is gone. */
  request<T>(method: string, params: object): Promise<T | null> {
    if (this.socket.readyState !== WebSocket.OPEN) return Promise.resolve(null);
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.pending.set(id, { resolve: (result) => resolve((result ?? null) as T | null) });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  notify(method: string, params: object): void {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ method, params }));
    }
  }

  close(): void {
    this.socket.onclose = null;
    this.pending.forEach(({ resolve }) => resolve(null));
    this.socket.close();
  }
}
