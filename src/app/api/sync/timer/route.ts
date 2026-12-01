import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { studyActiveState } from "@/db/schema";
import { authenticateStudySyncRequest } from "@/lib/study-sync-auth";

export const dynamic = "force-dynamic";

const timerPayloadSchema = z.object({
  device_id: z.string().min(1),
  active_goal_id: z.string().nullable().optional(),
  active_timer: z
    .object({
      running: z.boolean(),
      paused: z.boolean().default(false),
      goal_id: z.string().nullable().optional(),
      subject_id: z.string().nullable().optional(),
      unit_id: z.string().nullable().optional(),
      start_time: z.number().int().nullable().optional(),
      elapsed_seconds: z.number().int().min(0).default(0),
    })
    .nullable(),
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

  const parsed = timerPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { ok: false, error: "Invalid timer payload.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { device_id, active_goal_id, active_timer } = parsed.data;

  await db
    .insert(studyActiveState)
    .values({
      userId,
      deviceId: device_id,
      activeGoalId: active_goal_id ?? active_timer?.goal_id ?? null,
      timerJson: active_timer,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [studyActiveState.userId, studyActiveState.deviceId],
      set: {
        activeGoalId: active_goal_id ?? active_timer?.goal_id ?? null,
        timerJson: active_timer,
        updatedAt: new Date(),
      },
    });

  try {
    revalidatePath("/");
    revalidatePath("/study-tracker");
  } catch {
    // Ignore outside Next.js request context
  }

  return Response.json({
    ok: true,
    updated_at: new Date().toISOString(),
    device_id,
  });
}
