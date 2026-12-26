import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getSessionUser, normalizeSaasRole } from "@/lib/saas-auth";
import {
  hasPostgres,
  pgBulkUploadWorkspaceLeads,
  pgGetWorkspaceBySlug,
  pgInsertAuditLog,
  type BulkUploadLeadRow,
} from "@/lib/pg-db";

function normalizeHeader(raw: string): "name" | "phone" | "email" | "unknown" {
  const h = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (h === "name") return "name";
  if (h === "whatsapp_number" || h === "whatsapp" || h === "phone") {
    return "phone";
  }
  if (h === "email_id" || h === "email") return "email";
  return "unknown";
}

function parseRowsFromMatrix(matrix: unknown[][]): {
  rows: BulkUploadLeadRow[];
  error?: string;
} {
  const nonEmpty = matrix.filter((r) =>
    r.some((cell) => String(cell ?? "").trim() !== "")
  );
  if (nonEmpty.length < 2) {
    return {
      rows: [],
      error:
        "File must contain a header row (Name, WhatsApp Number, Email ID) and at least 1 data row.",
    };
  }

  const rawHeaders = nonEmpty[0].map((c) => String(c ?? "").trim());
  const nonEmptyHeaders = rawHeaders.filter(Boolean);
  const mapped = nonEmptyHeaders.map(normalizeHeader);

  if (
    nonEmptyHeaders.length !== 3 ||
    mapped.includes("unknown") ||
    !mapped.includes("name") ||
    !mapped.includes("phone") ||
    !mapped.includes("email")
  ) {
    return {
      rows: [],
      error:
        "Invalid columns. File must contain only 3 columns: Name, WhatsApp Number, and Email ID.",
    };
  }

  const idxName = rawHeaders.findIndex((h) => normalizeHeader(h) === "name");
  const idxPhone = rawHeaders.findIndex((h) => normalizeHeader(h) === "phone");
  const idxEmail = rawHeaders.findIndex((h) => normalizeHeader(h) === "email");

  const rows: BulkUploadLeadRow[] = [];
  for (let i = 1; i < nonEmpty.length; i++) {
    const r = nonEmpty[i];
    rows.push({
      name: String(r[idxName] ?? "").trim(),
      phone: String(r[idxPhone] ?? "").trim(),
      email: String(r[idxEmail] ?? "").trim(),
    });
  }

  return { rows };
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

    const normalizedRole = normalizeSaasRole(user.role);
    if (
      normalizedRole !== "SUPER_ADMIN" &&
      user.workspace_id &&
      user.workspace_id !== workspace.id
    ) {
      return NextResponse.json(
        { error: "403 Forbidden: Access denied for this workspace." },
        { status: 403 }
      );
    }

    if (
      normalizedRole !== "SUPER_ADMIN" &&
      workspace.allow_admin_bulk_upload !== true
    ) {
      return NextResponse.json(
        { error: "Bulk upload is restricted to Super Admin." },
        { status: 403 }
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "Please upload a .csv or .xlsx file." },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "A .csv or .xlsx file is required." },
        { status: 400 }
      );
    }

    const fileName = file.name.toLowerCase();
    if (!fileName.endsWith(".csv") && !fileName.endsWith(".xlsx")) {
      return NextResponse.json(
        { error: "Only .csv and .xlsx files are allowed." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(arrayBuffer), { type: "array" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return NextResponse.json(
        { error: "The uploaded file has no sheets." },
        { status: 400 }
      );
    }

    const sheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
    });

    const parsed = parseRowsFromMatrix(matrix);
    if (parsed.error) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const result = await pgBulkUploadWorkspaceLeads(workspace.id, parsed.rows);

    await pgInsertAuditLog({
      actorUserId: user.id,
      actorName: user.name || user.email,
      actorRole: user.role,
      workspaceId: workspace.id,
      action: "BULK_DATA_UPLOADED",
      entityType: "WORKSPACE",
      entityId: workspace.id,
      summary: `${result.message} (${file.name})`,
      metadata: { fileName: file.name, ...result },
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
