"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bell,
  CalendarDays,
  CalendarRange,
  ExternalLink,
  LayoutDashboard,
  Lock,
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

const authListeners = new Set<() => void>();

function subscribeAuth(listener: () => void): () => void {
  authListeners.add(listener);
  if (typeof window === "undefined") return () => authListeners.delete(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === ADMIN_AUTH_KEY || e.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    authListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getAuthSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(ADMIN_AUTH_KEY) === "1";
  } catch {
    return false;
  }
}

function getAuthServerSnapshot(): boolean {
  return false;
}

function setAdminAuth(loggedIn: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (loggedIn) {
      window.localStorage.setItem(ADMIN_AUTH_KEY, "1");
    } else {
      window.localStorage.removeItem(ADMIN_AUTH_KEY);
    }
    for (const l of authListeners) l();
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

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isAuthenticated = useSyncExternalStore(
    subscribeAuth,
    getAuthSnapshot,
    getAuthServerSnapshot
  );

  const [email, setEmail] = useState("admin@clinic.com");
  const [password, setPassword] = useState("demo1234");
  const [authError, setAuthError] = useState("");

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [failedCount, setFailedCount] = useState(0);

  // Sync cookie-based /login session into /admin so workspace users aren't prompted twice
  useEffect(() => {
    if (isAuthenticated) return;
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { user?: { role?: string } } | null) => {
        if (!active || !data?.user) return;
        if (data.user.role === "ADMIN" || data.user.role === "STAFF") {
          setAdminAuth(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    fetch("/api/whatsapp/queue", { cache: "no-store" })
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
  }, [isAuthenticated, pathname]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      if (res.ok) {
        setAuthError("");
        setAdminAuth(true);
        return;
      }
    } catch {
      // Fall back to demo credential check below
    }
    if (
      email.trim().toLowerCase() === "admin@clinic.com" &&
      password === "demo1234"
    ) {
      setAuthError("");
      setAdminAuth(true);
    } else {
      setAuthError("Use the demo credentials: admin@clinic.com / demo1234");
    }
  };

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = globalSearch.trim();
    if (!q) return;
    router.push(`/admin/appointments?q=${encodeURIComponent(q)}`);
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#F1F5F9] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04),0_12px_32px_rgba(15,23,42,0.06)] p-7">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-[#F3F0FF] text-[#6E56CF] font-semibold text-base flex items-center justify-center shrink-0">
              O
            </div>
            <div>
              <h1 className="text-base font-semibold text-[#0F172A]">
                Outline
              </h1>
              <p className="text-xs text-[#64748B]">
                Workspace Customer &amp; Appointment CRM
              </p>
            </div>
          </div>

          <div className="mb-5 rounded-xl bg-blue-50/70 border border-blue-200/70 px-3.5 py-2.5 text-xs text-[#0049C2]">
            <p className="font-semibold mb-0.5 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              Staff Login (Demo Credentials Pre-filled)
            </p>
            <p className="font-mono text-[11px]">
              admin@clinic.com / demo1234
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-semibold text-[#0F172A] mb-1.5"
              >
                Staff Email
              </label>
              <input
                id="admin-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0049C2] focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-[#0F172A] mb-1.5"
              >
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0049C2] focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            {authError && (
              <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {authError}
              </p>
            )}

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl text-sm font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] shadow-sm shadow-blue-900/15 transition-colors cursor-pointer"
            >
              Sign In to Admin Portal
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-100 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#0049C2] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Public Booking Page</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const renderNavLink = (item: {
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }) => {
    const Icon = item.icon;
    const isActive =
      item.href === "/admin"
        ? pathname === "/admin"
        : item.href === "/admin/schedule"
          ? pathname.startsWith("/admin/schedule") ||
            pathname.startsWith("/admin/settings")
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
            O
          </div>
          <span className="font-semibold text-sm tracking-tight">
            Outline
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
            href="/admin"
            onClick={() => setMobileMenuOpen(false)}
            className="hidden lg:flex h-16 px-4 border-b border-[#EAECF0] items-center gap-3 shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-[#F3F0FF] text-[#6E56CF] font-semibold text-sm flex items-center justify-center shrink-0">
              O
            </div>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-[#18181B] leading-tight truncate">
                Outline
              </p>
              <p className="text-[11px] text-[#9CA3AF] leading-tight mt-0.5">
                Workspace CRM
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
                {MAIN_NAV_ITEMS.map(renderNavLink)}
              </nav>
            </div>

            <div className="space-y-1">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                Automation
              </p>
              <nav className="space-y-1">
                {AUTOMATION_NAV_ITEMS.map(renderNavLink)}
              </nav>
            </div>
          </div>

          {/* Bottom Anchored Footer */}
          <div className="border-t border-[#EAECF0] p-3 space-y-2 shrink-0">
            <Link
              href="/admin/settings"
              onClick={() => setMobileMenuOpen(false)}
              className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[12px] font-medium transition-colors ${
                pathname.startsWith("/admin/settings")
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
                    Workspace Admin
                  </p>
                  <p className="text-[10px] text-[#6B7280] truncate">
                    {email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void fetch("/api/auth/logout", { method: "POST" });
                  setAdminAuth(false);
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
              href="/admin/whatsapp"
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
