/** Fund the Treasurer hot wallet (broadcaster) with a USDC budget + AGT inventory + gas, so the trading bot can operate. */
import "dotenv/config";
import { erc20Abi, formatEther, parseEther, parseUnits, type Address } from "viem";
import { OWNER, BROADCASTER, publicClient, chain, explorer, must, loadState } from "../config.js";

const o = must(OWNER, "owner");
const bot = must(BROADCASTER, "broadcaster/treasurer");
const { tokenAddress, usdcAddress } = loadState();
if (!tokenAddress || !usdcAddress) throw new Error("deploy token + usdc first");

const USDC_MINT_ABI = [{ type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [] }] as const;
const USDC_BUDGET = "50000";
const AGT_INVENTORY = "50000";
const GAS_ETH = "0.08";

console.log(`treasurer hot wallet: ${bot.address}`);

// 1) USDC budget (open mint)
const h1 = await o.client.writeContract({ address: usdcAddress, abi: USDC_MINT_ABI, functionName: "mint", args: [bot.address, parseUnits(USDC_BUDGET, 6)], account: o.client.account!, chain });
await publicClient.waitForTransactionReceipt({ hash: h1 });
console.log(`  ✓ minted ${USDC_BUDGET} USDC  ${explorer(h1)}`);

// 2) AGT inventory (transfer from owner)
const h2 = await o.client.writeContract({ address: tokenAddress, abi: erc20Abi, functionName: "transfer", args: [bot.address, parseUnits(AGT_INVENTORY, 18)], account: o.client.account!, chain });
await publicClient.waitForTransactionReceipt({ hash: h2 });
console.log(`  ✓ sent ${AGT_INVENTORY} AGT  ${explorer(h2)}`);

// 3) gas
const ethBal = await publicClient.getBalance({ address: bot.address });
if (ethBal < parseEther("0.03")) {
  const h3 = await o.client.sendTransaction({ account: o.client.account!, chain, to: bot.address, value: parseEther(GAS_ETH) });
  await publicClient.waitForTransactionReceipt({ hash: h3 });
  console.log(`  ✓ sent ${GAS_ETH} ETH gas  ${explorer(h3)}`);
} else {
  console.log(`  gas ok (${formatEther(ethBal)} ETH)`);
}
console.log("Done. Treasurer bot funded.");
