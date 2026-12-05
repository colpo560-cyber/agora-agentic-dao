/** Fund the faucet wallet (RECOVERY) from the owner: test tokens + a little ETH for drips. */
import { erc20Abi, formatEther, formatUnits, parseEther, parseUnits } from "viem";
import { OWNER, RECOVERY, must, publicClient, chain, loadState, explorer } from "../config.js";

const owner = must(OWNER, "owner");
const faucet = must(RECOVERY, "faucet(recovery)");
const { tokenAddress } = loadState();
if (!tokenAddress) throw new Error("deploy the token first (npm run deploy:token)");

const AGT = parseUnits("100000", 18); // 100k test tokens
const ETH = parseEther("0.3"); // for gas drips

console.log(`Funding faucet ${faucet.address} …`);
const t = await owner.client.writeContract({
  address: tokenAddress,
  abi: erc20Abi,
  functionName: "transfer",
  args: [faucet.address, AGT],
  account: owner.client.account!,
  chain,
});
await publicClient.waitForTransactionReceipt({ hash: t });
console.log(`  ✓ 100,000 AGT → ${explorer(t)}`);

const e = await owner.client.sendTransaction({ account: owner.client.account!, chain, to: faucet.address, value: ETH });
await publicClient.waitForTransactionReceipt({ hash: e });
console.log(`  ✓ 0.3 ETH → ${explorer(e)}`);

const [agt, bal] = await Promise.all([
  publicClient.readContract({ address: tokenAddress, abi: erc20Abi, functionName: "balanceOf", args: [faucet.address] }) as Promise<bigint>,
  publicClient.getBalance({ address: faucet.address }),
]);
console.log(`Faucet now holds ${formatUnits(agt, 18)} AGT · ${formatEther(bal)} ETH`);
