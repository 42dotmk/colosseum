type JsonRpcOutgoing =
  | { jsonrpc: '2.0'; id: number; method: string; params?: unknown }
  | { jsonrpc: '2.0'; method: string; params?: unknown };

type PendingRequest = { resolve: (v: unknown) => void; reject: (e: unknown) => void };

export type LspClientState = 'connecting' | 'proxy_connected' | 'ready' | 'closed' | 'error';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export class LspClient {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, PendingRequest>();
  private notificationHandlers = new Map<string, ((params: unknown) => void)[]>();
  private queue: JsonRpcOutgoing[] = [];
  private _state: LspClientState = 'connecting';
  private _stateListeners: ((s: LspClientState) => void)[] = [];

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.onopen = () => {
      this._setState('proxy_connected');
      for (const msg of this.queue) {
        this._send(msg);
      }
      this.queue = [];
    };
    this.ws.onmessage = (e: MessageEvent<unknown>) => {
      if (typeof e.data === 'string') {
        this.handleMessage(e.data);
      }
    };
    this.ws.onerror = () => this._setState('error');
    this.ws.onclose = () => {
      this._setState('closed');
      for (const [, p] of this.pending) {
        p.reject(new Error('Connection closed'));
      }
      this.pending.clear();
    };
  }

  get state(): LspClientState {
    return this._state;
  }

  onStateChange(cb: (s: LspClientState) => void): void {
    this._stateListeners.push(cb);
  }

  waitForOpen(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    if (this.ws.readyState === WebSocket.CLOSING || this.ws.readyState === WebSocket.CLOSED) {
      return Promise.reject(new Error('WebSocket closed before open'));
    }

    return new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        this.ws.removeEventListener('open', onOpen);
        this.ws.removeEventListener('error', onError);
        this.ws.removeEventListener('close', onClose);
      };
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('WebSocket error'));
      };
      const onClose = () => {
        cleanup();
        reject(new Error('WebSocket closed before open'));
      };

      this.ws.addEventListener('open', onOpen, { once: true });
      this.ws.addEventListener('error', onError, { once: true });
      this.ws.addEventListener('close', onClose, { once: true });
    });
  }

  private _setState(s: LspClientState): void {
    this._state = s;
    for (const cb of this._stateListeners) {
      cb(s);
    }
  }

  markReady(): void {
    this._setState('ready');
  }

  request<T = unknown>(method: string, params?: unknown): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, {
        resolve: (value: unknown) => resolve(value as T),
        reject,
      });
      const msg: JsonRpcOutgoing = { jsonrpc: '2.0', id, method, params };
      if (this.ws.readyState === WebSocket.OPEN) {
        this._send(msg);
      } else {
        this.queue.push(msg);
      }
    });
  }

  notify(method: string, params?: unknown): void {
    const msg: JsonRpcOutgoing = { jsonrpc: '2.0', method, params };
    if (this.ws.readyState === WebSocket.OPEN) {
      this._send(msg);
    } else {
      this.queue.push(msg);
    }
  }

  onNotification(method: string, handler: (params: unknown) => void): void {
    const handlers = this.notificationHandlers.get(method) ?? [];
    handlers.push(handler);
    this.notificationHandlers.set(method, handlers);
  }

  dispose(): void {
    if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
      this.ws.close();
    }
  }

  private _send(msg: JsonRpcOutgoing): void {
    this.ws.send(JSON.stringify(msg));
  }

  private handleMessage(raw: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    if (!isRecord(parsed)) {
      return;
    }

    if (typeof parsed.id === 'number') {
      const pending = this.pending.get(parsed.id);
      if (pending) {
        this.pending.delete(parsed.id);
        if ('error' in parsed && parsed.error !== undefined) {
          pending.reject(parsed.error);
        } else {
          pending.resolve(parsed.result);
        }
      }
    } else if (typeof parsed.method === 'string') {
      const handlers = this.notificationHandlers.get(parsed.method) ?? [];
      for (const h of handlers) {
        try {
          h(parsed.params);
        } catch {
          /* ignore */
        }
      }
    }
  }
}
