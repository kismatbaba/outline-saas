import { NextRequest, NextResponse } from "next/server";
import { hasPostgres, pgCreateFrontendCalendarBooking } from "@/lib/pg-db";

export async function POST(request: NextRequest) {
  let body: {
    name?: string;
    phone?: string;
    email?: string;
    service?: string;
    date?: string;
    timeSlot?: string;
    note?: string;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = body.name?.trim() ?? "";
  const phoneDigits = (body.phone ?? "").replace(/\D/g, "");
  const date = body.date?.trim() ?? "";

  if (!name) {
    return NextResponse.json(
      { error: "Full Name is required." },
      { status: 400 }
    );
  }
  if (phoneDigits.length < 8) {
    return NextResponse.json(
      { error: "Valid WhatsApp Number is required." },
      { status: 400 }
    );
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json(
      { error: "Please select a valid date." },
      { status: 400 }
    );
  }

  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  try {
    const booking = await pgCreateFrontendCalendarBooking({
      workspaceSlug: "the-outline",
      name,
      phone: body.phone ?? "",
      email: body.email,
      service: body.service,
      date,
      timeSlot: body.timeSlot,
      note: body.note,
    });

    return NextResponse.json(
      {
        ok: true,
        booking,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unable to confirm booking right now.",
      },
      { status: 500 }
    );
  }
}
