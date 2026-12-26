import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/saas-auth";
import { hasPostgres, pgListAuditLogs } from "@/lib/pg-db";

export async function GET(request: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  if (!hasPostgres()) {
    return NextResponse.json({ logs: [] });
  }

  const workspaceId = request.nextUrl.searchParams.get("workspaceId") ?? "all";
  const action = request.nextUrl.searchParams.get("action") ?? "ALL";
  const days = Number(request.nextUrl.searchParams.get("days") ?? "30");
  const q = request.nextUrl.searchParams.get("q") ?? "";

  const logs = await pgListAuditLogs({
    workspaceId,
    action,
    days: Number.isFinite(days) ? days : 30,
    q,
  });

  return NextResponse.json(
    { logs },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
}
