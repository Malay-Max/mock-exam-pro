import { revalidatePath } from "next/cache";
import { z } from "zod";
import { and, desc, eq, inArray, notInArray } from "drizzle-orm";
import { db } from "@/db";
import {
  studyGoals,
  studySubjects,
  studyUnits,
  studySessions,
  studyActiveState,
  studySyncLogs,
  studySyncBackups,
} from "@/db/schema";
import { authenticateStudySyncRequest } from "@/lib/study-sync-auth";
import { applyKindleProgressToSyllabus } from "@/lib/study-mapping";

export const dynamic = "force-dynamic";

const MAX_BACKUPS_PER_DEVICE = 10;

const unitSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  completed: z.boolean().default(false),
});

const subjectSchema = z.object({
  id: z.string().min(1),
  goal_id: z.string().min(1),
  name: z.string().min(1),
  units: z.array(unitSchema).default([]),
});

const goalSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  status: z.string().default("active"),
  created_at: z.number().int().nullable().optional(),
  ended_at: z.number().int().nullable().optional(),
});

const sessionSchema = z.object({
  id: z.string().min(1),
  goal_id: z.string().min(1),
  subject_id: z.string().min(1),
  unit_id: z.string().nullable().optional(),
  date: z.string().min(1),
  start_time: z.string().min(1),
  end_time: z.string().min(1),
  start_hour: z.number().int().min(0).max(23),
  duration_seconds: z.number().int().min(0),
});

export const activeTimerSchema = z.object({
  running: z.boolean(),
  paused: z.boolean().default(false),
  goal_id: z.string().nullable().optional(),
  subject_id: z.string().nullable().optional(),
  unit_id: z.string().nullable().optional(),
  start_time: z.number().int().nullable().optional(),
  elapsed_seconds: z.number().int().min(0).default(0),
});

const snapshotSchema = z.object({
  schema_version: z.number().int().default(1),
  device_id: z.string().min(1),
  exported_at: z.string().optional(),
  active_goal_id: z.string().nullable().optional(),
  confirm_empty_wipe: z.boolean().optional(),
  goals: z.array(goalSchema).default([]),
  subjects: z.array(subjectSchema).default([]),
  sessions: z.array(sessionSchema).default([]),
  active_timer: activeTimerSchema.nullable().optional(),
});

export async function POST(req: Request) {
  const authResult = await authenticateStudySyncRequest(req);
  if (!authResult.ok) {
    return authResult.response;
  }
  const userId = authResult.user.id;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = snapshotSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      {
        ok: false,
        error: "Invalid snapshot payload.",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const payload = parsed.data;
  const deviceId = payload.device_id;

  // Safety Guard: Reject accidental empty wipes when server already holds sessions
  if (payload.sessions.length === 0 && !payload.confirm_empty_wipe) {
    const existingSessions = await db
      .select({ id: studySessions.id })
      .from(studySessions)
      .where(and(eq(studySessions.userId, userId), eq(studySessions.deviceId, deviceId)));

    if (existingSessions.length > 0) {
      return Response.json(
        {
          ok: false,
          error: `Safety guard: refusing to wipe ${existingSessions.length} existing study session(s) with an empty snapshot. Pass confirm_empty_wipe: true to force.`,
        },
        { status: 409 }
      );
    }
  }

  const allUnits = payload.subjects.flatMap((subj) =>
    subj.units.map((u) => ({
      ...u,
      subjectId: subj.id,
    }))
  );
  const totalSeconds = payload.sessions.reduce((acc, s) => acc + s.duration_seconds, 0);

  await db.transaction(async (tx) => {
    // 1. Upsert Goals
    for (const g of payload.goals) {
      await tx
        .insert(studyGoals)
        .values({
          userId,
          id: g.id,
          deviceId,
          name: g.name,
          status: g.status,
          createdAtEpoch: g.created_at ?? null,
          endedAtEpoch: g.ended_at ?? null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [studyGoals.userId, studyGoals.id],
          set: {
            deviceId,
            name: g.name,
            status: g.status,
            createdAtEpoch: g.created_at ?? null,
            endedAtEpoch: g.ended_at ?? null,
            updatedAt: new Date(),
          },
        });
    }

    // 2. Upsert Subjects
    for (const s of payload.subjects) {
      await tx
        .insert(studySubjects)
        .values({
          userId,
          id: s.id,
          goalId: s.goal_id,
          deviceId,
          name: s.name,
        })
        .onConflictDoUpdate({
          target: [studySubjects.userId, studySubjects.id],
          set: {
            goalId: s.goal_id,
            deviceId,
            name: s.name,
          },
        });
    }

    // 3. Upsert Units
    for (const u of allUnits) {
      await tx
        .insert(studyUnits)
        .values({
          userId,
          id: u.id,
          subjectId: u.subjectId,
          deviceId,
          name: u.name,
          completed: u.completed,
        })
        .onConflictDoUpdate({
          target: [studyUnits.userId, studyUnits.id],
          set: {
            subjectId: u.subjectId,
            deviceId,
            name: u.name,
            completed: u.completed,
          },
        });
    }

    // 4. Upsert Sessions
    for (const sess of payload.sessions) {
      await tx
        .insert(studySessions)
        .values({
          userId,
          id: sess.id,
          deviceId,
          goalId: sess.goal_id,
          subjectId: sess.subject_id,
          unitId: sess.unit_id ?? null,
          date: sess.date,
          startTime: sess.start_time,
          endTime: sess.end_time,
          startHour: sess.start_hour,
          durationSeconds: sess.duration_seconds,
        })
        .onConflictDoUpdate({
          target: [studySessions.userId, studySessions.id],
          set: {
            deviceId,
            goalId: sess.goal_id,
            subjectId: sess.subject_id,
            unitId: sess.unit_id ?? null,
            date: sess.date,
            startTime: sess.start_time,
            endTime: sess.end_time,
            startHour: sess.start_hour,
            durationSeconds: sess.duration_seconds,
          },
        });
    }

    // 5. Propagate deletions for this (userId, deviceId)
    const incomingSessionIds = payload.sessions.map((s) => s.id);
    if (incomingSessionIds.length > 0) {
      await tx
        .delete(studySessions)
        .where(
          and(
            eq(studySessions.userId, userId),
            eq(studySessions.deviceId, deviceId),
            notInArray(studySessions.id, incomingSessionIds)
          )
        );
    } else {
      await tx
        .delete(studySessions)
        .where(and(eq(studySessions.userId, userId), eq(studySessions.deviceId, deviceId)));
    }

    const incomingUnitIds = allUnits.map((u) => u.id);
    if (incomingUnitIds.length > 0) {
      await tx
        .delete(studyUnits)
        .where(
          and(
            eq(studyUnits.userId, userId),
            eq(studyUnits.deviceId, deviceId),
            notInArray(studyUnits.id, incomingUnitIds)
          )
        );
    } else {
      await tx
        .delete(studyUnits)
        .where(and(eq(studyUnits.userId, userId), eq(studyUnits.deviceId, deviceId)));
    }

    const incomingSubjectIds = payload.subjects.map((s) => s.id);
    if (incomingSubjectIds.length > 0) {
      await tx
        .delete(studySubjects)
        .where(
          and(
            eq(studySubjects.userId, userId),
            eq(studySubjects.deviceId, deviceId),
            notInArray(studySubjects.id, incomingSubjectIds)
          )
        );
    } else {
      await tx
        .delete(studySubjects)
        .where(and(eq(studySubjects.userId, userId), eq(studySubjects.deviceId, deviceId)));
    }

    const incomingGoalIds = payload.goals.map((g) => g.id);
    if (incomingGoalIds.length > 0) {
      await tx
        .delete(studyGoals)
        .where(
          and(
            eq(studyGoals.userId, userId),
            eq(studyGoals.deviceId, deviceId),
            notInArray(studyGoals.id, incomingGoalIds)
          )
        );
    } else {
      await tx
        .delete(studyGoals)
        .where(and(eq(studyGoals.userId, userId), eq(studyGoals.deviceId, deviceId)));
    }

    // 6. Upsert active_state
    await tx
      .insert(studyActiveState)
      .values({
        userId,
        deviceId,
        activeGoalId: payload.active_goal_id ?? null,
        timerJson: payload.active_timer ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [studyActiveState.userId, studyActiveState.deviceId],
        set: {
          activeGoalId: payload.active_goal_id ?? null,
          timerJson: payload.active_timer ?? null,
          updatedAt: new Date(),
        },
      });

    // 7. Insert sync_logs
    await tx.insert(studySyncLogs).values({
      userId,
      deviceId,
      syncedAt: new Date(),
      goalCount: payload.goals.length,
      subjectCount: payload.subjects.length,
      unitCount: allUnits.length,
      sessionCount: payload.sessions.length,
      totalSeconds,
    });

    // 8. Insert sync_backups and prune beyond last N
    await tx.insert(studySyncBackups).values({
      userId,
      deviceId,
      syncedAt: new Date(),
      payloadJson: rawBody as Record<string, unknown>,
    });

    const allBackups = await tx
      .select({ id: studySyncBackups.id })
      .from(studySyncBackups)
      .where(and(eq(studySyncBackups.userId, userId), eq(studySyncBackups.deviceId, deviceId)))
      .orderBy(desc(studySyncBackups.syncedAt));

    if (allBackups.length > MAX_BACKUPS_PER_DEVICE) {
      const toDeleteIds = allBackups.slice(MAX_BACKUPS_PER_DEVICE).map((b) => b.id);
      await tx.delete(studySyncBackups).where(inArray(studySyncBackups.id, toDeleteIds));
    }
  });

  await applyKindleProgressToSyllabus(userId);

  try {
    revalidatePath("/");
    revalidatePath("/study-tracker");
    revalidatePath("/analytics");
  } catch {
    // Ignore outside Next.js request context
  }

  return Response.json({
    ok: true,
    synced_at: new Date().toISOString(),
    device_id: deviceId,
    counts: {
      goals: payload.goals.length,
      subjects: payload.subjects.length,
      units: allUnits.length,
      sessions: payload.sessions.length,
      total_seconds: totalSeconds,
    },
  });
}
