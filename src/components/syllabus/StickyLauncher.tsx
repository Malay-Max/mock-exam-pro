"use client";

import React, { useState } from "react";
import { Timer, X, Zap, BookOpen } from "lucide-react";

interface StickyLauncherProps {
  selectedCount: number;
  availableQuestionsCount: number;
  onStartTimedExam: (questionLimit: number, durationMinutes: number) => void;
  onStartInstantQuiz: (questionLimit: number) => void;
  onStartBrowse?: () => void;
  onClear: () => void;
  onSelectAllExams: () => void;
}

export const StickyLauncher: React.FC<StickyLauncherProps> = ({
  selectedCount,
  availableQuestionsCount,
  onStartTimedExam,
  onStartInstantQuiz,
  onStartBrowse,
  onClear,
  onSelectAllExams,
}) => {
  const [launchMode, setLaunchMode] = useState<"timed_exam" | "instant_quiz" | null>(null);
  const [questionCount, setQuestionCount] = useState<number>(20);
  const [durationMinutes, setDurationMinutes] = useState<number>(20);
  const [customTimeTouched, setCustomTimeTouched] = useState<boolean>(false);

  if (selectedCount === 0) {
    return (
      <div className="fixed bottom-16 sm:bottom-6 left-0 right-0 z-30 px-4 pointer-events-none">
        <div className="max-w-xl mx-auto bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl shadow-lg p-3 text-center pointer-events-auto flex items-center justify-between gap-3">
          <p className="text-xs sm:text-sm font-medium text-slate-600 text-left">
            Select sub-units with checkboxes to launch a focused practice session.
          </p>
          <button
            type="button"
            onClick={onSelectAllExams}
            className="text-xs font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg px-3 py-1.5 transition-colors shrink-0 cursor-pointer"
          >
            Practice Entire Syllabus
          </button>
        </div>
      </div>
    );
  }

  const maxQuestions = Math.max(1, availableQuestionsCount);

  const openConfigModal = (mode: "timed_exam" | "instant_quiz") => {
    if (availableQuestionsCount <= 0) {
      // Let parent show its no-questions alert
      if (mode === "timed_exam") {
        onStartTimedExam(20, 20);
      } else {
        onStartInstantQuiz(20);
      }
      return;
    }
    const defaultCount = Math.min(20, availableQuestionsCount);
    setQuestionCount(defaultCount);
    setDurationMinutes(defaultCount);
    setCustomTimeTouched(false);
    setLaunchMode(mode);
  };

  const handleQuestionCountChange = (val: number) => {
    const clamped = Math.max(1, Math.min(maxQuestions, val || 1));
    setQuestionCount(clamped);
    if (!customTimeTouched) {
      setDurationMinutes(clamped);
    }
  };

  const handleConfirmLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    const clampedQuestions = Math.max(1, Math.min(maxQuestions, questionCount || 1));
    const clampedMinutes = Math.max(1, durationMinutes || 1);
    const mode = launchMode;
    setLaunchMode(null);
    if (mode === "timed_exam") {
      onStartTimedExam(clampedQuestions, clampedMinutes);
    } else if (mode === "instant_quiz") {
      onStartInstantQuiz(clampedQuestions);
    }
  };

  const questionPresets = Array.from(
    new Set([10, 20, 50, 100].filter((n) => n < availableQuestionsCount).concat(availableQuestionsCount))
  ).sort((a, b) => a - b);

  const timePresets = [15, 30, 60, 90, 120];

  return (
    <>
      <div className="fixed bottom-16 sm:bottom-6 left-0 right-0 z-30 px-4 pointer-events-none">
        <div className="max-w-2xl mx-auto bg-white border border-slate-300 rounded-2xl shadow-2xl p-3 sm:p-4 pointer-events-auto transition-all">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Selections info */}
            <div className="flex items-center justify-between sm:justify-start gap-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-sky-600 text-white font-bold text-xs flex items-center justify-center">
                  {selectedCount}
                </span>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 leading-tight">
                    {selectedCount} Sub-unit{selectedCount > 1 ? "s" : ""} Selected
                  </h4>
                  <p className="text-xs text-slate-500">
                    {availableQuestionsCount} total questions in pool
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClear}
                className="text-xs text-slate-400 hover:text-slate-600 p-1 rounded-md transition-colors sm:ml-2 cursor-pointer"
                title="Clear selections"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Test Launch Buttons */}
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2 w-full sm:w-auto shrink-0">
              {/* Mode 1: Timed Exam */}
              <button
                type="button"
                onClick={() => openConfigModal("timed_exam")}
                className="h-10 px-2 sm:px-3.5 text-[11px] sm:text-sm font-bold bg-slate-900 hover:bg-slate-800 text-white rounded-xl flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap shadow-sm transition-colors cursor-pointer"
              >
                <Timer className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400 shrink-0" />
                <span>Timed Exam</span>
              </button>

              {/* Mode 2: Quiz Mode */}
              <button
                type="button"
                onClick={() => openConfigModal("instant_quiz")}
                className="h-10 px-2 sm:px-3.5 text-[11px] sm:text-sm font-bold bg-sky-600 hover:bg-sky-700 text-white rounded-xl flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap shadow-sm transition-colors cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>Quiz Mode</span>
              </button>

              {/* Mode 3: Browse Questions */}
              {onStartBrowse && (
                <button
                  type="button"
                  onClick={onStartBrowse}
                  className="h-10 px-2 sm:px-3.5 text-[11px] sm:text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap shadow-sm transition-colors cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>Browse</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Launch Configuration Modal */}
      {launchMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmLaunch}
            className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {launchMode === "timed_exam" ? (
                  <div className="w-8 h-8 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center">
                    <Timer className="w-4 h-4" />
                  </div>
                ) : (
                  <div className="w-8 h-8 rounded-xl bg-sky-100 text-sky-600 flex items-center justify-center">
                    <Zap className="w-4 h-4" />
                  </div>
                )}
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {launchMode === "timed_exam" ? "Configure Timed Exam" : "Configure Quiz Mode"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {availableQuestionsCount} questions available in selected topics
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLaunchMode(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Number of Questions */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Number of Questions (1 – {availableQuestionsCount})
              </label>
              <input
                type="number"
                min={1}
                max={maxQuestions}
                value={questionCount}
                onChange={(e) => handleQuestionCountChange(parseInt(e.target.value, 10))}
                className="w-full px-3 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
              <div className="flex flex-wrap gap-1.5">
                {questionPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleQuestionCountChange(preset)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      questionCount === preset
                        ? "bg-sky-600 text-white border-sky-600"
                        : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                    }`}
                  >
                    {preset === availableQuestionsCount ? `All (${preset})` : `${preset} Qs`}
                  </button>
                ))}
              </div>
            </div>

            {/* Duration in Minutes (Timed Exam only) */}
            {launchMode === "timed_exam" && (
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Time Limit (minutes)
                </label>
                <input
                  type="number"
                  min={1}
                  max={600}
                  value={durationMinutes}
                  onChange={(e) => {
                    setCustomTimeTouched(true);
                    setDurationMinutes(Math.max(1, parseInt(e.target.value, 10) || 1));
                  }}
                  className="w-full px-3 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
                <div className="flex flex-wrap gap-1.5">
                  {timePresets.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => {
                        setCustomTimeTouched(true);
                        setDurationMinutes(mins);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        durationMinutes === mins
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLaunchMode(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer ${
                  launchMode === "timed_exam"
                    ? "bg-slate-900 hover:bg-slate-800"
                    : "bg-sky-600 hover:bg-sky-700"
                }`}
              >
                {launchMode === "timed_exam"
                  ? `Start Exam (${questionCount} Qs • ${durationMinutes}m)`
                  : `Start Quiz (${questionCount} Qs)`}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
