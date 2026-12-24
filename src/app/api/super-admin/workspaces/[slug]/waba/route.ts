import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/saas-auth";
import {
  hasPostgres,
  pgGetWorkspaceWabaConfig,
  pgUpsertWorkspaceWabaConfig,
} from "@/lib/pg-db";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const { slug } = await context.params;

  if (!hasPostgres()) {
    return NextResponse.json({
      workspace: { id: `ws_${slug}`, name: slug, slug },
      waba_id: "",
      phone_number_id: "",
      has_access_token: false,
      masked_access_token: "",
      verify_token: "",
      display_phone: "",
      updated_at: null,
    });
  }

  const config = await pgGetWorkspaceWabaConfig(slug);
  if (!config) {
    return NextResponse.json(
      { error: "Workspace not found." },
      { status: 404 }
    );
  }
  return NextResponse.json(config);
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  let body: {
    waba_id?: string;
    phone_number_id?: string;
    access_token?: string;
    verify_token?: string;
    display_phone?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!hasPostgres()) {
    return NextResponse.json({
      ok: true,
      workspace: { id: `ws_${slug}`, name: slug, slug },
      waba_id: body.waba_id ?? "",
      phone_number_id: body.phone_number_id ?? "",
      has_access_token: Boolean(body.access_token),
      masked_access_token: body.access_token ? "EAAG•••••••" : "",
      verify_token: body.verify_token ?? "",
      display_phone: body.display_phone ?? "",
      updated_at: new Date().toISOString(),
    });
  }

  const updated = await pgUpsertWorkspaceWabaConfig(slug, body, {
    id: auth.user.id,
    name: auth.user.name,
    role: auth.user.role,
  });
  if (!updated) {
    return NextResponse.json(
      { error: "Workspace not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true, ...updated });
}
