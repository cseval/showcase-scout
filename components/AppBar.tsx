"use client";

import Image from "next/image";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { SCORE_GUIDE } from "@/lib/metrics";
import {
  getPendingCount,
  getServerPendingCount,
  subscribePending,
} from "@/lib/pendingSync";

function HelpSheet({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Quick guide</h2>
        <div className="help-item">
          <strong>1 · Pick the team you&apos;re watching</strong>
          Then add players as you go — a jersey number is enough, no roster needed.
        </div>
        <div className="help-item">
          <strong>2 · Score what you see, 1–5</strong>
          {SCORE_GUIDE}. Tap a number again to clear it. Partial evaluations are
          fine — score only what you saw.
        </div>
        <div className="help-item">
          <strong>3 · Save</strong>
          Enter your name and college once — they&apos;re remembered on this phone.
        </div>
        <div className="help-item">
          <strong>Saw her again later?</strong>
          Open the player and submit a new evaluation — scores average across all
          evaluations and all coaches.
        </div>
        <div className="help-item">
          <strong>Need to fix something?</strong>
          Your evaluations are listed at the bottom of the team page — tap one to
          edit its scores, notes, or the player&apos;s number/name.
        </div>
        <div className="help-item">
          <strong>Pitcher who also hits?</strong>
          Use the &quot;Scoring as&quot; toggle on the scoring screen to evaluate her
          separately under each rubric.
        </div>
        <div className="help-item">
          <strong>Bad signal?</strong>
          Keep scoring — saves are stored on your phone and sync automatically when
          you&apos;re back in coverage (you&apos;ll see a &quot;Pending sync&quot; badge
          up top until they do).
        </div>
        <div className="modal-actions">
          <a className="btn btn-secondary" href="/welcome" style={{ textDecoration: "none" }}>
            Watch the intro
          </a>
          <button className="btn btn-primary" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AppBar({
  sub,
  onBack,
  right,
}: {
  sub?: string;
  onBack?: () => void;
  right?: ReactNode;
}) {
  const [helpOpen, setHelpOpen] = useState(false);
  const pending = useSyncExternalStore(
    subscribePending,
    getPendingCount,
    getServerPendingCount
  );

  return (
    <>
      <div className="appbar">
        {onBack && (
          <button className="back" onClick={onBack} aria-label="Back">
            ‹
          </button>
        )}
        <div className="logo">
          <Image src="/tc-logo.png" alt="Triple Crown Sports" width={34} height={28} priority />
        </div>
        <div>
          <div className="title">Showcase Scout</div>
          <div className="event">{sub || "Coach Evaluation · 2026"}</div>
        </div>
        <div className="spacer" />
        {pending > 0 && <span className="badge badge-warning">Pending sync</span>}
        {right}
        <button className="help-btn" onClick={() => setHelpOpen(true)} aria-label="Help">
          ?
        </button>
      </div>
      {helpOpen && <HelpSheet onClose={() => setHelpOpen(false)} />}
    </>
  );
}
