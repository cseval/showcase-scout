"use client";

import Image from "next/image";
import { useSyncExternalStore, type ReactNode } from "react";
import {
  getPendingCount,
  getServerPendingCount,
  subscribePending,
} from "@/lib/pendingSync";

export default function AppBar({
  sub,
  onBack,
  right,
}: {
  sub?: string;
  onBack?: () => void;
  right?: ReactNode;
}) {
  const pending = useSyncExternalStore(
    subscribePending,
    getPendingCount,
    getServerPendingCount
  );

  return (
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
    </div>
  );
}
