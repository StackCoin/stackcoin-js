// Minimal global types for Node 21+ (available at runtime without DOM lib)
/* eslint-disable no-var */
declare function setTimeout(cb: () => void, ms: number): number;
declare function clearTimeout(id: number): void;
declare function setInterval(cb: () => void, ms: number): number;
declare function clearInterval(id: number): void;
declare const console: {
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
};

declare const WebSocket: {
  new (url: string): WebSocket;
  readonly OPEN: number;
};

interface WebSocket {
  readonly readyState: number;
  onopen: ((event: unknown) => void) | null;
  onclose: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  send(data: string): void;
  close(): void;
  addEventListener(type: string, listener: (event: MessageEvent) => void): void;
  removeEventListener(
    type: string,
    listener: (event: MessageEvent) => void,
  ): void;
}

interface MessageEvent {
  data: unknown;
}

import type { AnyEvent } from "./client.js";
import type { Client } from "./client.js";
import { TooManyMissedEventsError } from "./errors.js";

export type EventHandler = (event: AnyEvent) => void | Promise<void>;

export interface GatewayOptions {
  token: string;
  wsUrl?: string;
  client?: Client;
  lastEventId?: number;
  onEventId?: (id: number) => void;
}

export class Gateway {
  private wsUrl: string;
  private token: string;
  private client: Client | undefined;
  private handlers: Map<string, EventHandler[]> = new Map();
  private _lastEventId: number | undefined;
  private onEventId: ((id: number) => void) | undefined;
  private ws: WebSocket | null = null;
  private running = false;
  private refCounter = 0;
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;

  constructor(options: GatewayOptions) {
    this.wsUrl = (options.wsUrl ?? "wss://stackcoin.world/ws").replace(
      /\/$/,
      "",
    );
    this.token = options.token;
    this.client = options.client;
    this._lastEventId = options.lastEventId;
    this.onEventId = options.onEventId;
  }

  get lastEventId(): number | undefined {
    return this._lastEventId;
  }

  on(eventType: string, handler: EventHandler): this {
    const existing = this.handlers.get(eventType) ?? [];
    existing.push(handler);
    this.handlers.set(eventType, existing);
    return this;
  }

  async connect(): Promise<void> {
    this.running = true;

    while (this.running) {
      try {
        await this.connectOnce();
      } catch (err) {
        if (err instanceof TooManyMissedEventsError) {
          if (!this.client) throw err;
          await this.catchUpViaRest();
          // Loop back to reconnect with updated cursor
        } else if (this.running) {
          console.warn(
            `Gateway connection lost: ${err}. Reconnecting in 5s...`,
          );
          await this.sleep(5000);
        }
      }
    }
  }

  stop(): void {
    this.running = false;
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  private connectOnce(): Promise<void> {
    return new Promise((resolve, reject) => {
      const url = `${this.wsUrl}?token=${this.token}&vsn=2.0.0`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.joinChannel(ws)
          .then(() => {
            this.startHeartbeat(ws);
          })
          .catch((err) => {
            ws.close();
            reject(err);
          });
      };

      ws.onmessage = (event: MessageEvent) => {
        const msg = JSON.parse(String(event.data));
        this.handleMessage(msg);
      };

      ws.onclose = () => {
        if (this.heartbeatInterval) {
          clearInterval(this.heartbeatInterval);
          this.heartbeatInterval = null;
        }
        resolve(); // Resolve to trigger reconnect loop
      };

      ws.onerror = (err) => {
        reject(err);
      };
    });
  }

  private joinChannel(ws: WebSocket): Promise<void> {
    this.refCounter++;
    const joinPayload: Record<string, unknown> = {};
    if (this._lastEventId !== undefined) {
      joinPayload.last_event_id = this._lastEventId;
    }

    const joinMsg = JSON.stringify([
      null,
      String(this.refCounter),
      "user:self",
      "phx_join",
      joinPayload,
    ]);
    ws.send(joinMsg);

    // Wait for join reply
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        ws.removeEventListener("message", handler);
        reject(new Error("Timed out waiting for join reply"));
      }, 10_000);

      const handler = (event: MessageEvent) => {
        clearTimeout(timeout);
        ws.removeEventListener("message", handler);
        const reply = JSON.parse(String(event.data)) as unknown[];

        if (
          reply[3] === "phx_reply" &&
          (reply[4] as Record<string, unknown>)?.status === "ok"
        ) {
          resolve();
          return;
        }

        const response = (reply[4] as Record<string, unknown>)
          ?.response as Record<string, unknown> | undefined;
        if (response?.reason === "too_many_missed_events") {
          reject(
            new TooManyMissedEventsError(
              (response.missed_count as number) ?? 0,
              (response.replay_limit as number) ?? 0,
              (response.message as string) ?? "Too many missed events",
            ),
          );
          return;
        }

        reject(new Error(`Failed to join channel: ${JSON.stringify(reply)}`));
      };

      ws.addEventListener("message", handler);
    });
  }

  private startHeartbeat(ws: WebSocket): void {
    this.heartbeatInterval = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        this.refCounter++;
        const hb = JSON.stringify([
          null,
          String(this.refCounter),
          "phoenix",
          "heartbeat",
          {},
        ]);
        ws.send(hb);
      }
    }, 30_000);
  }

  private handleMessage(msg: unknown[]): void {
    if (!Array.isArray(msg) || msg.length < 5) return;
    const eventName = msg[3];
    const payload = msg[4];

    if (eventName === "event") {
      this.dispatchEvent(payload as AnyEvent);
    }
  }

  private async dispatchEvent(event: AnyEvent): Promise<void> {
    if (this._lastEventId === undefined || event.id > this._lastEventId) {
      this._lastEventId = event.id;
    }

    const handlers = this.handlers.get(event.type) ?? [];
    for (const handler of handlers) {
      try {
        await handler(event);
      } catch (err) {
        console.error(
          `Error in ${event.type} handler for event ${event.id}:`,
          err,
        );
      }
    }

    if (event.id > 0 && this.onEventId) {
      try {
        this.onEventId(event.id);
      } catch (err) {
        console.error(
          `Error in onEventId callback for event ${event.id}:`,
          err,
        );
      }
    }
  }

  private async catchUpViaRest(): Promise<void> {
    if (!this.client) {
      throw new Error("Cannot catch up via REST without a client");
    }
    const events = await this.client.getEvents(this._lastEventId ?? 0);
    for (const event of events) {
      await this.dispatchEvent(event);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
