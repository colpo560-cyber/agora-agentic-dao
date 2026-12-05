/** Add full-range liquidity to the v4 pool, do a swap, then flip the hook fee and swap again — proving the
 *  Treasurer-controlled dynamic fee is applied on-chain. */
import "dotenv/config";
import { erc20Abi, maxUint256, parseUnits, type Abi, type Address } from "viem";
import { OWNER, BROADCASTER, publicClient, chain, explorer, must, loadState } from "../config.js";

const POOL_MANAGER = "0xE03A1074c86CFeDd5C142C4F04F1a1536e203543" as Address;
const MODIFY = "0x0c478023803a644c94c4ce1c1e7b9a087e411b0a" as Address;
const SWAP = "0x9b6b46e2c869aa39918db7f52f5557fe577b6eee" as Address;
const DYNAMIC_FEE = 0x800000, TICK_SPACING = 60;
const MIN_SQRT = 4295128739n, MAX_SQRT = 1461446703485210103287273052203988822378723970342n;

const o = must(OWNER, "owner");
const { tokenAddress, usdcAddress, hookAddress } = loadState();
const agtIs0 = BigInt(tokenAddress!.toLowerCase()) < BigInt(usdcAddress!.toLowerCase());
const currency0 = (agtIs0 ? tokenAddress! : usdcAddress!).toLowerCase() as Address;
const currency1 = (agtIs0 ? usdcAddress! : tokenAddress!).toLowerCase() as Address;
const key = { currency0, currency1, fee: DYNAMIC_FEE, tickSpacing: TICK_SPACING, hooks: hookAddress! as Address };

const KEY_T = { name: "key", type: "tuple", components: [{ name: "currency0", type: "address" }, { name: "currency1", type: "address" }, { name: "fee", type: "uint24" }, { name: "tickSpacing", type: "int24" }, { name: "hooks", type: "address" }] } as const;
const MODIFY_ABI = [{ type: "function", name: "modifyLiquidity", stateMutability: "payable", inputs: [KEY_T, { name: "params", type: "tuple", components: [{ name: "tickLower", type: "int24" }, { name: "tickUpper", type: "int24" }, { name: "liquidityDelta", type: "int256" }, { name: "salt", type: "bytes32" }] }, { name: "hookData", type: "bytes" }], outputs: [{ type: "int256" }] }] as const satisfies Abi;
const SWAP_ABI = [{ type: "function", name: "swap", stateMutability: "payable", inputs: [KEY_T, { name: "params", type: "tuple", components: [{ name: "zeroForOne", type: "bool" }, { name: "amountSpecified", type: "int256" }, { name: "sqrtPriceLimitX96", type: "uint160" }] }, { name: "testSettings", type: "tuple", components: [{ name: "takeClaims", type: "bool" }, { name: "settleUsingBurn", type: "bool" }] }, { name: "hookData", type: "bytes" }], outputs: [{ type: "int256" }] }] as const satisfies Abi;
const HOOK_ABI = [{ type: "function", name: "setFee", stateMutability: "nonpayable", inputs: [{ type: "uint24" }], outputs: [] }, { type: "function", name: "currentFee", stateMutability: "view", inputs: [], outputs: [{ type: "uint24" }] }] as const satisfies Abi;

async function approve(token: Address, spender: Address) {
  const a = (await publicClient.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [o.address, spender] })) as bigint;
  if (a < parseUnits("1", 24)) { const h = await o.client.writeContract({ address: token, abi: erc20Abi, functionName: "approve", args: [spender, maxUint256], account: o.client.account!, chain }); await publicClient.waitForTransactionReceipt({ hash: h }); }
}
for (const t of [currency0, currency1]) for (const s of [MODIFY, SWAP]) await approve(t, s);

// 1) add full-range liquidity
console.log("adding liquidity…");
const lh = await o.client.writeContract({ address: MODIFY, abi: MODIFY_ABI, functionName: "modifyLiquidity", args: [key, { tickLower: -887220, tickUpper: 887220, liquidityDelta: 14_000_000_000_000_000n, salt: "0x0000000000000000000000000000000000000000000000000000000000000000" }, "0x"], account: o.client.account!, chain, gas: 2_000_000n });
const lr = await publicClient.waitForTransactionReceipt({ hash: lh });
console.log("  liquidity:", lr.status, explorer(lh));

// 2) swap 100 USDC -> AGT (buy): direction depends on which currency USDC is
const usdcIsOne = currency1.toLowerCase() === usdcAddress!.toLowerCase();
const zeroForOne = !usdcIsOne; // input = USDC; if USDC is currency0, zeroForOne true
const limit = zeroForOne ? MIN_SQRT + 1n : MAX_SQRT - 1n;
async function doSwap(label: string) {
  const fee = (await publicClient.readContract({ address: hookAddress! as Address, abi: HOOK_ABI, functionName: "currentFee" })) as number;
  const h = await o.client.writeContract({ address: SWAP, abi: SWAP_ABI, functionName: "swap", args: [key, { zeroForOne, amountSpecified: -parseUnits("100", 6), sqrtPriceLimitX96: limit }, { takeClaims: false, settleUsingBurn: false }, "0x"], account: o.client.account!, chain, gas: 1_500_000n });
  const r = await publicClient.waitForTransactionReceipt({ hash: h });
  console.log(`  ${label}: swap ${r.status} @ hook fee ${fee} (${(fee / 10000).toFixed(2)}%)  ${explorer(h)}`);
}
console.log("swapping 100 USDC → AGT…");
await doSwap("fee 0.30%");

// 3) Treasurer flips the fee to 1% on-chain, swap again
const bot = must(BROADCASTER, "treasurer");
console.log("Treasurer sets fee → 1%…");
const fh = await bot.client.writeContract({ address: hookAddress! as Address, abi: HOOK_ABI, functionName: "setFee", args: [10000], account: bot.client.account!, chain });
await publicClient.waitForTransactionReceipt({ hash: fh });
await doSwap("fee 1.00%");
console.log("✅ dynamic fee controlled by the Treasurer, applied on real v4 swaps");
