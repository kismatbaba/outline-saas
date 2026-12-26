import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/saas-auth";
import {
  hasPostgres,
  pgCreateFlow,
  pgDeleteCustomFlow,
  pgDeleteStep,
  pgGetFlowsWithStats,
  pgGetWorkspaceBySlug,
  pgInsertAuditLog,
  pgSaveFlow,
} from "@/lib/pg-db";
import type {
  DbDripStep,
  DripTriggerEvent,
  FlowCategoryType,
  FlowEdgeConfig,
  MenuShortcutItem,
  TriggerConfig,
} from "@/lib/server-db";

async function resolveWorkspaceBySlug(slug: string) {
  return pgGetWorkspaceBySlug(slug);
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured.", flows: [] },
      { status: 503 }
    );
  }

  try {
    const ws = await resolveWorkspaceBySlug(slug);
    if (!ws) {
      return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
    }

    const flows = await pgGetFlowsWithStats(ws.id);
    return NextResponse.json(
      {
        flows,
        workspaceId: ws.id,
        workspaceName: ws.name,
        alertPhone: ws.alert_phone,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err) {
    console.error("[GET /api/super-admin/workspaces/[slug]/flows] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load workspace flows." },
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
      { error: "DATABASE_URL is not configured. Connect Postgres to create flows." },
      { status: 503 }
    );
  }

  let body: {
    action?: "create_flow";
    name?: string;
    flowType?: FlowCategoryType;
    triggerEvent?: DripTriggerEvent;
    description?: string;
    duplicateFromFlowId?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = body.name?.trim() ?? "";
  if (name.length < 2) {
    return NextResponse.json(
      { error: "Flow name must be at least 2 characters." },
      { status: 400 }
    );
  }

  try {
    const ws = await resolveWorkspaceBySlug(slug);
    if (!ws) {
      return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
    }

    const result = await pgCreateFlow(
      {
        name,
        flowType: body.flowType ?? "custom",
        triggerEvent: body.triggerEvent ?? "custom",
        description: body.description,
        duplicateFromFlowId: body.duplicateFromFlowId,
      },
      ws.id
    );

    await pgInsertAuditLog({
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      workspaceId: ws.id,
      action: "FLOW_UPDATED",
      entityType: "FLOW",
      entityId: result.id,
      summary: `Created WhatsApp flow "${name}" for ${ws.name}`,
      metadata: {
        before: null,
        after: {
          flowId: result.id,
          name,
          triggerEvent: body.triggerEvent ?? "custom",
        },
      },
    });

    return NextResponse.json(
      { ok: true, id: result.id, flows: result.flows },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/super-admin/workspaces/[slug]/flows] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create flow." },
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
      { error: "DATABASE_URL is not configured. Connect Postgres to save flows." },
      { status: 503 }
    );
  }

  let body: {
    flowId?: string;
    triggerEvent?: DripTriggerEvent;
    name?: string;
    triggerConfig?: TriggerConfig;
    triggerX?: number | null;
    triggerY?: number | null;
    flowEdges?: FlowEdgeConfig[];
    enabled?: boolean;
    menuShortcuts?: MenuShortcutItem[];
    steps?: Partial<DbDripStep>[];
    publish?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const key = body.flowId || body.triggerEvent;
  if (!key) {
    return NextResponse.json(
      { error: "flowId or triggerEvent is required." },
      { status: 400 }
    );
  }

  try {
    const ws = await resolveWorkspaceBySlug(slug);
    if (!ws) {
      return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
    }

    const beforeFlows = await pgGetFlowsWithStats(ws.id);
    const beforeFlow = beforeFlows.find(
      (f) => f.id === key || f.trigger_event === key
    );

    const flows = await pgSaveFlow(
      key,
      {
        name: body.name,
        triggerEvent: body.triggerEvent,
        triggerConfig: body.triggerConfig,
        triggerX: body.triggerX,
        triggerY: body.triggerY,
        flowEdges: body.flowEdges,
        enabled: body.enabled,
        menuShortcuts: body.menuShortcuts,
        steps: body.steps,
        publish: body.publish,
      },
      ws.id
    );

    if (!flows) {
      return NextResponse.json(
        { error: "Flow not found in this workspace." },
        { status: 404 }
      );
    }

    const afterFlow = flows.find((f) => f.id === key || f.trigger_event === key);
    const beforeNodesCount = beforeFlow?.steps.length ?? 0;
    const afterNodesCount = afterFlow?.steps.length ?? body.steps?.length ?? 0;
    const nodeDiff = afterNodesCount - beforeNodesCount;
    const diffText =
      nodeDiff > 0
        ? `added ${nodeDiff} node${nodeDiff > 1 ? "s" : ""}`
        : nodeDiff < 0
          ? `removed ${Math.abs(nodeDiff)} node${Math.abs(nodeDiff) > 1 ? "s" : ""}`
          : `${afterNodesCount} nodes, ${afterFlow?.flow_edges?.length ?? 0} edges`;

    await pgInsertAuditLog({
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      workspaceId: ws.id,
      action: "FLOW_UPDATED",
      entityType: "FLOW",
      entityId: afterFlow?.id ?? key,
      summary: body.publish
        ? `Published ${afterFlow?.name ?? key} live (${diffText})`
        : `Updated ${afterFlow?.name ?? key} — ${diffText}`,
      metadata: {
        before: beforeFlow
          ? {
              name: beforeFlow.name,
              triggerEvent: beforeFlow.trigger_event,
              nodesCount: beforeFlow.steps.length,
              edgesCount: beforeFlow.flow_edges?.length ?? 0,
              published: beforeFlow.trigger_config?.published ?? false,
            }
          : null,
        after: {
          name: afterFlow?.name ?? body.name ?? key,
          triggerEvent: afterFlow?.trigger_event ?? body.triggerEvent,
          nodesCount: afterNodesCount,
          edgesCount: afterFlow?.flow_edges?.length ?? body.flowEdges?.length ?? 0,
          published:
            afterFlow?.trigger_config?.published ??
            body.triggerConfig?.published ??
            false,
        },
      },
    });

    return NextResponse.json({ ok: true, flows });
  } catch (err) {
    console.error("[PUT /api/super-admin/workspaces/[slug]/flows] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save flow." },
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
    return NextResponse.json({ ok: true, flows: [] });
  }

  const ws = await resolveWorkspaceBySlug(slug);
  if (!ws) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  const flowId = request.nextUrl.searchParams.get("flowId");
  const triggerEvent = request.nextUrl.searchParams.get(
    "triggerEvent"
  ) as DripTriggerEvent | null;
  const stepId = request.nextUrl.searchParams.get("stepId");

  if (!flowId && !triggerEvent) {
    return NextResponse.json(
      { error: "flowId or triggerEvent is required." },
      { status: 400 }
    );
  }

  const beforeFlows = await pgGetFlowsWithStats(ws.id);
  const targetFlow = beforeFlows.find(
    (f) => f.id === flowId || f.trigger_event === triggerEvent
  );

  let flows;
  if (flowId && !stepId) {
    flows = await pgDeleteCustomFlow(flowId, ws.id);
  } else {
    flows = await pgDeleteStep(
      triggerEvent ?? (targetFlow?.trigger_event as DripTriggerEvent) ?? "booking_created",
      stepId ?? "",
      ws.id
    );
  }

  await pgInsertAuditLog({
    actorUserId: auth.user.id,
    actorName: auth.user.name,
    actorRole: auth.user.role,
    workspaceId: ws.id,
    action: "FLOW_UPDATED",
    entityType: "FLOW",
    entityId: flowId ?? targetFlow?.id ?? triggerEvent,
    summary: stepId
      ? `Deleted node from ${targetFlow?.name ?? flowId ?? "flow"}`
      : `Deleted custom flow "${targetFlow?.name ?? flowId}"`,
    metadata: {
      before: targetFlow
        ? { flowId: targetFlow.id, name: targetFlow.name, nodesCount: targetFlow.steps.length }
        : null,
      after: { deletedStepId: stepId ?? null, deletedFlowId: stepId ? null : flowId },
    },
  });

  return NextResponse.json({ ok: true, flows });
}
