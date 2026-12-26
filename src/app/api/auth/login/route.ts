import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  normalizeSaasRole,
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
    console.error("[LOGIN_ERROR]", { reason: "database_not_configured", email });
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  try {
    const dbUser = await pgGetUserByEmail(email);
    if (!dbUser) {
      console.error("[LOGIN_FAILED]", { reason: "user_not_found", email });
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    if (!verifyPassword(password, dbUser.password_hash)) {
      console.error("[LOGIN_FAILED]", {
        reason: "invalid_password",
        email,
        userId: dbUser.id,
        role: dbUser.role,
      });
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const role = normalizeSaasRole(dbUser.role);
    let workspaceSlug: string | null = null;
    if (role !== "SUPER_ADMIN") {
      if (!dbUser.workspace_id) {
        console.error("[LOGIN_FAILED]", {
          reason: "missing_workspace_id",
          email,
          role,
        });
        return NextResponse.json(
          { error: "No workspace is assigned to this account." },
          { status: 403 }
        );
      }
      const ws = await pgGetWorkspaceById(dbUser.workspace_id).catch(() => null);
      workspaceSlug = ws?.slug ?? null;
    }

    await pgRecordUserLogin(dbUser.id).catch(() => {});

    const user = {
      id: dbUser.id,
      email: dbUser.email,
      name: dbUser.name,
      role,
      workspace_id: role === "SUPER_ADMIN" ? null : dbUser.workspace_id,
      workspace_slug: workspaceSlug,
    };

    const token = signSessionToken(user);
    const res = NextResponse.json({ ok: true, user });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
    return res;
  } catch (err) {
    console.error("[LOGIN_ERROR]", {
      reason: "server_exception",
      email,
      message: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Login error: ${err.message}`
            : "Internal server error during login.",
      },
      { status: 500 }
    );
  }
}
