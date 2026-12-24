export interface HolidayInfo {
  name: string;
}

/**
 * Indian public & regional holidays configured for the clinic calendar.
 * Keys use ISO date strings (YYYY-MM-DD).
 */
export const HOLIDAYS: Record<string, HolidayInfo> = {
  "2026-12-25": { name: "Christmas Day" },
  "2027-01-01": { name: "New Year's Day" },
  "2027-01-14": { name: "Makar Sankranti" },
  "2027-01-26": { name: "Republic Day" },
  "2027-03-06": { name: "Maha Shivaratri" },
  "2027-03-22": { name: "Holi" },
  "2027-08-15": { name: "Independence Day" },
  "2027-10-02": { name: "Gandhi Jayanti" },
  "2027-10-29": { name: "Diwali" },
};

export function getHoliday(dateKey: string): HolidayInfo | null {
  return HOLIDAYS[dateKey] ?? null;
}
