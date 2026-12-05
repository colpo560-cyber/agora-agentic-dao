/**
 * The MANDATE = the on-chain "constitution" of the treasury.
 *
 * It encodes two things, both enforced by Bloxchain (not by off-chain checks):
 *   1. an ALLOWLIST (GuardController): which (functionSelector → target) calls the treasury may make;
 *   2. ROLES (RuntimeRBAC): a narrow PROPOSER agent that may only REQUEST the allowlisted action,
 *      and a GUARDIAN agent that may only APPROVE or CANCEL it — separation of powers, no single key.
 *
 * Both are applied via owner-signed meta-transactions (OWNER signs, BROADCASTER submits), which is
 * Bloxchain's canonical governed-config path (`*ConfigBatchRequestAndApprove`).
 */
import { keccak256, toBytes, toFunctionSelector, type Address, type Hex } from "viem";
import {
  GuardController,
  RuntimeRBAC,
  MetaTransactionSigner,
  MetaTransactionBuilder,
  metaTxDeadlineFor,
  guardConfigBatchExecutionParams,
  roleConfigBatchExecutionParams,
  encodeAddTargetToWhitelist,
  encodeCreateRole,
  encodeAddWallet,
  encodeAddFunctionToRole,
  GuardConfigActionType,
  RoleConfigActionType,
  GUARD_CONTROLLER_OPERATION_TYPES,
  GUARD_CONTROLLER_FUNCTION_SELECTORS,
  RUNTIME_RBAC_OPERATION_TYPES,
  RUNTIME_RBAC_FUNCTION_SELECTORS,
  TxAction,
  ALL_ERROR_ABI,
  type GuardConfigAction,
  type RoleConfigAction,
  type MetaTransaction,
} from "@bloxchain/sdk";
import { BLOX, chain, publicClient, SEND_GAS_LIMIT, type Actor } from "./config.js";

/** The single allowlisted action in the MVP: ERC20 `transfer` on the treasury token. */
export const TRANSFER_SIG = "transfer(address,uint256)" as const;
export const TRANSFER_SELECTOR = toFunctionSelector(TRANSFER_SIG);

export const MANDATE = {
  proposerRole: "AGORA_PROPOSER",
  guardianRole: "AGORA_GUARDIAN",
  /** Human-readable summary surfaced by the Analyst agent and the README. */
  describe(token: Address): string {
    return [
      `Allowlist: ${TRANSFER_SIG} → ${token} (the treasury token) ONLY`,
      `Proposer role may: REQUEST the allowlisted transfer (time-locked)`,
      `Guardian role may: APPROVE or CANCEL a pending transfer`,
      `Everything else (any other target/selector) is rejected on-chain.`,
    ].join("\n  • ");
  },
} as const;

/** Role hash derivation — RuntimeRBAC keys roles by keccak256 of the role name bytes. */
export const roleHash = (name: string): Hex => keccak256(toBytes(name));

/** TxAction[] → a permission bitmap (EngineBlox: bit (1<<action)). */
const bitmap = (actions: number[]): number => actions.reduce((b, a) => b | (1 << a), 0);

// ---------- batch builders ----------

/** Guard config: whitelist the token as the only allowed target for the transfer selector.
 *  `transfer(address,uint256)` (0xa9059cbb) is already a registered guarded selector on BasicAccount,
 *  so re-registering it reverts `ResourceAlreadyExists` — we only add the target to its whitelist. */
export function buildGuardConfigActions(token: Address): GuardConfigAction[] {
  return [
    {
      actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
      data: encodeAddTargetToWhitelist(publicClient, BLOX.guardDefs, TRANSFER_SELECTOR, token),
    },
  ];
}

/**
 * Desired role grants. A governed call validates permission on BOTH the execution selector (transfer)
 * AND the handler selector it is invoked through (executeWithTimeLock / approve / cancel), so each role
 * needs a grant on both. `handlerForSelectors` is cosmetic here (the transfer + handler schemas are in
 * flexible mode) but we point it at the transfer selector for clarity.
 */
interface DesiredRole {
  name: string;
  hash: Hex;
  wallet: Address;
  grants: { selector: Hex; bitmap: number }[];
}

export function desiredRoles(proposer: Address, guardian: Address): DesiredRole[] {
  const S = GUARD_CONTROLLER_FUNCTION_SELECTORS;
  const REQUEST = bitmap([TxAction.EXECUTE_TIME_DELAY_REQUEST]);
  const APPROVE = bitmap([TxAction.EXECUTE_TIME_DELAY_APPROVE]);
  const CANCEL = bitmap([TxAction.EXECUTE_TIME_DELAY_CANCEL]);
  const APPROVE_CANCEL = bitmap([TxAction.EXECUTE_TIME_DELAY_APPROVE, TxAction.EXECUTE_TIME_DELAY_CANCEL]);
  return [
    {
      name: MANDATE.proposerRole,
      hash: roleHash(MANDATE.proposerRole),
      wallet: proposer,
      grants: [
        { selector: TRANSFER_SELECTOR, bitmap: REQUEST }, // may REQUEST the transfer
        { selector: S.EXECUTE_WITH_TIMELOCK_SELECTOR, bitmap: REQUEST }, // via the executeWithTimeLock handler
      ],
    },
    {
      name: MANDATE.guardianRole,
      hash: roleHash(MANDATE.guardianRole),
      wallet: guardian,
      grants: [
        { selector: TRANSFER_SELECTOR, bitmap: APPROVE_CANCEL }, // may APPROVE/CANCEL the transfer
        { selector: S.APPROVE_TIMELOCK_EXECUTION_SELECTOR, bitmap: APPROVE }, // via the approve handler
        { selector: S.CANCEL_TIMELOCK_EXECUTION_SELECTOR, bitmap: CANCEL }, // via the cancel handler
      ],
    },
  ];
}

// ---------- submit (owner-signed meta-tx, broadcaster-submitted) ----------

interface ConfigSubmit {
  account: Address;
  owner: Actor;
  ownerPk: Hex;
  broadcaster: Actor;
  handlerSelector: Hex;
  executeSelector: Hex;
  operationType: Hex;
  executionParams: Hex;
  send: (metaTx: MetaTransaction, options: { from: Address; gas?: bigint }) => Promise<{ hash: Hex; wait: () => Promise<unknown> }>;
  wrapper: GuardController | RuntimeRBAC;
}

async function submitConfig(s: ConfigSubmit): Promise<Hex> {
  const signer = new MetaTransactionSigner(publicClient, undefined, s.account, chain);
  const deadline = await metaTxDeadlineFor(publicClient, 3600n);
  // OWNER signs a request-and-approve meta-tx for the config batch; BROADCASTER executes it.
  const metaTxParams = await s.wrapper.createMetaTxParams(
    s.account,
    s.handlerSelector,
    TxAction.SIGN_META_REQUEST_AND_APPROVE,
    deadline,
    0n,
    s.owner.address,
  );
  const txParams = MetaTransactionBuilder.createTxParams(
    s.owner.address, // requester
    s.account, // target = the account itself (self-call to execute*ConfigBatch)
    0n,
    8_000_000n, // inner gasLimit forwarded to execute*ConfigBatch (register+whitelist / role batch are heavy)
    s.operationType,
    s.executeSelector,
    s.executionParams,
  );
  const unsigned = await signer.createUnsignedMetaTransactionForNew(txParams, metaTxParams);
  const signed = await signer.signMetaTransaction(unsigned, s.owner.address, s.ownerPk);
  // Outer tx gas must leave the inner call its full allocation after the EIP-150 63/64 rule.
  const res = await s.send(signed, { from: s.broadcaster.address, gas: 20_000_000n });
  await s.wrapper.waitForTransactionAndAssertInner(res as never, { abi: ALL_ERROR_ABI });
  return res.hash;
}

/** Apply the allowlist (GuardController guard-config batch). */
export async function applyAllowlist(args: {
  account: Address;
  owner: Actor;
  ownerPk: Hex;
  broadcaster: Actor;
  token: Address;
}): Promise<Hex | null> {
  // Idempotent: skip if the token is already whitelisted for the transfer selector.
  const reader = new GuardController(publicClient, undefined, args.account, chain, args.owner.address);
  const existing = await reader
    .getFunctionWhitelistTargets(TRANSFER_SELECTOR, args.owner.address)
    .catch(() => [] as Address[]);
  if (existing.map((a) => a.toLowerCase()).includes(args.token.toLowerCase())) return null;
  // The BROADCASTER submits the tx, so the wrapper must be bound to the broadcaster's local account
  // (otherwise viem falls back to eth_sendTransaction, which public RPC nodes reject). The OWNER only
  // signs the inner meta-tx, which happens offline via MetaTransactionSigner + ownerPk.
  const guard = new GuardController(publicClient, args.broadcaster.client, args.account, chain);
  const executionParams = guardConfigBatchExecutionParams(publicClient, BLOX.guardDefs, buildGuardConfigActions(args.token));
  return submitConfig({
    account: args.account,
    owner: args.owner,
    ownerPk: args.ownerPk,
    broadcaster: args.broadcaster,
    handlerSelector: GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_META_SELECTOR,
    executeSelector: GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR,
    operationType: GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH,
    executionParams,
    wrapper: guard,
    send: (m, o) => guard.guardConfigBatchRequestAndApprove(m, o),
  });
}

/** Apply the roles (RuntimeRBAC role-config batch). Returns the two role hashes. */
export async function applyRoles(args: {
  account: Address;
  owner: Actor;
  ownerPk: Hex;
  broadcaster: Actor;
  proposer: Address;
  guardian: Address;
}): Promise<{ txHash: Hex | null; proposerRoleHash: Hex; guardianRoleHash: Hex }> {
  const want = desiredRoles(args.proposer, args.guardian);
  const proposerRoleHash = want[0].hash;
  const guardianRoleHash = want[1].hash;

  // Grant-level idempotency: create a role / add a wallet only if missing, and add only the grants
  // not already present. Handles a fresh account, a partially-configured one, and a clean re-run.
  const rbacReader = new RuntimeRBAC(publicClient, undefined, args.account, chain, args.owner.address);
  const existingRoles = (await rbacReader.getSupportedRoles(args.owner.address).catch(() => [] as Hex[])).map((r) => r.toLowerCase());

  const d = BLOX.rbacDefs;
  const toTransfer = [TRANSFER_SELECTOR] as readonly Hex[];
  const actions: RoleConfigAction[] = [];

  for (const role of want) {
    const roleExists = existingRoles.includes(role.hash.toLowerCase());
    if (!roleExists) {
      actions.push({ actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(publicClient, d, role.name, 1n) });
      actions.push({ actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(publicClient, d, role.hash, role.wallet) });
    }
    const perms = roleExists
      ? ((await rbacReader.getActiveRolePermissions(role.hash, args.owner.address).catch(() => [])) as { functionSelector: Hex }[])
      : [];
    const granted = new Set(perms.map((p) => p.functionSelector.toLowerCase()));
    for (const g of role.grants) {
      if (!granted.has(g.selector.toLowerCase())) {
        actions.push({
          actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
          data: encodeAddFunctionToRole(publicClient, d, role.hash, {
            functionSelector: g.selector,
            grantedActionsBitmap: g.bitmap,
            handlerForSelectors: toTransfer,
          }),
        });
      }
    }
  }

  if (actions.length === 0) return { txHash: null, proposerRoleHash, guardianRoleHash };

  const rbac = new RuntimeRBAC(publicClient, args.broadcaster.client, args.account, chain); // broadcaster submits (see applyAllowlist)
  const executionParams = roleConfigBatchExecutionParams(publicClient, BLOX.rbacDefs, actions);
  const txHash = await submitConfig({
    account: args.account,
    owner: args.owner,
    ownerPk: args.ownerPk,
    broadcaster: args.broadcaster,
    handlerSelector: RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_META_SELECTOR,
    executeSelector: RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR,
    operationType: RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH,
    executionParams,
    wrapper: rbac,
    send: (m, o) => rbac.roleConfigBatchRequestAndApprove(m, o),
  });
  return { txHash, proposerRoleHash, guardianRoleHash };
}
