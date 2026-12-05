/** Initialize a dynamic-fee TOKEN/USDC Uniswap v4 pool bound to our hook, then save the pool id. */
import "dotenv/config";
import { encodeAbiParameters, keccak256, type Abi, type Address, type Hex } from "viem";
import { OWNER, publicClient, chain, explorer, must, loadState, saveState } from "../config.js";

const POOL_MANAGER = "0xE03A1074c86CFeDd5C142C4F04F1a1536e203543" as Address;
const DYNAMIC_FEE = 0x800000; // LPFeeLibrary.DYNAMIC_FEE_FLAG
const TICK_SPACING = 60;

const o = must(OWNER, "owner");
const { tokenAddress, usdcAddress, hookAddress } = loadState();
if (!tokenAddress || !usdcAddress || !hookAddress) throw new Error("need token + usdc + hook deployed");

// currency0 < currency1 (sorted). decimals: AGT 18, USDC 6.
const agt = tokenAddress.toLowerCase() as Address, usdc = usdcAddress.toLowerCase() as Address;
const agtIs0 = BigInt(agt) < BigInt(usdc);
const currency0 = (agtIs0 ? agt : usdc) as Address;
const currency1 = (agtIs0 ? usdc : agt) as Address;
const dec0 = agtIs0 ? 18 : 6, dec1 = agtIs0 ? 6 : 18;

// target price 0.50 USDC per AGT → raw price = (price * 10^decUSDC)/10^decAGT, expressed as currency1/currency0
// we want human price AGT=$0.50. Build sqrtPriceX96 = isqrt( price1perTokenRaw * 2^192 ).
function isqrt(n: bigint): bigint { if (n < 0n) throw new Error("neg"); if (n < 2n) return n; let x = n, y = (x + 1n) / 2n; while (y < x) { x = y; y = (x + n / x) / 2n; } return x; }
// rawPrice (currency1 per currency0) in smallest units
const AGT_PER = 10n ** 18n, USDC_PER = 10n ** 6n;
// if currency0 = AGT: price c1/c0 = 0.5 USDC per 1 AGT = (0.5*1e6)/(1e18)
// if currency0 = USDC: price c1/c0 = AGT per USDC = (2*1e18)/(1e6)
const num = agtIs0 ? 5n * USDC_PER / 10n : 2n * AGT_PER; // 0.5 or 2.0 scaled
const den = agtIs0 ? AGT_PER : USDC_PER;
const sqrtPriceX96 = isqrt((num * (1n << 192n)) / den);
void dec0; void dec1;

const PM_ABI = [
  { type: "function", name: "initialize", stateMutability: "nonpayable", inputs: [{ name: "key", type: "tuple", components: [{ name: "currency0", type: "address" }, { name: "currency1", type: "address" }, { name: "fee", type: "uint24" }, { name: "tickSpacing", type: "int24" }, { name: "hooks", type: "address" }] }, { name: "sqrtPriceX96", type: "uint160" }], outputs: [{ type: "int24" }] },
] as const satisfies Abi;

const key = { currency0, currency1, fee: DYNAMIC_FEE, tickSpacing: TICK_SPACING, hooks: hookAddress as Address };
console.log("initializing v4 pool:", { currency0, currency1, fee: "DYNAMIC", tickSpacing: TICK_SPACING, hook: hookAddress, sqrtPriceX96: sqrtPriceX96.toString() });

const hash = await o.client.writeContract({ address: POOL_MANAGER, abi: PM_ABI, functionName: "initialize", args: [key, sqrtPriceX96], account: o.client.account!, chain });
const rc = await publicClient.waitForTransactionReceipt({ hash });
if (rc.status !== "success") throw new Error(`initialize reverted (${hash})`);

// poolId = keccak256(abi.encode(PoolKey))
const poolId = keccak256(encodeAbiParameters(
  [{ type: "tuple", components: [{ type: "address" }, { type: "address" }, { type: "uint24" }, { type: "int24" }, { type: "address" }] }],
  [[currency0, currency1, DYNAMIC_FEE, TICK_SPACING, hookAddress as Address]],
)) as Hex;
saveState({ v4PoolId: poolId });
console.log(`✅ v4 pool initialized  ${explorer(hash)}`);
console.log(`   poolId ${poolId}`);
