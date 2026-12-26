import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from "@/lib/saas-auth";
import {
  hasPostgres,
  pgGetUserByEmail,
  pgGetWorkspaceById,
  pgRecordUserLogin,
} from "@/lib/pg-db";

export async function POST(request: NextRequest) {
  let body: { email?: string; password?: string };
  try {
    body = (await request.json()) as { email?: string; password?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const email = body.email?.trim() ?? "";
  const password = body.password ?? "";
  if (!email || !password) {
    return NextResponse.json(
      { error: "Email and password are required." },
      { status: 400 }
    );
  }

  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  const dbUser = await pgGetUserByEmail(email);
  if (!dbUser || !verifyPassword(password, dbUser.password_hash)) {
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401 }
    );
  }

  await pgRecordUserLogin(dbUser.id).catch(() => {});

  let workspaceSlug: string | null = null;
  if (dbUser.workspace_id) {
    const ws = await pgGetWorkspaceById(dbUser.workspace_id).catch(() => null);
    workspaceSlug = ws?.slug ?? null;
  }

  const user = {
    id: dbUser.id,
    email: dbUser.email,
    name: dbUser.name,
    role: dbUser.role,
    workspace_id: dbUser.workspace_id,
    workspace_slug: workspaceSlug,
  };

  const token = signSessionToken(user);
  const res = NextResponse.json({ ok: true, user });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
  return res;
}
