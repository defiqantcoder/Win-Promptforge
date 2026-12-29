import { useEffect, useRef, useState } from "react";
import {
  findLanguageOption,
  getStackTradeOffs,
  LANGUAGE_OPTIONS,
  NONE_LANGUAGE_OPTION,
  type LanguageOption,
} from "../lib/stackMeta";
import type { FieldDiff, ProjectContext } from "../types/promptforge";
import { CheckIcon, ChevronDownIcon, SparkSolidIcon, UndoIcon } from "./Icons";
import { InfoTooltip } from "./InfoTooltip";

interface LanguageStackSelectorProps {
  primaryLanguage: string;
  secondaryLanguage: string | null;
  context: ProjectContext;
  isSuggesting: boolean;
  pendingSuggestion: FieldDiff | null;
  onChangePrimary: (language: string) => void;
  onChangeSecondary: (language: string | null) => void;
  onSuggestBestFit: () => void;
  onAcceptSuggestion: () => void;
  onRevertSuggestion: () => void;
}

interface DropdownProps {
  label: string;
  selected: LanguageOption;
  options: readonly LanguageOption[];
  tooltipShort: string;
  tooltipBeginnerTitle: string;
  tooltipBeginnerText: string;
  onSelect: (option: LanguageOption) => void;
}

function LanguageDropdown({
  label,
  selected,
  options,
  tooltipShort,
  tooltipBeginnerTitle,
  tooltipBeginnerText,
  onSelect,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  return (
    <div ref={rootRef} className="relative flex flex-col gap-[6px]">
      <InfoTooltip
        text={tooltipShort}
        beginnerTitle={tooltipBeginnerTitle}
        beginnerText={tooltipBeginnerText}
        align="left"
        className="self-start"
      >
        <span className="cursor-help text-[11.5px] font-semibold tracking-[0.01em] text-[#C8C1E2]">
          {label}
        </span>
      </InfoTooltip>

      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-[38px] w-full items-center justify-between gap-2 rounded-[9px] border border-[#A78BFA]/[0.22] bg-[#0C0918]/[0.78] px-[11px] text-[12.5px] font-medium text-[#F5F2FF] transition-colors duration-state-change hover:border-[#A78BFA]/[0.38] hover:bg-[#1D1534]/[0.85]"
      >
        <span className="flex min-w-0 items-center gap-2">
          <span
            className={`inline-flex h-[19px] shrink-0 items-center justify-center rounded-[5px] border px-[6px] text-[10.5px] font-semibold tracking-[0.02em] ${selected.badgeClass}`}
          >
            {selected.badge}
          </span>
          <span className="truncate">{selected.name}</span>
        </span>
        <ChevronDownIcon className="h-[13px] w-[13px] shrink-0 text-[#8479A6]" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={label}
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-40 flex flex-col gap-[2px] rounded-[9px] border border-[#A78BFA]/[0.24] bg-[#150F26]/95 p-1 shadow-[0_14px_30px_rgba(5,3,14,0.7)] backdrop-blur-xl"
        >
          {options.map((opt) => {
            const isSelected = opt.name === selected.name;
            return (
              <button
                key={opt.name}
                type="button"
                role="menuitem"
                title={opt.shortDesc}
                onClick={() => {
                  onSelect(opt);
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-2 rounded-[6px] px-[9px] py-[6px] text-left text-[12px] transition-colors duration-state-change ${
                  isSelected
                    ? "bg-grape-hover text-[#F5F2FF]"
                    : "text-[#C8C1E2] hover:bg-grape-hover hover:text-[#F5F2FF]"
                }`}
              >
                <span
                  className={`inline-flex h-[18px] w-[26px] shrink-0 items-center justify-center rounded-[4px] border text-[10px] font-semibold ${opt.badgeClass}`}
                >
                  {opt.badge}
                </span>
                <span className="min-w-0 flex-1 truncate">{opt.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function LanguageStackSelector({
  primaryLanguage,
  secondaryLanguage,
  context,
  isSuggesting,
  pendingSuggestion,
  onChangePrimary,
  onChangeSecondary,
  onSuggestBestFit,
  onAcceptSuggestion,
  onRevertSuggestion,
}: LanguageStackSelectorProps) {
  const primaryOpt = findLanguageOption(primaryLanguage);
  const secondaryOpt = findLanguageOption(secondaryLanguage);
  const tradeOffs = getStackTradeOffs(primaryLanguage, secondaryLanguage);
  const secondaryChoices = [...LANGUAGE_OPTIONS, NONE_LANGUAGE_OPTION];

  return (
    <div className="flex flex-col gap-[14px]">
      {/* Side-by-Side Dropdowns */}
      <div className="grid grid-cols-2 gap-3">
        <LanguageDropdown
          label="Primary Language"
          selected={primaryOpt}
          options={LANGUAGE_OPTIONS}
          tooltipShort={primaryOpt.shortDesc}
          tooltipBeginnerTitle={`Primary Stack: ${primaryOpt.name}`}
          tooltipBeginnerText={primaryOpt.beginnerDesc}
          onSelect={(opt) => onChangePrimary(opt.name)}
        />
        <LanguageDropdown
          label="Secondary Language"
          selected={secondaryOpt}
          options={secondaryChoices}
          tooltipShort={secondaryOpt.shortDesc}
          tooltipBeginnerTitle={`Secondary Stack: ${secondaryOpt.name}`}
          tooltipBeginnerText={secondaryOpt.beginnerDesc}
          onSelect={(opt) => onChangeSecondary(opt.name === "None" ? null : opt.name)}
        />
      </div>

      {/* Grape-Glass Stack Trade-Offs Card */}
      <div className="overflow-hidden rounded-[11px] border border-[#A78BFA]/20 bg-[#1D1534]/[0.62] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md">
        <div className="flex items-center justify-between gap-[10px] border-b border-[#A78BFA]/[0.12] bg-[#A78BFA]/[0.05] px-[14px] py-[10px]">
          <span className="text-[12px] font-semibold tracking-[0.005em] text-[#F5F2FF]">
            Stack Trade-Offs
          </span>

          <InfoTooltip
            align="right"
            text={`Ask Gemini for the best stack for ${context.targetPlatform}.`}
            beginnerTitle="AI Stack Recommendation"
            beginnerText={`Uses your App Name, Idea, and Target OS (${context.targetPlatform}) to recommend the best-fitting Primary and Secondary languages via Rust IPC.`}
          >
            <button
              type="button"
              disabled={isSuggesting}
              onClick={onSuggestBestFit}
              style={{
                backgroundImage:
                  "linear-gradient(135deg, rgba(168, 85, 247, 0.24), rgba(124, 58, 237, 0.18))",
              }}
              className="inline-flex h-[25px] items-center gap-[5px] rounded-full border border-[#C084FC]/[0.42] px-[10px] text-[11px] font-medium text-[#EAD8FF] shadow-[0_0_12px_rgba(168,85,247,0.25)] transition-all duration-150 hover:shadow-[0_0_16px_rgba(168,85,247,0.45)] hover:brightness-110 disabled:opacity-50"
            >
              <SparkSolidIcon
                className={`h-[11px] w-[11px] text-[#D8B4FE] ${isSuggesting ? "animate-pulse" : ""}`}
              />
              <span>{isSuggesting ? "Analyzing..." : "Suggest Best Fit"}</span>
            </button>
          </InfoTooltip>
        </div>

        {/* Two-Column Pros & Cons */}
        <div className="relative grid grid-cols-2 gap-4 px-[14px] pb-[14px] pt-3">
          <span
            aria-hidden="true"
            className="absolute bottom-[14px] left-1/2 top-3 w-px bg-[#A78BFA]/[0.12]"
          />

          <div className="flex flex-col gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-mint-status">
              Pros
            </div>
            <ul className="flex flex-col gap-[6px]">
              {tradeOffs.pros.map((pro) => (
                <li
                  key={pro}
                  className="flex items-center gap-2 text-[12px] leading-[1.35] text-[#C8C1E2]"
                >
                  <span
                    className="h-[6px] w-[6px] shrink-0 rounded-full bg-mint-status shadow-[0_0_7px_rgba(52,211,153,0.55)]"
                    aria-hidden="true"
                  />
                  <span>{pro}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-amber-warning">
              Cons
            </div>
            <ul className="flex flex-col gap-[6px]">
              {tradeOffs.cons.map((con) => (
                <li
                  key={con}
                  className="flex items-center gap-2 text-[12px] leading-[1.35] text-[#C8C1E2]"
                >
                  <span
                    className="h-[6px] w-[6px] shrink-0 rounded-full bg-amber-warning shadow-[0_0_7px_rgba(251,191,36,0.45)]"
                    aria-hidden="true"
                  />
                  <span>{con}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Inline AI Stack Suggestion Diff Bar */}
        {pendingSuggestion && (
          <div className="flex flex-col gap-2 border-t border-[#10B981]/[0.28] bg-[#10B981]/[0.08] px-[14px] py-[10px]">
            <p className="text-[12px] leading-[1.45] text-[#ECFDF5]">
              <span className="rounded-[5px] border-b border-[#10B981]/[0.35] bg-[#10B981]/[0.15] px-[5px] py-[2px]">
                {pendingSuggestion.suggestedValue}
              </span>
            </p>
            {pendingSuggestion.contextUsed.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                {pendingSuggestion.contextUsed.slice(0, 4).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-[#A78BFA]/25 bg-[#A78BFA]/10 px-2 py-[1px] font-mono text-[10px] text-[#DDD6FE]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-[7px]">
                <button
                  type="button"
                  onClick={onAcceptSuggestion}
                  className="inline-flex h-6 items-center gap-[5px] rounded-full border border-[#10B981]/[0.34] bg-[#10B981]/[0.15] px-[10px] text-[11.5px] font-medium text-mint-status transition-colors hover:bg-[#10B981]/[0.24]"
                >
                  <CheckIcon className="h-[11px] w-[11px]" />
                  <span>Accept</span>
                </button>
                <button
                  type="button"
                  onClick={onRevertSuggestion}
                  className="inline-flex h-6 items-center gap-[5px] rounded-full border border-[#F43F5E]/[0.28] bg-[#F43F5E]/[0.11] px-[10px] text-[11.5px] font-medium text-[#FDA4AF] transition-colors hover:bg-[#F43F5E]/[0.19]"
                >
                  <UndoIcon className="h-[11px] w-[11px]" />
                  <span>Revert</span>
                </button>
              </div>
              <span
                className="truncate text-[11px] text-[#867BA8]"
                title={pendingSuggestion.tradeOffs.join(" • ") || pendingSuggestion.rationale || "AI stack suggestion ready"}
              >
                {pendingSuggestion.tradeOffs[0] || pendingSuggestion.rationale || "AI stack suggestion ready"}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
