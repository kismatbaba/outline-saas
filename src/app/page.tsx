import Link from "next/link";

export default function OutlineMaintenancePage() {
  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#18181B] relative overflow-hidden flex flex-col justify-between">
      {/* Subtle Architectural Grid Lines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.4]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #EAE7E1 1px, transparent 1px), linear-gradient(to bottom, #EAE7E1 1px, transparent 1px)",
          backgroundSize: "56px 56px",
        }}
      />

      {/* Soft Lavender / Indigo Accent Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[640px] h-[420px] rounded-full bg-[#EDE9FE]/70 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-1/4 w-[420px] h-[320px] rounded-full bg-[#E0E7FF]/45 blur-3xl"
      />

      {/* Top Bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-6 sm:px-10 pt-8 pb-4 flex items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <span className="text-[17px] font-semibold tracking-tight text-[#18181B]">
            Outline
          </span>
          <span className="hidden sm:inline text-xs text-[#6B7280]">
            Branding &amp; Marketing Agency
          </span>
        </div>

        <Link
          href="/login"
          className="text-xs font-medium text-[#4B5563] hover:text-[#6E56CF] transition-colors"
        >
          Client Login →
        </Link>
      </header>

      {/* Centerpiece Hero */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-6 sm:px-10 py-14">
        <div className="max-w-2xl w-full mx-auto text-center space-y-10">
          <div className="space-y-5">
            {/* Subtle status line with gentle pulsing dot (no pill box) */}
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#6B7280]">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#6E56CF] opacity-60" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#6E56CF]" />
              </span>
              <span>Site under maintenance</span>
            </div>

            <h1 className="text-4xl sm:text-5xl md:text-[56px] font-semibold tracking-[-0.03em] leading-[1.08] text-[#18181B]">
              Sharpening the outline.
            </h1>

            <p className="text-[15px] sm:text-base text-[#6B7280] max-w-xl mx-auto leading-relaxed">
              We&apos;re reorganizing the studio, tightening the grid, and
              preparing what comes next for brands that don&apos;t want to blend
              in.
            </p>
          </div>

          {/* Minimalist Drafting-Board / Wireframe Card */}
          <div className="relative max-w-lg mx-auto">
            <div className="relative rounded-2xl backdrop-blur-md bg-white/65 border border-[#E5E3DC] shadow-[0_12px_40px_rgba(24,24,27,0.04)] p-8 sm:p-10 text-left overflow-hidden">
              {/* Corner Crop Marks */}
              <span
                aria-hidden="true"
                className="absolute top-3 left-3 w-3 h-3 border-t border-l border-[#9CA3AF]/60"
              />
              <span
                aria-hidden="true"
                className="absolute top-3 right-3 w-3 h-3 border-t border-r border-[#9CA3AF]/60"
              />
              <span
                aria-hidden="true"
                className="absolute bottom-3 left-3 w-3 h-3 border-b border-l border-[#9CA3AF]/60"
              />
              <span
                aria-hidden="true"
                className="absolute bottom-3 right-3 w-3 h-3 border-b border-r border-[#9CA3AF]/60"
              />

              {/* Subtle Alignment Guides */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/3 w-px border-l border-dashed border-[#D8D4CA]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-1/2 h-px border-t border-dashed border-[#D8D4CA]"
              />

              <div className="relative z-10 space-y-6">
                <div className="flex items-center justify-between text-[11px] font-mono text-[#9CA3AF]">
                  <span>01 / BETWEEN BRIEFS</span>
                  <span>GRID 56PX</span>
                </div>

                <div className="py-2 flex items-center gap-1.5 font-mono text-sm sm:text-[15px] text-[#18181B]">
                  <span className="text-[#6E56CF]">the-outline</span>
                  <span className="text-[#9CA3AF]">/</span>
                  <span>rebuilding-the-canvas</span>
                  <span
                    aria-hidden="true"
                    className="inline-block w-2 h-4 bg-[#6E56CF] animate-pulse ml-0.5"
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono text-[#9CA3AF] pt-1">
                  <span>BRAND SYSTEMS</span>
                  <span>CAMPAIGNS</span>
                  <span>DIGITAL</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Minimal Bottom Footer */}
      <footer className="relative z-10 w-full max-w-6xl mx-auto px-6 sm:px-10 pb-8">
        <div className="border-t border-[#E6E3DC] pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#6B7280]">
          <span>Indore, India · © 2026 Outline</span>
          <a
            href="mailto:hello@theoutline.studio"
            className="hover:text-[#18181B] transition-colors"
          >
            hello@theoutline.studio
          </a>
        </div>
      </footer>
    </div>
  );
}
