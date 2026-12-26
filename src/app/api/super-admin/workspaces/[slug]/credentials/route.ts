import { NextRequest, NextResponse } from "next/server";
import {
  getSessionUser,
  hashPassword,
  normalizeSaasRole,
} from "@/lib/saas-auth";
import {
  hasPostgres,
  pgCreateWorkspaceAdminUser,
  pgGetWorkspaceAdminUsers,
  pgGetWorkspaceBySlug,
  pgResetWorkspaceUserPassword,
} from "@/lib/pg-db";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const user = await getSessionUser();
  if (!user || normalizeSaasRole(user.role) !== "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "403 Forbidden: Only SUPER_ADMIN can view workspace credentials." },
      { status: 403 }
    );
  }
  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  const { slug } = await context.params;
  const workspace = await pgGetWorkspaceBySlug(slug);
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  const users = await pgGetWorkspaceAdminUsers(workspace.id);
  return NextResponse.json(
    { users },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const user = await getSessionUser();
  if (!user || normalizeSaasRole(user.role) !== "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "403 Forbidden: Only SUPER_ADMIN can reset workspace passwords." },
      { status: 403 }
    );
  }
  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  const { slug } = await context.params;
  const workspace = await pgGetWorkspaceBySlug(slug);
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  let body: { userId?: string; newPassword?: string };
  try {
    body = (await request.json()) as { userId?: string; newPassword?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const userId = body.userId?.trim() ?? "";
  const newPassword = body.newPassword ?? "";
  if (!userId) {
    return NextResponse.json({ error: "userId is required." }, { status: 400 });
  }
  if (newPassword.length < 8) {
    return NextResponse.json(
      { error: "Password must be at least 8 characters." },
      { status: 400 }
    );
  }

  const updated = await pgResetWorkspaceUserPassword({
    workspaceId: workspace.id,
    userId,
    passwordHash: hashPassword(newPassword),
    actor: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  });

  if (!updated) {
    return NextResponse.json(
      { error: "Workspace admin user not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true, user: updated });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const user = await getSessionUser();
  if (!user || normalizeSaasRole(user.role) !== "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "403 Forbidden: Only SUPER_ADMIN can create workspace admin users." },
      { status: 403 }
    );
  }
  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  const { slug } = await context.params;
  const workspace = await pgGetWorkspaceBySlug(slug);
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  let body: { name?: string; email?: string; password?: string };
  try {
    body = (await request.json()) as {
      name?: string;
      email?: string;
      password?: string;
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = body.name?.trim() ?? "";
  const email = body.email?.trim().toLowerCase() ?? "";
  const password = body.password ?? "";
  if (!name || !email) {
    return NextResponse.json(
      { error: "Name and email are required." },
      { status: 400 }
    );
  }
  if (password.length < 8) {
    return NextResponse.json(
      { error: "Password must be at least 8 characters." },
      { status: 400 }
    );
  }

  try {
    const created = await pgCreateWorkspaceAdminUser({
      workspaceId: workspace.id,
      name,
      email,
      passwordHash: hashPassword(password),
      actor: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
    return NextResponse.json({ ok: true, user: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to create admin user.",
      },
      { status: 400 }
    );
  }
}
