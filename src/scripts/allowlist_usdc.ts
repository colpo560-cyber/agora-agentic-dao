/** Add USDC to the governed treasury's transfer allowlist, so the Treasurer can release a USDC budget
 *  (cold governed account → hot trading wallet) through the Bloxchain governed flow. */
import "dotenv/config";
import { OWNER, OWNER_PK, BROADCASTER, must, loadState } from "../config.js";
import { applyAllowlist } from "../mandate.js";
import { GuardController } from "@bloxchain/sdk";
import { publicClient, chain } from "../config.js";
import { TRANSFER_SELECTOR } from "../mandate.js";

const { accountAddress, usdcAddress } = loadState();
if (!accountAddress || !usdcAddress) throw new Error("need account + usdc");
const owner = must(OWNER, "owner"), broadcaster = must(BROADCASTER, "broadcaster");
if (!OWNER_PK) throw new Error("OWNER_PK missing");

console.log("allowlisting USDC", usdcAddress, "on governed account", accountAddress);
const h = await applyAllowlist({ account: accountAddress, owner, ownerPk: OWNER_PK, broadcaster, token: usdcAddress });
console.log(h ? `  ✓ added (${h})` : "  already allowlisted");

const guard = new GuardController(publicClient, undefined, accountAddress, chain, owner.address);
const list = await guard.getFunctionWhitelistTargets(TRANSFER_SELECTOR, owner.address).catch(() => []);
console.log("transfer allowlist now:", list);
