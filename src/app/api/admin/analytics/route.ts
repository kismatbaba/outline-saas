import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, normalizeSaasRole } from "@/lib/saas-auth";
import {
  hasPostgres,
  pgListAppointmentsWithPatients,
  pgListPatientsWithHistory,
  pgListQueueItems,
} from "@/lib/pg-db";

function computeTrendPct(current: number, previous: number): number {
  if (previous === 0) {
    return current > 0 ? 100 : 0;
  }
  return Math.round(((current - previous) / previous) * 100);
}

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const requestedWsId = request.nextUrl.searchParams.get("workspaceId")?.trim();
  const isSuperAdmin = normalizeSaasRole(user.role) === "SUPER_ADMIN";
  if (!isSuperAdmin) {
    if (!user.workspace_id) {
      return NextResponse.json(
        { error: "403 Forbidden: No workspace assigned." },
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
    ? requestedWsId || user.workspace_id || ""
    : (user.workspace_id as string);

  const daysParam = Number(request.nextUrl.searchParams.get("days") || "30");
  const days = daysParam === 7 || daysParam === 90 ? daysParam : 30;

  const usePg = hasPostgres() && Boolean(workspaceId);

  const [appointments, patients, queueItems] = usePg
    ? await Promise.all([
        pgListAppointmentsWithPatients(workspaceId),
        pgListPatientsWithHistory(workspaceId),
        pgListQueueItems(undefined, workspaceId),
      ])
    : [[], [], []];

  const nowMs = Date.now();
  const periodMs = days * 24 * 60 * 60 * 1000;
  const currentStart = nowMs - periodMs;
  const prevStart = nowMs - periodMs * 2;

  const inCurrent = (iso: string) => {
    const t = new Date(iso).getTime();
    return !Number.isNaN(t) && t >= currentStart;
  };
  const inPrev = (iso: string) => {
    const t = new Date(iso).getTime();
    return !Number.isNaN(t) && t >= prevStart && t < currentStart;
  };

  // KPI 1: Total Bookings
  const bookingsCurrent = appointments.filter((a) =>
    inCurrent(a.created_at)
  ).length;
  const bookingsPrev = appointments.filter((a) => inPrev(a.created_at)).length;

  // KPI 2: New Patients
  const patientsCurrent = patients.filter((p) =>
    inCurrent(p.created_at)
  ).length;
  const patientsPrev = patients.filter((p) => inPrev(p.created_at)).length;

  // KPI 3: WhatsApp Sent (sent / delivered / read)
  const isSentItem = (q: (typeof queueItems)[number]) =>
    q.status === "sent" ||
    q.delivery_status === "sent" ||
    q.delivery_status === "delivered" ||
    q.delivery_status === "read";

  const sentCurrent = queueItems.filter(
    (q) => isSentItem(q) && inCurrent(q.sent_at ?? q.created_at)
  ).length;
  const sentPrev = queueItems.filter(
    (q) => isSentItem(q) && inPrev(q.sent_at ?? q.created_at)
  ).length;

  // KPI 4: Pending / Left in Drip
  const pendingCurrent = queueItems.filter(
    (q) => q.status === "pending"
  ).length;
  const pendingPrev = queueItems.filter(
    (q) => q.status === "pending" && inPrev(q.created_at)
  ).length;

  const failedWhatsappCount = queueItems.filter(
    (q) => q.status === "failed" || q.delivery_status === "failed"
  ).length;

  // Build daily time-series buckets across the selected period (up to 14 evenly spaced buckets for crisp charts)
  const bucketCount = days === 7 ? 7 : days === 30 ? 10 : 12;
  const bucketSizeMs = periodMs / bucketCount;
  const series = Array.from({ length: bucketCount }, (_, i) => {
    const start = currentStart + i * bucketSizeMs;
    const end = start + bucketSizeMs;
    const label = new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
    }).format(new Date(end));

    const inBucket = (iso: string) => {
      const t = new Date(iso).getTime();
      return !Number.isNaN(t) && t >= start && t <= end;
    };

    const bookings = appointments.filter((a) => inBucket(a.created_at)).length;
    const completed = appointments.filter(
      (a) => a.status === "completed" && inBucket(a.created_at)
    ).length;
    const whatsappDelivered = queueItems.filter(
      (q) => isSentItem(q) && inBucket(q.sent_at ?? q.created_at)
    ).length;
    const newPts = patients.filter((p) => inBucket(p.created_at)).length;
    const pending = queueItems.filter(
      (q) => q.status === "pending" && inBucket(q.created_at)
    ).length;

    return {
      label,
      bookings,
      completed,
      whatsappDelivered,
      newPatients: newPts,
      pending,
    };
  });

  // Donut Chart Breakdown: Completed/Sent vs Pending/Upcoming vs No-Show/Failed
  const completedOrSent =
    appointments.filter((a) => a.status === "completed").length +
    queueItems.filter(isSentItem).length;
  const pendingOrUpcoming =
    appointments.filter((a) => a.status === "scheduled").length +
    queueItems.filter((q) => q.status === "pending").length;
  const noShowOrFailed =
    appointments.filter(
      (a) => a.status === "no_show" || a.status === "cancelled"
    ).length + failedWhatsappCount;

  const totalDonut = completedOrSent + pendingOrUpcoming + noShowOrFailed;

  const donut = [
    {
      name: "Completed / Sent",
      value: completedOrSent,
      pct: totalDonut ? Math.round((completedOrSent / totalDonut) * 100) : 0,
      color: "#10B981",
    },
    {
      name: "Pending / Upcoming",
      value: pendingOrUpcoming,
      pct: totalDonut ? Math.round((pendingOrUpcoming / totalDonut) * 100) : 0,
      color: "#0049C2",
    },
    {
      name: "No-Show / Failed",
      value: noShowOrFailed,
      pct: totalDonut ? Math.round((noShowOrFailed / totalDonut) * 100) : 0,
      color: "#F43F5E",
    },
  ];

  return NextResponse.json({
    days,
    kpis: {
      totalBookings: {
        value: bookingsCurrent,
        trend: computeTrendPct(bookingsCurrent, bookingsPrev),
      },
      newPatients: {
        value: patientsCurrent,
        trend: computeTrendPct(patientsCurrent, patientsPrev),
      },
      whatsappSent: {
        value: sentCurrent,
        trend: computeTrendPct(sentCurrent, sentPrev),
      },
      pendingInDrip: {
        value: pendingCurrent,
        trend: computeTrendPct(pendingCurrent, pendingPrev),
      },
    },
    failedWhatsappCount,
    series,
    donut,
    recentAppointments: appointments,
  });
}
