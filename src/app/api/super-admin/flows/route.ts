import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/saas-auth";
import {
  DEFAULT_WORKSPACE_ID,
  hasPostgres,
  pgGetFlowsWithStats,
} from "@/lib/pg-db";

export async function GET(request: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const workspaceId =
    request.nextUrl.searchParams.get("workspaceId")?.trim() ||
    DEFAULT_WORKSPACE_ID;

  if (!hasPostgres()) {
    return NextResponse.json({ flows: [] });
  }

  const flows = await pgGetFlowsWithStats(workspaceId);
  return NextResponse.json({ flows, workspaceId });
}
