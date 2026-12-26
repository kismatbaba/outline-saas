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
    return NextResponse.json({
      role: "ADMIN",
      workspaceSlug: "demo-clinic",
      allowBulkUpload: false,
    });
  }

  if (!hasPostgres()) {
    return NextResponse.json({
      role: user.role,
      workspaceSlug: "demo-clinic",
      allowBulkUpload: user.role === "SUPER_ADMIN",
    });
  }

  const wsId = user.workspace_id || DEFAULT_WORKSPACE_ID;
  const ws = await pgGetWorkspaceById(wsId);
  const allowBulkUpload =
    user.role === "SUPER_ADMIN" ||
    (user.role === "ADMIN" && Boolean(ws?.allow_admin_bulk_upload));

  return NextResponse.json(
    {
      role: user.role,
      workspaceSlug: ws?.slug ?? "demo-clinic",
      allowAdminBulkUpload: Boolean(ws?.allow_admin_bulk_upload),
      allowBulkUpload,
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    }
  );
}
