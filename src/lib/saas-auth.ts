import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export type SaasRole = "SUPER_ADMIN" | "ADMIN" | "STAFF";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: SaasRole;
  workspace_id: string | null;
  workspace_slug?: string | null;
}

export const SESSION_COOKIE_NAME = "saas_session";

export function normalizeSaasRole(raw?: string | null): SaasRole {
  const cleaned = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (cleaned === "SUPER_ADMIN" || cleaned === "SUPERADMIN") {
    return "SUPER_ADMIN";
  }
  if (cleaned === "STAFF") {
    return "STAFF";
  }
  return "ADMIN";
}

function getAuthSecret(): string {
  return (
    process.env.AUTH_SECRET?.trim() ||
    "saas_v2_local_dev_secret_change_in_prod"
  );
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const computed = crypto.scryptSync(password, salt, 64).toString("hex");
  return crypto.timingSafeEqual(
    Buffer.from(hash, "hex"),
    Buffer.from(computed, "hex")
  );
}

export function signSessionToken(user: SessionUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      ...user,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): SessionUser | null {
  try {
    const [payload, sig] = token.split(".");
    if (!payload || !sig) return null;
    const expectedSig = crypto
      .createHmac("sha256", getAuthSecret())
      .update(payload)
      .digest("base64url");
    if (
      sig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))
    ) {
      return null;
    }
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as SessionUser & { exp?: number };
    if (parsed.exp && parsed.exp < Date.now()) return null;
    if (!parsed.id || !parsed.role) return null;
    return {
      id: parsed.id,
      email: parsed.email,
      name: parsed.name,
      role: normalizeSaasRole(parsed.role),
      workspace_id: parsed.workspace_id ?? null,
    };
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    return verifySessionToken(token);
  } catch {
    return null;
  }
}

export async function requireSuperAdmin(): Promise<
  { user: SessionUser; error?: never } | { user?: never; error: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      error: NextResponse.json(
        { error: "Authentication required. Please sign in as SUPER_ADMIN." },
        { status: 401 }
      ),
    };
  }
  if (normalizeSaasRole(user.role) !== "SUPER_ADMIN") {
    return {
      error: NextResponse.json(
        {
          error:
            "403 Forbidden: Only SUPER_ADMIN can access this endpoint or update appointment statuses.",
        },
        { status: 403 }
      ),
    };
  }
  return { user };
}
