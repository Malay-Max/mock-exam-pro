import React from "react";
import Link from "next/link";
import { ActiveTimerBannerData } from "@/app/actions/study-tracker";
import { Tablet, PauseCircle, ArrowRight } from "lucide-react";

function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

export const StudyBanner: React.FC<{
  banner: ActiveTimerBannerData | null;
  showTrackerLink?: boolean;
}> = ({ banner, showTrackerLink = true }) => {
  if (!banner || !banner.running) return null;

  const breadcrumbs = [banner.goalName, banner.subjectName, banner.unitName].filter(Boolean);

  return (
    <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2.5">
      <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-600 text-white shrink-0">
            {banner.paused ? (
              <>
                <PauseCircle className="w-3.5 h-3.5" />
                <span>Paused</span>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                <span>Live on Kindle</span>
              </>
            )}
          </span>

          <span className="font-bold text-emerald-950 truncate flex items-center gap-1.5">
            <Tablet className="w-4 h-4 text-emerald-700 shrink-0 hidden sm:inline" />
            <span>
              Currently Studying:{" "}
              {breadcrumbs.length > 0 ? breadcrumbs.join(" → ") : "Active Session"}
            </span>
          </span>

          <span className="text-emerald-800 font-mono text-xs font-semibold shrink-0">
            ({formatDuration(banner.elapsedSeconds)})
          </span>
        </div>

        {showTrackerLink && (
          <Link
            href="/study-tracker"
            className="text-xs font-bold text-emerald-800 hover:text-emerald-950 inline-flex items-center gap-1 shrink-0"
          >
            <span>Open Study Tracker</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
};
