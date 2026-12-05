# Builder feedback — Bloxchain Protocol (@bloxchain/sdk 2.0.2, @bloxchain/contracts 2.0)

Honest notes from building Agora against the SDK. Overall: the protocol model is genuinely well-designed
for agentic apps — the "agent proposes/signs, a different actor settles" posture is exactly right, and the
guardrails are real. The friction was mostly in discovery, not in the design.

## What worked well
- **Separation of powers is first-class.** `RuntimeRBAC` custom roles + `GuardController` allowlists made
  "a proposer that can only request, a guardian that can only approve/cancel" straightforward to express.
- **The wrappers are clean.** `SecureOwnable` / `RuntimeRBAC` / `GuardController` on one account address,
  each `(publicClient, walletClient, address, chain)`, is intuitive. `waitForTransactionAndAssertInner`
  catching *inner* failures (mined-but-FAILED) is a great touch — a real footgun handled for you.
- **Official addresses shipped in the package** (`official-deployed-addresses.json`) with a shared CreateX
  catalog across chains — no address hunting.
- **Definition encoders are local** (`encodeAddTargetToWhitelist`, `encodeCreateRole`, …), so a whole
  config batch can be assembled offline.

## Friction / papercuts
1. **Docs discovery was hard.** `docs.bloxchain.app/developers` renders as a nav shell; several
   `*.md?ask=` endpoints returned 500, and `npmjs.com/package/@bloxchain/sdk` 403'd. The *source* was the
   real documentation — the shipped `.d.ts` files, the `abi/` JSON, and the Foundry wiring tests
   (`SimpleVaultWiring.t.sol`) are excellent; the hosted docs undersell them. **Suggestion:** surface the
   `.d.ts` + a copy-pasteable end-to-end TS script (deploy → whitelist → role → request → approve) front
   and centre.
2. **The config-batch meta-tx is the steep part.** Building the `guardConfigBatchRequestAndApprove` /
   `roleConfigBatchRequestAndApprove` meta-tx (which `handlerSelector` vs `executeSelector`, which
   `TxAction`, `operationType`, `requester` vs self `target`) took reading `GuardControllerDefinitions.sol`
   + the exported selector constants to get right. A single `account.configureGuards(actions, {owner,
   broadcaster})` convenience that hides the meta-tx assembly would remove 80% of the integration risk.
3. **Role-hash derivation isn't obvious from the SDK.** To `ADD_WALLET` to a role created in the same
   batch I compute `keccak256(toBytes(roleName))`. A `roleHash(name)` export (or returning it from the
   create-role spec) would remove a guess.
4. **1-day minimum timelock is awkward for a live demo.** `BasicAccount` enforces 1–90 days, and a public
   testnet can't `vm.warp`. The *request*, *cancel*, and *rejected* paths all demo live, but "approved
   after delay" needs pre-staging or an anvil fork. A documented "demo/lab mode" (or a sub-day floor on a
   lab template) would help hackathon builders show the full happy path.
5. **Gas sizing is a sharp edge.** On Sepolia (Glamsterdam raised-tx-gas) a `cloneBlox` costs ~76M gas and
   fails under the 2^24 default; the `sendWithGasLimit: 100000000` overlay in the addresses file is the
   thing to use — `basicFactorySendGasLimit(network)` is the right helper but it's easy to miss. Calling
   this out louder in the quickstart would save a failed first mint.

## Live-run findings (things that cost us a debug cycle each)
6. **Dual permission (execution + handler).** A governed call validates `hasActionPermission` on BOTH the
   execution selector (`transfer`) AND the handler selector (`executeWithTimeLock` / `approve` / `cancel`).
   Granting only the execution selector reverts `NoPermission` with no hint that a second grant is needed.
   Worth one sentence + an example in the RBAC docs.
7. **Built-in selectors carry their own operationType.** `transfer` ships registered as `ERC20_TRANSFER`
   with its own `operationType`; passing the generic `CONTROLLER_OPERATION` reverts `NoPermission`. Reading
   it from `getFunctionSchema` works, but it's a non-obvious trap.
8. **Request gas is ~1M, not ~200k.** A time-locked *request* (storage + event-forward to the
   EventForwarder) cost ~970k gas; our 1M limit hit OOG and reverted with empty data (reads as "unknown
   reason"). A documented ballpark per operation would save the guesswork.
9. **Events are forwarded.** With an EventForwarder set, the account's `TransactionEvent` is accompanied by
   the forwarder's own event; `txIdFromReceipt` works, but integrators forwarding to a factory should know
   the txId also appears on the forwarder log.
10. **Pre-flight simulation vs load-balanced RPCs.** The SDK's default `simulationMode: 'strict'` does an
   `eth_call` that, on a load-balanced public RPC, can hit a node lagging the just-mined record and revert
   `ResourceNotFound` before sending. `simulationMode: 'skip'` on a follow-up action (e.g. cancel of a
   just-created record) is the pragmatic workaround; a built-in "wait-for-record" helper would be nicer.

## Net
The hard part of agentic treasuries — *enforcing* shared authority on-chain — is genuinely solved here.
The gap is a shorter path from "npm install" to "first governed action", mostly convenience wrappers over
the (correct, but low-level) meta-tx config flow and a demo-friendly timelock.
