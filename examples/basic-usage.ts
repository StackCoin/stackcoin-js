import { Client } from "../src/index.js";

async function main() {
  const token = process.env.STACKCOIN_BOT_TOKEN;
  if (!token) {
    console.error("Set STACKCOIN_BOT_TOKEN environment variable");
    process.exit(1);
  }

  const baseUrl = process.env.STACKCOIN_BASE_URL ?? "https://stackcoin.world";
  const client = new Client({ token, baseUrl });

  // Who am I?
  const me = await client.getMe();
  console.log(`Logged in as ${me.username} with balance ${me.balance} STK`);

  // List users
  const users = await client.getUsers();
  console.log(`\n${users.length} user(s):`);
  for (const user of users) {
    console.log(`  #${user.id} ${user.username} (${user.balance} STK)`);
  }

  // List recent transactions
  const transactions = await client.getTransactions();
  console.log(`\n${transactions.length} transaction(s):`);
  for (const txn of transactions) {
    console.log(`  #${txn.id} ${txn.from.username} -> ${txn.to.username}: ${txn.amount} STK`);
  }
}

main().catch(console.error);
