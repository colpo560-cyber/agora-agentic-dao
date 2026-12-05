/** Owner creates the Uniswap v2 AGT/USDC pool and seeds liquidity, then prints pool info. */
import { formatEther } from "viem";
import { OWNER, must, publicClient, loadState, explorer } from "../config.js";
import { seedLiquidity, poolInfo } from "../trading.js";

const owner = must(OWNER, "owner");
const { tokenAddress } = loadState();
if (!tokenAddress) throw new Error("deploy the token first");

const bal = await publicClient.getBalance({ address: owner.address });
console.log(`owner ${owner.address} balance: ${formatEther(bal)} ETH`);

const existing = await poolInfo(tokenAddress);
if (existing.exists) {
  console.log(`Pool already seeded: ${existing.tokenReserve} AGT / ${existing.usdcReserve} USDC → ${existing.pairUrl}`);
  process.exit(0);
}

const SEED_AGT = "40000";
const SEED_USDC = "20000";
console.log(`Seeding pool with ${SEED_AGT} AGT + ${SEED_USDC} USDC …`);
const hash = await seedLiquidity(owner, tokenAddress, SEED_AGT, SEED_USDC);
console.log(`  ✓ ${explorer(hash)}`);

const p = await poolInfo(tokenAddress);
console.log(`Pool: ${p.tokenReserve} AGT / ${p.usdcReserve} USDC · price $${p.priceUsd}/AGT`);
console.log(`Pair: ${p.pairUrl}`);
