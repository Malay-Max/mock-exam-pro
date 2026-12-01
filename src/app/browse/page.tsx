"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  Search,
  Sparkles,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";

export default function BrowseQuestionsPage() {
  const router = useRouter();
  const { browseQuestions, hasHydrated } = useAppStore();
  const [searchQuery, setSearchQuery] = useState("");
  const [showAnswers, setShowAnswers] = useState(true);

  useEffect(() => {
    if (!hasHydrated) return;
    if (browseQuestions.length === 0) {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        window.location.assign("/offline");
      } else {
        router.push("/");
      }
    }
  }, [hasHydrated, browseQuestions, router]);

  const filteredQuestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return browseQuestions;
    return browseQuestions.filter(
      (item) =>
        item.stem.toLowerCase().includes(q) ||
        (item.subUnitTitle && item.subUnitTitle.toLowerCase().includes(q)) ||
        (item.unitTitle && item.unitTitle.toLowerCase().includes(q)) ||
        (item.explanation && item.explanation.toLowerCase().includes(q))
    );
  }, [browseQuestions, searchQuery]);

  const handleBack = () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      window.location.assign("/offline");
    } else {
      router.back();
    }
  };

  if (!hasHydrated || browseQuestions.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <p className="text-sm font-semibold text-slate-500">Loading questions...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/70 pb-24">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-4 py-4 sm:px-6">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBack}
              className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-sky-600" />
                <span>Browse Questions ({filteredQuestions.length})</span>
              </h1>
              <p className="text-xs text-slate-500">
                Read-only study view with answers and explanations.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAnswers((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer self-start sm:self-auto ${
              showAnswers
                ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
            }`}
          >
            {showAnswers ? (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                <span>Hide Answers</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" />
                <span>Show Answers</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-5 sm:px-6 space-y-4">
        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by keyword, topic, or explanation..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 shadow-2xs"
          />
        </div>

        {/* Questions List */}
        {filteredQuestions.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            No questions match &ldquo;{searchQuery}&rdquo;.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredQuestions.map((q, idx) => (
              <div
                key={q.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-3"
              >
                {/* Question Meta */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">
                    Q{idx + 1}
                  </span>
                  {(q.unitTitle || q.subUnitTitle) && (
                    <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-0.5 rounded-full">
                      {[q.unitTitle, q.subUnitTitle].filter(Boolean).join(" • ")}
                    </span>
                  )}
                </div>

                {/* Stem */}
                <p className="text-sm sm:text-base font-semibold text-slate-900 leading-relaxed whitespace-pre-line">
                  {q.stem}
                </p>

                {/* Options */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {q.options.map((opt) => {
                    const isCorrect = opt.key === q.correctOptionKey;
                    const highlight = showAnswers && isCorrect;
                    return (
                      <div
                        key={opt.id}
                        className={`px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm flex items-start gap-2.5 ${
                          highlight
                            ? "bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold"
                            : "bg-slate-50/70 border-slate-200 text-slate-700"
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-md text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                            highlight
                              ? "bg-emerald-600 text-white"
                              : "bg-white border border-slate-300 text-slate-600"
                          }`}
                        >
                          {opt.key}
                        </span>
                        <span className="flex-1 leading-snug">{opt.text}</span>
                        {highlight && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Explanation */}
                {showAnswers && q.explanation && (
                  <div className="mt-2 p-3.5 rounded-xl bg-sky-50/70 border border-sky-200 text-xs sm:text-sm text-slate-700 leading-relaxed">
                    <div className="font-bold text-sky-900 flex items-center gap-1.5 mb-1">
                      <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                      <span>Explanation</span>
                    </div>
                    <p className="whitespace-pre-line">{q.explanation}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
