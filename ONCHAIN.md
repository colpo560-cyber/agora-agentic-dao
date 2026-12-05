# Agora — full function reference (everything on-chain)

> **Plug any ERC-20 → an Agentic DAO.**
> Bring any ERC-20, optionally wrap it in a **Bloxchain**-governed treasury, optionally seed a **Uniswap** market, and hand day-to-day management to on-chain **agents** — bounded by the mandate so they can *grow it but can't rug it*.

**Golden rule of this project: every state change is a real transaction on Ethereum Sepolia.**
Nothing below is faked or mocked. Balances and vote tallies are *read straight from the contracts*; every action is signed by a real key and *lands as a transaction you can open on Etherscan*. Where the UI ever shows a `sim` chip, it is explicitly labelled as such (that path only exists for legacy demo projects and is not reachable from the current navigation).

Chain: **Ethereum Sepolia** · Explorer links everywhere via `explorer(hash)` → `https://sepolia.etherscan.io/...`

---

## 1. On-chain building blocks

| Piece | Contract / mechanism | On-chain? |
|---|---|---|
| Platform currency | **TestUSDC** — 6-decimal ERC-20, open `mint()` | ✅ real ERC-20 |
| DAO token | **TestToken** ERC-20 (new) or **any existing ERC-20** you plug | ✅ real ERC-20 |
| Governed treasury | **Bloxchain** `BasicFactory.cloneBlox` → a smart-contract account with `GuardController` + `RuntimeRBAC` (allowlist, roles, guardian veto, 1-day timelock) | ✅ real account |
| Voting | **MiniGovernor** — token-weighted, reads `balanceOf` at vote time | ✅ real governor |
| Market (per-DAO) | **Uniswap v2** TOKEN/USDC pool on Sepolia | ✅ real pool |
| Market (flagship) | **Uniswap v4** pool + **dynamic-fee hook** controlled by the Treasurer | ✅ real pool + hook |
| Agents | 3 EOAs (**Analyst / Treasurer / Guardian**) each with its own wallet + `proposer`/`guardian`/`owner`/`broadcaster`/`recovery` roles | ✅ real keys, real txs |

Keys are burner keys in `.env` (gitignored); the UI only ever prints **addresses**, never private keys.

---

## 2. The agents (on-chain identities)

| Agent | Wallet | Can (on-chain) | Cannot (reverts on-chain) |
|---|---|---|---|
| 🔎 **Analyst** | own EOA | `propose()` on the Governor | `castVote` → reverts: holds 0 voting tokens |
| 🤖 **Treasurer** | own EOA | `execute()` passed proposals · real Uniswap swaps · `setFee()` on the v4 hook · request a governed USDC release | send treasury funds to a **non-allowlisted** address → the Bloxchain account refuses it |
| 🛡️ **Guardian** | own EOA | `veto()` / cancel a pending governed payment | `execute()` an un-passed proposal → reverts: quorum not reached |

`GET /api/agents` returns each agent's role, address, Etherscan link, and its `can`/`cannot` list.

---

## 3. Funding (self-serve, real tokens)

### `POST /api/usdc/mint` — mint test USDC
Calls `TestUSDC.mint(owner, amount)` on-chain and returns the new platform balance + tx link.
Wired to the **＋ mint USDC** buttons in the Plug wizard. → **real `mint` tx.**

### `POST /api/faucet/claim` — one-click funding for any wallet
From a dedicated faucet wallet, in three real transactions:
1. `TestToken.transfer(to, 1000 AGT)`
2. `sendTransaction(to, 0.02 ETH)` — gas so the wallet can actually sign
3. `TestUSDC.mint(to, 10000 USDC)`

One claim per address (tracked in `faucet.claims.local.json`). → **3 real txs**, each linked.

---

## 4. Plug a token → create an Agentic DAO

### `POST /api/agentic/create` → `createAgenticDao(...)`
A modular pipeline; each step is optional and each is on-chain:

1. **Treasury first (if ON)** — `BasicFactory.cloneBlox({ owner, broadcaster, recovery, timeLock: 1 day })`. Retries on a flaky RPC because the clone is deterministic. → **real clone deploy tx.**
2. **Bring your token**
   - *Create new*: `deployToken(name, symbol, supply)` → **real ERC-20 deploy.**
   - *Plug existing*: reads `symbol`/`decimals`/`totalSupply` of your address on-chain (rejects non-ERC-20). → **no redeploy, real reads.**
3. **Deploy Governor** — `deployGovernor(token, guardian, supply)` sets quorum from supply. → **real governor deploy.**
4. **Fund + configure treasury (if ON)**
   - `token.transfer(account, deposit)` (new tokens only) + `USDC.transfer(account, deposit)` → **real transfers.**
   - `applyAllowlist(token)` + `applyAllowlist(USDC)` + `applyRoles(proposer, guardian)` — writes the on-chain mandate via the Bloxchain owner-signed meta-tx through the broadcaster. → **real RBAC txs.**
5. **Seed liquidity (if ON, new tokens only)** — `seedLiquidity(token, qtyToken, qtyUsdc)` creates a real **Uniswap v2** TOKEN/USDC pair. → **real addLiquidity.**

Result: a DAO that is immediately a live on-chain object — token, Governor, (optional) governed treasury, (optional) Uniswap pool — all linkable on Etherscan.

### `GET /api/agentic` / `GET /api/agentic/:id`
Lists DAOs; the detail call **reads live from chain**: treasury `balanceOf` (token/USDC/ETH), Uniswap `poolInfo`, and the Governor's proposals/quorum. Returns Etherscan URLs for account, token, governor, pool.

---

## 5. Governance (per-DAO, token-weighted, fully on-chain)

| Endpoint | Signed by | On-chain call |
|---|---|---|
| `GET /api/agentic/:id/power?addr=` | — | reads the voter's token `balanceOf` = voting weight |
| `POST /api/agentic/:id/propose` | **Analyst** | `governorPropose(...)` → real proposal |
| wallet vote (`walletCastVote`) | **your wallet** (RainbowKit) | `MiniGovernor.castVote(id, support)` weighted by your balance |
| `POST /api/agentic/:id/execute` | **Treasurer** | `governorExecute(id)` **and** a governed USDC release (see §6) |
| `POST /api/agentic/:id/veto` | **Guardian** | `governorVeto(id)` |

The tally is **read from the Governor contract**, never from server memory. Votes are signed by *your* connected wallet, so weight = your real on-chain balance.

---

## 6. Treasury operations (governed, bounded, on-chain)

When the Treasurer executes a passed proposal on a DAO that has a treasury, it **releases a USDC operating budget from the cold governed account to its hot wallet** — through the full Bloxchain flow:

- `AnalystAgent.assess(token, to, amount)` checks the move is **within the on-chain mandate**.
- `ProposerAgent.proposeTransfer(...)` requests it — **allowlist-enforced, time-locked, guardian-vetoable**.
- If the target is **not allowlisted**, the account **refuses the transfer on-chain** (this is the anti-rug guarantee).

The flagship version (`treasurerExecute`) also releases 5,000 USDC cold→hot and, for fee proposals, calls `setFee()` on the Uniswap v4 hook (see §8). Every release/refusal is a real tx or a real revert.

---

## 7. The flagship Live demo — extra on-chain surfaces

### `POST /api/bot/tick` + heartbeat → `botTradeStep()`
The **Treasurer trading bot** runs real Uniswap swaps from its own wallet:
- Strategy: market-make around an EMA reference, **buyback** on dips past the band, **trim** on rips, bounded by a USDC budget.
- `flagBuy`/`flagSell` **throw if the swap reverts**, so only *confirmed, successful* swaps are logged (every swap carries explicit gas + a receipt-status check). → **real swaps**, each linked in the live feed.
- `GET /api/bot` exposes trades count, budget left, reference price, band, bot wallet link.

### `GET /api/pool` + `POST /api/pool/buy` / `/sell`
Real pool state and real swaps on the flagship pool (v4 via `PoolSwapTest`, else v2 Router). Wallet-signed buys/sells use `walletBuyAgt`/`walletSellAgt` with on-chain `approve` first.

### `GET /api/onchain/state` + the on-chain enforcement panel
Reads the Bloxchain account's token balance and the **live transfer allowlist** straight from `GuardController`. Three buttons, three real outcomes:
- `POST /api/onchain/propose` → **allowed** payment to the allowlisted payee (pending, time-locked).
- `POST /api/onchain/attempt-drain` → **blocked on-chain** — the treasury reverts a transfer to a non-allowlisted address.
- `POST /api/onchain/cancel` → **Guardian veto** of a pending payment.

### `POST /api/projects/:id/agents/try-forbidden`
Deliberately fires actions that **must revert**, and lands them as reverted txs = proof:
- Analyst `castVote` → reverts (0 voting power).
- Guardian `execute` un-passed → reverts (not passed).
- Treasurer transfer to non-allowlisted → treasury refuses.

---

## 8. Uniswap — exactly where it's used

| Surface | Uniswap version | What happens on-chain |
|---|---|---|
| Plug flow → "Seed liquidity" | **v2** | `seedLiquidity` creates a real TOKEN/USDC pair; `poolInfo` reads reserves/price |
| Flagship market | **v4** | pool initialized under the official Sepolia `PoolManager`; swaps via `PoolSwapTest` |
| Flagship dynamic fee | **v4 hook** | `AgoraDynamicFeeHook` — the **Treasurer is the hook's controller**. A passed fee proposal → `setFee(uint24)` on-chain → `beforeSwap` returns `fee \| OVERRIDE_FEE_FLAG`, so the *next swap uses the new fee* |

`GET /api/hook` returns the live fee, the hook address, its controller (Treasurer), pool id, and PoolManager — all on-chain.

---

## 9. The live agent feed

`GET /api/feed` streams the agents' actions. The header states it plainly: **every line is a real on-chain tx**, and each entry carries a `proof ↗` link to Etherscan. The feed is built from logged actions that each already waited on a real receipt.

---

## 10. What runs off-chain (and why that's fine)

To be precise and honest:
- **Orchestration logic** (which proposal idea to draft, the bot's strategy math, who to pay) runs in the Node server that holds the agents' burner keys. This is the "agent brain."
- **Every consequential action that logic decides on is executed on-chain** as a real, signed, receipt-checked transaction — and every *guarantee* (allowlist, quorum, veto, timelock, fee) is enforced by the contracts, not the server.

So the server can *decide* to do something stupid or malicious, and the chain will still **refuse anything outside the mandate**. That separation — smart agents, dumb-but-unbreakable rails — is the whole point: **they can grow the treasury, they can't rug it.**

---

## 11. Access

Desktop only (viewport ≥ 860px or non-mobile user-agent). The app is a hands-on, wallet-signing demo built for a larger screen; mobile visitors get a "Desktop only" gate.
