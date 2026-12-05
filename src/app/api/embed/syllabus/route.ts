import { NextRequest } from "next/server";
import { db } from "@/db";
import {
  authenticateEmbedRequest,
  buildEmbedJsonResponse,
  getEmbedCorsHeaders,
} from "@/lib/embed-crypto";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return new Response(null, { status: 204, headers: getEmbedCorsHeaders(req) });
}

export async function GET(req: NextRequest) {
  const authResult = authenticateEmbedRequest(req);
  if (!authResult.ok) return authResult.response!;

  const examRecords = await db.query.exams.findMany({
    orderBy: (e, { asc }) => [asc(e.title)],
    with: {
      units: {
        orderBy: (u, { asc }) => [asc(u.orderIndex)],
        with: {
          subUnits: {
            orderBy: (s, { asc }) => [asc(s.orderIndex)],
            with: {
              questions: {
                columns: { id: true },
              },
            },
          },
        },
      },
    },
  });

  const payload = {
    generated_at: new Date().toISOString(),
    exams: examRecords.map((exam) => ({
      id: exam.id,
      title: exam.title,
      slug: exam.slug,
      description: exam.description,
      units: exam.units.map((unit) => ({
        id: unit.id,
        unit_number: unit.unitNumber,
        title: unit.title,
        paper: unit.paper ?? null,
        sub_units: unit.subUnits.map((sub) => ({
          id: sub.id,
          title: sub.title,
          question_count: sub.questions.length,
        })),
      })),
    })),
  };

  return buildEmbedJsonResponse(req, payload);
}
