import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from "@/lib/saas-auth";
import { hasPostgres, pgGetUserByEmail, pgRecordUserLogin } from "@/lib/pg-db";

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

  let user = null;
  if (hasPostgres()) {
    const dbUser = await pgGetUserByEmail(email);
    if (dbUser && verifyPassword(password, dbUser.password_hash)) {
      await pgRecordUserLogin(dbUser.id).catch(() => {});
      user = {
        id: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.role,
        workspace_id: dbUser.workspace_id,
      };
    }
  } else {
    if (email === "superadmin@saas.local" && password === "super1234") {
      user = {
        id: "usr_super_admin",
        email,
        name: "SaaS Owner (Super Admin)",
        role: "SUPER_ADMIN" as const,
        workspace_id: null,
      };
    } else if (email === "admin@clinic.com" && password === "demo1234") {
      user = {
        id: "usr_clinic_admin",
        email,
        name: "Clinic Admin",
        role: "ADMIN" as const,
        workspace_id: "ws_demo_clinic",
      };
    }
  }

  if (!user) {
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401 }
    );
  }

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
