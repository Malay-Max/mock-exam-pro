import { authenticateStudySyncRequest } from "@/lib/study-sync-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const authResult = await authenticateStudySyncRequest(req);
  if (!authResult.ok) {
    return authResult.response;
  }

  return Response.json({
    ok: true,
    server_time: new Date().toISOString(),
    user: {
      id: authResult.user.id,
      fullName: authResult.user.fullName,
    },
  });
}
