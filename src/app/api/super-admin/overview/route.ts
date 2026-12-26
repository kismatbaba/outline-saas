import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/saas-auth";
import { hasPostgres, pgGetSuperAdminOverview } from "@/lib/pg-db";

export async function GET() {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  if (!hasPostgres()) {
    return NextResponse.json({
      workspacesCount: 0,
      totalAppointments: 0,
      totalLeads: 0,
      messagesSent: 0,
      statusesCount: 0,
      workspaces: [],
    });
  }

  const overview = await pgGetSuperAdminOverview();
  return NextResponse.json(overview, {
    headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
  });
}
