# Deploying Agora — `agora.pierandrea.io`

Architecture chosen: **frontend on Vercel, backend on your always-on VM (tcgvault)**, with Vercel
proxying `/api/*` to the VM. The browser only ever talks to `agora.pierandrea.io` (same-origin), so
there are no CORS or mixed-content issues.

```
 browser ──► agora.pierandrea.io (Vercel, static React)
                 │  /api/*  (Vercel rewrite, server-side proxy)
                 ▼
          agora-api.pierandrea.io (your VM: Caddy HTTPS → Node :5173)
                 │  real transactions
                 ▼
              Ethereum Sepolia
```

Two DNS records are needed (you manage DNS):

| Host | Type | Value |
|---|---|---|
| `agora.pierandrea.io` | CNAME | `cname.vercel-dns.com` (Vercel shows the exact value when you add the domain) |
| `agora-api.pierandrea.io` | A | `<your VM's public IP>` |

---

## Part A — Frontend on Vercel

The frontend lives in `web/` and its Vercel config is `web/vercel.json` (Vite build + the `/api` proxy).

**Option 1 — CLI (run these yourself; `vercel login` is interactive).** From the repo in this session,
prefix with `!` so the output lands here:

```
! npm i -g vercel
! cd web; vercel login
! cd web; vercel link          # create/link the project; set Root Directory = web when asked
! cd web; vercel --prod        # first prod deploy → gives you a *.vercel.app URL
```

**Option 2 — Dashboard.** New Project → import this repo → **Root Directory = `web`** → Framework
auto-detects **Vite** → Deploy.

Then add the domain:
```
! cd web; vercel domains add agora.pierandrea.io
```
(or Dashboard → Project → Settings → Domains → add `agora.pierandrea.io`). Vercel will show the exact
CNAME to create — add it in your DNS.

> The `/api` proxy target in `web/vercel.json` is `https://agora-api.pierandrea.io`. If you pick a
> different backend host, edit that file and redeploy.

No env vars are required on Vercel — the frontend holds no secrets (all keys live on the VM).

---

## Part B — Backend on the VM (tcgvault)

Prereqs on the VM: Node ≥ 20, git, and this repo checked out (e.g. `/opt/agora/AgenticMarket`).

```bash
# 1) get the code + install
sudo mkdir -p /opt/agora && sudo chown $USER /opt/agora
cd /opt/agora
git clone <your-repo-url> AgenticMarket     # or rsync/scp the folder up
cd AgenticMarket
npm ci

# 2) bring up the .env (NEVER commit this) — the same burner keys/RPC/addresses you use locally
#    OWNER_PK, BROADCASTER_PK, RECOVERY_PK, PROPOSER_PK, GUARDIAN_PK, RPC_URL, deployed addresses, etc.
#    plus deployment state JSONs the app expects (config/*.json, *.local.json) if they are not generated.
nano .env

# 3) build the frontend ONCE (so the backend's static route has something; harmless — Vercel serves the real FE)
cd web && npm ci && npm run build && cd ..

# 4) run it always-on via systemd
sudo cp deploy/agora-backend.service /etc/systemd/system/agora-backend.service
sudo nano /etc/systemd/system/agora-backend.service   # fix User= and WorkingDirectory=
sudo systemctl daemon-reload
sudo systemctl enable --now agora-backend
journalctl -u agora-backend -f                         # confirm "Agora Launchpad → http://localhost:5173"
```

Alternative to systemd (pm2):
```bash
npm i -g pm2
PORT=5173 CORS_ORIGIN=https://agora.pierandrea.io pm2 start "npx tsx src/server.ts" --name agora
pm2 save && pm2 startup     # follow the printed command to persist across reboots
```

### HTTPS for the backend (Caddy)
`deploy/Caddyfile` reverse-proxies `agora-api.pierandrea.io` → `127.0.0.1:5173` and auto-gets a TLS cert.
Install Caddy (commands are in the Caddyfile header), then:
```bash
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
sudo systemctl reload caddy
```
Open the firewall for 80/443 (GCP: allow http/https on the VM; `sudo ufw allow 80,443/tcp` if ufw is on).

---

## Part C — Verify

```bash
# backend reachable over HTTPS directly:
curl https://agora-api.pierandrea.io/api/agents
# frontend + proxy end-to-end (after DNS propagates):
#   open https://agora.pierandrea.io  → connect wallet → the live demo KPIs should load (they come from /api)
```

Checklist:
- [ ] `agora-api.pierandrea.io/api/agents` returns JSON over HTTPS
- [ ] `agora.pierandrea.io` loads the app (logos, banner visible)
- [ ] the Live demo page shows real pool/treasury numbers (proves the `/api` proxy works)
- [ ] the fixed "TEST PRODUCT — FOR HACKATHON PURPOSES ONLY" banner is visible

---

## Notes / caveats
- **Secrets stay on the VM only.** `.env` is gitignored; Vercel gets no keys.
- The bot heartbeat (`setInterval`) runs on the VM as a persistent process — good. It would NOT run on
  Vercel serverless, which is why the backend is on the VM.
- Local JSON state (`*.local.json`) persists on the VM disk. Back it up if you want created DAOs to survive
  a redeploy.
- This is a **Sepolia testnet** demo — the on-site banner makes that explicit.
