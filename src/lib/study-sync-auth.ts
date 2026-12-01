import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

export function generateStudySyncToken(): string {
  return `mep_sync_${crypto.randomBytes(24).toString("hex")}`;
}

export async function authenticateStudySyncRequest(req: Request): Promise<
  | {
      ok: true;
      user: {
        id: string;
        email: string;
        fullName: string;
        role: "admin" | "student";
        studySyncEnabled: boolean;
      };
    }
  | { ok: false; response: Response }
> {
  const authHeader = req.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return {
      ok: false,
      response: Response.json(
        { ok: false, error: "Unauthorized: Missing Bearer token." },
        { status: 401 }
      ),
    };
  }

  const providedToken = match[1].trim();
  if (!providedToken) {
    return {
      ok: false,
      response: Response.json(
        { ok: false, error: "Unauthorized: Empty Bearer token." },
        { status: 401 }
      ),
    };
  }

  const user = await db.query.users.findFirst({
    where: eq(users.studySyncToken, providedToken),
  });

  if (!user || !user.studySyncToken) {
    return {
      ok: false,
      response: Response.json(
        { ok: false, error: "Unauthorized: Invalid API token." },
        { status: 401 }
      ),
    };
  }

  const a = Buffer.from(user.studySyncToken, "utf8");
  const b = Buffer.from(providedToken, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return {
      ok: false,
      response: Response.json(
        { ok: false, error: "Unauthorized: Invalid API token." },
        { status: 401 }
      ),
    };
  }

  if (!user.studySyncEnabled) {
    return {
      ok: false,
      response: Response.json(
        {
          ok: false,
          error: "Forbidden: Study Tracker Sync is disabled for this account.",
        },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      studySyncEnabled: user.studySyncEnabled,
    },
  };
}
