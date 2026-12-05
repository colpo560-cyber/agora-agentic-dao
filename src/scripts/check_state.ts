/** Read the governed account's live state: roles, the proposer's grants, and the transfer schema. */
import { GuardController, RuntimeRBAC } from "@bloxchain/sdk";
import { publicClient, chain, OWNER, PROPOSER_AGENT, GUARDIAN_AGENT, must, loadState } from "../config.js";
import { TRANSFER_SELECTOR, roleHash, MANDATE } from "../mandate.js";

const owner = must(OWNER, "owner");
const proposer = must(PROPOSER_AGENT, "proposer");
const guardian = must(GUARDIAN_AGENT, "guardian");
const { accountAddress, tokenAddress } = loadState();
if (!accountAddress) throw new Error("no account in state");

const guard = new GuardController(publicClient, undefined, accountAddress, chain, owner.address);
const rbac = new RuntimeRBAC(publicClient, undefined, accountAddress, chain, owner.address);

console.log("account   :", accountAddress);
console.log("owner nonce:", await guard.getSignerNonce(owner.address, owner.address));
console.log("whitelist[transfer]:", await guard.getFunctionWhitelistTargets(TRANSFER_SELECTOR, owner.address));
console.log("proposerRoleHash:", roleHash(MANDATE.proposerRole));
console.log("proposer roles  :", await rbac.getWalletRoles(proposer.address, owner.address).catch((e) => `ERR ${(e as Error).message.split("\n")[0]}`));
console.log("guardian roles  :", await rbac.getWalletRoles(guardian.address, owner.address).catch((e) => `ERR ${(e as Error).message.split("\n")[0]}`));
console.log("proposer role perms:", JSON.stringify(await rbac.getActiveRolePermissions(roleHash(MANDATE.proposerRole), owner.address).catch((e) => `ERR ${(e as Error).message.split("\n")[0]}`), (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
console.log("transfer schema :", JSON.stringify(await guard.getFunctionSchema(TRANSFER_SELECTOR, owner.address).catch((e) => `ERR ${(e as Error).message.split("\n")[0]}`), (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
