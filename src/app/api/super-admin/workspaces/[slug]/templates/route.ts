import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, requireSuperAdmin } from "@/lib/saas-auth";
import {
  hasPostgres,
  pgDeleteWorkspaceTemplate,
  pgGetWorkspaceBySlug,
  pgGetWorkspaceWabaSecret,
  pgInsertAuditLog,
  pgListWorkspaceTemplates,
  pgUpsertWorkspaceTemplates,
  type WorkspaceTemplateButton,
} from "@/lib/pg-db";
import { extractMetaError } from "@/lib/whatsapp";

const META_GRAPH_VERSION = "v21.0";

interface MetaComponent {
  type?: string;
  format?: string;
  text?: string;
  buttons?: Array<{
    type?: string;
    text?: string;
    url?: string;
    phone_number?: string;
  }>;
}

function parseMetaComponents(components?: MetaComponent[]) {
  const list = Array.isArray(components) ? components : [];
  const headerComp = list.find((c) => c.type === "HEADER");
  const bodyComp = list.find((c) => c.type === "BODY");
  const footerComp = list.find((c) => c.type === "FOOTER");
  const buttonsComp = list.find((c) => c.type === "BUTTONS");

  const buttons: WorkspaceTemplateButton[] = (buttonsComp?.buttons ?? []).map(
    (b) => ({
      type:
        b.type === "URL"
          ? "URL"
          : b.type === "PHONE_NUMBER"
            ? "PHONE_NUMBER"
            : "QUICK_REPLY",
      text: b.text ?? "",
      ...(b.url ? { url: b.url } : {}),
      ...(b.phone_number ? { phone_number: b.phone_number } : {}),
    })
  );

  return {
    header_text: headerComp?.text ?? null,
    body_text: bodyComp?.text ?? "",
    footer_text: footerComp?.text ?? null,
    buttons,
    components: list as unknown as Record<string, unknown>[],
  };
}

function buildMetaComponents(input: {
  header?: string;
  headerSample?: string;
  body: string;
  footer?: string;
  samples?: string[];
  buttons?: WorkspaceTemplateButton[];
}): Record<string, unknown>[] {
  const components: Record<string, unknown>[] = [];
  if (input.header?.trim()) {
    const headerComp: Record<string, unknown> = {
      type: "HEADER",
      format: "TEXT",
      text: input.header.trim(),
    };
    if (/\{\{1\}\}/.test(input.header) && input.headerSample?.trim()) {
      headerComp.example = { header_text: [input.headerSample.trim()] };
    }
    components.push(headerComp);
  }
  const bodyComp: Record<string, unknown> = {
    type: "BODY",
    text: input.body.trim(),
  };
  if (input.samples && input.samples.length > 0) {
    bodyComp.example = { body_text: [input.samples] };
  }
  components.push(bodyComp);

  if (input.footer?.trim()) {
    components.push({
      type: "FOOTER",
      text: input.footer.trim(),
    });
  }

  const validButtons = (input.buttons ?? []).filter((b) => b.text?.trim());
  if (validButtons.length > 0) {
    components.push({
      type: "BUTTONS",
      buttons: validButtons.map((b) => {
        if (b.type === "URL") {
          return { type: "URL", text: b.text.trim(), url: b.url?.trim() || "" };
        }
        if (b.type === "PHONE_NUMBER") {
          return {
            type: "PHONE_NUMBER",
            text: b.text.trim(),
            phone_number: b.phone_number?.trim() || "",
          };
        }
        return { type: "QUICK_REPLY", text: b.text.trim() };
      }),
    });
  }

  return components;
}

export async function GET(
  _request: NextRequest,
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
    return NextResponse.json({
      ok: true,
      templates: [],
      role: user.role,
      hasWabaConfig: false,
    });
  }

  try {
    const ws = await pgGetWorkspaceBySlug(slug);
    if (!ws) {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    if (user.role !== "SUPER_ADMIN" && user.workspace_id !== ws.id) {
      return NextResponse.json(
        { error: "403 Forbidden: Access denied for this workspace." },
        { status: 403 }
      );
    }

    const [templates, secret] = await Promise.all([
      pgListWorkspaceTemplates(ws.id),
      pgGetWorkspaceWabaSecret(slug),
    ]);

    return NextResponse.json({
      ok: true,
      templates,
      role: user.role,
      hasWabaConfig: Boolean(secret?.waba_id && secret?.access_token),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load templates.",
      },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  let body: {
    action?: "sync" | "create";
    name?: string;
    category?: "UTILITY" | "MARKETING" | "AUTHENTICATION";
    language?: string;
    header?: string;
    headerSample?: string;
    body?: string;
    footer?: string;
    samples?: string[];
    buttons?: WorkspaceTemplateButton[];
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  try {
    const ws = await pgGetWorkspaceBySlug(slug);
    if (!ws) {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    const secret = await pgGetWorkspaceWabaSecret(slug);
    const wabaId = secret?.waba_id?.trim() || "";
    const accessToken = secret?.access_token?.trim() || "";

    if (!wabaId || !accessToken) {
      return NextResponse.json(
        {
          error:
            "Workspace Meta WABA ID and Permanent Access Token must be configured in Settings before syncing or submitting templates.",
        },
        { status: 400 }
      );
    }

    if (body.action === "sync") {
      const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(wabaId)}/message_templates?fields=id,name,status,category,language,components,rejected_reason&limit=100`;
      const res = await fetch(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });
      const data = (await res.json()) as {
        data?: Array<{
          id: string;
          name: string;
          status: string;
          category: string;
          language: string;
          rejected_reason?: string;
          components?: MetaComponent[];
        }>;
        error?: unknown;
      };

      if (!res.ok) {
        const metaErr = extractMetaError(data, res.status);
        return NextResponse.json(
          { error: metaErr.message },
          { status: res.status >= 400 ? res.status : 400 }
        );
      }

      const parsed = (data.data ?? []).map((tpl) => {
        const c = parseMetaComponents(tpl.components);
        return {
          meta_template_id: tpl.id,
          name: tpl.name,
          category: tpl.category || "UTILITY",
          language: tpl.language || "en",
          status: tpl.status || "PENDING",
          rejected_reason: tpl.rejected_reason ?? null,
          ...c,
        };
      });

      const templates = await pgUpsertWorkspaceTemplates(ws.id, parsed);

      await pgInsertAuditLog({
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        actorRole: auth.user.role,
        workspaceId: ws.id,
        action: "WABA_TEMPLATES_SYNCED",
        entityType: "TEMPLATE",
        entityId: wabaId,
        summary: `Synced ${parsed.length} WhatsApp template(s) from Meta WABA ${wabaId}`,
      });

      return NextResponse.json({
        ok: true,
        count: parsed.length,
        templates,
      });
    }

    // Create & Submit to Meta for Approval
    const formattedName = (body.name ?? "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "_")
      .replace(/[^a-z0-9_]/g, "");
    const category =
      body.category === "MARKETING"
        ? "MARKETING"
        : body.category === "AUTHENTICATION"
          ? "AUTHENTICATION"
          : "UTILITY";
    const language = body.language?.trim() || "en";
    const bodyText = body.body?.trim() ?? "";

    if (formattedName.length < 2) {
      return NextResponse.json(
        { error: "Template name must be at least 2 characters (snake_case)." },
        { status: 400 }
      );
    }
    if (!bodyText) {
      return NextResponse.json(
        { error: "Template body text is required." },
        { status: 400 }
      );
    }

    for (const btn of body.buttons ?? []) {
      if (!btn.text?.trim()) continue;
      if (btn.type === "PHONE_NUMBER") {
        const digits = (btn.phone_number ?? "").replace(/\D/g, "");
        if (digits.length < 8) {
          return NextResponse.json(
            {
              error: `Call button "${btn.text.trim()}" requires a valid phone number (e.g. +919893130360).`,
            },
            { status: 400 }
          );
        }
      } else if (btn.type === "URL") {
        const u = (btn.url ?? "").trim();
        if (!u.startsWith("https://")) {
          return NextResponse.json(
            {
              error: `URL button "${btn.text.trim()}" requires a valid https:// URL.`,
            },
            { status: 400 }
          );
        }
      }
    }

    const components = buildMetaComponents({
      header: body.header,
      headerSample: body.headerSample,
      body: bodyText,
      footer: body.footer,
      samples: body.samples,
      buttons: body.buttons,
    });

    const metaRes = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(wabaId)}/message_templates`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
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

    const metaData = (await metaRes.json()) as {
      id?: string;
      status?: string;
      error?: unknown;
    };

    if (!metaRes.ok) {
      const metaErr = extractMetaError(metaData, metaRes.status);
      return NextResponse.json(
        { error: metaErr.message },
        { status: metaRes.status >= 400 ? metaRes.status : 400 }
      );
    }

    const templates = await pgUpsertWorkspaceTemplates(ws.id, [
      {
        meta_template_id: metaData.id ?? null,
        name: formattedName,
        category,
        language,
        status: metaData.status || "PENDING",
        rejected_reason: null,
        header_text: body.header?.trim() || null,
        body_text: bodyText,
        footer_text: body.footer?.trim() || null,
        buttons: (body.buttons ?? []).filter((b) => b.text?.trim()),
        components,
      },
    ]);

    await pgInsertAuditLog({
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      workspaceId: ws.id,
      action: "WABA_TEMPLATE_SUBMITTED",
      entityType: "TEMPLATE",
      entityId: metaData.id ?? formattedName,
      summary: `Submitted template "${formattedName}" (${category}, ${language}) to Meta for approval`,
    });

    return NextResponse.json({ ok: true, templates }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to process template.",
      },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  let body: {
    meta_template_id?: string | null;
    name?: string;
    category?: "UTILITY" | "MARKETING" | "AUTHENTICATION";
    language?: string;
    header?: string;
    headerSample?: string;
    body?: string;
    footer?: string;
    samples?: string[];
    buttons?: WorkspaceTemplateButton[];
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  try {
    const ws = await pgGetWorkspaceBySlug(slug);
    if (!ws) {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    const name = body.name?.trim() ?? "";
    const language = body.language?.trim() || "en";
    const category = body.category ?? "UTILITY";
    const bodyText = body.body?.trim() ?? "";

    if (!name || !bodyText) {
      return NextResponse.json(
        { error: "Template name and body are required." },
        { status: 400 }
      );
    }

    const components = buildMetaComponents({
      header: body.header,
      headerSample: body.headerSample,
      body: bodyText,
      footer: body.footer,
      samples: body.samples,
      buttons: body.buttons,
    });

    const secret = await pgGetWorkspaceWabaSecret(slug);
    const accessToken = secret?.access_token?.trim() || "";

    if (body.meta_template_id && accessToken) {
      const metaRes = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(body.meta_template_id)}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ category, components }),
        }
      );
      const metaData = (await metaRes.json()) as { error?: unknown };
      if (!metaRes.ok) {
        const metaErr = extractMetaError(metaData, metaRes.status);
        return NextResponse.json(
          { error: metaErr.message },
          { status: metaRes.status >= 400 ? metaRes.status : 400 }
        );
      }
    }

    const templates = await pgUpsertWorkspaceTemplates(ws.id, [
      {
        meta_template_id: body.meta_template_id ?? null,
        name,
        category,
        language,
        status: "PENDING",
        rejected_reason: null,
        header_text: body.header?.trim() || null,
        body_text: bodyText,
        footer_text: body.footer?.trim() || null,
        buttons: (body.buttons ?? []).filter((b) => b.text?.trim()),
        components,
      },
    ]);

    await pgInsertAuditLog({
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      workspaceId: ws.id,
      action: "WABA_TEMPLATE_UPDATED",
      entityType: "TEMPLATE",
      entityId: body.meta_template_id ?? name,
      summary: `Updated WhatsApp template "${name}" (${language})`,
    });

    return NextResponse.json({ ok: true, templates });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update template.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
  const name = request.nextUrl.searchParams.get("name")?.trim() ?? "";
  if (!id && !name) {
    return NextResponse.json(
      { error: "Template id or name is required." },
      { status: 400 }
    );
  }

  try {
    const ws = await pgGetWorkspaceBySlug(slug);
    if (!ws) {
      return NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      );
    }

    const secret = await pgGetWorkspaceWabaSecret(slug);
    const wabaId = secret?.waba_id?.trim() || "";
    const accessToken = secret?.access_token?.trim() || "";

    if (name && wabaId && accessToken) {
      const metaRes = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(wabaId)}/message_templates?name=${encodeURIComponent(name)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (!metaRes.ok) {
        const metaData = (await metaRes.json().catch(() => ({}))) as {
          error?: unknown;
        };
        const metaErr = extractMetaError(metaData, metaRes.status);
        return NextResponse.json(
          { error: metaErr.message },
          { status: metaRes.status >= 400 ? metaRes.status : 400 }
        );
      }
    }

    const templates = await pgDeleteWorkspaceTemplate(ws.id, id || name);

    await pgInsertAuditLog({
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      workspaceId: ws.id,
      action: "WABA_TEMPLATE_DELETED",
      entityType: "TEMPLATE",
      entityId: id || name,
      summary: `Deleted WhatsApp template "${name || id}"`,
    });

    return NextResponse.json({ ok: true, templates });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to delete template.",
      },
      { status: 500 }
    );
  }
}
