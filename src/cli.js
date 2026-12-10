import { calculateOrder, OrderValidationError } from "./order.js";

async function readInput(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function runCli(args, { stdin, stdout, stderr }) {
  if (args.length > 0) {
    stderr.write("Usage: npm start < order.json\n");
    return 2;
  }

  const rawInput = await readInput(stdin);
  let order;
  try {
    order = JSON.parse(rawInput);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    stderr.write(`Invalid JSON: ${error.message}\n`);
    return 1;
  }

  try {
    const result = calculateOrder(order);
    stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return 0;
  } catch (error) {
    if (!(error instanceof OrderValidationError)) {
      throw error;
    }
    stderr.write(`${error.message}:\n${error.issues.map((issue) => `- ${issue}`).join("\n")}\n`);
    return 1;
  }
}

const exitCode = await runCli(process.argv.slice(2), {
  stdin: process.stdin,
  stdout: process.stdout,
  stderr: process.stderr,
});
process.exitCode = exitCode;
