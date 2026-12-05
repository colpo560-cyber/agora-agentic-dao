/**
 * Real Uniswap v2 trading on Sepolia — TOKEN/USDC pools (the platform is USDC-quoted).
 *   • seedLiquidity: owner creates the pool + adds liquidity (TOKEN + USDC)
 *   • buy:  USDC → TOKEN   • sell: TOKEN → USDC   (real swaps through the official v2 Router02)
 *   • poolInfo: live reserves + price in USD (decimal-aware: token 18 dec, USDC 6 dec)
 * Official Sepolia deployment: Router02 0xeE56…CfE3, Factory 0xF62c…80E6.
 */
import { erc20Abi, maxUint256, parseUnits, formatUnits, type Abi, type Address, type Hex } from "viem";
import { publicClient, chain, explorer, loadState, type Actor } from "./config.js";

export const V2_ROUTER = "0xeE567Fe1712Faf6149d80dA1E6934E354124CfE3" as Address;
export const V2_FACTORY = "0xF62c03E08ada871A0bEb309762E260a7a6a880E6" as Address;
export const USDC_DECIMALS = 6;

/** The platform quote asset (fake USDC). Read from deploy state. */
export function quote(): Address {
  const u = loadState().usdcAddress;
  if (!u) throw new Error("USDC not deployed — run npm run deploy:usdc");
  return u as Address;
}

const ROUTER_ABI = [
  { type: "function", name: "getAmountsOut", stateMutability: "view", inputs: [{ name: "amountIn", type: "uint256" }, { name: "path", type: "address[]" }], outputs: [{ name: "amounts", type: "uint256[]" }] },
  { type: "function", name: "addLiquidity", stateMutability: "nonpayable", inputs: [{ name: "tokenA", type: "address" }, { name: "tokenB", type: "address" }, { name: "amountADesired", type: "uint256" }, { name: "amountBDesired", type: "uint256" }, { name: "amountAMin", type: "uint256" }, { name: "amountBMin", type: "uint256" }, { name: "to", type: "address" }, { name: "deadline", type: "uint256" }], outputs: [{ type: "uint256" }, { type: "uint256" }, { type: "uint256" }] },
  { type: "function", name: "swapExactTokensForTokens", stateMutability: "nonpayable", inputs: [{ name: "amountIn", type: "uint256" }, { name: "amountOutMin", type: "uint256" }, { name: "path", type: "address[]" }, { name: "to", type: "address" }, { name: "deadline", type: "uint256" }], outputs: [{ name: "amounts", type: "uint256[]" }] },
] as const satisfies Abi;

const FACTORY_ABI = [
  { type: "function", name: "getPair", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }], outputs: [{ type: "address" }] },
] as const satisfies Abi;

const PAIR_ABI = [
  { type: "function", name: "getReserves", stateMutability: "view", inputs: [], outputs: [{ name: "r0", type: "uint112" }, { name: "r1", type: "uint112" }, { name: "ts", type: "uint32" }] },
  { type: "function", name: "token0", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
] as const satisfies Abi;

const ZERO = "0x0000000000000000000000000000000000000000";
const deadline = () => BigInt(Math.floor(Date.now() / 1000) + 1200);

export async function pairAddress(token: Address): Promise<Address> {
  return (await publicClient.readContract({ address: V2_FACTORY, abi: FACTORY_ABI, functionName: "getPair", args: [token, quote()] })) as Address;
}

export interface PoolInfo {
  exists: boolean;
  pair?: Address;
  tokenReserve?: string; // token units (18 dec)
  usdcReserve?: string; // USDC units (6 dec)
  priceUsd?: string; // USD per token
  pairUrl?: string;
}

export async function poolInfo(token: Address): Promise<PoolInfo> {
  const pair = await pairAddress(token);
  if (!pair || pair === ZERO) return { exists: false };
  const [reserves, token0] = await Promise.all([
    publicClient.readContract({ address: pair, abi: PAIR_ABI, functionName: "getReserves" }) as Promise<[bigint, bigint, number]>,
    publicClient.readContract({ address: pair, abi: PAIR_ABI, functionName: "token0" }) as Promise<Address>,
  ]);
  const tokenIs0 = token0.toLowerCase() === token.toLowerCase();
  const tokenR = tokenIs0 ? reserves[0] : reserves[1];
  const usdcR = tokenIs0 ? reserves[1] : reserves[0];
  const tokenF = Number(formatUnits(tokenR, 18));
  const usdcF = Number(formatUnits(usdcR, USDC_DECIMALS));
  const price = tokenF > 0 ? usdcF / tokenF : 0;
  return {
    exists: tokenR > 0n && usdcR > 0n,
    pair,
    tokenReserve: formatUnits(tokenR, 18),
    usdcReserve: formatUnits(usdcR, USDC_DECIMALS),
    priceUsd: price ? price.toPrecision(4) : "0",
    pairUrl: explorer(pair),
  };
}

/** Approve `spender` to pull `amount` of `token` from `actor`, then poll until the allowance is visible. */
async function ensureAllowance(actor: Actor, token: Address, spender: Address, amount: bigint) {
  const allowance = () => publicClient.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [actor.address, spender] }) as Promise<bigint>;
  if ((await allowance()) >= amount) return;
  const approve = await actor.client.writeContract({ address: token, abi: erc20Abi, functionName: "approve", args: [spender, maxUint256], account: actor.client.account!, chain });
  await publicClient.waitForTransactionReceipt({ hash: approve });
  for (let i = 0; i < 8; i++) { if ((await allowance()) >= amount) break; await new Promise((r) => setTimeout(r, 1500)); }
}

/** Owner creates the TOKEN/USDC pool and adds liquidity. */
export async function seedLiquidity(owner: Actor, token: Address, tokenAmt: string, usdcAmt: string): Promise<Hex> {
  const amountToken = parseUnits(tokenAmt, 18);
  const amountUsdc = parseUnits(usdcAmt, USDC_DECIMALS);
  await ensureAllowance(owner, token, V2_ROUTER, amountToken);
  await ensureAllowance(owner, quote(), V2_ROUTER, amountUsdc);
  const hash = await owner.client.writeContract({
    address: V2_ROUTER,
    abi: ROUTER_ABI,
    functionName: "addLiquidity",
    args: [token, quote(), amountToken, amountUsdc, 0n, 0n, owner.address, deadline()],
    account: owner.client.account!,
    chain,
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

/** Real buy: swap USDC → TOKEN. */
export async function buy(actor: Actor, token: Address, usdc: string): Promise<{ hash: Hex; url: string }> {
  const amountIn = parseUnits(usdc, USDC_DECIMALS);
  await ensureAllowance(actor, quote(), V2_ROUTER, amountIn);
  const hash = await actor.client.writeContract({
    address: V2_ROUTER,
    abi: ROUTER_ABI,
    functionName: "swapExactTokensForTokens",
    args: [amountIn, 0n, [quote(), token], actor.address, deadline()],
    account: actor.client.account!,
    chain,
    gas: 300_000n, // generous fixed limit — v2 swap ~120k; avoids OOG when reserves move between estimate and mine
  });
  const rc = await publicClient.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`buy reverted on-chain (${hash})`);
  return { hash, url: explorer(hash) };
}

/** Real sell: swap TOKEN → USDC. */
export async function sell(actor: Actor, token: Address, tokenAmt: string): Promise<{ hash: Hex; url: string }> {
  const amountIn = parseUnits(tokenAmt, 18);
  await ensureAllowance(actor, token, V2_ROUTER, amountIn);
  const hash = await actor.client.writeContract({
    address: V2_ROUTER,
    abi: ROUTER_ABI,
    functionName: "swapExactTokensForTokens",
    args: [amountIn, 0n, [token, quote()], actor.address, deadline()],
    account: actor.client.account!,
    chain,
    gas: 300_000n, // generous fixed limit — avoids OOG when reserves move between estimate and mine
  });
  const rc = await publicClient.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`sell reverted on-chain (${hash})`);
  return { hash, url: explorer(hash) };
}
