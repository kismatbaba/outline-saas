"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  FileText,
  GitBranch,
  History,
  LayoutGrid,
  LogOut,
  Settings,
  ShieldCheck,
  Tag,
  Users,
} from "lucide-react";

export type Level1NavTab = "customers" | "overview" | "audit" | "settings";
export type Level2NavTab =
  | "overview"
  | "appointments"
  | "calendar"
  | "contacts"
  | "statuses"
  | "flows"
  | "templates"
  | "audit"
  | "settings";

interface SuperAdminSidebarProps {
  mode: "level1" | "level2";
  collapsed: boolean;
  onCloseMobile?: () => void;
  user: {
    name: string;
    email: string;
  };
  onLogout: () => void;
  // Level 1 props
  activeLevel1Tab?: Level1NavTab;
  onSelectLevel1Tab?: (tab: Level1NavTab) => void;
  // Level 2 props
  workspaceName?: string;
  workspaceSlug?: string;
  activeLevel2Tab?: Level2NavTab;
  onSelectLevel2Tab?: (tab: Level2NavTab) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SA";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

export function SuperAdminSidebar({
  mode,
  collapsed,
  onCloseMobile,
  user,
  onLogout,
  activeLevel1Tab = "customers",
  onSelectLevel1Tab,
  workspaceName,
  activeLevel2Tab = "overview",
  onSelectLevel2Tab,
}: SuperAdminSidebarProps) {
  const level1Items: Array<{
    id: Level1NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }> = [
    { id: "customers", label: "All Customers", icon: Building2 },
    { id: "overview", label: "Global Overview", icon: LayoutGrid },
    { id: "audit", label: "Audit Logs", icon: History },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const level2Items: Array<{
    id: Level2NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }> = [
    { id: "overview", label: "Overview", icon: LayoutGrid },
    { id: "appointments", label: "Appointments", icon: CalendarDays },
    { id: "calendar", label: "Calendar", icon: CalendarDays },
    { id: "contacts", label: "Contacts / Leads", icon: Users },
    { id: "statuses", label: "Statuses", icon: Tag },
    { id: "flows", label: "WhatsApp Flows", icon: GitBranch },
    { id: "templates", label: "Templates", icon: FileText },
    { id: "audit", label: "Audit Logs", icon: History },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  return (
    <aside
      className={`shrink-0 bg-white border-r border-[#EAECF0] flex flex-col justify-between sticky top-0 h-screen z-30 transition-all duration-200 overflow-hidden ${
        collapsed ? "w-0 border-r-0" : "w-60"
      }`}
    >
      <div className="w-60 flex flex-col flex-1 min-h-0">
        {/* Top Brand Area */}
        <div className="h-16 px-4 border-b border-[#EAECF0] flex items-center gap-3 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-[#F3F0FF] text-[#6E56CF] font-semibold text-sm flex items-center justify-center shrink-0">
            O
          </div>
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-[#18181B] leading-tight truncate">
              Outline
            </p>
            <p className="text-[11px] text-[#9CA3AF] leading-tight mt-0.5">
              Super Admin
            </p>
          </div>
        </div>

        {/* Primary Navigation */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {mode === "level1" ? (
            <nav className="space-y-1">
              {level1Items.map((item) => {
                const Icon = item.icon;
                const isActive = activeLevel1Tab === item.id;
                const cls = `w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                  isActive
                    ? "bg-[#F3F0FF] text-[#6E56CF]"
                    : "text-[#4B5563] hover:bg-[#F9FAFB] hover:text-[#18181B]"
                }`;
                const iconEl = (
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? "text-[#6E56CF]" : "text-[#6B7280]"
                    }`}
                    strokeWidth={1.6}
                  />
                );

                if (item.id === "customers") {
                  return (
                    <Link
                      key={item.id}
                      href="/super-admin"
                      onClick={() => {
                        onSelectLevel1Tab?.("customers");
                        onCloseMobile?.();
                      }}
                      className={cls}
                    >
                      {iconEl}
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                }

                if (item.id === "overview") {
                  return (
                    <Link
                      key={item.id}
                      href="/super-admin/overview"
                      onClick={() => {
                        onSelectLevel1Tab?.("overview");
                        onCloseMobile?.();
                      }}
                      className={cls}
                    >
                      {iconEl}
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                }

                if (onSelectLevel1Tab) {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectLevel1Tab(item.id);
                        onCloseMobile?.();
                      }}
                      className={cls}
                    >
                      {iconEl}
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                }

                return (
                  <Link
                    key={item.id}
                    href={`/super-admin?tab=${item.id}`}
                    onClick={() => onCloseMobile?.()}
                    className={cls}
                  >
                    {iconEl}
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          ) : (
            <div className="space-y-4">
              <Link
                href="/super-admin"
                onClick={() => onCloseMobile?.()}
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-[13px] font-medium text-[#4B5563] hover:bg-[#F9FAFB] hover:text-[#6E56CF] transition-colors"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" strokeWidth={1.6} />
                <span>All Customers</span>
              </Link>

              <div className="space-y-1">
                <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF] truncate">
                  {workspaceName ? workspaceName.toUpperCase() : "WORKSPACE"}
                </p>
                <nav className="space-y-1">
                  {level2Items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeLevel2Tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectLevel2Tab?.(item.id);
                          onCloseMobile?.();
                        }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                          isActive
                            ? "bg-[#F3F0FF] text-[#6E56CF]"
                            : "text-[#4B5563] hover:bg-[#F9FAFB] hover:text-[#18181B]"
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? "text-[#6E56CF]" : "text-[#6B7280]"
                          }`}
                          strokeWidth={1.6}
                        />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Anchored Footer */}
        <div className="border-t border-[#EAECF0] p-3 space-y-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (mode === "level1") {
                onSelectLevel1Tab?.("settings");
              } else {
                onSelectLevel2Tab?.("settings");
              }
              onCloseMobile?.();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[12px] font-medium text-[#4B5563] hover:bg-[#F9FAFB] hover:text-[#18181B] transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-[#6B7280]" strokeWidth={1.6} />
            <span>Settings</span>
          </button>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] px-2.5 py-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-[#F3F0FF] text-[#6E56CF] text-xs font-semibold flex items-center justify-center shrink-0">
                {getInitials(user.name)}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#18181B] truncate">
                  {user.name}
                </p>
                <p className="text-[10px] text-[#6B7280] truncate">
                  Super Admin
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#D96A6A] hover:bg-[#FEF3F2] transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.6} />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
