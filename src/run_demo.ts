/** Full demo: print the mandate, then run the allowed / rejected / review scenes in order. */
import { showMandate, demoAllowed, demoRejected, demoReview } from "./demo.js";

console.log("════════════════════════════════════════════════════════");
console.log(" AGORA — agentic governed treasury (Bloxchain Protocol)");
console.log("════════════════════════════════════════════════════════");

showMandate();
await demoAllowed();
await demoRejected();
await demoReview();

console.log("\nEvery action above was accepted or rejected by the account itself, on-chain.");
console.log("Agents proposed; the guardrails decided.");
