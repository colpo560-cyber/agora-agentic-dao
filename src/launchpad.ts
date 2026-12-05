/**
 * Launchpad simulation engine — the full project lifecycle, testable from the browser with no keys:
 *   mint → bonding-curve raise → graduation (pool + treasury) → agent-managed DAO.
 *
 * This is the SANDBOX layer (instant, in-memory + JSON). The on-chain enforcement (Bloxchain governed
 * treasury on Sepolia) is wired separately in server.ts so the product also proves itself for real.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export interface Milestone {
  name: string;
  kind: "holders" | "volume" | "raised";
  target: number;
  done: boolean;
  reward: number; // treasury unlocked (sim ETH) when hit
}

export interface Proposal {
  id: number;
  title: string;
  desc: string;
  by: string; // author: "analyst" (AI-drafted) | "owner"
  for: number;
  against: number;
  quorum: number; // voting power (token units) needed to pass
  voters: string[]; // wallet addresses that already voted (one vote each)
  state: "active" | "passed" | "executed" | "vetoed";
  t: number;
}

export interface Project {
  id: string;
  name: string;
  symbol: string;
  creatorAddr?: string;
  proposals: Proposal[];
  description?: string;
  image?: string;
  tokenAddress?: string;
  onchainPair?: string;
  governor?: string; // MiniGovernor contract — on-chain proposals + token-weighted tally
  govQuorum?: string; // quorum in token units
  priceHistory: { t: number; price: number }[];
  trades: { t: number; side: "buy" | "sell"; eth: number; trader: string }[];
  holderList: { addr: string; tokens: number }[];
  createdAt: number;
  // raise
  state: "raising" | "graduated";
  target: number; // graduation threshold in sim ETH
  raised: number;
  supply: number;
  tokensSold: number;
  holders: number;
  priceEth: number;
  volume: number;
  // post-graduation
  treasury: number; // sim ETH held by the governed treasury
  liquidity: number; // sim ETH in the Uniswap v4 pool
  feeBps: number; // dynamic fee the agent manages (anti-dump)
  milestones: Milestone[];
  // governance
  onchainTreasury?: string; // the real Bloxchain account this project is bound to (flagship only)
  log: { t: number; who: string; msg: string; url?: string }[];
}

const P0 = 0.00002; // starting token price (sim ETH)
const SLOPE = 4; // price multiplier across the curve

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const STORE = join(root, "launchpad.local.json");

function load(): Project[] {
  if (!existsSync(STORE)) return [];
  const ps = JSON.parse(readFileSync(STORE, "utf8")) as Project[];
  for (const p of ps) {
    if (!Array.isArray(p.priceHistory)) p.priceHistory = [{ t: p.createdAt || Date.now(), price: P0 }];
    if (!Array.isArray(p.trades)) p.trades = [];
    if (!Array.isArray(p.holderList)) p.holderList = [];
    if (!Array.isArray(p.proposals) || p.proposals.length === 0) p.proposals = defaultProposals(p.symbol);
    else for (const pr of p.proposals) { if (typeof pr.quorum !== "number") pr.quorum = 1000; if (!Array.isArray(pr.voters)) pr.voters = []; }
  }
  return ps;
}
function save(projects: Project[]) {
  writeFileSync(STORE, JSON.stringify(projects, null, 2));
}

let projects = load();

function slug(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
  let s = base;
  let i = 1;
  while (projects.some((p) => p.id === s)) s = `${base}-${i++}`;
  return s;
}

function logline(p: Project, who: string, msg: string, url?: string) {
  p.log.unshift({ t: Date.now(), who, msg, url });
  p.log = p.log.slice(0, 40);
}

/** Append a log line to a project's feed from outside (e.g. the on-chain trading bot). `url` = proof tx. */
export function botLog(id: string, who: string, msg: string, url?: string) {
  const p = getProject(id);
  if (p) { logline(p, who, msg, url); save(projects); }
}

/** Drop stale sandbox log lines now that the platform is real and USDC-quoted. */
const SIM_LOG = /\bETH\b|trading fees|Injected|deepen|liquidity|swap fee|market-making|fee hook/i;
export function pruneSimLogs() {
  let changed = false;
  for (const p of projects) {
    const before = p.log.length;
    p.log = p.log.filter((l) => !SIM_LOG.test(l.msg));
    if (p.log.length !== before) changed = true;
  }
  if (changed) save(projects);
}

function defaultMilestones(target: number): Milestone[] {
  return [
    { name: "100 holders", kind: "holders", target: 100, done: false, reward: target * 0.1 },
    { name: "Volume ≥ 50 ETH", kind: "volume", target: 50, done: false, reward: target * 0.15 },
    { name: "Fully raised", kind: "raised", target, done: false, reward: target * 0.2 },
  ];
}

function defaultProposals(symbol: string): Proposal[] {
  const t = Date.now();
  return [
    { id: 1, title: "Deepen the Uniswap pool", desc: `The Analyst flagged thin liquidity — deploy 20% of the treasury into $${symbol}/ETH to cut volatility.`, by: "analyst", for: 0, against: 0, quorum: 1000, voters: [], state: "active", t },
    { id: 2, title: "Fund a community grants round", desc: `Allocate 5% of the treasury to builders in the $${symbol} ecosystem.`, by: "owner", for: 0, against: 0, quorum: 1000, voters: [], state: "active", t },
  ];
}

const ANALYST_IDEAS = [
  { title: "Raise the swap fee while volume is high", desc: "Volume spiked — the Analyst recommends a temporary fee bump to capture value and deter dumps." },
  { title: "Buy back & burn 1% of supply", desc: "Treasury is healthy — the Analyst proposes a buyback to support the price." },
  { title: "Diversify 10% of treasury into stables", desc: "The Analyst flagged concentration risk — move part of the treasury to stablecoins." },
  { title: "Widen the liquidity band", desc: "Spreads are widening — the Analyst proposes adding liquidity to tighten the market." },
];

export function listProjects(): Project[] {
  return projects;
}
export function getProject(id: string): Project | undefined {
  return projects.find((p) => p.id === id);
}

export function createProject(input: {
  name: string;
  symbol: string;
  description?: string;
  image?: string;
  supply?: number;
  target?: number;
  prebuy?: number;
  tokenAddress?: string;
  creatorAddr?: string;
}): Project {
  const target = input.target ?? 10000;
  const p: Project = {
    id: slug(input.name),
    name: input.name.slice(0, 40),
    symbol: (input.symbol || input.name).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) || "TKN",
    description: (input.description || "").slice(0, 280) || undefined,
    image: (input.image || "").slice(0, 400) || undefined,
    tokenAddress: input.tokenAddress,
    creatorAddr: input.creatorAddr,
    proposals: [],
    priceHistory: [{ t: Date.now(), price: P0 }],
    trades: [],
    holderList: [],
    createdAt: Date.now(),
    state: "raising",
    target,
    raised: 0,
    supply: input.supply ?? 1_000_000_000,
    tokensSold: 0,
    holders: 0,
    priceEth: P0,
    volume: 0,
    treasury: 0,
    liquidity: 0,
    feeBps: 100,
    milestones: defaultMilestones(target),
    log: [],
  };
  p.proposals = defaultProposals(p.symbol);
  logline(p, "launchpad", `${p.symbol} minted — ${p.supply.toLocaleString("en-US")} supply on a bonding curve`);
  projects.unshift(p);
  save(projects);
  const prebuy = Number(input.prebuy) || 0;
  if (prebuy > 0) {
    logline(p, "creator", `Creator pre-bought ${prebuy} USDC at launch`);
    return buy(p.id, prebuy);
  }
  return p;
}

function pushHist(p: Project, price: number) {
  p.priceHistory.push({ t: Date.now(), price });
  if (p.priceHistory.length > 140) p.priceHistory.shift();
}

function randAddr(): string {
  let s = "0x";
  for (let i = 0; i < 40; i++) s += "0123456789abcdef"[Math.floor(Math.random() * 16)];
  return s;
}
function recordTrade(p: Project, side: "buy" | "sell", eth: number, tokens: number) {
  const trader = randAddr();
  p.trades.unshift({ t: Date.now(), side, eth, trader });
  p.trades = p.trades.slice(0, 25);
  if (side === "buy") {
    p.holderList.push({ addr: trader, tokens });
    p.holderList.sort((a, b) => b.tokens - a.tokens);
    p.holderList = p.holderList.slice(0, 15);
  } else if (p.holderList.length) {
    p.holderList[0].tokens = Math.max(0, p.holderList[0].tokens - tokens);
    p.holderList = p.holderList.filter((h) => h.tokens > 1).slice(0, 15);
  }
}

/** Push an external (e.g. live Uniswap) price point onto a project's chart. */
export function pushPrice(id: string, price: number) {
  const p = getProject(id);
  if (!p || !(price > 0)) return;
  pushHist(p, price);
  save(projects);
}

export function addProposal(id: string, title: string, desc: string, by: string): Project {
  const p = must(id);
  const pid = p.proposals.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  p.proposals.unshift({ id: pid, title: String(title || "Untitled").slice(0, 80), desc: String(desc || "").slice(0, 240), by, for: 0, against: 0, quorum: 1000, voters: [], state: "active", t: Date.now() });
  logline(p, by === "analyst" ? "agent" : "owner", `New proposal #${pid}: ${title}`);
  save(projects);
  return p;
}
/** Token-weighted vote. `weight` is the voter's on-chain token balance (computed server-side). */
export function vote(id: string, pid: number, support: boolean, voter?: string, weight = 1): Project {
  const p = must(id);
  const pr = p.proposals.find((x) => x.id === Number(pid));
  if (!pr) throw new Error("no such proposal");
  if (pr.state !== "active") throw new Error("voting is closed on this proposal");
  const v = (voter || "").toLowerCase();
  if (v && pr.voters.includes(v)) throw new Error("this wallet already voted");
  if (v) pr.voters.push(v);
  const w = Math.max(1, Math.round(weight || 1));
  if (support) pr.for += w;
  else pr.against += w;
  if (pr.for >= pr.quorum) {
    pr.state = "passed";
    logline(p, "owner", `Proposal #${pid} reached quorum — passed`);
  }
  save(projects);
  return p;
}
export function executeProposal(id: string, pid: number): Project {
  const p = must(id);
  const pr = p.proposals.find((x) => x.id === Number(pid));
  if (!pr) throw new Error("no such proposal");
  pr.state = "executed";
  logline(p, "agent", `Treasurer executed proposal #${pid}: ${pr.title}`);
  save(projects);
  return p;
}
export function vetoProposal(id: string, pid: number): Project {
  const p = must(id);
  const pr = p.proposals.find((x) => x.id === Number(pid));
  if (!pr) throw new Error("no such proposal");
  pr.state = "vetoed";
  logline(p, "agent", `Guardian vetoed proposal #${pid}: ${pr.title}`);
  save(projects);
  return p;
}
/** The Analyst agent occasionally drafts a data-driven proposal for holders to vote on. */
export function draftAnalystProposal(id: string): Project | undefined {
  const p = getProject(id);
  if (!p || p.state !== "graduated") return;
  if (p.proposals.filter((x) => x.state === "active").length >= 4) return;
  const idea = ANALYST_IDEAS[Math.floor(Math.random() * ANALYST_IDEAS.length)];
  if (p.proposals.some((x) => x.state === "active" && x.title === idea.title)) return;
  return addProposal(id, idea.title, idea.desc, "analyst");
}

/** Record the real Uniswap pair seeded for a token at graduation. */
export function setPair(id: string, pair: string) {
  const p = getProject(id);
  if (p) {
    p.onchainPair = pair;
    save(projects);
  }
}

/** Record the on-chain governor deployed for a DAO. */
export function setGovernor(id: string, governor: string, govQuorum: string) {
  const p = getProject(id);
  if (p) {
    p.governor = governor;
    p.govQuorum = govQuorum;
    save(projects);
  }
}

/** Simulate a little market activity so a graduated DAO's agent has something to react to. */
export function simulate(id: string) {
  const p = getProject(id);
  if (!p || p.state !== "graduated") return;
  p.volume += 0.1 + Math.random() * 0.7;
  if (Math.random() < 0.4) p.holders += 1;
  save(projects);
}

function priceAt(p: Project): number {
  return P0 * (1 + (p.raised / p.target) * SLOPE);
}

/** Simulate a buy of `eth` sim-ETH on the bonding curve. Auto-graduates at the threshold. */
export function buy(id: string, eth: number): Project {
  const p = must(id);
  if (p.state !== "raising") throw new Error("already graduated");
  const amt = Math.max(1, Math.min(eth || 1, p.target - p.raised + 0.0001));
  p.priceEth = priceAt(p);
  const tokens = amt / p.priceEth;
  p.raised += amt;
  p.tokensSold += tokens;
  p.volume += amt;
  p.holders += Math.max(1, Math.round(amt / 50));
  p.priceEth = priceAt(p);
  pushHist(p, p.priceEth);
  recordTrade(p, "buy", amt, tokens);
  logline(p, "buyer", `Bought ~${Math.round(tokens).toLocaleString("en-US")} ${p.symbol} for ${amt.toFixed(0)} USDC`);
  checkMilestones(p);
  if (p.raised >= p.target - 1e-6) graduate(p);
  save(projects);
  return p;
}

/** Simulate a sell (adds volume, nudges price down) — lets you show the agent raising fees on churn. */
export function sell(id: string, eth: number): Project {
  const p = must(id);
  if (p.state !== "raising") throw new Error("already graduated");
  const amt = Math.max(1, Math.min(eth || 1, p.raised));
  p.raised -= amt;
  p.volume += amt;
  p.priceEth = priceAt(p);
  pushHist(p, p.priceEth);
  recordTrade(p, "sell", amt, amt / p.priceEth);
  logline(p, "seller", `Sold for ${amt.toFixed(0)} USDC — price dipped`);
  save(projects);
  return p;
}

function graduate(p: Project) {
  p.state = "graduated";
  // Split the raise: 65% seeds the Uniswap v4 pool, 35% to the governed treasury.
  p.liquidity = p.raised * 0.65;
  p.treasury = p.raised * 0.35;
  logline(p, "launchpad", `🎓 GRADUATED — Uniswap pool seeded with ${p.liquidity.toFixed(0)} USDC, treasury ${p.treasury.toFixed(0)} USDC`);
  logline(p, "agent", `Treasurer took over — managing the treasury under on-chain governance.`);
}

/** Force graduation (button) even if not fully raised. */
export function forceGraduate(id: string): Project {
  const p = must(id);
  if (p.state === "graduated") return p;
  if (p.raised <= 0) buy(id, Math.min(2000, p.target));
  graduate(must(id));
  save(projects);
  return must(id);
}

/**
 * The AGENT's heartbeat (the vital, judgment-based work):
 *  - sets a dynamic fee from recent volume (high churn → higher fee, within bounds),
 *  - routes a slice of fees into the treasury,
 *  - injects liquidity when the treasury is healthy,
 *  - releases milestone rewards.
 * Returns a human-readable list of what the agent decided.
 */
export function agentTick(id: string): { project: Project; actions: string[] } {
  const p = must(id);
  const actions: string[] = [];
  if (p.state !== "graduated") throw new Error("agent runs after graduation");

  // 1) dynamic fee: scale with simulated recent volume (bounded 30–300 bps)
  const churn = Math.min(1, p.volume / (p.target * 3));
  const newFee = Math.round(30 + churn * 270);
  if (newFee !== p.feeBps) {
    actions.push(`Adjusted swap fee ${p.feeBps}→${newFee} bps (volume-based, anti-dump)`);
    p.feeBps = newFee;
  }

  // 2) accrue fees to treasury (fee × a slice of volume)
  const accrued = (p.volume * (p.feeBps / 10000)) * 0.1;
  if (accrued > 0.001) {
    p.treasury += accrued;
    actions.push(`Routed ${accrued.toFixed(3)} ETH of trading fees into the treasury`);
  }

  // 3) inject liquidity if treasury is healthy
  if (p.treasury > p.liquidity * 0.3) {
    const inject = p.treasury * 0.25;
    p.treasury -= inject;
    p.liquidity += inject;
    actions.push(`Injected ${inject.toFixed(3)} ETH into the pool to deepen liquidity`);
  }

  // 4) milestones
  checkMilestones(p, actions);

  if (actions.length === 0) actions.push("Reviewed the pool — within mandate, no action needed");
  actions.forEach((a) => logline(p, "agent", a));
  save(projects);
  return { project: p, actions };
}

function checkMilestones(p: Project, actions?: string[]) {
  for (const m of p.milestones) {
    if (m.done) continue;
    const v = m.kind === "holders" ? p.holders : m.kind === "volume" ? p.volume : p.raised;
    if (v >= m.target) {
      m.done = true;
      if (p.state === "graduated") {
        p.treasury += m.reward;
        const line = `Milestone "${m.name}" verified → released ${m.reward.toFixed(2)} ETH to treasury`;
        actions?.push(line);
        logline(p, "agent", line);
      }
    }
  }
}

function must(id: string): Project {
  const p = getProject(id);
  if (!p) throw new Error(`no project ${id}`);
  return p;
}

/** Bind a project to the real on-chain Bloxchain treasury (flagship, for the on-chain proof panel). */
export function ensureFlagship(onchainTreasury: string): Project {
  let f = projects.find((p) => p.id === "agora-flagship");
  if (!f) {
    f = createProject({ name: "Agora Flagship", symbol: "AGORA", target: 20 });
    f.id = "agora-flagship";
  }
  f.onchainTreasury = onchainTreasury;
  if (f.state === "raising") {
    buy(f.id, f.target); // auto-fill + graduate so the on-chain demo is ready
  }
  f.onchainTreasury = onchainTreasury;
  save(projects);
  return f;
}
