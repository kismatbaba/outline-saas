import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, normalizeSaasRole } from "@/lib/saas-auth";
import {
  hasPostgres,
  pgDeleteWorkspaceFlowById,
  pgGetWorkspaceBySlug,
} from "@/lib/pg-db";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ slug: string; flowId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }
  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  const { slug, flowId } = await context.params;
  const workspace = await pgGetWorkspaceBySlug(slug);
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  const role = normalizeSaasRole(user.role);
  if (role !== "SUPER_ADMIN" && user.workspace_id !== workspace.id) {
    return NextResponse.json(
      { error: "403 Forbidden: Access denied for this workspace." },
      { status: 403 }
    );
  }

  const result = await pgDeleteWorkspaceFlowById({
    workspaceId: workspace.id,
    flowId,
    actor: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  });

  if (!result) {
    return NextResponse.json(
      { error: "Flow not found in this workspace." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    deletedName: result.deletedName,
    flows: result.flows,
  });
}
