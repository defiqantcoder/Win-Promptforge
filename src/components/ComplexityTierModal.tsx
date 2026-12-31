import type { ComplexityTier } from "../types/promptforge";
import { CheckIcon, CloseIcon } from "./Icons";
import { InfoTooltip } from "./InfoTooltip";

interface ComplexityTierModalProps {
  currentTier: ComplexityTier;
  onSelectTier: (tier: ComplexityTier) => void;
  onClose: () => void;
}

const TIER_DETAILS: Array<{
  tier: ComplexityTier;
  badge: string;
  summary: string;
  bullets: string[];
}> = [
  {
    tier: "Simple",
    badge: "Fast Prototype",
    summary: "Short, plain-language checklists with sensible defaults.",
    bullets: [
      "Bulleted requirements & minimal jargon",
      "Single-pass architecture overview",
      "Ideal for weekend tools & MVPs",
    ],
  },
  {
    tier: "Balanced",
    badge: "Recommended",
    summary: "Complete 4-file suite with stack trade-offs and clear milestones.",
    bullets: [
      "Full spec.md, plan.md, tasks.md & AGENTS.md",
      "Includes Pros/Cons trade-off matrix",
      "Best balance of depth & readability",
    ],
  },
  {
    tier: "Pro",
    badge: "Principal Spec",
    summary: "Production-grade IPC contracts, threat notes & strict test gates.",
    bullets: [
      "Explicit Rust/TS serde & IPC schemas",
      "Security boundary & error-mapping rules",
      "Thorough verification & edge-case checklists",
    ],
  },
];

export function ComplexityTierModal({
  currentTier,
  onSelectTier,
  onClose,
}: ComplexityTierModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tier-help-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[calc(100vh-2rem)] w-full max-w-[680px] flex-col overflow-hidden rounded-[14px] border border-[#A78BFA]/25 bg-[#150F26]/95 shadow-[0_24px_60px_rgba(5,3,14,0.82)]">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#A78BFA]/[0.12] px-6 pb-4 pt-6">
          <div>
            <h2 id="tier-help-title" className="font-headline text-[18px] font-semibold text-[#F5F2FF]">
              Complexity Tier Comparison
            </h2>
            <p className="text-[12.5px] text-[#B4ABD0]">
              Choose how much architectural detail Gemini includes in your blueprints.
            </p>
          </div>
          <InfoTooltip side="bottom" align="right" text="Close comparison">
            <button
              type="button"
              aria-label="Close complexity tier comparison"
              onClick={onClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[#B4ABD0] hover:bg-grape-hover hover:text-white"
            >
              <CloseIcon />
            </button>
          </InfoTooltip>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto px-6 py-5 md:grid-cols-3">
          {TIER_DETAILS.map((item) => {
            const active = currentTier === item.tier;
            return (
              <div
                key={item.tier}
                className={`flex flex-col justify-between gap-3 rounded-[10px] border p-4 ${
                  active
                    ? "border-electric-violet bg-[#231942]/80"
                    : "border-[#A78BFA]/20 bg-[#1B1430]/60"
                }`}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-headline text-[15px] font-semibold text-[#F5F2FF]">
                      {item.tier}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                        active
                          ? "bg-[#10B981]/15 text-mint-status"
                          : "bg-[#A78BFA]/15 text-[#C4B5FD]"
                      }`}
                    >
                      {active ? "Active" : item.badge}
                    </span>
                  </div>
                  <p className="text-[12px] leading-[1.45] text-[#C5BBE0]">{item.summary}</p>
                  <ul className="mt-1 flex flex-col gap-1.5">
                    {item.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-1.5 text-[11.5px] text-[#B4ABD0]">
                        <CheckIcon className="mt-0.5 h-3 w-3 shrink-0 text-mint-status" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onSelectTier(item.tier);
                    onClose();
                  }}
                  className={`h-8 w-full rounded-[7px] text-[12px] font-semibold transition-colors ${
                    active
                      ? "bg-electric-violet text-white"
                      : "border border-[#A78BFA]/30 bg-grape-hover text-[#E6DFF5] hover:border-electric-violet"
                  }`}
                >
                  {active ? "Selected" : `Use ${item.tier}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
