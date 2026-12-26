"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  CalendarDays,
  CalendarRange,
  ExternalLink,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeft,
  PanelLeftClose,
  Search,
  Settings,
  Users,
  X,
} from "lucide-react";
import { ADMIN_AUTH_KEY } from "@/lib/slots";

function clearLocalAdminAuth(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ADMIN_AUTH_KEY);
  } catch {
    // Ignore storage errors
  }
}

const MAIN_NAV_ITEMS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/appointments", label: "Appointments", icon: CalendarDays },
  { href: "/admin/patients", label: "Customers", icon: Users },
] as const;

const AUTOMATION_NAV_ITEMS = [
  { href: "/admin/whatsapp", label: "WhatsApp Flows", icon: MessageSquare },
  {
    href: "/admin/schedule",
    label: "Holidays & Schedule",
    icon: CalendarRange,
  },
] as const;

function AdminLayoutInner({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [authState, setAuthState] = useState<
    "checking" | "authenticated" | "unauthenticated"
  >("checking");

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [failedCount, setFailedCount] = useState(0);
  const [sessionEmail, setSessionEmail] = useState("");
  const [sessionName, setSessionName] = useState("Workspace Admin");
  const [workspaceCtx, setWorkspaceCtx] = useState<{
    id: string;
    name: string;
    slug: string;
    industry: string;
  } | null>(null);
  const [industryLabels, setIndustryLabels] = useState({
    customerSingular: "Lead",
    customerPlural: "Leads",
    bookingLabel: "Bookings",
  });

  const ADMIN_STATIC_SEGMENTS = new Set([
    "appointments",
    "patients",
    "whatsapp",
    "schedule",
    "settings",
  ]);
  const firstSegment = pathname?.split("/").filter(Boolean)[1] ?? "";
  const urlSlug =
    firstSegment && !ADMIN_STATIC_SEGMENTS.has(firstSegment)
      ? firstSegment
      : "";

  // Verify live cookie session & load dedicated workspace context
  useEffect(() => {
    let active = true;
    fetch(`/api/auth/me?t=${Date.now()}`, {
      cache: "no-store",
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        async (
          data: {
            user?: {
              role?: string;
              email?: string;
              name?: string;
              workspace_slug?: string | null;
            };
          } | null
        ) => {
          if (!active) return;
          const role = String(data?.user?.role ?? "").trim().toUpperCase();
          if (
            !data?.user ||
            (role !== "ADMIN" && role !== "STAFF" && role !== "SUPER_ADMIN")
          ) {
            clearLocalAdminAuth();
            setAuthState("unauthenticated");
            const nextTarget = pathname || "/admin";
            router.replace(`/login?next=${encodeURIComponent(nextTarget)}`);
            return;
          }

          if (data.user.email) setSessionEmail(data.user.email);
          if (data.user.name) setSessionName(data.user.name);

          const ctxRes = await fetch(
            `/api/admin/workspace-context${urlSlug ? `?slug=${encodeURIComponent(urlSlug)}&` : "?"}t=${Date.now()}`,
            { cache: "no-store", credentials: "include" }
          );
          if (!active) return;

          if (ctxRes.status === 403 && data.user.workspace_slug) {
            router.replace(`/admin/${data.user.workspace_slug}`);
            return;
          }
          if (ctxRes.ok) {
            const ctxData = (await ctxRes.json()) as {
              workspace?: {
                id: string;
                name: string;
                slug: string;
                industry: string;
              };
              labels?: {
                customerSingular: string;
                customerPlural: string;
                bookingLabel: string;
              };
            };
            if (ctxData.workspace) {
              setWorkspaceCtx(ctxData.workspace);
              if (
                !urlSlug &&
                role !== "SUPER_ADMIN" &&
                ctxData.workspace.slug
              ) {
                const subPath = pathname?.replace(/^\/admin/, "") || "";
                router.replace(`/admin/${ctxData.workspace.slug}${subPath}`);
                return;
              }
            }
            if (ctxData.labels) {
              setIndustryLabels(ctxData.labels);
            }
          }

          setAuthState("authenticated");
        }
      )
      .catch(() => {
        if (!active) return;
        setAuthState("unauthenticated");
        const nextTarget = pathname || "/admin";
        router.replace(`/login?next=${encodeURIComponent(nextTarget)}`);
      });
    return () => {
      active = false;
    };
  }, [pathname, router, urlSlug]);

  useEffect(() => {
    if (authState !== "authenticated") return;
    let active = true;
    fetch("/api/whatsapp/queue", { cache: "no-store", credentials: "include" })
      .then((res) => res.json())
      .then((data: { queue?: { status?: string; delivery_status?: string }[] }) => {
        if (!active || !Array.isArray(data.queue)) return;
        const count = data.queue.filter(
          (q) => q.status === "failed" || q.delivery_status === "failed"
        ).length;
        setFailedCount(count);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authState, pathname]);

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = globalSearch.trim();
    if (!q) return;
    router.push(`/admin/appointments?q=${encodeURIComponent(q)}`);
  };

  if (authState !== "authenticated") {
    return (
      <div className="min-h-screen bg-[#F1F5F9] flex items-center justify-center p-4">
        <div className="flex items-center gap-2.5 text-sm text-[#64748B]">
          <Loader2 className="w-4 h-4 animate-spin text-[#6E56CF]" />
          <span>
            {authState === "checking"
              ? "Verifying workspace session..."
              : "Redirecting to sign in..."}
          </span>
        </div>
      </div>
    );
  }

  const adminBase = workspaceCtx?.slug ? `/admin/${workspaceCtx.slug}` : "/admin";
  const mainNavItems = [
    { href: adminBase, label: "Overview", icon: LayoutDashboard, exact: true },
    {
      href: `${adminBase}/appointments`,
      label: industryLabels.bookingLabel,
      icon: CalendarDays,
      exact: false,
    },
    {
      href: `${adminBase}/patients`,
      label: industryLabels.customerPlural,
      icon: Users,
      exact: false,
    },
  ];
  const automationNavItems = [
    {
      href: `${adminBase}/whatsapp`,
      label: "WhatsApp Flows",
      icon: MessageSquare,
      exact: false,
    },
    {
      href: `${adminBase}/schedule`,
      label: "Holidays & Schedule",
      icon: CalendarRange,
      exact: false,
    },
  ];

  const renderNavLink = (item: {
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    exact: boolean;
  }) => {
    const Icon = item.icon;
    const isActive = item.exact
      ? pathname === item.href
      : pathname.startsWith(item.href);

    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileMenuOpen(false)}
        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
          isActive
            ? "bg-[#F3F0FF] text-[#6E56CF]"
            : "text-[#4B5563] hover:bg-[#F9FAFB] hover:text-[#18181B]"
        }`}
      >
        <Icon
          className={`w-4 h-4 shrink-0 stroke-[1.6] ${
            isActive ? "text-[#6E56CF]" : "text-[#6B7280]"
          }`}
        />
        <span className="truncate">{item.label}</span>
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#18181B] flex flex-col lg:flex-row">
      {/* Mobile Top Bar */}
      <div className="lg:hidden bg-white text-[#18181B] px-4 py-3 flex items-center justify-between border-b border-[#EAECF0]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#F3F0FF] text-[#6E56CF] font-semibold text-xs flex items-center justify-center">
            {(workspaceCtx?.name?.[0] ?? "O").toUpperCase()}
          </div>
          <span className="font-semibold text-sm tracking-tight truncate max-w-[180px]">
            {workspaceCtx?.name ?? "Outline"}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          className="p-2 rounded-lg text-[#6B7280] hover:bg-[#F9FAFB] cursor-pointer"
        >
          {mobileMenuOpen ? (
            <X className="w-5 h-5" />
          ) : (
            <Menu className="w-5 h-5" />
          )}
        </button>
      </div>

      {/* Full Labeled Left Sidebar (w-60, matching Super Admin sidebar) */}
      <aside
        className={`${
          mobileMenuOpen ? "flex" : "hidden"
        } lg:flex flex-col shrink-0 bg-white border-r border-[#EAECF0] justify-between lg:sticky lg:top-0 lg:h-screen z-30 transition-all duration-200 overflow-hidden ${
          sidebarCollapsed ? "lg:w-0 lg:border-r-0" : "w-full lg:w-60"
        }`}
      >
        <div className="w-full lg:w-60 flex flex-col flex-1 min-h-0">
          {/* Top Brand Area */}
          <Link
            href={adminBase}
            onClick={() => setMobileMenuOpen(false)}
            className="hidden lg:flex h-16 px-4 border-b border-[#EAECF0] items-center gap-3 shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-[#F3F0FF] text-[#6E56CF] font-semibold text-sm flex items-center justify-center shrink-0">
              {(workspaceCtx?.name?.[0] ?? "O").toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-[#18181B] leading-tight truncate">
                {workspaceCtx?.name ?? "Outline"}
              </p>
              <p className="text-[11px] text-[#9CA3AF] leading-tight mt-0.5 truncate">
                {workspaceCtx?.industry ?? "Workspace CRM"}
              </p>
            </div>
          </Link>

          {/* Primary Navigation */}
          <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
            <div className="space-y-1">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                Workspace
              </p>
              <nav className="space-y-1">
                {mainNavItems.map(renderNavLink)}
              </nav>
            </div>

            <div className="space-y-1">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                Automation
              </p>
              <nav className="space-y-1">
                {automationNavItems.map(renderNavLink)}
              </nav>
            </div>
          </div>

          {/* Bottom Anchored Footer */}
          <div className="border-t border-[#EAECF0] p-3 space-y-2 shrink-0">
            <Link
              href={`${adminBase}/settings`}
              onClick={() => setMobileMenuOpen(false)}
              className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[12px] font-medium transition-colors ${
                pathname.startsWith(`${adminBase}/settings`)
                  ? "bg-[#F3F0FF] text-[#6E56CF]"
                  : "text-[#4B5563] hover:bg-[#F9FAFB] hover:text-[#18181B]"
              }`}
            >
              <Settings className="w-3.5 h-3.5 text-[#6B7280]" strokeWidth={1.6} />
              <span>Settings</span>
            </Link>

            <Link
              href="/"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[12px] font-medium text-[#4B5563] hover:bg-[#F9FAFB] hover:text-[#18181B] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#6B7280]" strokeWidth={1.6} />
              <span>Public Booking Page</span>
            </Link>

            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] px-2.5 py-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[#F3F0FF] text-[#6E56CF] text-xs font-semibold flex items-center justify-center shrink-0">
                  WA
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#18181B] truncate">
                    {sessionName}
                  </p>
                  <p className="text-[10px] text-[#6B7280] truncate">
                    {sessionEmail}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void fetch("/api/auth/logout", {
                    method: "POST",
                    credentials: "include",
                  }).finally(() => {
                    clearLocalAdminAuth();
                    setAuthState("unauthenticated");
                    router.replace("/login");
                  });
                }}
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

      {/* Main Column: Clean Top Utility Bar + Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-[#EAECF0] px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={
                sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
              }
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden lg:inline-flex p-2 rounded-lg text-[#6B7280] hover:text-[#18181B] hover:bg-[#F9FAFB] border border-transparent hover:border-[#EAECF0] transition-colors cursor-pointer shrink-0"
            >
              {sidebarCollapsed ? (
                <PanelLeft className="w-4 h-4" strokeWidth={1.6} />
              ) : (
                <PanelLeftClose className="w-4 h-4" strokeWidth={1.6} />
              )}
            </button>

            <form
              onSubmit={handleGlobalSearchSubmit}
              className="relative flex-1 max-w-md"
            >
              <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none stroke-[1.5]" />
              <input
                type="search"
                placeholder="Search customers, appointments..."
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                className="w-full rounded-full border border-[#EAECF0] bg-[#F9FAFB] pl-10 pr-4 py-1.5 text-[13px] text-[#18181B] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#6E56CF]"
              />
            </form>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href={`${adminBase}/whatsapp`}
              title={
                failedCount > 0
                  ? `${failedCount} failed WhatsApp messages`
                  : "WhatsApp Queue"
              }
              className="relative p-2 rounded-full border border-[#EAECF0] bg-white text-[#6B7280] hover:text-[#18181B] hover:bg-[#F9FAFB] transition-colors"
            >
              <Bell className="w-4 h-4 stroke-[1.5]" />
              {failedCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#D96A6A] text-white text-[10px] font-medium flex items-center justify-center">
                  {failedCount}
                </span>
              )}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F1F5F9] flex items-center justify-center p-4 text-sm text-[#64748B]">
          Loading workspace...
        </div>
      }
    >
      <AdminLayoutInner>{children}</AdminLayoutInner>
    </Suspense>
  );
}
