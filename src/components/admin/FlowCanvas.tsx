"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  Background,
  BackgroundVariant,
  Connection,
  Edge,
  Handle,
  MarkerType,
  Node,
  NodeProps,
  NodeToolbar,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useViewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  CheckCircle2,
  Clock,
  Copy,
  GitBranch,
  Maximize2,
  MessageSquare,
  Minus,
  MousePointer,
  Hand,
  Plus,
  Redo2,
  SlidersHorizontal,
  Stethoscope,
  Trash2,
  Undo2,
  User,
  Zap,
} from "lucide-react";

export interface CanvasBranchOption {
  key: string;
  label: string;
}

export interface CanvasStep {
  id: string;
  flow_id: string;
  step_order: number;
  node_type?: "TRIGGER" | "MESSAGE" | "CHOICE" | "TIME" | "END" | "BRANCH";
  trigger_type?: "EVENT" | "TIME" | "OPTION_REPLY" | null;
  event_key?: string | null;
  keyword?: string | null;
  fixed_datetime?: string | null;
  prompt_text?: string | null;
  parent_step_id?: string | null;
  branch_key?: string | null;
  branch_options?: CanvasBranchOption[];
  template_name: string;
  delay_value: number;
  delay_unit: "minutes" | "hours" | "days";
  timing_direction: "immediate" | "before" | "after";
  timing_mode?:
    | "IMMEDIATE"
    | "AFTER_PARENT"
    | "BEFORE_APPOINTMENT"
    | "FIXED_DATETIME"
    | "DELAY_AFTER_TRIGGER";
  send_window?: "ANYTIME" | "QUIET_HOURS_9AM_9PM";
  recipient_type: "PATIENT" | "DOCTOR" | "CUSTOMER" | "ALERT";
  variable_mappings?: Record<string, string>;
  position_x?: number | null;
  position_y?: number | null;
  enabled: boolean;
  stats?: {
    sent: number;
    delivered: number;
    read: number;
    failed: number;
  };
}

export interface CanvasEdgeConfig {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  branch_key?: string | null;
  branch_label?: string | null;
  trigger_type?: "EVENT" | "TIME" | "OPTION_REPLY" | null;
  triggerType?: "EVENT" | "TIME" | "OPTION_REPLY" | null;
  delay?: {
    value: number;
    unit: "minutes" | "hours" | "days";
    mode?: string;
  } | null;
}

export interface CanvasFlow {
  id: string;
  name: string;
  trigger_event: string;
  trigger_config?: {
    keyword?: string;
    eventKey?: string;
    triggerType?: "EVENT" | "TIME" | "OPTION_REPLY";
    published?: boolean;
  };
  enabled?: boolean;
  trigger_x?: number | null;
  trigger_y?: number | null;
  flow_edges?: CanvasEdgeConfig[];
  draft_graph_json?: unknown;
  published_graph_json?: unknown;
  published_at?: string | null;
  steps: CanvasStep[];
}

interface TriggerNodeData extends Record<string, unknown> {
  label: string;
  subtitle: string;
  triggerType: "EVENT" | "TIME" | "OPTION_REPLY";
  isPublished: boolean;
  readOnly?: boolean;
  onEditTrigger: () => void;
}

interface StepNodeData extends Record<string, unknown> {
  step: CanvasStep;
  timingLabel: string;
  doctorPhone: string;
  readOnly?: boolean;
  outgoingBranches: { key: string; label: string }[];
  onOpenDrawer: (stepId: string) => void;
  onToggleRecipient: (stepId: string) => void;
  onAddBranchToNode: (stepId: string) => void;
  onDuplicate: (stepId: string) => void;
  onDelete: (stepId: string) => void;
}

function MiroCornerDots({ visible }: { visible?: boolean }) {
  if (!visible) return null;
  return (
    <>
      <span className="pointer-events-none absolute -top-1 -left-1 w-2 h-2 bg-white border border-blue-500 rounded-[1px]" />
      <span className="pointer-events-none absolute -top-1 -right-1 w-2 h-2 bg-white border border-blue-500 rounded-[1px]" />
      <span className="pointer-events-none absolute -bottom-1 -left-1 w-2 h-2 bg-white border border-blue-500 rounded-[1px]" />
      <span className="pointer-events-none absolute -bottom-1 -right-1 w-2 h-2 bg-white border border-blue-500 rounded-[1px]" />
    </>
  );
}

function TriggerCardNode({ data, selected }: NodeProps<Node<TriggerNodeData>>) {
  return (
    <div
      className={`relative w-[240px] rounded-md bg-white border transition-shadow ${
        selected
          ? "border-[#3b82f6] ring-1 ring-blue-500/30 shadow-md"
          : "border-slate-300 shadow-xs hover:border-slate-400"
      }`}
    >
      <MiroCornerDots visible={selected} />

      <NodeToolbar
        isVisible={selected && !data.readOnly}
        position={Position.Top}
        offset={10}
      >
        <div className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white border border-slate-200 shadow-md text-[11px]">
          <button
            type="button"
            onClick={data.onEditTrigger}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium text-[#0F172A] hover:bg-slate-100 cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3 text-blue-600" />
            <span>Change Trigger</span>
          </button>
        </div>
      </NodeToolbar>

      <div className="h-1 w-full bg-[#0F172A] rounded-t-[5px]" />
      <div className="px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
              data.triggerType === "TIME"
                ? "bg-amber-50 text-amber-800 border border-amber-200"
                : data.triggerType === "OPTION_REPLY"
                  ? "bg-blue-50 text-blue-700 border border-blue-200"
                  : "bg-slate-100 text-slate-800 border border-slate-200"
            }`}
          >
            {data.triggerType === "TIME" ? (
              <Clock className="w-3 h-3" />
            ) : data.triggerType === "OPTION_REPLY" ? (
              <MessageSquare className="w-3 h-3" />
            ) : (
              <Zap className="w-3 h-3 text-amber-500" />
            )}
            <span>
              {data.triggerType === "TIME"
                ? "Time Trigger"
                : data.triggerType === "OPTION_REPLY"
                  ? "Reply Trigger"
                  : "Event Trigger"}
            </span>
          </span>
          <div className="flex items-center gap-1.5">
            {data.isPublished && (
              <span
                title="Published & Active"
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Live
              </span>
            )}
            <span className="text-[10px] text-slate-400">Double-click</span>
          </div>
        </div>
        <p className="mt-1.5 text-xs font-semibold text-[#0F172A] truncate">
          {data.label}
        </p>
        <p className="mt-0.5 text-[11px] text-[#64748B] truncate">
          {data.subtitle}
        </p>
      </div>

      <Handle
        id="right"
        type="source"
        position={Position.Right}
        className="!w-2.5 !h-2.5 !bg-[#0F172A] !border !border-white"
      />
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className="!w-2.5 !h-2.5 !bg-[#0F172A] !border !border-white"
      />
    </div>
  );
}

function MiroStepCardNode({ data, selected }: NodeProps<Node<StepNodeData>>) {
  const {
    step,
    timingLabel,
    doctorPhone,
    outgoingBranches,
    onOpenDrawer,
    onToggleRecipient,
    onAddBranchToNode,
    onDuplicate,
    onDelete,
  } = data;
  const nodeType = step.node_type ?? "MESSAGE";
  const isTrigger = nodeType === "TRIGGER";
  const isBranch = nodeType === "BRANCH" || nodeType === "CHOICE";
  const isTime = nodeType === "TIME";
  const isEnd = nodeType === "END";
  const isDoctor =
    step.recipient_type === "DOCTOR" || step.recipient_type === "ALERT";

  const accentBar = isTrigger
    ? "bg-[#0F172A]"
    : isTime
      ? "bg-amber-500"
      : isEnd
        ? "bg-emerald-600"
        : isBranch
          ? "bg-amber-500"
          : isDoctor
            ? "bg-purple-600"
            : "bg-[#2563EB]";

  const branchOptions = useMemo(() => {
    const byKey = new Map<string, CanvasBranchOption>();
    for (const opt of step.branch_options ?? []) {
      if (opt.key) byKey.set(opt.key, opt);
    }
    for (const opt of outgoingBranches) {
      if (opt.key && !byKey.has(opt.key)) {
        byKey.set(opt.key, opt);
      }
    }
    return Array.from(byKey.values()).sort((a, b) =>
      a.key.localeCompare(b.key)
    );
  }, [step.branch_options, outgoingBranches]);

  return (
    <div
      className={`relative w-[264px] rounded-md bg-white border transition-shadow ${
        selected
          ? "border-[#3b82f6] ring-1 ring-blue-500/30 shadow-md"
          : "border-slate-300 shadow-xs hover:border-slate-400"
      } ${!step.enabled ? "opacity-60" : ""}`}
    >
      <MiroCornerDots visible={selected} />

      {/* Miro-style Floating Context Toolbar on Selection */}
      <NodeToolbar
        isVisible={selected && !data.readOnly}
        position={Position.Top}
        offset={10}
      >
        <div className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-white border border-slate-200 shadow-md text-[11px]">
          <button
            type="button"
            onClick={() => onOpenDrawer(step.id)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium text-[#0F172A] hover:bg-slate-100 cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3 text-blue-600" />
            <span>
              {isTrigger
                ? "Trigger Settings"
                : isTime
                  ? "Delay"
                  : isEnd
                    ? "Edit"
                    : "Template"}
            </span>
          </button>

          {!isTrigger && !isTime && !isEnd && (
            <>
              <span className="w-px h-3.5 bg-slate-200 mx-0.5" />

              <button
                type="button"
                onClick={() => onToggleRecipient(step.id)}
                title="Switch Lead / Owner"
                className={`px-2 py-0.5 rounded-full font-semibold cursor-pointer ${
                  isDoctor
                    ? "text-purple-700 bg-purple-50 hover:bg-purple-100"
                    : "text-blue-700 bg-blue-50 hover:bg-blue-100"
                }`}
              >
                {isDoctor ? "Owner" : "Lead"}
              </button>

              <button
                type="button"
                onClick={() => onAddBranchToNode(step.id)}
                title="Add recursive branch option (A, B, C, D...)"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 cursor-pointer"
              >
                <GitBranch className="w-3 h-3" />
                <span>+ Branch</span>
              </button>
            </>
          )}

          <span className="w-px h-3.5 bg-slate-200 mx-0.5" />

          <button
            type="button"
            onClick={() => onDuplicate(step.id)}
            title="Duplicate node"
            className="p-1 rounded-full text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <Copy className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => onDelete(step.id)}
            title="Delete node"
            className="p-1 rounded-full text-rose-600 hover:bg-rose-50 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </NodeToolbar>

      <Handle
        id="left"
        type="target"
        position={Position.Left}
        className="!w-2.5 !h-2.5 !bg-slate-400 !border !border-white"
      />
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        className="!w-2.5 !h-2.5 !bg-slate-400 !border !border-white"
      />

      <div className={`h-1 w-full rounded-t-[5px] ${accentBar}`} />

      <div className="px-3.5 py-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          {isTrigger ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-800">
              <Zap className="w-3 h-3 text-amber-500" />
              Event Trigger
            </span>
          ) : isTime ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold uppercase tracking-wider text-amber-800">
              <Clock className="w-3 h-3" />
              Time · {timingLabel}
            </span>
          ) : isEnd ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
              <CheckCircle2 className="w-3 h-3" />
              End Flow
            </span>
          ) : isBranch ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-700">
              <GitBranch className="w-3 h-3" />
              Choice ({branchOptions.length <= 3 ? "Buttons" : "List"})
            </span>
          ) : isDoctor ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-purple-700">
              <Stethoscope className="w-3 h-3" />
              Owner Alert · {doctorPhone}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-blue-700">
              <User className="w-3 h-3" />
              Lead Message
            </span>
          )}

          <span
            className={`w-1.5 h-1.5 rounded-full ${
              step.enabled ? "bg-emerald-500" : "bg-slate-300"
            }`}
          />
        </div>

        {isTrigger ? (
          <p className="text-xs font-semibold text-[#0F172A] truncate">
            {step.event_key || "Select event..."}
          </p>
        ) : isTime ? (
          <p className="text-xs font-semibold text-[#0F172A] truncate">
            Wait {timingLabel}
          </p>
        ) : isEnd ? (
          <p className="text-xs font-medium text-[#64748B]">
            Completes active lead session
          </p>
        ) : (
          <>
            <p className="text-xs font-mono font-semibold text-[#0F172A] truncate">
              {step.template_name ||
                step.prompt_text ||
                "Select WhatsApp template…"}
            </p>

            <div className="flex items-center justify-between gap-2 text-[10px] text-[#64748B]">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                {timingLabel}
              </span>
              {step.stats && (
                <span>
                  {step.stats.sent}s · {step.stats.read}r
                </span>
              )}
            </div>
          </>
        )}

        {branchOptions.length > 0 && (
          <div className="pt-1.5 border-t border-slate-100 flex flex-wrap gap-1">
            {branchOptions.map((opt) => (
              <span
                key={opt.key}
                className="rounded-full bg-blue-50 border border-blue-200/80 px-2 py-0.5 text-[10px] font-semibold text-blue-800 truncate max-w-[115px]"
              >
                💬 {opt.key} · {opt.label.replace(/^Option [A-Z0-9]+:\s*/i, "")}
              </span>
            ))}
          </div>
        )}
      </div>

      {branchOptions.length > 0 ? (
        branchOptions.map((opt, idx) => {
          const leftPercent =
            branchOptions.length === 1
              ? 50
              : ((idx + 1) / (branchOptions.length + 1)) * 100;
          return (
            <Handle
              key={opt.key}
              id={`branch-${opt.key}`}
              type="source"
              position={Position.Bottom}
              style={{ left: `${leftPercent}%` }}
              className="!w-2.5 !h-2.5 !bg-amber-500 !border !border-white"
            />
          );
        })
      ) : (
        <>
          <Handle
            id="right"
            type="source"
            position={Position.Right}
            className={`!w-2.5 !h-2.5 !border !border-white ${
              isTime
                ? "!bg-amber-500"
                : isDoctor
                  ? "!bg-purple-600"
                  : "!bg-[#2563EB]"
            }`}
          />
          <Handle
            id="bottom"
            type="source"
            position={Position.Bottom}
            className={`!w-2.5 !h-2.5 !border !border-white ${
              isTime
                ? "!bg-amber-500"
                : isDoctor
                  ? "!bg-purple-600"
                  : "!bg-[#2563EB]"
            }`}
          />
        </>
      )}
    </div>
  );
}

const NODE_TYPES = {
  triggerNode: TriggerCardNode,
  stepNode: MiroStepCardNode,
};

export function computeAutoLayoutPositions(flow: CanvasFlow): {
  trigger: { x: number; y: number };
  steps: Record<string, { x: number; y: number }>;
} {
  // Strict left-to-right column layout:
  // Col 0: Event Trigger
  // Col 1: Immediate parallel messages triggered by Event (stacked evenly)
  // Col 2+: Time-delayed follow-ups & Option A / Option B branch targets
  const trigger = { x: 80, y: 200 };
  const steps: Record<string, { x: number; y: number }> = {};
  const edges =
    flow.flow_edges && flow.flow_edges.length > 0
      ? flow.flow_edges
      : buildDefaultEdges(flow);

  const colMap = new Map<string, number>();
  colMap.set("trigger", 0);

  const outgoing = new Map<string, CanvasEdgeConfig[]>();
  for (const e of edges) {
    const list = outgoing.get(e.source) ?? [];
    list.push(e);
    outgoing.set(e.source, list);
  }

  // Topological longest-path column assignment (with cycle guard)
  const queue: Array<{ id: string; path: Set<string> }> = [
    { id: "trigger", path: new Set(["trigger"]) },
  ];
  while (queue.length > 0) {
    const { id: curr, path } = queue.shift()!;
    const currCol = colMap.get(curr) ?? 0;
    const outs = [...(outgoing.get(curr) ?? [])].sort((a, b) =>
      (a.branch_key ?? "").localeCompare(b.branch_key ?? "")
    );
    for (const edge of outs) {
      if (path.has(edge.target)) continue; // prevent backward cycles
      const nextCol = currCol + 1;
      const prevCol = colMap.get(edge.target);
      if (prevCol === undefined || nextCol > prevCol) {
        colMap.set(edge.target, nextCol);
      }
      const nextPath = new Set(path);
      nextPath.add(edge.target);
      queue.push({ id: edge.target, path: nextPath });
    }
  }

  // Any disconnected steps go into column 1
  for (const s of flow.steps) {
    if (!colMap.has(s.id)) {
      colMap.set(s.id, 1);
    }
  }

  const byCol = new Map<number, CanvasStep[]>();
  for (const s of flow.steps) {
    const c = colMap.get(s.id) ?? 1;
    const list = byCol.get(c) ?? [];
    list.push(s);
    byCol.set(c, list);
  }

  const X_SPACING = 340;
  const Y_SPACING = 175;
  for (const [col, colSteps] of byCol.entries()) {
    colSteps.sort((a, b) => {
      const bk = (a.branch_key ?? "").localeCompare(b.branch_key ?? "");
      if (bk !== 0) return bk;
      return a.step_order - b.step_order;
    });
    const totalHeight = (colSteps.length - 1) * Y_SPACING;
    const startY = trigger.y - totalHeight / 2;
    colSteps.forEach((s, idx) => {
      steps[s.id] = {
        x: Math.round(trigger.x + col * X_SPACING),
        y: Math.round(Math.max(40, startY + idx * Y_SPACING)),
      };
    });
  }

  return { trigger, steps };
}

function buildDefaultEdges(flow: CanvasFlow): CanvasEdgeConfig[] {
  const edges: CanvasEdgeConfig[] = [];
  const patientTop = flow.steps.filter(
    (s) => !s.parent_step_id && s.recipient_type !== "DOCTOR" && s.recipient_type !== "ALERT"
  );
  const doctorTop = flow.steps.filter(
    (s) => !s.parent_step_id && (s.recipient_type === "DOCTOR" || s.recipient_type === "ALERT")
  );

  if (patientTop[0]) {
    edges.push({
      id: `e_trigger_${patientTop[0].id}`,
      source: "trigger",
      sourceHandle: "right",
      target: patientTop[0].id,
      targetHandle: "left",
    });
  }
  for (let i = 0; i < patientTop.length - 1; i++) {
    edges.push({
      id: `e_${patientTop[i].id}_${patientTop[i + 1].id}`,
      source: patientTop[i].id,
      sourceHandle: "right",
      target: patientTop[i + 1].id,
      targetHandle: "left",
    });
  }

  if (doctorTop[0]) {
    edges.push({
      id: `e_trigger_${doctorTop[0].id}`,
      source: "trigger",
      sourceHandle: "right",
      target: doctorTop[0].id,
      targetHandle: "left",
    });
  }
  for (let i = 0; i < doctorTop.length - 1; i++) {
    edges.push({
      id: `e_${doctorTop[i].id}_${doctorTop[i + 1].id}`,
      source: doctorTop[i].id,
      sourceHandle: "right",
      target: doctorTop[i + 1].id,
      targetHandle: "left",
    });
  }

  const branchNodes = flow.steps.filter((s) => s.node_type === "BRANCH");
  for (const bNode of branchNodes) {
    const children = flow.steps.filter((s) => s.parent_step_id === bNode.id);
    for (const child of children) {
      edges.push({
        id: `e_${bNode.id}_${child.branch_key ?? "A"}_${child.id}`,
        source: bNode.id,
        sourceHandle: `branch-${child.branch_key ?? "A"}`,
        target: child.id,
        targetHandle: "top",
      });
    }
  }

  return edges;
}

function MiroZoomBar({
  saveStatus,
}: {
  saveStatus: "idle" | "saving" | "saved" | "error";
}) {
  const { zoomIn, zoomOut, fitView, zoomTo } = useReactFlow();
  const { zoom } = useViewport();

  return (
    <Panel position="bottom-right">
      <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200/90 shadow-md text-xs text-[#0F172A]">
        <span
          title={
            saveStatus === "saving"
              ? "Saving changes..."
              : saveStatus === "error"
                ? "Save failed"
                : "All changes saved"
          }
          className={`w-2 h-2 rounded-full mr-1 ${
            saveStatus === "saving"
              ? "bg-amber-400 animate-pulse"
              : saveStatus === "error"
                ? "bg-rose-500"
                : "bg-emerald-500"
          }`}
        />
        <button
          type="button"
          onClick={() => fitView({ padding: 0.22, duration: 250 })}
          title="Fit to Screen"
          className="p-1.5 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <div className="w-px h-4 bg-slate-200 mx-0.5" />
        <button
          type="button"
          onClick={() => zoomOut({ duration: 150 })}
          title="Zoom Out"
          className="p-1.5 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => zoomTo(1, { duration: 150 })}
          title="Reset to 100%"
          className="px-2 py-0.5 rounded hover:bg-slate-100 font-semibold tabular-nums min-w-[44px] text-center cursor-pointer"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => zoomIn({ duration: 150 })}
          title="Zoom In"
          className="p-1.5 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </Panel>
  );
}

interface FlowCanvasProps {
  flow: CanvasFlow;
  doctorPhone: string;
  toolMode: "select" | "pan";
  saveStatus: "idle" | "saving" | "saved" | "error";
  canUndo: boolean;
  canRedo: boolean;
  triggerLabel: string;
  triggerSubtitle: string;
  formatTiming: (step: CanvasStep) => string;
  onToolModeChange: (mode: "select" | "pan") => void;
  onOpenDrawer: (nodeId: string) => void;
  onAddTriggerNode: (pos: { x: number; y: number }) => void;
  onAddPatientNode: (pos: { x: number; y: number }) => void;
  onAddDoctorNode: (pos: { x: number; y: number }) => void;
  onAddBranchNode: (pos: { x: number; y: number }) => void;
  onAddTimeNode: (pos: { x: number; y: number }) => void;
  onAddEndNode: (pos: { x: number; y: number }) => void;
  onAddBranchToNode: (stepId: string) => void;
  onToggleRecipient: (stepId: string) => void;
  onDuplicateStep: (stepId: string) => void;
  onDeleteStep: (stepId: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onNodePositionsChange: (
    triggerPos: { x: number; y: number } | null,
    stepPositions: Record<string, { x: number; y: number }>
  ) => void;
  onEdgesUpdate: (edges: CanvasEdgeConfig[]) => void;
  readOnly?: boolean;
}

function DockTooltip({ label }: { label: string }) {
  return (
    <span
      role="tooltip"
      className="absolute left-full ml-3 top-1/2 -translate-y-1/2 z-50 whitespace-nowrap bg-white text-slate-800 text-xs font-medium px-2.5 py-1.5 rounded-lg shadow-md border border-slate-200 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150"
    >
      <span className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-2.5 h-2.5 bg-white border-l border-b border-slate-200 rotate-45" />
      {label}
    </span>
  );
}

function FlowCanvasInner({
  flow,
  doctorPhone,
  toolMode,
  saveStatus,
  canUndo,
  canRedo,
  triggerLabel,
  triggerSubtitle,
  formatTiming,
  onToolModeChange,
  onOpenDrawer,
  onAddTriggerNode,
  onAddPatientNode,
  onAddDoctorNode,
  onAddBranchNode,
  onAddTimeNode,
  onAddEndNode,
  onAddBranchToNode,
  onToggleRecipient,
  onDuplicateStep,
  onDeleteStep,
  onUndo,
  onRedo,
  onNodePositionsChange,
  onEdgesUpdate,
  readOnly = false,
}: FlowCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const { screenToFlowPosition } = useReactFlow();

  const getCenterFlowPos = useCallback(
    (offsetIndex: number) => {
      const stagger = (offsetIndex % 6) * 28;
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect) {
        return { x: 380 + stagger, y: 180 + stagger };
      }
      const center = screenToFlowPosition({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      });
      return {
        x: Math.round(center.x - 130 + stagger),
        y: Math.round(center.y - 45 + stagger),
      };
    },
    [screenToFlowPosition]
  );
  const autoLayout = useMemo(() => computeAutoLayoutPositions(flow), [flow]);

  const rawEdges = useMemo<CanvasEdgeConfig[]>(() => {
    return flow.flow_edges && flow.flow_edges.length > 0
      ? flow.flow_edges
      : buildDefaultEdges(flow);
  }, [flow]);

  const computedNodes = useMemo<Node[]>(() => {
    const triggerType =
      flow.trigger_config?.triggerType ??
      (flow.trigger_event === "PATIENT_KEYWORD"
        ? "OPTION_REPLY"
        : flow.trigger_event === "BEFORE_APPOINTMENT" ||
            flow.trigger_event === "pre_appointment"
          ? "TIME"
          : "EVENT");

    const triggerNode: Node<TriggerNodeData> = {
      id: "trigger",
      type: "triggerNode",
      position: {
        x: flow.trigger_x ?? autoLayout.trigger.x,
        y: flow.trigger_y ?? autoLayout.trigger.y,
      },
      data: {
        label: triggerLabel,
        subtitle: triggerSubtitle,
        triggerType,
        isPublished: Boolean(
          flow.trigger_config?.published ?? flow.enabled ?? true
        ),
        readOnly,
        onEditTrigger: () => onOpenDrawer("trigger"),
      },
    };

    const stepNodes: Node<StepNodeData>[] = flow.steps.map((step) => {
      const fallback = autoLayout.steps[step.id] ?? { x: 420, y: 180 };
      const branchByKey = new Map<string, CanvasBranchOption>();
      for (const opt of step.branch_options ?? []) {
        if (opt.key) branchByKey.set(opt.key, opt);
      }
      for (const e of rawEdges) {
        if (e.source === step.id && e.branch_key && !branchByKey.has(e.branch_key)) {
          branchByKey.set(e.branch_key, {
            key: e.branch_key,
            label: e.branch_label || `Option ${e.branch_key}`,
          });
        }
      }
      const outgoingBranches = Array.from(branchByKey.values()).sort((a, b) =>
        a.key.localeCompare(b.key)
      );

      return {
        id: step.id,
        type: "stepNode",
        position: {
          x: step.position_x ?? fallback.x,
          y: step.position_y ?? fallback.y,
        },
        data: {
          step,
          timingLabel: formatTiming(step),
          doctorPhone,
          readOnly,
          outgoingBranches,
          onOpenDrawer,
          onToggleRecipient,
          onAddBranchToNode,
          onDuplicate: onDuplicateStep,
          onDelete: onDeleteStep,
        },
      };
    });

    return [triggerNode, ...stepNodes];
  }, [
    flow,
    rawEdges,
    autoLayout,
    triggerLabel,
    triggerSubtitle,
    formatTiming,
    doctorPhone,
    onOpenDrawer,
    onToggleRecipient,
    onAddBranchToNode,
    onDuplicateStep,
    onDeleteStep,
    readOnly,
  ]);

  const computedEdges = useMemo<Edge[]>(() => {
    const stepById = new Map(flow.steps.map((s) => [s.id, s]));
    const validIds = new Set(["trigger", ...flow.steps.map((s) => s.id)]);
    return rawEdges
      .filter((e) => validIds.has(e.source) && validIds.has(e.target))
      .map((e) => {
        const sourceStep = stepById.get(e.source);
        const targetStep = stepById.get(e.target);
        let edgeLabel: string;
        if (e.branch_key) {
          const matchedOpt = sourceStep?.branch_options?.find(
            (o) => o.key === e.branch_key
          );
          const clean = (
            matchedOpt?.label ||
            e.branch_label ||
            `Option ${e.branch_key}`
          ).trim();
          edgeLabel = /^option\s/i.test(clean)
            ? `${clean} reply`
            : `Option ${e.branch_key} · ${clean}`;
        } else if (targetStep?.node_type === "END") {
          edgeLabel = "End Flow";
        } else if (targetStep?.timing_mode === "BEFORE_APPOINTMENT") {
          edgeLabel = `T-${targetStep.delay_value} ${targetStep.delay_unit}`;
        } else if (
          targetStep &&
          (targetStep.delay_value > 0 ||
            targetStep.timing_mode === "DELAY_AFTER_TRIGGER" ||
            targetStep.timing_mode === "AFTER_PARENT")
        ) {
          edgeLabel = `After ${targetStep.delay_value} ${targetStep.delay_unit}`;
        } else {
          edgeLabel = "Immediately";
        }

        const isBranchEdge = Boolean(e.branch_key);
        const resolvedSourceHandle = isBranchEdge
          ? e.sourceHandle && e.sourceHandle !== "right"
            ? e.sourceHandle
            : `branch-${e.branch_key}`
          : (e.sourceHandle ?? "right");
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: resolvedSourceHandle,
          targetHandle: e.targetHandle ?? "left",
          type: "bezier",
          label: edgeLabel,
          labelStyle: {
            fill: isBranchEdge ? "#6E56CF" : "#64748B",
            fontWeight: 500,
            fontSize: 10,
          },
          labelBgStyle: {
            fill: isBranchEdge ? "#F5F3FF" : "#FFFFFF",
            stroke: isBranchEdge ? "#DDD6FE" : "#E2E8F0",
            strokeWidth: 1,
          },
          labelBgPadding: [6, 2] as [number, number],
          labelBgBorderRadius: 999,
          data: {
            branch_key: e.branch_key ?? null,
            branch_label: e.branch_label ?? null,
            trigger_type: e.trigger_type ?? null,
          },
          style: {
            stroke: isBranchEdge ? "#6E56CF" : "#94A3B8",
            strokeWidth: 1.75,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: isBranchEdge ? "#6E56CF" : "#64748B",
            width: 16,
            height: 16,
          },
        };
      });
  }, [flow.steps, rawEdges]);

  const [nodes, setNodes, onNodesChange] = useNodesState(computedNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(computedEdges);

  useEffect(() => {
    setNodes(computedNodes);
  }, [computedNodes, setNodes]);

  useEffect(() => {
    setEdges(computedEdges);
  }, [computedEdges, setEdges]);

  const handleNodeDragStop = useCallback(
    (_event: unknown, draggedNode: Node) => {
      if (draggedNode.id === "trigger") {
        onNodePositionsChange(draggedNode.position, {});
      } else {
        onNodePositionsChange(null, {
          [draggedNode.id]: draggedNode.position,
        });
      }
    },
    [onNodePositionsChange]
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      const sh = connection.sourceHandle ?? "";
      let branchKey: string | null = null;
      let branchLabel: string | null = null;
      let triggerType: "EVENT" | "TIME" | "OPTION_REPLY" = "EVENT";

      if (sh.startsWith("branch-")) {
        branchKey = sh.slice("branch-".length);
        const srcStep = flow.steps.find((s) => s.id === connection.source);
        const matchedOpt = srcStep?.branch_options?.find(
          (o) => o.key === branchKey
        );
        branchLabel = matchedOpt?.label ?? `Option ${branchKey}`;
        triggerType = "OPTION_REPLY";
      }

      const targetStep = flow.steps.find((s) => s.id === connection.target);
      const effectiveTriggerType: "EVENT" | "TIME" | "OPTION_REPLY" = branchKey
        ? "OPTION_REPLY"
        : targetStep &&
            (targetStep.delay_value > 0 ||
              targetStep.timing_mode === "BEFORE_APPOINTMENT" ||
              targetStep.timing_mode === "DELAY_AFTER_TRIGGER" ||
              targetStep.timing_mode === "AFTER_PARENT")
          ? "TIME"
          : "EVENT";

      const newEdge: Edge = {
        ...connection,
        id: `e_${connection.source}_${connection.target}_${Date.now()}`,
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle ?? "right",
        targetHandle: connection.targetHandle ?? "left",
        type: "bezier",
        data: {
          branch_key: branchKey,
          branch_label: branchLabel,
          trigger_type: effectiveTriggerType,
        },
        style: {
          stroke: branchKey ? "#6E56CF" : "#94A3B8",
          strokeWidth: 1.75,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: branchKey ? "#6E56CF" : "#64748B",
          width: 16,
          height: 16,
        },
      };
      const next = addEdge(newEdge, edges);
      setEdges(next);
      onEdgesUpdate(
        next.map((e) => {
          const d = (e.data ?? {}) as {
            branch_key?: string | null;
            branch_label?: string | null;
            trigger_type?: "EVENT" | "TIME" | "OPTION_REPLY" | null;
          };
          const tgt = flow.steps.find((s) => s.id === e.target);
          const tt =
            d.trigger_type ??
            (d.branch_key
              ? "OPTION_REPLY"
              : tgt && tgt.delay_value > 0
                ? "TIME"
                : "EVENT");
          return {
            id: e.id,
            source: e.source,
            target: e.target,
            sourceHandle: e.sourceHandle ?? "right",
            targetHandle: e.targetHandle ?? "left",
            branch_key: d.branch_key ?? null,
            branch_label: d.branch_label ?? null,
            trigger_type: tt,
            triggerType: tt,
            delay: tgt
              ? {
                  value: tgt.delay_value,
                  unit: tgt.delay_unit,
                  mode: tgt.timing_mode ?? "IMMEDIATE",
                }
              : null,
          };
        })
      );
    },
    [edges, flow.steps, setEdges, onEdgesUpdate]
  );

  const handleEdgesDelete = useCallback(
    (deleted: Edge[]) => {
      const deletedIds = new Set(deleted.map((d) => d.id));
      const remaining = edges.filter((e) => !deletedIds.has(e.id));
      onEdgesUpdate(
        remaining.map((e) => {
          const d = (e.data ?? {}) as {
            branch_key?: string | null;
            branch_label?: string | null;
            trigger_type?: "EVENT" | "TIME" | "OPTION_REPLY" | null;
          };
          return {
            id: e.id,
            source: e.source,
            target: e.target,
            sourceHandle: e.sourceHandle ?? null,
            targetHandle: e.targetHandle ?? null,
            branch_key: d.branch_key ?? null,
            branch_label: d.branch_label ?? null,
            trigger_type: d.trigger_type ?? null,
          };
        })
      );
    },
    [edges, onEdgesUpdate]
  );

  return (
    <div ref={wrapperRef} className="w-full h-full relative">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStop={readOnly ? undefined : handleNodeDragStop}
        onConnect={readOnly ? undefined : handleConnect}
        onEdgesDelete={readOnly ? undefined : handleEdgesDelete}
        onNodeClick={(_e, node) => {
          if (readOnly) onOpenDrawer(node.id);
        }}
        onNodeDoubleClick={(_e, node) => onOpenDrawer(node.id)}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        elementsSelectable={true}
        panOnDrag={readOnly || toolMode === "pan" ? true : [1, 2]}
        selectionOnDrag={!readOnly && toolMode === "select"}
        fitView
        fitViewOptions={{ padding: 0.22 }}
        minZoom={0.35}
        maxZoom={1.75}
        deleteKeyCode={readOnly ? null : ["Backspace", "Delete"]}
        className="bg-[#fafafa]"
      >
        <Background
          variant={BackgroundVariant.Lines}
          color="#e8edf2"
          gap={24}
        />

        {/* Slim Floating Left Vertical Toolbar (Miro + macOS Dock Tooltips) */}
        {!readOnly && (
        <Panel position="top-left" className="!mt-4 !ml-3">
          <div className="flex flex-col items-center gap-1 p-1.5 rounded-xl bg-white border border-slate-200/90 shadow-md">
            <div className="relative group">
              <button
                type="button"
                aria-label="Select"
                onClick={() => onToolModeChange("select")}
                className={`p-2 rounded-lg transition-colors cursor-pointer ${
                  toolMode === "select"
                    ? "bg-blue-50 text-blue-600"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <MousePointer className="w-4 h-4" />
              </button>
              <DockTooltip label="Select" />
            </div>

            <div className="relative group">
              <button
                type="button"
                aria-label="Pan Canvas"
                onClick={() => onToolModeChange("pan")}
                className={`p-2 rounded-lg transition-colors cursor-pointer ${
                  toolMode === "pan"
                    ? "bg-blue-50 text-blue-600"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Hand className="w-4 h-4" />
              </button>
              <DockTooltip label="Pan Canvas" />
            </div>

            <div className="w-5 h-px bg-slate-200 my-0.5" />

            <div className="relative group">
              <button
                type="button"
                aria-label="Add Trigger"
                onClick={() =>
                  onAddTriggerNode(getCenterFlowPos(flow.steps.length))
                }
                className="p-2 rounded-lg text-slate-700 hover:bg-amber-50 cursor-pointer"
              >
                <Zap className="w-4 h-4 text-amber-500" />
              </button>
              <DockTooltip label="Add Trigger" />
            </div>

            <div className="relative group">
              <button
                type="button"
                aria-label="Lead Message"
                onClick={() =>
                  onAddPatientNode(getCenterFlowPos(flow.steps.length))
                }
                className="p-2 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer"
              >
                <User className="w-4 h-4" />
              </button>
              <DockTooltip label="Lead Message" />
            </div>

            <div className="relative group">
              <button
                type="button"
                aria-label="Owner Alert"
                onClick={() =>
                  onAddDoctorNode(getCenterFlowPos(flow.steps.length))
                }
                className="p-2 rounded-lg text-purple-600 hover:bg-purple-50 cursor-pointer"
              >
                <Stethoscope className="w-4 h-4" />
              </button>
              <DockTooltip label="Owner Alert" />
            </div>

            <div className="relative group">
              <button
                type="button"
                aria-label="Time / Delay"
                onClick={() =>
                  onAddTimeNode(getCenterFlowPos(flow.steps.length))
                }
                className="p-2 rounded-lg text-amber-600 hover:bg-amber-50 cursor-pointer"
              >
                <Clock className="w-4 h-4" />
              </button>
              <DockTooltip label="Time / Delay" />
            </div>

            <div className="relative group">
              <button
                type="button"
                aria-label="Branch (A / B / C)"
                onClick={() =>
                  onAddBranchNode(getCenterFlowPos(flow.steps.length))
                }
                className="p-2 rounded-lg text-amber-700 hover:bg-amber-50 cursor-pointer"
              >
                <GitBranch className="w-4 h-4" />
              </button>
              <DockTooltip label="Branch (A / B / C)" />
            </div>

            <div className="relative group">
              <button
                type="button"
                aria-label="End Flow"
                onClick={() =>
                  onAddEndNode(getCenterFlowPos(flow.steps.length))
                }
                className="p-2 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
              </button>
              <DockTooltip label="End Flow" />
            </div>

            <div className="w-5 h-px bg-slate-200 my-0.5" />

            <div className="relative group">
              <button
                type="button"
                aria-label="Undo"
                disabled={!canUndo}
                onClick={onUndo}
                className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <DockTooltip label="Undo" />
            </div>

            <div className="relative group">
              <button
                type="button"
                aria-label="Redo"
                disabled={!canRedo}
                onClick={onRedo}
                className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
              >
                <Redo2 className="w-4 h-4" />
              </button>
              <DockTooltip label="Redo" />
            </div>
          </div>
        </Panel>
        )}

        <MiroZoomBar saveStatus={saveStatus} />
      </ReactFlow>
    </div>
  );
}

export function FlowCanvas(props: FlowCanvasProps) {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
