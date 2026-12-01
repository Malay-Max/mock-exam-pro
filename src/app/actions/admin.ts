"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { exams, units, subUnits, questions, options, users, userSyllabusAccess } from "@/db/schema";
import { eq, asc, desc } from "drizzle-orm";
import { ParsedQuestion } from "@/lib/parser";
import { localStore } from "@/lib/storage";
import { auth } from "@/auth";
import { generateStudySyncToken } from "@/lib/study-sync-auth";

const isUuid = (id?: string | null) =>
  !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

async function requireAdmin() {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (!session?.user || role !== "admin") {
    throw new Error("Unauthorized: Admin access required.");
  }
  return session.user;
}

function revalidateAppPaths() {
  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath("/notebook");
  revalidatePath("/analytics");
}

export async function createExam(title: string, slug: string, description?: string) {
  await requireAdmin();
  try {
    const [exam] = await db
      .insert(exams)
      .values({
        title,
        slug: slug.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        description,
        isPublished: true,
      })
      .returning();
    return { success: true, exam };
  } catch (error) {
    console.warn("DB offline, creating exam in local store:", (error as Error).message);
    const localExam = localStore.createExam(title, slug, description);
    return { success: true, exam: localExam };
  }
}

export async function createUnit(examId: string, unitNumber: number, title: string, paper?: string) {
  await requireAdmin();
  try {
    const [unit] = await db
      .insert(units)
      .values({
        examId,
        unitNumber,
        title,
        paper: paper ? paper.trim() : null,
        orderIndex: unitNumber,
      })
      .returning();
    revalidateAppPaths();
    return { success: true, unit };
  } catch (error) {
    console.warn("DB offline, creating unit in local store:", (error as Error).message);
    const localUnit = localStore.createUnit(examId, unitNumber, title, paper);
    return { success: true, unit: localUnit };
  }
}

export async function createSubUnit(unitId: string, title: string, prescribedTexts?: string[]) {
  await requireAdmin();
  try {
    const [subUnit] = await db
      .insert(subUnits)
      .values({
        unitId,
        title,
        prescribedTexts: prescribedTexts ? JSON.stringify(prescribedTexts) : null,
      })
      .returning();
    revalidateAppPaths();
    return { success: true, subUnit };
  } catch (error) {
    console.warn("DB offline, creating sub-unit in local store:", (error as Error).message);
    const localSub = localStore.createSubUnit(unitId, title, prescribedTexts);
    return { success: true, subUnit: localSub };
  }
}

export async function updateExam(examId: string, title: string, description?: string) {
  await requireAdmin();
  try {
    await db
      .update(exams)
      .set({
        title,
        description: description !== undefined ? description : undefined,
      })
      .where(eq(exams.id, examId));
    revalidateAppPaths();
    return { success: true };
  } catch (error) {
    console.warn("DB offline, updating exam in local store");
    localStore.updateExam(examId, title, description);
    return { success: true };
  }
}

export async function deleteExam(examId: string) {
  await requireAdmin();
  try {
    if (!isUuid(examId)) {
      localStore.deleteExam(examId);
      revalidateAppPaths();
      return { success: true };
    }
    await db.delete(exams).where(eq(exams.id, examId));
    revalidateAppPaths();
    return { success: true };
  } catch (error) {
    console.warn("DB offline, deleting exam in local store");
    localStore.deleteExam(examId);
    return { success: true };
  }
}

export async function updateUnit(unitId: string, title: string, unitNumber?: number, paper?: string | null) {
  await requireAdmin();
  try {
    await db
      .update(units)
      .set({
        title,
        unitNumber: unitNumber !== undefined ? unitNumber : undefined,
        paper: paper !== undefined ? (paper ? paper.trim() : null) : undefined,
      })
      .where(eq(units.id, unitId));
    revalidateAppPaths();
    return { success: true };
  } catch (error) {
    console.warn("DB offline, updating unit in local store");
    localStore.updateUnit(unitId, title, unitNumber, paper);
    return { success: true };
  }
}

export async function deleteUnit(unitId: string) {
  await requireAdmin();
  try {
    await db.delete(units).where(eq(units.id, unitId));
    revalidateAppPaths();
    return { success: true };
  } catch (error) {
    console.warn("DB offline, deleting unit in local store");
    localStore.deleteUnit(unitId);
    return { success: true };
  }
}

export async function updateSubUnit(subUnitId: string, title: string, prescribedTexts?: string[]) {
  await requireAdmin();
  try {
    await db
      .update(subUnits)
      .set({
        title,
        prescribedTexts: prescribedTexts !== undefined ? (prescribedTexts.length > 0 ? JSON.stringify(prescribedTexts) : null) : undefined,
      })
      .where(eq(subUnits.id, subUnitId));
    revalidateAppPaths();
    return { success: true };
  } catch (error) {
    console.warn("DB offline, updating sub-unit in local store");
    localStore.updateSubUnit(subUnitId, title, prescribedTexts);
    return { success: true };
  }
}

export async function deleteSubUnit(subUnitId: string) {
  await requireAdmin();
  try {
    await db.delete(subUnits).where(eq(subUnits.id, subUnitId));
    revalidateAppPaths();
    return { success: true };
  } catch (error) {
    console.warn("DB offline, deleting sub-unit in local store");
    localStore.deleteSubUnit(subUnitId);
    return { success: true };
  }
}

export async function batchImportQuestions(subUnitId: string, parsedQuestions: ParsedQuestion[]) {
  await requireAdmin();
  try {
    if (!isUuid(subUnitId)) {
      const count = localStore.batchImportQuestions(subUnitId, parsedQuestions);
      revalidateAppPaths();
      return { success: true, importedCount: count };
    }

    let importedCount = 0;

    for (const q of parsedQuestions) {
      if (q.errors && q.errors.length > 0) continue; // skip invalid questions

      const [qRecord] = await db
        .insert(questions)
        .values({
          subUnitId,
          stem: q.stem,
          correctOptionKey: q.correctOptionKey,
          explanation: q.explanation || null,
        })
        .returning();

      for (const opt of q.options) {
        await db.insert(options).values({
          questionId: qRecord.id,
          key: opt.key,
          text: opt.text,
        });
      }
      importedCount += 1;
    }

    revalidateAppPaths();
    return { success: true, importedCount };
  } catch (error) {
    console.warn("DB offline, importing questions into local store:", (error as Error).message);
    const count = localStore.batchImportQuestions(subUnitId, parsedQuestions);
    return { success: true, importedCount: count };
  }
}

export async function getSubUnitQuestions(subUnitId: string) {
  await requireAdmin();
  try {
    if (!isUuid(subUnitId)) {
      const localQs = localStore.getQuestionsForSubUnits([subUnitId], 200);
      return { success: true, questions: localQs };
    }

    const qList = await db.query.questions.findMany({
      where: eq(questions.subUnitId, subUnitId),
      with: {
        options: {
          orderBy: (options, { asc }) => [asc(options.key)],
        },
      },
      orderBy: [desc(questions.createdAt)],
    });

    return { success: true, questions: qList };
  } catch (error) {
    console.warn("DB offline, fetching sub-unit questions from local store");
    const localQs = localStore.getQuestionsForSubUnits([subUnitId], 200);
    return { success: true, questions: localQs };
  }
}

export async function updateQuestion(
  questionId: string,
  stem: string,
  opts: { id: string; key: string; text: string }[],
  correctOptionKey: string,
  explanation?: string
) {
  await requireAdmin();
  try {
    if (!isUuid(questionId)) {
      localStore.updateQuestion(
        questionId,
        stem,
        opts,
        correctOptionKey as "A" | "B" | "C" | "D",
        explanation
      );
      revalidateAppPaths();
      return { success: true };
    }

    await db
      .update(questions)
      .set({
        stem,
        correctOptionKey,
        explanation: explanation || null,
      })
      .where(eq(questions.id, questionId));

    for (const opt of opts) {
      if (isUuid(opt.id)) {
        await db
          .update(options)
          .set({ text: opt.text })
          .where(eq(options.id, opt.id));
      }
    }

    revalidateAppPaths();
    return { success: true };
  } catch (error) {
    localStore.updateQuestion(
      questionId,
      stem,
      opts,
      correctOptionKey as "A" | "B" | "C" | "D",
      explanation
    );
    return { success: true };
  }
}

export async function deleteQuestion(questionId: string) {
  await requireAdmin();
  try {
    if (!isUuid(questionId)) {
      localStore.deleteQuestion(questionId);
      revalidateAppPaths();
      return { success: true };
    }

    await db.delete(questions).where(eq(questions.id, questionId));
    revalidateAppPaths();
    return { success: true };
  } catch (error) {
    localStore.deleteQuestion(questionId);
    return { success: true };
  }
}

export interface AdminUserRecord {
  id: string;
  fullName: string;
  email: string;
  role: "admin" | "student";
  studySyncEnabled: boolean;
  studySyncToken: string | null;
  createdAt: Date;
  accessRules: { examId: string; unitId: string | null; subUnitId: string | null }[];
}

export async function getUsersWithAccess(): Promise<{
  success: boolean;
  users: AdminUserRecord[];
}> {
  await requireAdmin();
  try {
    const userRows = await db.query.users.findMany({
      orderBy: [desc(users.createdAt)],
    });
    const accessRows = await db.query.userSyllabusAccess.findMany();

    const formatted: AdminUserRecord[] = userRows.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      role: u.role,
      studySyncEnabled: u.studySyncEnabled,
      studySyncToken: u.studySyncToken,
      createdAt: u.createdAt,
      accessRules: accessRows
        .filter((a) => a.userId === u.id)
        .map((a) => ({
          examId: a.examId,
          unitId: a.unitId,
          subUnitId: a.subUnitId,
        })),
    }));

    return { success: true, users: formatted };
  } catch (error) {
    console.warn("Failed to load users with access:", (error as Error).message);
    return { success: true, users: [] };
  }
}

export async function updateUserRole(userId: string, role: "admin" | "student") {
  const currentAdmin = await requireAdmin();
  if (!isUuid(userId)) {
    return { success: false, error: "Invalid user ID" };
  }
  if (currentAdmin.id === userId && role !== "admin") {
    return { success: false, error: "You cannot demote your own admin account." };
  }

  await db.update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, userId));
  revalidateAppPaths();
  return { success: true };
}

export async function saveUserSyllabusAccess(
  userId: string,
  rules: { examId: string; unitId?: string | null; subUnitId?: string | null }[]
) {
  await requireAdmin();
  if (!isUuid(userId)) {
    return { success: false, error: "Invalid user ID" };
  }

  await db.delete(userSyllabusAccess).where(eq(userSyllabusAccess.userId, userId));

  const validRules = rules.filter((r) => isUuid(r.examId));
  if (validRules.length > 0) {
    await db.insert(userSyllabusAccess).values(
      validRules.map((r) => ({
        userId,
        examId: r.examId,
        unitId: r.unitId && isUuid(r.unitId) ? r.unitId : null,
        subUnitId: r.subUnitId && isUuid(r.subUnitId) ? r.subUnitId : null,
      }))
    );
  }

  revalidateAppPaths();
  return { success: true };
}

export async function toggleUserStudySync(
  userId: string,
  enabled: boolean
): Promise<{
  success: boolean;
  error?: string;
  studySyncEnabled?: boolean;
  studySyncToken?: string | null;
}> {
  await requireAdmin();
  if (!isUuid(userId)) {
    return { success: false, error: "Invalid user ID" };
  }

  const [existing] = await db
    .select({ id: users.id, studySyncToken: users.studySyncToken })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!existing) {
    return { success: false, error: "User not found" };
  }

  const nextToken =
    enabled && !existing.studySyncToken
      ? generateStudySyncToken()
      : existing.studySyncToken;

  await db
    .update(users)
    .set({
      studySyncEnabled: enabled,
      studySyncToken: nextToken,
    })
    .where(eq(users.id, userId));

  revalidateAppPaths();
  return {
    success: true,
    studySyncEnabled: enabled,
    studySyncToken: nextToken,
  };
}

export async function regenerateUserStudySyncToken(
  userId: string
): Promise<{
  success: boolean;
  error?: string;
  studySyncToken?: string;
}> {
  await requireAdmin();
  if (!isUuid(userId)) {
    return { success: false, error: "Invalid user ID" };
  }

  const newToken = generateStudySyncToken();
  const updated = await db
    .update(users)
    .set({ studySyncToken: newToken })
    .where(eq(users.id, userId))
    .returning({ id: users.id });

  if (updated.length === 0) {
    return { success: false, error: "User not found" };
  }

  revalidateAppPaths();
  return {
    success: true,
    studySyncToken: newToken,
  };
}
