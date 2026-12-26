import { NextRequest, NextResponse } from "next/server";
import { hasPostgres, pgListPatientsWithHistory } from "@/lib/pg-db";
import { getSessionUser, normalizeSaasRole } from "@/lib/saas-auth";

/**
 * GET /api/patients — List patients/leads strictly scoped to the authenticated workspace
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  if (!hasPostgres()) {
    return NextResponse.json({ patients: [] });
  }

  const requestedWsId = request.nextUrl.searchParams.get("workspaceId")?.trim();
  const isSuperAdmin = normalizeSaasRole(user.role) === "SUPER_ADMIN";

  if (!isSuperAdmin) {
    if (!user.workspace_id) {
      return NextResponse.json(
        { error: "403 Forbidden: No workspace assigned to this account." },
        { status: 403 }
      );
    }
    if (requestedWsId && requestedWsId !== user.workspace_id) {
      return NextResponse.json(
        { error: "403 Forbidden: Cross-tenant access denied." },
        { status: 403 }
      );
    }
  }

  const workspaceId = isSuperAdmin
    ? requestedWsId || user.workspace_id || "all"
    : (user.workspace_id as string);

  const patients = await pgListPatientsWithHistory(workspaceId);
  return NextResponse.json(
    { patients },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
}
