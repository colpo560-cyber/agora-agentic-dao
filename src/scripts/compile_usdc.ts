/** Compiles contracts/TestUSDC.sol with solc-js → contracts/TestUSDC.artifact.json ({ abi, bytecode }). */
import solc from "solc";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = readFileSync(join(root, "contracts", "TestUSDC.sol"), "utf8");

const input = {
  language: "Solidity",
  sources: { "TestUSDC.sol": { content: source } },
  settings: { optimizer: { enabled: true, runs: 200 }, outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
};

const output = JSON.parse(solc.compile(JSON.stringify(input))) as {
  errors?: { severity: string; formattedMessage: string }[];
  contracts: Record<string, Record<string, { abi: unknown; evm: { bytecode: { object: string } } }>>;
};
const fatal = (output.errors ?? []).filter((e) => e.severity === "error");
if (fatal.length) { for (const e of fatal) console.error(e.formattedMessage); process.exit(1); }

const c = output.contracts["TestUSDC.sol"]["TestUSDC"];
const artifact = { abi: c.abi, bytecode: `0x${c.evm.bytecode.object}` };
const outPath = join(root, "contracts", "TestUSDC.artifact.json");
writeFileSync(outPath, JSON.stringify(artifact, null, 2));
console.log(`✅ compiled TestUSDC → ${outPath} (bytecode ${artifact.bytecode.length} chars)`);
