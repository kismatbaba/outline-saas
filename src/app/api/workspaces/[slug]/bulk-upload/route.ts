import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/saas-auth";
import {
  hasPostgres,
  pgBulkUploadWorkspaceLeads,
  pgGetWorkspaceBySlug,
  pgInsertAuditLog,
  type BulkUploadLeadRow,
} from "@/lib/pg-db";

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCsvText(csvText: string): BulkUploadLeadRow[] {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9_]/g, "_")
  );
  const rows: BulkUploadLeadRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      record[h] = cols[idx] ?? "";
    });

    const name =
      record.name ||
      record.full_name ||
      record.lead_name ||
      record.patient_name ||
      "";
    const phone =
      record.phone ||
      record.mobile ||
      record.whatsapp ||
      record.phone_number ||
      "";
    const email = record.email || record.email_address || "";
    const service =
      record.service ||
      record.service_name ||
      record.treatment_reason ||
      record.treatment ||
      "";
    const appointment_date =
      record.appointment_date || record.date || record.visit_date || "";
    const slot_time = record.slot_time || record.slot || record.time || "";
    const status = record.status || "";
    const notes = record.notes || record.note || "";

    rows.push({
      name,
      phone,
      email,
      service,
      appointment_date,
      slot_time,
      status,
      notes,
    });
  }

  return rows;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const { slug } = await context.params;
  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  try {
    const workspace = await pgGetWorkspaceBySlug(slug);
    if (!workspace) {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    if (
      user.role !== "SUPER_ADMIN" &&
      user.workspace_id &&
      user.workspace_id !== workspace.id
    ) {
      return NextResponse.json(
        { error: "403 Forbidden: Access denied for this workspace." },
        { status: 403 }
      );
    }

    if (
      user.role !== "SUPER_ADMIN" &&
      !(user.role === "ADMIN" && workspace.allow_admin_bulk_upload)
    ) {
      return NextResponse.json(
        { error: "Bulk upload is restricted to Super Admin." },
        { status: 403 }
      );
    }

    let parsedRows: BulkUploadLeadRow[] = [];
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "CSV file is required." },
          { status: 400 }
        );
      }
      const csvText = await file.text();
      parsedRows = parseCsvText(csvText);
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        rows?: BulkUploadLeadRow[];
        csvText?: string;
      };
      if (Array.isArray(body.rows)) {
        parsedRows = body.rows;
      } else if (typeof body.csvText === "string") {
        parsedRows = parseCsvText(body.csvText);
      }
    }

    if (parsedRows.length === 0) {
      return NextResponse.json(
        {
          error:
            "No valid data rows found. Ensure your CSV has a header row (name, phone, ...) and at least 1 data row.",
        },
        { status: 400 }
      );
    }

    const result = await pgBulkUploadWorkspaceLeads(workspace.id, parsedRows);

    await pgInsertAuditLog({
      actorUserId: user.id,
      actorName: user.name || user.email,
      actorRole: user.role,
      workspaceId: workspace.id,
      action: "BULK_DATA_UPLOADED",
      entityType: "WORKSPACE",
      entityId: workspace.id,
      summary: `Bulk uploaded ${result.importedPatients} lead(s) and ${result.importedAppointments} appointment(s) to ${workspace.name}`,
      metadata: result,
    });

    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to process bulk upload.",
      },
      { status: 500 }
    );
  }
}
