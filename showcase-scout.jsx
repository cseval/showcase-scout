import React, { useState, useMemo } from "react";

// ---------- Metrics (as provided) ----------
const POSITION_CATEGORIES = [
  { name: "Footspeed", skills: ["Arm path", "Leg drive", "Stride", "Path efficiency"] },
  { name: "Arm Velo", skills: ["Overall strength", "Follow through", "Arm slot", "Leg drive"] },
  { name: "Hitting for Power", skills: ["Bat path", "Connection", "Load", "Body explosion", "Power ability"] },
  { name: "Hitting for Contact", skills: ["Adjustability", "Contact ability", "Hands", "Head position", "Pitch selection"] },
  { name: "Mental", skills: ["Response to failure", "Clutch performance", "Confidence", "Softball IQ", "Competitiveness"] },
  { name: "Defense", skills: ["Positioning", "Glovework", "Range", "Hands", "Footwork", "Arm strength"] },
];

const PITCHER_CATEGORIES = [
  { name: "Velocity", skills: ["Leg drive", "Core", "Connection"] },
  { name: "Movement", skills: ["Snap", "Overall movement", "Release point"] },
  { name: "Command", skills: ["Mechanical consistency", "Spot ability"] },
  { name: "Mental", skills: ["Response to failure", "Clutch performance", "Confidence", "Softball IQ", "Competitiveness"] },
];

// ---------- Teams attending ----------
const TEAMS = [
  "Carolina Elite - Martens / Maddaluna",
  "Southern Heat National 2k11",
  "TN Mojo Griebe 29/30",
  "Top Gun 14u - Cocuzza",
  "EC Bullets Moore",
  "SOX Fastpitch 14u National JB",
  "Team Long Island Laird",
  "NJ Batbusters Torres",
  "Unity Johnston",
  "Connecticut Charge 14u Gold",
  "Carolina Elite Foster",
  "TN Mojo 2029/2030 - Howard",
  "Thunder National 14U Falciglia",
  "Rise Up 2030",
  "Polar Crush - Bilodeau",
  "Oklahoma Athletics Premier 2030",
];

// ---------- Helpers ----------
const avg = (n) => (n.length ? n.reduce((a, b) => a + b, 0) / n.length : null);
const fmt = (n) => (n == null ? "—" : n.toFixed(2));
const categoriesFor = (type) => (type === "pitcher" ? PITCHER_CATEGORIES : POSITION_CATEGORIES);

function computeScores(type, scores) {
  const catAvgs = categoriesFor(type).map((c) => {
    const vals = c.skills.map((s) => scores[`${c.name}|${s}`]).filter((v) => v != null);
    return { name: c.name, avg: avg(vals), scored: vals.length, total: c.skills.length };
  });
  const composite = avg(catAvgs.filter((c) => c.avg != null).map((c) => c.avg));
  return { catAvgs, composite };
}

const playerLabel = (p) => [p.num ? `#${p.num}` : null, p.name || null].filter(Boolean).join(" ");

// ---------- Styles per Triple Crown UI Style Guide ----------
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@700;800&family=Source+Sans+3:wght@400;600;700&family=JetBrains+Mono:wght@400;700&display=swap');

:root {
  --navy-900:#102B45; --navy-800:#163F63; --navy-700:#21557F; --navy-600:#2E6D9C;
  --gold:#C91F3A; --gold-dim:rgba(201,31,58,0.14);
  --cream:#F5F8FC; --clay:#E7EDF4; --white:#FFFFFF;
  --text-primary:#14324D; --text-secondary:#4D6275; --text-muted:#708396;
  --border:#D6E0EA; --border-strong:#BECBD8;
  --success:#166534; --success-bg:#DCFCE7; --success-text:#14532D;
  --danger:#991B1B; --danger-bg:#FEF2F2; --danger-text:#7F1D1D;
  --info:#075985; --info-bg:#E0F2FE; --info-text:#0C4A6E;
  --radius-sm:4px; --radius:7px; --radius-lg:12px;
  --shadow-sm:0 1px 3px rgba(14,23,32,0.07),0 1px 2px rgba(14,23,32,0.04);
  --shadow-md:0 4px 10px rgba(14,23,32,0.09),0 2px 4px rgba(14,23,32,0.05);
  --font-display:'Plus Jakarta Sans',sans-serif;
  --font-body:'Source Sans 3',sans-serif;
  --font-mono:'JetBrains Mono',monospace;
}
.tcs-app {
  min-height:100vh; font-family:var(--font-body); color:var(--text-primary);
  background:
    radial-gradient(circle at top left, rgba(201,31,58,0.10), transparent 26%),
    radial-gradient(circle at top right, rgba(22,63,99,0.12), transparent 30%),
    linear-gradient(180deg,#F8FBFF 0%,#F1F6FB 100%);
  padding-bottom:40px;
}
.tcs-shell { max-width:560px; margin:0 auto; padding:0 16px; }

/* App bar (mobile stand-in for the sidebar brand block) */
.appbar {
  background:linear-gradient(180deg,var(--navy-900),var(--navy-800));
  border-bottom:2px solid var(--gold);
  padding:14px 16px; display:flex; align-items:center; gap:12px;
  position:sticky; top:0; z-index:20;
}
.appbar .logo {
  background:var(--white); border-radius:14px; width:44px; height:44px; flex-shrink:0;
  display:flex; align-items:center; justify-content:center;
  font-family:var(--font-display); font-weight:800; font-size:13px; color:var(--navy-800);
}
.appbar .title { font-family:var(--font-display); font-weight:800; font-size:18px; color:var(--white); line-height:1.15; }
.appbar .event { font-family:var(--font-mono); font-size:10px; color:var(--gold); letter-spacing:0.08em; text-transform:uppercase; }
.appbar .back {
  background:none; border:1px solid rgba(255,255,255,0.35); color:var(--white);
  border-radius:var(--radius); width:34px; height:34px; font-size:18px; cursor:pointer; flex-shrink:0;
}
.appbar .spacer { flex:1; }

.page-header { display:flex; justify-content:space-between; align-items:center; margin:24px 0 16px; gap:12px; }
.page-header h1 { font-family:var(--font-display); font-size:26px; font-weight:700; letter-spacing:-0.03em; color:var(--navy-800); margin:0; }
.page-sub { font-size:14px; color:var(--text-secondary); margin:-10px 0 16px; }

.card {
  background:var(--white); border:1px solid var(--border); border-radius:var(--radius-lg);
  box-shadow:var(--shadow-sm); padding:16px; margin-bottom:16px; backdrop-filter:blur(3px);
}
.card h2 { font-family:var(--font-display); font-size:18px; font-weight:700; letter-spacing:-0.01em; color:var(--navy-800); margin:0 0 12px; }

.btn {
  font-family:var(--font-body); font-size:13px; font-weight:700; letter-spacing:0.01em;
  padding:8px 16px; border-radius:var(--radius); cursor:pointer; transition:all 0.15s;
  border:1px solid transparent;
}
.btn:disabled { opacity:0.45; cursor:default; }
.btn-primary { background:var(--navy-800); color:var(--white); border-color:var(--navy-800); }
.btn-primary:hover:not(:disabled) { background:var(--navy-700); }
.btn-secondary { background:var(--white); color:var(--text-secondary); border-color:var(--border-strong); }
.btn-secondary:hover { background:var(--cream); }
.btn-danger { background:var(--danger-bg); color:var(--danger-text); border-color:var(--danger); }
.btn-sm { padding:5px 10px; font-size:12px; }
.btn-block { width:100%; padding:12px 16px; font-size:14px; }
.btn:focus-visible, .team-row:focus-visible, .score-btn:focus-visible { outline:3px solid var(--navy-600); outline-offset:2px; }

.badge { display:inline-block; font-size:11px; font-weight:700; letter-spacing:0.01em; padding:2px 8px; border-radius:var(--radius-sm); }
.badge-info { background:var(--info-bg); color:var(--info-text); }
.badge-danger { background:var(--danger-bg); color:var(--danger-text); }
.badge-success { background:var(--success-bg); color:var(--success-text); }
.pill { display:inline-block; background:rgba(22,63,99,0.10); color:var(--navy-800); font-size:11px; font-weight:700; padding:3px 10px; border-radius:999px; }

.form-group { margin-bottom:12px; }
.form-group label { display:block; font-size:12px; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.04em; margin-bottom:5px; }
.form-group input, .form-group textarea, .filters input {
  width:100%; box-sizing:border-box; font-family:var(--font-body); font-size:14px; color:var(--text-primary);
  border:1px solid var(--border); border-radius:var(--radius); padding:9px 11px; background:var(--white);
}
.form-group input:hover, .filters input:hover { background:var(--cream); }
.form-group input:focus, .form-group textarea:focus, .filters input:focus {
  outline:none; border-color:var(--navy-600); box-shadow:0 0 0 3px rgba(37,53,88,0.12); background:var(--white);
}
.form-hint { font-size:12px; color:var(--text-muted); margin-top:4px; }
.filters { margin-bottom:14px; }

.team-row {
  width:100%; text-align:left; display:flex; align-items:center; gap:10px;
  background:var(--white); border:1px solid var(--border); border-radius:var(--radius);
  padding:12px 14px; margin-bottom:8px; cursor:pointer; transition:all 0.15s;
  font-family:var(--font-body); font-size:14px; font-weight:600; color:var(--text-primary);
}
.team-row:hover { background:var(--clay); }
.team-row .chev { margin-left:auto; color:var(--text-muted); }

.player-row {
  width:100%; text-align:left; display:flex; align-items:center; gap:10px;
  background:var(--white); border:1px solid var(--border); border-radius:var(--radius);
  padding:11px 14px; margin-bottom:8px; cursor:pointer; transition:all 0.15s;
}
.player-row:hover { background:var(--clay); }
.player-row .pnum { font-family:var(--font-mono); font-weight:700; font-size:15px; color:var(--navy-800); min-width:42px; }
.player-row .pname { flex:1; font-size:14px; font-weight:600; }
.player-row .pname em { color:var(--text-muted); font-weight:400; }

.type-toggle { display:flex; gap:8px; }
.type-toggle button {
  flex:1; padding:9px; border-radius:var(--radius); font-family:var(--font-body); font-size:13px; font-weight:700;
  border:1px solid var(--border-strong); background:var(--white); color:var(--text-secondary); cursor:pointer; transition:all 0.15s;
}
.type-toggle button.active { background:var(--navy-800); border-color:var(--navy-800); color:var(--white); }

.stat-card {
  background:var(--white); border:1px solid var(--border); border-top:3px solid var(--navy-600);
  border-radius:var(--radius-lg); box-shadow:var(--shadow-sm); padding:12px 16px; text-align:center;
}
.stat-card h3 { font-size:12px; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.04em; margin:0 0 2px; }
.stat-card .value { font-family:var(--font-display); font-size:40px; font-weight:700; letter-spacing:-0.01em; color:var(--navy-800); line-height:1.05; }

.cat-head { display:flex; justify-content:space-between; align-items:baseline; margin-bottom:10px; }
.cat-head .avg { font-family:var(--font-mono); font-size:14px; font-weight:700; color:var(--navy-800); }
.cat-head .count { font-family:var(--font-mono); font-size:11px; color:var(--text-muted); font-weight:400; }
.skill-row { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 0; border-bottom:1px solid var(--border); }
.skill-row:last-child { border-bottom:none; }
.skill-row .sname { font-size:14px; flex:1; }
.score-btns { display:flex; gap:5px; }
.score-btn {
  width:36px; height:36px; border-radius:var(--radius); cursor:pointer; transition:all 0.15s;
  border:1px solid var(--border-strong); background:var(--white);
  font-family:var(--font-mono); font-size:14px; font-weight:700; color:var(--text-secondary);
}
.score-btn:hover { background:var(--cream); }
.score-btn.active { background:var(--navy-800); border-color:var(--navy-800); color:var(--white); }

.sticky-actions {
  position:sticky; bottom:0; padding:12px 0 16px; margin-top:8px;
  background:linear-gradient(180deg, rgba(241,246,251,0), #F1F6FB 40%);
}

.table-container { overflow-x:auto; }
table { width:100%; border-collapse:collapse; }
th { background:var(--cream); font-size:12px; font-weight:700; letter-spacing:0.01em; color:var(--text-muted); text-align:left; padding:8px 10px; border-bottom:2px solid var(--border); text-transform:uppercase; }
td { font-size:14px; padding:9px 10px; border-bottom:1px solid var(--border); }
tr:last-child td { border-bottom:none; }
td.mono { font-family:var(--font-mono); font-weight:700; color:var(--navy-800); }

.empty-state { text-align:center; padding:48px 20px; color:var(--text-muted); font-size:14px; }
.status-note { border-radius:var(--radius); padding:10px 14px; font-size:13px; font-weight:600; margin-bottom:12px; }
.status-note-success { background:var(--success-bg); color:var(--success-text); border:1px solid var(--success); }

.dashboard-actions { display:flex; gap:8px; }
`;

// ---------- Components ----------
function ScoreButtons({ value, onChange }) {
  return (
    <div className="score-btns">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          className={`score-btn${value === n ? " active" : ""}`}
          onClick={() => onChange(value === n ? null : n)}
          aria-pressed={value === n}
          aria-label={`Score ${n}`}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

function AppBar({ sub, onBack, right }) {
  return (
    <div className="appbar">
      {onBack && <button className="back" onClick={onBack} aria-label="Back">‹</button>}
      <div className="logo">TCS</div>
      <div>
        <div className="title">Showcase Scout</div>
        <div className="event">{sub || "Coach Evaluation · 2026"}</div>
      </div>
      <div className="spacer" />
      {right}
    </div>
  );
}

// ---------- Main ----------
export default function ShowcaseScout() {
  const [screen, setScreen] = useState("teams"); // teams | roster | score | director
  const [team, setTeam] = useState(null);
  const [players, setPlayers] = useState({}); // team -> [{num, name, type}]
  const [player, setPlayer] = useState(null);
  const [scores, setScores] = useState({});
  const [notes, setNotes] = useState("");
  const [evals, setEvals] = useState([]);
  const [search, setSearch] = useState("");
  const [newNum, setNewNum] = useState("");
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState("position");
  const [toast, setToast] = useState("");

  const teamPlayers = players[team] || [];
  const filteredTeams = TEAMS.filter((t) => t.toLowerCase().includes(search.toLowerCase()));
  const canAdd = newNum.trim() !== "" || newName.trim() !== "";

  const openScore = (p) => { setPlayer(p); setScores({}); setNotes(""); setScreen("score"); };

  const addPlayer = () => {
    if (!canAdd) return;
    const p = { num: newNum.trim(), name: newName.trim(), type: newType };
    setPlayers((prev) => ({ ...prev, [team]: [...(prev[team] || []), p] }));
    setNewNum(""); setNewName(""); setNewType("position");
    openScore(p);
  };

  const submitEval = () => {
    const { catAvgs, composite } = computeScores(player.type, scores);
    setEvals((prev) => [...prev, {
      id: Date.now(), team, player, scores: { ...scores }, catAvgs, composite, notes,
      coach: "Coach (you)", ts: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
    }]);
    setToast(`Evaluation saved for ${playerLabel(player)}`);
    setTimeout(() => setToast(""), 2500);
    setScreen("roster");
  };

  const rollup = useMemo(() => {
    const map = {};
    evals.forEach((e) => {
      const key = `${e.team}|${e.player.num}|${e.player.name}`;
      if (!map[key]) map[key] = { team: e.team, player: e.player, comps: [], count: 0 };
      if (e.composite != null) map[key].comps.push(e.composite);
      map[key].count += 1;
    });
    return Object.values(map)
      .map((r) => ({ ...r, avgComp: avg(r.comps) }))
      .sort((a, b) => (b.avgComp ?? 0) - (a.avgComp ?? 0));
  }, [evals]);

  const exportCSV = () => {
    const rows = [["Team", "Number", "Name", "Type", "Category", "Skill", "Score", "Notes", "Coach", "Time"]];
    evals.forEach((e) => {
      Object.entries(e.scores).forEach(([k, v]) => {
        if (v == null) return;
        const [cat, skill] = k.split("|");
        rows.push([e.team, e.player.num, e.player.name, e.player.type, cat, skill, v, e.notes.replace(/\n/g, " "), e.coach, e.ts]);
      });
    });
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "showcase-evaluations.csv";
    a.click();
  };

  const live = player ? computeScores(player.type, scores) : null;

  return (
    <div className="tcs-app">
      <style>{CSS}</style>

      {/* ---------- TEAMS ---------- */}
      {screen === "teams" && (
        <>
          <AppBar
            right={
              <button className="btn btn-secondary btn-sm" onClick={() => setScreen("director")}>
                Director{evals.length > 0 ? ` (${evals.length})` : ""}
              </button>
            }
          />
          <div className="tcs-shell">
            <div className="page-header"><h1>Select a team</h1></div>
            <div className="page-sub">Tap the team you're watching, then add players as you evaluate them.</div>
            <div className="filters">
              <input placeholder="Search teams…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            {filteredTeams.map((t) => (
              <button key={t} className="team-row" onClick={() => { setTeam(t); setScreen("roster"); }}>
                {t}
                {(players[t] || []).length > 0 && <span className="pill">{players[t].length} player{players[t].length > 1 ? "s" : ""}</span>}
                <span className="chev">›</span>
              </button>
            ))}
            {filteredTeams.length === 0 && <div className="empty-state">No teams match "{search}".</div>}
          </div>
        </>
      )}

      {/* ---------- ROSTER / ADD PLAYER ---------- */}
      {screen === "roster" && (
        <>
          <AppBar sub={team} onBack={() => setScreen("teams")} />
          <div className="tcs-shell">
            {toast && <div className="status-note status-note-success" style={{ marginTop: 16 }}>{toast}</div>}
            <div className="page-header"><h1>Add a player</h1></div>
            <div className="card">
              <div style={{ display: "flex", gap: 10 }}>
                <div className="form-group" style={{ width: 90 }}>
                  <label>Number</label>
                  <input value={newNum} onChange={(e) => setNewNum(e.target.value)} placeholder="—" inputMode="numeric" />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Name</label>
                  <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="If known" />
                </div>
              </div>
              <div className="form-hint" style={{ marginTop: -6, marginBottom: 12 }}>
                Enter a jersey number or a name — at least one is required.
              </div>
              <div className="form-group">
                <label>Player type</label>
                <div className="type-toggle">
                  <button className={newType === "position" ? "active" : ""} onClick={() => setNewType("position")}>Position player</button>
                  <button className={newType === "pitcher" ? "active" : ""} onClick={() => setNewType("pitcher")}>Pitcher</button>
                </div>
              </div>
              <button className="btn btn-primary btn-block" disabled={!canAdd} onClick={addPlayer}>
                Add player & start scoring
              </button>
            </div>

            {teamPlayers.length > 0 && (
              <div className="card">
                <h2>Players entered</h2>
                {teamPlayers.map((p, i) => {
                  const done = evals.filter((e) => e.team === team && e.player.num === p.num && e.player.name === p.name).length;
                  return (
                    <button key={i} className="player-row" onClick={() => openScore(p)}>
                      <span className="pnum">{p.num ? `#${p.num}` : "—"}</span>
                      <span className="pname">{p.name || <em>Name unknown</em>}</span>
                      <span className={`badge ${p.type === "pitcher" ? "badge-danger" : "badge-info"}`}>
                        {p.type === "pitcher" ? "Pitcher" : "Position"}
                      </span>
                      {done > 0 && <span className="badge badge-success">{done} eval{done > 1 ? "s" : ""}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* ---------- SCORING ---------- */}
      {screen === "score" && player && (
        <>
          <AppBar sub={team} onBack={() => setScreen("roster")} />
          <div className="tcs-shell">
            <div className="page-header">
              <h1>{playerLabel(player) || "Player"}</h1>
              <span className={`badge ${player.type === "pitcher" ? "badge-danger" : "badge-info"}`}>
                {player.type === "pitcher" ? "Pitcher" : "Position"}
              </span>
            </div>
            <div className="stat-card" style={{ marginBottom: 16 }}>
              <h3>Composite score</h3>
              <div className="value">{fmt(live?.composite)}</div>
            </div>

            {categoriesFor(player.type).map((cat) => {
              const ca = live.catAvgs.find((c) => c.name === cat.name);
              return (
                <div className="card" key={cat.name}>
                  <div className="cat-head">
                    <h2 style={{ margin: 0 }}>{cat.name}</h2>
                    <span className="avg">{fmt(ca?.avg)} <span className="count">{ca?.scored}/{ca?.total}</span></span>
                  </div>
                  {cat.skills.map((skill) => {
                    const key = `${cat.name}|${skill}`;
                    return (
                      <div className="skill-row" key={skill}>
                        <span className="sname">{skill}</span>
                        <ScoreButtons value={scores[key] ?? null} onChange={(v) => setScores((s) => ({ ...s, [key]: v }))} />
                      </div>
                    );
                  })}
                </div>
              );
            })}

            <div className="card">
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Notes for the event director</label>
                <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. plus arm from the hole, projectable frame…" />
              </div>
            </div>

            <div className="sticky-actions">
              <button className="btn btn-primary btn-block" disabled={live?.composite == null} onClick={submitEval}>
                Save evaluation
              </button>
            </div>
          </div>
        </>
      )}

      {/* ---------- DIRECTOR ---------- */}
      {screen === "director" && (
        <>
          <AppBar sub="Event Director" onBack={() => setScreen("teams")} />
          <div className="tcs-shell">
            <div className="page-header">
              <h1>Showcase selection</h1>
              <div className="dashboard-actions">
                <button className="btn btn-primary btn-sm" disabled={evals.length === 0} onClick={exportCSV}>Export CSV</button>
              </div>
            </div>
            <div className="page-sub">{evals.length} evaluation{evals.length === 1 ? "" : "s"} submitted · ranked by average composite across all coaches</div>
            {rollup.length === 0 ? (
              <div className="card"><div className="empty-state">No evaluations yet. Coach scores will roll up here for showcase-game selection.</div></div>
            ) : (
              <div className="card">
                <div className="table-container">
                  <table>
                    <thead>
                      <tr><th>Rank</th><th>Player</th><th>Team</th><th>Type</th><th>Evals</th><th>Comp</th></tr>
                    </thead>
                    <tbody>
                      {rollup.map((r, i) => (
                        <tr key={i}>
                          <td className="mono">{i + 1}</td>
                          <td style={{ fontWeight: 600 }}>{playerLabel(r.player)}</td>
                          <td style={{ fontSize: 13, color: "var(--text-secondary)" }}>{r.team}</td>
                          <td><span className={`badge ${r.player.type === "pitcher" ? "badge-danger" : "badge-info"}`}>{r.player.type === "pitcher" ? "P" : "Pos"}</span></td>
                          <td className="mono">{r.count}</td>
                          <td className="mono">{fmt(r.avgComp)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
