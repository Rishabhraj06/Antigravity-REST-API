import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-memory-test-"));
process.env.AGY_MEMORY_DIR = tmpDir;

const store = await import("../memory-store.mjs");

test.after(() => {
  store.closeMemoryDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("ingestConversation persists messages and deduplicates message_id", () => {
  const first = store.ingestConversation({
    conversation_id: "conv-1",
    model: "test-model",
    messages: [
      { id: "m1", role: "user", content: "Hello vector index alpha", timestamp: "2026-12-30T01:00:00.000Z" },
      { id: "m2", role: "assistant", content: "Confirmed alpha indexing complete", timestamp: "2026-12-30T01:00:05.000Z" },
    ],
  });
  assert.equal(first.indexed_messages, 2);

  // Re-ingesting the same IDs must not duplicate rows or stats.
  store.ingestConversation({
    conversation_id: "conv-1",
    messages: [{ id: "m1", role: "user", content: "Duplicate ignored", timestamp: "2026-12-30T01:00:00.000Z" }],
  });

  const stats = store.memoryStats();
  assert.equal(stats.total_messages, 2);
  assert.equal(stats.total_conversations, 1);
  assert.equal(store.listMemoryDates().dates[0].date_key, "2026-12-30");
});

test("archiveTurn, searchMemory, grepMemory, and readMemory work end-to-end", () => {
  const ids = store.archiveTurn({
    conversationId: "conv-2",
    userContent: "Where is sqlite FTS5 configured?",
    assistantContent: "It is created in memory-store.mjs using unicode61.",
    model: "test-model",
    timestamp: "2026-12-30T02:00:00.000Z",
  });
  assert.equal(ids.length, 2);

  const searchRes = store.searchMemory({ query: "unicode61", role: "assistant" });
  assert.equal(searchRes.count, 1);
  assert.equal(searchRes.results[0].conversation_id, "conv-2");

  const grepRes = store.grepMemory({ pattern: "memory-store.mjs", case_sensitive: true });
  assert.equal(grepRes.count, 1);

  const readRes = store.readMemory({ message_id: ids[1], before: 1, after: 1 });
  assert.equal(readRes.found, true);
  assert.equal(readRes.context.length, 2);
  assert.equal(store.readMemory({ message_id: "missing-id" }).found, false);
});

test("invalid inputs raise clear errors", () => {
  assert.throws(() => store.ingestConversation({ messages: [] }), /non-empty/);
  assert.throws(() => store.searchMemory({ query: "   " }), /Provide query/);
  assert.throws(() => store.grepMemory({ pattern: "" }), /required/);
  assert.throws(
    () =>
      store.ingestConversation({
        messages: [{ role: "user", content: "bad ts", timestamp: "not-a-date" }],
      }),
    /Invalid time/i
  );
});

test("memory-cli and memory-mcp respond cleanly with isolated AGY_MEMORY_DIR", () => {
  const env = { ...process.env, AGY_MEMORY_DIR: tmpDir };

  const cliStats = spawnSync(process.execPath, [path.join(ROOT, "memory-cli.mjs"), "stats"], {
    env,
    encoding: "utf8",
  });
  assert.equal(cliStats.status, 0, cliStats.stderr);
  assert.equal(JSON.parse(cliStats.stdout).total_messages, 4);

  const mcpInput = [
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
  ].join("\n") + "\n";
  const mcp = spawnSync(process.execPath, [path.join(ROOT, "memory-mcp.mjs")], {
    env,
    input: mcpInput,
    encoding: "utf8",
  });
  assert.equal(mcp.status, 0, mcp.stderr);
  const lines = mcp.stdout.trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines[0].result.serverInfo.name, "agy-memory-search");
  assert.ok(lines[1].result.tools.length >= 6);
});
