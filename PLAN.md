# Agora — Agentic Governance Runtime (Hackathon Plan)

> Working name: **Agora** (l'assemblea *e* il mercato dell'Atene antica → governance + futarchy).
> Tesi: *"La governance oggi è un segnale che gli umani eseguono a mano. Agora la rende un runtime: i token-holder scrivono la costituzione, gli agenti operano dentro di essa, i mercati/veti presidiano i bordi — tutto enforced on-chain, non fidato."*

## Strategia: IMPEGNO PROGRESSIVO
- Core **Bloxchain** costruito per primo (Gg 1–4) = vittoria "morbida" blindata.
- **Checkpoint Gg 4**: core gira end-to-end? → Sì: aggiungo layer futarchy su **Uniswap v4** (Gg 5–6) e submetto a **entrambe le track**. No: taglio Uniswap, rifinisco Bloxchain, submetto solo quella.
- Non si rischia mai la vittoria sicura per l'upside Uniswap.

## Target
- **Bloxchain** ($1.750 — 1°/2°/3° = $1.000/$500/$250) → bersaglio MORBIDO (sponsor nuovo, giudici = team, idea nella loro tesi). **Priorità.**
- **Uniswap main** ($3.000 — 1°/2°/3° = $1.500/$1.000/$500) → bersaglio DURO. Upside ad alta varianza.

---

## Architettura a 3 strati

1. **Constitution layer** (token-holder, raro, on-chain) — mandato: allowlist contratti/funzioni, regola di routing degli importi, obiettivi, roster agenti.
2. **Operating layer** (agenti, continuo) — propongono/firmano/approvano dentro il mandato, con **separazione dei poteri**. Enforced da RuntimeRBAC + GuardController.
3. **Adjudication layer** (mercati + veti, per i bordi) — azione fuori-mandato/alto rischio → hold → **mercato futarchy (v4)** o finestra di veto token-holder.

## Roster di agenti (il cuore originale)

| Agente | Ruolo Bloxchain | Chiave? | Cosa fa |
|---|---|---|---|
| **Analyst** | nessuno (public client) | ❌ | Monitora treasury+mercati, valuta proposta vs mandato/rischio. Advisory. |
| **Proposer** | custom role stretto (signer) | ✅ ristretta | Crea e **firma** la meta-tx in-mandato → esporta `.bloxmeta.json`. |
| **Risk/Guardian** | approver role | ✅ | Valida indipendentemente; **cancella** nell'hold window. Check-and-balance. |
| **Adjudication gate** | — | — | Mercato futarchy v4 o veto → rilascia/blocca l'esecuzione finale (non è un agente: è la porta decentralizzata). |
| **Broadcaster** | Broadcaster role | ✅ | Submette la meta-tx approvata (umano in demo o automatico per routine). |

> Modello canonico Bloxchain: **l'agente propone/firma, un secondo attore approva/broadcasta.** Mai dare Owner/Broadcaster/Recovery a un agente. "An agent cannot widen its own access." → la nostra "autorità condivisa" È il loro pattern.

## Elemento originale
Invece di "un umano clicca broadcast", a rilasciare la meta-tx firmata è l'**esito di un mercato futarchy (pool v4 condizionali)** o una **finestra di veto dei token-holder**. Resta dentro il modello Bloxchain (un attore diverso dall'agente autorizza), ma più decentralizzato. → è anche l'integrazione Uniswap **centrale** (i mercati *girano* su v4), non bolted-on.

---

## Piano 7 giorni

### Gg 1 — Setup + deploy account
- Foundry/node, `npm i @bloxchain/sdk @bloxchain/contracts viem`.
- Deploy ERC20 di test.
- Deploy account governato su **Sepolia** (pattern CopyBlox: proxy + `initialize(initialOwner, broadcaster, recovery, timeLockPeriodSec, eventForwarder)`).
- **CONFERMARE i metodi esatti** RBAC (assegnazione ruoli) + GuardController (allowlist) leggendo `contracts/examples/.../CopyBlox.sol` + API ref `runtime-rbac` / `guard-controller`.

### Gg 2 — Mandato
- GuardController: allowlist = Uniswap router + token (contract + function selectors).
- RBAC: Proposer = custom role stretto; Guardian = approver; Broadcaster set.
- Flusso request→hold→approve con `executeWithTimeLock(...)` → `approveTimeLockExecution(txId)`; e path istantaneo `requestAndApproveExecution` (meta-tx EIP-712).
- **Obiettivo**: una azione in-mandato eseguita end-to-end.

### Gg 3 — Roster agenti (veri, Claude-driven)
- Analyst (read-only policy eval) · Proposer (firma meta-tx → `.bloxmeta.json`) · Guardian (approve/cancel).
- Separazione dei poteri funzionante.

### Gg 4 — Demo core + CHECKPOINT
- ✅ azione in-mandato → esegue, tx su explorer.
- ❌ target fuori allowlist (drain) → **revert on-chain** ("a call to an unlisted contract reverts regardless of what was signed").
- ⏸️ importo sopra soglia → routing a hold → Guardian cancella/approva.
- **Decisione cross-track**: solido → Gg5-6 Uniswap. Fragile → polish Bloxchain, stop.

### Gg 5 (se cross-track) — Layer futarchy su v4
- UNA proposta binaria → due pool v4 condizionali (YES/NO) vs USDC.
- Prezzo più alto = decisione → rilascia/blocca la meta-tx fuori-mandato.
- Niente motore futarchy generico: risoluzione hardcoded.

### Gg 6 — Pluggabilità + docs
- Factory "puntala a qualsiasi ERC20" (stub, demo con 1 token).
- README che punta a contratti/righe **per entrambe le track**.
- `FEEDBACK.md` root (onesto: commit-reveal/limiti, esperienza SDK v4+Bloxchain).
- Compilare i 2 form (Bloxchain Builder + Uniswap Developer).

### Gg 7 — Video + submit
- Demo video 2–4 min: allowed + rejected on-chain (requisito Bloxchain).
- Buffer, submit a entrambe.

---

## Rischi & mitigazioni
- **Nomi metodi RBAC/Guard non confermati** → priorità assoluta Gg1 (leggi CopyBlox.sol).
- **Cap importi non nativi** → modellati come routing (istantaneo vs review). NON promettere "spend cap" come guard.
- **Futarchy v4 = scope bomb** → gated dal checkpoint Gg4; versione minimale (1 proposta binaria).
- **Agenti devono sembrare veri** (Claude-driven), non `if` scriptati — è il differenziatore vs i 34 "agent wallet".
- **Overclaim** → NON dire "ho fatto un DAO framework". Dire "layer di governance agentica che generalizza a un framework pluggable". I giudici auditano.

## Requisiti qualificazione (si sovrappongono molto)
- Entrambe: repo pubblico + `FEEDBACK.md` root + form.
- Bloxchain: deploy ≥1 account governato su rete supportata + video 2–4 min (allowed+rejected).
- Uniswap: README punta a contratti/righe dell'integrazione v4.

## Indirizzi Bloxchain (condivisi, via CreateX)
- EngineBlox: `0x3500b5A7B73d691b32Cec7BB7346DC16E78808a3`
- BasicFactory: `0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8`
- BasicAccount: `0xcD82b509a099B69e612eBC8c20bBe9f900b17402`
- Testnet: Sepolia, Base/OP/Arbitrum Sepolia. Licenza MPL-2.0.

## Link
- Bloxchain docs: https://docs.bloxchain.app/developers · For AI agents: https://docs.bloxchain.app/developers/for-ai-agents · Quickstart: https://docs.bloxchain.app/get-started/developer-quickstart
- Bloxchain GitHub: https://github.com/PracticalParticle/Bloxchain-Protocol · Deployed addresses JSON: official-deployed-addresses.json
- Uniswap CCA: https://github.com/Uniswap/continuous-clearing-auction · v4-template + BaseHook (v4-periphery)
- Repo Bloxchain clonato (reference, non committare): C:\Users\piera\Desktop\DEV\_refs\Bloxchain-Protocol

---

## API confermata (recon dai sorgenti — Gg1 sbloccato)

### Decisione chiave: NIENTE Solidity custom per l'MVP
Usiamo **BasicAccount + GuardController** per chiamare contratti esterni (Uniswap) via allowlist generica. Non serve scrivere un Account custom (tipo SimpleVault). "Extending an Account is optional" → confermato. Tutto via SDK + Definitions.

### Vincolo demo: timelock minimo 1 giorno
`BasicAccount` accetta timelock 1–90 giorni. In live testnet non puoi avanzare il tempo. Quindi il design della demo:
- ✅ **Azione permessa istantanea** → path **meta-tx** `requestAndApproveExecution(metaTx)` (bypassa il delay). LIVE ok.
- ❌ **Azione rifiutata** (target fuori allowlist) → GuardController **reverte** subito. LIVE ok.
- ⏸️ **Review-before-settle** → `executeWithTimeLock(...)` crea la pending → Guardian fa `cancelTimeLockExecution(txId)` **subito** (il cancel non aspetta). LIVE ok.
- ⏳ **Approvazione dopo delay** → pre-staging (request 1 giorno prima) o anvil fork con time-warp per il video.

### Sequenza esatta di chiamate

**Setup**
1. Deploy ERC20 test (ref: `contracts/examples/extra/BasicERC20.sol`).
2. Crea treasury account: `BasicFactory.cloneBlox(initialOwner, broadcaster, recovery, timeLockPeriodSec)` — `initialOwner` DEVE essere `msg.sender`; gas limit **16777216**. Ritorna l'indirizzo del clone. (BasicFactory su Sepolia: `0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8`.)

**Configura mandato** (via workflow governato, firmato owner, OWNER_ROLE only)
3. Allowlist Uniswap: costruisci `GuardConfigAction[]` con `ADD_TARGET_TO_WHITELIST` (+ `REGISTER_FUNCTION`) → owner firma meta-tx → `guardConfigBatchRequestAndApprove(metaTx)` (submessa dal broadcaster). Encoder: `GuardControllerDefinitions.guardConfigBatchExecutionParams(...)`.
4. Ruolo Proposer stretto: `RoleConfigAction[]` con `CREATE_ROLE` + `ADD_WALLET`(agent) + `ADD_FUNCTION_TO_ROLE`(selettore Uniswap) → owner firma → `roleConfigBatchRequestAndApprove(metaTx)`. NB: OWNER/BROADCASTER/RECOVERY protetti, non editabili via batch.

**Operate** (agente Proposer, chiave a ruolo stretto)
5. Istantaneo: firma meta-tx → `requestAndApproveExecution(metaTx)` (serve perm `EXECUTE_META_REQUEST_AND_APPROVE`).
   Oppure time-locked: `executeWithTimeLock(target, value, selector, params, gas, operationType)` → `approveTimeLockExecution(txId)` / Guardian `cancelTimeLockExecution(txId)`.
6. Rifiuto: Proposer prova target non in allowlist → **revert**.

### Metodi reali (interfacce)
- **IGuardController**: `executeWithTimeLock`, `approveTimeLockExecution`, `cancelTimeLockExecution`, `*WithMetaTx`, `requestAndApproveExecution`, `guardConfigBatchRequestAndApprove`, `executeGuardConfigBatch`. Enum `GuardConfigActionType`: ADD/REMOVE_TARGET_FROM_WHITELIST, REGISTER/UNREGISTER_FUNCTION.
- **IRuntimeRBAC**: `roleConfigBatchRequestAndApprove`, `executeRoleConfigBatch`. Enum `RoleConfigActionType`: CREATE_ROLE, REMOVE_ROLE, ADD_WALLET, REVOKE_WALLET, ADD/REMOVE_FUNCTION_FROM_ROLE.
- **ISecureOwnable/IBaseStateMachine**: `owner()`, `getBroadcasters()`, `getRecovery()`, `getTimeLockPeriodSec()`, `getPendingTransactions()`, `getTransaction(txId)`, `watchContractEvent()`.
- **BasicFactory**: `cloneBlox`, `cloneBloxDeterministic`, `predictClone`, `isClone`.
- ABI pronti in `_refs/Bloxchain-Protocol/abi/*.json` (TestAccount.abi.json = account completo). Solidity `pragma 0.8.35`; account = EIP-1167 clone; config via meta-tx firmata owner + broadcast.
