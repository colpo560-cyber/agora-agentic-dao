/** On-chain governance: deploy a MiniGovernor per DAO, read its proposals, let the agent propose on-chain. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseUnits, formatUnits, type Abi, type Address, type Hex } from "viem";
import { publicClient, chain, explorer, type Actor } from "./config.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const artifact = JSON.parse(readFileSync(join(root, "contracts", "MiniGovernor.artifact.json"), "utf8")) as {
  abi: Abi;
  bytecode: Hex;
};
export const GOVERNOR_ABI = artifact.abi;

const VOTING_PERIOD = 30n * 24n * 60n * 60n; // 30 days — proposals stay open through the demo

/** Deploy a governor bound to `token`; `guardian` can veto.
 *  Quorum = 10% of supply, capped at 500k tokens so a real holder can carry a vote within a demo. */
export async function deployGovernor(
  deployer: Actor,
  token: Address,
  guardian: Address,
  supply: number,
): Promise<{ address: Address; url: string; quorum: string }> {
  const quorumWei = parseUnits(String(Math.max(1, Math.min(Math.floor(supply * 0.1), 500_000))), 18);
  const hash = await deployer.client.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode,
    args: [token, guardian, quorumWei, VOTING_PERIOD],
    account: deployer.client.account!,
    chain,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (!receipt.contractAddress) throw new Error("governor deploy: no contract address");
  return { address: receipt.contractAddress, url: explorer(receipt.contractAddress), quorum: formatUnits(quorumWei, 18) };
}

/** Post a proposal on-chain (used by the AI analyst / owner via a backend wallet). Returns the tx hash. */
export async function governorPropose(actor: Actor, governor: Address, title: string, desc: string): Promise<Hex> {
  const hash = await actor.client.writeContract({
    address: governor,
    abi: artifact.abi,
    functionName: "propose",
    args: [title, desc],
    account: actor.client.account!,
    chain,
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

/** Guardian veto, signed by the guardian agent wallet. Returns the tx hash. */
export async function governorVeto(actor: Actor, governor: Address, id: number): Promise<Hex> {
  const hash = await actor.client.writeContract({
    address: governor,
    abi: artifact.abi,
    functionName: "veto",
    args: [BigInt(id)],
    account: actor.client.account!,
    chain,
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

/** Treasurer executes a passed proposal on-chain, signed by the treasurer agent wallet. Returns the tx hash. */
export async function governorExecute(actor: Actor, governor: Address, id: number): Promise<Hex> {
  const hash = await actor.client.writeContract({
    address: governor,
    abi: artifact.abi,
    functionName: "execute",
    args: [BigInt(id)],
    account: actor.client.account!,
    chain,
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

const STATE = ["active", "passed", "defeated", "executed", "vetoed"] as const;

export type OnchainProposal = {
  id: number;
  title: string;
  desc: string;
  proposer: Address;
  for: string; // token units
  against: string;
  end: number; // unix seconds
  state: (typeof STATE)[number];
};

/** Read the most recent proposals from the governor (newest first). Capped for speed + LB-RPC robustness. */
export async function readGovernor(governor: Address, maxProposals = 15): Promise<{ quorum: string; proposals: OnchainProposal[] }> {
  const read = (functionName: string, args: unknown[] = []) =>
    publicClient.readContract({ address: governor, abi: artifact.abi, functionName, args });
  const [count, quorumWei] = (await Promise.all([read("proposalCount"), read("quorum")])) as [bigint, bigint];
  const n = Number(count);
  const start = Math.max(0, n - maxProposals);
  const proposals: OnchainProposal[] = [];
  for (let i = n - 1; i >= start; i--) {
    try {
      const [p, st] = (await Promise.all([read("proposals", [BigInt(i)]), read("state", [BigInt(i)])])) as [
        [string, string, Address, bigint, bigint, bigint, bigint, boolean, boolean],
        number,
      ];
      proposals.push({
        id: i,
        title: p[0],
        desc: p[1],
        proposer: p[2],
        for: formatUnits(p[3], 18),
        against: formatUnits(p[4], 18),
        end: Number(p[6]),
        state: STATE[st] ?? "active",
      });
    } catch {
      /* stale node / race — skip this one */
    }
  }
  return { quorum: formatUnits(quorumWei, 18), proposals };
}
