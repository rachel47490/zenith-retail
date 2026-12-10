import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cliPath = fileURLToPath(new URL("../src/cli.js", import.meta.url));

function runCli(input, args = []) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    encoding: "utf8",
    input,
  });
}

test("writes a JSON receipt to stdout for valid input", () => {
  const result = runCli(JSON.stringify({
    items: [{ sku: "A", unitPriceCents: 499, quantity: 2 }],
  }));

  assert.equal(result.status, 0);
  assert.equal(result.stderr, "");
  assert.equal(JSON.parse(result.stdout).totalCents, 998);
});

test("reports malformed and invalid input without a stack trace", () => {
  const malformed = runCli("{");
  assert.equal(malformed.status, 1);
  assert.match(malformed.stderr, /^Invalid JSON:/);
  assert.equal(malformed.stdout, "");

  const invalid = runCli(JSON.stringify({ items: [] }));
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /items must be a non-empty array/);
  assert.equal(invalid.stdout, "");
  assert.doesNotMatch(invalid.stderr, /at .*\.js:/);
});

test("rejects positional arguments with usage guidance", () => {
  const result = runCli("{}", ["order.json"]);

  assert.equal(result.status, 2);
  assert.match(result.stderr, /^Usage:/);
});

