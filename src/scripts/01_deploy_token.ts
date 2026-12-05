/** Deploy the demo treasury token (TestToken → AGT), full supply to the owner. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseUnits, type Abi, type Hex } from "viem";
import { OWNER, must, publicClient, chain, saveState, explorer } from "../config.js";

const owner = must(OWNER, "owner");
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const artifact = JSON.parse(readFileSync(join(root, "contracts", "TestToken.artifact.json"), "utf8")) as {
  abi: Abi;
  bytecode: Hex;
};

console.log("Deploying TestToken (AGT)…");
const hash = await owner.client.deployContract({
  abi: artifact.abi,
  bytecode: artifact.bytecode,
  args: ["Agora Treasury Token", "AGT", parseUnits("1000000", 18), owner.address],
  account: owner.client.account!,
  chain,
});
const receipt = await publicClient.waitForTransactionReceipt({ hash });
const tokenAddress = receipt.contractAddress!;
saveState({ tokenAddress });
console.log(`✅ token: ${tokenAddress}\n   ${explorer(tokenAddress)}`);
