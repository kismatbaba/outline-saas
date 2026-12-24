import { Suspense } from "react";
import WorkspaceDashboardClient from "@/components/super-admin/WorkspaceDashboardClient";

async function WorkspaceContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <WorkspaceDashboardClient slug={slug} />;
}

export default function SuperAdminWorkspacePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center text-sm text-[#6B7280]">
          Loading workspace dashboard…
        </div>
      }
    >
      <WorkspaceContent params={params} />
    </Suspense>
  );
}
