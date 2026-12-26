import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/saas-auth";
import {
  hasPostgres,
  pgUpdateWorkspaceBulkUploadPermission,
} from "@/lib/pg-db";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  let body: { allow_admin_bulk_upload?: boolean };
  try {
    body = (await request.json()) as { allow_admin_bulk_upload?: boolean };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (typeof body.allow_admin_bulk_upload !== "boolean") {
    return NextResponse.json(
      { error: "allow_admin_bulk_upload (boolean) is required." },
      { status: 400 }
    );
  }

  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  try {
    const updated = await pgUpdateWorkspaceBulkUploadPermission({
      slug,
      allowAdminBulkUpload: body.allow_admin_bulk_upload,
      actor: {
        id: auth.user.id,
        name: auth.user.name,
        role: auth.user.role,
      },
    });
    if (!updated) {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, workspace: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to update workspace permissions.",
      },
      { status: 500 }
    );
  }
}
