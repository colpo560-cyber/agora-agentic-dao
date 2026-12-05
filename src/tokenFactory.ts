/** Deploy a real ERC20 on Sepolia for each launched token (reuses the compiled TestToken artifact). */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseUnits, type Abi, type Address, type Hex } from "viem";
import { publicClient, chain, explorer, type Actor } from "./config.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const artifact = JSON.parse(readFileSync(join(root, "contracts", "TestToken.artifact.json"), "utf8")) as {
  abi: Abi;
  bytecode: Hex;
};

/** Deploy an ERC20 (name/symbol/supply) with the whole supply minted to the deployer. */
export async function deployToken(
  deployer: Actor,
  name: string,
  symbol: string,
  supply: number,
): Promise<{ address: Address; url: string; txUrl: string }> {
  const hash = await deployer.client.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode,
    args: [name, symbol, parseUnits(String(Math.floor(supply)), 18), deployer.address],
    account: deployer.client.account!,
    chain,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (!receipt.contractAddress) throw new Error("deploy: no contract address in receipt");
  return { address: receipt.contractAddress, url: explorer(receipt.contractAddress), txUrl: explorer(hash) };
}
