/** Mine a CREATE2 salt so the hook address carries ONLY the BEFORE_SWAP flag (bit 7 = 0x80), then deploy it
 *  via the canonical deterministic CREATE2 factory. Saves the hook address to deployments.local.json. */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { concatHex, encodeAbiParameters, getContractAddress, keccak256, toHex, type Abi, type Address, type Hex } from "viem";
import { OWNER, BROADCASTER, publicClient, chain, explorer, must, loadState, saveState } from "../config.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const artifact = JSON.parse(readFileSync(join(root, "contracts", "AgoraDynamicFeeHook.artifact.json"), "utf8")) as { abi: Abi; bytecode: Hex };

const POOL_MANAGER = "0xE03A1074c86CFeDd5C142C4F04F1a1536e203543" as Address;
const CREATE2_FACTORY = "0x4e59b44847b379578588920cA78FbF26c0B4956C" as Address; // Arachnid deterministic deployer
const BEFORE_SWAP_FLAG = 0x80n;
const ALL_HOOK_MASK = 0x3fffn;

const o = must(OWNER, "owner");
const controller = (BROADCASTER?.address ?? o.address) as Address; // the Treasurer tunes the fee
const INITIAL_FEE = 3000; // 0.30%

if ((await publicClient.getBytecode({ address: CREATE2_FACTORY })) === undefined)
  throw new Error("CREATE2 factory not found on this chain");

const existing = loadState().hookAddress;
if (existing) { console.log(`hook already deployed → ${existing} (${explorer(existing)})`); process.exit(0); }

// init code = creation bytecode ++ abi-encoded constructor args
const args = encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "uint24" }], [POOL_MANAGER, controller, INITIAL_FEE]);
const initCode = concatHex([artifact.bytecode, args]);

// mine the salt so (address & 0x3FFF) == 0x80
let salt: Hex = "0x", hookAddr: Address = "0x0000000000000000000000000000000000000000";
for (let i = 0; i < 2_000_000; i++) {
  const s = toHex(i, { size: 32 });
  const addr = getContractAddress({ opcode: "CREATE2", from: CREATE2_FACTORY, salt: s, bytecode: initCode });
  if ((BigInt(addr) & ALL_HOOK_MASK) === BEFORE_SWAP_FLAG) { salt = s; hookAddr = addr; console.log(`mined salt after ${i} tries → ${addr}`); break; }
}
if (salt === "0x") throw new Error("could not mine a salt");

// deploy: send salt(32) ++ initCode to the factory
const hash = await o.client.sendTransaction({ account: o.client.account!, chain, to: CREATE2_FACTORY, data: concatHex([salt, initCode]) });
await publicClient.waitForTransactionReceipt({ hash });
const code = await publicClient.getBytecode({ address: hookAddr });
if (!code) throw new Error(`deploy failed — no code at ${hookAddr}`);
saveState({ hookAddress: hookAddr });
console.log(`✅ hook deployed → ${hookAddr}  ${explorer(hookAddr)}`);
console.log(`   controller (Treasurer) ${controller} · initial fee ${INITIAL_FEE} (0.30%) · flags ${(BigInt(hookAddr) & ALL_HOOK_MASK).toString(16)}`);
