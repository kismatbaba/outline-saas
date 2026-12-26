import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/saas-auth";
import { hasPostgres, pgGetSuperAdminOverview } from "@/lib/pg-db";

export async function GET() {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  if (!hasPostgres()) {
    return NextResponse.json({
      workspacesCount: 2,
      totalAppointments: 0,
      messagesSent: 0,
      statusesCount: 5,
      workspaces: [
        {
          id: "ws_demo_clinic",
          name: "Demo Dental Clinic",
          slug: "demo-clinic",
          industry: "HEALTHCARE",
          is_active: true,
          appointmentsCount: 0,
          purchasedCount: 0,
          conversionRate: 0,
          messagesSent: 0,
          lastActivityAt: null,
        },
        {
          id: "ws_demo_coaching",
          name: "Demo Coaching Institute",
          slug: "demo-coaching",
          industry: "EDUCATION",
          is_active: true,
          appointmentsCount: 0,
          purchasedCount: 0,
          conversionRate: 0,
          messagesSent: 0,
          lastActivityAt: null,
        },
      ],
    });
  }

  const overview = await pgGetSuperAdminOverview();
  return NextResponse.json(overview, {
    headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
  });
}
