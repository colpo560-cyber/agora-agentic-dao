/** Diagnose a reverted tx: gas used vs limit, and replay to surface the revert reason. */
import { decodeErrorResult, type Hex } from "viem";
import { ALL_ERROR_ABI } from "@bloxchain/sdk";
import { publicClient } from "../config.js";

const hash = process.argv[2] as Hex;
if (!hash) throw new Error("usage: tsx src/scripts/diag.ts <txHash>");

const tx = await publicClient.getTransaction({ hash });
const rcpt = await publicClient.getTransactionReceipt({ hash });
console.log(`status=${rcpt.status}  gasUsed=${rcpt.gasUsed}  gasLimit=${tx.gas}  ${rcpt.gasUsed === tx.gas ? "⚠️ OUT-OF-GAS (used == limit)" : ""}`);

try {
  await publicClient.call({
    account: tx.from,
    to: tx.to ?? undefined,
    data: tx.input,
    gas: tx.gas,
    blockNumber: rcpt.blockNumber,
  });
  console.log("replay did NOT revert (state-dependent / gas).");
} catch (e) {
  const err = e as { message: string; cause?: { data?: Hex }; data?: Hex };
  const raw: Hex | undefined = err.cause?.data ?? err.data;
  console.log("revert message:\n" + err.message.split("\n").slice(0, 8).join("\n"));
  if (raw && raw !== "0x") {
    try {
      const decoded = decodeErrorResult({ abi: ALL_ERROR_ABI, data: raw });
      console.log(`decoded custom error: ${decoded.errorName}(${JSON.stringify(decoded.args)})`);
    } catch {
      console.log("raw revert data:", raw);
    }
  }
}
