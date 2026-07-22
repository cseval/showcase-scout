"use client";

import { collection, onSnapshot } from "firebase/firestore";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import AppBar from "@/components/AppBar";
import { RequireAuth } from "@/components/AuthProvider";
import StatCard from "@/components/StatCard";
import { db, eventPath } from "@/lib/firebase";
import { fmt80 } from "@/lib/scoring";
import type { Evaluation } from "@/lib/types";

const PIN_KEY = "directorPin";

const mean = (nums: number[]): number =>
  nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;

// Sample standard deviation (n-1). Undefined for <2 points.
const stdev = (nums: number[]): number | null => {
  if (nums.length < 2) return null;
  const m = mean(nums);
  const v = nums.reduce((s, x) => s + (x - m) ** 2, 0) / (nums.length - 1);
  return Math.sqrt(v);
};

const signed = (n: number, digits = 1): string =>
  `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(digits)}`;

type CoachRow = {
  coachId: string;
  name: string;
  college: string;
  count: number;
  mean: number;
  sd: number | null;
  min: number;
  max: number;
  shared: number; // this coach's evals on players also scored by another coach
  rawBias: number; // coachMean − field mean (conflates harshness + who they saw)
  leniency: number; // model coach effect: harshness with assignment removed
  spreadRatio: number | null; // fieldSD / coachSD (>1 = coach compresses the scale)
};

/**
 * Two-way additive fit  y_ij = μ + player_i + coach_j + noise  by alternating
 * means (ANOVA / Gabriel iteration). The coach effect is each coach's leniency
 * with the *assignment* removed: it uses players scored by more than one coach
 * to tell "this coach is generous" apart from "this coach happened to see
 * stronger players". Coach effects are centred to a count-weighted mean of 0,
 * so each is a deviation from the average coach on the 20–80 grade scale.
 */
function fitCoachEffects(evals: Evaluation[]): {
  grand: number;
  fieldSd: number | null;
  coachEffect: Map<string, number>;
} {
  const rows = evals.map((e) => ({
    y: e.composite,
    p: `${e.playerId}_${e.playerType}`,
    c: e.coachId,
  }));
  const grand = mean(rows.map((r) => r.y));
  const fieldSd = stdev(rows.map((r) => r.y));

  const byPlayer = new Map<string, typeof rows>();
  const byCoach = new Map<string, typeof rows>();
  for (const r of rows) {
    (byPlayer.get(r.p) ?? byPlayer.set(r.p, []).get(r.p)!).push(r);
    (byCoach.get(r.c) ?? byCoach.set(r.c, []).get(r.c)!).push(r);
  }

  const pEff = new Map<string, number>([...byPlayer.keys()].map((k) => [k, 0]));
  const cEff = new Map<string, number>([...byCoach.keys()].map((k) => [k, 0]));

  for (let iter = 0; iter < 500; iter++) {
    let maxDelta = 0;
    for (const [p, rs] of byPlayer) {
      const v = mean(rs.map((r) => r.y - grand - (cEff.get(r.c) ?? 0)));
      maxDelta = Math.max(maxDelta, Math.abs(v - (pEff.get(p) ?? 0)));
      pEff.set(p, v);
    }
    for (const [c, rs] of byCoach) {
      cEff.set(c, mean(rs.map((r) => r.y - grand - (pEff.get(r.p) ?? 0))));
    }
    if (maxDelta < 1e-7) break;
  }

  // Centre coach effects to a count-weighted mean of zero.
  const wMean =
    rows.reduce((s, r) => s + (cEff.get(r.c) ?? 0), 0) / (rows.length || 1);
  for (const [c, v] of cEff) cEff.set(c, v - wMean);

  return { grand, fieldSd, coachEffect: cEff };
}

function buildCoachRows(evals: Evaluation[]): CoachRow[] {
  if (evals.length === 0) return [];

  // Which player+rubric units were scored by more than one distinct coach?
  const coachesPerPlayer = new Map<string, Set<string>>();
  for (const e of evals) {
    const key = `${e.playerId}_${e.playerType}`;
    (coachesPerPlayer.get(key) ?? coachesPerPlayer.set(key, new Set()).get(key)!).add(
      e.coachId
    );
  }

  const { grand, fieldSd, coachEffect } = fitCoachEffects(evals);

  type Acc = {
    name: string;
    college: string;
    comps: number[];
    shared: number;
  };
  const byCoach = new Map<string, Acc>();
  for (const e of evals) {
    const acc =
      byCoach.get(e.coachId) ??
      byCoach.set(e.coachId, { name: "", college: "", comps: [], shared: 0 }).get(
        e.coachId
      )!;
    // Latest wins for the display name/college.
    acc.name = e.coachName || acc.name;
    acc.college = e.coachCollege || acc.college;
    acc.comps.push(e.composite);
    const key = `${e.playerId}_${e.playerType}`;
    if ((coachesPerPlayer.get(key)?.size ?? 0) > 1) acc.shared += 1;
  }

  return [...byCoach.entries()]
    .map(([coachId, a]) => {
      const m = mean(a.comps);
      const sd = stdev(a.comps);
      return {
        coachId,
        name: a.name || "(unnamed)",
        college: a.college || "—",
        count: a.comps.length,
        mean: m,
        sd,
        min: Math.min(...a.comps),
        max: Math.max(...a.comps),
        shared: a.shared,
        rawBias: m - grand,
        leniency: coachEffect.get(coachId) ?? 0,
        spreadRatio: sd && sd > 0 && fieldSd ? fieldSd / sd : null,
      };
    })
    .sort((x, y) => y.leniency - x.leniency); // most generous first
}

function CoachesScreen() {
  const router = useRouter();
  const [evals, setEvals] = useState<Evaluation[]>([]);

  useEffect(() => {
    return onSnapshot(collection(db, eventPath("evaluations")), (snap) => {
      setEvals(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Evaluation));
    });
  }, []);

  // Voided evaluations are excluded from every calibration statistic.
  const activeEvals = useMemo(() => evals.filter((e) => e.voided !== true), [evals]);

  const rows = useMemo(() => buildCoachRows(activeEvals), [activeEvals]);

  const sharedPlayers = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const e of activeEvals) {
      const key = `${e.playerId}_${e.playerType}`;
      (m.get(key) ?? m.set(key, new Set()).get(key)!).add(e.coachId);
    }
    return [...m.values()].filter((s) => s.size > 1).length;
  }, [activeEvals]);

  const grand = useMemo(
    () => (activeEvals.length ? mean(activeEvals.map((e) => e.composite)) : 0),
    [activeEvals]
  );

  return (
    <>
      <AppBar sub="Event Director" onBack={() => router.push("/director")} />
      <div className="tcs-shell tcs-shell-wide">
        <div className="page-header">
          <h1>Coach calibration</h1>
        </div>
        <div className="page-sub">
          How each coach&apos;s grades compare, and how harsh or generous they are
          once you account for which players they actually scored. Diagnostic only —
          this does not change any rankings or stored grades.
        </div>

        {activeEvals.length === 0 ? (
          <div className="card">
            <div className="empty-state">
              No evaluations yet — coach calibration fills in as coaches score.
            </div>
          </div>
        ) : (
          <>
            <div className="stats-grid">
              <StatCard label="Coaches" value={rows.length} />
              <StatCard label="Field avg grade" value={fmt80(grand)} />
              <StatCard label="Shared players" value={sharedPlayers} />
            </div>

            {/* Desktop: full table */}
            <div className="card desktop-only">
              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Coach</th>
                      <th>College</th>
                      <th>Evals</th>
                      <th>Shared</th>
                      <th>Mean</th>
                      <th>SD</th>
                      <th>Range</th>
                      <th>Raw bias</th>
                      <th>Leniency</th>
                      <th>Suggested offset</th>
                      <th>Spread ×</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.coachId}>
                        <td style={{ fontWeight: 600 }}>{r.name}</td>
                        <td style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                          {r.college}
                        </td>
                        <td className="mono">{r.count}</td>
                        <td className="mono">{r.shared}</td>
                        <td className="mono">{fmt80(r.mean)}</td>
                        <td className="mono">{r.sd == null ? "—" : r.sd.toFixed(1)}</td>
                        <td className="mono">
                          {fmt80(r.min)}–{fmt80(r.max)}
                        </td>
                        <td className="mono">{signed(r.rawBias)}</td>
                        <td className="mono" style={{ fontWeight: 600 }}>
                          {signed(r.leniency)}
                        </td>
                        <td className="mono">{signed(-r.leniency)}</td>
                        <td className="mono">
                          {r.spreadRatio == null ? "—" : `${r.spreadRatio.toFixed(2)}×`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Phones: stacked cards */}
            <div className="mobile-only">
              {rows.map((r) => (
                <div className="rank-card" key={r.coachId}>
                  <div className="rc-top">
                    <span className="rc-player">{r.name}</span>
                    <span className="rc-comp">{signed(r.leniency)}</span>
                  </div>
                  <div className="rc-meta">
                    <span>{r.college}</span>
                    <span>
                      {r.count} eval{r.count === 1 ? "" : "s"} · {r.shared} shared
                    </span>
                  </div>
                  <div className="rc-meta">
                    <span>
                      mean {fmt80(r.mean)} · SD {r.sd == null ? "—" : r.sd.toFixed(1)}
                    </span>
                    <span>
                      range {fmt80(r.min)}–{fmt80(r.max)}
                    </span>
                  </div>
                  <div className="rc-meta">
                    <span>raw bias {signed(r.rawBias)}</span>
                    <span>suggested offset {signed(-r.leniency)}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="card" style={{ marginTop: 16 }}>
              <h2 style={{ marginTop: 0, fontSize: 16 }}>How to read this</h2>
              <div className="help-item">
                <strong>Mean · SD · Range</strong>
                This coach&apos;s grades (20–80 scale). SD and range show whether they
                use the whole scale or bunch scores together. SD needs 2+ evals.
              </div>
              <div className="help-item">
                <strong>Raw bias</strong>
                Coach&apos;s mean minus the field mean. Careful: this mixes two things
                — being harsh/generous, and happening to score stronger or weaker
                players.
              </div>
              <div className="help-item">
                <strong>Leniency</strong>
                The one to trust. A model splits every grade into a player effect and
                a coach effect using players scored by more than one coach; this is
                the coach effect. Positive = generous, negative = harsh, after
                removing who they scored. When leniency and raw bias disagree, the gap
                is the &ldquo;who they saw&rdquo; effect.
              </div>
              <div className="help-item">
                <strong>Suggested offset</strong>
                Add this to the coach&apos;s grades to put everyone on a common
                footing (it&apos;s just −leniency). Applied everywhere it cancels out,
                so the field average is unchanged.
              </div>
              <div className="help-item">
                <strong>Spread ×</strong>
                Field SD ÷ coach SD. Above 1 means the coach compresses the scale
                (everyone looks similar); below 1 means they spread scores wider than
                the field. Correcting spread as well as offset is fuller normalization
                but leans harder on each coach having seen a representative sample —
                treat it as a flag, not a formula.
              </div>
              <div className="help-item" style={{ color: "var(--text-secondary)" }}>
                Leniency is only well-pinned-down where coaches share players (see the
                Shared column and the {sharedPlayers} shared players up top). A coach
                with few shared players has a rougher estimate.
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}

export default function CoachesPage() {
  const router = useRouter();
  const [ok, setOk] = useState<boolean | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      const pin = sessionStorage.getItem(PIN_KEY);
      if (!pin) router.replace("/director");
      else setOk(true);
    });
  }, [router]);

  if (!ok) return <div className="loading">Loading…</div>;

  return (
    <RequireAuth>
      <CoachesScreen />
    </RequireAuth>
  );
}
