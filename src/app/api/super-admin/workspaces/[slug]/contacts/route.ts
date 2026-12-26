import { NextRequest, NextResponse } from "next/server";
import {
  getSessionUser,
  normalizeSaasRole,
  requireSuperAdmin,
} from "@/lib/saas-auth";
import {
  hasPostgres,
  pgCreateWorkspaceContact,
  pgGetWorkspaceBySlug,
  pgListWorkspaceContacts,
} from "@/lib/pg-db";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const { slug } = await context.params;
  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  try {
    const ws = await pgGetWorkspaceBySlug(slug);
    if (!ws) {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    const role = normalizeSaasRole(user.role);
    if (role !== "SUPER_ADMIN" && user.workspace_id !== ws.id) {
      return NextResponse.json(
        { error: "403 Forbidden: Access denied for this workspace." },
        { status: 403 }
      );
    }

    const sp = request.nextUrl.searchParams;
    const result = await pgListWorkspaceContacts({
      workspaceId: ws.id,
      q: sp.get("q") ?? "",
      status: sp.get("status") ?? "ALL",
      source: sp.get("source") ?? "ALL",
      page: Number(sp.get("page") ?? "1"),
      pageSize: Number(sp.get("pageSize") ?? "25"),
    });

    return NextResponse.json(
      {
        ok: true,
        role,
        workspace: {
          id: ws.id,
          name: ws.name,
          slug: ws.slug,
          industry: ws.industry,
          allow_admin_bulk_upload: ws.allow_admin_bulk_upload,
        },
        ...result,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load contacts.",
      },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  let body: {
    name?: string;
    phone?: string;
    email?: string;
    current_status?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = body.name?.trim() ?? "";
  const phone = body.phone?.trim() ?? "";
  if (!name || phone.replace(/\D/g, "").length < 8) {
    return NextResponse.json(
      { error: "Valid Name and WhatsApp Number are required." },
      { status: 400 }
    );
  }

  try {
    const ws = await pgGetWorkspaceBySlug(slug);
    if (!ws) {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    const created = await pgCreateWorkspaceContact({
      workspaceId: ws.id,
      name,
      phone,
      email: body.email?.trim() ?? "",
      current_status: body.current_status?.trim() || "BOOKED",
      source: "Manual",
      actor: {
        id: auth.user.id,
        name: auth.user.name,
        email: auth.user.email,
        role: auth.user.role,
      },
    });

    return NextResponse.json({ ok: true, contact: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to create contact.",
      },
      { status: 400 }
    );
  }
}
