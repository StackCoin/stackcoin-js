import createClient, { type Client as FetchClient } from "openapi-fetch";
import type { paths, components } from "./schema.js";
import { StackCoinError } from "./errors.js";

// ── Type aliases for consumers ──────────────────────────────────────────────

export type User = components["schemas"]["UserResponse"];
export type Transaction = components["schemas"]["Transaction"];
export type Request = components["schemas"]["Request"];
export type SendStkResponse = components["schemas"]["SendStkResponse"];
export type CreateRequestResponse =
  components["schemas"]["CreateRequestResponse"];
export type RequestActionResponse =
  components["schemas"]["RequestActionResponse"];
export type DiscordGuild = components["schemas"]["DiscordGuild"];
export type TransferCompletedEvent =
  components["schemas"]["TransferCompletedEvent"];
export type RequestCreatedEvent =
  components["schemas"]["RequestCreatedEvent"];
export type RequestAcceptedEvent =
  components["schemas"]["RequestAcceptedEvent"];
export type RequestDeniedEvent = components["schemas"]["RequestDeniedEvent"];
export type AnyEvent =
  | TransferCompletedEvent
  | RequestCreatedEvent
  | RequestAcceptedEvent
  | RequestDeniedEvent;

// ── Options ─────────────────────────────────────────────────────────────────

export interface ClientOptions {
  token: string;
  baseUrl?: string;
  timeout?: number;
}

// ── Client ──────────────────────────────────────────────────────────────────

export class Client {
  private api: FetchClient<paths>;
  private timeout: number | undefined;

  constructor(opts: ClientOptions) {
    this.api = createClient<paths>({
      baseUrl: opts.baseUrl ?? "https://stackcoin.world",
      headers: {
        Authorization: `Bearer ${opts.token}`,
      },
    });
    this.timeout = opts.timeout;
  }

  // ── Users ───────────────────────────────────────────────────────────────

  async getMe(): Promise<User> {
    const { data, error, response } = await this.api.GET("/api/user/me");
    if (error) throw toStackCoinError(response, error);
    return data;
  }

  async getUser(userId: number): Promise<User> {
    const { data, error, response } = await this.api.GET(
      "/api/user/{user_id}",
      { params: { path: { user_id: userId } } },
    );
    if (error) throw toStackCoinError(response, error);
    return data;
  }

  async getUsers(
    opts?: { discordId?: string },
  ): Promise<components["schemas"]["User"][]> {
    const { data, error, response } = await this.api.GET("/api/users", {
      params: { query: { discord_id: opts?.discordId } },
    });
    if (error) throw toStackCoinError(response, error);
    return data.users ?? [];
  }

  // ── Transfers ───────────────────────────────────────────────────────────

  async send(
    toUserId: number,
    amount: number,
    opts?: { label?: string; idempotencyKey?: string },
  ): Promise<SendStkResponse> {
    const { data, error, response } = await this.api.POST(
      "/api/user/{user_id}/send",
      {
        params: { path: { user_id: toUserId } },
        headers: opts?.idempotencyKey
          ? { "Idempotency-Key": opts.idempotencyKey }
          : undefined,
        body: { amount, label: opts?.label },
      },
    );
    if (error) throw toStackCoinError(response, error);
    return data;
  }

  // ── Requests ────────────────────────────────────────────────────────────

  async createRequest(
    toUserId: number,
    amount: number,
    opts?: { label?: string; idempotencyKey?: string },
  ): Promise<CreateRequestResponse> {
    const { data, error, response } = await this.api.POST(
      "/api/user/{user_id}/request",
      {
        params: { path: { user_id: toUserId } },
        headers: opts?.idempotencyKey
          ? { "Idempotency-Key": opts.idempotencyKey }
          : undefined,
        body: { amount, label: opts?.label },
      },
    );
    if (error) throw toStackCoinError(response, error);
    return data;
  }

  async getRequest(
    requestId: number,
  ): Promise<components["schemas"]["RequestResponse"]> {
    const { data, error, response } = await this.api.GET(
      "/api/request/{request_id}",
      { params: { path: { request_id: requestId } } },
    );
    if (error) throw toStackCoinError(response, error);
    return data;
  }

  async getRequests(
    opts?: { status?: string },
  ): Promise<components["schemas"]["Request"][]> {
    const { data, error, response } = await this.api.GET("/api/requests", {
      params: { query: { status: opts?.status } },
    });
    if (error) throw toStackCoinError(response, error);
    return data.requests ?? [];
  }

  async acceptRequest(requestId: number): Promise<RequestActionResponse> {
    const { data, error, response } = await this.api.POST(
      "/api/requests/{request_id}/accept",
      { params: { path: { request_id: requestId } } },
    );
    if (error) throw toStackCoinError(response, error);
    return data;
  }

  async denyRequest(requestId: number): Promise<RequestActionResponse> {
    const { data, error, response } = await this.api.POST(
      "/api/requests/{request_id}/deny",
      { params: { path: { request_id: requestId } } },
    );
    if (error) throw toStackCoinError(response, error);
    return data;
  }

  // ── Transactions ────────────────────────────────────────────────────────

  async getTransaction(
    transactionId: number,
  ): Promise<components["schemas"]["TransactionResponse"]> {
    const { data, error, response } = await this.api.GET(
      "/api/transaction/{transaction_id}",
      { params: { path: { transaction_id: transactionId } } },
    );
    if (error) throw toStackCoinError(response, error);
    return data;
  }

  async getTransactions(): Promise<components["schemas"]["Transaction"][]> {
    const { data, error, response } = await this.api.GET("/api/transactions");
    if (error) throw toStackCoinError(response, error);
    return data.transactions ?? [];
  }

  // ── Events ──────────────────────────────────────────────────────────────

  async getEvents(sinceId: number = 0): Promise<AnyEvent[]> {
    const allEvents: AnyEvent[] = [];
    let cursor = sinceId;

    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { data, error, response } = await this.api.GET("/api/events", {
        params: { query: { since_id: cursor } },
      });
      if (error) throw toStackCoinError(response, error);

      for (const event of data.events) {
        allEvents.push(event);
      }

      if (!data.has_more) break;

      // advance cursor to the last event id in this page
      const lastEvent = data.events[data.events.length - 1];
      if (lastEvent) {
        cursor = lastEvent.id;
      } else {
        break;
      }
    }

    return allEvents;
  }

  // ── Discord ─────────────────────────────────────────────────────────────

  async getDiscordBotId(): Promise<string> {
    const { data, error, response } = await this.api.GET("/api/discord/bot");
    if (error) throw toStackCoinError(response, error);
    return data.discord_id;
  }

  async getDiscordGuilds(): Promise<components["schemas"]["DiscordGuild"][]> {
    const { data, error, response } = await this.api.GET(
      "/api/discord/guilds",
    );
    if (error) throw toStackCoinError(response, error);
    return data.guilds ?? [];
  }

  async getDiscordGuild(
    snowflake: string,
  ): Promise<components["schemas"]["DiscordGuildResponse"]> {
    const { data, error, response } = await this.api.GET(
      "/api/discord/guild/{snowflake}",
      { params: { path: { snowflake } } },
    );
    if (error) throw toStackCoinError(response, error);
    return data;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function toStackCoinError(
  response: { status: number },
  error: { error: string },
): StackCoinError {
  return new StackCoinError(response.status, error.error);
}
