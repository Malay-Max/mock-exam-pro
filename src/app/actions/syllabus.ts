"use server";

import { db } from "@/db";
import { exams, units, subUnits, questions, userSyllabusProgress, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { localStore } from "@/lib/storage";
import { auth } from "@/auth";
import { getUserAccessRules } from "@/lib/access";
import { getMappedStudyStatsForExam } from "@/lib/study-mapping";

export interface SubUnitWithStats {
  id: string;
  title: string;
  orderIndex: number;
  questionCount: number;
  isCompleted: boolean;
  prescribedTexts?: string[];
  studySeconds?: number;
}

export interface UnitWithSubUnits {
  id: string;
  unitNumber: number;
  title: string;
  orderIndex: number;
  paper?: string | null;
  subUnits: SubUnitWithStats[];
  totalQuestions: number;
  completedSubUnitsCount: number;
  studySeconds?: number;
}

export interface ExamWithHierarchy {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  units: UnitWithSubUnits[];
  papers?: string[];
  totalQuestions: number;
  totalSubUnits: number;
  totalCompletedSubUnits: number;
  masteryPercentage: number;
  studySeconds?: number;
}

const isUuid = (id?: string | null) =>
  !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

export async function getExams() {
  try {
    const session = await auth();
    const role = (session?.user as { role?: string } | undefined)?.role;
    const userId = session?.user?.id;

    const list = await db.query.exams.findMany({
      where: eq(exams.isPublished, true),
      orderBy: (exams, { desc }) => [desc(exams.createdAt)],
    });

    if (role !== "admin" && isUuid(userId)) {
      const rules = await getUserAccessRules(userId!);
      const allowedExamIds = new Set(rules.map((r) => r.examId));
      return { success: true, exams: list.filter((e) => allowedExamIds.has(e.id)) };
    }

    return { success: true, exams: list };
  } catch (error) {
    console.warn("DB offline, loading exams from local store");
    return { success: true, exams: localStore.getExams() };
  }
}

export async function getExamSyllabus(
  examId: string,
  userId?: string
): Promise<{ success: boolean; exam?: ExamWithHierarchy; error?: string }> {
  try {
    if (!isUuid(examId)) {
      const localHierarchy = localStore.getExamHierarchy(examId);
      if (localHierarchy) {
        return { success: true, exam: localHierarchy };
      }
      return { success: false, error: "Exam not found" };
    }

    const session = await auth();
    const role = (session?.user as { role?: string } | undefined)?.role;
    const effectiveUserId = userId || session?.user?.id;
    const validUserId = isUuid(effectiveUserId) ? effectiveUserId : undefined;

    const examRecord = await db.query.exams.findFirst({
      where: eq(exams.id, examId),
      with: {
        units: {
          orderBy: (units, { asc }) => [asc(units.orderIndex)],
          with: {
            subUnits: {
              orderBy: (subUnits, { asc }) => [asc(subUnits.orderIndex)],
              with: {
                questions: {
                  columns: { id: true },
                },
                ...(validUserId
                  ? {
                      progress: {
                        where: eq(userSyllabusProgress.userId, validUserId),
                      },
                    }
                  : {}),
              },
            },
          },
        },
      },
    });

    if (!examRecord) {
      const localHierarchy = localStore.getExamHierarchy(examId);
      if (localHierarchy) {
        return { success: true, exam: localHierarchy };
      }
      return { success: false, error: "Exam not found" };
    }

    let visibleUnits = examRecord.units;
    if (role !== "admin" && validUserId) {
      const rules = await getUserAccessRules(validUserId);
      const examRules = rules.filter((r) => r.examId === examId);
      if (examRules.length === 0) {
        return { success: false, error: "Access not granted for this exam" };
      }

      const hasWholeExam = examRules.some((r) => !r.unitId && !r.subUnitId);
      if (!hasWholeExam) {
        const grantedUnitIds = new Set(
          examRules.filter((r) => r.unitId && !r.subUnitId).map((r) => r.unitId!)
        );
        const grantedSubUnitIds = new Set(
          examRules.filter((r) => r.subUnitId).map((r) => r.subUnitId!)
        );

        visibleUnits = examRecord.units
          .map((unit) => {
            if (grantedUnitIds.has(unit.id)) return unit;
            const allowedSubs = unit.subUnits.filter((s) => grantedSubUnitIds.has(s.id));
            if (allowedSubs.length === 0) return null;
            return { ...unit, subUnits: allowedSubs };
          })
          .filter((u): u is NonNullable<typeof u> => u !== null);
      }
    }

    let studyStats = {
      totalExamSeconds: 0,
      unitSecondsById: {} as Record<string, number>,
      subUnitSecondsById: {} as Record<string, number>,
    };

    if (validUserId) {
      const userRow = await db.query.users.findFirst({
        where: eq(users.id, validUserId),
        columns: { studySyncEnabled: true },
      });
      if (userRow?.studySyncEnabled) {
        studyStats = await getMappedStudyStatsForExam(
          validUserId,
          examId,
          visibleUnits.map((u) => ({
            id: u.id,
            title: u.title,
            subUnits: u.subUnits.map((s) => ({ id: s.id, title: s.title })),
          }))
        );
      }
    }

    let examTotalQuestions = 0;
    let examTotalSubUnits = 0;
    let examCompletedSubUnits = 0;

    const formattedUnits: UnitWithSubUnits[] = visibleUnits.map((unit) => {
      let unitTotalQuestions = 0;
      let unitCompletedCount = 0;

      const formattedSubUnits: SubUnitWithStats[] = unit.subUnits.map((sub) => {
        const qCount = sub.questions.length;
        const isDone = sub.progress && sub.progress.length > 0 ? sub.progress[0].isCompleted : false;

        unitTotalQuestions += qCount;
        examTotalQuestions += qCount;
        examTotalSubUnits += 1;
        if (isDone) {
          unitCompletedCount += 1;
          examCompletedSubUnits += 1;
        }

        let parsedTexts: string[] = [];
        if ((sub as any).prescribedTexts) {
          try {
            parsedTexts = typeof (sub as any).prescribedTexts === "string"
              ? JSON.parse((sub as any).prescribedTexts)
              : (sub as any).prescribedTexts;
          } catch {
            parsedTexts = String((sub as any).prescribedTexts).split(",").map((t: string) => t.trim());
          }
        }

        return {
          id: sub.id,
          title: sub.title,
          orderIndex: sub.orderIndex,
          questionCount: qCount,
          isCompleted: isDone,
          prescribedTexts: parsedTexts,
          studySeconds: studyStats.subUnitSecondsById[sub.id] ?? 0,
        };
      });

      return {
        id: unit.id,
        unitNumber: unit.unitNumber,
        title: unit.title,
        orderIndex: unit.orderIndex,
        paper: (unit as any).paper || null,
        subUnits: formattedSubUnits,
        totalQuestions: unitTotalQuestions,
        completedSubUnitsCount: unitCompletedCount,
        studySeconds: studyStats.unitSecondsById[unit.id] ?? 0,
      };
    });

    const masteryPercentage =
      examTotalSubUnits > 0 ? Math.round((examCompletedSubUnits / examTotalSubUnits) * 100) : 0;

    const papers = Array.from(
      new Set(
        formattedUnits
          .map((u) => u.paper)
          .filter((p): p is string => Boolean(p && p.trim().length > 0))
      )
    );

    return {
      success: true,
      exam: {
        id: examRecord.id,
        title: examRecord.title,
        slug: examRecord.slug,
        description: examRecord.description,
        units: formattedUnits,
        papers,
        totalQuestions: examTotalQuestions,
        totalSubUnits: examTotalSubUnits,
        totalCompletedSubUnits: examCompletedSubUnits,
        masteryPercentage,
        studySeconds: studyStats.totalExamSeconds,
      },
    };
  } catch (error) {
    console.error("getExamSyllabus DB error:", (error as Error).message);
    const localHierarchy = localStore.getExamHierarchy(examId);
    if (localHierarchy) {
      return { success: true, exam: localHierarchy };
    }
    return { success: false, error: "Failed to load syllabus" };
  }
}

export async function toggleSubUnitDone(subUnitId: string, userId: string, isCompleted: boolean) {
  try {
    const session = await auth();
    let effectiveUserId = session?.user?.id || (userId && userId !== "default-user-id" ? userId : undefined);

    if (!effectiveUserId) {
      const defaultUser = await db.query.users.findFirst();
      effectiveUserId = defaultUser?.id;
    }

    if (!effectiveUserId) {
      localStore.toggleSubUnitDone(subUnitId, isCompleted);
      return { success: true };
    }

    const existing = await db.query.userSyllabusProgress.findFirst({
      where: (prog, { and, eq }) => and(eq(prog.subUnitId, subUnitId), eq(prog.userId, effectiveUserId!)),
    });

    if (existing) {
      await db
        .update(userSyllabusProgress)
        .set({
          isCompleted,
          completedAt: isCompleted ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(eq(userSyllabusProgress.id, existing.id));
    } else {
      await db.insert(userSyllabusProgress).values({
        userId: effectiveUserId,
        subUnitId,
        isCompleted,
        completedAt: isCompleted ? new Date() : null,
      });
    }

    return { success: true };
  } catch (error) {
    console.warn("DB offline, updating sub-unit status in local store");
    localStore.toggleSubUnitDone(subUnitId, isCompleted);
    return { success: true };
  }
}
