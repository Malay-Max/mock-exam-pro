"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CloudOff,
  Trash2,
  CheckSquare,
  Square,
  CloudUpload,
  RefreshCw,
  ArrowLeft,
  BookOpen,
} from "lucide-react";
import {
  OfflinePack,
  PendingSubmission,
  getAllOfflinePacks,
  deleteOfflinePack,
  getPendingSubmissions,
  removePendingSubmission,
} from "@/lib/offline-db";
import { submitExamSession } from "@/app/actions/exam";
import { useAppStore } from "@/store/useAppStore";
import { StickyLauncher } from "@/components/syllabus/StickyLauncher";

export default function OfflinePacksPage() {
  const router = useRouter();
  const startSession = useAppStore((s) => s.startSession);

  const [packs, setPacks] = useState<OfflinePack[]>([]);
  const [selectedPackIds, setSelectedPackIds] = useState<string[]>([]);
  const [pending, setPending] = useState<PendingSubmission[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    const [loadedPacks, loadedPending] = await Promise.all([
      getAllOfflinePacks(),
      getPendingSubmissions(),
    ]);
    setPacks(loadedPacks);
    setPending(loadedPending);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    window.addEventListener("mockexam-offline-updated", loadData);
    return () => window.removeEventListener("mockexam-offline-updated", loadData);
  }, [loadData]);

  const togglePack = (id: string) => {
    setSelectedPackIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const selectAllPacks = () => {
    setSelectedPackIds(packs.map((p) => p.id));
  };

  const handleDeletePack = async (id: string) => {
    await deleteOfflinePack(id);
    setSelectedPackIds((prev) => prev.filter((p) => p !== id));
    await loadData();
  };

  const selectedQuestions = useMemo(() => {
    const seen = new Set<string>();
    const list = [];
    for (const pack of packs) {
      if (!selectedPackIds.includes(pack.id)) continue;
      for (const q of pack.questions) {
        if (!seen.has(q.id)) {
          seen.add(q.id);
          list.push(q);
        }
      }
    }
    return list;
  }, [packs, selectedPackIds]);

  const handleStartTimedExam = (limit: number, durationMinutes: number) => {
    if (selectedQuestions.length === 0) return;
    const shuffled = [...selectedQuestions].sort(() => Math.random() - 0.5).slice(0, limit);
    startSession({
      sessionId: `offline-exam-${Date.now()}`,
      sessionType: "timed_exam",
      questions: shuffled,
      currentIndex: 0,
      userAnswers: {},
      markedForReview: [],
      timeRemainingSeconds: Math.max(1, durationMinutes) * 60,
      timeSpentSeconds: 0,
      isSubmitted: false,
      instantFeedback: {},
      streak: 0,
    });
    router.push("/exam");
  };

  const handleStartInstantQuiz = (limit: number) => {
    if (selectedQuestions.length === 0) return;
    const shuffled = [...selectedQuestions].sort(() => Math.random() - 0.5).slice(0, limit);
    startSession({
      sessionId: `offline-quiz-${Date.now()}`,
      sessionType: "instant_quiz",
      questions: shuffled,
      currentIndex: 0,
      userAnswers: {},
      markedForReview: [],
      timeRemainingSeconds: 0,
      timeSpentSeconds: 0,
      isSubmitted: false,
      instantFeedback: {},
      streak: 0,
    });
    router.push("/quiz");
  };

  const handleSyncPending = async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      alert("You are still offline. Connect to the internet to sync pending results.");
      return;
    }
    setIsSyncing(true);
    try {
      for (const item of pending) {
        const res = await submitExamSession(item.payload);
        if (res.success) {
          await removePendingSubmission(item.id);
        }
      }
      await loadData();
    } catch {
      alert("Sync failed. Please try again when your connection is stable.");
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/50 pb-28">
      <div className="bg-white border-b border-slate-200 px-4 py-5 sm:px-6">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 border border-sky-200 flex items-center justify-center shrink-0">
              <CloudOff className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-black text-slate-900">
                Offline Practice Packs
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Select saved units below to practice in Timed Exam or Quiz Mode without internet.
              </p>
            </div>
          </div>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 px-3 py-2 rounded-xl transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Syllabus Hub</span>
          </Link>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-6 sm:px-6 space-y-6">
        {/* Pending Sync Queue */}
        {pending.length > 0 && (
          <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CloudUpload className="w-5 h-5 text-sky-600 shrink-0" />
              <div>
                <h2 className="text-sm font-bold text-sky-950">
                  {pending.length} Offline Attempt{pending.length > 1 ? "s" : ""} Pending Sync
                </h2>
                <p className="text-xs text-sky-700">
                  Completed offline attempts will sync automatically to Analytics & Error Notebook once online.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSyncPending}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              <span>{isSyncing ? "Syncing..." : "Sync Now"}</span>
            </button>
          </div>
        )}

        {/* Saved Packs List */}
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            Loading saved offline packs...
          </div>
        ) : packs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 text-center space-y-3">
            <BookOpen className="w-10 h-10 text-slate-300 mx-auto" />
            <h2 className="text-base font-bold text-slate-900">No Offline Packs Saved Yet</h2>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              While online, open the Syllabus Hub and click <strong>Save Offline</strong> on any unit with questions to download it here.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
            >
              Browse Syllabus Hub
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Saved Units ({packs.length})
              </span>
              <button
                type="button"
                onClick={selectAllPacks}
                className="text-xs font-bold text-sky-700 hover:text-sky-800 cursor-pointer"
              >
                Select All Packs
              </button>
            </div>

            {packs.map((pack) => {
              const isSelected = selectedPackIds.includes(pack.id);
              return (
                <div
                  key={pack.id}
                  onClick={() => togglePack(pack.id)}
                  className={`bg-white border rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer transition-all ${
                    isSelected
                      ? "border-sky-400 ring-2 ring-sky-500/20 bg-sky-50/30"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="pt-0.5 shrink-0">
                      {isSelected ? (
                        <CheckSquare className="w-5 h-5 text-sky-600" />
                      ) : (
                        <Square className="w-5 h-5 text-slate-300" />
                      )}
                    </div>
                    <div className="min-w-0">
                      {pack.examTitle && (
                        <p className="text-[11px] font-semibold text-sky-700 truncate">
                          {pack.examTitle}
                        </p>
                      )}
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                        {pack.title}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {pack.questionCount} questions • Saved{" "}
                        {new Date(pack.downloadedAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeletePack(pack.id);
                    }}
                    title="Remove offline pack"
                    className="w-8 h-8 rounded-lg bg-white hover:bg-red-50 border border-slate-200 hover:border-red-200 text-slate-400 hover:text-red-600 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {packs.length > 0 && (
        <StickyLauncher
          selectedCount={selectedPackIds.length}
          availableQuestionsCount={selectedQuestions.length}
          onStartTimedExam={handleStartTimedExam}
          onStartInstantQuiz={handleStartInstantQuiz}
          onClear={() => setSelectedPackIds([])}
          onSelectAllExams={selectAllPacks}
        />
      )}
    </div>
  );
}
