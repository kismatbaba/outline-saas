import { AppointmentStatus } from "@/lib/slots";

const STATUS_STYLES: Record<AppointmentStatus, string> = {
  Scheduled: "bg-teal-50 text-[#0F766E] border-teal-200/80",
  "Checked In": "bg-sky-50 text-sky-700 border-sky-200/80",
  Completed: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
  Cancelled: "bg-slate-100 text-slate-500 border-slate-200",
  "No-Show": "bg-amber-50 text-amber-700 border-amber-200/80",
};

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}
