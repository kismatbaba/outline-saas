"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, KeyRound, Plus, RefreshCw, Shield, X } from "lucide-react";

interface WorkspaceAdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

function generateStrongPassword(length = 14): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%&*?";
  const all = upper + lower + digits + symbols;
  const pick = (chars: string) => chars[Math.floor(Math.random() * chars.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export function WorkspaceCredentialsCard({ slug }: { slug: string }) {
  const [users, setUsers] = useState<WorkspaceAdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<WorkspaceAdminUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [savingReset, setSavingReset] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [savedOneTimePassword, setSavedOneTimePassword] = useState<{
    email: string;
    password: string;
  } | null>(null);

  // Add user modal state
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState("");
  const [addEmail, setAddEmail] = useState("");
  const [addPassword, setAddPassword] = useState("");
  const [savingAdd, setSavingAdd] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/credentials?t=${Date.now()}`,
        { cache: "no-store", credentials: "include" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        users?: WorkspaceAdminUser[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Failed to load workspace credentials.");
        return;
      }
      setUsers(Array.isArray(data.users) ? data.users : []);
    } catch {
      setError("Network error while loading credentials.");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (newPassword.length < 8) {
      setResetError("Password must be at least 8 characters.");
      return;
    }
    setSavingReset(true);
    setResetError(null);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/credentials`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            userId: resetTarget.id,
            newPassword,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setResetError(data.error ?? "Failed to update password.");
        return;
      }
      await handleCopy(newPassword, `pwd_${resetTarget.id}`);
      setSavedOneTimePassword({
        email: resetTarget.email,
        password: newPassword,
      });
      setResetTarget(null);
      setNewPassword("");
    } finally {
      setSavingReset(false);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addPassword.length < 8) {
      setAddError("Password must be at least 8 characters.");
      return;
    }
    setSavingAdd(true);
    setAddError(null);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/credentials`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            name: addName,
            email: addEmail,
            password: addPassword,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setAddError(data.error ?? "Failed to create admin user.");
        return;
      }
      await handleCopy(addPassword, "pwd_new_user");
      setSavedOneTimePassword({
        email: addEmail.trim().toLowerCase(),
        password: addPassword,
      });
      setAddOpen(false);
      setAddName("");
      setAddEmail("");
      setAddPassword("");
      await loadUsers();
    } finally {
      setSavingAdd(false);
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-[#EAECF0] p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-medium text-[#18181B]">
              Workspace Admin Login Credentials
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#F3F0FF] text-[#6E56CF] border border-[#E4DDFF]">
              Super Admin Only
            </span>
          </div>
          <p className="text-xs text-[#6B7280] mt-1">
            View client Admin login IDs and securely set or reset passwords.
            Passwords are stored hashed and never readable in plaintext.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setAddError(null);
            setAddPassword(generateStrongPassword());
            setAddOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#6E56CF] hover:bg-[#5B44B8] text-white text-xs font-medium px-3.5 py-2 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Admin User
        </button>
      </div>

      {savedOneTimePassword && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-emerald-900">
              Password saved &amp; copied for {savedOneTimePassword.email}
            </p>
            <p className="text-xs font-mono text-emerald-800">
              {savedOneTimePassword.password}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void handleCopy(savedOneTimePassword.password, "one_time_box")
              }
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50 cursor-pointer"
            >
              {copiedId === "one_time_box" ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Password
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSavedOneTimePassword(null)}
              className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-[#6B7280] py-2">Loading admin logins…</p>
      ) : users.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D0D5DD] bg-[#F9FAFB] p-4 text-xs text-[#6B7280]">
          No Admin user is linked to this workspace yet. Click{" "}
          <span className="font-medium text-[#18181B]">+ Add Admin User</span>{" "}
          to create one.
        </div>
      ) : (
        <div className="space-y-3">
          {users.map((u) => (
            <div
              key={u.id}
              className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[#18181B]">
                    {u.name}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                    <Shield className="w-2.5 h-2.5" />
                    {u.role}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                      u.is_active
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {u.is_active ? "Active" : "Disabled"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-[#18181B]">{u.email}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(u.email, `email_${u.id}`)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#EAECF0] bg-white px-2 py-0.5 text-[11px] text-[#4B5563] hover:text-[#18181B] cursor-pointer"
                  >
                    {copiedId === `email_${u.id}` ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-[#6B7280]">
                  Last login:{" "}
                  {u.last_login_at
                    ? new Date(u.last_login_at).toLocaleString()
                    : "Never"}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setResetError(null);
                  setNewPassword("");
                  setResetTarget(u);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D0D5DD] bg-white hover:bg-[#F3F4F6] text-xs font-medium text-[#18181B] px-3.5 py-2 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#6E56CF]" />
                Set / Reset Password
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Set / Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setResetTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border border-[#EAECF0] shadow-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#18181B]">
                  Set / Reset Password
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Login ID:{" "}
                  <span className="font-mono text-[#18181B]">
                    {resetTarget.email}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-[#9CA3AF] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveReset} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#374151]">
                    New Password (min 8 chars)
                  </label>
                  <button
                    type="button"
                    onClick={() => setNewPassword(generateStrongPassword())}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6E56CF] hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Generate Strong Password
                  </button>
                </div>
                <input
                  type="text"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter or generate password..."
                  className="w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#6E56CF]"
                />
              </div>

              {resetError && (
                <p className="text-xs text-rose-600">{resetError}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-xl border border-[#D0D5DD] px-3.5 py-2 text-xs font-medium text-[#374151] hover:bg-[#F9FAFB] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingReset}
                  className="rounded-xl bg-[#6E56CF] hover:bg-[#5B44B8] disabled:opacity-60 text-white px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  {savingReset ? "Saving..." : "Copy & Save Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Admin User Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setAddOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border border-[#EAECF0] shadow-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#18181B]">
                  Add Workspace Admin User
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Create an Admin login scoped to this workspace.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="text-[#9CA3AF] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddUser} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  Name
                </label>
                <input
                  type="text"
                  required
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder="e.g. Clinic Admin"
                  className="w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm focus:outline-none focus:border-[#6E56CF]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  Email (Login ID)
                </label>
                <input
                  type="email"
                  required
                  value={addEmail}
                  onChange={(e) => setAddEmail(e.target.value)}
                  placeholder="e.g. admin@client.com"
                  className="w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm focus:outline-none focus:border-[#6E56CF]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#374151]">
                    Password (min 8 chars)
                  </label>
                  <button
                    type="button"
                    onClick={() => setAddPassword(generateStrongPassword())}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6E56CF] hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Generate
                  </button>
                </div>
                <input
                  type="text"
                  required
                  minLength={8}
                  value={addPassword}
                  onChange={(e) => setAddPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#D0D5DD] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#6E56CF]"
                />
              </div>

              {addError && <p className="text-xs text-rose-600">{addError}</p>}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="rounded-xl border border-[#D0D5DD] px-3.5 py-2 text-xs font-medium text-[#374151] hover:bg-[#F9FAFB] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAdd}
                  className="rounded-xl bg-[#6E56CF] hover:bg-[#5B44B8] disabled:opacity-60 text-white px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  {savingAdd ? "Creating..." : "Copy & Create Admin"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
