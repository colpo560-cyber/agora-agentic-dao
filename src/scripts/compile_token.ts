/**
 * Compiles contracts/TestToken.sol with solc-js (pure Node — no Foundry) and writes
 * contracts/TestToken.artifact.json ({ abi, bytecode }) for the deploy script to use.
 */
import solc from "solc";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = readFileSync(join(root, "contracts", "TestToken.sol"), "utf8");

const input = {
  language: "Solidity",
  sources: { "TestToken.sol": { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input))) as {
  errors?: { severity: string; formattedMessage: string }[];
  contracts: Record<string, Record<string, { abi: unknown; evm: { bytecode: { object: string } } }>>;
};

const fatal = (output.errors ?? []).filter((e) => e.severity === "error");
if (fatal.length) {
  for (const e of fatal) console.error(e.formattedMessage);
  process.exit(1);
}

const c = output.contracts["TestToken.sol"]["TestToken"];
const artifact = { abi: c.abi, bytecode: `0x${c.evm.bytecode.object}` };
const outPath = join(root, "contracts", "TestToken.artifact.json");
writeFileSync(outPath, JSON.stringify(artifact, null, 2));
console.log(`✅ compiled TestToken → ${outPath} (bytecode ${artifact.bytecode.length} chars)`);
