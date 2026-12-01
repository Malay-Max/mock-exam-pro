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
