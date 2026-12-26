import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, normalizeSaasRole } from "@/lib/saas-auth";
import {
  hasPostgres,
  pgGetWorkspaceById,
  pgGetWorkspaceBySlug,
} from "@/lib/pg-db";

function getIndustryLabels(industry: string) {
  const norm = industry.trim().toUpperCase();
  if (norm === "HEALTHCARE" || norm === "DENTAL" || norm === "CLINIC") {
    return {
      customerSingular: "Patient",
      customerPlural: "Patients",
      bookingLabel: "Appointments",
    };
  }
  if (norm === "EDUCATION" || norm === "COACHING") {
    return {
      customerSingular: "Student",
      customerPlural: "Students",
      bookingLabel: "Sessions",
    };
  }
  return {
    customerSingular: "Lead",
    customerPlural: "Leads",
    bookingLabel: "Bookings",
  };
}

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      {
        status: 401,
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
      }
    );
  }

  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  const requestedSlug = request.nextUrl.searchParams.get("slug")?.trim() || null;
  const isSuperAdmin = normalizeSaasRole(user.role) === "SUPER_ADMIN";

  let workspace = null;
  if (isSuperAdmin) {
    if (requestedSlug) {
      workspace = await pgGetWorkspaceBySlug(requestedSlug);
    } else if (user.workspace_id) {
      workspace = await pgGetWorkspaceById(user.workspace_id);
    }
  } else {
    if (!user.workspace_id) {
      return NextResponse.json(
        { error: "403 Forbidden: No workspace assigned to this account." },
        { status: 403 }
      );
    }
    workspace = await pgGetWorkspaceById(user.workspace_id);
    if (requestedSlug && workspace && workspace.slug !== requestedSlug) {
      return NextResponse.json(
        { error: "403 Forbidden: Cross-tenant workspace access denied." },
        { status: 403 }
      );
    }
  }

  if (!workspace) {
    return NextResponse.json(
      { error: "Workspace not found." },
      { status: 404 }
    );
  }

  return NextResponse.json(
    {
      role: normalizeSaasRole(user.role),
      workspace: {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        industry: workspace.industry,
        allow_admin_bulk_upload: workspace.allow_admin_bulk_upload === true,
      },
      labels: getIndustryLabels(workspace.industry),
    },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
}
