import crypto from "node:crypto";
import { NextRequest } from "next/server";

export interface EncryptedEnvelope {
  alg: "A256GCM";
  iv: string;
  tag: string;
  ciphertext: string;
  issued_at: string;
}

function deriveKey(secret: string): Buffer {
  return crypto.createHash("sha256").update(secret, "utf8").digest();
}

export function getEmbedSecret(): string | null {
  const secret =
    process.env.MOCKEXAM_EMBED_SECRET?.trim() ||
    process.env.MOCKEXAM_EMBED_TOKEN?.trim() ||
    process.env.MOCKEXAM_API_KEY?.trim();
  return secret && secret.length > 0 ? secret : null;
}

export function getEmbedToken(): string | null {
  const token =
    process.env.MOCKEXAM_EMBED_TOKEN?.trim() ||
    process.env.MOCKEXAM_API_KEY?.trim();
  return token && token.length > 0 ? token : null;
}

export function encryptEmbedPayload(data: unknown, secret: string): EncryptedEnvelope {
  const key = deriveKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(data), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    alg: "A256GCM",
    iv: iv.toString("base64url"),
    tag: tag.toString("base64url"),
    ciphertext: encrypted.toString("base64url"),
    issued_at: new Date().toISOString(),
  };
}

export function decryptEmbedPayload<T = unknown>(
  envelope: EncryptedEnvelope,
  secret: string
): T {
  if (envelope.alg !== "A256GCM") {
    throw new Error(`Unsupported algorithm: ${envelope.alg}`);
  }
  const key = deriveKey(secret);
  const iv = Buffer.from(envelope.iv, "base64url");
  const tag = Buffer.from(envelope.tag, "base64url");
  const ciphertext = Buffer.from(envelope.ciphertext, "base64url");

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(decrypted.toString("utf8")) as T;
}

export function getEmbedCorsHeaders(req: NextRequest): Record<string, string> {
  const rawAllowed =
    process.env.MOCKEXAM_EMBED_ALLOWED_ORIGINS || "https://notes.malaylayek.work.gd";
  const allowedList = rawAllowed
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  const reqOrigin = req.headers.get("origin") || "";
  const allowedOrigin = allowedList.includes("*")
    ? "*"
    : allowedList.includes(reqOrigin)
    ? reqOrigin
    : allowedList[0] || "https://notes.malaylayek.work.gd";

  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Vary": "Origin",
  };
}

export function authenticateEmbedRequest(req: NextRequest): {
  ok: boolean;
  response?: Response;
} {
  const corsHeaders = getEmbedCorsHeaders(req);
  const expectedToken = getEmbedToken();

  if (!expectedToken) {
    return {
      ok: false,
      response: Response.json(
        { error: "Server embed token is not configured" },
        { status: 500, headers: corsHeaders }
      ),
    };
  }

  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return {
      ok: false,
      response: Response.json(
        { error: "Missing Authorization: Bearer <token> header" },
        { status: 401, headers: corsHeaders }
      ),
    };
  }

  const provided = authHeader.slice(7).trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expectedToken, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return {
      ok: false,
      response: Response.json(
        { error: "Invalid embed API token" },
        { status: 401, headers: corsHeaders }
      ),
    };
  }

  return { ok: true };
}

export function buildEmbedJsonResponse(
  req: NextRequest,
  payload: unknown,
  options?: { status?: number; forcePlaintext?: boolean }
): Response {
  const corsHeaders = getEmbedCorsHeaders(req);
  const secret = getEmbedSecret();
  const encryptedParam = req.nextUrl.searchParams.get("encrypted");
  const shouldEncrypt = !options?.forcePlaintext && encryptedParam !== "0" && Boolean(secret);

  const body = shouldEncrypt && secret ? encryptEmbedPayload(payload, secret) : payload;
  return Response.json(body, {
    status: options?.status ?? 200,
    headers: corsHeaders,
  });
}
