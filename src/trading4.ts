/**
 * Real Uniswap v4 trading on Sepolia — the flagship TOKEN/USDC dynamic-fee pool (hook-controlled fee).
 *   • poolInfo4: live price (StateView.getSlot0) + virtual reserves from active liquidity
 *   • buy4 / sell4: real swaps through PoolSwapTest (approve the test router, exact-input)
 */
import { erc20Abi, maxUint256, parseUnits, type Abi, type Address, type Hex } from "viem";
import { publicClient, chain, explorer, loadState, type Actor } from "./config.js";

export const V4_POOL_MANAGER = "0xE03A1074c86CFeDd5C142C4F04F1a1536e203543" as Address;
export const V4_STATE_VIEW = "0xe1dd9c3fa50edb962e442f60dfbc432e24537e4c" as Address;
export const V4_POOL_SWAP_TEST = "0x9b6b46e2c869aa39918db7f52f5557fe577b6eee" as Address;
const DYNAMIC_FEE = 0x800000, TICK_SPACING = 60, USDC_DECIMALS = 6;
const MIN_SQRT = 4295128739n, MAX_SQRT = 1461446703485210103287273052203988822378723970342n;

const KEY_T = { name: "key", type: "tuple", components: [{ name: "currency0", type: "address" }, { name: "currency1", type: "address" }, { name: "fee", type: "uint24" }, { name: "tickSpacing", type: "int24" }, { name: "hooks", type: "address" }] } as const;
const STATE_ABI = [
  { type: "function", name: "getSlot0", stateMutability: "view", inputs: [{ type: "bytes32" }], outputs: [{ name: "sqrtPriceX96", type: "uint160" }, { name: "tick", type: "int24" }, { name: "protocolFee", type: "uint24" }, { name: "lpFee", type: "uint24" }] },
  { type: "function", name: "getLiquidity", stateMutability: "view", inputs: [{ type: "bytes32" }], outputs: [{ type: "uint128" }] },
] as const satisfies Abi;
const SWAP_ABI = [{ type: "function", name: "swap", stateMutability: "payable", inputs: [KEY_T, { name: "params", type: "tuple", components: [{ name: "zeroForOne", type: "bool" }, { name: "amountSpecified", type: "int256" }, { name: "sqrtPriceLimitX96", type: "uint160" }] }, { name: "testSettings", type: "tuple", components: [{ name: "takeClaims", type: "bool" }, { name: "settleUsingBurn", type: "bool" }] }, { name: "hookData", type: "bytes" }], outputs: [{ type: "int256" }] }] as const satisfies Abi;

/** Build the flagship v4 PoolKey + metadata from deploy state. Returns null if v4 isn't set up. */
function ctx() {
  const { tokenAddress, usdcAddress, hookAddress, v4PoolId } = loadState();
  if (!tokenAddress || !usdcAddress || !hookAddress || !v4PoolId) return null;
  const agtIs0 = BigInt(tokenAddress.toLowerCase()) < BigInt(usdcAddress.toLowerCase());
  const currency0 = (agtIs0 ? tokenAddress : usdcAddress).toLowerCase() as Address;
  const currency1 = (agtIs0 ? usdcAddress : tokenAddress).toLowerCase() as Address;
  const key = { currency0, currency1, fee: DYNAMIC_FEE, tickSpacing: TICK_SPACING, hooks: hookAddress as Address };
  return { key, poolId: v4PoolId as Hex, agtIs0, token: tokenAddress as Address, usdc: usdcAddress as Address };
}

/** The flagship v4 PoolKey (for client-side swaps via PoolSwapTest), or null if v4 isn't set up. */
export function v4Key() {
  const c = ctx();
  return c ? { currency0: c.key.currency0, currency1: c.key.currency1, fee: DYNAMIC_FEE, tickSpacing: TICK_SPACING, hooks: c.key.hooks, swapTest: V4_POOL_SWAP_TEST } : null;
}

export interface PoolInfo4 { exists: boolean; priceUsd?: string; usdcReserve?: string; tokenReserve?: string; poolUrl?: string; hook?: Address; }

export async function poolInfo4(): Promise<PoolInfo4> {
  const c = ctx();
  if (!c) return { exists: false };
  try {
    const [slot0, L] = await Promise.all([
      publicClient.readContract({ address: V4_STATE_VIEW, abi: STATE_ABI, functionName: "getSlot0", args: [c.poolId] }) as Promise<[bigint, number, number, number]>,
      publicClient.readContract({ address: V4_STATE_VIEW, abi: STATE_ABI, functionName: "getLiquidity", args: [c.poolId] }) as Promise<bigint>,
    ]);
    const sp = slot0[0];
    if (sp === 0n) return { exists: false };
    // price currency1 per currency0 (raw) = (sqrtPriceX96/2^96)^2 ; virtual reserves of a full-range position
    const Q96 = 1n << 96n;
    const res1 = (L * sp) / Q96; // currency1 raw
    const res0 = (L * Q96) / sp; // currency0 raw
    const agtRaw = c.agtIs0 ? res0 : res1, usdcRaw = c.agtIs0 ? res1 : res0;
    const agt = Number(agtRaw) / 1e18, usdc = Number(usdcRaw) / 10 ** USDC_DECIMALS;
    const price = agt > 0 ? usdc / agt : 0;
    return { exists: true, priceUsd: price ? price.toPrecision(4) : "0", usdcReserve: String(usdc), tokenReserve: String(agt), poolUrl: explorer(V4_POOL_MANAGER), hook: c.key.hooks };
  } catch {
    return { exists: false };
  }
}

async function ensureAllowance(actor: Actor, token: Address, amount: bigint) {
  const a = (await publicClient.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [actor.address, V4_POOL_SWAP_TEST] })) as bigint;
  if (a >= amount) return;
  const h = await actor.client.writeContract({ address: token, abi: erc20Abi, functionName: "approve", args: [V4_POOL_SWAP_TEST, maxUint256], account: actor.client.account!, chain });
  await publicClient.waitForTransactionReceipt({ hash: h });
}

async function swap4(actor: Actor, inputIsUsdc: boolean, amountIn: bigint): Promise<{ hash: Hex; url: string }> {
  const c = ctx();
  if (!c) throw new Error("v4 pool not configured");
  // input currency: USDC or token; zeroForOne = (input is currency0)
  const inputToken = inputIsUsdc ? c.usdc : c.token;
  const inputIs0 = inputToken.toLowerCase() === c.key.currency0.toLowerCase();
  const zeroForOne = inputIs0;
  const limit = zeroForOne ? MIN_SQRT + 1n : MAX_SQRT - 1n;
  await ensureAllowance(actor, inputToken, amountIn);
  const hash = await actor.client.writeContract({
    address: V4_POOL_SWAP_TEST, abi: SWAP_ABI, functionName: "swap",
    args: [c.key, { zeroForOne, amountSpecified: -amountIn, sqrtPriceLimitX96: limit }, { takeClaims: false, settleUsingBurn: false }, "0x"],
    account: actor.client.account!, chain, gas: 1_500_000n,
  });
  const rc = await publicClient.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`v4 swap reverted (${hash})`);
  return { hash, url: explorer(hash) };
}

/** Buy TOKEN with `usdc` USDC on the v4 pool. */
export const buy4 = (actor: Actor, usdc: string) => swap4(actor, true, parseUnits(usdc, USDC_DECIMALS));
/** Sell `tokens` TOKEN for USDC on the v4 pool. */
export const sell4 = (actor: Actor, tokens: string) => swap4(actor, false, parseUnits(tokens, 18));
