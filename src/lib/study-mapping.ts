import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  studySessions,
  studySyllabusMappings,
  studyUnits,
  subUnits,
  userSyllabusProgress,
} from "@/db/schema";

export interface MappingRecord {
  id?: string;
  kindleType: "goal" | "subject" | "unit";
  kindleId: string;
  examId: string;
  unitId: string | null;
  subUnitId: string | null;
}

export interface ExamUnitHierarchyLite {
  id: string;
  title: string;
  subUnits: { id: string; title: string }[];
}

export interface KindleItemLite {
  kindleType: "goal" | "subject" | "unit";
  kindleId: string;
  label: string;
  parentLabel?: string;
}

const STOP_WORDS = new Set([
  "of",
  "and",
  "the",
  "in",
  "to",
  "for",
  "with",
  "on",
  "a",
  "an",
  "unit",
  "paper",
  "period",
  "age",
  "literature",
  "literatures",
  "english",
]);

const ALIAS_REPLACEMENTS: [RegExp, string][] = [
  [/\bcritism\b/g, "criticism"],
  [/\bict\b/g, "information communication technology"],
  [/\bpol\b/g, "politics"],
];

export function normalizeForMatch(input: string): string {
  let s = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^unit\s*\d+\s*[:.\-]?\s*/i, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  for (const [pattern, replacement] of ALIAS_REPLACEMENTS) {
    s = s.replace(pattern, replacement);
  }
  return s.trim();
}

function tokenize(norm: string): string[] {
  return norm
    .split(" ")
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

export function scoreLabelMatch(kindleLabel: string, webLabel: string): number {
  const kNorm = normalizeForMatch(kindleLabel);
  const wNorm = normalizeForMatch(webLabel);
  if (!kNorm || !wNorm) return 0;
  if (kNorm === wNorm) return 1.0;

  if (wNorm.includes(kNorm) && kNorm.length >= 4) return 0.88;
  if (kNorm.includes(wNorm) && wNorm.length >= 4) return 0.85;

  const kTokens = tokenize(kNorm);
  const wTokens = tokenize(wNorm);
  if (kTokens.length === 0 || wTokens.length === 0) return 0;

  const wSet = new Set(wTokens);
  let overlap = 0;
  for (const t of kTokens) {
    if (wSet.has(t)) {
      overlap += 1;
    } else if (t.length >= 5) {
      for (const wt of wTokens) {
        if (wt.startsWith(t.slice(0, 5)) || t.startsWith(wt.slice(0, 5))) {
          overlap += 0.7;
          break;
        }
      }
    }
  }

  return overlap / Math.max(kTokens.length, Math.min(wTokens.length, kTokens.length + 2));
}

export function suggestSyllabusMappings(
  kindleItems: KindleItemLite[],
  examUnits: ExamUnitHierarchyLite[]
): Map<string, { unitId: string | null; subUnitId: string | null; score: number }> {
  const suggestions = new Map<
    string,
    { unitId: string | null; subUnitId: string | null; score: number }
  >();

  for (const item of kindleItems) {
    if (item.kindleType === "goal") continue;

    let bestScore = 0;
    let bestUnitId: string | null = null;
    let bestSubUnitId: string | null = null;

    for (const unit of examUnits) {
      const unitScore = scoreLabelMatch(item.label, unit.title);
      if (unitScore > bestScore) {
        bestScore = unitScore;
        bestUnitId = unit.id;
        bestSubUnitId = null;
      }

      for (const sub of unit.subUnits) {
        const subScore = scoreLabelMatch(item.label, sub.title);
        // Slightly prefer exact/strong sub-unit matches over unit matches
        const weighted = subScore >= 0.85 ? subScore + 0.05 : subScore;
        if (weighted > bestScore) {
          bestScore = weighted;
          bestUnitId = unit.id;
          bestSubUnitId = sub.id;
        }
      }
    }

    if (bestScore >= 0.55 && bestUnitId) {
      suggestions.set(`${item.kindleType}:${item.kindleId}`, {
        unitId: bestUnitId,
        subUnitId: bestSubUnitId,
        score: bestScore,
      });
    }
  }

  return suggestions;
}

export interface SessionLite {
  goalId: string;
  subjectId: string;
  unitId: string | null;
  durationSeconds: number;
}

export function computeMappedStudyStats(
  sessions: SessionLite[],
  mappings: MappingRecord[],
  examUnits: ExamUnitHierarchyLite[]
): {
  totalExamSeconds: number;
  unitSecondsById: Record<string, number>;
  subUnitSecondsById: Record<string, number>;
} {
  const subUnitToUnitId = new Map<string, string>();
  for (const u of examUnits) {
    for (const s of u.subUnits) {
      subUnitToUnitId.set(s.id, u.id);
    }
  }

  const unitMap = new Map<string, MappingRecord[]>();
  const subjectMap = new Map<string, MappingRecord[]>();
  const goalMap = new Map<string, MappingRecord[]>();

  for (const m of mappings) {
    const bucket =
      m.kindleType === "unit"
        ? unitMap
        : m.kindleType === "subject"
        ? subjectMap
        : goalMap;
    const list = bucket.get(m.kindleId) ?? [];
    list.push(m);
    bucket.set(m.kindleId, list);
  }

  let totalExamSeconds = 0;
  const unitSecondsById: Record<string, number> = {};
  const subUnitSecondsById: Record<string, number> = {};

  for (const session of sessions) {
    if (session.durationSeconds <= 0) continue;

    // Most-specific mapping wins to prevent double-counting
    const matched =
      (session.unitId ? unitMap.get(session.unitId) : undefined) ??
      subjectMap.get(session.subjectId) ??
      goalMap.get(session.goalId);

    if (!matched || matched.length === 0) continue;

    totalExamSeconds += session.durationSeconds;

    const creditedUnits = new Set<string>();
    const creditedSubUnits = new Set<string>();

    for (const m of matched) {
      if (m.subUnitId) {
        creditedSubUnits.add(m.subUnitId);
        const parentUnitId = m.unitId ?? subUnitToUnitId.get(m.subUnitId);
        if (parentUnitId) creditedUnits.add(parentUnitId);
      } else if (m.unitId) {
        creditedUnits.add(m.unitId);
      }
    }

    for (const uId of creditedUnits) {
      unitSecondsById[uId] = (unitSecondsById[uId] ?? 0) + session.durationSeconds;
    }
    for (const sId of creditedSubUnits) {
      subUnitSecondsById[sId] = (subUnitSecondsById[sId] ?? 0) + session.durationSeconds;
    }
  }

  return { totalExamSeconds, unitSecondsById, subUnitSecondsById };
}

export async function getMappedStudyStatsForExam(
  userId: string,
  examId: string,
  examUnits: ExamUnitHierarchyLite[]
) {
  const [mappings, sessions] = await Promise.all([
    db
      .select({
        id: studySyllabusMappings.id,
        kindleType: studySyllabusMappings.kindleType,
        kindleId: studySyllabusMappings.kindleId,
        examId: studySyllabusMappings.examId,
        unitId: studySyllabusMappings.unitId,
        subUnitId: studySyllabusMappings.subUnitId,
      })
      .from(studySyllabusMappings)
      .where(
        and(
          eq(studySyllabusMappings.userId, userId),
          eq(studySyllabusMappings.examId, examId)
        )
      ),
    db
      .select({
        goalId: studySessions.goalId,
        subjectId: studySessions.subjectId,
        unitId: studySessions.unitId,
        durationSeconds: studySessions.durationSeconds,
      })
      .from(studySessions)
      .where(eq(studySessions.userId, userId)),
  ]);

  return computeMappedStudyStats(
    sessions,
    mappings.map((m) => ({
      ...m,
      kindleType: m.kindleType as "goal" | "subject" | "unit",
    })),
    examUnits
  );
}

/**
 * Syncs Kindle unit completion -> main syllabus userSyllabusProgress.
 * Since units/topics are ticked off solely via the Kindle app, this acts as
 * the authoritative state for the user's syllabus completion.
 */
export async function applyKindleProgressToSyllabus(userId: string): Promise<void> {
  const [completedKindleUnits, mappings, existingProgress] = await Promise.all([
    db
      .select({ id: studyUnits.id })
      .from(studyUnits)
      .where(and(eq(studyUnits.userId, userId), eq(studyUnits.completed, true))),
    db
      .select({
        kindleType: studySyllabusMappings.kindleType,
        kindleId: studySyllabusMappings.kindleId,
        unitId: studySyllabusMappings.unitId,
        subUnitId: studySyllabusMappings.subUnitId,
      })
      .from(studySyllabusMappings)
      .where(
        and(
          eq(studySyllabusMappings.userId, userId),
          eq(studySyllabusMappings.kindleType, "unit")
        )
      ),
    db
      .select({
        id: userSyllabusProgress.id,
        subUnitId: userSyllabusProgress.subUnitId,
        isCompleted: userSyllabusProgress.isCompleted,
      })
      .from(userSyllabusProgress)
      .where(eq(userSyllabusProgress.userId, userId)),
  ]);

  const completedKindleIds = new Set(completedKindleUnits.map((u) => u.id));
  const targetSubUnitIds = new Set<string>();
  const wholeUnitIds = new Set<string>();

  for (const m of mappings) {
    if (!completedKindleIds.has(m.kindleId)) continue;
    if (m.subUnitId) {
      targetSubUnitIds.add(m.subUnitId);
    } else if (m.unitId) {
      wholeUnitIds.add(m.unitId);
    }
  }

  if (wholeUnitIds.size > 0) {
    const unitSubs = await db
      .select({ id: subUnits.id })
      .from(subUnits)
      .where(inArray(subUnits.unitId, Array.from(wholeUnitIds)));
    for (const s of unitSubs) {
      targetSubUnitIds.add(s.id);
    }
  }

  const existingBySubUnit = new Map(existingProgress.map((p) => [p.subUnitId, p]));
  const now = new Date();

  const toMarkDone: string[] = [];
  const toInsertDone: string[] = [];
  const toUnmark: string[] = [];

  for (const subId of targetSubUnitIds) {
    const row = existingBySubUnit.get(subId);
    if (!row) {
      toInsertDone.push(subId);
    } else if (!row.isCompleted) {
      toMarkDone.push(row.id);
    }
  }

  for (const row of existingProgress) {
    if (row.isCompleted && !targetSubUnitIds.has(row.subUnitId)) {
      toUnmark.push(row.id);
    }
  }

  if (toInsertDone.length > 0) {
    await db.insert(userSyllabusProgress).values(
      toInsertDone.map((subUnitId) => ({
        userId,
        subUnitId,
        isCompleted: true,
        completedAt: now,
        updatedAt: now,
      }))
    );
  }

  if (toMarkDone.length > 0) {
    await db
      .update(userSyllabusProgress)
      .set({ isCompleted: true, completedAt: now, updatedAt: now })
      .where(inArray(userSyllabusProgress.id, toMarkDone));
  }

  if (toUnmark.length > 0) {
    await db
      .update(userSyllabusProgress)
      .set({ isCompleted: false, completedAt: null, updatedAt: now })
      .where(inArray(userSyllabusProgress.id, toUnmark));
  }
}
