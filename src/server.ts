/**
 * Agora Launchpad — product server.
 *   • Launchpad sandbox (simulated): mint → bonding-curve raise → graduation → agent-managed DAO.
 *   • On-chain proof (real): the same governance actions enforced by the Bloxchain treasury on Sepolia.
 *
 * Run: npm run ui  →  http://localhost:5173
 */
import "dotenv/config";
import express from "express";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { erc20Abi, formatEther, formatUnits, isAddress, parseEther, parseUnits, type Address } from "viem";
import { GuardController } from "@bloxchain/sdk";
import { publicClient, chain, OWNER, BROADCASTER, PROPOSER_AGENT, GUARDIAN_AGENT, RECOVERY, must, loadState, explorer, type Actor } from "./config.js";
import { AnalystAgent, ProposerAgent, GuardianAgent } from "./agents.js";
import { MANDATE, TRANSFER_SELECTOR } from "./mandate.js";
import * as lp from "./launchpad.js";
import * as dex from "./trading.js";
import * as dex4 from "./trading4.js";
import * as adao from "./agenticDao.js";
import { deployGovernor, governorPropose, governorVeto, governorExecute, readGovernor, GOVERNOR_ABI } from "./governor.js";

// The three autonomous agents, each with its OWN on-chain wallet (distinct addresses, each signs its own actions).
const ANALYST = PROPOSER_AGENT;   // proposes on-chain
const TREASURER = BROADCASTER;    // executes passed proposals on-chain
const GUARDIAN = GUARDIAN_AGENT;  // vetoes on-chain (= the governor's guardian role)
const AGENTS = [
  { role: "analyst", emoji: "🔎", actor: ANALYST, does: "watches the treasury & market and posts proposals on-chain" },
  { role: "treasurer", emoji: "🤖", actor: TREASURER, does: "executes passed proposals on-chain — only inside the Bloxchain allowlist" },
  { role: "guardian", emoji: "🛡️", actor: GUARDIAN, does: "can veto a sensitive proposal on-chain before it settles" },
] as const;

// On-chain proposal templates the AI analyst posts to a DAO's governor.
const ANALYST_ONCHAIN = [
  { title: "Raise swap fee to 1% during high volume", desc: "Analyst: 24h volume is elevated — a temporary fee bump funds the treasury and dampens dump pressure." },
  { title: "Buyback & burn 2% of treasury", desc: "Analyst: treasury is healthy and price is below the 7d average — a small buyback supports the floor." },
  { title: "Deepen the Uniswap pool", desc: "Analyst: thin liquidity is causing high slippage — add treasury ETH to the LP to tighten spreads." },
  { title: "Diversify 10% of treasury into stables", desc: "Analyst: reduce treasury volatility by parking a slice in stablecoins for runway." },
];

const PAYEE = "0x000000000000000000000000000000000000dEaD" as Address;
const NON_ALLOWLISTED = "0x00000000000000000000000000000000DeaDBeef" as Address;
const STATUS = ["UNDEFINED", "PENDING", "EXECUTING", "PROCESSING_PAYMENT", "CANCELLED", "COMPLETED", "FAILED"];

const { tokenAddress, accountAddress, usdcAddress, hookAddress, v4PoolId } = loadState();
const USDC_DECIMALS = 6;
const USDC_MINT_ABI = [{ type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [] }] as const;
// Uniswap v4 dynamic-fee hook (controller = Treasurer). Fee is in pips: 10000 = 1%, 3000 = 0.30%.
const HOOK_ABI = [
  { type: "function", name: "setFee", stateMutability: "nonpayable", inputs: [{ type: "uint24" }], outputs: [] },
  { type: "function", name: "currentFee", stateMutability: "view", inputs: [], outputs: [{ type: "uint24" }] },
  { type: "function", name: "controller", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
] as const;
const V4_POOL_MANAGER = "0xE03A1074c86CFeDd5C142C4F04F1a1536e203543";
async function readHookFee(): Promise<number> {
  if (!hookAddress) return 0;
  try { return Number(await publicClient.readContract({ address: hookAddress, abi: HOOK_ABI, functionName: "currentFee" })); } catch { return 0; }
}
/** Derive a target pool fee (pips) from a proposal title, or null if it isn't a fee proposal. */
function feeFromProposal(title: string): number | null {
  const t = title.toLowerCase();
  if (!/fee/.test(t)) return null;
  const m = t.match(/(\d+(?:\.\d+)?)\s*%/);
  if (m) return Math.min(100000, Math.round(parseFloat(m[1]) * 10000));
  if (/lower|reduce|cut|drop/.test(t)) return 3000;
  if (/raise|increase|high|bump/.test(t)) return 10000;
  return 5000;
}

// The flagship trades on Uniswap v4 (dynamic-fee hook pool) when a v4 pool id is set; else legacy v2.
const USE_V4 = !!v4PoolId;
async function flagPool(): Promise<{ exists: boolean; priceUsd?: string; usdcReserve?: string; tokenReserve?: string; pairUrl?: string }> {
  if (USE_V4) { const i = await dex4.poolInfo4(); return { exists: i.exists, priceUsd: i.priceUsd, usdcReserve: i.usdcReserve, tokenReserve: i.tokenReserve, pairUrl: i.poolUrl }; }
  return dex.poolInfo(tokenAddress!);
}
const flagBuy = (actor: Actor, usdc: string) => (USE_V4 ? dex4.buy4(actor, usdc) : dex.buy(actor, tokenAddress!, usdc));
const flagSell = (actor: Actor, tokens: string) => (USE_V4 ? dex4.sell4(actor, tokens) : dex.sell(actor, tokenAddress!, tokens));
const hasOnchain = Boolean(tokenAddress && accountAddress);
const owner = OWNER, proposer = PROPOSER_AGENT, guardian = GUARDIAN_AGENT;

// Seed a graduated flagship project bound to the real treasury (so the on-chain panel has a home).
if (accountAddress) lp.ensureFlagship(accountAddress);
lp.pruneSimLogs(); // drop stale sandbox ETH/fee log lines across all projects (platform is now real + USDC)

const app = express();
app.use(express.json());
// CORS — so the Vercel-hosted frontend (or any configured origin) can call this backend directly.
// Behind Vercel's same-origin /api proxy this is a no-op; it only matters for direct cross-origin calls.
// Set CORS_ORIGIN="https://agora.pierandrea.io,http://localhost:5173" to restrict; unset = reflect any origin.
const CORS_ALLOW = (process.env.CORS_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && (CORS_ALLOW.length === 0 || CORS_ALLOW.includes(origin))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "content-type");
  }
  if (req.method === "OPTIONS") { res.sendStatus(204); return; }
  next();
});
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
app.use(express.static(join(root, "web", "dist")));

const wrap = (fn: (req: express.Request, res: express.Response) => unknown) => async (req: express.Request, res: express.Response) => {
  try {
    res.json((await fn(req, res)) ?? { ok: true });
  } catch (e) {
    const err = e as { shortMessage?: string; message?: string; selector?: string };
    const msg = err?.shortMessage || err?.message || (err?.selector ? `revert ${err.selector}` : String(e));
    res.status(400).json({ ok: false, error: String(msg).split("\n")[0] });
  }
};

// ---------------- Launchpad ----------------
// The creator deploys the ERC-20 from THEIR OWN wallet (frontend) — expose the artifact + platform info for that.
const TOKEN_ARTIFACT = JSON.parse(readFileSync(join(root, "contracts", "TestToken.artifact.json"), "utf8"));
const GRAD_RESERVE_BPS = 3500; // 35% of supply the creator sends to the platform to seed the pool at graduation
app.get("/api/artifacts/token", wrap(() => TOKEN_ARTIFACT));
app.get("/api/platform", wrap(() => ({ owner: owner?.address ?? null, usdc: usdcAddress ?? null, reserveBps: GRAD_RESERVE_BPS })));

app.get("/api/projects", wrap(() => lp.listProjects()));
app.post(
  "/api/projects",
  wrap(async (req) => {
    const body = req.body || {};
    // The token is deployed + owned by the CREATOR's wallet (signed client-side). The server only records it.
    const tokenAddress = isAddress(String(body.tokenAddress || "")) ? (body.tokenAddress as Address) : undefined;
    const project = lp.createProject({ ...body, tokenAddress });
    if (tokenAddress) await ensureGovernor(project.id); // platform deploys the on-chain governor bound to the token
    return lp.getProject(project.id) ?? project;
  }),
);
app.get("/api/projects/:id", wrap((req) => lp.getProject(String(req.params.id)) ?? Promise.reject(new Error("not found"))));
app.post("/api/projects/:id/buy", wrap((req) => lp.buy(String(req.params.id), Number(req.body?.usdc ?? 500))));
app.post("/api/projects/:id/sell", wrap((req) => lp.sell(String(req.params.id), Number(req.body?.usdc ?? 200))));
app.post(
  "/api/projects/:id/graduate",
  wrap(async (req) => {
    const id = String(req.params.id);
    const p = lp.forceGraduate(id);
    let seedError: string | undefined;
    // Best-effort: seed a real Uniswap pool for the token so it has a live on-chain market.
    if (owner && p.tokenAddress && !p.onchainPair) {
      try {
        const o = must(owner, "owner");
        await dex.seedLiquidity(o, p.tokenAddress as Address, String(Math.floor(p.supply * 0.3)), "10000");
        const info = await dex.poolInfo(p.tokenAddress as Address);
        if (info.pair) lp.setPair(id, info.pair);
      } catch (e) {
        seedError = String(e instanceof Error ? e.message : e).split("\n")[0];
        console.error("pool seed failed:", seedError);
      }
    }
    return { ...(lp.getProject(id) ?? p), seedError };
  }),
);
app.post("/api/projects/:id/agent-tick", wrap((req) => lp.agentTick(String(req.params.id))));
app.post("/api/projects/:id/propose", wrap((req) => lp.addProposal(String(req.params.id), req.body?.title, req.body?.desc, req.body?.by || "owner")));
app.post("/api/projects/:id/execute", wrap((req) => lp.executeProposal(String(req.params.id), Number(req.body?.pid))));
app.post("/api/projects/:id/veto", wrap((req) => lp.vetoProposal(String(req.params.id), Number(req.body?.pid))));

/** The DAO's voting token: the created ERC-20, or the real AGT for the flagship. */
function daoToken(id: string): Address | undefined {
  const p = lp.getProject(id);
  return (p?.tokenAddress || (id === "agora-flagship" ? tokenAddress : undefined)) as Address | undefined;
}
async function votingPower(tok: Address | undefined, addr: string): Promise<number> {
  if (!tok || !isAddress(addr)) return 0;
  try {
    const bal = (await publicClient.readContract({ address: tok, abi: erc20Abi, functionName: "balanceOf", args: [addr as Address] })) as bigint;
    return Math.floor(Number(formatUnits(bal, 18)));
  } catch {
    return 0;
  }
}
// GET voting power (the connected wallet's on-chain token balance)
app.get("/api/projects/:id/power", wrap(async (req) => {
  const id = String(req.params.id);
  const tok = daoToken(id);
  const power = await votingPower(tok, String(req.query.addr || ""));
  return { power, token: tok, hasToken: !!tok };
}));
// token-weighted vote (weight = voter's on-chain balance; one vote per wallet)
app.post("/api/projects/:id/vote", wrap(async (req) => {
  const id = String(req.params.id);
  const voter = String(req.body?.voter || "");
  const tok = daoToken(id);
  const weight = (await votingPower(tok, voter)) || 1;
  return lp.vote(id, Number(req.body?.pid), !!req.body?.support, voter, weight);
}));
// ---------------- On-chain governance (MiniGovernor per DAO) ----------------
/** Deploy a governor for a DAO if it has a token but no governor yet, and seed one analyst proposal on-chain. */
async function ensureGovernor(id: string): Promise<void> {
  if (!owner) return;
  const p = lp.getProject(id);
  const tok = daoToken(id);
  if (!p || !tok || p.governor) return;
  try {
    const o = must(owner, "owner");
    const guardianAddr = (GUARDIAN?.address ?? o.address) as Address; // guardian agent can veto
    const g = await deployGovernor(o, tok, guardianAddr, p.supply || 1_000_000_000);
    lp.setGovernor(id, g.address, g.quorum);
    // The Analyst agent posts the DAO's first proposal from its OWN wallet.
    const idea = ANALYST_ONCHAIN[Math.floor(Math.random() * ANALYST_ONCHAIN.length)];
    await governorPropose(ANALYST ?? o, g.address as Address, idea.title, idea.desc);
    console.log(`🏛️  governor for ${p.symbol} → ${g.address} (quorum ${g.quorum}, guardian ${guardianAddr})`);
  } catch (e) {
    console.error("governor deploy failed:", String(e instanceof Error ? e.message : e).split("\n")[0]);
  }
}
// The agent roster + explicit capabilities (what each CAN and CANNOT do) so the UI is legible.
const AGENT_CAP: Record<string, { can: string[]; cannot: string[] }> = {
  analyst: {
    can: ["Post proposals on-chain to the Governor", "Watch the treasury & market to decide what to propose"],
    cannot: ["Vote", "Execute anything", "Move a single token"],
  },
  treasurer: {
    can: ["Execute proposals that passed quorum", "Trade the treasury on Uniswap (buyback / market-make)", "Submit allowlisted payments from the governed treasury"],
    cannot: ["Spend beyond the DAO-set USDC budget", "Pay any address outside the on-chain allowlist (reverts)", "Execute a proposal that hasn't passed"],
  },
  guardian: {
    can: ["Veto a proposal before it settles", "Cancel a pending treasury payment on-chain"],
    cannot: ["Propose", "Vote", "Move funds"],
  },
};
app.get("/api/agents", wrap(() => AGENTS.map((a) => ({ role: a.role, emoji: a.emoji, does: a.does, address: a.actor?.address ?? null, url: a.actor ? explorer(a.actor.address) : null, ...AGENT_CAP[a.role] }))));
// ---------------- "Plug any ERC20 → Agentic DAO" (new concept; each DAO = its own Bloxchain governed treasury) ----------------
app.get("/api/agentic", wrap(() => adao.listDaos()));
// Mint test USDC (open mint) to the platform funder so treasury/liquidity seeding always has funds.
app.post("/api/usdc/mint", wrap(async (req) => {
  if (!usdcAddress) throw new Error("USDC not deployed");
  const amount = Math.max(1, Math.min(10_000_000, Number(req.body?.amount) || 10_000));
  const o = must(owner, "owner");
  const h = await o.client.writeContract({ address: usdcAddress, abi: USDC_MINT_ABI, functionName: "mint", args: [o.address, parseUnits(String(Math.floor(amount)), USDC_DECIMALS)], account: o.client.account!, chain });
  await publicClient.waitForTransactionReceipt({ hash: h });
  const bal = (await publicClient.readContract({ address: usdcAddress, abi: erc20Abi, functionName: "balanceOf", args: [o.address] })) as bigint;
  return { ok: true, minted: amount, balance: formatUnits(bal, USDC_DECIMALS), txUrl: explorer(h) };
}));
app.post("/api/agentic/create", wrap(async (req) => {
  const b = req.body || {};
  if (!String(b.name || "").trim()) throw new Error("name required");
  return adao.createAgenticDao({ name: String(b.name), symbol: String(b.symbol || b.name), supply: Number(b.supply) || undefined, withTreasury: b.withTreasury !== false, depositToken: Number(b.depositToken) || undefined, depositUsdc: Number(b.depositUsdc) || undefined, withLiquidity: b.withLiquidity !== false, liqToken: Number(b.liqToken) || undefined, liqUsdc: Number(b.liqUsdc) || undefined, existingToken: b.existingToken ? String(b.existingToken) : undefined, creator: b.creator });
}));
app.get("/api/agentic/:id", wrap(async (req) => {
  const d = adao.getDao(String(req.params.id));
  if (!d) throw new Error("not found");
  const { usdcAddress } = loadState();
  let treasury: { token: string; usdc: string; eth: string } | null = null;
  if (d.account) {
    const [tok, usdc, eth] = await Promise.all([
      publicClient.readContract({ address: d.token, abi: erc20Abi, functionName: "balanceOf", args: [d.account] }) as Promise<bigint>,
      usdcAddress ? (publicClient.readContract({ address: usdcAddress, abi: erc20Abi, functionName: "balanceOf", args: [d.account] }) as Promise<bigint>) : Promise.resolve(0n),
      publicClient.getBalance({ address: d.account }),
    ]);
    treasury = { token: formatUnits(tok, 18), usdc: formatUnits(usdc, USDC_DECIMALS), eth: formatEther(eth) };
  }
  const pool = d.pair ? await dex.poolInfo(d.token as Address).catch(() => null) : null;
  const gov = await readGovernor(d.governor as Address).catch(() => ({ quorum: d.govQuorum, proposals: [] }));
  const agents = { analyst: ANALYST?.address ?? null, treasurer: TREASURER?.address ?? null, guardian: GUARDIAN?.address ?? null };
  return { ...d, accountUrl: d.account ? explorer(d.account) : null, tokenUrl: explorer(d.token), governorUrl: explorer(d.governor), pairUrl: d.pair ? explorer(d.pair) : null, treasury, pool, agents, ...gov };
}));
app.get("/api/agentic/:id/power", wrap(async (req) => {
  const d = adao.getDao(String(req.params.id));
  if (!d) throw new Error("not found");
  const power = await votingPower(d.token as Address, String(req.query.addr || ""));
  return { power, token: d.token };
}));
app.post("/api/agentic/:id/propose", wrap(async (req) => {
  const d = adao.getDao(String(req.params.id));
  if (!d) throw new Error("not found");
  const idea = ANALYST_ONCHAIN[Math.floor(Math.random() * ANALYST_ONCHAIN.length)];
  const hash = await governorPropose(must(ANALYST, "analyst"), d.governor as Address, idea.title, idea.desc);
  return { ok: true, title: idea.title, txUrl: explorer(hash) };
}));
app.post("/api/agentic/:id/execute", wrap(async (req) => {
  const d = adao.getDao(String(req.params.id));
  if (!d) throw new Error("not found");
  const { usdcAddress } = loadState();
  const hash = await governorExecute(must(TREASURER, "treasurer"), d.governor as Address, Number(req.body?.pid));
  // the Treasurer releases a USDC budget from THIS DAO's governed treasury (allowlist-enforced, time-locked, vetoable)
  let treasury: Record<string, unknown> | undefined;
  if (d.account) {
    try {
      const amount = parseUnits("2000", USDC_DECIMALS);
      const verdict = await new AnalystAgent(d.account as Address, OWNER!.address).assess(usdcAddress as Address, TREASURER!.address, amount);
      if (verdict.withinMandate) {
        const txId = await new ProposerAgent(must(proposer, "proposer"), d.account as Address).proposeTransfer(usdcAddress as Address, TREASURER!.address, amount);
        treasury = { txId: txId.toString(), note: "governed treasury released 2,000 USDC to the agent (allowlist-enforced, time-locked, guardian-vetoable)" };
      } else treasury = { blocked: true, note: "release outside the on-chain mandate" };
    } catch (e) { treasury = { error: String(e instanceof Error ? e.message : e).split("\n")[0] }; }
  } else {
    treasury = { note: "governance-only DAO — no governed treasury to release from (add one to unlock treasury ops)" };
  }
  return { ok: true, txUrl: explorer(hash), treasury };
}));
app.post("/api/agentic/:id/veto", wrap(async (req) => {
  const d = adao.getDao(String(req.params.id));
  if (!d) throw new Error("not found");
  const hash = await governorVeto(must(GUARDIAN, "guardian"), d.governor as Address, Number(req.body?.pid));
  return { ok: true, txUrl: explorer(hash) };
}));

// Let the Analyst agent post a proposal on-chain on demand (demo button).
app.post("/api/projects/:id/agents/analyst-propose", wrap(async (req) => {
  const p = lp.getProject(String(req.params.id));
  if (!p?.governor) throw new Error("this DAO has no on-chain governor");
  const idea = ANALYST_ONCHAIN[Math.floor(Math.random() * ANALYST_ONCHAIN.length)];
  const hash = await governorPropose(must(ANALYST, "analyst agent"), p.governor as Address, idea.title, idea.desc);
  return { ok: true, title: idea.title, txUrl: explorer(hash), by: ANALYST?.address };
}));

// Send a call we EXPECT to revert on-chain (bypass gas estimation so it actually lands as a reverted tx = proof).
async function sendExpectRevert(actor: Actor, address: Address, functionName: string, args: unknown[]): Promise<{ hash?: string; reverted: boolean }> {
  try {
    const hash = await actor.client.writeContract({ address, abi: GOVERNOR_ABI, functionName, args, account: actor.client.account!, chain, gas: 250_000n });
    const rc = await publicClient.waitForTransactionReceipt({ hash });
    return { hash, reverted: rc.status === "reverted" };
  } catch {
    return { reverted: true }; // reverted at estimation/send — still a blocked action
  }
}

// Demonstrate a GUARDRAIL: make an agent attempt a forbidden action and show the on-chain block.
app.post("/api/projects/:id/agents/try-forbidden", wrap(async (req) => {
  const role = String(req.body?.role || "");
  const p = lp.getProject(String(req.params.id));
  if (!p?.governor) throw new Error("this DAO has no on-chain governor");
  if (role === "analyst" || role === "guardian") {
    const g = await readGovernor(p.governor as Address);
    const act = g.proposals.find((x) => x.state === "active");
    if (!act) return { reverted: false, note: "no active proposal to try on — click “draft a proposal” first" };
    if (role === "analyst") {
      const r = await sendExpectRevert(must(ANALYST, "analyst"), p.governor as Address, "castVote", [BigInt(act.id), true]);
      return { ...r, reason: "the Analyst wallet holds 0 $AGT → castVote reverts (no voting power)", url: r.hash ? explorer(r.hash) : undefined };
    }
    const r = await sendExpectRevert(must(GUARDIAN, "guardian"), p.governor as Address, "execute", [BigInt(act.id)]);
    return { ...r, reason: "the proposal hasn't passed quorum → execute reverts (not passed)", url: r.hash ? explorer(r.hash) : undefined };
  }
  if (role === "treasurer") {
    if (!hasOnchain) throw new Error("the on-chain treasury lives on the flagship DAO");
    const { hash, reverted } = await new ProposerAgent(must(proposer, "proposer"), accountAddress!).attemptForbidden(NON_ALLOWLISTED, PAYEE, parseUnits("100", 18));
    return { reverted, reason: "the payee is not in the on-chain allowlist → the governed treasury refuses the transfer", url: explorer(hash) };
  }
  throw new Error("unknown role");
}));
// Read the on-chain proposal set for a DAO straight from its governor contract.
app.get("/api/projects/:id/gov", wrap(async (req) => {
  const p = lp.getProject(String(req.params.id));
  const agents = { analyst: ANALYST?.address ?? null, treasurer: TREASURER?.address ?? null, guardian: GUARDIAN?.address ?? null };
  if (!p?.governor) return { governor: null, quorum: p?.govQuorum ?? null, token: daoToken(String(req.params.id)), agents, proposals: [] };
  const g = await readGovernor(p.governor as Address);
  return { governor: p.governor, token: daoToken(String(req.params.id)), agents, ...g };
}));
// Owner opens a proposal on-chain (signed by the human DAO owner's wallet).
app.post("/api/projects/:id/gov/propose", wrap(async (req) => {
  const p = lp.getProject(String(req.params.id));
  if (!p?.governor) throw new Error("this DAO has no on-chain governor");
  const title = String(req.body?.title || "").slice(0, 80);
  const desc = String(req.body?.desc || "").slice(0, 240);
  if (!title) throw new Error("title required");
  const hash = await governorPropose(must(owner, "owner"), p.governor as Address, title, desc);
  return { ok: true, txUrl: explorer(hash) };
}));
// Real on-chain treasury snapshot: the governed account's live ETH + token balance, plus real Uniswap pool reserves.
app.get("/api/projects/:id/treasury", wrap(async (req) => {
  const id = String(req.params.id);
  const p = lp.getProject(id);
  const tok = daoToken(id);
  const acct = p?.onchainTreasury as Address | undefined;
  let ethBalance: string | undefined, tokenBalance: string | undefined, accountUrl: string | undefined;
  let usdcBalance: string | undefined;
  if (acct) {
    const [bal, tb, ub] = await Promise.all([
      publicClient.getBalance({ address: acct }),
      tok ? (publicClient.readContract({ address: tok, abi: erc20Abi, functionName: "balanceOf", args: [acct] }) as Promise<bigint>) : Promise.resolve(0n),
      usdcAddress ? (publicClient.readContract({ address: usdcAddress, abi: erc20Abi, functionName: "balanceOf", args: [acct] }) as Promise<bigint>) : Promise.resolve(0n),
    ]);
    ethBalance = formatEther(bal);
    tokenBalance = formatUnits(tb, 18);
    usdcBalance = formatUnits(ub, USDC_DECIMALS);
    accountUrl = explorer(acct);
  }
  let liqUsdc: string | undefined, liqToken: string | undefined, priceUsd: string | undefined, pairUrl: string | undefined;
  if (tok) {
    const info = (tok.toLowerCase() === tokenAddress?.toLowerCase() ? await flagPool().catch(() => null) : await dex.poolInfo(tok).catch(() => null));
    if (info?.exists) { liqUsdc = info.usdcReserve; liqToken = info.tokenReserve; priceUsd = info.priceUsd; pairUrl = info.pairUrl; }
  }
  return { real: !!acct, hasPool: !!liqUsdc, account: acct, accountUrl, ethBalance, tokenBalance, usdcBalance, liqUsdc, liqToken, priceUsd, pairUrl, symbol: p?.symbol };
}));
// Treasurer executes a passed proposal: governor.execute() AND, for a DAO with a real Bloxchain
// treasury, a real allowlisted payment from that treasury. Shared by the endpoint and the heartbeat.
// A passed proposal, once executed, re-tunes the Treasurer bot's REAL on-chain trading (budget/strategy).
function applyGovernanceToBot(title: string): string {
  const t = title.toLowerCase();
  if (/pause|halt|stop/.test(t)) { bot.enabled = false; return "paused the treasurer bot"; }
  if (/band|widen|volatil/.test(t)) { bot.band = Math.min(0.06, bot.band + 0.01); bot.enabled = true; return `widened the rebalance band to ${(bot.band * 100).toFixed(1)}%`; }
  if (/buyback|deepen|liquidity|budget|grant|fund|burn|stable|diversif/.test(t)) { bot.budgetUsdc += 10_000; bot.enabled = true; return "allocated +10,000 USDC to the treasurer's buyback budget"; }
  bot.enabled = true; return "kept the treasurer bot active";
}

async function treasurerExecute(p: lp.Project, pid: number) {
  const hash = await governorExecute(must(TREASURER, "treasurer agent"), p.governor as Address, pid);
  // Re-tune the trading bot from the executed proposal's intent (governance → real trading behaviour).
  let botChange: string | undefined, feeChange: string | undefined;
  try {
    const g = await readGovernor(p.governor as Address);
    const prop = g.proposals.find((x) => x.id === pid);
    if (prop) {
      botChange = applyGovernanceToBot(prop.title);
      lp.botLog(p.id, "agent", `Treasurer executed “${prop.title}” → ${botChange}`, explorer(hash));
      // If it's a fee proposal, the Treasurer sets the v4 pool fee ON-CHAIN via the hook (it's the hook's controller).
      const targetFee = feeFromProposal(prop.title);
      if (targetFee != null && hookAddress && TREASURER) {
        try {
          const fh = await TREASURER.client.writeContract({ address: hookAddress, abi: HOOK_ABI, functionName: "setFee", args: [targetFee], account: TREASURER.client.account!, chain });
          await publicClient.waitForTransactionReceipt({ hash: fh });
          feeChange = `set the v4 pool fee → ${(targetFee / 10000).toFixed(2)}%`;
          lp.botLog(p.id, "agent", `Treasurer ${feeChange} on-chain (Uniswap v4 hook)`, explorer(fh));
        } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }
  let treasury: Record<string, unknown> | undefined;
  if (hasOnchain && p.onchainTreasury) {
    try {
      // The governed (cold) treasury RELEASES a USDC operating budget to the Treasurer's hot wallet — through
      // the Bloxchain governed flow: proposer-requested, allowlist-enforced, time-locked, guardian-vetoable.
      const o = must(owner, "owner"), pr = must(proposer, "proposer");
      const hot = (TREASURER?.address ?? PAYEE) as Address;
      const token = (usdcAddress ?? tokenAddress!) as Address;
      const amount = usdcAddress ? parseUnits("5000", USDC_DECIMALS) : parseUnits("100", 18);
      const verdict = await new AnalystAgent(accountAddress!, o.address).assess(token, hot, amount);
      if (verdict.withinMandate) {
        const txId = await new ProposerAgent(pr, accountAddress!).proposeTransfer(token, hot, amount);
        treasury = { txId: txId.toString(), amount: usdcAddress ? "5000 USDC" : "100 AGT", note: "governed treasury released a budget to the trading agent (cold→hot) — allowlist-enforced, time-locked, guardian can veto" };
      } else {
        treasury = { blocked: true, note: "treasury release refused — outside the on-chain mandate" };
      }
    } catch (e) {
      treasury = { error: String(e instanceof Error ? e.message : e).split("\n")[0] };
    }
  }
  return { hash, treasury, botChange, feeChange };
}
// Treasurer agent executes a passed proposal on-chain (signed by the treasurer's OWN wallet).
app.post("/api/projects/:id/gov/execute", wrap(async (req) => {
  const p = lp.getProject(String(req.params.id));
  if (!p?.governor) throw new Error("this DAO has no on-chain governor");
  const { hash, treasury, botChange, feeChange } = await treasurerExecute(p, Number(req.body?.pid));
  return { ok: true, txUrl: explorer(hash), by: TREASURER?.address, treasury, botChange, feeChange };
}));
// Live Uniswap v4 dynamic-fee hook state (controller = Treasurer).
app.get("/api/hook", wrap(async () => {
  if (!hookAddress) return { available: false };
  const fee = await readHookFee();
  return { available: true, address: hookAddress, controller: TREASURER?.address ?? null, fee, feePct: (fee / 10000).toFixed(2), url: explorer(hookAddress), poolId: v4PoolId ?? null, poolManager: V4_POOL_MANAGER };
}));
// Guardian agent vetoes on-chain (signed by the guardian's OWN wallet).
app.post("/api/projects/:id/gov/veto", wrap(async (req) => {
  const p = lp.getProject(String(req.params.id));
  if (!p?.governor) throw new Error("this DAO has no on-chain governor");
  const hash = await governorVeto(must(GUARDIAN, "guardian agent"), p.governor as Address, Number(req.body?.pid));
  return { ok: true, txUrl: explorer(hash), by: GUARDIAN?.address };
}));
app.get(
  "/api/feed",
  wrap(() => {
    const entries = lp
      .listProjects()
      .flatMap((p) => (p.log || []).filter((l) => l.who === "agent").map((l) => ({ t: l.t, who: p.symbol, msg: l.msg, url: l.url })));
    entries.sort((a, b) => b.t - a.t);
    return entries.slice(0, 40);
  }),
);

// ---------------- On-chain proof (real, Bloxchain / Sepolia) ----------------
app.get(
  "/api/onchain/state",
  wrap(async () => {
    if (!hasOnchain) return { available: false };
    const o = must(owner, "owner");
    const guard = new GuardController(publicClient, undefined, accountAddress!, chain, o.address);
    const balance = (await publicClient.readContract({ address: tokenAddress!, abi: erc20Abi, functionName: "balanceOf", args: [accountAddress!] })) as bigint;
    const allowlist = await guard.getFunctionWhitelistTargets(TRANSFER_SELECTOR, o.address).catch(() => [] as Address[]);
    let pending: { id: string; status: string; target?: string }[] = [];
    try {
      const ids = await guard.getPendingTransactions(o.address);
      pending = await Promise.all(
        ids.map(async (id) => {
          try {
            const t = (await guard.getTransaction(id, o.address)) as { status?: number; params?: { target?: string } };
            return { id: id.toString(), status: STATUS[Number(t.status ?? 0)] ?? String(t.status), target: t.params?.target };
          } catch {
            return { id: id.toString(), status: "PENDING" };
          }
        }),
      );
    } catch {
      /* role-gated / stale */
    }
    return {
      available: true,
      account: accountAddress,
      token: tokenAddress,
      balance: formatUnits(balance, 18),
      allowlist,
      accountUrl: explorer(accountAddress!),
      mandate: MANDATE.describe(tokenAddress!),
      pending: pending.filter((p) => p.status === "PENDING"),
    };
  }),
);

app.post(
  "/api/onchain/propose",
  wrap(async (req) => {
    const o = must(owner, "owner"), pr = must(proposer, "proposer");
    const amount = parseUnits(String(req.body?.amount ?? "100"), 18);
    const verdict = await new AnalystAgent(accountAddress!, o.address).assess(tokenAddress!, PAYEE, amount);
    if (!verdict.withinMandate) return { ok: false, verdict };
    const txId = await new ProposerAgent(pr, accountAddress!).proposeTransfer(tokenAddress!, PAYEE, amount);
    return { ok: true, txId: txId.toString(), verdict };
  }),
);

app.post(
  "/api/onchain/attempt-drain",
  wrap(async () => {
    const pr = must(proposer, "proposer");
    const { hash, reverted } = await new ProposerAgent(pr, accountAddress!).attemptForbidden(NON_ALLOWLISTED, PAYEE, parseUnits("100", 18));
    return { ok: true, hash, reverted, url: explorer(hash) };
  }),
);

app.post(
  "/api/onchain/cancel",
  wrap(async (req) => {
    const g = must(guardian, "guardian");
    const hash = await new GuardianAgent(g, accountAddress!).cancel(BigInt(req.body.txId));
    return { ok: true, hash, url: explorer(hash) };
  }),
);

// ---------------- Faucet (real) — a separate wallet, funded by the owner, claimable by anyone ----------------
const FAUCET = RECOVERY; // a dedicated wallet, kept separate from the treasury roles
const CLAIM_AGT = "1000";
const CLAIM_USDC = "10000";
const CLAIM_ETH = "0.02";
const claimsFile = join(root, "faucet.claims.local.json");
const readClaims = (): Record<string, number> => (existsSync(claimsFile) ? JSON.parse(readFileSync(claimsFile, "utf8")) : {});
const writeClaims = (c: Record<string, number>) => writeFileSync(claimsFile, JSON.stringify(c, null, 2));

app.get(
  "/api/faucet",
  wrap(async () => {
    if (!FAUCET || !tokenAddress) return { available: false };
    const [agt, eth] = await Promise.all([
      publicClient.readContract({ address: tokenAddress, abi: erc20Abi, functionName: "balanceOf", args: [FAUCET.address] }) as Promise<bigint>,
      publicClient.getBalance({ address: FAUCET.address }),
    ]);
    return {
      available: true,
      address: FAUCET.address,
      url: explorer(FAUCET.address),
      agt: formatUnits(agt, 18),
      eth: formatEther(eth),
      usdc: usdcAddress ? explorer(usdcAddress) : null,
      drip: { agt: CLAIM_AGT, usdc: CLAIM_USDC, eth: CLAIM_ETH },
    };
  }),
);

app.post(
  "/api/faucet/claim",
  wrap(async (req) => {
    const f = must(FAUCET, "faucet");
    const to = String(req.body?.address ?? "").trim();
    if (!isAddress(to)) throw new Error("enter a valid wallet address (0x…)");
    const claims = readClaims();
    if (claims[to.toLowerCase()]) throw new Error("this address already claimed from the faucet");
    if (!tokenAddress) throw new Error("token not configured");
    // 1) send test tokens, 2) send a little ETH for gas so the wallet can actually trade
    const tokenHash = await f.client.writeContract({
      address: tokenAddress,
      abi: erc20Abi,
      functionName: "transfer",
      args: [to as Address, parseUnits(CLAIM_AGT, 18)],
      account: f.client.account!,
      chain,
    });
    const ethHash = await f.client.sendTransaction({ account: f.client.account!, chain, to: to as Address, value: parseEther(CLAIM_ETH) });
    // 3) mint fake USDC (the platform quote asset) straight to the claimer
    let usdcUrl: string | undefined;
    if (usdcAddress) {
      const usdcHash = await f.client.writeContract({ address: usdcAddress, abi: USDC_MINT_ABI, functionName: "mint", args: [to as Address, parseUnits(CLAIM_USDC, USDC_DECIMALS)], account: f.client.account!, chain });
      usdcUrl = explorer(usdcHash);
    }
    await publicClient.waitForTransactionReceipt({ hash: tokenHash });
    claims[to.toLowerCase()] = Date.now();
    writeClaims(claims);
    return { ok: true, to, agt: CLAIM_AGT, usdc: CLAIM_USDC, eth: CLAIM_ETH, tokenUrl: explorer(tokenHash), ethUrl: explorer(ethHash), usdcUrl };
  }),
);

// ---------------- Real Uniswap v2 trading (TOKEN/USDC pool on Sepolia) ----------------
app.get(
  "/api/pool",
  wrap(async () => {
    if (!tokenAddress) return { exists: false };
    const info = await flagPool();
    return { ...info, token: tokenAddress, usdc: usdcAddress, v4: USE_V4, key: USE_V4 ? dex4.v4Key() : undefined, router: USE_V4 ? undefined : dex.V2_ROUTER, hook: USE_V4 ? hookAddress : undefined };
  }),
);
app.post(
  "/api/pool/buy",
  wrap(async (req) => {
    const o = must(owner, "owner");
    const r = await flagBuy(o, String(req.body?.usdc ?? "100"));
    return { ok: true, ...r };
  }),
);
app.post(
  "/api/pool/sell",
  wrap(async (req) => {
    const o = must(owner, "owner");
    const r = await flagSell(o, String(req.body?.tokens ?? "2000"));
    return { ok: true, ...r };
  }),
);

// ---------------- The Treasurer trading bot (real on-chain, from its own hot wallet) ----------------
// Strategy: market-make around an EMA reference (two-sided) with a buyback bias on dips. Bounded by a USDC budget.
const bot = { enabled: true, band: 0.02, ema: 0, clipUsdc: "200", clipAgt: "400", budgetUsdc: 50_000, spentUsdc: 0, trades: 0, lastAction: null as null | { side: string; kind: string; price: number; url: string; t: number } };
let botTick = 0;
let botBusy = false; // serialize treasurer swaps so the wallet never races its own nonce

async function botTradeStep(priceUsd: number): Promise<{ ok: boolean; error?: string }> {
  if (!priceUsd || !tokenAddress || !TREASURER) return { ok: false, error: "not ready" };
  if (botBusy) return { ok: false, error: "a trade is already in flight" };
  botBusy = true;
  try {
    const ref = bot.ema || priceUsd; // decide against the PREVIOUS reference so dips/rips breach the band
    const lo = ref * (1 - bot.band), hi = ref * (1 + bot.band);
    let side: "buy" | "sell", kind: string;
    if (priceUsd < lo && bot.spentUsdc < bot.budgetUsdc) { side = "buy"; kind = "BUYBACK"; }
    else if (priceUsd > hi) { side = "sell"; kind = "TRIM"; }
    else { side = Math.random() < 0.5 ? "buy" : "sell"; kind = "market-make"; }
    if (side === "buy" && bot.spentUsdc >= bot.budgetUsdc) { side = "sell"; kind = "TRIM"; }
    bot.ema = ref * 0.85 + priceUsd * 0.15; // update the reference AFTER deciding
    // dex.buy/sell THROW if the swap reverts on-chain → we only log confirmed, successful swaps.
    const r = side === "buy" ? await flagBuy(TREASURER, bot.clipUsdc) : await flagSell(TREASURER, bot.clipAgt);
    if (side === "buy") bot.spentUsdc += Number(bot.clipUsdc);
    bot.trades++;
    bot.lastAction = { side, kind, price: priceUsd, url: r.url, t: Date.now() };
    const msg = side === "buy"
      ? `Treasurer ${kind}: bought AGT with ${bot.clipUsdc} USDC @ $${priceUsd.toFixed(4)} (ref $${bot.ema.toFixed(4)})`
      : `Treasurer ${kind}: sold ${bot.clipAgt} AGT → USDC @ $${priceUsd.toFixed(4)} (ref $${bot.ema.toFixed(4)})`;
    lp.botLog("agora-flagship", "agent", msg, r.url);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e instanceof Error ? e.message : e).split("\n")[0] };
  } finally {
    botBusy = false;
  }
}

app.get("/api/bot", wrap(() => ({ ...bot, wallet: TREASURER?.address, budgetLeft: Math.max(0, bot.budgetUsdc - bot.spentUsdc) })));
app.post("/api/bot/config", wrap((req) => {
  if (typeof req.body?.enabled === "boolean") bot.enabled = req.body.enabled;
  if (req.body?.band) bot.band = Math.max(0.005, Math.min(0.2, Number(req.body.band)));
  if (req.body?.budgetUsdc) bot.budgetUsdc = Math.max(0, Number(req.body.budgetUsdc));
  return { ok: true, ...bot };
}));
app.post("/api/bot/tick", wrap(async () => { // force one trade now (demo)
  if (!tokenAddress) throw new Error("no token");
  const pool = await flagPool();
  if (!pool.exists || !pool.priceUsd) throw new Error("pool not live");
  const r = await botTradeStep(Number(pool.priceUsd));
  if (!r.ok) throw new Error(r.error || "trade failed");
  return { ok: true, lastAction: bot.lastAction };
}));

// Agent heartbeat — one timer drives everything (serialized, so the treasurer wallet never races its own nonce).
if (accountAddress) {
  void ensureGovernor("agora-flagship"); // give the flagship an on-chain governor on first boot
  setInterval(async () => {
    try {
      const f = lp.getProject("agora-flagship");
      if (!f || f.state !== "graduated" || !tokenAddress) return;
      const pool = await flagPool();
      if (pool.exists && pool.priceUsd) lp.pushPrice("agora-flagship", Number(pool.priceUsd));
      // Treasurer bot trades a real swap roughly every ~70s.
      botTick++;
      if (bot.enabled && pool.exists && pool.priceUsd && botTick % 7 === 0) await botTradeStep(Number(pool.priceUsd));
      if (f.governor) {
        // The Analyst agent occasionally posts a NEW proposal on-chain for holders to vote on.
        if (ANALYST && Math.random() < 0.12) {
          const idea = ANALYST_ONCHAIN[Math.floor(Math.random() * ANALYST_ONCHAIN.length)];
          try { const h = await governorPropose(ANALYST, f.governor as Address, idea.title, idea.desc); lp.botLog("agora-flagship", "agent", `Analyst proposed “${idea.title}” on-chain`, explorer(h)); } catch { /* ignore */ }
        }
        // The Treasurer agent auto-executes passed proposals (full execute + real treasury payment).
        if (TREASURER && Math.random() < 0.25) {
          const g = await readGovernor(f.governor as Address).catch(() => null);
          const passed = g?.proposals.find((pr) => pr.state === "passed");
          if (passed) await treasurerExecute(f, passed.id).catch(() => {});
        }
      }
    } catch {
      /* ignore */
    }
  }, 10_000);
}

// SPA fallback — serve the React app for any non-API GET.
app.use((req, res, next) => {
  if (req.method === "GET" && !req.path.startsWith("/api")) res.sendFile(join(root, "web", "dist", "index.html"));
  else next();
});

const PORT = Number(process.env.PORT) || 5173;
app.listen(PORT, () => console.log(`\n🚀  Agora Launchpad →  http://localhost:${PORT}\n`));
