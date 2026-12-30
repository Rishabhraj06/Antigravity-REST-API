#!/usr/bin/env node
import "./load-env.mjs";
import {
  grepMemory,
  listMemoryDates,
  memoryStats,
  readMemory,
  searchMemory,
} from "./memory-store.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const arg = rest.join(" ").trim();

function printUsage() {
  console.error(
    "Usage: node memory-cli.mjs <stats|dates|search <query>|grep <pattern>|read <message_id>>"
  );
}

try {
  switch (cmd) {
    case "stats":
      console.log(JSON.stringify(memoryStats(), null, 2));
      break;
    case "dates":
      console.log(JSON.stringify(listMemoryDates({ limit: Number(arg) || 60 }), null, 2));
      break;
    case "search":
      if (!arg) throw new Error("search requires a query");
      console.log(JSON.stringify(searchMemory({ query: arg }), null, 2));
      break;
    case "grep":
      if (!arg) throw new Error("grep requires a literal pattern");
      console.log(JSON.stringify(grepMemory({ pattern: arg }), null, 2));
      break;
    case "read":
      if (!arg) throw new Error("read requires a message_id");
      console.log(JSON.stringify(readMemory({ message_id: arg }), null, 2));
      break;
    default:
      printUsage();
      process.exit(cmd ? 1 : 0);
  }
} catch (err) {
  console.error(err.message || String(err));
  process.exit(1);
}
