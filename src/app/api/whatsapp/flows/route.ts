import { NextRequest, NextResponse } from "next/server";
import {
  DbDripFlow,
  DbDripStep,
  DripTriggerEvent,
  FlowCategoryType,
  FlowEdgeConfig,
  MenuShortcutItem,
  RecipientType,
  VariableFieldKey,
  getServerDb,
} from "@/lib/server-db";
import {
  DEFAULT_WORKSPACE_ID,
  hasPostgres,
  pgAddStep,
  pgCreateFlow,
  pgDeleteCustomFlow,
  pgDeleteStep,
  pgGetFlowsWithStats,
  pgInsertAuditLog,
  pgSaveFlow,
} from "@/lib/pg-db";
import { getSessionUser } from "@/lib/saas-auth";

async function resolveWorkspaceId(): Promise<string> {
  const user = await getSessionUser();
  return user?.workspace_id || DEFAULT_WORKSPACE_ID;
}

export interface StepDeliveryStats {
  sent: number;
  delivered: number;
  read: number;
  failed: number;
}

function serializeInMemoryFlows() {
  const db = getServerDb();
  const stats = new Map<string, StepDeliveryStats>();

  for (const item of db.whatsappQueue.values()) {
    if (!item.drip_step_id) continue;
    const entry = stats.get(item.drip_step_id) ?? {
      sent: 0,
      delivered: 0,
      read: 0,
      failed: 0,
    };
    if (item.status === "failed" || item.delivery_status === "failed") {
      entry.failed += 1;
    } else if (item.delivery_status === "read") {
      entry.read += 1;
      entry.delivered += 1;
      entry.sent += 1;
    } else if (item.delivery_status === "delivered") {
      entry.delivered += 1;
      entry.sent += 1;
    } else if (item.status === "sent" || item.delivery_status === "sent") {
      entry.sent += 1;
    }
    stats.set(item.drip_step_id, entry);
  }

  return Array.from(db.dripFlows.values()).map((flow) => ({
    ...flow,
    steps: [...flow.steps]
      .sort((a, b) => a.step_order - b.step_order)
      .map((step) => ({
        ...step,
        stats: stats.get(step.id) ?? {
          sent: 0,
          delivered: 0,
          read: 0,
          failed: 0,
        },
      })),
  }));
}

function findInMemoryFlow(flowIdOrTrigger: string): DbDripFlow | undefined {
  const db = getServerDb();
  if (db.dripFlows.has(flowIdOrTrigger)) {
    return db.dripFlows.get(flowIdOrTrigger);
  }
  for (const f of db.dripFlows.values()) {
    if (f.trigger_event === flowIdOrTrigger) return f;
  }
  return undefined;
}

/**
 * GET /api/whatsapp/flows
 */
export async function GET() {
  try {
    const workspaceId = await resolveWorkspaceId();
    const flows = hasPostgres()
      ? await pgGetFlowsWithStats(workspaceId)
      : serializeInMemoryFlows();
    return NextResponse.json({ flows });
  } catch (err) {
    console.error("[GET /api/whatsapp/flows] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load flows." },
      { status: 500 }
    );
  }
}

interface PostBody {
  action?: "create_flow" | "add_step";
  name?: string;
  flowType?: FlowCategoryType;
  description?: string;
  duplicateFromFlowId?: string;
  triggerEvent?: DripTriggerEvent;
  templateName?: string;
  delayValue?: number;
  delayUnit?: "minutes" | "hours" | "days";
  timingDirection?: "immediate" | "before" | "after";
  recipientType?: RecipientType;
  variableMappings?: Record<string, VariableFieldKey>;
  enabled?: boolean;
}

/**
 * POST /api/whatsapp/flows — Create/duplicate a custom flow OR add a step
 */
export async function POST(request: NextRequest) {
  let body: PostBody;
  try {
    body = (await request.json()) as PostBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  try {
    const workspaceId = await resolveWorkspaceId();

    if (body.action === "create_flow") {
      const flowName = body.name?.trim() ?? "";
      if (flowName.length < 2) {
        return NextResponse.json(
          { error: "Flow name must be at least 2 characters." },
          { status: 400 }
        );
      }

      if (hasPostgres()) {
        const result = await pgCreateFlow(
          {
            name: flowName,
            flowType: body.flowType ?? "custom",
            triggerEvent: body.triggerEvent ?? "custom",
            description: body.description,
            duplicateFromFlowId: body.duplicateFromFlowId,
          },
          workspaceId
        );
        return NextResponse.json(result, { status: 201 });
      }

    const db = getServerDb();
    const id = `flow_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    const source = body.duplicateFromFlowId
      ? findInMemoryFlow(body.duplicateFromFlowId)
      : undefined;

    const newFlow: DbDripFlow = {
      id,
      trigger_event: body.triggerEvent ?? "custom",
      flow_type: body.flowType ?? "custom",
      name: flowName,
      description: body.description ?? "Custom automated WhatsApp flow.",
      is_core: false,
      menu_shortcuts: [],
      enabled: true,
      steps: source
        ? source.steps.map((s, idx) => ({
            ...s,
            id: `step_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            flow_id: id,
          }))
        : [],
      created_at: now,
    };
    db.dripFlows.set(id, newFlow);
    return NextResponse.json(
      { id, flows: serializeInMemoryFlows() },
      { status: 201 }
    );
  }

  const triggerEvent = body.triggerEvent;
  if (!triggerEvent) {
    return NextResponse.json(
      { error: "Valid triggerEvent is required." },
      { status: 400 }
    );
  }
  const templateName = body.templateName?.trim() ?? "";
  if (!templateName) {
    return NextResponse.json(
      { error: "templateName is required." },
      { status: 400 }
    );
  }

  const stepId = `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();

    if (hasPostgres()) {
      const flows = await pgAddStep(
        triggerEvent,
        {
          id: stepId,
          template_name: templateName,
          delay_value: Math.max(0, Number(body.delayValue ?? 0)),
          delay_unit: body.delayUnit ?? "minutes",
          timing_direction: body.timingDirection ?? "immediate",
          recipient_type: body.recipientType === "DOCTOR" ? "DOCTOR" : "PATIENT",
          variable_mappings: body.variableMappings ?? {},
          enabled: body.enabled ?? true,
          created_at: now,
        },
        workspaceId
      );
      return NextResponse.json({ flows }, { status: 201 });
    }

    const db = getServerDb();
    const flow = findInMemoryFlow(triggerEvent);
    if (!flow) {
      return NextResponse.json({ error: "Flow not found." }, { status: 404 });
    }
    const nextOrder =
      flow.steps.length > 0
        ? Math.max(...flow.steps.map((s) => s.step_order)) + 1
        : 1;

    const newStep: DbDripStep = {
      id: stepId,
      flow_id: flow.id,
      step_order: nextOrder,
      template_name: templateName,
      delay_value: Math.max(0, Number(body.delayValue ?? 0)),
      delay_unit: body.delayUnit ?? "minutes",
      timing_direction: body.timingDirection ?? "immediate",
      recipient_type: body.recipientType === "DOCTOR" ? "DOCTOR" : "PATIENT",
      variable_mappings: body.variableMappings ?? {},
      enabled: body.enabled ?? true,
      created_at: now,
    };

    flow.steps = [...flow.steps, newStep];
    db.dripFlows.set(flow.id, flow);

    return NextResponse.json(
      { step: newStep, flows: serializeInMemoryFlows() },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/whatsapp/flows] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create flow." },
      { status: 500 }
    );
  }
}

interface UpdateFlowBody {
  flowId?: string;
  triggerEvent?: DripTriggerEvent;
  triggerConfig?: { keyword?: string };
  triggerX?: number | null;
  triggerY?: number | null;
  flowEdges?: FlowEdgeConfig[];
  name?: string;
  enabled?: boolean;
  menuShortcuts?: MenuShortcutItem[];
  steps?: Partial<DbDripStep>[];
}

/**
 * PUT /api/whatsapp/flows — Save/reorder steps, rename, toggle, or update shortcuts
 */
export async function PUT(request: NextRequest) {
  let body: UpdateFlowBody;
  try {
    body = (await request.json()) as UpdateFlowBody;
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
    if (hasPostgres()) {
      const workspaceId = await resolveWorkspaceId();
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
        },
        workspaceId
      );
      if (!flows) {
        return NextResponse.json(
          { error: "Flow not found in this workspace." },
          { status: 404 }
        );
      }
      const actor = await getSessionUser();
      const savedFlow = flows.find((f) => f.id === key || f.trigger_event === key);
      await pgInsertAuditLog({
        actorUserId: actor?.id ?? null,
        actorName: actor?.name ?? actor?.email ?? "Workspace Admin",
        actorRole: actor?.role ?? "ADMIN",
        workspaceId: savedFlow?.workspace_id ?? workspaceId,
        action: "FLOW_UPDATED",
        entityType: "FLOW",
        entityId: savedFlow?.id ?? key,
        summary: `Updated WhatsApp flow "${savedFlow?.name ?? key}" (${savedFlow?.steps.length ?? body.steps?.length ?? 0} nodes)`,
        metadata: {
          after: {
            flowId: savedFlow?.id ?? key,
            triggerEvent: body.triggerEvent ?? savedFlow?.trigger_event,
            stepsCount: savedFlow?.steps.length ?? body.steps?.length ?? 0,
          },
        },
      });
      return NextResponse.json({ ok: true, flows });
    }

  const db = getServerDb();
  const flow = findInMemoryFlow(key);
  if (!flow) {
    return NextResponse.json({ error: "Flow not found." }, { status: 404 });
  }

  if (typeof body.enabled === "boolean") flow.enabled = body.enabled;
  if (typeof body.name === "string" && body.name.trim()) {
    flow.name = body.name.trim();
  }
  if (typeof body.triggerEvent === "string" && body.triggerEvent.trim()) {
    flow.trigger_event = body.triggerEvent;
  }
  if (body.triggerConfig && typeof body.triggerConfig === "object") {
    flow.trigger_config = body.triggerConfig;
  }
  if (typeof body.triggerX === "number" && typeof body.triggerY === "number") {
    flow.trigger_x = body.triggerX;
    flow.trigger_y = body.triggerY;
  }
  if (Array.isArray(body.flowEdges)) {
    flow.flow_edges = body.flowEdges;
  }
  if (Array.isArray(body.menuShortcuts)) {
    flow.menu_shortcuts = body.menuShortcuts;
  }
  if (Array.isArray(body.steps)) {
    const now = new Date().toISOString();
    flow.steps = body.steps.map((s, idx) => ({
      id:
        s.id ??
        `step_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      flow_id: flow.id,
      step_order: idx + 1,
      node_type: s.node_type === "BRANCH" ? "BRANCH" : "MESSAGE",
      parent_step_id: s.parent_step_id ?? null,
      branch_key: s.branch_key ?? null,
      branch_options: Array.isArray(s.branch_options) ? s.branch_options : [],
      template_name: (s.template_name ?? "").trim(),
      delay_value: Math.max(0, Number(s.delay_value ?? 0)),
      delay_unit: s.delay_unit ?? "minutes",
      timing_direction: s.timing_direction ?? "immediate",
      timing_mode: s.timing_mode ?? "IMMEDIATE",
      send_window: s.send_window ?? "ANYTIME",
      recipient_type: s.recipient_type === "DOCTOR" ? "DOCTOR" : "PATIENT",
      variable_mappings: s.variable_mappings ?? {},
      position_x: typeof s.position_x === "number" ? s.position_x : null,
      position_y: typeof s.position_y === "number" ? s.position_y : null,
      enabled: s.enabled ?? true,
      created_at: s.created_at ?? now,
    }));
  }

    db.dripFlows.set(flow.id, flow);
    return NextResponse.json({ ok: true, flows: serializeInMemoryFlows() });
  } catch (err) {
    console.error("[PUT /api/whatsapp/flows] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save flow." },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/whatsapp/flows?flowId=...&stepId=... (or ?flowId=... to delete custom flow)
 */
export async function DELETE(request: NextRequest) {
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

  try {
    const workspaceId = await resolveWorkspaceId();

    if (flowId && !stepId) {
      if (hasPostgres()) {
        const flows = await pgDeleteCustomFlow(flowId, workspaceId);
        return NextResponse.json({ ok: true, flows });
      }
      const db = getServerDb();
      const flow = db.dripFlows.get(flowId);
      if (flow && !flow.is_core) {
        db.dripFlows.delete(flowId);
      }
      return NextResponse.json({ ok: true, flows: serializeInMemoryFlows() });
    }

    const targetTrigger = triggerEvent ?? "booking_created";
    if (hasPostgres() && stepId) {
      const flows = await pgDeleteStep(targetTrigger, stepId, workspaceId);
      return NextResponse.json({ ok: true, flows });
    }

    const db = getServerDb();
    const flow = findInMemoryFlow(flowId || targetTrigger);
    if (flow && stepId) {
      flow.steps = flow.steps
        .filter((s) => s.id !== stepId)
        .map((s, idx) => ({ ...s, step_order: idx + 1 }));
      db.dripFlows.set(flow.id, flow);
    }

    return NextResponse.json({ ok: true, flows: serializeInMemoryFlows() });
  } catch (err) {
    console.error("[DELETE /api/whatsapp/flows] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete flow." },
      { status: 500 }
    );
  }
}
