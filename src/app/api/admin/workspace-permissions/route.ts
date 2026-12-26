import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, normalizeSaasRole } from "@/lib/saas-auth";
import {
  hasPostgres,
  pgGetWorkspaceById,
  pgGetWorkspaceBySlug,
} from "@/lib/pg-db";

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      {
        error: "Authentication required.",
        allowAdminBulkUpload: false,
        allowBulkUpload: false,
        canBulkUpload: false,
      },
      {
        status: 401,
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
      }
    );
  }

  if (!hasPostgres()) {
    return NextResponse.json(
      {
        role: user.role,
        allowAdminBulkUpload: false,
        allowBulkUpload: false,
        canBulkUpload: false,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  }

  const requestedSlug = request.nextUrl.searchParams.get("slug")?.trim() || null;
  const isSuperAdmin = normalizeSaasRole(user.role) === "SUPER_ADMIN";

  let ws = null;
  if (isSuperAdmin && requestedSlug) {
    ws = await pgGetWorkspaceBySlug(requestedSlug);
  } else if (user.workspace_id) {
    ws = await pgGetWorkspaceById(user.workspace_id);
    if (requestedSlug && ws && ws.slug !== requestedSlug && !isSuperAdmin) {
      return NextResponse.json(
        { error: "403 Forbidden: Cross-tenant access denied.", canBulkUpload: false },
        { status: 403 }
      );
    }
  }

  if (!ws) {
    return NextResponse.json(
      {
        role: user.role,
        workspaceId: user.workspace_id ?? null,
        workspaceSlug: null,
        allowAdminBulkUpload: false,
        allowBulkUpload: false,
        canBulkUpload: false,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  }

  const allowAdminBulkUpload = ws.allow_admin_bulk_upload === true;
  const canBulkUpload = allowAdminBulkUpload === true;

  console.log("[BULK_UPLOAD_CHECK]", {
    workspaceId: ws.id,
    slug: ws.slug,
    allow_admin_bulk_upload: ws.allow_admin_bulk_upload,
    canBulkUpload,
  });

  return NextResponse.json(
    {
      role: user.role,
      workspaceId: ws.id,
      workspaceSlug: ws.slug,
      allowAdminBulkUpload,
      allowBulkUpload: canBulkUpload,
      canBulkUpload,
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    }
  );
}
