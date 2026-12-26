import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/saas-auth";
import { hasPostgres, pgCreateWorkspaceProvisioning } from "@/lib/pg-db";

export async function POST(request: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  let body: {
    name?: string;
    slug?: string;
    industry?: string;
    adminName?: string;
    adminEmail?: string;
    adminPassword?: string;
    alertPhone?: string;
    isActive?: boolean;
    waba?: {
      waba_id?: string;
      phone_number_id?: string;
      access_token?: string;
      verify_token?: string;
      display_phone?: string;
    };
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = body.name?.trim() ?? "";
  const slug = body.slug?.trim() ?? "";
  const industry = body.industry?.trim() || "General";
  const adminEmail = body.adminEmail?.trim() ?? "";
  const adminPassword = body.adminPassword ?? "";

  if (!name || !slug || !adminEmail || adminPassword.length < 6) {
    return NextResponse.json(
      {
        error:
          "Customer name, slug, admin email, and temporary password (min 6 chars) are required.",
      },
      { status: 400 }
    );
  }

  if (!hasPostgres()) {
    return NextResponse.json(
      {
        ok: true,
        workspace: {
          id: `ws_${slug}`,
          name,
          slug,
          industry,
          is_active: body.isActive !== false,
        },
      },
      { status: 201 }
    );
  }

  try {
    const created = await pgCreateWorkspaceProvisioning({
      name,
      slug,
      industry,
      adminName: body.adminName,
      adminEmail,
      adminPassword,
      alertPhone: body.alertPhone,
      isActive: body.isActive,
      waba: body.waba,
      actor: {
        id: auth.user.id,
        name: auth.user.name,
        role: auth.user.role,
      },
    });
    return NextResponse.json(
      {
        ok: true,
        ...created,
        adminLoginUrl: `/admin/${created.workspace.slug}`,
        publicBookingUrl: `/book/${created.workspace.slug}`,
      },
      { status: 201 }
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to provision customer.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
