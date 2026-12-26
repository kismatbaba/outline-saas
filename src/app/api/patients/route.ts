import { NextRequest, NextResponse } from "next/server";
import { getServerDb } from "@/lib/server-db";
import {
  DEFAULT_WORKSPACE_ID,
  hasPostgres,
  pgListPatientsWithHistory,
} from "@/lib/pg-db";
import { getSessionUser, normalizeSaasRole } from "@/lib/saas-auth";

/**
 * GET /api/patients — List all patients/leads with full appointment history & drip campaign status
 */
export async function GET(request: NextRequest) {
  if (hasPostgres()) {
    const user = await getSessionUser();
    const requestedWsId = request.nextUrl.searchParams.get("workspaceId")?.trim();
    const isSuperAdmin = user ? normalizeSaasRole(user.role) === "SUPER_ADMIN" : false;
    const workspaceId = isSuperAdmin
      ? requestedWsId || "all"
      : user?.workspace_id || DEFAULT_WORKSPACE_ID;

    const patients = await pgListPatientsWithHistory(workspaceId);
    return NextResponse.json(
      { patients },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  }

  const db = getServerDb();
  const allAppts = Array.from(db.appointments.values());
  const allQueue = Array.from(db.whatsappQueue.values());

  const patients = Array.from(db.patients.values()).map((p) => {
    const visits = allAppts
      .filter((a) => a.patient_id === p.id)
      .sort((a, b) => b.appointment_date.localeCompare(a.appointment_date))
      .map((a) => {
        const q = allQueue.filter((item) => item.appointment_id === a.id);
        return {
          id: a.id,
          appointment_date: a.appointment_date,
          slot_time: a.slot_time,
          status: a.status,
          treatment_reason:
            a.treatment_reason ?? "General Dental Consultation",
          notes: a.notes ?? "",
          drip_notes: a.drip_notes ?? "",
          created_at: a.created_at,
          dripSummary: {
            sentCount: q.filter((x) => x.status === "sent").length,
            pendingCount: q.filter((x) => x.status === "pending").length,
            failedCount: q.filter((x) => x.status === "failed").length,
          },
        };
      });

    const totalVisits = visits.length;
    const tags: string[] = [];
    if (totalVisits >= 3) tags.push("VIP", "Follow-Up");
    else if (totalVisits === 2) tags.push("Follow-Up");
    else tags.push("New Patient");

    return {
      id: p.id,
      name: p.name,
      phone: p.phone,
      email: p.email,
      referral_code: p.referral_code,
      created_at: p.created_at,
      last_visit_at: p.last_visit_at ?? null,
      totalVisits,
      lastVisitDate: visits[0]?.appointment_date ?? p.created_at.slice(0, 10),
      tags,
      visits,
    };
  });

  return NextResponse.json({ patients });
}
