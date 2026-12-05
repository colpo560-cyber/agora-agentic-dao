/**
 * The agent roster — three actors under on-chain separation of powers.
 *
 *   • Analyst  — read-only (no key power). Reads treasury state + mandate and judges a proposal.
 *   • Proposer — a narrow custom role. May only REQUEST the allowlisted transfer.
 *   • Guardian — a separate custom role. May only APPROVE or CANCEL a pending request.
 *
 * None of them is the Owner/Broadcaster/Recovery. The guarantees are enforced by Bloxchain:
 * an agent cannot step outside its role or the allowlist, no matter what it signs.
 *
 * The decision logic here is real (it reads chain state and the mandate), not a mock. The
 * `reason()` hook is where an LLM call would slot in to turn free-form intent into a proposal.
 */
import {
  encodeAbiParameters,
  erc20Abi,
  formatUnits,
  parseEventLogs,
  type Abi,
  type Address,
  type Hex,
  type TransactionReceipt,
} from "viem";
import { GuardController, txIdFromReceipt, type TransactionResult } from "@bloxchain/sdk";
import { chain, publicClient, explorer, type Actor } from "./config.js";
import { TRANSFER_SELECTOR, TRANSFER_SIG } from "./mandate.js";

/** Encode the inner params of `transfer(address,uint256)` (selector is passed separately). */
function encodeTransferParams(to: Address, amount: bigint): Hex {
  return encodeAbiParameters(
    [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    [to, amount],
  );
}

/** The account forwards lifecycle events to its EventForwarder (the factory) as this event. */
const CLONE_EVENT_FORWARDED = [
  {
    type: "event",
    name: "CloneEventForwarded",
    inputs: [
      { name: "cloneAddress", type: "address", indexed: true },
      { name: "txId", type: "uint256", indexed: true },
      { name: "functionSelector", type: "bytes4", indexed: true },
      { name: "status", type: "uint8", indexed: false },
      { name: "requester", type: "address", indexed: false },
      { name: "target", type: "address", indexed: false },
      { name: "operationType", type: "bytes32", indexed: false },
      { name: "resultHash", type: "bytes32", indexed: false },
    ],
  },
] as const satisfies Abi;

/** Read the ledger txId from a request receipt — TransactionEvent if present, else the forwarded event. */
function readTxId(receipt: TransactionReceipt): bigint {
  const direct = txIdFromReceipt(receipt);
  if (direct != null) return direct;
  const forwarded = parseEventLogs({ abi: CLONE_EVENT_FORWARDED, eventName: "CloneEventForwarded", logs: receipt.logs });
  const ids = forwarded.map((l) => (l.args as { txId: bigint }).txId).filter((x): x is bigint => x != null);
  if (ids.length === 0) throw new Error("could not read txId from the request receipt");
  return ids.reduce((a, b) => (b > a ? b : a));
}

export interface Verdict {
  withinMandate: boolean;
  reasons: string[];
}

/** ANALYST — read-only policy reasoning over live state. Needs no role (reads as the owner). */
export class AnalystAgent {
  constructor(private readonly account: Address, private readonly readAs: Address) {}

  /** Judge a proposed transfer against the mandate: is the target allowlisted? funds sufficient? */
  async assess(token: Address, to: Address, amount: bigint): Promise<Verdict> {
    const guard = new GuardController(publicClient, undefined, this.account, chain, this.readAs);
    const reasons: string[] = [];

    const whitelisted = await guard
      .getFunctionWhitelistTargets(TRANSFER_SELECTOR, this.readAs)
      .catch(() => [] as Address[]);
    const targetOk = whitelisted.map((a) => a.toLowerCase()).includes(token.toLowerCase());
    reasons.push(
      targetOk
        ? `✓ target ${token} is allowlisted for ${TRANSFER_SIG}`
        : `✗ target ${token} is NOT allowlisted for ${TRANSFER_SIG}`,
    );

    const balance = (await publicClient.readContract({
      address: token,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [this.account],
    })) as bigint;
    const fundsOk = balance >= amount;
    reasons.push(
      fundsOk
        ? `✓ treasury holds ${formatUnits(balance, 18)} ≥ ${formatUnits(amount, 18)} requested`
        : `✗ treasury holds ${formatUnits(balance, 18)} < ${formatUnits(amount, 18)} requested`,
    );

    return { withinMandate: targetOk && fundsOk, reasons };
  }

  /** Extension point: an LLM turns a natural-language instruction into a concrete proposal. */
  async reason(_instruction: string): Promise<void> {
    // e.g. call Claude here to parse "pay the OP grant" into { to, amount }. Deterministic in the MVP.
  }
}

/** PROPOSER — may only REQUEST the allowlisted transfer (time-locked). */
export class ProposerAgent {
  constructor(private readonly self: Actor, private readonly account: Address) {}

  /** Request a transfer. Succeeds only if (selector,target) is allowlisted and the role permits REQUEST. */
  async proposeTransfer(target: Address, to: Address, amount: bigint): Promise<bigint> {
    const guard = new GuardController(publicClient, this.self.client, this.account, chain, this.self.address);
    // transfer is a built-in guarded selector registered under its own operationType (ERC20_TRANSFER) —
    // read it from the live schema rather than passing the generic CONTROLLER_OPERATION (mismatch => NoPermission).
    const { operationType } = await guard.getFunctionSchema(TRANSFER_SELECTOR, this.self.address);
    const res: TransactionResult = await guard.executeWithTimeLock(
      target,
      0n,
      TRANSFER_SELECTOR,
      encodeTransferParams(to, amount),
      200_000n,
      operationType,
      { from: this.self.address, gas: 5_000_000n }, // EngineBlox request + event-forward costs ~1M
    );
    // Read the txId from the request receipt — reliable even on a stale/load-balanced RPC.
    const txId = readTxId(await res.wait());
    console.log(`  proposer requested tx #${txId} → ${explorer(res.hash)}`);
    return txId;
  }

  /** Attempt a forbidden transfer, sent on-chain (simulation skipped) so the revert is MINED and verifiable. */
  async attemptForbidden(target: Address, to: Address, amount: bigint): Promise<{ hash: Hex; reverted: boolean }> {
    const guard = new GuardController(publicClient, this.self.client, this.account, chain, this.self.address);
    const { operationType } = await guard.getFunctionSchema(TRANSFER_SELECTOR, this.self.address);
    const res = await guard.executeWithTimeLock(
      target,
      0n,
      TRANSFER_SELECTOR,
      encodeTransferParams(to, amount),
      200_000n,
      operationType,
      { from: this.self.address, gas: 5_000_000n, simulationMode: "skip" },
    );
    const receipt = await res.wait();
    return { hash: res.hash, reverted: receipt.status === "reverted" };
  }
}

/** GUARDIAN — may only APPROVE (after the timelock) or CANCEL (any time in the window). */
export class GuardianAgent {
  constructor(private readonly self: Actor, private readonly account: Address) {}

  private guard(): GuardController {
    return new GuardController(publicClient, this.self.client, this.account, chain, this.self.address);
  }

  async cancel(txId: bigint): Promise<Hex> {
    // simulationMode 'skip': the record was just created; a load-balanced RPC may not show it to the
    // pre-flight eth_call yet. The cancel is validated at inclusion, where the record exists.
    const res = await this.guard().cancelTimeLockExecution(txId, { from: this.self.address, gas: 3_000_000n, simulationMode: "skip" });
    await res.wait();
    console.log(`  guardian CANCELLED tx #${txId} → ${explorer(res.hash)}`);
    return res.hash;
  }

  async approve(txId: bigint): Promise<Hex> {
    const res = await this.guard().approveTimeLockExecution(txId, { from: this.self.address, gas: 5_000_000n, simulationMode: "skip" });
    await res.wait();
    console.log(`  guardian APPROVED tx #${txId} → ${explorer(res.hash)}`);
    return res.hash;
  }
}
