import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/saas-auth";
import { hasPostgres, pgListSuperAdminAppointments } from "@/lib/pg-db";

export async function GET(request: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const workspaceId = request.nextUrl.searchParams.get("workspaceId") ?? "all";
  const status = request.nextUrl.searchParams.get("status") ?? "ALL";
  const date = request.nextUrl.searchParams.get("date") ?? "";
  const q = request.nextUrl.searchParams.get("q") ?? "";

  if (!hasPostgres()) {
    return NextResponse.json({ appointments: [] });
  }

  const appointments = await pgListSuperAdminAppointments({
    workspaceId,
    status,
    date,
    q,
  });
  return NextResponse.json(
    { appointments },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
}
