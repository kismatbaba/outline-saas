"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Inter } from "next/font/google";
import { Eye, EyeOff } from "lucide-react";
import { ADMIN_AUTH_KEY } from "@/lib/slots";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next") ?? "";
  const safeNext =
    rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        user?: {
          role?: "SUPER_ADMIN" | "ADMIN" | "STAFF";
          workspace_slug?: string | null;
        };
        error?: string;
      };

      if (!res.ok || !data.user) {
        setError(data.error ?? "Invalid email or password.");
        return;
      }

      if (safeNext) {
        if (typeof window !== "undefined" && data.user.role !== "SUPER_ADMIN") {
          try {
            window.localStorage.setItem(ADMIN_AUTH_KEY, "1");
          } catch {
            // Ignore storage errors
          }
        }
        router.push(safeNext);
        return;
      }

      if (data.user.role === "SUPER_ADMIN") {
        router.push("/super-admin");
        return;
      }

      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(ADMIN_AUTH_KEY, "1");
        } catch {
          // Ignore storage errors
        }
      }
      router.push(
        data.user.workspace_slug ? `/admin/${data.user.workspace_slug}` : "/admin"
      );
    } catch {
      setError("Unable to reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`${inter.className} min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white text-[#18181B]`}
    >
      {/* Left Panel: Brand & Visual Atmosphere */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 relative overflow-hidden flex-col justify-between p-12 bg-[#FAF9FC]">
        {/* Soft Pastel Mesh Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 w-[480px] h-[480px] rounded-full bg-[#EDE9FE]/70 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/3 -right-24 w-[420px] h-[420px] rounded-full bg-[#E0F2FE]/70 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/4 w-[380px] h-[380px] rounded-full bg-[#FEF3C7]/45 blur-3xl"
        />

        {/* Subtle Geometric Grid Accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #E5E7EB 1px, transparent 1px), linear-gradient(to bottom, #E5E7EB 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />

        {/* Crisp Outline Wordmark */}
        <div className="relative z-10 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-white/80 backdrop-blur-sm border border-white/80 shadow-xs text-[#6E56CF] font-semibold text-sm flex items-center justify-center">
            O
          </div>
          <span className="text-[16px] font-semibold tracking-tight text-[#18181B]">
            Outline
          </span>
        </div>

        {/* Centerpiece Floating Translucent Preview Card */}
        <div className="relative z-10 max-w-md mx-auto w-full">
          <div className="rounded-2xl backdrop-blur-md bg-white/70 border border-white/60 shadow-sm p-7 space-y-6">
            <p className="text-[15px] font-medium leading-relaxed text-[#18181B]">
              &ldquo;Every appointment. Every follow-up. One quiet flow.&rdquo;
            </p>

            {/* Delicate Curved Connector Line with 3 Status Dots */}
            <div className="relative pt-2">
              <svg
                viewBox="0 0 340 56"
                fill="none"
                className="w-full h-14 overflow-visible"
                aria-hidden="true"
              >
                <path
                  d="M 24 28 C 90 4, 130 48, 170 28 C 210 8, 250 52, 316 28"
                  stroke="#C4B5FD"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
              </svg>

              <div className="grid grid-cols-3 gap-2 -mt-6 relative z-10">
                <div className="flex flex-col items-start gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#6E56CF] ring-4 ring-white/80" />
                  <span className="text-[11px] font-medium text-[#4B5563]">
                    Confirmed
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#60A5FA] ring-4 ring-white/80" />
                  <span className="text-[11px] font-medium text-[#4B5563]">
                    Followed Up
                  </span>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-white/80" />
                  <span className="text-[11px] font-medium text-[#4B5563]">
                    Completed
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Subtle Bottom Tagline */}
        <p className="relative z-10 text-xs text-[#6B7280]">
          Multi-tenant CRM &amp; WhatsApp Automation
        </p>
      </div>

      {/* Right Panel: Clean Login Form (Prioritized on Mobile) */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center bg-white px-6 py-12 sm:px-12">
        <div className="w-full max-w-sm mx-auto space-y-8">
          {/* Compact Mobile Wordmark */}
          <div className="flex lg:hidden items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#F3F0FF] text-[#6E56CF] font-semibold text-xs flex items-center justify-center">
              O
            </div>
            <span className="text-[15px] font-semibold tracking-tight text-[#18181B]">
              Outline
            </span>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-[24px] font-semibold tracking-tight text-[#18181B]">
              Welcome back
            </h1>
            <p className="text-[14px] text-[#6B7280]">
              Sign in to your Outline workspace
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-medium text-[#374151] mb-1.5"
              >
                Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#18181B] placeholder:text-slate-400 transition-colors focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-[#374151] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white pl-3.5 pr-10 py-2.5 text-sm text-[#18181B] placeholder:text-slate-400 transition-colors focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" strokeWidth={1.6} />
                  ) : (
                    <Eye className="w-4 h-4" strokeWidth={1.6} />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="text-xs text-[#D96A6A] bg-[#FEF3F2] border border-[#FCE0DD] rounded-xl px-3.5 py-2.5"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#6E56CF] hover:bg-[#5E46BE] text-white text-sm font-medium py-2.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? "Signing in…" : "Sign in"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function OutlineLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <LoginFormInner />
    </Suspense>
  );
}
