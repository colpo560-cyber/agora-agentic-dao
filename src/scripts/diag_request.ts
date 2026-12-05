/** Fire one proposer request and dump every log (address + topic0) to identify the lifecycle event. */
import { GuardController } from "@bloxchain/sdk";
import { encodeAbiParameters, parseUnits } from "viem";
import { publicClient, chain, PROPOSER_AGENT, must, loadState, explorer } from "../config.js";
import { TRANSFER_SELECTOR } from "../mandate.js";

const proposer = must(PROPOSER_AGENT, "proposer");
const { accountAddress, tokenAddress } = loadState();
if (!accountAddress || !tokenAddress) throw new Error("state missing");

const guard = new GuardController(publicClient, proposer.client, accountAddress, chain, proposer.address);
const schema = await guard.getFunctionSchema(TRANSFER_SELECTOR, proposer.address);
const params = encodeAbiParameters(
  [
    { type: "address" },
    { type: "uint256" },
  ],
  ["0x000000000000000000000000000000000000dEaD", parseUnits("100", 18)],
);
const res = await guard.executeWithTimeLock(tokenAddress, 0n, TRANSFER_SELECTOR, params, 200_000n, schema.operationType, {
  from: proposer.address,
  gas: 5_000_000n,
});
const receipt = await res.wait();
console.log("tx", explorer(res.hash));
console.log("status:", receipt.status, "| logs:", receipt.logs.length);
console.log("account:", accountAddress.toLowerCase(), "factory-forwarder emits here too");
for (const [i, l] of receipt.logs.entries()) {
  console.log(`#${i} from ${l.address}  topic0=${l.topics[0]}  (${l.topics.length} topics, data ${l.data.length} chars)`);
}
