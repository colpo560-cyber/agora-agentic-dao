# Agora — an agentic governance runtime for tokenized treasuries

> **Governance is a signal today; a human multisig still has to honour it.**
> Agora makes it a **runtime**: token-holders set a mandate, agents operate *inside* it, a guardian
> (or market) patrols the edges — **all enforced on-chain by [Bloxchain Protocol](https://github.com/PracticalParticle/Bloxchain-Protocol), not trusted.**

Built for the **Bloxchain "Best Governed Agentic App"** track. An AI-agent treasury where authority is
*shared*: no single key can move funds, and an agent cannot step outside its role or the allowlist —
no matter what it signs.

## Why it's not "just another agent wallet"

The big agent-wallet stacks (Coinbase AgentKit, Trust, BitGo…) give one agent a *scoped key*. That's
single-actor. Agora uses Bloxchain to give a **multi-actor organisation** with **separation of powers**:

| Agent | Bloxchain role | May do | May NOT do |
|---|---|---|---|
| **Analyst** | none (read-only) | read state + mandate, judge a proposal | sign or submit anything |
| **Proposer** | custom role, narrow | **request** the one allowlisted action | approve, cancel, or touch any other target |
| **Guardian** | custom role, narrow | **approve / cancel** a pending request | request or widen scope |
| *(Owner / Broadcaster / Recovery)* | protected | set the mandate, submit, recover | — |

This is Bloxchain's canonical posture: *the agent proposes/signs, a different actor settles.* The
guardrail **is** the thesis.

## The mandate (the on-chain "constitution")

Two things, both enforced by the account contract — never by this code:

1. **Allowlist** (`GuardController`): the treasury may only call `transfer(address,uint256)` on **one**
   target — the treasury token. Any other `(selector, target)` **reverts on-chain**.
2. **Roles** (`RuntimeRBAC`): a `AGORA_PROPOSER` that may only *request*, and a `AGORA_GUARDIAN` that
   may only *approve/cancel* — separation of powers.
3. **Amount routing**: Bloxchain gates *targets/selectors*, not amounts. So "spend caps" are modelled as
   a routing rule — routine calls go instant (meta-tx), large ones wait in **review-before-settle**.

## Where to look (verification)

- **Mandate / guardrail wiring** → [`src/mandate.ts`](src/mandate.ts) — allowlist + role batches, owner-signed meta-tx.
- **Agent roster** → [`src/agents.ts`](src/agents.ts) — Analyst (read-only), Proposer (`executeWithTimeLock`), Guardian (`approve`/`cancelTimeLockExecution`).
- **The three on-chain scenes** → [`src/demo.ts`](src/demo.ts) — allowed / rejected / review.
- **Treasury token** → [`contracts/TestToken.sol`](contracts/TestToken.sol) (compiled in-Node via solc, no Foundry).
- Bloxchain official addresses (Sepolia, CreateX `createx-v1.1.0`) are in [`src/config.ts`](src/config.ts).

## Run it

```bash
npm install
cp .env.example .env          # fill BURNER keys + a Sepolia RPC (owner needs test ETH + the token)
npm run compile:token         # -> contracts/TestToken.artifact.json   (verified: compiles)
npm run deploy:token          # 01 · deploy AGT
npm run create:account        # 02 · BasicFactory.cloneBlox -> governed treasury
npm run configure:mandate     # 03 · allowlist + roles + fund
npm run demo                  # 04/05/06 · allowed ✓  rejected ✗  review ⏸
```

> `compile:token` is `tsx src/scripts/compile_token.ts`. The clone on Sepolia needs ~76M gas; the send
> gas limit (100M, Glamsterdam raised-tx-gas) is set automatically in `config.ts`.

## Demo (allowed + rejected, as required)

- ✅ **ALLOWED** — Proposer requests the allowlisted transfer → accepted on-chain as a pending tx.
- ❌ **REJECTED** — Proposer aims at a non-allowlisted target → `GuardController` **reverts**.
- ⏸️ **REVIEW** — Proposer requests → Guardian **cancels** in the window (settlement after the 1-day
  timelock is shown via pre-staging / an anvil fork — see FEEDBACK.md).

## ✅ Live on Sepolia (verifiable)

The full flow runs end-to-end on Sepolia. Contracts and demo transactions:

| What | Address / tx |
|---|---|
| Governed treasury account | [`0x3e176F8D8994F64a8E4eC3d5deDF73Fd5D07F7d8`](https://sepolia.etherscan.io/address/0x3e176F8D8994F64a8E4eC3d5deDF73Fd5D07F7d8) |
| Treasury token (AGT) | [`0xd11254ff1fbb544729a5c8e04dcf75b484e47f91`](https://sepolia.etherscan.io/address/0xd11254ff1fbb544729a5c8e04dcf75b484e47f91) |
| Owner (constitution) | `0xAe7223A88fF0313152e57951fD4d0fB1d43cc683` |
| Proposer agent (request-only) | `0x7c7dd3f68a0a59A9306089044AE931C02d8Bc471` |
| Guardian agent (approve/cancel) | `0x4d1DCEd2B3E4A1Eec1e0b579513E9F56db10a495` |
| 📜 Mandate — roles granted | [tx](https://sepolia.etherscan.io/tx/0xc335e8d252ff4fdd560085b34e46023594eadb9a7e8030e378b6e803f3d29ae2) |
| ✅ ALLOWED — in-mandate request accepted | [tx](https://sepolia.etherscan.io/tx/0xc46ed6f79d7dd51d1b4e526c31bf491583e3a28ff00ed7a625f9e262aea2b51b) |
| ❌ REJECTED — non-allowlisted target reverts | [tx](https://sepolia.etherscan.io/tx/0x661952f46e2b60a249d25677dd8e73d60b49bfeedc424238dcfee30acb322c48) |
| ⏸️ REVIEW — guardian cancels pending | [request](https://sepolia.etherscan.io/tx/0xb052f3c5fdf1c8cd5e0ecf7290dd8483fa4c776cf7589cb00bd82c06a527a6b4) · [cancel](https://sepolia.etherscan.io/tx/0xef9d1b41e1f7e0fa51d77cf30668171204973ce17e6c07989cf662f7c3636412) |

## Roadmap

Agora runs end-to-end today: any ERC-20 → optional Bloxchain-governed treasury → optional Uniswap
market → on-chain agents, all live on Sepolia. Where it goes next:

- **Futarchy at the edge:** replace the Guardian's human veto with a **decision market on Uniswap v4
  conditional pools** — a market, not a lone human, decides whether an out-of-mandate action is
  released. This makes Uniswap the DAO's *decision engine*, not just its trading venue.
- **Mainnet + more venues:** graduate from Sepolia and route treasury ops across additional AMMs and fee tiers.
- **Richer agent strategies:** inventory-aware market-making, scheduled buyback-and-burn, and treasury
  diversification — all still bounded by the same on-chain mandate.

The mandate pattern is token-agnostic: point the allowlist + roles at a different token and treasury,
and the same runtime applies to **any ERC-20**.

## License

MIT.
