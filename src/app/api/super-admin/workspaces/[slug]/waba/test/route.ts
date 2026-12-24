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
  let body: { phone_number_id?: string; access_token?: string } = {};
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

  const phoneNumberId =
    body.phone_number_id?.trim() || secret?.phone_number_id || "";
  const rawIncomingToken = body.access_token?.trim() || "";
  const accessToken =
    rawIncomingToken && !rawIncomingToken.includes("••••")
      ? rawIncomingToken
      : secret?.access_token || "";

  if (!phoneNumberId || !accessToken) {
    return NextResponse.json(
      {
        ok: false,
        connected: false,
        error: "Phone Number ID and Access Token are required to test connection.",
      },
      { status: 400 }
    );
  }

  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || "v25.0";
  const url = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}?fields=id,display_phone_number,verified_name`;

  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const data = (await res.json()) as {
      id?: string;
      display_phone_number?: string;
      verified_name?: string;
      error?: { message?: string; code?: number; fbtrace_id?: string };
    };

    if (!res.ok || data.error) {
      return NextResponse.json(
        {
          ok: false,
          connected: false,
          error:
            data.error?.message || `Meta Graph API returned HTTP ${res.status}`,
          code: data.error?.code,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      connected: true,
      id: data.id,
      display_phone_number: data.display_phone_number ?? null,
      verified_name: data.verified_name ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        connected: false,
        error:
          err instanceof Error
            ? err.message
            : "Network error contacting Meta Graph API.",
      },
      { status: 500 }
    );
  }
}
