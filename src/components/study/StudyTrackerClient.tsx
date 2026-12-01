"use client";

import React, { useState } from "react";
import {
  Tablet,
  KeyRound,
  Copy,
  Eye,
  EyeOff,
  CheckCircle2,
  Clock,
  Target,
  BookOpen,
  Calendar,
} from "lucide-react";

interface StudyTrackerClientProps {
  token: string | null;
  goals: {
    id: string;
    deviceId: string;
    name: string;
    status: string;
  }[];
  subjects: {
    id: string;
    goalId: string;
    name: string;
  }[];
  units: {
    id: string;
    subjectId: string;
    name: string;
    completed: boolean;
  }[];
  sessions: {
    id: string;
    goalId: string;
    subjectId: string;
    unitId: string | null;
    date: string;
    startTime: string;
    endTime: string;
    startHour: number;
    durationSeconds: number;
  }[];
  syncLogs: {
    id: string;
    deviceId: string;
    syncedAt: Date;
    sessionCount: number;
    totalSeconds: number;
  }[];
  totalStudySeconds: number;
}

function formatHrsMins(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export const StudyTrackerClient: React.FC<StudyTrackerClientProps> = ({
  token,
  goals,
  subjects,
  units,
  sessions,
  syncLogs,
  totalStudySeconds,
}) => {
  const [showToken, setShowToken] = useState(false);
  const [copied, setCopied] = useState(false);

  const completedUnits = units.filter((u) => u.completed).length;
  const activeGoalsCount = goals.filter((g) => g.status === "active").length;
  const lastSync = syncLogs[0];

  const goalMap = new Map(goals.map((g) => [g.id, g.name]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));
  const unitMap = new Map(units.map((u) => [u.id, u.name]));

  const handleCopyToken = () => {
    if (!token) return;
    navigator.clipboard?.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
          Kindle Study Tracker
        </h1>
        <div className="flex items-center gap-2 mt-1 mb-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 bg-sky-50 px-2.5 py-0.5 rounded-full border border-sky-200">
            <Tablet className="w-3.5 h-3.5" />
            <span>Lua Study Sync Enabled</span>
          </span>
        </div>
        <p className="text-xs sm:text-sm text-slate-500">
          Real-time study goals, unit completion, and session history synced from your Kindle.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-sky-600" /> Total Study Time
          </span>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {formatHrsMins(totalStudySeconds)}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">{sessions.length} sessions logged</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <Target className="w-3.5 h-3.5 text-emerald-600" /> Active Goals
          </span>
          <div className="text-2xl font-black text-slate-900 mt-1">{activeGoalsCount}</div>
          <p className="text-[11px] text-slate-400 mt-0.5">{goals.length} total goals</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <BookOpen className="w-3.5 h-3.5 text-amber-600" /> Units Completed
          </span>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {completedUnits} / {units.length}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {units.length > 0 ? Math.round((completedUnits / units.length) * 100) : 0}% done
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-purple-600" /> Last Sync
          </span>
          <div className="text-sm font-bold text-slate-900 mt-2 truncate">
            {lastSync ? new Date(lastSync.syncedAt).toLocaleDateString() : "Never"}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5 truncate">
            {lastSync ? lastSync.deviceId : "Waiting for first push"}
          </p>
        </div>
      </div>

      {/* Kindle Connection Credentials */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-sky-600" />
            <span>Kindle Lua App Connection Details</span>
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <span className="font-bold text-slate-600 block">API Endpoints (Bearer Auth)</span>
            <div className="font-mono text-[11px] text-slate-800 space-y-0.5">
              <div>GET /api/health</div>
              <div>POST /api/sync/snapshot</div>
              <div>POST /api/sync/timer</div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <span className="font-bold text-slate-600 block">Your Personal API Token</span>
            {token ? (
              <div className="flex items-center gap-2">
                <code className="flex-1 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-slate-900 truncate">
                  {showToken ? token : "mep_sync_••••••••••••••••••••••••••••••••"}
                </code>
                <button
                  type="button"
                  onClick={() => setShowToken(!showToken)}
                  className="p-1.5 rounded-lg bg-white border border-slate-300 text-slate-600 hover:text-slate-900 cursor-pointer"
                  title={showToken ? "Hide token" : "Show token"}
                >
                  {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleCopyToken}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copied ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <p className="text-slate-500">Ask an admin to generate your sync token.</p>
            )}
          </div>
        </div>
      </div>

      {/* Synced Goals, Subjects & Units */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
        <h2 className="text-base font-bold text-slate-900">Synced Goals &amp; Units</h2>
        {goals.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No study goals synced yet. Trigger a sync from your Kindle to populate your progress.
          </p>
        ) : (
          <div className="space-y-4">
            {goals.map((goal) => {
              const goalSubjects = subjects.filter((s) => s.goalId === goal.id);
              return (
                <div
                  key={goal.id}
                  className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{goal.name}</h3>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                        goal.status === "active"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {goal.status}
                    </span>
                  </div>

                  {goalSubjects.length === 0 ? (
                    <p className="text-xs text-slate-400">No subjects under this goal.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {goalSubjects.map((subj) => {
                        const subjUnits = units.filter((u) => u.subjectId === subj.id);
                        return (
                          <div
                            key={subj.id}
                            className="bg-white border border-slate-200 rounded-lg p-3"
                          >
                            <div className="text-xs font-bold text-slate-800 mb-2">
                              {subj.name}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {subjUnits.map((u) => (
                                <span
                                  key={u.id}
                                  className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                                    u.completed
                                      ? "bg-emerald-50 text-emerald-800 border-emerald-200 line-through"
                                      : "bg-slate-50 text-slate-700 border-slate-200"
                                  }`}
                                >
                                  {u.name}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Study Sessions */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
        <h2 className="text-base font-bold text-slate-900">Recent Study Sessions</h2>
        {sessions.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No study sessions synced yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {sessions.slice(0, 30).map((s) => (
              <div
                key={s.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-bold text-slate-900">
                    {goalMap.get(s.goalId) || s.goalId}
                  </span>
                  <span className="text-slate-400 mx-1.5">→</span>
                  <span className="font-semibold text-slate-700">
                    {subjectMap.get(s.subjectId) || s.subjectId}
                  </span>
                  {s.unitId && (
                    <>
                      <span className="text-slate-400 mx-1.5">→</span>
                      <span className="text-slate-600">{unitMap.get(s.unitId) || s.unitId}</span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-3 text-slate-500 shrink-0 font-mono">
                  <span>{s.date}</span>
                  <span className="font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded border border-sky-200">
                    {formatHrsMins(s.durationSeconds)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
