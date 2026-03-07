import { Client, Gateway } from "../src/index.js";
import type {
  TransferCompletedEvent,
  RequestCreatedEvent,
  RequestAcceptedEvent,
  RequestDeniedEvent,
} from "../src/index.js";

async function main() {
  const token = process.env.STACKCOIN_BOT_TOKEN;
  if (!token) {
    console.error("Set STACKCOIN_BOT_TOKEN environment variable");
    process.exit(1);
  }

  const baseUrl = process.env.STACKCOIN_BASE_URL ?? "https://stackcoin.world";
  const wsUrl =
    process.env.STACKCOIN_WS_URL ??
    baseUrl.replace("https://", "wss://").replace("http://", "ws://") + "/ws";

  const client = new Client({ token, baseUrl });

  const me = await client.getMe();
  console.log(`Connected as ${me.username} (${me.balance} STK)`);

  // Create gateway with REST client for automatic catch-up
  const gateway = new Gateway({ token, wsUrl, client });

  gateway.on("transfer.completed", (event) => {
    const e = event as TransferCompletedEvent;
    if (e.data.role === "sender") {
      console.log(`Sent ${e.data.amount} STK to user #${e.data.to_id}`);
    } else {
      console.log(`Received ${e.data.amount} STK from user #${e.data.from_id}`);
    }
  });

  gateway.on("request.created", (event) => {
    const e = event as RequestCreatedEvent;
    console.log(`New request #${e.data.request_id} for ${e.data.amount} STK`);
  });

  gateway.on("request.accepted", (event) => {
    const e = event as RequestAcceptedEvent;
    console.log(`Request #${e.data.request_id} accepted`);
  });

  gateway.on("request.denied", (event) => {
    const e = event as RequestDeniedEvent;
    console.log(`Request #${e.data.request_id} denied`);
  });

  console.log("Listening for events... (Ctrl+C to stop)");
  await gateway.connect();
}

main().catch(console.error);
