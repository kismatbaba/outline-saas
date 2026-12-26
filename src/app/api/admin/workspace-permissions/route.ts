import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/saas-auth";
import {
  DEFAULT_WORKSPACE_ID,
  hasPostgres,
  pgGetWorkspaceById,
} from "@/lib/pg-db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      {
        role: "ADMIN",
        workspaceId: DEFAULT_WORKSPACE_ID,
        workspaceSlug: "demo-clinic",
        allowAdminBulkUpload: false,
        allowBulkUpload: false,
        canBulkUpload: false,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  }

  if (!hasPostgres()) {
    return NextResponse.json(
      {
        role: user.role,
        workspaceId: user.workspace_id || DEFAULT_WORKSPACE_ID,
        workspaceSlug: "demo-clinic",
        allowAdminBulkUpload: false,
        allowBulkUpload: false,
        canBulkUpload: false,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  }

  const wsId = user.workspace_id || DEFAULT_WORKSPACE_ID;
  const ws = await pgGetWorkspaceById(wsId);
  const allowAdminBulkUpload = ws?.allow_admin_bulk_upload === true;
  const canBulkUpload = allowAdminBulkUpload === true;

  console.log("[BULK_UPLOAD_CHECK]", {
    workspaceId: ws?.id ?? wsId,
    slug: ws?.slug ?? null,
    allow_admin_bulk_upload: ws?.allow_admin_bulk_upload ?? false,
    canBulkUpload,
  });

  return NextResponse.json(
    {
      role: user.role,
      workspaceId: ws?.id ?? wsId,
      workspaceSlug: ws?.slug ?? "demo-clinic",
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
