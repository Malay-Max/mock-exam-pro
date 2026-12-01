"use server";

import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  studyGoals,
  studySubjects,
  studyUnits,
  studySessions,
  studyActiveState,
  studySyncLogs,
} from "@/db/schema";

const isUuid = (id?: string | null) =>
  !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

export interface ActiveTimerData {
  running: boolean;
  paused: boolean;
  goal_id?: string | null;
  subject_id?: string | null;
  unit_id?: string | null;
  start_time?: number | null;
  elapsed_seconds?: number;
}

export interface ActiveTimerBannerData {
  deviceId: string;
  running: boolean;
  paused: boolean;
  goalName: string | null;
  subjectName: string | null;
  unitName: string | null;
  elapsedSeconds: number;
  updatedAt: Date;
}

export async function getUserStudySyncStatus(userId?: string | null): Promise<{
  enabled: boolean;
  activeBanner: ActiveTimerBannerData | null;
}> {
  if (!isUuid(userId)) {
    return { enabled: false, activeBanner: null };
  }

  try {
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId!),
      columns: { studySyncEnabled: true },
    });

    if (!user?.studySyncEnabled) {
      return { enabled: false, activeBanner: null };
    }

    const activeStates = await db.query.studyActiveState.findMany({
      where: eq(studyActiveState.userId, userId!),
      orderBy: [desc(studyActiveState.updatedAt)],
    });

    const runningState = activeStates.find((st) => {
      const timer = st.timerJson as ActiveTimerData | null;
      return Boolean(timer && timer.running);
    });

    if (!runningState) {
      return { enabled: true, activeBanner: null };
    }

    const timer = runningState.timerJson as ActiveTimerData;
    const [goals, subjects, units] = await Promise.all([
      db.query.studyGoals.findMany({ where: eq(studyGoals.userId, userId!) }),
      db.query.studySubjects.findMany({ where: eq(studySubjects.userId, userId!) }),
      db.query.studyUnits.findMany({ where: eq(studyUnits.userId, userId!) }),
    ]);

    const goalName =
      goals.find((g) => g.id === (timer.goal_id || runningState.activeGoalId))?.name || null;
    const subjectName = subjects.find((s) => s.id === timer.subject_id)?.name || null;
    const unitName = units.find((u) => u.id === timer.unit_id)?.name || null;

    return {
      enabled: true,
      activeBanner: {
        deviceId: runningState.deviceId,
        running: timer.running,
        paused: Boolean(timer.paused),
        goalName,
        subjectName,
        unitName,
        elapsedSeconds: timer.elapsed_seconds || 0,
        updatedAt: runningState.updatedAt,
      },
    };
  } catch (error) {
    console.warn("Failed to load study sync status:", (error as Error).message);
    return { enabled: false, activeBanner: null };
  }
}

export async function getStudyTrackerData(userId: string) {
  if (!isUuid(userId)) {
    return { enabled: false as const };
  }

  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: {
      id: true,
      studySyncEnabled: true,
      studySyncToken: true,
    },
  });

  if (!user?.studySyncEnabled) {
    return { enabled: false as const };
  }

  const [goals, subjects, units, sessions, syncLogs, statusRes] = await Promise.all([
    db.query.studyGoals.findMany({
      where: eq(studyGoals.userId, userId),
      orderBy: [desc(studyGoals.updatedAt)],
    }),
    db.query.studySubjects.findMany({
      where: eq(studySubjects.userId, userId),
    }),
    db.query.studyUnits.findMany({
      where: eq(studyUnits.userId, userId),
    }),
    db.query.studySessions.findMany({
      where: eq(studySessions.userId, userId),
      orderBy: [desc(studySessions.startTime)],
    }),
    db.query.studySyncLogs.findMany({
      where: eq(studySyncLogs.userId, userId),
      orderBy: [desc(studySyncLogs.syncedAt)],
      limit: 10,
    }),
    getUserStudySyncStatus(userId),
  ]);

  const totalStudySeconds = sessions.reduce((acc, s) => acc + s.durationSeconds, 0);

  return {
    enabled: true as const,
    token: user.studySyncToken,
    activeBanner: statusRes.activeBanner,
    goals,
    subjects,
    units,
    sessions,
    syncLogs,
    totalStudySeconds,
  };
}
