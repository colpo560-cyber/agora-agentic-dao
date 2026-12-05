/**
 * Shared configuration: viem clients per actor, chain, official Bloxchain addresses,
 * and a tiny JSON state file so the numbered scripts can hand addresses to each other.
 *
 * USE BURNER KEYS ONLY. Nothing here should ever see a real private key.
 */
import "dotenv/config";
import {
  createPublicClient,
  createWalletClient,
  http,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia, baseSepolia, optimismSepolia, arbitrumSepolia } from "viem/chains";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const CHAINS: Record<string, Chain> = {
  sepolia,
  "base-sepolia": baseSepolia,
  "optimism-sepolia": optimismSepolia,
  "arbitrum-sepolia": arbitrumSepolia,
};

export const NETWORK = process.env.CHAIN ?? "sepolia";
export const chain: Chain = CHAINS[NETWORK] ?? sepolia;

const RPC_URL = process.env.RPC_URL;
if (!RPC_URL) throw new Error("Missing RPC_URL in .env (copy .env.example → .env)");

export const publicClient = createPublicClient({ chain, transport: http(RPC_URL) }) as PublicClient;

/** A named actor: a viem wallet client + its address, or undefined when the PK is absent. */
export interface Actor {
  name: string;
  client: WalletClient;
  address: Address;
}

function actor(name: string, pk?: string): Actor | undefined {
  if (!pk || !pk.startsWith("0x") || pk.length < 66) return undefined;
  const account = privateKeyToAccount(pk as Hex);
  return {
    name,
    client: createWalletClient({ account, chain, transport: http(RPC_URL) }),
    address: account.address,
  };
}

export const OWNER = actor("owner", process.env.OWNER_PK);
export const BROADCASTER = actor("broadcaster", process.env.BROADCASTER_PK);
export const RECOVERY = actor("recovery", process.env.RECOVERY_PK);
export const PROPOSER_AGENT = actor("proposer-agent", process.env.PROPOSER_AGENT_PK);
export const GUARDIAN_AGENT = actor("guardian-agent", process.env.GUARDIAN_AGENT_PK);

/** Raw private keys (needed by the EIP-712 meta-tx signer, which signs a digest directly). */
export const OWNER_PK = process.env.OWNER_PK as Hex | undefined;

export function must(a: Actor | undefined, name: string): Actor {
  if (!a) throw new Error(`Missing ${name} wallet — set its PK in .env`);
  return a;
}

/**
 * Official Bloxchain deployments (CreateX catalog `createx-v1.1.0`). The catalog addresses are
 * IDENTICAL on every supported network, so one set covers Sepolia and the other testnets.
 * Source: @bloxchain/contracts/official-deployed-addresses.json
 */
export const BLOX = {
  factory: "0xd0b7fb73518a6f02a06213c909ecb9f410c48da8" as Address,
  accountImpl: "0xcd82b509a099b69e612ebc8c20bbe9f900b17402" as Address,
  guardDefs: "0xc3978841885f8c6f7b408b7264c63842d66d0b2c" as Address,
  rbacDefs: "0xebf95ea80e5a5576f49b1458babbe5694e01c895" as Address,
  engine: "0x3500b5a7b73d691b32cec7bb7346dc16e78808a3" as Address,
} as const;

/** Mint send-gas per network (Sepolia is Glamsterdam raised-tx-gas; a clone costs ~76M). */
export const SEND_GAS_LIMIT: bigint =
  NETWORK === "sepolia" ? 100_000_000n : NETWORK === "arbitrum-sepolia" ? 25_000_000n : 30_000_000n;

export function explorer(hashOrAddr: string): string {
  const base =
    NETWORK === "sepolia"
      ? "https://sepolia.etherscan.io"
      : NETWORK === "base-sepolia"
        ? "https://sepolia.basescan.org"
        : NETWORK === "optimism-sepolia"
          ? "https://sepolia-optimism.etherscan.io"
          : "https://sepolia.arbiscan.io";
  const kind = hashOrAddr.length > 42 ? "tx" : "address";
  return `${base}/${kind}/${hashOrAddr}`;
}

// ---- tiny state file shared across the numbered scripts ----
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const STATE_PATH = join(root, "deployments.local.json");

export interface DeployState {
  tokenAddress?: Address;
  accountAddress?: Address;
  usdcAddress?: Address; // fake USDC — the platform quote asset (6 decimals)
  hookAddress?: Address; // Uniswap v4 dynamic-fee hook (controlled by the Treasurer)
  v4PoolId?: Hex; // the flagship TOKEN/USDC v4 pool id
  proposerRoleHash?: Hex;
  guardianRoleHash?: Hex;
}

export function loadState(): DeployState {
  return existsSync(STATE_PATH) ? (JSON.parse(readFileSync(STATE_PATH, "utf8")) as DeployState) : {};
}

export function saveState(patch: Partial<DeployState>): DeployState {
  const next = { ...loadState(), ...patch };
  writeFileSync(STATE_PATH, JSON.stringify(next, null, 2));
  return next;
}
