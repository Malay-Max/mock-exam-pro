import { NextRequest } from "next/server";
import { z } from "zod";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  errorNotebook,
  examResponses,
  examSessions,
  questions,
  users,
} from "@/db/schema";
import {
  authenticateEmbedRequest,
  buildEmbedJsonResponse,
  decryptEmbedPayload,
  EncryptedEnvelope,
  getEmbedCorsHeaders,
  getEmbedSecret,
} from "@/lib/embed-crypto";

export const dynamic = "force-dynamic";

const submitSchema = z.object({
  user_email: z.string().email().optional().nullable(),
  session_type: z.enum(["timed_exam", "instant_quiz"]).default("instant_quiz"),
  time_spent_seconds: z.number().int().min(0).default(0),
  duration_seconds: z.number().int().min(0).optional(),
  answers: z
    .array(
      z.object({
        question_id: z.string().uuid(),
        selected_option_key: z.enum(["A", "B", "C", "D"]).nullable().optional(),
        is_marked_for_review: z.boolean().optional(),
      })
    )
    .min(1),
});

export async function OPTIONS(req: NextRequest) {
  return new Response(null, { status: 204, headers: getEmbedCorsHeaders(req) });
}

export async function POST(req: NextRequest) {
  const authResult = authenticateEmbedRequest(req);
  if (!authResult.ok) return authResult.response!;

  const corsHeaders = getEmbedCorsHeaders(req);

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: corsHeaders }
    );
  }

  let bodyObj = rawBody;
  if (
    rawBody &&
    typeof rawBody === "object" &&
    "alg" in rawBody &&
    (rawBody as EncryptedEnvelope).alg === "A256GCM"
  ) {
    const secret = getEmbedSecret();
    if (!secret) {
      return Response.json(
        { error: "Server embed secret not configured for decryption" },
        { status: 500, headers: corsHeaders }
      );
    }
    try {
      bodyObj = decryptEmbedPayload(rawBody as EncryptedEnvelope, secret);
    } catch {
      return Response.json(
        { error: "Failed to decrypt submission payload" },
        { status: 400, headers: corsHeaders }
      );
    }
  }

  const parsed = submitSchema.safeParse(bodyObj);
  if (!parsed.success) {
    return Response.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400, headers: corsHeaders }
    );
  }

  const { user_email, session_type, time_spent_seconds, duration_seconds, answers } =
    parsed.data;

  // If no user_email is provided or no matching MockExam Pro account exists, do not record.
  if (!user_email) {
    return buildEmbedJsonResponse(req, {
      ok: true,
      recorded: false,
      reason: "no_user_email",
    });
  }

  const matchedUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = lower(${user_email.trim()})`)
    .limit(1);

  if (matchedUsers.length === 0) {
    return buildEmbedJsonResponse(req, {
      ok: true,
      recorded: false,
      reason: "no_matching_user",
    });
  }

  const userId = matchedUsers[0].id;
  const questionIds = Array.from(new Set(answers.map((a) => a.question_id)));

  const dbQuestions = await db
    .select({ id: questions.id, correctOptionKey: questions.correctOptionKey })
    .from(questions)
    .where(inArray(questions.id, questionIds));

  const correctKeyById = new Map(dbQuestions.map((q) => [q.id, q.correctOptionKey]));

  let correctCount = 0;
  let incorrectCount = 0;
  let unattemptedCount = 0;

  const responseRows: {
    questionId: string;
    selectedOptionKey: string | null;
    isCorrect: boolean | null;
    isMarkedForReview: boolean;
    timeSpentSeconds: number;
  }[] = [];

  for (const ans of answers) {
    const correctKey = correctKeyById.get(ans.question_id);
    if (!correctKey) continue;

    const selected = ans.selected_option_key ?? null;
    const isMarked = Boolean(ans.is_marked_for_review);

    if (!selected) {
      unattemptedCount += 1;
      responseRows.push({
        questionId: ans.question_id,
        selectedOptionKey: null,
        isCorrect: null,
        isMarkedForReview: isMarked,
        timeSpentSeconds: 0,
      });
    } else if (selected === correctKey) {
      correctCount += 1;
      responseRows.push({
        questionId: ans.question_id,
        selectedOptionKey: selected,
        isCorrect: true,
        isMarkedForReview: isMarked,
        timeSpentSeconds: 0,
      });
    } else {
      incorrectCount += 1;
      responseRows.push({
        questionId: ans.question_id,
        selectedOptionKey: selected,
        isCorrect: false,
        isMarkedForReview: isMarked,
        timeSpentSeconds: 0,
      });
    }
  }

  if (responseRows.length === 0) {
    return Response.json(
      { error: "None of the submitted question_ids exist" },
      { status: 400, headers: corsHeaders }
    );
  }

  const finalScore = Number((correctCount * 1.0 - incorrectCount * 0.33).toFixed(2));

  const [createdSession] = await db
    .insert(examSessions)
    .values({
      userId,
      sessionType: session_type,
      totalQuestions: responseRows.length,
      correctCount,
      incorrectCount,
      unattemptedCount,
      score: finalScore,
      durationSeconds: duration_seconds ?? (time_spent_seconds || 60),
      timeSpentSeconds: time_spent_seconds || 60,
      isCompleted: true,
    })
    .returning({ id: examSessions.id });

  await db.insert(examResponses).values(
    responseRows.map((r) => ({
      sessionId: createdSession.id,
      questionId: r.questionId,
      selectedOptionKey: r.selectedOptionKey,
      isCorrect: r.isCorrect,
      isMarkedForReview: r.isMarkedForReview,
      timeSpentSeconds: r.timeSpentSeconds,
    }))
  );

  // Sync mistakes & SRS progress to Error Notebook
  for (const r of responseRows) {
    if (r.isCorrect === false) {
      const existing = await db.query.errorNotebook.findFirst({
        where: and(
          eq(errorNotebook.questionId, r.questionId),
          eq(errorNotebook.userId, userId)
        ),
      });

      if (existing) {
        await db
          .update(errorNotebook)
          .set({
            status: "review",
            consecutiveCorrect: 0,
            intervalDays: 1,
            nextReviewAt: new Date(Date.now() + 86400000),
            lastAttemptedAt: new Date(),
          })
          .where(eq(errorNotebook.id, existing.id));
      } else {
        await db.insert(errorNotebook).values({
          userId,
          questionId: r.questionId,
          status: "review",
          consecutiveCorrect: 0,
          easeFactor: 2.5,
          intervalDays: 1,
          nextReviewAt: new Date(Date.now() + 86400000),
        });
      }
    } else if (r.isCorrect === true) {
      const existing = await db.query.errorNotebook.findFirst({
        where: and(
          eq(errorNotebook.questionId, r.questionId),
          eq(errorNotebook.userId, userId)
        ),
      });

      if (existing && existing.status === "review") {
        const nextStreak = existing.consecutiveCorrect + 1;
        const isMastered = nextStreak >= 3;
        const nextInterval = existing.intervalDays * existing.easeFactor;
        await db
          .update(errorNotebook)
          .set({
            consecutiveCorrect: nextStreak,
            status: isMastered ? "mastered" : "review",
            intervalDays: Math.round(nextInterval),
            nextReviewAt: new Date(Date.now() + Math.round(nextInterval) * 86400000),
            lastAttemptedAt: new Date(),
          })
          .where(eq(errorNotebook.id, existing.id));
      }
    }
  }

  return buildEmbedJsonResponse(req, {
    ok: true,
    recorded: true,
    session_id: createdSession.id,
    score: finalScore,
    correct_count: correctCount,
    incorrect_count: incorrectCount,
    unattempted_count: unattemptedCount,
    total_questions: responseRows.length,
  });
}
