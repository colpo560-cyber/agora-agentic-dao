/**
 * "Plug any ERC20 → Agentic DAO."
 * Orchestrates, per DAO: deploy a test ERC20 → create a Bloxchain governed treasury (BasicFactory clone)
 * → deposit the token + USDC → configure the on-chain mandate (allowlist + proposer/guardian roles)
 * → deploy a token-weighted Governor. The same three agents (Analyst/Treasurer/Guardian) then operate
 * every DAO, bounded by each DAO's own governed account.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { erc20Abi, parseUnits, formatUnits, isAddress, type Address, type Hex } from "viem";
import { BasicFactory } from "@bloxchain/sdk";
import { OWNER, OWNER_PK, BROADCASTER, RECOVERY, PROPOSER_AGENT, GUARDIAN_AGENT, publicClient, chain, BLOX, SEND_GAS_LIMIT, explorer, must, loadState } from "./config.js";
import { deployToken } from "./tokenFactory.js";
import { applyAllowlist, applyRoles } from "./mandate.js";
import { deployGovernor } from "./governor.js";
import { seedLiquidity, poolInfo } from "./trading.js";

const STORE = join(dirname(fileURLToPath(import.meta.url)), "..", "agentic.local.json");

export interface AgenticDao {
  id: string;
  name: string;
  symbol: string;
  token: Address;
  account: Address | null; // Bloxchain governed treasury (null if the treasury step was skipped)
  governor: Address;
  govQuorum: string;
  hasTreasury: boolean;
  depositToken: string;
  depositUsdc: string;
  pair?: Address | null; // Uniswap v2 pool, if the liquidity step was taken
  liqToken?: string;
  liqUsdc?: string;
  creator?: string;
  createdAt: number;
  log: string[];
}

export function listDaos(): AgenticDao[] {
  return existsSync(STORE) ? (JSON.parse(readFileSync(STORE, "utf8")) as AgenticDao[]) : [];
}
export function getDao(id: string): AgenticDao | undefined {
  return listDaos().find((d) => d.id === id);
}
function save(daos: AgenticDao[]) {
  writeFileSync(STORE, JSON.stringify(daos, null, 2));
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "dao";

export async function createAgenticDao(input: {
  name: string;
  symbol: string;
  supply?: number;
  withTreasury?: boolean; // step 2 — governed Bloxchain vault (default true)
  depositToken?: number;
  depositUsdc?: number;
  withLiquidity?: boolean; // step 3 — seed a Uniswap v2 TOKEN/USDC pool (default true)
  liqToken?: number;
  liqUsdc?: number;
  existingToken?: string; // plug an already-deployed ERC-20 instead of minting a fresh one
  creator?: string;
}): Promise<AgenticDao> {
  const owner = must(OWNER, "owner"), bc = must(BROADCASTER, "broadcaster"), rec = must(RECOVERY, "recovery");
  const proposer = must(PROPOSER_AGENT, "proposer"), guardian = must(GUARDIAN_AGENT, "guardian");
  const { usdcAddress } = loadState();
  if (!usdcAddress) throw new Error("USDC not deployed");
  if (!OWNER_PK) throw new Error("OWNER_PK missing");
  const supply = input.supply ?? 1_000_000_000;
  const withTreasury = input.withTreasury !== false;
  const withLiquidity = input.withLiquidity !== false;
  const depositToken = input.depositToken ?? Math.floor(supply * 0.4);
  const depositUsdc = input.depositUsdc ?? 20_000;
  const liqToken = input.liqToken ?? Math.floor(supply * 0.1);
  const liqUsdc = input.liqUsdc ?? 10_000;
  const log: string[] = [];
  const say = (m: string) => { log.push(m); console.log("  [plug]", m); };

  // STEP 2 FIRST (if chosen) — create the Bloxchain governed treasury as the FIRST owner tx. A fresh nonce
  // matters: doing cloneBlox after other owner txs makes the SDK's pre-send simulation revert on a
  // load-balanced RPC (stale nonce/state). Send once (the clone is deterministic — re-sending collides).
  let account: Address | null = null;
  if (withTreasury) {
    const factory = new BasicFactory(publicClient, owner.client, BLOX.factory, chain, SEND_GAS_LIMIT);
    // The SDK's cloneBlox occasionally reverts in-process on a load-balanced RPC (its internal pre-send
    // simulation reads stale state). A fresh re-send succeeds and yields a NEW clone address, so retry.
    let lastErr: unknown;
    for (let i = 0; i < 5 && !account; i++) {
      try {
        const sent = await factory.cloneBlox({ initialOwner: owner.address, broadcaster: bc.address, recovery: rec.address, timeLockPeriodSec: 86_400n }, { from: owner.address, gas: SEND_GAS_LIMIT });
        const rc = await publicClient.waitForTransactionReceipt({ hash: sent.hash, timeout: 150_000, pollingInterval: 2500, retryCount: 20 });
        if (rc.status !== "success") throw new Error("reverted on-chain");
        account = factory.cloneAddressFromReceipt(rc);
        for (let j = 0; !account && j < 5; j++) { await new Promise((r) => setTimeout(r, 2500)); account = factory.cloneAddressFromReceipt(await publicClient.getTransactionReceipt({ hash: sent.hash }).catch(() => rc)); }
      } catch (e) { lastErr = e; say(`cloneBlox attempt ${i + 1} failed — retrying`); await new Promise((r) => setTimeout(r, 3500)); }
    }
    if (!account) throw lastErr ?? new Error("cloneBlox failed");
    say(`governed treasury ${account}`);
  }

  // STEP 1 — Bring your token: either plug an EXISTING ERC-20 (by address) or deploy a fresh one.
  const existing = !!(input.existingToken && isAddress(input.existingToken));
  let token: Address, symbol = (input.symbol || input.name).toUpperCase().slice(0, 8), supplyForQuorum = supply;
  if (existing) {
    token = input.existingToken as Address;
    try {
      const [sym, dec, ts] = await Promise.all([
        publicClient.readContract({ address: token, abi: erc20Abi, functionName: "symbol" }) as Promise<string>,
        publicClient.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }) as Promise<number>,
        publicClient.readContract({ address: token, abi: erc20Abi, functionName: "totalSupply" }) as Promise<bigint>,
      ]);
      symbol = (sym || symbol).toUpperCase().slice(0, 8);
      supplyForQuorum = Math.max(1, Math.floor(Number(formatUnits(ts, dec || 18))));
    } catch { throw new Error("that address is not a readable ERC-20 on Sepolia"); }
    say(`plugged existing token ${token} ($${symbol})`);
  } else {
    const t = await deployToken(owner, input.name.slice(0, 40), symbol, supply);
    token = t.address;
    say(`token deployed ${token}`);
  }
  const g = await deployGovernor(owner, token, guardian.address, supplyForQuorum);
  say(`governor ${g.address} (quorum ${g.quorum})`);

  // STEP 2b — fund + configure the treasury. For a fresh token we deposit token + USDC; for an existing one
  // the owner can't fund the token side (holders do that later), so we seed USDC and set the mandate.
  if (withTreasury && account) {
    const dU = parseUnits(String(Math.floor(depositUsdc)), 6);
    if (!existing) {
      const dT = parseUnits(String(Math.floor(depositToken)), 18);
      const h1 = await owner.client.writeContract({ address: token, abi: erc20Abi, functionName: "transfer", args: [account, dT], account: owner.client.account!, chain });
      await publicClient.waitForTransactionReceipt({ hash: h1 });
    }
    const h2 = await owner.client.writeContract({ address: usdcAddress, abi: erc20Abi, functionName: "transfer", args: [account, dU], account: owner.client.account!, chain });
    await publicClient.waitForTransactionReceipt({ hash: h2 });
    say(existing ? `seeded treasury with ${depositUsdc} USDC (fund the ${symbol} side from holders)` : `deposited ${depositToken} ${symbol} + ${depositUsdc} USDC`);
    await applyAllowlist({ account, owner, ownerPk: OWNER_PK, broadcaster: bc, token });
    await applyAllowlist({ account, owner, ownerPk: OWNER_PK, broadcaster: bc, token: usdcAddress });
    await applyRoles({ account, owner, ownerPk: OWNER_PK, broadcaster: bc, proposer: proposer.address, guardian: guardian.address });
    say(`mandate set — allowlist [${symbol}, USDC] · proposer ${proposer.address.slice(0, 8)} · guardian ${guardian.address.slice(0, 8)}`);
  }

  // STEP 3 — Bring liquidity (optional): seed a Uniswap v2 TOKEN/USDC pool. Only for fresh tokens the owner
  // holds; for an existing token, holders seed it themselves.
  let pair: Address | null = null;
  if (withLiquidity && !existing) {
    try {
      await seedLiquidity(owner, token, String(Math.floor(liqToken)), String(Math.floor(liqUsdc)));
      const info = await poolInfo(token).catch(() => null);
      pair = (info?.pair as Address) ?? null;
      say(`seeded Uniswap pool ${liqToken} ${symbol} + ${liqUsdc} USDC${pair ? ` (${pair})` : ""}`);
    } catch (e) {
      say(`liquidity seed skipped: ${String(e instanceof Error ? e.message : e).split("\n")[0]}`);
    }
  }

  const dao: AgenticDao = {
    id: slug(input.name), name: input.name.slice(0, 40), symbol,
    token, account, governor: g.address, govQuorum: g.quorum, hasTreasury: withTreasury,
    depositToken: String(existing ? 0 : depositToken), depositUsdc: String(depositUsdc), pair, liqToken: String(liqToken), liqUsdc: String(liqUsdc),
    creator: input.creator, createdAt: Date.now(),
    log: [...log, `✅ live — ${account ? `treasury ${explorer(account)}` : "governance-only"}`],
  };
  const daos = listDaos().filter((d) => d.id !== dao.id);
  daos.unshift(dao);
  save(daos);
  return dao;
}
