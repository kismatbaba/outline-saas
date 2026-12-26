import { NextRequest, NextResponse } from "next/server";
import {
  getSessionUser,
  normalizeSaasRole,
  requireSuperAdmin,
} from "@/lib/saas-auth";
import {
  hasPostgres,
  pgDeleteWorkspaceCustomerProfile,
  pgGetWorkspaceBySlug,
  pgGetWorkspaceCustomerProfile,
  pgUpdateWorkspaceCustomerProfile,
} from "@/lib/pg-db";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const { slug, id } = await context.params;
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

    const profile = await pgGetWorkspaceCustomerProfile(ws.id, id);
    if (!profile) {
      return NextResponse.json(
        { error: "Customer not found in this workspace." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        role,
        workspace: { id: ws.id, name: ws.name, slug: ws.slug },
        ...profile,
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
          err instanceof Error
            ? err.message
            : "Failed to load customer profile.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const { slug, id } = await context.params;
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
    current_status?: string | null;
    source?: string | null;
    tags?: string | null;
    internal_notes?: string | null;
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

    const updated = await pgUpdateWorkspaceCustomerProfile({
      workspaceId: ws.id,
      customerId: id,
      name,
      phone,
      email: body.email?.trim() ?? "",
      current_status: body.current_status ?? null,
      source: body.source ?? null,
      tags: body.tags ?? null,
      internal_notes: body.internal_notes ?? null,
      actor: {
        id: auth.user.id,
        name: auth.user.name,
        email: auth.user.email,
        role: auth.user.role,
      },
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Customer not found in this workspace." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        role: auth.user.role,
        workspace: { id: ws.id, name: ws.name, slug: ws.slug },
        ...updated,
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
          err instanceof Error
            ? err.message
            : "Failed to update customer profile.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const { slug, id } = await context.params;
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

    const deleted = await pgDeleteWorkspaceCustomerProfile(ws.id, id, {
      id: auth.user.id,
      name: auth.user.name,
      email: auth.user.email,
      role: auth.user.role,
    });
    if (!deleted) {
      return NextResponse.json(
        { error: "Customer not found in this workspace." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to delete customer.",
      },
      { status: 500 }
    );
  }
}
