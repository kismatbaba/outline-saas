"use client";

import { useEffect, useState } from "react";
import { LeadCalendar } from "@/components/LeadCalendar";
import AdminSettingsPage from "@/app/admin/settings/page";

export default function AdminSchedulePage() {
  const [workspaceSlug, setWorkspaceSlug] = useState<string>("");

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/workspace-context?t=${Date.now()}`, {
      cache: "no-store",
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { workspace?: { slug?: string } } | null) => {
        if (active && data?.workspace?.slug) {
          setWorkspaceSlug(data.workspace.slug);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-8">
      {workspaceSlug && <LeadCalendar slug={workspaceSlug} />}
      <AdminSettingsPage />
    </div>
  );
}
