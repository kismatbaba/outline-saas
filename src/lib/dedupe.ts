/**
 * Shared 3-field deduplication helper used across bulk upload, manual contact
 * creation, upserts, and database schema normalization.
 */

export function normalizeName(name: string | null | undefined): string {
  return (name ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function normalizePhone(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

export function normalizeEmail(email?: string | null): string {
  return (email || "").trim().toLowerCase();
}

export function buildDedupeKey(
  name: string | null | undefined,
  phone: string | null | undefined,
  email?: string | null
): string {
  return `${normalizeName(name)}|${normalizePhone(phone)}|${normalizeEmail(email)}`;
}
