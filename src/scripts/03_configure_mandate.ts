/**
 * Write the mandate on-chain: allowlist (GuardController) + roles (RuntimeRBAC), then fund the
 * treasury. All config is owner-signed and broadcaster-submitted (Bloxchain governed path).
 *
 * NOTE: the two config batches are the fiddliest part of the integration (meta-tx action/selector
 * wiring). They are the first thing to verify on a live run; see FEEDBACK.md.
 */
import { erc20Abi, parseUnits } from "viem";
import {
  OWNER,
  BROADCASTER,
  PROPOSER_AGENT,
  GUARDIAN_AGENT,
  OWNER_PK,
  must,
  publicClient,
  chain,
  loadState,
  saveState,
  explorer,
} from "../config.js";
import { applyAllowlist, applyRoles, MANDATE } from "../mandate.js";

const { tokenAddress, accountAddress } = loadState();
if (!tokenAddress || !accountAddress) throw new Error("Run 01 (token) and 02 (account) first.");
if (!OWNER_PK) throw new Error("OWNER_PK is required to sign the config meta-transactions.");

const owner = must(OWNER, "owner");
const broadcaster = must(BROADCASTER, "broadcaster");
const proposer = must(PROPOSER_AGENT, "proposer");
const guardian = must(GUARDIAN_AGENT, "guardian");

console.log("1/3 · allowlist → GuardController (whitelist the token for the transfer selector)");
const h1 = await applyAllowlist({ account: accountAddress, owner, ownerPk: OWNER_PK, broadcaster, token: tokenAddress });
console.log(h1 ? `   ✓ ${explorer(h1)}` : "   ✓ already applied (idempotent skip)");

console.log("2/3 · roles → RuntimeRBAC (PROPOSER = request-only, GUARDIAN = approve/cancel)");
const roles = await applyRoles({
  account: accountAddress,
  owner,
  ownerPk: OWNER_PK,
  broadcaster,
  proposer: proposer.address,
  guardian: guardian.address,
});
saveState({ proposerRoleHash: roles.proposerRoleHash, guardianRoleHash: roles.guardianRoleHash });
console.log(roles.txHash ? `   ✓ ${explorer(roles.txHash)}` : "   ✓ already applied (idempotent skip)");

console.log("3/3 · fund the treasury with 10,000 AGT");
const held = (await publicClient.readContract({
  address: tokenAddress,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: [accountAddress],
})) as bigint;
if (held > 0n) {
  console.log("   ✓ already funded (idempotent skip)");
} else {
  const fund = await owner.client.writeContract({
    address: tokenAddress,
    abi: erc20Abi,
    functionName: "transfer",
    args: [accountAddress, parseUnits("10000", 18)],
    account: owner.client.account!,
    chain,
  });
  await publicClient.waitForTransactionReceipt({ hash: fund });
  console.log(`   ✓ ${explorer(fund)}`);
}

console.log(`\n📜 Mandate is now live on-chain:\n  • ${MANDATE.describe(tokenAddress)}`);
