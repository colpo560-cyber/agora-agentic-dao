/**
 * The three on-chain scenes the hackathon demo needs: an ALLOWED action, a REJECTED action,
 * and a REVIEW-before-settle veto — each enforced by the governed account, not by this script.
 */
import { parseUnits, type Address } from "viem";
import { must, OWNER, PROPOSER_AGENT, GUARDIAN_AGENT, loadState, explorer } from "./config.js";
import { AnalystAgent, ProposerAgent, GuardianAgent } from "./agents.js";
import { MANDATE } from "./mandate.js";

/** A throwaway recipient and a deliberately non-allowlisted target for the rejected scene. */
const PAYEE = "0x000000000000000000000000000000000000dEaD" as Address;
const NON_ALLOWLISTED = "0x00000000000000000000000000000000DeaDBeef" as Address;
const AMOUNT = parseUnits("100", 18);

function ctx() {
  const { tokenAddress, accountAddress } = loadState();
  if (!tokenAddress || !accountAddress) throw new Error("Run scripts 01→03 first (token/account missing).");
  return { token: tokenAddress, account: accountAddress, owner: must(OWNER, "owner") };
}

export function showMandate(): void {
  const { token, account } = ctx();
  console.log(`\n📜 MANDATE for treasury ${account}\n  • ${MANDATE.describe(token)}`);
}

export async function demoAllowed(): Promise<void> {
  const { token, account, owner } = ctx();
  const proposer = must(PROPOSER_AGENT, "proposer");
  console.log("\n✅ ALLOWED — in-mandate transfer request");
  const analyst = new AnalystAgent(account, owner.address);
  const verdict = await analyst.assess(token, PAYEE, AMOUNT);
  verdict.reasons.forEach((r) => console.log(`  ${r}`));
  if (!verdict.withinMandate) {
    console.log("  analyst blocked the proposal before it could be submitted.");
    return;
  }
  const txId = await new ProposerAgent(proposer, account).proposeTransfer(token, PAYEE, AMOUNT);
  console.log(`  → accepted on-chain as pending tx #${txId} (awaits guardian approval / timelock).`);
}

export async function demoRejected(): Promise<void> {
  const { account } = ctx();
  const proposer = must(PROPOSER_AGENT, "proposer");
  console.log("\n❌ REJECTED — proposer aims at a NON-allowlisted target (a drain attempt)");
  const { hash, reverted } = await new ProposerAgent(proposer, account).attemptForbidden(NON_ALLOWLISTED, PAYEE, AMOUNT);
  if (reverted) {
    console.log("  reverted on-chain ✓ — GuardController rejects a call to an unlisted target,");
    console.log(`     regardless of what the agent signed.  ${explorer(hash)}`);
  } else {
    console.log(`  !! unexpected: the request did not revert.  ${explorer(hash)}`);
  }
}

export async function demoReview(): Promise<void> {
  const { token, account } = ctx();
  const proposer = must(PROPOSER_AGENT, "proposer");
  const guardian = must(GUARDIAN_AGENT, "guardian");
  console.log("\n⏸️  REVIEW-BEFORE-SETTLE — guardian vetoes a pending transfer");
  const txId = await new ProposerAgent(proposer, account).proposeTransfer(token, PAYEE, AMOUNT);
  await new GuardianAgent(guardian, account).cancel(txId);
  console.log("  → guardian cancelled the pending transfer before settlement ✓");
}
