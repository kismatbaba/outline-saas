import { NextRequest, NextResponse } from "next/server";
import { getServerSlotsForDate } from "@/lib/server-db";

export async function GET(request: NextRequest) {
  const date = request.nextUrl.searchParams.get("date");

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json(
      { error: "Query parameter 'date' must be in YYYY-MM-DD format." },
      { status: 400 }
    );
  }

  const result = getServerSlotsForDate(date);
  return NextResponse.json({
    date,
    ...result,
  });
}
