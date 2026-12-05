import { NextRequest } from "next/server";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { questions, subUnits } from "@/db/schema";
import {
  authenticateEmbedRequest,
  buildEmbedJsonResponse,
  getEmbedCorsHeaders,
} from "@/lib/embed-crypto";

export const dynamic = "force-dynamic";

const isUuid = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

export async function OPTIONS(req: NextRequest) {
  return new Response(null, { status: 204, headers: getEmbedCorsHeaders(req) });
}

export async function GET(req: NextRequest) {
  const authResult = authenticateEmbedRequest(req);
  if (!authResult.ok) return authResult.response!;

  const corsHeaders = getEmbedCorsHeaders(req);
  const sp = req.nextUrl.searchParams;

  const rawSubUnitIds = (sp.get("subUnitIds") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(isUuid);
  const rawUnitIds = (sp.get("unitIds") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(isUuid);

  if (rawSubUnitIds.length === 0 && rawUnitIds.length === 0) {
    return Response.json(
      { error: "Provide at least one valid UUID in subUnitIds or unitIds" },
      { status: 400, headers: corsHeaders }
    );
  }

  const targetSubUnitSet = new Set<string>(rawSubUnitIds);

  if (rawUnitIds.length > 0) {
    const unitSubs = await db
      .select({ id: subUnits.id })
      .from(subUnits)
      .where(inArray(subUnits.unitId, rawUnitIds));
    for (const s of unitSubs) {
      targetSubUnitSet.add(s.id);
    }
  }

  const targetSubUnitIds = Array.from(targetSubUnitSet);
  if (targetSubUnitIds.length === 0) {
    return buildEmbedJsonResponse(req, {
      generated_at: new Date().toISOString(),
      total_available: 0,
      returned_count: 0,
      questions: [],
    });
  }

  const limitParam = sp.get("limit");
  const parsedLimit = limitParam ? parseInt(limitParam, 10) : NaN;
  const limit =
    Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : null;
  const shouldShuffle = sp.get("shuffle") !== "false";

  const qRecords = await db.query.questions.findMany({
    where: inArray(questions.subUnitId, targetSubUnitIds),
    with: {
      options: true,
      subUnit: {
        with: {
          unit: true,
        },
      },
    },
  });

  const ordered = shouldShuffle
    ? [...qRecords].sort(() => Math.random() - 0.5)
    : qRecords;

  const sliced = limit !== null ? ordered.slice(0, limit) : ordered;

  const payload = {
    generated_at: new Date().toISOString(),
    total_available: qRecords.length,
    returned_count: sliced.length,
    questions: sliced.map((q) => ({
      id: q.id,
      unit_id: q.subUnit.unit.id,
      unit_title: q.subUnit.unit.title,
      sub_unit_id: q.subUnitId,
      sub_unit_title: q.subUnit.title,
      stem: q.stem,
      options: [...q.options]
        .sort((a, b) => a.key.localeCompare(b.key))
        .map((opt) => ({
          key: opt.key as "A" | "B" | "C" | "D",
          text: opt.text,
        })),
      correct_option_key: q.correctOptionKey as "A" | "B" | "C" | "D",
      explanation: q.explanation || null,
    })),
  };

  return buildEmbedJsonResponse(req, payload);
}
