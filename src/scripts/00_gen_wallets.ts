/**
 * Generate 5 fresh BURNER wallets for the demo and write them to .env (gitignored).
 * Prints ONLY the public addresses. Private keys never leave the .env file.
 * Refuses to overwrite an existing .env.
 */
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const envPath = join(root, ".env");
if (existsSync(envPath)) {
  console.error("❌ .env already exists — refusing to overwrite. Delete it first for fresh wallets.");
  process.exit(1);
}

const newWallet = () => {
  const pk = generatePrivateKey();
  return { pk, address: privateKeyToAccount(pk).address };
};

const owner = newWallet();
const broadcaster = newWallet();
const recovery = newWallet();
const proposer = newWallet();
const guardian = newWallet();

const env = `# Agora burner wallets — Sepolia TESTNET ONLY. Generated locally; gitignored.
RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
CHAIN=sepolia

OWNER_PK=${owner.pk}
BROADCASTER_PK=${broadcaster.pk}
RECOVERY_PK=${recovery.pk}
PROPOSER_AGENT_PK=${proposer.pk}
GUARDIAN_AGENT_PK=${guardian.pk}

TEST_TOKEN_ADDRESS=
ACCOUNT_ADDRESS=
UNISWAP_ROUTER_ADDRESS=0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E
`;
writeFileSync(envPath, env);

console.log("✅ .env written with 5 fresh burner wallets (Sepolia).\n");
console.log(">>> FUND THIS ADDRESS (owner) with Sepolia ETH — it pays for everything and funds the agents:");
console.log(`    ${owner.address}\n`);
console.log("Agent addresses (the owner funds these automatically via `npm run fund:agents`):");
console.log(`    broadcaster : ${broadcaster.address}`);
console.log(`    proposer    : ${proposer.address}`);
console.log(`    guardian    : ${guardian.address}`);
console.log(`    recovery    : ${recovery.address}   (never sends — no ETH needed)`);
