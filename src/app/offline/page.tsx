"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CloudOff,
  Trash2,
  Check,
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
import { QuestionData, useAppStore } from "@/store/useAppStore";
import { StickyLauncher } from "@/components/syllabus/StickyLauncher";

interface GroupedSubUnit {
  id: string;
  title: string;
  questions: QuestionData[];
}

export default function OfflinePacksPage() {
  const router = useRouter();
  const startSession = useAppStore((s) => s.startSession);
  const startBrowse = useAppStore((s) => s.startBrowse);

  const [packs, setPacks] = useState<OfflinePack[]>([]);
  const [selectedSubUnitIds, setSelectedSubUnitIds] = useState<string[]>([]);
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

  // Group each saved unit pack's questions by subUnitId for sub-unit level selection
  const packSubUnits = useMemo(() => {
    const map = new Map<string, GroupedSubUnit[]>();
    for (const pack of packs) {
      const subMap = new Map<string, GroupedSubUnit>();
      for (const q of pack.questions) {
        const existing = subMap.get(q.subUnitId);
        if (existing) {
          existing.questions.push(q);
        } else {
          subMap.set(q.subUnitId, {
            id: q.subUnitId,
            title: q.subUnitTitle || "Topic",
            questions: [q],
          });
        }
      }
      map.set(pack.id, Array.from(subMap.values()));
    }
    return map;
  }, [packs]);

  const allAvailableSubUnitIds = useMemo(() => {
    const ids: string[] = [];
    for (const subs of packSubUnits.values()) {
      for (const s of subs) {
        ids.push(s.id);
      }
    }
    return ids;
  }, [packSubUnits]);

  const toggleSubUnit = (subUnitId: string) => {
    setSelectedSubUnitIds((prev) =>
      prev.includes(subUnitId)
        ? prev.filter((id) => id !== subUnitId)
        : [...prev, subUnitId]
    );
  };

  const selectUnitAll = (subIds: string[]) => {
    setSelectedSubUnitIds((prev) => Array.from(new Set([...prev, ...subIds])));
  };

  const deselectUnitAll = (subIds: string[]) => {
    const removeSet = new Set(subIds);
    setSelectedSubUnitIds((prev) => prev.filter((id) => !removeSet.has(id)));
  };

  const handleDeletePack = async (packId: string) => {
    const subs = packSubUnits.get(packId) || [];
    const removeSet = new Set(subs.map((s) => s.id));
    await deleteOfflinePack(packId);
    setSelectedSubUnitIds((prev) => prev.filter((id) => !removeSet.has(id)));
    await loadData();
  };

  const selectedQuestions = useMemo(() => {
    const selectedSet = new Set(selectedSubUnitIds);
    const seen = new Set<string>();
    const list: QuestionData[] = [];
    for (const pack of packs) {
      for (const q of pack.questions) {
        if (selectedSet.has(q.subUnitId) && !seen.has(q.id)) {
          seen.add(q.id);
          list.push(q);
        }
      }
    }
    return list;
  }, [packs, selectedSubUnitIds]);

  const navigateToRunner = (path: "/exam" | "/quiz" | "/browse") => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      window.location.assign(path);
    } else {
      router.push(path);
    }
  };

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
    navigateToRunner("/exam");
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
    navigateToRunner("/quiz");
  };

  const handleStartBrowse = () => {
    if (selectedQuestions.length === 0) return;
    startBrowse(selectedQuestions);
    navigateToRunner("/browse");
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
                Choose specific topics from your saved units to practice without internet.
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

        {/* Saved Packs List (with Sub-Unit level selection) */}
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
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Saved Units ({packs.length})
              </span>
              <button
                type="button"
                onClick={() => setSelectedSubUnitIds(allAvailableSubUnitIds)}
                className="text-xs font-bold text-sky-700 hover:text-sky-800 cursor-pointer"
              >
                Select All Topics
              </button>
            </div>

            {packs.map((pack) => {
              const subs = packSubUnits.get(pack.id) || [];
              const unitSubIds = subs.map((s) => s.id);
              const selectedCountInUnit = unitSubIds.filter((id) =>
                selectedSubUnitIds.includes(id)
              ).length;
              const isAllSelected =
                unitSubIds.length > 0 && selectedCountInUnit === unitSubIds.length;

              return (
                <div
                  key={pack.id}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs"
                >
                  {/* Unit Pack Header */}
                  <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      {pack.examTitle && (
                        <p className="text-[11px] font-semibold text-sky-700 truncate">
                          {pack.examTitle}
                        </p>
                      )}
                      <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                        {pack.title}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {subs.length} Topics • {pack.questionCount} Qs • Saved{" "}
                        {new Date(pack.downloadedAt).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isAllSelected ? (
                        <button
                          type="button"
                          onClick={() => deselectUnitAll(unitSubIds)}
                          className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Deselect Unit
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => selectUnitAll(unitSubIds)}
                          className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Select All Unit
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeletePack(pack.id)}
                        title="Remove offline pack"
                        className="w-8 h-8 rounded-lg bg-white hover:bg-red-50 border border-slate-200 hover:border-red-200 text-slate-400 hover:text-red-600 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Sub-Unit Checkboxes */}
                  <div className="divide-y divide-slate-100">
                    {subs.map((sub) => {
                      const isSelected = selectedSubUnitIds.includes(sub.id);
                      return (
                        <div
                          key={sub.id}
                          onClick={() => toggleSubUnit(sub.id)}
                          className={`px-4 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                            isSelected ? "bg-sky-50/40" : "hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-all ${
                                isSelected
                                  ? "bg-sky-600 border-sky-600 text-white"
                                  : "bg-white border-slate-300"
                              }`}
                            >
                              {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </div>
                            <span className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
                              {sub.title}
                            </span>
                          </div>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                            {sub.questions.length} Qs
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {packs.length > 0 && (
        <StickyLauncher
          selectedCount={selectedSubUnitIds.length}
          availableQuestionsCount={selectedQuestions.length}
          onStartTimedExam={handleStartTimedExam}
          onStartInstantQuiz={handleStartInstantQuiz}
          onStartBrowse={handleStartBrowse}
          onClear={() => setSelectedSubUnitIds([])}
          onSelectAllExams={() => setSelectedSubUnitIds(allAvailableSubUnitIds)}
        />
      )}
    </div>
  );
}
