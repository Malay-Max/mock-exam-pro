import { db } from "@/db";
import { subUnits, userSyllabusAccess } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";

export interface AccessRule {
  examId: string;
  unitId: string | null;
  subUnitId: string | null;
}

export async function getUserAccessRules(userId: string): Promise<AccessRule[]> {
  const rows = await db.query.userSyllabusAccess.findMany({
    where: eq(userSyllabusAccess.userId, userId),
  });
  return rows.map((r) => ({
    examId: r.examId,
    unitId: r.unitId,
    subUnitId: r.subUnitId,
  }));
}

export async function filterAccessibleSubUnitIds(
  userId: string,
  candidateSubUnitIds: string[]
): Promise<string[]> {
  if (candidateSubUnitIds.length === 0) return [];
  const rules = await getUserAccessRules(userId);
  if (rules.length === 0) return [];

  const wholeExamIds = new Set(
    rules.filter((r) => !r.unitId && !r.subUnitId).map((r) => r.examId)
  );
  const wholeUnitIds = new Set(
    rules.filter((r) => r.unitId && !r.subUnitId).map((r) => r.unitId!)
  );
  const directSubUnitIds = new Set(
    rules.filter((r) => r.subUnitId).map((r) => r.subUnitId!)
  );

  const subRecords = await db.query.subUnits.findMany({
    where: inArray(subUnits.id, candidateSubUnitIds),
    with: {
      unit: {
        columns: { id: true, examId: true },
      },
    },
  });

  return subRecords
    .filter(
      (s) =>
        wholeExamIds.has(s.unit.examId) ||
        wholeUnitIds.has(s.unitId) ||
        directSubUnitIds.has(s.id)
    )
    .map((s) => s.id);
}
