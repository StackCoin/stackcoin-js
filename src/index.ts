// Client
export { Client } from "./client.js";
export type { ClientOptions } from "./client.js";

// Gateway
export { Gateway } from "./gateway.js";
export type { GatewayOptions, EventHandler } from "./gateway.js";

// Errors
export { StackCoinError, TooManyMissedEventsError } from "./errors.js";

// Types re-exported from generated schema (via client.ts)
export type {
  User,
  Transaction,
  Request,
  SendStkResponse,
  CreateRequestResponse,
  RequestActionResponse,
  DiscordGuild,
  TransferCompletedEvent,
  RequestCreatedEvent,
  RequestAcceptedEvent,
  RequestDeniedEvent,
  AnyEvent,
} from "./client.js";
