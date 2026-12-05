/** Deploy the fake USDC (6-dec, open mint) and save its address to deployments.local.json. */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseUnits, type Abi, type Hex } from "viem";
import { OWNER, publicClient, chain, explorer, must, loadState, saveState } from "../config.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const artifact = JSON.parse(readFileSync(join(root, "contracts", "TestUSDC.artifact.json"), "utf8")) as { abi: Abi; bytecode: Hex };

const existing = loadState().usdcAddress;
if (existing) { console.log(`USDC already deployed → ${existing} (${explorer(existing)})`); process.exit(0); }

const o = must(OWNER, "owner");
const hash = await o.client.deployContract({ abi: artifact.abi, bytecode: artifact.bytecode, account: o.client.account!, chain });
const receipt = await publicClient.waitForTransactionReceipt({ hash });
const usdcAddress = receipt.contractAddress!;
// Seed the owner with 1,000,000 USDC so it can fund treasuries, pools and bots.
const mint = await o.client.writeContract({ address: usdcAddress, abi: artifact.abi, functionName: "mint", args: [o.address, parseUnits("1000000", 6)], account: o.client.account!, chain });
await publicClient.waitForTransactionReceipt({ hash: mint });
saveState({ usdcAddress });
console.log(`✅ USDC deployed → ${usdcAddress}  ${explorer(usdcAddress)}`);
console.log(`   minted 1,000,000 USDC to owner ${o.address}`);
