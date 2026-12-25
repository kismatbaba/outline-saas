import { NextRequest, NextResponse } from "next/server";
import { getServerDb } from "@/lib/server-db";
import {
  DEFAULT_WORKSPACE_ID,
  hasPostgres,
  pgListWorkspaceTemplates,
} from "@/lib/pg-db";
import { getSessionUser, requireSuperAdmin } from "@/lib/saas-auth";
import {
  WaTemplateCategory,
  WaTemplateStatus,
  WhatsAppTemplateItem,
} from "@/lib/slots";
import {
  assertWhatsAppEnv,
  extractMetaError,
  getWhatsAppEnvConfig,
} from "@/lib/whatsapp";

const globalForTemplates = globalThis as unknown as {
  __bhatnagarDemoTemplates?: WhatsAppTemplateItem[];
};

function getDemoTemplates(): WhatsAppTemplateItem[] {
  if (!globalForTemplates.__bhatnagarDemoTemplates) {
    globalForTemplates.__bhatnagarDemoTemplates = [];
  }
  return globalForTemplates.__bhatnagarDemoTemplates;
}

/**
 * GET /api/whatsapp/templates
 * Calls Meta Graph API /{apiVersion}/{wabaId}/message_templates in live mode,
 * or returns seeded templates when DEMO_MODE=true.
 */
export async function GET(request: NextRequest) {
  if (hasPostgres()) {
    const user = await getSessionUser();
    const wsId =
      request.nextUrl.searchParams.get("workspaceId")?.trim() ||
      user?.workspace_id ||
      DEFAULT_WORKSPACE_ID;
    const dbTemplates = await pgListWorkspaceTemplates(wsId);
    if (dbTemplates.length > 0) {
      return NextResponse.json({
        mode: "postgres",
        templates: dbTemplates.map((t) => ({
          id: t.meta_template_id ?? t.id,
          name: t.name,
          status: t.status,
          category: t.category,
          language: t.language,
          header: t.header_text ?? undefined,
          body: t.body_text,
          footer: t.footer_text ?? undefined,
          buttons: t.buttons,
          rejected_reason: t.rejected_reason ?? undefined,
        })),
      });
    }
  }

  const db = getServerDb();
  const queryWabaId = request.nextUrl.searchParams.get("wabaId")?.trim();
  const config = getWhatsAppEnvConfig({
    wabaId: queryWabaId || db.whatsappSettings.wabaId,
  });

  if (config.demoMode) {
    return NextResponse.json({
      mode: "demo",
      templates: getDemoTemplates(),
    });
  }

  try {
    assertWhatsAppEnv(config, ["wabaId", "accessToken"]);
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Missing Meta WABA config",
      },
      { status: 400 }
    );
  }

  try {
    const fields =
      "id,name,status,category,language,components,quality_score,rejected_reason";
    const res = await fetch(
      `https://graph.facebook.com/${config.apiVersion}/${config.wabaId}/message_templates?fields=${fields}`,
      {
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
        },
        cache: "no-store",
      }
    );

    const data = (await res.json()) as {
      data?: {
        id: string;
        name: string;
        status: WaTemplateStatus;
        category: WaTemplateCategory;
        language: string;
        components?: { type: string; text?: string }[];
      }[];
      error?: unknown;
    };

    if (!res.ok) {
      const metaErr = extractMetaError(data, res.status);
      return NextResponse.json(
        {
          error: metaErr.message,
          errorCode: metaErr.code,
          errorSubcode: metaErr.subcode,
          fbtraceId: metaErr.fbtraceId,
          errorDetails: metaErr.details,
        },
        { status: res.status }
      );
    }

    const templates: WhatsAppTemplateItem[] = (data.data ?? []).map((tpl) => {
      const headerComp = tpl.components?.find((c) => c.type === "HEADER");
      const bodyComp = tpl.components?.find((c) => c.type === "BODY");
      return {
        id: tpl.id,
        name: tpl.name,
        status: tpl.status,
        category: tpl.category,
        language: tpl.language,
        header: headerComp?.text,
        body: bodyComp?.text ?? "",
      };
    });

    return NextResponse.json({
      mode: "connected",
      templates,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to sync templates from Meta.",
      },
      { status: 500 }
    );
  }
}

interface CreateTemplateBody {
  name?: string;
  category?: WaTemplateCategory;
  language?: string;
  header?: string;
  body?: string;
  samples?: string[];
  wabaId?: string;
}

/**
 * POST /api/whatsapp/templates
 * Submits a new message template to Meta Graph API /{apiVersion}/{wabaId}/message_templates
 * or adds it as PENDING when DEMO_MODE=true.
 */
export async function POST(request: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  let payload: CreateTemplateBody;
  try {
    payload = (await request.json()) as CreateTemplateBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const formattedName = (payload.name ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "");

  const category: WaTemplateCategory =
    payload.category === "MARKETING" ? "MARKETING" : "UTILITY";
  const language = payload.language?.trim() || "en";
  const header = payload.header?.trim() || undefined;
  const body = payload.body?.trim() ?? "";
  const samples = Array.isArray(payload.samples) ? payload.samples : [];

  if (formattedName.length < 2) {
    return NextResponse.json(
      { error: "Template name must be at least 2 characters." },
      { status: 400 }
    );
  }
  if (header && /\{\{.*?\}\}/.test(header)) {
    return NextResponse.json(
      { error: "Plain-text header cannot contain variables." },
      { status: 400 }
    );
  }
  if (!body) {
    return NextResponse.json(
      { error: "Template body is required." },
      { status: 400 }
    );
  }

  const db = getServerDb();
  const config = getWhatsAppEnvConfig({
    wabaId: payload.wabaId?.trim() || db.whatsappSettings.wabaId,
  });

  if (config.demoMode) {
    const newTpl: WhatsAppTemplateItem = {
      id: `tpl_${Date.now()}`,
      name: formattedName,
      status: "PENDING",
      category,
      language,
      header,
      body,
      samples,
    };
    const current = getDemoTemplates();
    globalForTemplates.__bhatnagarDemoTemplates = [newTpl, ...current];
    return NextResponse.json(
      { mode: "demo", template: newTpl },
      { status: 201 }
    );
  }

  try {
    assertWhatsAppEnv(config, ["wabaId", "accessToken"]);
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Missing Meta WABA config",
      },
      { status: 400 }
    );
  }

  const components: Record<string, unknown>[] = [];
  if (header) {
    components.push({
      type: "HEADER",
      format: "TEXT",
      text: header,
    });
  }
  const bodyComponent: Record<string, unknown> = {
    type: "BODY",
    text: body,
  };
  if (samples.length > 0) {
    bodyComponent.example = {
      body_text: [samples],
    };
  }
  components.push(bodyComponent);

  try {
    const res = await fetch(
      `https://graph.facebook.com/${config.apiVersion}/${config.wabaId}/message_templates`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: formattedName,
          category,
          language,
          allow_category_change: true,
          components,
        }),
      }
    );

    const data = (await res.json()) as {
      id?: string;
      status?: WaTemplateStatus;
      error?: unknown;
    };

    if (!res.ok) {
      const metaErr = extractMetaError(data, res.status);
      return NextResponse.json(
        {
          error: metaErr.message,
          errorCode: metaErr.code,
          errorSubcode: metaErr.subcode,
          fbtraceId: metaErr.fbtraceId,
          errorDetails: metaErr.details,
        },
        { status: res.status }
      );
    }

    const created: WhatsAppTemplateItem = {
      id: data.id ?? `tpl_${Date.now()}`,
      name: formattedName,
      status: data.status ?? "PENDING",
      category,
      language,
      header,
      body,
      samples,
    };

    return NextResponse.json(
      { mode: "connected", template: created },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to submit template to Meta.",
      },
      { status: 500 }
    );
  }
}
