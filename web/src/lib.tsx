import { maxUint256, parseUnits, formatUnits, type Abi } from "viem";
import { writeContract, waitForTransactionReceipt, readContract, deployContract } from "wagmi/actions";
import { config } from "./wagmi";

export async function api(path: string, body?: unknown) {
  try {
    const r = await fetch(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined);
    return await r.json();
  } catch (e) {
    return { error: String(e) };
  }
}

export const fmt = (n: unknown, d = 2) => Number(n).toLocaleString("en-US", { maximumFractionDigits: d });
export const short = (a?: string) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "—");

export const ROUTER_ABI = [
  { type: "function", name: "swapExactTokensForTokens", stateMutability: "nonpayable", inputs: [{ name: "amountIn", type: "uint256" }, { name: "amountOutMin", type: "uint256" }, { name: "path", type: "address[]" }, { name: "to", type: "address" }, { name: "deadline", type: "uint256" }], outputs: [{ type: "uint256[]" }] },
] as const satisfies Abi;

export const USDC_DECIMALS = 6;

export const ERC20_ABI = [
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "transfer", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
] as const satisfies Abi;

/** Deposit `amount` (human units) of an existing ERC-20 into a DAO's governed treasury, signed by the
 *  connected wallet. This is the real "bring your token" step — the holder funds the treasury themselves.
 *  Reverts (surfaced to the UI) if the wallet's balance is short. */
export async function walletDepositToken(token: `0x${string}`, treasury: `0x${string}`, amount: number, owner: `0x${string}`): Promise<`0x${string}`> {
  const decimals = (await readContract(config, { address: token, abi: ERC20_ABI, functionName: "decimals" })) as number;
  const amt = parseUnits(String(Math.floor(amount)), decimals || 18);
  const bal = (await readContract(config, { address: token, abi: ERC20_ABI, functionName: "balanceOf", args: [owner] })) as bigint;
  if (bal < amt) throw new Error(`your wallet holds ${Number(formatUnits(bal, decimals || 18)).toLocaleString()} tokens — not enough to deposit ${amount.toLocaleString()}`);
  const hash = await writeContract(config, { address: token, abi: ERC20_ABI, functionName: "transfer", args: [treasury, amt] });
  await waitForTransactionReceipt(config, { hash });
  return hash;
}

/** Deploy the project's ERC-20 from the CONNECTED wallet (creator owns the supply), then send the
 *  graduation reserve to the platform so it can seed the pool later. Returns the token address. */
export async function walletCreateToken(opts: { name: string; symbol: string; supply: number; creator: `0x${string}` }): Promise<`0x${string}`> {
  const [art, plat] = await Promise.all([api("/api/artifacts/token"), api("/api/platform")]);
  if (!art?.bytecode) throw new Error("token artifact unavailable");
  const supplyWei = parseUnits(String(Math.floor(opts.supply)), 18);
  const dh = await deployContract(config, { abi: art.abi, bytecode: art.bytecode, args: [opts.name, opts.symbol, supplyWei, opts.creator] });
  const rc = await waitForTransactionReceipt(config, { hash: dh });
  const address = rc.contractAddress as `0x${string}`;
  if (!address) throw new Error("deploy: no contract address in receipt");
  if (plat?.owner && plat?.reserveBps) {
    const reserve = (supplyWei * BigInt(plat.reserveBps)) / 10000n;
    const th = await writeContract(config, { address, abi: ERC20_ABI, functionName: "transfer", args: [plat.owner, reserve] });
    await waitForTransactionReceipt(config, { hash: th });
  }
  return address;
}

export const GOVERNOR_ABI = [
  { type: "function", name: "castVote", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }, { name: "support", type: "bool" }], outputs: [] },
  { type: "function", name: "execute", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }], outputs: [] },
] as const satisfies Abi;

/** Cast an on-chain vote (weighted by the voter's token balance), signed by the connected wallet. */
export async function walletCastVote(governor: `0x${string}`, pid: number, support: boolean): Promise<`0x${string}`> {
  const hash = await writeContract(config, { address: governor, abi: GOVERNOR_ABI, functionName: "castVote", args: [BigInt(pid), support] });
  await waitForTransactionReceipt(config, { hash });
  return hash;
}

/** Execute a passed proposal on-chain, signed by the connected wallet. */
export async function walletExecuteProp(governor: `0x${string}`, pid: number): Promise<`0x${string}`> {
  const hash = await writeContract(config, { address: governor, abi: GOVERNOR_ABI, functionName: "execute", args: [BigInt(pid)] });
  await waitForTransactionReceipt(config, { hash });
  return hash;
}

const deadline = () => BigInt(Math.floor(Date.now() / 1000) + 1200);

/** Approve `spender` for `token` from the connected wallet if the allowance is short. */
async function ensureApprove(token: `0x${string}`, spender: `0x${string}`, owner: `0x${string}`, amount: bigint) {
  const allow = (await readContract(config, { address: token, abi: ERC20_ABI, functionName: "allowance", args: [owner, spender] })) as bigint;
  if (allow < amount) {
    const ah = await writeContract(config, { address: token, abi: ERC20_ABI, functionName: "approve", args: [spender, maxUint256] });
    await waitForTransactionReceipt(config, { hash: ah });
  }
}

const MIN_SQRT = 4295128739n, MAX_SQRT = 1461446703485210103287273052203988822378723970342n;
export const V4_SWAP_ABI = [
  { type: "function", name: "swap", stateMutability: "payable", inputs: [
    { name: "key", type: "tuple", components: [{ name: "currency0", type: "address" }, { name: "currency1", type: "address" }, { name: "fee", type: "uint24" }, { name: "tickSpacing", type: "int24" }, { name: "hooks", type: "address" }] },
    { name: "params", type: "tuple", components: [{ name: "zeroForOne", type: "bool" }, { name: "amountSpecified", type: "int256" }, { name: "sqrtPriceLimitX96", type: "uint160" }] },
    { name: "testSettings", type: "tuple", components: [{ name: "takeClaims", type: "bool" }, { name: "settleUsingBurn", type: "bool" }] },
    { name: "hookData", type: "bytes" }], outputs: [{ type: "int256" }] },
] as const satisfies Abi;

/** Swap on the flagship Uniswap v4 pool via PoolSwapTest, signed by the connected wallet (caller approves first). */
async function walletSwapV4(pool: any, inputToken: `0x${string}`, amount: bigint): Promise<`0x${string}`> {
  const k = pool.key;
  const zeroForOne = inputToken.toLowerCase() === String(k.currency0).toLowerCase();
  const limit = zeroForOne ? MIN_SQRT + 1n : MAX_SQRT - 1n;
  return writeContract(config, {
    address: k.swapTest, abi: V4_SWAP_ABI, functionName: "swap",
    args: [{ currency0: k.currency0, currency1: k.currency1, fee: k.fee, tickSpacing: k.tickSpacing, hooks: k.hooks }, { zeroForOne, amountSpecified: -amount, sqrtPriceLimitX96: limit }, { takeClaims: false, settleUsingBurn: false }, "0x"],
    gas: 1_500_000n,
  });
}

/** Buy AGT with 100 USDC, signed by the connected wallet (v4 via PoolSwapTest, else v2 router). */
export async function walletBuyAgt(address: `0x${string}`): Promise<`0x${string}`> {
  const pool = await api("/api/pool");
  if (!pool?.usdc || !pool?.token) throw new Error("pool unavailable");
  const amount = parseUnits("100", USDC_DECIMALS);
  if (pool.v4 && pool.key) { await ensureApprove(pool.usdc, pool.key.swapTest, address, amount); return walletSwapV4(pool, pool.usdc, amount); }
  await ensureApprove(pool.usdc, pool.router, address, amount);
  return writeContract(config, { address: pool.router, abi: ROUTER_ABI, functionName: "swapExactTokensForTokens", args: [amount, 0n, [pool.usdc, pool.token], address, deadline()], gas: 300_000n });
}

/** Sell 2000 AGT for USDC, signed by the connected wallet (v4 via PoolSwapTest, else v2 router). */
export async function walletSellAgt(address: `0x${string}`): Promise<`0x${string}`> {
  const pool = await api("/api/pool");
  if (!pool?.usdc || !pool?.token) throw new Error("pool unavailable");
  const amount = parseUnits("2000", 18);
  if (pool.v4 && pool.key) { await ensureApprove(pool.token, pool.key.swapTest, address, amount); return walletSwapV4(pool, pool.token, amount); }
  await ensureApprove(pool.token, pool.router, address, amount);
  return writeContract(config, { address: pool.router, abi: ROUTER_ABI, functionName: "swapExactTokensForTokens", args: [amount, 0n, [pool.token, pool.usdc], address, deadline()], gas: 300_000n });
}

export function Chart({ hist, h = 150 }: { hist?: { price: number }[]; h?: number }) {
  const pts = (hist || []).map((p) => p.price).filter((x) => x > 0);
  if (pts.length < 2) return <div className="muted" style={{ padding: 28, textAlign: "center", fontSize: 12 }}>awaiting price data…</div>;
  const w = 600, min = Math.min(...pts), max = Math.max(...pts), range = max - min || min || 1, n = pts.length;
  const X = (i: number) => (i / (n - 1)) * w, Y = (v: number) => h - 8 - ((v - min) / range) * (h - 20);
  let d = "";
  pts.forEach((v, i) => (d += `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)} `));
  const up = pts[n - 1] >= pts[0], col = up ? "#6fb62a" : "#ef4b3a";
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ width: "100%", height: h, display: "block" }}>
      <defs>
        <linearGradient id="cg2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={col} stopOpacity=".28" />
          <stop offset="1" stopColor={col} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d}L${w} ${h} L0 ${h} Z`} fill="url(#cg2)" />
      <path d={d} fill="none" stroke={col} strokeWidth="1.7" style={{ filter: `drop-shadow(0 0 5px ${col})` }} />
    </svg>
  );
}

export const HOW: Record<string, { n: string; h: string; p: string; src?: string }[]> = {
  launchpad: [
    { n: "01", h: "Fair-launch curve", p: "Tokens launch on a bonding curve — price rises as people buy. No insider pre-sale, no single-tx domination." },
    { n: "02", h: "Graduation → DEX", p: "When the ETH target is hit, the raise seeds a real Uniswap pool and open trading begins.", src: "Uniswap" },
    { n: "03", h: "AI treasurer", p: "The treasury is handed to an AI agent governed on-chain — it can grow the project, never rug it.", src: "Bloxchain" },
  ],
  dex: [
    { n: "01", h: "Uniswap AMM swaps", p: "Buys & sells route through the official Uniswap v2 Router on Sepolia — real reserves, slippage and price impact.", src: "Uniswap v2" },
    { n: "02", h: "Liquidity at graduation", p: "The launch raise is deposited via addLiquidityETH, which creates the token's market. The LP is real and on-chain.", src: "Uniswap v2" },
    { n: "03", h: "Non-custodial", p: "Trades are signed by your own wallet via wagmi + RainbowKit. Agora never holds your funds.", src: "self-custody" },
  ],
  dao: [
    { n: "01", h: "Token-weighted on-chain votes", p: "Every DAO deploys its own Governor contract. Holders vote with real transactions — weight = your on-chain token balance — and the whole tally lives on-chain.", src: "Governor" },
    { n: "02", h: "Governed treasury", p: "What passes is executed by the AI treasurer through a real Bloxchain governed account — allowlist + roles, not an EOA. Off-mandate reverts.", src: "Bloxchain" },
    { n: "03", h: "Guardian veto", p: "Analyst agent proposes · holders vote · treasurer executes · a guardian can veto a sensitive action on-chain before it settles.", src: "Bloxchain" },
  ],
};

export function Carousel({ cards }: { cards: { n: string; h: string; p: string; src?: string }[] }) {
  return (
    <div className="carousel">
      {cards.map((c, i) => (
        <div className="hcard" key={i}>
          <div className="num">{c.n}</div>
          <h4>{c.h}</h4>
          <p>{c.p}</p>
          {c.src && <span className="tagsrc">{c.src}</span>}
        </div>
      ))}
    </div>
  );
}
