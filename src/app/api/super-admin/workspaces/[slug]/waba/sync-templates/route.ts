import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/saas-auth";
import { hasPostgres, pgGetWorkspaceWabaSecret } from "@/lib/pg-db";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  let body: { waba_id?: string; access_token?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    // optional body
  }

  const secret = hasPostgres() ? await pgGetWorkspaceWabaSecret(slug) : null;
  if (hasPostgres() && !secret) {
    return NextResponse.json(
      { ok: false, error: "Workspace not found." },
      { status: 404 }
    );
  }

  const wabaId = body.waba_id?.trim() || secret?.waba_id || "";
  const rawIncomingToken = body.access_token?.trim() || "";
  const accessToken =
    rawIncomingToken && !rawIncomingToken.includes("••••")
      ? rawIncomingToken
      : secret?.access_token || "";

  if (!wabaId || !accessToken) {
    return NextResponse.json(
      {
        ok: false,
        error: "WABA ID and Access Token are required to sync templates.",
      },
      { status: 400 }
    );
  }

  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || "v25.0";
  const url = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(wabaId)}/message_templates?fields=id,name,status,category,language,components&limit=100`;

  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const data = (await res.json()) as {
      data?: Array<{
        id: string;
        name: string;
        status: string;
        category: string;
        language: string;
      }>;
      error?: { message?: string; code?: number };
    };

    if (!res.ok || data.error) {
      return NextResponse.json(
        {
          ok: false,
          error:
            data.error?.message || `Meta Graph API returned HTTP ${res.status}`,
          code: data.error?.code,
        },
        { status: 400 }
      );
    }

    const templates = data.data ?? [];
    return NextResponse.json({
      ok: true,
      count: templates.length,
      templates,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Network error contacting Meta Graph API.",
      },
      { status: 500 }
    );
  }
}
