"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import {
  WaTemplateCategory,
  WhatsAppTemplateItem,
  addWaTemplate,
} from "@/lib/slots";

interface CreateTemplateModalProps {
  isOpen: boolean;
  wabaId: string;
  onClose: () => void;
  onCreated: (template: WhatsAppTemplateItem) => void;
}

export function CreateTemplateModal({
  isOpen,
  wabaId,
  onClose,
  onCreated,
}: CreateTemplateModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<WaTemplateCategory>("UTILITY");
  const [language, setLanguage] = useState("en");
  const [header, setHeader] = useState("");
  const [body, setBody] = useState(
    "Hi {{1}}, your appointment at Bhatnagar Dental Clinic is confirmed for {{2}}."
  );
  const [samples, setSamples] = useState<Record<string, string>>({
    "1": "Aarav Sharma",
    "2": "11:30 AM",
  });
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Extract unique ordered variable indices like ["1", "2"] from {{1}}, {{2}}
  const variableIndices = useMemo(() => {
    const matches = body.match(/\{\{(\d+)\}\}/g) ?? [];
    const unique = Array.from(
      new Set(matches.map((m) => m.replace(/[{}]/g, "")))
    ).sort((a, b) => Number(a) - Number(b));
    return unique;
  }, [body]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      setName("");
      setCategory("UTILITY");
      setLanguage("en");
      setHeader("");
      setBody(
        "Hi {{1}}, your appointment at Bhatnagar Dental Clinic is confirmed for {{2}}."
      );
      setSamples({ "1": "Aarav Sharma", "2": "11:30 AM" });
      setError("");
      setIsSubmitting(false);
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Fallback light-dismiss for browsers without closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;

    const handleClick = (event: MouseEvent) => {
      if (event.target !== dialog || isSubmitting) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        dialog.close();
      }
    };

    dialog.addEventListener("click", handleClick);
    return () => dialog.removeEventListener("click", handleClick);
  }, [isSubmitting]);

  const formatTemplateName = (raw: string) =>
    raw
      .toLowerCase()
      .replace(/\s+/g, "_")
      .replace(/[^a-z0-9_]/g, "");

  const insertVariable = (idx: number) => {
    setBody((prev) => `${prev}${prev.endsWith(" ") || prev === "" ? "" : " "}{{${idx}}}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanName = formatTemplateName(name);
    if (cleanName.length < 2) {
      setError("Template name must be at least 2 characters.");
      return;
    }
    if (header && /\{\{.*?\}\}/.test(header)) {
      setError("Plain-text header cannot contain {{variables}}.");
      return;
    }
    if (!body.trim()) {
      setError("Template body is required.");
      return;
    }

    const orderedSamples = variableIndices.map((idx) =>
      (samples[idx] ?? "").trim()
    );
    if (orderedSamples.some((val) => !val)) {
      setError("Please provide a sample value for every {{variable}} in Body.");
      return;
    }

    setError("");
    setIsSubmitting(true);

    try {
      const res = await fetch("/api/whatsapp/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          category,
          language,
          header: header.trim() || undefined,
          body: body.trim(),
          samples: orderedSamples,
          wabaId: wabaId.trim() || undefined,
        }),
      });

      const data = (await res.json()) as {
        template?: WhatsAppTemplateItem;
        error?: string;
        errorCode?: number;
        fbtraceId?: string;
      };

      if (!res.ok || !data.template) {
        const prefix = data.errorCode ? `(#${data.errorCode}) ` : "";
        const trace = data.fbtraceId ? ` [trace: ${data.fbtraceId}]` : "";
        setError(`${prefix}${data.error ?? "Failed to submit template."}${trace}`);
        setIsSubmitting(false);
        return;
      }

      addWaTemplate(data.template);
      setIsSubmitting(false);
      onCreated(data.template);
    } catch {
      setError("Network error while creating template.");
      setIsSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: isSubmitting ? "none" : "any" } as Record<
        string,
        string
      >)}
      aria-labelledby="create-template-title"
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      className="w-[calc(100%-2rem)] max-w-lg rounded-2xl bg-white p-0 text-[#0F172A] shadow-2xl border border-slate-200/90"
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h1
              id="create-template-title"
              className="text-lg font-semibold tracking-tight text-[#0F172A]"
            >
              Create WhatsApp Template
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              Submits directly to Meta Business Manager (PENDING approval)
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="tpl-name"
              className="block text-xs font-semibold text-[#0F172A] mb-1.5"
            >
              Template Name (auto-formatted){" "}
              <span className="text-rose-500">*</span>
            </label>
            <input
              id="tpl-name"
              type="text"
              required
              placeholder="e.g. post_whitening_care"
              value={name}
              onChange={(e) => setName(formatTemplateName(e.target.value))}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono focus:outline-none focus:border-[#0049C2] focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="tpl-category"
                className="block text-xs font-semibold text-[#0F172A] mb-1.5"
              >
                Category
              </label>
              <select
                id="tpl-category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as WaTemplateCategory)
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#0049C2]"
              >
                <option value="UTILITY">UTILITY</option>
                <option value="MARKETING">MARKETING</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="tpl-language"
                className="block text-xs font-semibold text-[#0F172A] mb-1.5"
              >
                Language
              </label>
              <select
                id="tpl-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#0049C2]"
              >
                <option value="en">English (en)</option>
                <option value="en_US">English US (en_US)</option>
                <option value="hi">Hindi (hi)</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="tpl-header"
              className="block text-xs font-semibold text-[#0F172A] mb-1.5"
            >
              Plain-Text Header (optional, no variables)
            </label>
            <input
              id="tpl-header"
              type="text"
              placeholder="e.g. Appointment Confirmed"
              value={header}
              onChange={(e) => setHeader(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-[#0049C2] focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="tpl-body"
                className="text-xs font-semibold text-[#0F172A]"
              >
                Message Body <span className="text-rose-500">*</span>
              </label>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => insertVariable(num)}
                    className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-blue-50 text-[#0049C2] hover:bg-blue-100 transition-colors cursor-pointer"
                  >
                    {`{{${num}}}`}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              id="tpl-body"
              rows={3}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:outline-none focus:border-[#0049C2] focus:ring-2 focus:ring-blue-500/20 resize-none"
            />
          </div>

          {variableIndices.length > 0 && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-2.5">
              <p className="text-xs font-semibold text-[#0F172A]">
                Sample Values (required by Meta)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {variableIndices.map((idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-xs font-mono font-semibold text-[#0049C2] shrink-0">
                      {`{{${idx}}}`}
                    </span>
                    <input
                      type="text"
                      required
                      placeholder={`Sample for {{${idx}}}`}
                      value={samples[idx] ?? ""}
                      onChange={(e) =>
                        setSamples((prev) => ({
                          ...prev,
                          [idx]: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0049C2]"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl text-sm font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] transition-colors cursor-pointer disabled:opacity-70"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Submitting…</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Submit to Meta</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
