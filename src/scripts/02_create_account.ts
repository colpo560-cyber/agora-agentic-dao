/** Create the governed treasury account via the official BasicFactory (clone + initialize). */
import { BasicFactory } from "@bloxchain/sdk";
import { OWNER, BROADCASTER, RECOVERY, must, publicClient, chain, BLOX, SEND_GAS_LIMIT, saveState, explorer } from "../config.js";

const owner = must(OWNER, "owner");
const broadcaster = must(BROADCASTER, "broadcaster");
const recovery = must(RECOVERY, "recovery");

const factory = new BasicFactory(publicClient, owner.client, BLOX.factory, chain, SEND_GAS_LIMIT);
console.log("Creating governed treasury account (BasicFactory.cloneBlox)…");
const res = await factory.cloneBlox(
  {
    initialOwner: owner.address, // must equal the sender
    broadcaster: broadcaster.address,
    recovery: recovery.address,
    timeLockPeriodSec: 86_400n, // 1 day = BasicAccount minimum
  },
  { from: owner.address, gas: SEND_GAS_LIMIT },
);
const receipt = await res.wait();
const accountAddress = factory.cloneAddressFromReceipt(receipt);
if (!accountAddress) throw new Error("No BloxCloned log found in the mint receipt.");
saveState({ accountAddress });
console.log(`✅ treasury account: ${accountAddress}\n   ${explorer(accountAddress)}`);
