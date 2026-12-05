/** Owner fans out a little Sepolia ETH to the broadcaster / proposer / guardian for gas. */
import { formatEther, parseEther, type Address } from "viem";
import { OWNER, BROADCASTER, PROPOSER_AGENT, GUARDIAN_AGENT, must, publicClient, chain, explorer } from "../config.js";

const owner = must(OWNER, "owner");
const targets: [string, Address, string][] = [
  ["broadcaster", must(BROADCASTER, "broadcaster").address, "0.03"],
  ["proposer", must(PROPOSER_AGENT, "proposer").address, "0.02"],
  ["guardian", must(GUARDIAN_AGENT, "guardian").address, "0.02"],
];

const bal = await publicClient.getBalance({ address: owner.address });
console.log(`owner ${owner.address} balance: ${formatEther(bal)} ETH`);
if (bal < parseEther("0.1")) {
  console.warn("⚠️  owner balance looks low — the account clone alone costs ~76M gas. Fund it more if later steps fail.");
}

for (const [name, to, amount] of targets) {
  const hash = await owner.client.sendTransaction({
    account: owner.client.account!,
    chain,
    to,
    value: parseEther(amount),
  });
  await publicClient.waitForTransactionReceipt({ hash });
  console.log(`  ✓ ${amount} ETH → ${name} ${to}  ${explorer(hash)}`);
}
console.log("Done. Agents funded.");
