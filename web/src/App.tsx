import { useEffect, useState, type ReactNode } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import { api, fmt, short, Chart, Carousel, HOW, walletBuyAgt, walletSellAgt, walletCastVote, walletCreateToken, walletDepositToken } from "./lib";

const DAO = "agora-flagship";
type View = "landing" | "launchpad" | "project" | "dex" | "dao" | "daopage" | "plug" | "plugdao" | "docs";
type Nav = (v: View, id?: string | null) => void;

function thumb(p: any, s = 40) {
  return p.image ? (
    <img src={p.image} style={{ width: s, height: s, borderRadius: s > 48 ? 13 : 10, objectFit: "cover", border: "1px solid var(--line2)", flex: "none" }} onError={(e) => ((e.target as HTMLImageElement).style.display = "none")} />
  ) : (
    <div className="tok-ph" style={{ width: s, height: s, fontSize: s > 48 ? 22 : 16 }}>{(p.symbol || "?")[0]}</div>
  );
}

function useIsMobile() {
  const probe = () => typeof window !== "undefined" && (window.innerWidth < 860 || /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(navigator.userAgent));
  const [mobile, setMobile] = useState(probe);
  useEffect(() => {
    const on = () => setMobile(probe());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return mobile;
}

function MobileGate() {
  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#fff8ec", padding: 28, textAlign: "center" }}>
      <div style={{ maxWidth: 360, background: "#fffdf5", border: `3px solid ${INK}`, borderRadius: 20, boxShadow: `6px 6px 0 ${INK}`, padding: "34px 26px" }}>
        <div style={{ fontSize: 44, marginBottom: 8 }}>🖥️</div>
        <div style={{ fontFamily: "var(--display)", fontSize: 30, color: INK, lineHeight: 1.05, margin: "0 0 10px" }}>Desktop only</div>
        <p style={{ fontSize: 14.5, fontWeight: 600, color: INK, lineHeight: 1.55, margin: 0 }}>Agora is a hands-on, wallet-signing demo built for a bigger screen. Please open it on a <b>desktop or laptop browser</b> to try it out.</p>
        <div style={{ marginTop: 18, fontSize: 12, fontWeight: 700, color: "#1c214799", textTransform: "uppercase", letterSpacing: ".08em" }}>Plug any ERC-20 → an Agentic DAO</div>
      </div>
    </div>
  );
}

function TestBanner() {
  return (
    <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 9999, background: INK, color: "#ffc93c", borderTop: "3px solid #ffc93c", padding: "7px 16px", textAlign: "center", fontWeight: 900, fontSize: 12, letterSpacing: ".14em", textTransform: "uppercase", fontFamily: "var(--display)", display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
      <span>⚠ Test product — for hackathon purposes only</span>
      <span style={{ opacity: .6, fontSize: 10, letterSpacing: ".06em" }}>Sepolia testnet · no real funds</span>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<View>("landing");
  const [id, setId] = useState<string | null>(null);
  const isMobile = useIsMobile();
  const go: Nav = (v, i = null) => { setView(v); setId(i); window.scrollTo(0, 0); };
  if (isMobile) return <MobileGate />;
  return (
    <>
      <div className="nav"><div className="in">
        <div className="wm" onClick={() => go("landing")}>AG<b>O</b>RA</div>
        <div className={`tab ${view === "plug" || view === "plugdao" ? "active" : ""}`} onClick={() => go("plug")}>Plug a token</div>
        <div className={`tab ${view === "daopage" ? "active" : ""}`} onClick={() => go("daopage", DAO)}>Live demo</div>
        <div className={`tab ${view === "docs" ? "active" : ""}`} onClick={() => go("docs")}>Docs</div>
        <div className="grow" />
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginRight: 6 }}>
          <span style={{ fontSize: 9, fontWeight: 800, textTransform: "uppercase", letterSpacing: ".08em", color: "#1c214799", lineHeight: 1.1, textAlign: "right" }}>built<br />for</span>
          <LogoChip name="ethglobal" alt="ETHGlobal Agentic Markets" fallback="ETHGlobal" href={EVENT_URL} title="Built for ETHGlobal — Agentic Markets" h={20} flat />
        </div>
        <ConnectButton chainStatus="icon" showBalance={false} accountStatus="address" />
      </div></div>
      <div className="wrap" id="app" key={view + (id || "")}>
        {view === "landing" && <Landing go={go} />}
        {view === "launchpad" && <Launchpad go={go} />}
        {view === "project" && id && <ProjectPage id={id} go={go} />}
        {view === "dex" && <Dex go={go} />}
        {view === "dao" && <DaoList go={go} />}
        {view === "daopage" && id && <DaoPage id={id} go={go} />}
        {view === "plug" && <PlugHome go={go} />}
        {view === "docs" && <Docs go={go} />}
        {view === "plugdao" && id && <PlugDao id={id} go={go} />}
      </div>
      <Footer go={go} />
      <div style={{ height: 44 }} />
      <TestBanner />
    </>
  );
}

function AgentFeed() {
  const [f, setF] = useState<any[]>([]);
  useEffect(() => {
    let on = true;
    const load = async () => { const d = await api("/api/feed"); if (on && Array.isArray(d)) setF(d); };
    load(); const t = setInterval(load, 4000);
    return () => { on = false; clearInterval(t); };
  }, []);
  return (
    <>
      <div className="feedhead"><span className="dotp" />live agent feed <span className="muted" style={{ fontSize: 10, letterSpacing: 0, textTransform: "none" }}>— every line is a real on-chain tx</span></div>
      <div className="feedpanel">
        {f.length ? f.slice(0, 20).map((e, i) => (
          <div className="feedln" key={i}><span className="ft">{new Date(e.t).toLocaleTimeString("en-GB")}</span> <span className="fs">${e.who}</span> <span className="fm">{e.msg}</span>{e.url && <> <a href={e.url} target="_blank" style={{ fontSize: 11 }}>proof ↗</a></>}</div>
        )) : <div className="muted">waiting for the agent…</div>}
      </div>
    </>
  );
}

function Faucet() {
  const { address } = useAccount();
  const [addr, setAddr] = useState("");
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (address) setAddr(address); }, [address]);
  const claim = async () => {
    if (!addr) return;
    setBusy(true); setRes({ kind: "info", msg: "sending test funds on-chain…" });
    const r = await api("/api/faucet/claim", { address: addr });
    setBusy(false);
    setRes(r.ok ? { kind: "ok", msg: `✓ sent ${Number(r.usdc).toLocaleString()} USDC + ${r.agt} AGT + ${r.eth} ETH`, url: r.usdcUrl || r.tokenUrl } : { kind: "bad", msg: "✗ " + (r.error || "failed") });
  };
  return (
    <div className="card" id="faucet">
      <div className="row">
        <span className="muted">Paste any wallet to claim test <b style={{ color: "var(--ink)" }}>USDC</b> + AGT + gas (real on-chain):<Help>Funds any address with test <b>USDC</b> (the platform currency), some <b>AGT</b> (the flagship token, so you can vote), and a little Sepolia <b>ETH</b> for gas — everything you need to use the demo end-to-end. It's real testnet money, worth nothing.</Help></span>
        <input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="0x…" style={{ flex: 1, minWidth: 200 }} />
        <button className="ghost" disabled={busy} onClick={claim}>claim</button>
      </div>
      {res && <div className={`result ${res.kind}`}>{busy && <span className="spin" />}{res.msg} {res.url && <a href={res.url} target="_blank">tx ↗</a>}</div>}
    </div>
  );
}

const INK = "#1c2147";

/** A visible neo-brutalist info callout — page/section level guidance for first-time users (the judges). */
function Note({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div style={{ background: "#fffdf5", border: `2px solid ${INK}`, borderRadius: 14, boxShadow: `3px 3px 0 ${INK}`, padding: "12px 14px", margin: "0 0 18px", display: "flex", gap: 10, alignItems: "flex-start" }}>
      <span style={{ fontSize: 16, lineHeight: 1.3, flex: "none" }}>💡</span>
      <div style={{ fontSize: 12.5, lineHeight: 1.55, fontWeight: 600, color: INK }}>{title && <b style={{ display: "block", marginBottom: 2, fontSize: 13 }}>{title}</b>}{children}</div>
    </div>
  );
}

/** A small "?" badge that reveals a tooltip on hover/tap — per-control help without cluttering the UI. */
function Help({ children }: { children: ReactNode }) {
  const [o, setO] = useState(false);
  return (
    <span style={{ position: "relative", display: "inline-flex", verticalAlign: "middle" }} onMouseEnter={() => setO(true)} onMouseLeave={() => setO(false)} onClick={(e) => { e.stopPropagation(); setO((v) => !v); }}>
      <span style={{ cursor: "help", width: 15, height: 15, borderRadius: 999, border: `1.5px solid ${INK}`, color: INK, fontSize: 10, fontWeight: 900, display: "inline-flex", alignItems: "center", justifyContent: "center", lineHeight: 1, marginLeft: 5 }}>?</span>
      {o && <span style={{ position: "absolute", bottom: "150%", left: "50%", transform: "translateX(-50%)", width: 230, background: INK, color: "#fff8ec", padding: "9px 11px", borderRadius: 10, fontSize: 11, fontWeight: 600, lineHeight: 1.5, zIndex: 80, boxShadow: "3px 3px 0 rgba(0,0,0,.25)", textTransform: "none", letterSpacing: 0, textAlign: "left" }}>{children}</span>}
    </span>
  );
}

const EVENT_URL = "https://ethglobal.com/events/agenticmarkets";
const BLOX_URL = "https://bloxchain.app";
const UNI_URL = "https://uniswap.org";

/** Loads /logos/<name>.(svg|png|webp); if none resolve, shows a styled text wordmark so nothing looks broken. */
function Logo({ name, alt, h = 26, fallback, color = INK }: { name: string; alt: string; h?: number; fallback: string; color?: string }) {
  const cands = [`/logos/${name}.svg`, `/logos/${name}.png`, `/logos/${name}.webp`];
  const [i, setI] = useState(0);
  if (i >= cands.length) return <span style={{ fontFamily: "var(--display)", fontSize: Math.round(h * 0.7), color, lineHeight: 1, whiteSpace: "nowrap" }}>{fallback}</span>;
  return <img src={cands[i]} alt={alt} style={{ height: h, width: "auto", display: "block", objectFit: "contain" }} onError={() => setI((n) => n + 1)} />;
}

/** A logo inside a neo-brutalist chip. `bare` renders the SVG with no chip (for self-contained badges that
 *  already carry their own plate, like Bloxchain's). `plate="dark"` gives a dark chip for light-on-dark marks. */
function LogoChip({ name, alt, fallback, href, title, h = 24, flat = false, plate = "light", bare = false }: { name: string; alt: string; fallback: string; href?: string; title?: string; h?: number; flat?: boolean; plate?: "light" | "dark"; bare?: boolean }) {
  const dark = plate === "dark";
  const chip = bare
    ? { display: "inline-flex", alignItems: "center", textDecoration: "none" } as const
    : { display: "inline-flex", alignItems: "center", background: dark ? "#0F1115" : "#fff", border: `2px solid ${dark ? "#ffffff26" : INK}`, borderRadius: 10, padding: `${flat ? 5 : 7}px ${flat ? 9 : 12}px`, boxShadow: flat ? "none" : `2px 2px 0 ${INK}`, textDecoration: "none" } as const;
  const inner = <Logo name={name} alt={alt} h={h} fallback={fallback} color={dark && !bare ? "#fff8ec" : INK} />;
  return href ? <a href={href} target="_blank" title={title} style={chip}>{inner}</a> : <span title={title} style={chip}>{inner}</span>;
}

/** "Built for … · powered by …" sponsor + hackathon logo strip, reused on the landing, footer and docs. */
function SponsorStrip({ dark = false }: { dark?: boolean }) {
  const lbl = { fontSize: 10, fontWeight: 800, textTransform: "uppercase" as const, letterSpacing: ".1em", color: dark ? "#ffc93c" : "#1c214799", whiteSpace: "nowrap" as const };
  const sep = <span style={{ width: 2, height: 26, background: dark ? "#fff8ec33" : "#1c214722", borderRadius: 2 }} />;
  return (
    <div className="row" style={{ gap: 18, flexWrap: "wrap", alignItems: "center" }}>
      <div className="row" style={{ gap: 10, alignItems: "center" }}>
        <span style={lbl}>Built for</span>
        <LogoChip name="ethglobal" alt="ETHGlobal Agentic Markets" fallback="ETHGlobal · Agentic Markets" href={EVENT_URL} title="ETHGlobal — Agentic Markets" h={26} />
      </div>
      {sep}
      <div className="row" style={{ gap: 10, alignItems: "center" }}>
        <span style={lbl}>Powered by</span>
        <LogoChip name="bloxchain" alt="Bloxchain" fallback="Bloxchain" href={BLOX_URL} title="Bloxchain" h={36} bare />
        <span style={{ color: dark ? "#fff8ec" : INK, opacity: .4, fontWeight: 800 }}>+</span>
        <LogoChip name="uniswap" alt="Uniswap" fallback="Uniswap" href={UNI_URL} title="Uniswap" h={22} />
      </div>
    </div>
  );
}

const KEY16 = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16'%3E%3Cpath d='M0 14H14V2H3V11H11V5H6' fill='none' stroke='white' stroke-width='2.2'/%3E%3C/svg%3E\") repeat-x 0 0/16px 16px";
const KEY20 = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Cpath d='M0 18H18V2H4V14H14V6H8' fill='none' stroke='%23ffc93c' stroke-width='2.6'/%3E%3C/svg%3E\") repeat-x 0 0/20px 20px";

function Docs({ go }: { go: Nav }) {
  const box = { background: "#fffdf5", border: `2px solid ${INK}`, borderRadius: 12, boxShadow: `3px 3px 0 ${INK}`, padding: "10px 14px", fontWeight: 800, fontSize: 13, color: INK, textAlign: "center" as const, flex: 1, minWidth: 120 };
  const arrow = <span style={{ fontFamily: "var(--display)", fontSize: 22, color: INK, padding: "0 2px" }}>→</span>;
  const li = { fontSize: 13.5, lineHeight: 1.6, fontWeight: 600, color: INK, marginBottom: 7 } as const;
  return (
    <>
      <div className="kick">documentation</div>
      <h1 style={{ fontSize: "clamp(32px,5vw,52px)", margin: "6px 0 10px", lineHeight: 1 }}>How Agora works</h1>
      <p className="muted" style={{ margin: "0 0 20px", maxWidth: 760, fontWeight: 600, fontSize: 15 }}>
        Agora turns <b style={{ color: INK }}>any ERC-20</b> into an agent-run DAO. You bring a token; Agora wraps it in a <b style={{ color: INK }}>Bloxchain</b>-governed treasury and a <b style={{ color: INK }}>Uniswap</b> market, then three on-chain agents operate it. The agents are free to grow the treasury but are <b style={{ color: INK }}>physically bounded by the contracts</b> — they can't rug it. Everything here is real and on-chain on Ethereum Sepolia.
      </p>
      <div style={{ marginBottom: 22 }}><SponsorStrip /></div>

      <div className="section-t">the architecture in one line</div>
      <div className="card" style={{ marginBottom: 6 }}>
        <div className="row" style={{ flexWrap: "wrap", gap: 8, justifyContent: "center", alignItems: "center" }}>
          <div style={box}>🪙 Any ERC-20</div>{arrow}
          <div style={box}>🗳 Governor<br /><span style={{ fontSize: 10, fontWeight: 600, opacity: .7 }}>token-weighted votes</span></div>{arrow}
          <div style={{ ...box, borderColor: "#9b7bff", boxShadow: "3px 3px 0 #9b7bff" }}>🏛️ Bloxchain treasury<br /><span style={{ fontSize: 10, fontWeight: 600, opacity: .7 }}>allowlist · roles · veto · timelock</span></div>{arrow}
          <div style={{ ...box, borderColor: "#f06a3c", boxShadow: "3px 3px 0 #f06a3c" }}>💧 Uniswap market<br /><span style={{ fontSize: 10, fontWeight: 600, opacity: .7 }}>v2 pool · v4 dynamic fee</span></div>{arrow}
          <div style={box}>🤖 Agents<br /><span style={{ fontSize: 10, fontWeight: 600, opacity: .7 }}>operate it on-chain</span></div>
        </div>
      </div>
      <div className="muted" style={{ fontSize: 12, marginBottom: 22 }}>Each block is a real contract on Sepolia. Steps after the token are optional — add them to unlock more agent powers.</div>

      <div className="section-t">the two sponsors — exactly how we use them</div>
      <div className="grid c2">
        <div className="card" style={{ borderColor: "#9b7bff" }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="row" style={{ gap: 9, alignItems: "center" }}><span style={{ fontSize: 22 }}>🏛️</span><LogoChip name="bloxchain" alt="Bloxchain" fallback="Bloxchain" href={BLOX_URL} title="Bloxchain" h={42} bare /></span>
            <span className="chip live">the governed treasury</span>
          </div>
          <p className="muted" style={{ fontSize: 13, margin: "8px 0 12px" }}>Every DAO's funds live in a Bloxchain <b style={{ color: INK }}>governed smart-contract account</b> — never a plain wallet. This is what makes "can't rug it" true at the contract level.</p>
          <div style={{ fontWeight: 900, fontSize: 11, textTransform: "uppercase", letterSpacing: ".08em", color: INK, marginBottom: 6 }}>how we use it</div>
          <div style={li}>• <b>`BasicFactory.cloneBlox`</b> deploys a fresh governed account per DAO (owner + broadcaster + recovery, 1-day timelock).</div>
          <div style={li}>• <b>`RuntimeRBAC` roles</b> — the Analyst gets <i>proposer</i>, the Guardian gets <i>guardian</i>. Agents act only as their role allows.</div>
          <div style={li}>• <b>`GuardController` allowlist</b> — `transfer` is whitelisted per (selector → token). A payment to a non-allowlisted address <b>reverts on-chain</b>.</div>
          <div style={li}>• <b>Owner-signed meta-tx</b> through the broadcaster configures the mandate; a <b>guardian veto</b> + <b>timelock</b> gate every sensitive release.</div>
        </div>
        <div className="card" style={{ borderColor: "#f06a3c" }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="row" style={{ gap: 9, alignItems: "center" }}><span style={{ fontSize: 22 }}>💧</span><LogoChip name="uniswap" alt="Uniswap" fallback="Uniswap" href={UNI_URL} title="Uniswap" h={24} flat /></span>
            <span className="chip graduated">the live market</span>
          </div>
          <p className="muted" style={{ fontSize: 13, margin: "8px 0 12px" }}>The treasury needs a real market to act on. Agora seeds and trades on actual Uniswap pools — so buybacks, trims and fee changes have real price impact.</p>
          <div style={{ fontWeight: 900, fontSize: 11, textTransform: "uppercase", letterSpacing: ".08em", color: INK, marginBottom: 6 }}>how we use it</div>
          <div style={li}>• <b>Uniswap v2</b> — the Plug flow seeds a real TOKEN/USDC pair (`addLiquidity`); the UI reads live reserves + price.</div>
          <div style={li}>• <b>Uniswap v4</b> — the flagship runs on the official Sepolia `PoolManager`; swaps go through `PoolSwapTest`.</div>
          <div style={li}>• <b>v4 dynamic-fee hook</b> — `AgoraDynamicFeeHook` whose <b>controller is the Treasurer</b>. `beforeSwap` returns the fee with the override flag.</div>
          <div style={li}>• <b>Real swaps</b> — the Treasurer bot buys the dip / trims the rip from its own wallet; a swap that reverts is never logged as success.</div>
        </div>
      </div>

      <div className="section-t">how the sponsors interact</div>
      <div className="card glow">
        <p style={{ margin: "0 0 14px", fontWeight: 700, fontSize: 14.5, color: INK, lineHeight: 1.6 }}>
          Governance is the bridge. A single passed proposal fans out into <b>both</b> sponsor systems in one <code>execute()</code> — that's the whole thesis: <i>Uniswap gives the agents something powerful to do, Bloxchain makes sure they can only do the allowed version of it.</i>
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {[
            ["1", "🔎 Analyst proposes", "Reads the treasury + Uniswap price on-chain and submits a proposal to the DAO's Governor (e.g. “buy back $AGT” or “raise the swap fee”)."],
            ["2", "🗳 Holders vote", "Token holders vote with real transactions; weight = on-chain balance. The tally is read from the Governor contract, not our server."],
            ["3", "🤖 Treasurer executes", "On a passed proposal, the Treasurer calls `execute()` — and this one call touches both sponsors at once:"],
            ["3a", "→ Bloxchain releases budget", "The cold governed account releases a USDC budget to the Treasurer's hot wallet — but only because the target is allowlisted. Off-mandate ⇒ revert."],
            ["3b", "→ Uniswap gets acted on", "With that budget the Treasurer swaps on Uniswap (buyback/trim) and, for a fee proposal, calls `setFee()` on the v4 hook so the next swap uses the new fee."],
            ["4", "🛡️ Guardian can veto", "Before a sensitive release settles (timelock), the Guardian can cancel it on-chain — the final human-held brake."],
          ].map(([n, t, d]) => (
            <div key={n} className="row" style={{ alignItems: "flex-start", gap: 12, paddingLeft: n.length > 1 ? 28 : 0 }}>
              <div style={{ flex: "none", width: 30, height: 30, borderRadius: 9, background: n.length > 1 ? "#f06a3c" : INK, color: "#fff", border: `2px solid ${INK}`, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 12 }}>{n}</div>
              <div><b style={{ fontSize: 14, color: INK }}>{t}</b><div className="muted" style={{ fontSize: 12.5, marginTop: 2, lineHeight: 1.5 }}>{d}</div></div>
            </div>
          ))}
        </div>
      </div>

      <div className="section-t">on-chain guarantees (enforced by contracts, not by us)</div>
      <div className="grid c4">
        <div className="card"><div style={{ fontSize: 20 }}>🔒</div><h4 style={{ margin: "8px 0 4px", fontSize: 14 }}>Allowlist</h4><p className="muted" style={{ fontSize: 12, margin: 0 }}>Funds move only to pre-approved addresses. A drain attempt reverts. <span className="chip live" style={{ fontSize: 7 }}>Bloxchain</span></p></div>
        <div className="card"><div style={{ fontSize: 20 }}>🗳</div><h4 style={{ margin: "8px 0 4px", fontSize: 14 }}>Quorum</h4><p className="muted" style={{ fontSize: 12, margin: 0 }}>Nothing executes until holders pass it on-chain. <span className="chip graduated" style={{ fontSize: 7 }}>Governor</span></p></div>
        <div className="card"><div style={{ fontSize: 20 }}>⏱️</div><h4 style={{ margin: "8px 0 4px", fontSize: 14 }}>Timelock + veto</h4><p className="muted" style={{ fontSize: 12, margin: 0 }}>Sensitive releases wait, and a Guardian can cancel. <span className="chip live" style={{ fontSize: 7 }}>Bloxchain</span></p></div>
        <div className="card"><div style={{ fontSize: 20 }}>⚙️</div><h4 style={{ margin: "8px 0 4px", fontSize: 14 }}>Fee by hook</h4><p className="muted" style={{ fontSize: 12, margin: 0 }}>The pool fee is set on-chain by the Treasurer via the v4 hook. <span className="chip graduated" style={{ fontSize: 7 }}>Uniswap v4</span></p></div>
      </div>

      <div className="card" style={{ marginTop: 20, textAlign: "center" }}>
        <div style={{ fontFamily: "var(--display)", fontSize: 20, marginBottom: 10 }}>See it for yourself</div>
        <div className="row" style={{ justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
          <button className="btn" onClick={() => go("plug")}>⚡ Plug a token</button>
          <button className="btn lime" onClick={() => go("daopage", DAO)}>▶ Open the live demo</button>
        </div>
        <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>Every button in the app fires a real Sepolia transaction with an Etherscan proof link.</div>
      </div>
    </>
  );
}

function Footer({ go }: { go: Nav }) {
  const col = { display: "flex", flexDirection: "column" as const, gap: 10 };
  const head = { fontWeight: 900, color: "#ffc93c", textTransform: "uppercase" as const, letterSpacing: 1, fontSize: 14 };
  const lk = { color: "#fff8ec", cursor: "pointer", fontWeight: 700 };
  return (
    <footer style={{ background: INK, color: "#fff8ec", padding: "60px clamp(16px,4vw,48px) 36px", maxWidth: "none", margin: 0, borderTop: "none", textAlign: "left", position: "relative", zIndex: 2 }}>
      <div style={{ maxWidth: 1080, margin: "0 auto", display: "flex", flexDirection: "column", gap: 44 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 40, flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 340 }}>
            <span style={{ fontFamily: "var(--display)", fontSize: 42, color: "#ffc93c" }}>Agora</span>
            <p style={{ margin: 0, fontWeight: 600, fontSize: 16, lineHeight: 1.5 }}>Plug any ERC-20 into a Bloxchain-governed, agent-run DAO — the agents grow the treasury, the chain stops them from rugging it.</p>
          </div>
          <div style={{ display: "flex", gap: 56, flexWrap: "wrap" }}>
            <div style={col}><span style={head}>Product</span><span style={lk} onClick={() => go("plug")}>Plug a token</span><span style={lk} onClick={() => go("daopage", "agora-flagship")}>Live demo</span><span style={lk} onClick={() => go("docs")}>Docs</span></div>
            <div style={col}><span style={head}>Built on</span><a style={lk} href="https://bloxchain.app" target="_blank">Bloxchain</a><a style={lk} href="https://docs.uniswap.org" target="_blank">Uniswap v2 + v4</a><a style={lk} href="https://sepolia.etherscan.io" target="_blank">Sepolia</a></div>
            <div style={col}><span style={head}>Project</span><a style={lk} href="https://github.com" target="_blank">GitHub</a><span style={lk} onClick={() => go("docs")}>How it works</span><span style={lk} onClick={() => go("plug")}>Plug a token</span></div>
          </div>
        </div>
        <SponsorStrip dark />
        <div style={{ height: 20, background: KEY20 }} />
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", fontWeight: 700, fontSize: 14, opacity: .7 }}>
          <span>© 2026 Agora — an autonomous treasury that can't be rugged.</span>
          <span>Sepolia testnet · Terms · Privacy</span>
        </div>
      </div>
    </footer>
  );
}
const KEY24 = "#3b7bff url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Cpath d='M0 20H20V4H4V16H16V8H8' fill='none' stroke='white' stroke-width='3'/%3E%3C/svg%3E\") repeat-x 0 1px/24px 24px";

function Col() {
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ width: 60, height: 14, background: "#fff", border: `3px solid ${INK}`, borderTop: "none", borderRadius: "0 0 10px 10px" }} />
      <div style={{ flex: 1, width: 44, background: "repeating-linear-gradient(90deg,#fff 0 8px,#dfe8ff 8px 11px)", borderLeft: `3px solid ${INK}`, borderRight: `3px solid ${INK}` }} />
    </div>
  );
}
function Mascot({ color, speed, bubble }: { color: string; speed: number; bubble?: string }) {
  return (
    <div style={{ position: "relative", width: 52, height: 56, borderRadius: "50% 50% 44% 44%", background: color, border: `3px solid ${INK}`, animation: `bob ${speed}s ease-in-out infinite` }}>
      <div style={{ position: "absolute", top: 18, left: 13, width: 7, height: 9, borderRadius: "50%", background: INK, animation: "eyeblink 4s infinite" }} />
      <div style={{ position: "absolute", top: 18, left: 27, width: 7, height: 9, borderRadius: "50%", background: INK, animation: "eyeblink 4s infinite" }} />
      <div style={{ position: "absolute", top: 31, left: 16, width: 16, height: 8, border: `3px solid ${INK}`, borderTop: "none", borderRadius: "0 0 16px 16px" }} />
      {bubble && <div style={{ position: "absolute", top: -42, left: -14, background: "#fff", border: `3px solid ${INK}`, borderRadius: 14, padding: "4px 10px", fontWeight: 900, fontSize: 14, whiteSpace: "nowrap", animation: "wiggle 2s ease-in-out infinite" }}>{bubble}</div>}
    </div>
  );
}
function TempleHero() {
  return (
    <div style={{ position: "relative", width: "100%", maxWidth: 500, height: 440, margin: "0 auto" }}>
      <div style={{ position: "absolute", top: -6, right: -4, width: 170, height: 170, borderRadius: "50%", background: "repeating-conic-gradient(#ffc93c 0 12deg,transparent 12deg 30deg)", animation: "spin 18s linear infinite" }} />
      <div style={{ position: "absolute", top: 24, right: 26, width: 110, height: 110, borderRadius: "50%", background: "#ffc93c", border: `3px solid ${INK}`, boxShadow: "inset -10px -10px 0 #f5a524" }}>
        <div style={{ position: "absolute", top: 40, left: 30, width: 9, height: 12, borderRadius: "50%", background: INK, animation: "eyeblink 5s infinite" }} />
        <div style={{ position: "absolute", top: 40, left: 68, width: 9, height: 12, borderRadius: "50%", background: INK, animation: "eyeblink 5s infinite" }} />
        <div style={{ position: "absolute", top: 60, left: 40, width: 28, height: 14, border: `3px solid ${INK}`, borderTop: "none", borderRadius: "0 0 28px 28px" }} />
        <div style={{ position: "absolute", top: 56, left: 16, width: 14, height: 8, borderRadius: "50%", background: "#ff8fb1" }} />
        <div style={{ position: "absolute", top: 56, left: 78, width: 14, height: 8, borderRadius: "50%", background: "#ff8fb1" }} />
      </div>
      <div style={{ position: "absolute", top: 40, left: 0, width: 120, height: 44, background: "#fff", border: `3px solid ${INK}`, borderRadius: 999, animation: "drift 7s ease-in-out infinite" }} />
      <div style={{ position: "absolute", top: 110, left: 60, width: 80, height: 32, background: "#fff", border: `3px solid ${INK}`, borderRadius: 999, animation: "drift 9s ease-in-out infinite reverse" }} />
      <div style={{ position: "absolute", left: "50%", bottom: 0, transform: "translateX(-50%)", width: 460, maxWidth: "100%", display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div style={{ position: "relative", width: 400, maxWidth: "92%", height: 92, clipPath: "polygon(50% 0,100% 100%,0 100%)", background: INK }}>
          <div style={{ position: "absolute", inset: "9px 14px 0 14px", clipPath: "polygon(50% 0,100% 100%,0 100%)", background: "#fff" }} />
          <div style={{ position: "absolute", left: "50%", top: 44, width: 30, height: 30, marginLeft: -15, borderRadius: "50%", background: "#f06a3c", border: `3px solid ${INK}` }} />
        </div>
        <div style={{ width: 420, maxWidth: "96%", height: 30, border: `3px solid ${INK}`, borderRadius: 6, background: KEY24 }} />
        <div style={{ width: 380, maxWidth: "88%", height: 200, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <Col /><Mascot color="#ff8fb1" speed={2.4} bubble="gm!" /><Col /><Mascot color="#8cc63f" speed={2.8} /><Col /><Mascot color="#9b7bff" speed={2.2} /><Col />
        </div>
        <div style={{ width: 430, maxWidth: "97%", height: 22, background: "#fff", border: `3px solid ${INK}`, borderRadius: 6 }} />
        <div style={{ width: 470, maxWidth: "100%", height: 24, background: "#f06a3c", border: `3px solid ${INK}`, borderTop: "none", borderRadius: "0 0 10px 10px", boxShadow: `0 6px 0 ${INK}` }} />
      </div>
    </div>
  );
}
function HowCard({ n, bg, title, body, icon, help }: { n: string; bg: string; title: string; body: string; icon: ReactNode; help?: ReactNode }) {
  return (
    <div className="card" style={{ padding: 0, overflow: "hidden" }}>
      <div style={{ background: bg, borderBottom: `3px solid ${INK}`, padding: 20, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontFamily: "var(--display)", fontSize: 56, color: "#fff", lineHeight: 1, WebkitTextStroke: `2px ${INK}` }}>{n}</span>
        <div style={{ width: 60, height: 60, borderRadius: 16, background: "#fff", border: `3px solid ${INK}`, display: "flex", alignItems: "center", justifyContent: "center" }}>{icon}</div>
      </div>
      <div style={{ padding: 20 }}>
        <h3 style={{ fontFamily: "var(--display)", fontWeight: 400, fontSize: 28, margin: "0 0 6px" }}>{title}{help && <Help>{help}</Help>}</h3>
        <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5, fontWeight: 600, color: "var(--muted)" }}>{body}</p>
      </div>
    </div>
  );
}

function Landing({ go }: { go: Nav }) {
  const [p, setP] = useState<any>({});
  const [pool, setPool] = useState<any>({});
  useEffect(() => { api("/api/projects/" + DAO).then(setP); api("/api/pool").then(setPool); }, []);
  const marquee = ["Plug any ERC-20", "Bloxchain-governed treasury", "Token-weighted Governor", "Agents operate it", "Rug-proof by construction", "Guardian veto"];
  return (
    <>
      {/* HERO */}
      <header style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,420px),1fr))", gap: 44, alignItems: "center", padding: "16px 0 36px" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 22, alignItems: "flex-start" }}>
          <div style={{ background: "#fff", border: `3px solid ${INK}`, borderRadius: 999, padding: "6px 16px", fontWeight: 900, fontSize: 13, letterSpacing: 1, textTransform: "uppercase", boxShadow: `3px 3px 0 ${INK}`, display: "flex", gap: 8, alignItems: "center" }}><span style={{ width: 10, height: 10, borderRadius: "50%", background: "#8cc63f", border: `2px solid ${INK}` }} />the agentic DAO layer for any ERC-20</div>
          <h1 style={{ fontFamily: "var(--display)", fontWeight: 400, fontSize: "clamp(40px,6vw,80px)", lineHeight: .98, margin: 0 }}>Make any token an <span style={{ display: "inline-block", background: "#ffc93c", border: `3px solid ${INK}`, borderRadius: 18, padding: "0 14px", boxShadow: `5px 5px 0 ${INK}`, animation: "wiggle 4s ease-in-out infinite" }}>Agentic DAO.</span></h1>
          <p style={{ fontSize: "clamp(16px,1.6vw,20px)", lineHeight: 1.5, maxWidth: 540, margin: 0, fontWeight: 600 }}>Plug any ERC-20 into a <b>Bloxchain governed treasury</b>, deploy a token-weighted <b>Governor</b>, and hand day-to-day management to on-chain <b>agents</b>. They buy back, add liquidity, tune fees and pay the team — bounded by the mandate, so they can grow it but <b>physically can't rug it</b>.</p>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            <button className="btn" onClick={() => go("plug")}>⚡ Plug a token →</button>
            <button className="ghost" onClick={() => go("daopage", DAO)}>See a live DAO</button>
          </div>
          <div style={{ marginTop: 6 }}><SponsorStrip /></div>
        </div>
        <TempleHero />
      </header>

      {/* MARQUEE */}
      <div style={{ background: INK, transform: "rotate(-1.2deg)", margin: "18px -24px", overflow: "hidden" }}>
        <div style={{ height: 16, background: KEY16 }} />
        <div style={{ display: "flex", width: "max-content", animation: "marquee 26s linear infinite", padding: "12px 0" }}>
          {[...marquee, ...marquee].map((t, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 18, padding: "0 18px", fontFamily: "var(--display)", fontSize: 26, color: "#fff", whiteSpace: "nowrap" }}>{t}<span style={{ color: "#ffc93c" }}>✦</span></div>
          ))}
        </div>
        <div style={{ height: 16, background: KEY16 }} />
      </div>

      {/* HOW */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "center", textAlign: "center", marginTop: 48 }}>
        <div style={{ fontWeight: 900, letterSpacing: 2, textTransform: "uppercase", color: "#f06a3c" }}>Three steps</div>
        <h2 style={{ fontFamily: "var(--display)", fontWeight: 400, fontSize: "clamp(34px,5vw,56px)", margin: 0 }}>Bring. Govern. Operate.</h2>
      </div>
      <div className="grid c3" style={{ marginTop: 28 }}>
        <HowCard n="01" bg="#f06a3c" title="Bring your token" body="Point Agora at any ERC-20 and deposit an amount (plus some USDC for market ops). It becomes the DAO's treasury." icon={<div style={{ width: 28, height: 28, borderRadius: "50%", background: "#ffc93c", border: `3px solid ${INK}` }} />} help={<>Works with <b>any</b> ERC-20 — create a fresh one or plug an existing contract. We read it on-chain and deploy a token-weighted <b>Governor</b> around it, so you instantly have a DAO that votes on-chain. Optionally seed a <b>Uniswap</b> market (v2 per-DAO; v4 on the flagship).</>} />
        <HowCard n="02" bg="#9b7bff" title="Governed treasury" body="A real Bloxchain governed account holds it — allowlist + roles + guardian veto + timelock. Token-weighted Governor for the votes." icon={<div style={{ width: 24, height: 24, background: "#8cc63f", border: `3px solid ${INK}`, transform: "rotate(45deg)", borderRadius: 4 }} />} help={<>Powered by <b>Bloxchain</b>: the treasury is a smart-contract account, not a wallet. An on-chain <b>allowlist</b> + agent <b>roles</b> + <b>guardian veto</b> + 1-day <b>timelock</b> mean agents can spend inside the mandate but any off-mandate move reverts on-chain.</>} />
        <HowCard n="03" bg="#3b7bff" title="Agents operate it" body="Analyst proposes · holders vote · Treasurer executes inside the allowlist · Guardian vetoes. They grow it; they can't rug it." icon={<div style={{ width: 0, height: 0, borderLeft: "13px solid transparent", borderRight: "13px solid transparent", borderBottom: `22px solid ${INK}` }} />} help={<>Three on-chain agents with their own wallets: the <b>Analyst</b> drafts proposals, holders <b>vote</b>, the <b>Treasurer</b> executes passed ones (buyback, market-make, tune the <b>Uniswap v4</b> fee) and a <b>Guardian</b> can veto. Every action is a real Sepolia transaction.</>} />
      </div>

      <div className="section-t">try it yourself — from scratch</div>
      <div className="muted" style={{ marginBottom: 12, fontSize: 13.5, fontWeight: 600 }}><b style={{ color: INK }}>1.</b> Connect your wallet (Sepolia, top-right) &nbsp;·&nbsp; <b style={{ color: INK }}>2.</b> Claim test USDC + gas below &nbsp;·&nbsp; <b style={{ color: INK }}>3.</b> Plug a token → your agentic DAO goes live.</div>
      <Faucet />
      <div className="section-t">see it live</div>
      <div className="card proj" onClick={() => go("daopage", DAO)}>
        <div className="row" style={{ justifyContent: "space-between" }}><div><span style={{ fontFamily: "var(--display)", fontSize: 18 }}>Agora live demo</span> <span className="muted mono">$AGT</span> <span className="chip live">● v4 bot + Bloxchain enforcement</span></div><span className="muted">open the live DAO →</span></div>
        <div className="grid c3" style={{ marginTop: 14 }}>
          <div className="kpi"><div className="n">{pool.priceUsd ? "$" + pool.priceUsd : "—"}</div><div className="l">AGT price (Uniswap v4)</div></div>
          <div className="kpi"><div className="n">{fmt(pool.usdcReserve || 0, 0)}</div><div className="l">pool liquidity USDC</div></div>
          <div className="kpi"><div className="n">{fmt(p.treasury || 0, 0)}</div><div className="l">treasury USDC</div></div>
        </div>
      </div>
    </>
  );
}

function Launchpad({ go }: { go: Nav }) {
  const { address } = useAccount();
  const [ps, setPs] = useState<any[]>([]);
  const [f, setF] = useState({ name: "", symbol: "", image: "", desc: "", target: "10000", prebuy: "0" });
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api("/api/projects").then((l) => setPs(Array.isArray(l) ? l : [])); }, []);
  const create = async () => {
    if (!address) { setRes({ kind: "bad", msg: "connect your wallet to launch a token" }); return; }
    if (!f.name.trim()) { setRes({ kind: "bad", msg: "Give it a name." }); return; }
    const supply = 1_000_000_000;
    setBusy(true);
    try {
      setRes({ kind: "info", msg: `deploy ${(f.symbol || f.name).toUpperCase()} — confirm in your wallet (deploy + liquidity reserve)…` });
      const tokenAddress = await walletCreateToken({ name: f.name.slice(0, 40), symbol: (f.symbol || f.name), supply, creator: address });
      setRes({ kind: "info", msg: "token deployed by your wallet — registering your DAO…" });
      const p = await api("/api/projects", { name: f.name, symbol: f.symbol, image: f.image, description: f.desc, target: Number(f.target) || 10000, prebuy: Number(f.prebuy) || 0, creatorAddr: address, tokenAddress, supply });
      setBusy(false);
      if (p?.id) go("project", p.id); else setRes({ kind: "bad", msg: "✗ " + (p.error || "") });
    } catch (e: any) { setBusy(false); setRes({ kind: "bad", msg: "✗ " + (e.shortMessage || e.message || e) }); }
  };
  return (
    <>
      <div className="kick">product 01</div><h1 style={{ fontSize: 32, margin: "8px 0 4px" }}>Launchpad</h1>
      <p className="muted" style={{ margin: "0 0 20px" }}>Launch a token on a fair curve. <b style={{ color: "var(--text)" }}>You</b> deploy the <b style={{ color: "var(--text)" }}>real ERC-20</b> from your own wallet (you own the supply) — it graduates to a Uniswap USDC market.</p>
      <div className="card glow">
        <div className="kick" style={{ letterSpacing: ".14em", marginBottom: 12 }}>deploy a token</div>
        <div className="grid c2"><input placeholder="token name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><input placeholder="TICKER" value={f.symbol} onChange={(e) => setF({ ...f, symbol: e.target.value })} /></div>
        <input placeholder="image URL (optional)" value={f.image} onChange={(e) => setF({ ...f, image: e.target.value })} style={{ width: "100%", marginTop: 10 }} />
        <textarea rows={2} placeholder="describe your token…" value={f.desc} onChange={(e) => setF({ ...f, desc: e.target.value })} style={{ marginTop: 10 }} />
        <div className="row" style={{ marginTop: 12 }}>
          <span className="muted" style={{ fontSize: 12 }}>graduation</span><input type="number" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} style={{ width: 92 }} /><span className="muted" style={{ fontSize: 12 }}>USDC</span>
          <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>pre-buy</span><input type="number" value={f.prebuy} onChange={(e) => setF({ ...f, prebuy: e.target.value })} style={{ width: 92 }} /><span className="muted" style={{ fontSize: 12 }}>USDC</span>
          <div className="grow" /><button className="btn" disabled={busy} onClick={create}>＋ deploy</button>
        </div>
        {res && <div className={`result ${res.kind}`}>{busy && <span className="spin" />}{res.msg}</div>}
      </div>
      <div className="section-t">tokens</div>
      <div className="grid c2">{ps.length ? ps.map((p) => <TokenCard key={p.id} p={p} go={go} />) : <div className="muted">No tokens yet — deploy one above.</div>}</div>
      <div className="section-t">how it works</div><Carousel cards={HOW.launchpad} />
    </>
  );
}

function TokenCard({ p, go }: { p: any; go: Nav }) {
  const pct = Math.min(100, (p.raised / p.target) * 100);
  return (
    <div className="card proj" onClick={() => go("project", p.id)}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="row" style={{ gap: 10 }}>{thumb(p, 42)}<div><span style={{ fontFamily: "var(--display)", fontSize: 17 }}>{p.name}</span> <span className="muted mono">${p.symbol}</span>{p.tokenAddress && <span style={{ color: "var(--neon)" }} title="on-chain"> ⛓</span>}</div></div>
        <span className={`chip ${p.state}`}>{p.state === "graduated" ? "graduated" : "raising"}</span>
      </div>
      {p.state === "raising"
        ? (<><div className="bar" style={{ marginTop: 12 }}><i style={{ width: pct + "%" }} /></div><div className="row muted" style={{ justifyContent: "space-between", fontSize: 12, marginTop: 6 }}><span>{fmt(p.raised, 0)} / {fmt(p.target, 0)} USDC</span><span>{fmt(pct, 0)}%</span></div></>)
        : (<div className="muted" style={{ marginTop: 12, fontSize: 13 }}>◈ treasury {fmt(p.treasury, 0)} USDC · 🗳 governed · 🤖 AI-run</div>)}
    </div>
  );
}

function ProjectPage({ id, go }: { id: string; go: Nav }) {
  const [p, setP] = useState<any>(null);
  const [amt, setAmt] = useState("500");
  const [busy, setBusy] = useState(false);
  const load = () => api("/api/projects/" + id).then((d) => (d?.error ? go("launchpad") : setP(d)));
  useEffect(() => { load(); }, [id]);
  if (!p) return <div className="muted">loading…</div>;
  const pct = Math.min(100, (p.raised / p.target) * 100), grad = p.state === "graduated";
  const buy = async () => { setBusy(true); await api(`/api/projects/${id}/buy`, { usdc: Number(amt) || 500 }); setBusy(false); load(); };
  const graduate = async () => { setBusy(true); await api(`/api/projects/${id}/graduate`, {}); setBusy(false); load(); };
  const totH = (p.holderList || []).reduce((s: number, x: any) => s + x.tokens, 0) || 1;
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
        <div className="row" style={{ gap: 13 }}>{thumb(p, 58)}<div><div><span style={{ fontFamily: "var(--display)", fontSize: 24 }}>{p.name}</span> <span className="muted mono">${p.symbol}</span></div>
          <span className={`chip ${p.state}`}>{grad ? "graduated" : "raising"}</span>{p.tokenAddress && <> <a href={`https://sepolia.etherscan.io/address/${p.tokenAddress}`} target="_blank" className="chip live" style={{ textDecoration: "none" }}>⛓ contract ↗</a></>}</div></div>
        <button className="ghost" onClick={() => go("launchpad")}>← launchpad</button>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "1.45fr 1fr", gap: 16 }}>
        <div className="card glow">
          {p.description && <p className="muted" style={{ fontSize: 13.5, marginBottom: 10 }}>{p.description}</p>}
          <div className="row" style={{ justifyContent: "space-between" }}><span className="muted" style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase" }}>price</span><span className="mono" style={{ color: "var(--neon)" }}>{grad ? "live market" : "$" + Number(p.priceEth).toPrecision(3)}</span></div>
          <div className="chartbox"><Chart hist={p.priceHistory} h={180} /></div>
          <div className="grid c4" style={{ marginTop: 14 }}>
            <div className="kpi"><div className="n">{fmt(p.holders, 0)}</div><div className="l">holders</div></div>
            <div className="kpi"><div className="n">{fmt(p.volume, 0)}</div><div className="l">volume usdc</div></div>
            <div className="kpi"><div className="n">{grad ? fmt(p.treasury, 0) : fmt(p.raised, 0)}</div><div className="l">{grad ? "treasury usdc" : "raised usdc"}</div></div>
            <div className="kpi"><div className="n">{grad ? (p.feeBps / 100).toFixed(2) + "%" : fmt(pct, 0) + "%"}</div><div className="l">{grad ? "fee" : "to grad"}</div></div>
          </div>
        </div>
        <div className="card">
          {grad ? (
            <><div style={{ fontFamily: "var(--display)", fontSize: 17, marginBottom: 8 }}>🎓 Graduated</div>
              <div className="muted" style={{ fontSize: 13 }}>{p.onchainPair ? "A real Uniswap pool was seeded on graduation." : p.onchainTreasury ? "Live on the DEX & DAO." : "DEX & DAO simulated in this sandbox."}</div>
              {p.onchainPair && <div className="muted" style={{ fontSize: 12, marginTop: 8 }}><a href={`https://sepolia.etherscan.io/address/${p.onchainPair}`} target="_blank">⛓ Uniswap pool ↗</a></div>}
              <div className="row" style={{ marginTop: 16 }}><button className="btn lime small" onClick={() => go("dex")}>trade →</button><button className="ghost" onClick={() => go("daopage", id)}>dao →</button></div></>
          ) : (
            <><div style={{ fontFamily: "var(--display)", fontSize: 17, marginBottom: 12 }}>Buy on the curve</div>
              <div className="bar"><i style={{ width: pct + "%" }} /></div>
              <div className="row" style={{ justifyContent: "space-between", marginTop: 6, fontSize: 12 }}><span className="muted">{fmt(p.raised, 0)} / {fmt(p.target, 0)} USDC</span><b>{fmt(pct, 0)}%</b></div>
              <div className="row" style={{ marginTop: 16 }}><input type="number" value={amt} onChange={(e) => setAmt(e.target.value)} style={{ width: 90 }} /><span className="muted">USDC</span><button className="btn" style={{ flex: 1 }} disabled={busy} onClick={buy}>buy</button></div>
              <button className="btn lime small" style={{ width: "100%", marginTop: 10 }} disabled={busy} onClick={graduate}>graduate ▸</button></>
          )}
        </div>
      </div>
      <div className="grid c2" style={{ marginTop: 16 }}>
        <div className="card"><div className="section-t" style={{ marginTop: 0 }}>top holders</div>
          {(p.holderList || []).length ? p.holderList.map((h: any, i: number) => (
            <div className="row" key={i} style={{ justifyContent: "space-between", padding: "5px 0", borderBottom: "1px solid var(--line)" }}><span className="mono">{i + 1}. {short(h.addr)}{i === 0 && <span className="chip graduated" style={{ fontSize: 8 }}> creator</span>}</span><span className="muted">{((h.tokens / totH) * 100).toFixed(1)}%</span></div>
          )) : <div className="muted">no holders yet</div>}
        </div>
        <div className="card"><div className="section-t" style={{ marginTop: 0 }}>recent trades</div>
          {(p.trades || []).length ? p.trades.map((t: any, i: number) => (
            <div className="row" key={i} style={{ justifyContent: "space-between", padding: "5px 0", borderBottom: "1px solid var(--line)", fontSize: 12.5 }}><span><b style={{ color: t.side === "buy" ? "var(--neon)" : "var(--red)" }}>{t.side}</b> {short(t.trader)}</span><span className="muted">{fmt(t.eth, 0)} USDC · {new Date(t.t).toLocaleTimeString("en-GB")}</span></div>
          )) : <div className="muted">no trades yet</div>}
        </div>
      </div>
    </>
  );
}

function Dex({ go }: { go: Nav }) {
  const { address, chainId } = useAccount();
  const [pool, setPool] = useState<any>({});
  const [hist, setHist] = useState<any[]>([]);
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const wrongNet = !!address && chainId !== 11155111;
  const load = async () => { setPool(await api("/api/pool")); const fp = await api("/api/projects/" + DAO); setHist(fp?.priceHistory || []); };
  useEffect(() => { load(); }, []);
  const run = async (fn: () => Promise<`0x${string}`>, label: string) => {
    if (!address) { setRes({ kind: "bad", msg: "connect your wallet first" }); return; }
    setBusy(true); setRes({ kind: "info", msg: `${label} — confirm in your wallet…` });
    try { const hash = await fn(); setRes({ kind: "ok", msg: "✓ sent from your wallet", url: `https://sepolia.etherscan.io/tx/${hash}` }); setTimeout(load, 5000); }
    catch (e: any) { setRes({ kind: "bad", msg: "✗ " + (e.shortMessage || e.message || e) }); }
    setBusy(false);
  };
  return (
    <>
      <div className="kick">product 02</div><h1 style={{ fontSize: 32, margin: "8px 0 4px" }}>DEX</h1>
      <p className="muted" style={{ margin: "0 0 20px" }}>Real swaps on <b style={{ color: "var(--text)" }}>Uniswap v4</b> (Sepolia) — a <b style={{ color: "var(--text)" }}>dynamic-fee hook pool</b> whose fee the DAO's Treasurer sets on-chain. Signed by your wallet via wagmi + RainbowKit.</p>
      <div className={`result ${!address ? "info" : wrongNet ? "bad" : "ok"}`} style={{ marginBottom: 16 }}>
        {!address
          ? <>To trade you need to: <b>1)</b> connect your wallet (top-right button) · <b>2)</b> be on <b>Sepolia</b> · <b>3)</b> claim test <b>USDC + ETH</b> from the <a onClick={() => go("landing")} style={{ cursor: "pointer" }}>faucet</a>. Then buy/sell below signs from your wallet.</>
          : wrongNet
            ? <>⚠ Your wallet is on the wrong network — switch it to <b>Sepolia</b> to trade.</>
            : <>Trading as <b className="mono">{short(address)}</b> on Sepolia. First buy asks for 2 signatures (approve USDC → swap). No USDC/ETH? <a onClick={() => go("landing")} style={{ cursor: "pointer" }}>claim from the faucet</a>.</>}
      </div>
      <div className="grid c2">
        <div className="card glow">
          <div className="row" style={{ justifyContent: "space-between" }}><span style={{ fontFamily: "var(--display)", fontSize: 18 }}>$AGT / USDC</span><span className="chip live">{pool.v4 ? "● v4 live" : "● live"}</span></div>
          <div style={{ fontFamily: "var(--display)", fontSize: 30, margin: "12px 0 4px" }}>{pool.priceUsd ? "$" + pool.priceUsd : "…"}</div>
          <div className="muted mono">{pool.exists ? `pool · ${fmt(pool.tokenReserve, 0)} AGT · ${fmt(pool.usdcReserve, 0)} USDC` : "loading…"}</div>
          <div className="chartbox"><Chart hist={hist} h={130} /></div>
          <div className="row" style={{ marginTop: 16 }}>
            <button className="btn small" disabled={busy} onClick={() => run(() => walletBuyAgt(address!), "buy 100 USDC")}>buy 100 USDC</button>
            <button className="btn danger small" disabled={busy} onClick={() => run(() => walletSellAgt(address!), "sell 2000 AGT")}>sell 2000 AGT</button>
          </div>
          {res && <div className={`result ${res.kind}`}>{busy && <span className="spin" />}{res.msg} {res.url && <a href={res.url} target="_blank">tx ↗</a>}</div>}
        </div>
        <div className="card"><span style={{ fontFamily: "var(--display)", fontSize: 17 }}>how it works</span>
          <div className="muted" style={{ marginTop: 8, fontSize: 13.5 }}>When a token graduates on the Launchpad, its raise seeds a real Uniswap <b style={{ color: "var(--ink)" }}>TOKEN/USDC</b> pool. From then on it's a normal on-chain market: price = reserves ratio, every trade has slippage. Claim test USDC from the faucet and trade from your own wallet.</div>
          {pool.pairUrl && <div className="mono" style={{ marginTop: 14, fontSize: 11 }}><a href={pool.pairUrl} target="_blank">pool on Etherscan ↗</a></div>}
        </div>
      </div>
      <div className="section-t">how it works</div><Carousel cards={HOW.dex} />
    </>
  );
}

function DaoList({ go }: { go: Nav }) {
  const [ps, setPs] = useState<any[]>([]);
  useEffect(() => { api("/api/projects").then((l) => setPs((Array.isArray(l) ? l : []).filter((p: any) => p.state === "graduated"))); }, []);
  return (
    <>
      <div className="kick">product 03</div><h1 style={{ fontSize: 32, margin: "8px 0 4px" }}>DAOs</h1>
      <p className="muted" style={{ margin: "0 0 20px" }}>Every graduated token becomes a <b style={{ color: "var(--text)" }}>DAO</b> — a treasury run by AI agents under on-chain rules, governed by its holders.</p>
      <div className="grid c2">{ps.length ? ps.map((p) => {
        const act = (p.proposals || []).filter((x: any) => x.state === "active").length;
        return (
          <div className="card proj" key={p.id} onClick={() => go("daopage", p.id)}>
            <div className="row" style={{ justifyContent: "space-between" }}><div className="row" style={{ gap: 10 }}>{thumb(p, 42)}<div><span style={{ fontFamily: "var(--display)", fontSize: 17 }}>{p.name}</span> <span className="muted mono">${p.symbol}</span></div></div>{p.onchainTreasury ? <span className="chip live">⛓ on-chain</span> : <span className="chip graduated">sandbox</span>}</div>
            <div className="row muted" style={{ gap: 16, marginTop: 12, fontSize: 13 }}>◈ {fmt(p.treasury, 0)} USDC · 🗳 {act} active · 🤖 AI-run</div>
          </div>
        );
      }) : <div className="muted">No DAOs yet — graduate a token on the Launchpad.</div>}</div>
      <div className="section-t">how it works</div><Carousel cards={HOW.dao} />
    </>
  );
}

function V4Fee() {
  const [h, setH] = useState<any>(null);
  useEffect(() => { const load = () => api("/api/hook").then(setH); load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, []);
  if (!h?.available) return null;
  return (
    <div className="card glow" style={{ marginTop: 14 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div><span style={{ fontFamily: "var(--display)", fontSize: 16 }}>⚙️ Uniswap v4 dynamic fee</span> <span className="muted" style={{ fontSize: 12 }}>— the LP fee is set on-chain by the Treasurer via a v4 hook</span></div>
        <div style={{ fontFamily: "var(--display)", fontSize: 30 }}>{h.feePct}%</div>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>The flagship trades on a real <b style={{ color: "var(--ink)" }}>Uniswap v4</b> pool whose fee is controlled by a hook. Pass a fee proposal → the Treasurer calls the hook on-chain → the next swap uses the new fee.</div>
      <div className="mono" style={{ fontSize: 11, marginTop: 8 }}><a href={h.url} target="_blank" style={{ color: "var(--neon)" }}>⛓ v4 hook {short(h.address)} ↗</a></div>
    </div>
  );
}

function PlugHome({ go }: { go: Nav }) {
  const { address } = useAccount();
  const [daos, setDaos] = useState<any[]>([]);
  const [f, setF] = useState({ mode: "create", name: "", symbol: "", existingAddr: "", treasury: true, depositToken: "400000000", depositUsdc: "20000", liquidity: true, liqToken: "100000000", liqUsdc: "10000" });
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const existing = f.mode === "existing";
  useEffect(() => { api("/api/agentic").then((l) => setDaos(Array.isArray(l) ? l : [])); }, []);
  const create = async () => {
    if (!f.name.trim()) { setRes({ kind: "bad", msg: "give your DAO a name" }); return; }
    if (existing && !/^0x[0-9a-fA-F]{40}$/.test(f.existingAddr.trim())) { setRes({ kind: "bad", msg: "paste a valid ERC-20 contract address (0x…)" }); return; }
    const depToken = Number(f.depositToken) || 0;
    // "Bring your token": for an existing token YOU fund the treasury's token side from your own wallet.
    const walletDeposit = existing && f.treasury && depToken > 0;
    if (walletDeposit && !address) { setRes({ kind: "bad", msg: "connect your wallet (top-right) — you deposit the token yourself" }); return; }
    setBusy(true);
    const step1 = existing ? "attach the Governor to your token" : "deploy the ERC-20 + Governor";
    const steps = [step1, f.treasury ? "create the Bloxchain governed treasury + mandate" : null, walletDeposit ? "you deposit your token (wallet signs)" : null, f.liquidity && !existing ? "seed a Uniswap pool" : null].filter(Boolean).join(" -> ");
    setRes({ kind: "info", msg: `Plugging in: ${steps}... ~30-60s on Sepolia.` });
    const d = await api("/api/agentic/create", { name: f.name, symbol: f.symbol, existingToken: existing ? f.existingAddr.trim() : undefined, withTreasury: f.treasury, depositToken: Number(f.depositToken) || undefined, depositUsdc: Number(f.depositUsdc) || undefined, withLiquidity: f.liquidity && !existing, liqToken: Number(f.liqToken) || undefined, liqUsdc: Number(f.liqUsdc) || undefined, creator: address });
    if (!d?.id) { setBusy(false); setRes({ kind: "bad", msg: "x " + (d?.error || "failed") }); return; }
    if (walletDeposit && d.account && d.token) {
      try {
        setRes({ kind: "info", msg: `treasury ${short(d.account)} ready — confirm in your wallet to deposit ${depToken.toLocaleString()} $${d.symbol}…` });
        await walletDepositToken(d.token as `0x${string}`, d.account as `0x${string}`, depToken, address!);
      } catch (e: any) {
        setBusy(false);
        setRes({ kind: "bad", msg: `DAO created, but the deposit was rejected/failed: ${e?.shortMessage || e?.message || "cancelled"}. You can deposit from the DAO page.` });
        go("plugdao", d.id);
        return;
      }
    }
    setBusy(false);
    go("plugdao", d.id);
  };
  const mintUsdc = async (amt: string) => {
    setRes({ kind: "info", msg: `minting ${Number(amt).toLocaleString()} test USDC…` });
    const r = await api("/api/usdc/mint", { amount: Number(amt) || 10000 });
    setRes(r?.ok ? { kind: "ok", msg: `✓ minted ${Number(r.minted).toLocaleString()} test USDC (platform balance ${Number(r.balance).toLocaleString()})`, url: r.txUrl } : { kind: "bad", msg: r?.error || "mint failed" });
  };
  const mintBtn = { padding: "6px 12px", fontSize: 12 } as const;
  const INKX = "#1c2147";
  const seg = (on: boolean, set: (v: boolean) => void) => (
    <div className="row" style={{ gap: 0, border: `2px solid ${INKX}`, borderRadius: 999, overflow: "hidden" }}>
      <span onClick={() => set(true)} style={{ cursor: "pointer", userSelect: "none", padding: "5px 16px", fontWeight: 900, fontSize: 12, background: on ? "#8cc63f" : "transparent", color: INKX }}>ON</span>
      <span onClick={() => set(false)} style={{ cursor: "pointer", userSelect: "none", padding: "5px 16px", fontWeight: 900, fontSize: 12, background: on ? "transparent" : "#ff8fb1", color: INKX, borderLeft: `2px solid ${INKX}` }}>OFF</span>
    </div>
  );
  return (
    <>
      <div className="kick">new concept</div>
      <h1 style={{ fontSize: "clamp(34px,5vw,56px)", margin: "6px 0 10px", lineHeight: 1 }}>Plug any ERC-20 into an <span style={{ display: "inline-block", background: "#ffc93c", border: `3px solid ${INKX}`, borderRadius: 14, padding: "0 12px", boxShadow: `4px 4px 0 ${INKX}`, transform: "rotate(-2deg)" }}>Agentic DAO</span></h1>
      <p className="muted" style={{ margin: "0 0 20px", maxWidth: 700, fontWeight: 600 }}>Bring a token. Optionally wrap it in a <b style={{ color: INKX }}>Bloxchain governed treasury</b> and seed a <b style={{ color: INKX }}>Uniswap</b> market. Then on-chain <b style={{ color: INKX }}>agents</b> run it, bounded by the mandate so they can grow it but <b style={{ color: INKX }}>can't rug it</b>. Each step you add unlocks more agent powers.</p>
      <Note title="New here? Start from scratch in 60 seconds">
        <b>1.</b> Connect a wallet (Sepolia, top-right). &nbsp;<b>2.</b> Need test funds? Mint USDC with the <b>＋ mint USDC</b> buttons below, or grab gas from the faucet on the home page. &nbsp;<b>3.</b> Fill the form and hit create — we deploy everything on-chain for you (~30–60s) and drop you into your live DAO. Every number below is pre-filled with a sane default, so you can just click through.
      </Note>
      <div className="grid c3" style={{ marginBottom: 20 }}>
        <div className="card"><div style={{ fontSize: 20 }}>🪙</div><h4 style={{ margin: "8px 0 4px", fontSize: 15 }}>1 · Bring your token</h4><p className="muted" style={{ fontSize: 12, margin: 0 }}>Any ERC-20 becomes a token-weighted <b style={{ color: INKX }}>Governor</b>. You've got a DAO that votes on-chain. <span className="chip graduated" style={{ fontSize: 7 }}>required</span></p></div>
        <div className="card"><div style={{ fontSize: 20 }}>🏛️</div><h4 style={{ margin: "8px 0 4px", fontSize: 15 }}>2 · Create a treasury</h4><p className="muted" style={{ fontSize: 12, margin: 0 }}>A Bloxchain governed vault holds the funds (allowlist + roles + veto + timelock) so agents can manage the treasury. <span className="chip raising" style={{ fontSize: 7 }}>optional</span></p></div>
        <div className="card"><div style={{ fontSize: 20 }}>💧</div><h4 style={{ margin: "8px 0 4px", fontSize: 15 }}>3 · Bring liquidity</h4><p className="muted" style={{ fontSize: 12, margin: 0 }}>Seed a Uniswap TOKEN/USDC pool so agents can manage the market (buyback, market-make, fees). <span className="chip raising" style={{ fontSize: 7 }}>optional</span></p></div>
      </div>
      <div className="card glow">
        <div className="row" style={{ gap: 8, marginBottom: 14 }}>
          <button className={f.mode === "create" ? "btn small" : "ghost"} onClick={() => setF({ ...f, mode: "create" })}>🆕 Create a new token</button>
          <button className={f.mode === "existing" ? "btn small" : "ghost"} onClick={() => setF({ ...f, mode: "existing" })}>🔗 Plug an existing token</button>
          <Help>{"Create a new token"}: we deploy a fresh ERC-20 you fully own. {"Plug an existing token"}: paste any ERC-20 already on Sepolia and we read it on-chain and wrap governance around it — no redeploy.</Help>
        </div>
        {existing
          ? <>
              <input placeholder="existing ERC-20 contract address (0x…)" value={f.existingAddr} onChange={(e) => setF({ ...f, existingAddr: e.target.value })} style={{ width: "100%" }} />
              <input placeholder="DAO name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} style={{ width: "100%", marginTop: 10 }} />
              <div className="muted" style={{ fontSize: 11.5, marginTop: 8 }}>We read the token on-chain and attach a token-weighted Governor + a Bloxchain governed treasury. <b>You deposit the token side yourself</b> — your wallet signs the transfer into the treasury — while the platform seeds some test USDC so the agents can trade.</div>
            </>
          : <div className="grid c2"><input placeholder="DAO / token name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><input placeholder="TICKER" value={f.symbol} onChange={(e) => setF({ ...f, symbol: e.target.value })} /></div>}
        <div style={{ marginTop: 14, borderTop: "2px dashed #1c214733", paddingTop: 12 }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <div><div style={{ fontWeight: 900, fontSize: 13 }}>🏛️ Create a governed treasury <Help>Powered by <b>Bloxchain</b>: funds live in a smart-contract account with an on-chain allowlist, agent roles, a guardian veto and a 1-day timelock — not a plain wallet. Agents can spend inside the mandate; anything off-mandate reverts. Leave <b>OFF</b> for a governance-only DAO (vote, but no treasury the agents can touch).</Help></div><div className="muted" style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: ".1em", marginTop: 2 }}>optional</div></div>
            {seg(f.treasury, (v) => setF({ ...f, treasury: v }))}
          </div>
          {f.treasury && <div className="row" style={{ marginTop: 8 }}><span className="muted" style={{ fontSize: 12 }}>deposit</span><input type="number" value={f.depositToken} onChange={(e) => setF({ ...f, depositToken: e.target.value })} style={{ width: 150 }} /><span className="muted" style={{ fontSize: 12 }}>tokens {existing ? "(you sign)" : ""}+</span><input type="number" value={f.depositUsdc} onChange={(e) => setF({ ...f, depositUsdc: e.target.value })} style={{ width: 110 }} /><span className="muted" style={{ fontSize: 12 }}>USDC</span><button className="ghost" style={mintBtn} onClick={() => mintUsdc(f.depositUsdc)}>＋ mint USDC</button></div>}
        </div>
        {!existing && <div style={{ marginTop: 12, borderTop: "2px dashed #1c214733", paddingTop: 12 }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <div><div style={{ fontWeight: 900, fontSize: 13 }}>💧 Seed Uniswap liquidity <Help>Creates a real <b>Uniswap v2</b> TOKEN/USDC pool on Sepolia so there's a live market the agents can act on — buyback on dips, trim spikes, deepen liquidity. (The flagship <b>Live demo</b> runs the upgraded <b>Uniswap v4</b> pool with an agent-controlled dynamic fee.) Leave <b>OFF</b> to add a market later.</Help></div><div className="muted" style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: ".1em", marginTop: 2 }}>optional</div></div>
            {seg(f.liquidity, (v) => setF({ ...f, liquidity: v }))}
          </div>
          {f.liquidity && <div className="row" style={{ marginTop: 8 }}><span className="muted" style={{ fontSize: 12 }}>pool</span><input type="number" value={f.liqToken} onChange={(e) => setF({ ...f, liqToken: e.target.value })} style={{ width: 150 }} /><span className="muted" style={{ fontSize: 12 }}>tokens +</span><input type="number" value={f.liqUsdc} onChange={(e) => setF({ ...f, liqUsdc: e.target.value })} style={{ width: 110 }} /><span className="muted" style={{ fontSize: 12 }}>USDC</span><button className="ghost" style={mintBtn} onClick={() => mintUsdc(f.liqUsdc)}>＋ mint USDC</button></div>}
        </div>}
        <button className="btn" style={{ marginTop: 14 }} disabled={busy} onClick={create}>{busy ? "plugging..." : existing ? "🔗 Plug this token into an Agentic DAO" : "⚡ Create an Agentic DAO"}</button>
        {res && <div className={`result ${res.kind}`}>{busy && <span className="spin" />}{res.msg} {res.url && <a href={res.url} target="_blank">tx ↗</a>}</div>}
      </div>
      <div className="section-t">your agentic DAOs</div>
      <div className="grid c2">{daos.length ? daos.map((d) => (
        <div className="card proj" key={d.id} onClick={() => go("plugdao", d.id)}>
          <div className="row" style={{ justifyContent: "space-between" }}><div><span style={{ fontFamily: "var(--display)", fontSize: 18 }}>{d.name}</span> <span className="muted mono">${d.symbol}</span> {d.hasTreasury ? <span className="chip live">⛓ governed</span> : <span className="chip graduated">governance-only</span>}{d.pair && <span className="chip graduated">💧 liquid</span>}</div><span className="muted">open →</span></div>
          <div className="row muted" style={{ gap: 16, marginTop: 12, fontSize: 13 }}>{d.hasTreasury ? `🏛️ ${short(d.account)}` : "🗳 governor-only"} · 🗳 token-weighted · 🤖 agent-run</div>
        </div>
      )) : <div className="muted">No agentic DAOs yet — plug one above.</div>}</div>
      <div className="section-t">how it works</div><Carousel cards={HOW.dao} />
    </>
  );
}

function PlugDao({ id, go }: { id: string; go: Nav }) {
  const { address } = useAccount();
  const [d, setD] = useState<any>(null);
  const [agents, setAgents] = useState<any[]>([]);
  const [power, setPower] = useState<number | null>(null);
  const [msg, setMsg] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [dep, setDep] = useState("1000000");
  const load = () => api("/api/agentic/" + id).then((x) => (x?.error ? go("plug") : setD(x)));
  useEffect(() => { load(); api("/api/agents").then((a) => setAgents(Array.isArray(a) ? a : [])); }, [id]);
  useEffect(() => { if (address) api(`/api/agentic/${id}/power?addr=${address}`).then((r) => setPower(r?.power ?? 0)); else setPower(null); }, [id, address]);
  if (!d) return <div className="muted">loading…</div>;
  const governor = d.governor as `0x${string}`;
  const isOwner = !!(address && d.creator && address.toLowerCase() === d.creator.toLowerCase());
  const canGuardian = true;
  const tx = (h: string) => `https://sepolia.etherscan.io/tx/${h}`;
  const vote = async (pid: number, support: boolean) => {
    if (!address) return setMsg({ kind: "bad", msg: "connect your wallet to vote" });
    if (!power) return setMsg({ kind: "bad", msg: `you hold no $${d.symbol}` });
    try { setBusy(true); setMsg({ kind: "info", msg: `signing on-chain vote (${power.toLocaleString()} $${d.symbol})…` }); const h = await walletCastVote(governor, pid, support); setMsg({ kind: "ok", msg: `voted with ${power.toLocaleString()} $${d.symbol}`, url: tx(h) }); } catch (e: any) { setMsg({ kind: "bad", msg: e?.shortMessage || e?.message || "vote rejected" }); }
    setBusy(false); load();
  };
  const propose = async () => { setBusy(true); setMsg({ kind: "info", msg: "🔎 Analyst proposing on-chain…" }); const r = await api(`/api/agentic/${id}/propose`, {}); setBusy(false); setMsg(r?.ok ? { kind: "ok", msg: `🔎 Analyst proposed “${r.title}” on-chain`, url: r.txUrl } : { kind: "bad", msg: r?.error || "failed" }); load(); };
  const exec = async (pid: number) => { setBusy(true); setMsg({ kind: "info", msg: "🤖 Treasurer executing on-chain…" }); const r = await api(`/api/agentic/${id}/execute`, { pid }); setBusy(false); const t = r?.treasury; setMsg(r?.ok ? { kind: "ok", msg: "executed on-chain by the Treasurer" + (t?.txId ? ` · ${t.note}` : t?.error ? ` · ${t.error}` : ""), url: r.txUrl } : { kind: "bad", msg: r?.error || "failed" }); load(); };
  const veto = async (pid: number) => { setBusy(true); setMsg({ kind: "info", msg: "🛡️ Guardian vetoing on-chain…" }); const r = await api(`/api/agentic/${id}/veto`, { pid }); setBusy(false); setMsg(r?.ok ? { kind: "ok", msg: "vetoed on-chain by the Guardian", url: r.txUrl } : { kind: "bad", msg: r?.error || "failed" }); load(); };
  // "Bring your token": deposit more of this DAO's token into its governed treasury, signed by your own wallet.
  const deposit = async () => {
    if (!address) return setMsg({ kind: "bad", msg: "connect your wallet to deposit" });
    const amt = Number(dep) || 0;
    if (amt <= 0) return setMsg({ kind: "bad", msg: "enter an amount to deposit" });
    try { setBusy(true); setMsg({ kind: "info", msg: `confirm in your wallet to deposit ${amt.toLocaleString()} $${d.symbol} into the treasury…` }); const h = await walletDepositToken(d.token as `0x${string}`, d.account as `0x${string}`, amt, address); setMsg({ kind: "ok", msg: `deposited ${amt.toLocaleString()} $${d.symbol} into the governed treasury`, url: tx(h) }); } catch (e: any) { setMsg({ kind: "bad", msg: e?.shortMessage || e?.message || "deposit rejected" }); }
    setBusy(false); load();
  };
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div><span style={{ fontFamily: "var(--display)", fontSize: 24 }}>{d.name} DAO</span> <span className="muted mono">${d.symbol}</span> {d.hasTreasury ? <span className="chip live">⛓ Bloxchain governed</span> : <span className="chip graduated">governance-only</span>}{d.pair && <span className="chip graduated"> 💧 Uniswap</span>}</div>
        <button className="ghost" onClick={() => go("plug")}>← all DAOs</button>
      </div>
      <Note title="What am I looking at?">
        This is your live agentic DAO. The <b>treasury</b> sits in a <b>Bloxchain</b> governed account (cold), the <b>market</b> {d.pair ? "is a real " : "can be a "}<b>Uniswap</b> pool, and three on-chain <b>agents</b> operate it. The loop: <b>🔎 Analyst</b> drafts a proposal → holders <b>🗳 vote</b> with their ${d.symbol} → <b>🤖 Treasurer</b> executes it — but only inside the on-chain allowlist, so it can grow the treasury and never rug it. A <b>🛡️ Guardian</b> can veto. Every action links to its Sepolia transaction, so nothing here is simulated.
      </Note>
      <div className="grid c4" style={{ marginTop: 14 }}>
        {d.treasury ? <>
          <div className="card kpi"><div className="n">{fmt(Number(d.treasury.token), 0)}</div><div className="l">◈ treasury ${d.symbol} <span className="chip live" style={{ fontSize: 7 }}>⛓ real</span></div></div>
          <div className="card kpi"><div className="n">{fmt(Number(d.treasury.usdc), 0)}</div><div className="l">◈ treasury USDC <span className="chip live" style={{ fontSize: 7 }}>⛓ real</span></div></div>
        </> : <>
          <div className="card kpi"><div className="n">—</div><div className="l">◈ treasury <span className="chip raising" style={{ fontSize: 7 }}>none</span></div></div>
          <div className="card kpi"><div className="n">{d.pool?.priceUsd ? "$" + d.pool.priceUsd : "—"}</div><div className="l">market price {d.pool && <span className="chip live" style={{ fontSize: 7 }}>⛓ real</span>}</div></div>
        </>}
        <div className="card kpi"><div className="n">{d.pool?.usdcReserve ? fmt(Number(d.pool.usdcReserve), 0) : "—"}</div><div className="l">~ pool liquidity USDC {d.pool && <span className="chip live" style={{ fontSize: 7 }}>⛓ real</span>}</div></div>
        <div className="card kpi"><div className="n">{(d.proposals || []).filter((x: any) => x.state === "active").length}</div><div className="l">🗳 active props</div></div>
      </div>
      <div className="mono" style={{ fontSize: 11, marginTop: 6 }}>{d.accountUrl && <><a href={d.accountUrl} target="_blank" style={{ color: "var(--neon)" }}>⛓ governed treasury ↗</a> · </>}<a href={d.governorUrl} target="_blank" style={{ color: "var(--neon)" }}>Governor {short(d.governor)} ↗</a> · <a href={d.tokenUrl} target="_blank" style={{ color: "var(--neon)" }}>token ↗</a>{d.pairUrl && <> · <a href={d.pairUrl} target="_blank" style={{ color: "var(--neon)" }}>Uniswap pool ↗</a></>}</div>
      {d.hasTreasury && d.account && <div className="row" style={{ marginTop: 10, alignItems: "center", gap: 8, flexWrap: "wrap" }}><span className="muted" style={{ fontSize: 12 }}>🪙 bring your token — deposit ${d.symbol} into the governed treasury (your wallet signs):</span><input type="number" value={dep} onChange={(e) => setDep(e.target.value)} style={{ width: 140 }} /><button className="btn small" disabled={busy} onClick={deposit}>deposit ${d.symbol}</button></div>}
      <AgentCapabilities symbol={d.symbol} />
      <div className="section-t">the agents — on-chain identities</div>
      <div className="grid c3">{agents.map((a) => (
        <div className="card" key={a.role}>
          <div className="row" style={{ justifyContent: "space-between" }}><span style={{ fontSize: 15 }}>{a.emoji} <b style={{ textTransform: "capitalize" }}>{a.role}</b></span>{a.url && <a className="mono" style={{ fontSize: 11, color: "var(--neon)" }} href={a.url} target="_blank">{short(a.address)} ↗</a>}</div>
          <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>{a.does}</p>
        </div>
      ))}</div>
      <div className="section-t">governance · proposals <Help>Each DAO deploys its own token-weighted <b>Governor</b> contract. Your voting weight = your on-chain ${d.symbol} balance. Votes, execution and vetoes are all real transactions signed by your wallet — the tally lives on-chain, not on our server.</Help></div>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12, alignItems: "flex-start" }}>
        <div className="muted" style={{ fontSize: 12.5 }}>{address ? (power === null ? "reading your voting power…" : <>your voting power: <b style={{ color: "var(--neon)" }}>{power.toLocaleString()} ${d.symbol}</b></>) : <>connect your wallet to vote</>}{d.quorum && <> · quorum <b>{fmt(Number(d.quorum), 0)}</b></>}</div>
        <button className="btn small" disabled={busy} onClick={propose}>🔎 Analyst: draft a proposal</button>
        <Help>Click this to have the <b>Analyst</b> agent read the treasury + market and submit a real governance proposal on-chain (e.g. "buy back ${d.symbol} on this dip"). It then appears below for holders to vote on.</Help>
      </div>
      {msg && <div className={`result ${msg.kind}`} style={{ marginBottom: 12 }}>{msg.msg} {msg.url && <a href={msg.url} target="_blank">proof ↗</a>}</div>}
      <div className="grid">{(d.proposals || []).map((pr: any) => {
        const quorumN = Number(d.quorum || 1), forN = Number(pr.for), againstN = Number(pr.against), qpct = Math.min(100, (forN / quorumN) * 100);
        const closed = pr.state === "executed" || pr.state === "vetoed" || pr.state === "defeated";
        return (
          <div className="card" key={pr.id}>
            <div className="row" style={{ justifyContent: "space-between" }}><b>{pr.title}</b><span className={`chip ${pr.state === "executed" || pr.state === "passed" ? "graduated" : "raising"}`}>{pr.state}</span></div>
            <p className="muted" style={{ fontSize: 13, margin: "6px 0" }}>{pr.desc}</p>
            <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>quorum {fmt(forN, 0)} / {fmt(quorumN, 0)}</div>
            <div className="bar"><i style={{ width: qpct + "%" }} /></div>
            <div className="row" style={{ justifyContent: "space-between", marginTop: 8, fontSize: 12 }}>
              <span className="muted">👍 {fmt(forN, 0)} · 👎 {fmt(againstN, 0)}</span>
              <span className="row" style={{ gap: 8 }}>
                {pr.state === "active" && <><button className="ghost" disabled={busy} onClick={() => vote(pr.id, true)}>vote for</button><button className="ghost" disabled={busy} onClick={() => vote(pr.id, false)}>against</button></>}
                {pr.state === "passed" && <button className="btn small" disabled={busy} onClick={() => exec(pr.id)}>🤖 execute</button>}
                {(pr.state === "active" || pr.state === "passed") && canGuardian && <button className="btn danger small" disabled={busy} onClick={() => veto(pr.id)}>🛡️ veto</button>}
                {closed && <span className="muted">closed</span>}
              </span>
            </div>
          </div>
        );
      })}</div>
      <div className="section-t">how it works</div><Carousel cards={HOW.dao} />
    </>
  );
}

function AgentCapabilities({ symbol }: { symbol: string }) {
  const S = symbol || "token";
  const caps: { ic: string; t: string; d: string; who: string; s: "live" | "ready" | "v4" }[] = [
    { ic: "💰", t: "Buyback on dips", d: `Swap treasury USDC → $${S} to defend the price floor.`, who: "Treasurer", s: "live" },
    { ic: "📊", t: "Market-make", d: "Two-sided quotes around a fair reference to keep trading liquid.", who: "Treasurer", s: "live" },
    { ic: "✂️", t: "Trim the rips", d: "Sell into spikes to bank profit and dampen volatility.", who: "Treasurer", s: "live" },
    { ic: "🤖", t: "Execute proposals", d: "Settle what holders passed — bounded by the on-chain allowlist.", who: "Treasurer", s: "live" },
    { ic: "💧", t: "Deepen liquidity", d: `Add treasury USDC + $${S} into the Uniswap pool to tighten spreads.`, who: "Treasurer", s: "ready" },
    { ic: "🔥", t: "Buyback & burn", d: "Reduce supply when the treasury is healthy.", who: "Treasurer", s: "ready" },
    { ic: "🏦", t: "Diversify to stables", d: "Park a slice of the treasury in USDC for runway.", who: "Treasurer", s: "ready" },
    { ic: "🏛️", t: "Release budget (governed)", d: "Move USDC from the cold Bloxchain treasury to the agent — allowlist-enforced, time-locked, guardian-vetoable.", who: "Treasurer", s: "live" },
    { ic: "👥", t: "Pay contributors", d: "Stream payouts to the team — only to allowlisted addresses.", who: "Treasurer", s: "ready" },
    { ic: "⚙️", t: "Dynamic swap fee", d: "Set the Uniswap v4 pool fee on-chain via a hook — tune it to volume to deter dumps.", who: "Treasurer", s: "live" },
    { ic: "🔎", t: "Watch & propose", d: "Monitor treasury + market 24/7 and draft on-chain proposals.", who: "Analyst", s: "live" },
    { ic: "⚠️", t: "Risk flags", d: "Surface concentration / drawdown risks as proposals to vote on.", who: "Analyst", s: "ready" },
    { ic: "🛡️", t: "Allowlist wall", d: "Any payment outside the mandate reverts on-chain — automatically.", who: "Guardian", s: "live" },
  ];
  const chip = (s: string) =>
    s === "live" ? <span className="chip live" style={{ fontSize: 8 }}>⛓ live</span>
      : s === "v4" ? <span className="chip graduated" style={{ fontSize: 8 }}>needs v4</span>
        : <span className="chip raising" style={{ fontSize: 8 }}>ready</span>;
  return (
    <>
      <div className="section-t">what an agent-run treasury can do</div>
      <div className="muted" style={{ fontSize: 12.5, marginBottom: 12 }}>A whole treasury-management team, automated and on-chain. <b style={{ color: "var(--ink)" }}>⛓ live</b> = running now · <b style={{ color: "var(--ink)" }}>ready</b> = same governed rails, one vote away (a holder votes it → the Treasurer executes it inside the allowlist).</div>
      <div className="grid c4">
        {caps.map((c, i) => (
          <div className="card" key={i}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}><span style={{ fontSize: 22 }}>{c.ic}</span>{chip(c.s)}</div>
            <h4 style={{ margin: "8px 0 4px", fontSize: 14 }}>{c.t}</h4>
            <p className="muted" style={{ fontSize: 12, margin: 0, lineHeight: 1.45 }}>{c.d}</p>
            <div className="muted" style={{ fontSize: 10, marginTop: 8, textTransform: "uppercase", letterSpacing: ".06em", fontWeight: 800 }}>{c.who}</div>
          </div>
        ))}
      </div>
    </>
  );
}

function DaoPage({ id, go }: { id: string; go: Nav }) {
  const { address } = useAccount();
  const [p, setP] = useState<any>(null);
  const [gov, setGov] = useState<any>(null);
  const [treasury, setTreasury] = useState<any>(null);
  const [agents, setAgents] = useState<any[]>([]);
  const [power, setPower] = useState<number | null>(null);
  const [propT, setPropT] = useState("");
  const [msg, setMsg] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [amsg, setAmsg] = useState<any>(null);
  const [abusy, setAbusy] = useState(false);
  const load = () => api("/api/projects/" + id).then((d) => (d?.error ? go("dao") : setP(d)));
  const loadGov = () => api(`/api/projects/${id}/gov`).then(setGov);
  const loadTreasury = () => api(`/api/projects/${id}/treasury`).then(setTreasury);
  useEffect(() => { load(); loadGov(); loadTreasury(); api("/api/agents").then((a) => setAgents(Array.isArray(a) ? a : [])); }, [id]);
  useEffect(() => { if (address) api(`/api/projects/${id}/power?addr=${address}`).then((r) => setPower(r?.power ?? 0)); else setPower(null); }, [id, address]);
  if (!p) return <div className="muted">loading…</div>;
  const isOwner = !!(address && p.creatorAddr && address.toLowerCase() === p.creatorAddr.toLowerCase());
  const isFlag = !!p.onchainTreasury;
  const canGuardian = isOwner || isFlag;
  const governor: string | undefined = gov?.governor;
  const tx = (h: string) => `https://sepolia.etherscan.io/tx/${h}`;
  const tryAgent = async (role: string) => {
    setAbusy(true); setAmsg({ kind: "info", msg: `${role} acting on-chain…` });
    try {
      if (role === "analyst") {
        const r = await api(`/api/projects/${id}/agents/analyst-propose`, {});
        setAmsg(r?.ok ? { kind: "ok", msg: `🔎 Analyst proposed “${r.title}” on-chain`, url: r.txUrl } : { kind: "bad", msg: r?.error || "failed" });
        loadGov();
      } else if (role === "treasurer") {
        const r = await api("/api/bot/tick", {});
        const la = r?.lastAction;
        setAmsg(la ? { kind: "ok", msg: `🤖 Treasurer ${la.kind} ${la.side} @ $${Number(la.price).toFixed(4)} on-chain`, url: la.url } : { kind: "bad", msg: r?.error || "no trade" });
        loadTreasury();
      }
    } catch (e: any) { setAmsg({ kind: "bad", msg: e?.message || "failed" }); }
    setAbusy(false);
  };
  const tryForbidden = async (role: string) => {
    setAbusy(true); setAmsg({ kind: "info", msg: `${role} attempting a forbidden action on-chain…` });
    const r = await api(`/api/projects/${id}/agents/try-forbidden`, { role });
    setAbusy(false);
    if (r?.reverted) setAmsg({ kind: "bad", msg: `⛔ BLOCKED ON-CHAIN — ${r.reason}`, url: r.url });
    else setAmsg({ kind: "info", msg: r?.note || r?.error || "not blocked", url: r?.url });
    loadGov();
  };
  const newProp = async () => {
    if (!propT.trim()) return;
    setBusy(true); setMsg({ kind: "info", msg: "posting proposal on-chain…" });
    const r = await api(`/api/projects/${id}/gov/propose`, { title: propT, desc: "Opened by the DAO owner for holders to vote on." });
    setBusy(false); setPropT("");
    setMsg(r?.ok ? { kind: "ok", msg: "proposal posted on-chain", url: r.txUrl } : { kind: "bad", msg: r?.error || "failed" });
    loadGov();
  };
  const vote = async (pid: number, support: boolean) => {
    if (!address) return setMsg({ kind: "bad", msg: "connect your wallet to vote" });
    if (!governor) return setMsg({ kind: "bad", msg: "this DAO's on-chain governor is still deploying" });
    if (!power) return setMsg({ kind: "bad", msg: `you hold no $${p.symbol} — grab some from the faucet or DEX first` });
    try {
      setBusy(true); setMsg({ kind: "info", msg: `signing on-chain vote (${power.toLocaleString()} $${p.symbol})…` });
      const h = await walletCastVote(governor as `0x${string}`, pid, support);
      setMsg({ kind: "ok", msg: `vote cast on-chain with ${power.toLocaleString()} $${p.symbol}`, url: tx(h) });
    } catch (e: any) { setMsg({ kind: "bad", msg: e?.shortMessage || e?.message || "vote rejected" }); }
    setBusy(false); loadGov();
  };
  const exec = async (pid: number) => {
    setBusy(true); setMsg({ kind: "info", msg: "🤖 treasurer agent executing on-chain…" });
    const r = await api(`/api/projects/${id}/gov/execute`, { pid });
    setBusy(false);
    if (!r?.ok) setMsg({ kind: "bad", msg: r?.error || "execute failed" });
    else {
      const t = r.treasury;
      const extra = t?.txId ? ` → ${t.note} (payment #${t.txId})` : t?.blocked ? ` → ${t.note}` : t?.error ? ` · treasury: ${t.error}` : "";
      const bot = r.botChange ? ` · bot: ${r.botChange}` : "";
      const fee = r.feeChange ? ` · ⚙ Treasurer ${r.feeChange}` : "";
      setMsg({ kind: "ok", msg: "executed on-chain by the treasurer agent" + extra + bot + fee, url: r.txUrl });
    }
    loadGov(); loadTreasury();
  };
  const veto = async (pid: number) => {
    setBusy(true); setMsg({ kind: "info", msg: "guardian vetoing on-chain…" });
    const r = await api(`/api/projects/${id}/gov/veto`, { pid });
    setBusy(false);
    setMsg(r?.ok ? { kind: "ok", msg: "vetoed on-chain by the guardian", url: r.txUrl } : { kind: "bad", msg: r?.error || "veto failed" });
    loadGov();
  };
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="row" style={{ gap: 12 }}>{thumb(p, 52)}<div><div><span style={{ fontFamily: "var(--display)", fontSize: 24 }}>{p.name} DAO</span> <span className="muted mono">${p.symbol}</span></div>
          <span className={`chip ${isOwner ? "live" : "graduated"}`}>{isOwner ? "★ you own this DAO" : address ? "member" : "visitor"}</span>{isFlag && <> <span className="chip live">⛓ on-chain</span></>}</div></div>
        <button className="ghost" onClick={() => go("dao")}>← all DAOs</button>
      </div>
      <Note title="This is the fully-loaded flagship — everything real, on-chain">
        It's what a token gets when you add every step in the <b>Plug a token</b> flow. The treasury is a <b>Bloxchain</b> governed account; the market is a live <b>Uniswap v4</b> pool whose swap fee the Treasurer tunes on-chain via a hook; a trading bot runs real swaps from its own wallet. Scroll down to: watch the <b>agents</b> act (each button fires a real Sepolia tx), <b>vote</b> on proposals with your ${p.symbol}, and try the <b>⛔ try to drain</b> buttons to see the chain reject off-mandate moves. Hover any <b>?</b> for details.
      </Note>
      {treasury?.real ? (
        <>
          <div className="grid c4" style={{ marginTop: 14 }}>
            <div className="card kpi"><div className="n">{fmt(Number(treasury.usdcBalance || 0), 0)}</div><div className="l">◈ treasury USDC <span className="chip live" style={{ fontSize: 7 }}>⛓ real</span></div></div>
            <div className="card kpi"><div className="n">{fmt(Number(treasury.tokenBalance || 0), 0)}</div><div className="l">◈ treasury ${p.symbol} <span className="chip live" style={{ fontSize: 7 }}>⛓ real</span></div></div>
            <div className="card kpi"><div className="n">{treasury.liqUsdc ? fmt(Number(treasury.liqUsdc), 0) : "—"}</div><div className="l">~ pool liquidity USDC <span className="chip live" style={{ fontSize: 7 }}>⛓ real</span></div></div>
            <div className="card kpi"><div className="n">{(gov?.proposals || []).filter((x: any) => x.state === "active").length}</div><div className="l">🗳 active props</div></div>
          </div>
          {treasury.accountUrl && <div className="mono" style={{ fontSize: 11, marginTop: 6 }}><a href={treasury.accountUrl} target="_blank" style={{ color: "var(--neon)" }}>⛓ governed treasury on Etherscan ↗</a>{treasury.pairUrl && <> · <a href={treasury.pairUrl} target="_blank" style={{ color: "var(--neon)" }}>Uniswap pool ↗</a></>}</div>}
        </>
      ) : (
        <div className="grid c4" style={{ marginTop: 14 }}>
          <div className="card kpi"><div className="n">{fmt(p.treasury, 0)}</div><div className="l">◈ treasury USDC <span className="chip raising" style={{ fontSize: 7 }}>sim</span></div></div>
          <div className="card kpi"><div className="n">{treasury?.priceUsd ? "$" + treasury.priceUsd : "—"}</div><div className="l">price <span className={`chip ${treasury?.hasPool ? "live" : "raising"}`} style={{ fontSize: 7 }}>{treasury?.hasPool ? "⛓ real" : "sim"}</span></div></div>
          <div className="card kpi"><div className="n">{treasury?.liqUsdc ? fmt(Number(treasury.liqUsdc), 0) : fmt(p.liquidity, 0)}</div><div className="l">~ pool liquidity USDC <span className={`chip ${treasury?.hasPool ? "live" : "raising"}`} style={{ fontSize: 7 }}>{treasury?.hasPool ? "⛓ real" : "sim"}</span></div></div>
          <div className="card kpi"><div className="n">{(gov?.proposals || []).filter((x: any) => x.state === "active").length}</div><div className="l">🗳 active props</div></div>
        </div>
      )}
      <div className="section-t">how this DAO is governed — humans + agents</div>
      <div className="grid c4">
        <div className="card"><div style={{ fontSize: 20 }}>🔎</div><h4 style={{ margin: "8px 0 4px", fontSize: 15 }}>1 · Analyst proposes</h4><p className="muted" style={{ fontSize: 12, margin: 0 }}>The AI <b>Analyst</b> watches the treasury & market and <b>drafts proposals</b> (you'll see them appear below). The owner can open them too.</p></div>
        <div className="card"><div style={{ fontSize: 20 }}>🗳</div><h4 style={{ margin: "8px 0 4px", fontSize: 15 }}>2 · Holders vote on-chain</h4><p className="muted" style={{ fontSize: 12, margin: 0 }}>${p.symbol} holders vote — your vote is a <b>real transaction</b> to this DAO's <b>Governor contract</b>, weighted by your <b>on-chain token balance</b>. Reach quorum → it passes.</p></div>
        <div className="card"><div style={{ fontSize: 20 }}>🤖</div><h4 style={{ margin: "8px 0 4px", fontSize: 15 }}>3 · Treasurer executes</h4><p className="muted" style={{ fontSize: 12, margin: 0 }}>Once a proposal passes on-chain, the AI <b>Treasurer</b> executes it — but <b>only inside the Bloxchain allowlist</b>. Off-mandate reverts.</p></div>
        <div className="card"><div style={{ fontSize: 20 }}>🛡️</div><h4 style={{ margin: "8px 0 4px", fontSize: 15 }}>4 · Guardian vetoes</h4><p className="muted" style={{ fontSize: 12, margin: 0 }}>A <b>Guardian</b> can veto a sensitive action before it settles — the final human check.</p></div>
      </div>
      <AgentCapabilities symbol={p.symbol} />
      <V4Fee />
      <div className="section-t">the agents — what each can (and can't) do</div>
      <div className="grid c3">
        {agents.map((a) => (
          <div className="card" key={a.role}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 16 }}>{a.emoji} <b style={{ textTransform: "capitalize" }}>{a.role}</b></span>
              {a.url ? <a className="mono" style={{ fontSize: 11, color: "var(--neon)" }} href={a.url} target="_blank">{short(a.address)} ↗</a> : <span className="muted mono" style={{ fontSize: 11 }}>no wallet</span>}
            </div>
            <div style={{ marginTop: 10, fontSize: 12.5, display: "flex", flexDirection: "column", gap: 4 }}>
              {(a.can || []).map((c: string, i: number) => <div key={"y" + i} style={{ display: "flex", gap: 7 }}><span style={{ color: "#2e9b2e", fontWeight: 900 }}>✓</span><span>{c}</span></div>)}
              {(a.cannot || []).map((c: string, i: number) => <div key={"n" + i} style={{ display: "flex", gap: 7, opacity: .7 }}><span style={{ color: "var(--red)", fontWeight: 900 }}>⛔</span><span>can't {c.toLowerCase()}</span></div>)}
            </div>
            <div className="row" style={{ marginTop: 12, gap: 8 }}>
              {a.role === "analyst" && governor && <><button className="btn small" disabled={abusy} onClick={() => tryAgent("analyst")}>▶ draft a proposal</button><button className="btn danger small" disabled={abusy} onClick={() => tryForbidden("analyst")}>⚠ try to vote</button><Help><b>▶ draft a proposal</b>: the Analyst submits a real on-chain proposal. <b>⚠ try to vote</b>: proves the mandate — the Analyst has no vote role, so the chain reverts the attempt.</Help></>}
              {a.role === "treasurer" && <>{isFlag && <button className="btn lime small" disabled={abusy} onClick={() => tryAgent("treasurer")}>▶ run a trade</button>}{isFlag && <button className="btn danger small" disabled={abusy} onClick={() => tryForbidden("treasurer")}>⚠ try to drain</button>}{isFlag && <Help><b>▶ run a trade</b>: the Treasurer executes a real Uniswap swap from its own wallet. <b>⚠ try to drain</b>: it tries to send treasury funds to a non-allowlisted address — the Bloxchain account reverts it on-chain.</Help>}</>}
              {a.role === "guardian" && governor && <><button className="btn danger small" disabled={abusy} onClick={() => tryForbidden("guardian")}>⚠ try to execute un-passed</button><Help>Proves the Governor's rules: the Guardian tries to execute a proposal that never reached quorum — the contract rejects it on-chain.</Help></>}
            </div>
          </div>
        ))}
      </div>
      {amsg && <div className={`result ${amsg.kind}`} style={{ marginTop: 12 }}>{amsg.msg} {amsg.url && <a href={amsg.url} target="_blank">proof ↗</a>}</div>}
      <div className="section-t">agent.stream() — live</div><AgentFeed />
      <div className="section-t">governance · proposals {governor && <a className="mono" style={{ fontSize: 11, color: "var(--neon)" }} href={`https://sepolia.etherscan.io/address/${governor}`} target="_blank">⛓ Governor {short(governor)} ↗</a>}</div>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12, alignItems: "flex-start" }}>
        <div className="muted" style={{ fontSize: 12.5 }}>
          {address
            ? (power === null ? "reading your voting power…" : (<>your voting power: <b style={{ color: "var(--neon)" }}>{power.toLocaleString()} ${p.symbol}</b>{power === 0 && " — grab some from the faucet or DEX to vote"}</>))
            : <>connect your wallet to vote with your ${p.symbol} balance</>}
          {gov?.quorum && <> · quorum <b>{fmt(Number(gov.quorum), 0)}</b></>}
        </div>
        {isOwner && governor && <div className="row"><input placeholder="new proposal title…" value={propT} onChange={(e) => setPropT(e.target.value)} style={{ minWidth: 160 }} /><button className="btn small" disabled={busy} onClick={newProp}>+ propose</button></div>}
      </div>
      {msg && <div className={`result ${msg.kind}`} style={{ marginBottom: 12 }}>{msg.msg} {msg.url && <a href={msg.url} target="_blank">proof ↗</a>}</div>}
      {!governor && <div className="muted" style={{ fontSize: 12.5, marginBottom: 12 }}>deploying this DAO's on-chain governor… refresh in a moment.</div>}
      <div className="grid">{(gov?.proposals || []).map((pr: any) => {
        const forN = Number(pr.for), againstN = Number(pr.against), quorumN = Number(gov?.quorum || 1);
        const qpct = Math.min(100, (forN / quorumN) * 100);
        const analyst = !!(pr.proposer && gov?.agents?.analyst && pr.proposer.toLowerCase() === String(gov.agents.analyst).toLowerCase());
        const closed = pr.state === "executed" || pr.state === "vetoed" || pr.state === "defeated";
        return (
          <div className="card" key={pr.id}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div><b>{pr.title}</b> {analyst ? <span className="chip live" style={{ fontSize: 8 }}>🔎 analyst</span> : <span className="chip graduated" style={{ fontSize: 8 }}>👤 owner</span>}</div>
              <span className={`chip ${pr.state === "executed" || pr.state === "passed" ? "graduated" : "raising"}`}>{pr.state}</span>
            </div>
            <p className="muted" style={{ fontSize: 13, margin: "6px 0" }}>{pr.desc}</p>
            <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>quorum {fmt(forN, 0)} / {fmt(quorumN, 0)} voting power</div>
            <div className="bar"><i style={{ width: qpct + "%" }} /></div>
            <div className="row" style={{ justifyContent: "space-between", marginTop: 8, fontSize: 12 }}>
              <span className="muted">👍 {fmt(forN, 0)} · 👎 {fmt(againstN, 0)}</span>
              <span className="row" style={{ gap: 8 }}>
                {pr.state === "active" && <><button className="ghost" disabled={busy} onClick={() => vote(pr.id, true)}>vote for</button><button className="ghost" disabled={busy} onClick={() => vote(pr.id, false)}>against</button></>}
                {pr.state === "passed" && <button className="btn small" disabled={busy} onClick={() => exec(pr.id)}>🤖 execute</button>}
                {(pr.state === "active" || pr.state === "passed") && canGuardian && <button className="btn danger small" disabled={busy} onClick={() => veto(pr.id)}>🛡️ veto</button>}
                {closed && <span className="muted">closed</span>}
              </span>
            </div>
          </div>
        );
      })}</div>
      {isFlag && <><div className="section-t">treasurer bot — live on-chain trading</div><BotPanel /></>}
      {isFlag && <><div className="section-t">⛓ on-chain enforcement — LIVE (real transactions)</div><OnchainPanel /></>}
      <div className="section-t">how it works</div><Carousel cards={HOW.dao} />
    </>
  );
}

function BotPanel() {
  const [b, setB] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api("/api/bot").then(setB);
  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, []);
  const tick = async () => { setBusy(true); await api("/api/bot/tick", {}); setBusy(false); load(); };
  if (!b) return null;
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div><span style={{ fontFamily: "var(--display)", fontSize: 17 }}>🤖 Treasurer trading bot</span> <span className="muted" style={{ fontSize: 12 }}>— real Uniswap swaps from its own wallet</span></div>
        <button className="btn lime small" disabled={busy} onClick={tick}>▶ run a trade now</button>
      </div>
      <div className="grid c4" style={{ marginTop: 12 }}>
        <div className="kpi"><div className="n">{b.trades}</div><div className="l">trades on-chain</div></div>
        <div className="kpi"><div className="n">${fmt(b.budgetLeft, 0)}</div><div className="l">buyback budget left</div></div>
        <div className="kpi"><div className="n">${Number(b.ema || 0).toFixed(3)}</div><div className="l">reference price</div></div>
        <div className="kpi"><div className="n">{(b.band * 100).toFixed(1)}%</div><div className="l">rebalance band</div></div>
      </div>
      <div className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>Strategy: market-make around the reference, <b style={{ color: "var(--ink)" }}>buyback</b> dips below −{(b.band * 100).toFixed(1)}%, <b style={{ color: "var(--ink)" }}>trim</b> rips above — bounded by the USDC budget the DAO allocates. Every trade is a real on-chain swap.</div>
      {b.lastAction && <div className={`result ${b.lastAction.side === "buy" ? "ok" : "info"}`} style={{ marginTop: 10 }}>last: <b>{b.lastAction.kind}</b> {b.lastAction.side} @ ${Number(b.lastAction.price).toFixed(4)} <a href={b.lastAction.url} target="_blank">proof ↗</a></div>}
      <div className="mono" style={{ fontSize: 11, marginTop: 8 }}><a href={`https://sepolia.etherscan.io/address/${b.wallet}`} target="_blank" style={{ color: "var(--neon)" }}>⛓ bot wallet {short(b.wallet)} ↗</a></div>
    </div>
  );
}

function OnchainPanel() {
  const [s, setS] = useState<any>({});
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => setS(await api("/api/onchain/state"));
  useEffect(() => { load(); }, []);
  const act = async (fn: () => Promise<any>) => { setBusy(true); const r = await fn(); setBusy(false); load(); return r; };
  const pay = () => act(async () => { setRes({ kind: "info", msg: "submitting on-chain…" }); const r = await api("/api/onchain/propose", { amount: "100" }); setRes(r.ok ? { kind: "ok", msg: `✓ ALLOWED → pending #${r.txId}` } : { kind: "bad", msg: "blocked: " + (r.error || "") }); });
  const drain = () => act(async () => { setRes({ kind: "info", msg: "submitting theft attempt…" }); const r = await api("/api/onchain/attempt-drain", {}); setRes({ kind: "bad", msg: r.reverted ? "⛔ BLOCKED ON-CHAIN — treasury refused the drain." : "err: " + (r.error || ""), url: r.url }); });
  const veto = (txId: string) => act(async () => { setRes({ kind: "info", msg: `guardian vetoing #${txId}…` }); const r = await api("/api/onchain/cancel", { txId }); setRes(r.ok ? { kind: "ok", msg: `⏸ VETOED #${txId}`, url: r.url } : { kind: "bad", msg: "✗ " + (r.error || "") }); });
  const pend = s.pending || [];
  return (
    <div className="card">
      <div className="muted">These buttons send real transactions — the rules are enforced by the blockchain, not this app.</div>
      <div className="grid c3" style={{ marginTop: 12 }}>
        <div className="kpi"><div className="n">{s.available ? fmt(s.balance, 0) : "…"}</div><div className="l">on-chain balance (AGT)</div></div>
        <div className="kpi" style={{ gridColumn: "span 2" }}><div className="l" style={{ marginBottom: 6 }}>try it (owner / guardian)</div><div className="row"><button className="btn small" disabled={busy} onClick={pay}>✓ pay approved vendor</button><button className="btn danger small" disabled={busy} onClick={drain}>⚠ attempt a drain</button></div></div>
      </div>
      {res && <div className={`result ${res.kind}`}>{res.msg} {res.url && <a href={res.url} target="_blank">proof ↗</a>}</div>}
      <div style={{ marginTop: 14 }} className="muted">pending payments {pend.length ? `(${pend.length})` : ""}</div>
      <div style={{ marginTop: 6 }}>{pend.length ? pend.map((x: any) => (
        <div className="row" key={x.id} style={{ justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--line)" }}><span className="muted">#{x.id} → {short(x.target)}</span><button className="btn danger small" disabled={busy} onClick={() => veto(x.id)}>veto</button></div>
      )) : <span className="muted">none — click "pay approved vendor".</span>}</div>
      {s.accountUrl && <div className="mono" style={{ marginTop: 10, fontSize: 11 }}><a href={s.accountUrl} target="_blank">treasury on Etherscan ↗</a></div>}
    </div>
  );
}
