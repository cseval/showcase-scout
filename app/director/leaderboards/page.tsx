"use client";

import { collection, onSnapshot } from "firebase/firestore";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { RequireAuth } from "@/components/AuthProvider";
import { db, eventPath } from "@/lib/firebase";
import { fiveToSlider, fmt80, playerLabel } from "@/lib/scoring";
import type { Evaluation } from "@/lib/types";

const PIN_KEY = "directorPin";

type BoardRow = {
  key: string;
  label: string;
  team: string;
  value: string;
  sort: number;
};

type Board = {
  title: string;
  subtitle: string;
  rows: BoardRow[];
};

const mean = (nums: number[]): number | null =>
  nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;

// Slider categories display on the 1-10 scale coaches enter (stored 1-5).
const fmt10 = (v: number | null): string => (v == null ? "—" : fiveToSlider(v).toFixed(1));

function buildBoards(evals: Evaluation[]): Board[] {
  // Aggregate per player+rubric.
  type Agg = {
    latest: Evaluation;
    composites: number[];
    catSums: Record<string, { sum: number; n: number }>;
    highMphs: number[];
  };
  const byKey: Record<string, Agg> = {};
  for (const e of evals) {
    if (e.voided === true) continue; // voided evals never reach the leaderboards
    const key = `${e.playerId}_${e.playerType}`;
    const agg = (byKey[key] ??= { latest: e, composites: [], catSums: {}, highMphs: [] });
    agg.latest = e;
    agg.composites.push(e.composite);
    for (const [cat, avg] of Object.entries(e.categoryAverages ?? {})) {
      const s = (agg.catSums[cat] ??= { sum: 0, n: 0 });
      s.sum += avg;
      s.n += 1;
    }
    if (e.velocity?.highMph != null) agg.highMphs.push(e.velocity.highMph);
  }

  const entries = Object.entries(byKey).map(([key, agg]) => ({
    key,
    type: agg.latest.playerType,
    label: playerLabel({ jerseyNumber: agg.latest.playerNumber, name: agg.latest.playerName }) || "—",
    team: agg.latest.teamName,
    avgComposite: mean(agg.composites),
    catAvg: (cat: string) => {
      const s = agg.catSums[cat];
      return s ? s.sum / s.n : null;
    },
    avgHighMph: mean(agg.highMphs),
  }));

  const top10 = (
    rows: { key: string; label: string; team: string; value: string; sort: number | null }[]
  ): BoardRow[] =>
    rows
      .filter((r): r is BoardRow => r.sort != null)
      .sort((a, b) => b.sort - a.sort)
      .slice(0, 10);

  const pitchers = entries.filter((e) => e.type === "pitcher");
  const hitters = entries.filter((e) => e.type === "position");

  // Rendered row-major into a two-column grid:
  //   Overall Hitting | Overall Pitcher
  //   Hitting Power   | Pitching Velo
  //   Hitting Contact | Pitching Movement
  return [
    {
      title: "Overall Hitting",
      subtitle: "Scout grade (20–80)",
      rows: top10(
        hitters.map((h) => ({
          key: h.key, label: h.label, team: h.team,
          value: fmt80(h.avgComposite),
          sort: h.avgComposite,
        }))
      ),
    },
    {
      title: "Overall Pitcher",
      subtitle: "Scout grade (20–80)",
      rows: top10(
        pitchers.map((p) => ({
          key: p.key, label: p.label, team: p.team,
          value: fmt80(p.avgComposite),
          sort: p.avgComposite,
        }))
      ),
    },
    {
      title: "Hitting Power",
      subtitle: "Average power score (1–10)",
      rows: top10(
        hitters.map((h) => ({
          key: h.key, label: h.label, team: h.team,
          value: fmt10(h.catAvg("Hitting for Power")),
          sort: h.catAvg("Hitting for Power"),
        }))
      ),
    },
    {
      title: "Pitching Velo",
      subtitle: "Average fastball / rise (mph)",
      rows: top10(
        pitchers.map((p) => ({
          key: p.key, label: p.label, team: p.team,
          value: p.avgHighMph != null ? `${p.avgHighMph.toFixed(1)} mph` : "",
          sort: p.avgHighMph,
        }))
      ),
    },
    {
      title: "Hitting Contact",
      subtitle: "Average contact score (1–10)",
      rows: top10(
        hitters.map((h) => ({
          key: h.key, label: h.label, team: h.team,
          value: fmt10(h.catAvg("Hitting for Contact")),
          sort: h.catAvg("Hitting for Contact"),
        }))
      ),
    },
    {
      title: "Pitching Movement",
      subtitle: "Average movement score (1–10)",
      rows: top10(
        pitchers.map((p) => ({
          key: p.key, label: p.label, team: p.team,
          value: fmt10(p.catAvg("Movement")),
          sort: p.catAvg("Movement"),
        }))
      ),
    },
  ];
}

function LeaderboardsScreen() {
  const router = useRouter();
  const [evals, setEvals] = useState<Evaluation[]>([]);
  const [generated, setGenerated] = useState("");

  useEffect(() => {
    queueMicrotask(() =>
      setGenerated(
        new Date().toLocaleString("en-US", {
          timeZone: "America/Denver",
          month: "short", day: "numeric", year: "numeric",
          hour: "numeric", minute: "2-digit",
        })
      )
    );
    return onSnapshot(collection(db, eventPath("evaluations")), (snap) => {
      setEvals(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Evaluation));
    });
  }, []);

  const boards = useMemo(() => buildBoards(evals), [evals]);

  return (
    <div className="report">
      <div className="report-toolbar no-print">
        <button className="btn btn-secondary btn-sm" onClick={() => router.push("/director")}>
          ‹ Back to dashboard
        </button>
        <button className="btn btn-primary btn-sm" onClick={() => window.print()}>
          Print / Save PDF
        </button>
      </div>

      <div className="report-header">
        <Image src="/summer-nationals.png" alt="Summer Nationals Myrtle Beach" width={84} height={84} />
        <div className="report-title">
          <h1>East Coast Summer Nationals</h1>
          <div className="report-sub">14U Early Identifier · Top 10 Leaderboards</div>
          <div className="report-generated">Generated {generated}</div>
        </div>
        <Image src="/tc-logo.png" alt="Triple Crown Sports" width={80} height={65} />
      </div>

      {evals.length === 0 ? (
        <div className="empty-state">No evaluations yet — leaderboards fill in as coaches score.</div>
      ) : (
        <div className="board-grid">
          {boards.map((board) => (
            <div className="board" key={board.title}>
              <div className="board-head">
                <h2>{board.title}</h2>
                <span className="board-sub">{board.subtitle}</span>
              </div>
              {board.rows.length === 0 ? (
                <div className="board-empty">No data yet</div>
              ) : (
                <table>
                  <tbody>
                    {board.rows.map((row, i) => (
                      <tr key={row.key}>
                        <td className="b-rank">{i + 1}</td>
                        <td className="b-player">
                          {row.label}
                          <span className="b-team">{row.team}</span>
                        </td>
                        <td className="b-value">{row.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))}
        </div>
      )}
      {evals.length > 0 && (
        <div className="report-footnote">
          Overall grades use the 20–80 scouting scale, converted from weighted 1–5
          coach evaluations (1 = 20 · 3 = 50 · 5 = 80).
        </div>
      )}
    </div>
  );
}

export default function LeaderboardsPage() {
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
      <LeaderboardsScreen />
    </RequireAuth>
  );
}
