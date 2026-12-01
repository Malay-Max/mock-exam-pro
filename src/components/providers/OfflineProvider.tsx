"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { WifiOff, RefreshCw, CloudUpload } from "lucide-react";
import { getPendingSubmissions, removePendingSubmission } from "@/lib/offline-db";
import { submitExamSession } from "@/app/actions/exam";

export const OfflineProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  const refreshPendingCount = useCallback(async () => {
    const pending = await getPendingSubmissions();
    setPendingCount(pending.length);
  }, []);

  const syncPending = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const pending = await getPendingSubmissions();
    if (pending.length === 0) {
      setPendingCount(0);
      return;
    }

    setIsSyncing(true);
    try {
      for (const item of pending) {
        try {
          const res = await submitExamSession(item.payload);
          if (res.success) {
            await removePendingSubmission(item.id);
          }
        } catch {
          // Stop if network drops again
          break;
        }
      }
    } finally {
      setIsSyncing(false);
      await refreshPendingCount();
    }
  }, [refreshPendingCount]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const updateStatus = () => {
      const online = typeof navigator !== "undefined" ? navigator.onLine : true;
      setIsOnline(online);
      if (online) {
        syncPending();
      }
    };

    updateStatus();
    refreshPendingCount();

    window.addEventListener("online", updateStatus);
    window.addEventListener("offline", updateStatus);
    window.addEventListener("mockexam-offline-updated", refreshPendingCount);

    return () => {
      window.removeEventListener("online", updateStatus);
      window.removeEventListener("offline", updateStatus);
      window.removeEventListener("mockexam-offline-updated", refreshPendingCount);
    };
  }, [refreshPendingCount, syncPending]);

  return (
    <>
      {!isOnline && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold">
              <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>You are offline. Practice your saved packs without internet.</span>
            </span>
            <Link
              href="/offline"
              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0"
            >
              Open Offline Packs
            </Link>
          </div>
        </div>
      )}

      {isOnline && pendingCount > 0 && (
        <div className="bg-sky-50 border-b border-sky-200 px-4 py-2 text-xs text-sky-900">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold">
              <CloudUpload className="w-3.5 h-3.5 text-sky-700 shrink-0" />
              <span>
                {pendingCount} offline attempt{pendingCount > 1 ? "s" : ""} waiting to sync
              </span>
            </span>
            <button
              type="button"
              onClick={syncPending}
              disabled={isSyncing}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncing ? "animate-spin" : ""}`} />
              <span>{isSyncing ? "Syncing..." : "Sync Now"}</span>
            </button>
          </div>
        </div>
      )}

      {children}
    </>
  );
};
