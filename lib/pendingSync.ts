"use client";

// Tracks Firestore writes that have been accepted locally but not yet
// acknowledged by the server, so the AppBar can show a "Pending sync" badge.
// Write promises from the Firestore SDK resolve only on server ack, which is
// exactly the signal we need.

let pendingCount = 0;
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) fn();
}

export function trackWrite(promise: Promise<unknown>) {
  pendingCount += 1;
  notify();
  promise
    .catch(() => {})
    .finally(() => {
      pendingCount -= 1;
      notify();
    });
}

export function subscribePending(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPendingCount(): number {
  return pendingCount;
}

// For useSyncExternalStore on the server render.
export function getServerPendingCount(): number {
  return 0;
}
