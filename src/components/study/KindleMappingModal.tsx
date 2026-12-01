"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import {
  X,
  Tablet,
  Sparkles,
  Copy,
  Check,
  Eye,
  EyeOff,
  CheckCircle2,
  Clock,
  Loader2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { getKindleMappingData, saveKindleMappings } from "@/app/actions/study-tracker";
import {
  ExamUnitHierarchyLite,
  KindleItemLite,
  suggestSyllabusMappings,
} from "@/lib/study-matching";

interface KindleMappingModalProps {
  isOpen: boolean;
  onClose: () => void;
  examId: string;
  examTitle: string;
  onSaved: () => void;
}

interface MappingSelection {
  unitId: string | null;
  subUnitId: string | null;
}

function formatHours(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return "0m";
}

export const KindleMappingModal: React.FC<KindleMappingModalProps> = ({
  isOpen,
  onClose,
  examId,
  examTitle,
  onSaved,
}) => {
  const [loading, setLoading] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [showConnection, setShowConnection] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  const [token, setToken] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [lastDeviceId, setLastDeviceId] = useState<string | null>(null);
  const [goals, setGoals] = useState<
    { id: string; name: string; status: string }[]
  >([]);
  const [subjects, setSubjects] = useState<
    { id: string; goalId: string; name: string }[]
  >([]);
  const [kUnits, setKUnits] = useState<
    { id: string; subjectId: string; name: string; completed: boolean }[]
  >([]);
  const [sessions, setSessions] = useState<
    { goalId: string; subjectId: string; unitId: string | null; durationSeconds: number }[]
  >([]);
  const [examUnits, setExamUnits] = useState<ExamUnitHierarchyLite[]>([]);
  const [mappingState, setMappingState] = useState<Record<string, MappingSelection>>({});
  const [autoMatchCount, setAutoMatchCount] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen || !examId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setAutoMatchCount(null);

    getKindleMappingData(examId)
      .then((res) => {
        if (cancelled) return;
        if (!res.success) {
          setError(res.error || "Failed to load Kindle mapping data");
          setLoading(false);
          return;
        }
        setToken(res.token ?? null);
        setLastSyncedAt(res.lastSyncedAt ? new Date(res.lastSyncedAt) : null);
        setLastDeviceId(res.lastDeviceId ?? null);
        setGoals(res.goals);
        setSubjects(res.subjects);
        setKUnits(res.units);
        setSessions(res.sessions);
        setExamUnits(res.examUnits);

        const initialMap: Record<string, MappingSelection> = {};
        for (const m of res.mappings) {
          initialMap[`${m.kindleType}:${m.kindleId}`] = {
            unitId: m.unitId,
            subUnitId: m.subUnitId,
          };
        }
        setMappingState(initialMap);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Could not load Kindle sync data");
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, examId]);

  const { subjectSeconds, unitSeconds } = useMemo(() => {
    const sSec: Record<string, number> = {};
    const uSec: Record<string, number> = {};
    for (const sess of sessions) {
      sSec[sess.subjectId] = (sSec[sess.subjectId] ?? 0) + sess.durationSeconds;
      if (sess.unitId) {
        uSec[sess.unitId] = (uSec[sess.unitId] ?? 0) + sess.durationSeconds;
      }
    }
    return { subjectSeconds: sSec, unitSeconds: uSec };
  }, [sessions]);

  const handleCopyToken = async () => {
    if (!token) return;
    await navigator.clipboard.writeText(token);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2000);
  };

  const handleSelectTarget = (key: string, encodedValue: string) => {
    if (!encodedValue) {
      setMappingState((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }
    const [kind, unitId, subUnitId] = encodedValue.split("|");
    setMappingState((prev) => ({
      ...prev,
      [key]: {
        unitId: unitId || null,
        subUnitId: kind === "sub" && subUnitId ? subUnitId : null,
      },
    }));
  };

  const encodeValue = (sel?: MappingSelection): string => {
    if (!sel || !sel.unitId) return "";
    if (sel.subUnitId) return `sub|${sel.unitId}|${sel.subUnitId}`;
    return `unit|${sel.unitId}|`;
  };

  const handleAutoMatch = () => {
    const kindleItems: KindleItemLite[] = [
      ...subjects.map((s) => ({
        kindleType: "subject" as const,
        kindleId: s.id,
        label: s.name,
      })),
      ...kUnits.map((u) => ({
        kindleType: "unit" as const,
        kindleId: u.id,
        label: u.name,
      })),
    ];

    const suggestions = suggestSyllabusMappings(kindleItems, examUnits);
    let added = 0;
    setMappingState((prev) => {
      const next = { ...prev };
      for (const [key, sug] of suggestions.entries()) {
        if (!next[key]) {
          next[key] = { unitId: sug.unitId, subUnitId: sug.subUnitId };
          added += 1;
        }
      }
      return next;
    });
    setAutoMatchCount(added);
  };

  const handleSave = () => {
    setError(null);
    const payload = Object.entries(mappingState)
      .filter(([, val]) => val.unitId !== null)
      .map(([key, val]) => {
        const colonIdx = key.indexOf(":");
        const kindleType = key.slice(0, colonIdx) as "goal" | "subject" | "unit";
        const kindleId = key.slice(colonIdx + 1);
        return {
          kindleType,
          kindleId,
          unitId: val.unitId,
          subUnitId: val.subUnitId,
        };
      });

    startTransition(async () => {
      const res = await saveKindleMappings(examId, payload);
      if (!res.success) {
        setError(res.error || "Failed to save mappings");
        return;
      }
      onSaved();
      onClose();
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Tablet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 truncate">
                Kindle Sync & Syllabus Mapping
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Map Kindle subjects & units to <span className="font-semibold text-slate-700">{examTitle}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {/* Collapsible Kindle Connection Details */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/70">
            <button
              type="button"
              onClick={() => setShowConnection((v) => !v)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <span>Kindle Connection & API Token</span>
                {lastSyncedAt && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                    Last sync: {lastSyncedAt.toLocaleDateString()} ({lastDeviceId})
                  </span>
                )}
              </span>
              {showConnection ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>

            {showConnection && (
              <div className="px-4 pb-3 pt-1 border-t border-slate-200 bg-white space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-600">API Token:</span>
                  <code className="px-2 py-1 rounded bg-slate-100 text-slate-800 font-mono text-[11px]">
                    {token
                      ? showToken
                        ? token
                        : `${token.slice(0, 9)}${"•".repeat(20)}`
                      : "Not generated"}
                  </code>
                  {token && (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowToken((v) => !v)}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                        title={showToken ? "Hide token" : "Reveal token"}
                      >
                        {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyToken}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-medium cursor-pointer"
                      >
                        {copiedToken ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedToken ? "Copied" : "Copy"}</span>
                      </button>
                    </>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 flex flex-wrap gap-3">
                  <span><code>GET /api/health</code></span>
                  <span><code>POST /api/sync/snapshot</code></span>
                  <span><code>POST /api/sync/timer</code></span>
                </div>
              </div>
            )}
          </div>

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading synced Kindle syllabus...</span>
            </div>
          ) : goals.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
              No Kindle study data synced yet. Push a snapshot from your Kindle Lua app first.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  Units marked <strong>completed</strong> on Kindle automatically tick off their mapped Unit or Topic here.
                </p>
                <div className="flex items-center gap-2">
                  {autoMatchCount !== null && (
                    <span className="text-xs font-semibold text-emerald-700">
                      +{autoMatchCount} matched
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleAutoMatch}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-bold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Auto-Match Suggestions</span>
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                {goals.map((goal) => {
                  const goalSubjects = subjects.filter((s) => s.goalId === goal.id);
                  return (
                    <div
                      key={goal.id}
                      className="border border-slate-200 rounded-xl overflow-hidden"
                    >
                      <div className="px-4 py-2.5 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">{goal.name}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              goal.status === "active"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {goal.status}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {goalSubjects.length} subjects
                        </span>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {goalSubjects.map((subject) => {
                          const subjUnits = kUnits.filter((u) => u.subjectId === subject.id);
                          const subjKey = `subject:${subject.id}`;
                          const subjSecs = subjectSeconds[subject.id] ?? 0;

                          return (
                            <div key={subject.id} className="p-3 bg-white space-y-2">
                              {/* Subject row */}
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-xs font-bold text-slate-800 truncate">
                                    {subject.name}
                                  </span>
                                  {subjSecs > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium shrink-0">
                                      <Clock className="w-3 h-3" />
                                      {formatHours(subjSecs)}
                                    </span>
                                  )}
                                </div>

                                <select
                                  value={encodeValue(mappingState[subjKey])}
                                  onChange={(e) => handleSelectTarget(subjKey, e.target.value)}
                                  className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800 sm:w-80 focus:outline-none focus:ring-2 focus:ring-sky-500"
                                >
                                  <option value="">— Subject fallback: Unmapped —</option>
                                  {examUnits.map((eu) => (
                                    <optgroup key={eu.id} label={eu.title}>
                                      <option value={`unit|${eu.id}|`}>
                                        [Whole Unit] {eu.title}
                                      </option>
                                      {eu.subUnits.map((su) => (
                                        <option key={su.id} value={`sub|${eu.id}|${su.id}`}>
                                          ↳ {su.title}
                                        </option>
                                      ))}
                                    </optgroup>
                                  ))}
                                </select>
                              </div>

                              {/* Kindle Unit rows under this subject */}
                              {subjUnits.length > 0 && (
                                <div className="pl-3 sm:pl-5 border-l-2 border-slate-100 space-y-1.5">
                                  {subjUnits.map((ku) => {
                                    const uKey = `unit:${ku.id}`;
                                    const uSecs = unitSeconds[ku.id] ?? 0;
                                    return (
                                      <div
                                        key={ku.id}
                                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-1"
                                      >
                                        <div className="flex items-center gap-2 min-w-0">
                                          {ku.completed && (
                                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                          )}
                                          <span className="text-xs text-slate-700 truncate">
                                            {ku.name}
                                          </span>
                                          {uSecs > 0 && (
                                            <span className="text-[11px] text-slate-400 shrink-0">
                                              {formatHours(uSecs)}
                                            </span>
                                          )}
                                        </div>

                                        <select
                                          value={encodeValue(mappingState[uKey])}
                                          onChange={(e) => handleSelectTarget(uKey, e.target.value)}
                                          className="text-xs border border-slate-200 rounded-lg px-2.5 py-1 bg-slate-50/60 text-slate-800 sm:w-80 focus:outline-none focus:ring-2 focus:ring-sky-500"
                                        >
                                          <option value="">— Inherit subject / Unmapped —</option>
                                          {examUnits.map((eu) => (
                                            <optgroup key={eu.id} label={eu.title}>
                                              <option value={`unit|${eu.id}|`}>
                                                [Whole Unit] {eu.title}
                                              </option>
                                              {eu.subUnits.map((su) => (
                                                <option key={su.id} value={`sub|${eu.id}|${su.id}`}>
                                                  ↳ {su.title}
                                                </option>
                                              ))}
                                            </optgroup>
                                          ))}
                                        </select>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isPending || loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Save & Sync to Syllabus</span>
          </button>
        </div>
      </div>
    </div>
  );
};
