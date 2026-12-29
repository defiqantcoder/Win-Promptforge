import type { FieldDiff, ProjectContext } from "../types/promptforge";
import { AiSparkButton } from "./AiSparkButton";
import { CheckIcon, InfoIcon, UndoIcon } from "./Icons";
import { InfoTooltip } from "./InfoTooltip";

interface AiSparkFieldProps {
  id: string;
  label: string;
  hint?: string;
  tooltipShort: string;
  tooltipBeginnerTitle: string;
  tooltipBeginnerText: string;
  value: string;
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
  context: ProjectContext;
  pendingDiff: FieldDiff | null;
  isExpanding: boolean;
  disableSpark?: boolean;
  onChange: (value: string) => void;
  onSpark: () => void;
  onAcceptDiff: () => void;
  onRevertDiff: () => void;
}

export function AiSparkField({
  id,
  label,
  hint,
  tooltipShort,
  tooltipBeginnerTitle,
  tooltipBeginnerText,
  value,
  placeholder,
  multiline = false,
  rows = 3,
  context,
  pendingDiff,
  isExpanding,
  disableSpark = false,
  onChange,
  onSpark,
  onAcceptDiff,
  onRevertDiff,
}: AiSparkFieldProps) {
  const hasDiff = pendingDiff !== null;

  return (
    <div className="flex flex-col gap-[8px]">
      {/* Label + Info Icon */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-[6px]">
          <label
            htmlFor={id}
            className="text-[12.5px] font-semibold tracking-[-0.005em] text-[#F5F2FF]"
          >
            {label}
          </label>
          <InfoTooltip
            align="left"
            text={tooltipShort}
            beginnerTitle={tooltipBeginnerTitle}
            beginnerText={tooltipBeginnerText}
          >
            <button
              type="button"
              aria-label={`${label} help`}
              className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-full text-[#867BA8] transition-colors duration-state-change hover:bg-[#A78BFA]/[0.14] hover:text-[#DDD6FE]"
            >
              <InfoIcon className="h-[13.5px] w-[13.5px]" />
            </button>
          </InfoTooltip>
        </div>
        {hint && <span className="text-[11px] text-[#867BA8]">{hint}</span>}
      </div>

      {/* Grape-Glass Input Box */}
      <div
        className={`relative flex items-start rounded-[12px] border bg-[#191230]/[0.72] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_6px_20px_rgba(6,4,15,0.38)] backdrop-blur-md transition-all duration-150 focus-within:border-[#A855F7]/[0.55] focus-within:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_0_3px_rgba(168,85,247,0.15)] ${
          hasDiff ? "border-[#10B981]/[0.42]" : "border-[#A78BFA]/[0.24]"
        } ${multiline ? "min-h-[82px] py-[12px] pl-[14px] pr-[48px]" : "min-h-[42px] py-[7px] pl-[13px] pr-[46px]"}`}
      >
        {hasDiff ? (
          <div className="w-full text-[13px] leading-[1.55] text-[#ECFDF5]">
            <span className="rounded-[5px] border-b border-[#10B981]/[0.35] bg-[#10B981]/[0.15] px-[5px] py-[2px] shadow-[0_0_14px_rgba(16,185,129,0.14)]">
              {pendingDiff.suggestedValue}
            </span>
          </div>
        ) : multiline ? (
          <textarea
            id={id}
            rows={rows}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            spellCheck={false}
            className="w-full resize-none bg-transparent text-[13px] leading-[1.55] text-[#C8C1E2] placeholder:text-[#7C729B] focus:outline-none"
          />
        ) : (
          <input
            id={id}
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            spellCheck={false}
            className="w-full self-center bg-transparent text-[13px] text-[#F5F2FF] placeholder:text-[#7C729B] focus:outline-none"
          />
        )}

        {/* Top-Right Spark Button */}
        <div className="absolute right-[9px] top-[7px] z-10">
          <AiSparkButton
            context={context}
            fieldLabel={label}
            loading={isExpanding}
            disabled={disableSpark}
            onClick={onSpark}
          />
        </div>
      </div>

      {/* Inline Accept / Revert Diff Pills + Structured Metadata */}
      {hasDiff && (
        <div className="flex flex-col gap-1.5 pt-[1px]">
          {pendingDiff.contextUsed.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {pendingDiff.contextUsed.slice(0, 4).map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-[#A78BFA]/20 bg-[#A78BFA]/10 px-2 py-[1px] font-mono text-[10px] text-[#DDD6FE]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between gap-[10px]">
            <div className="inline-flex items-center gap-[7px]">
              <button
                type="button"
                onClick={onAcceptDiff}
                className="inline-flex h-6 items-center gap-[5px] rounded-full border border-[#10B981]/[0.34] bg-[#10B981]/[0.15] px-[10px] text-[11.5px] font-medium text-mint-status transition-colors hover:bg-[#10B981]/[0.24] active:translate-y-px"
              >
                <CheckIcon className="h-[11px] w-[11px]" />
                <span>Accept</span>
              </button>
              <button
                type="button"
                onClick={onRevertDiff}
                className="inline-flex h-6 items-center gap-[5px] rounded-full border border-[#F43F5E]/[0.28] bg-[#F43F5E]/[0.11] px-[10px] text-[11.5px] font-medium text-[#FDA4AF] transition-colors hover:bg-[#F43F5E]/[0.19] active:translate-y-px"
              >
                <UndoIcon className="h-[11px] w-[11px]" />
                <span>Revert</span>
              </button>
            </div>
            <span
              className="truncate text-[11px] text-[#867BA8]"
              title={pendingDiff.tradeOffs.join(" • ") || pendingDiff.rationale || "AI suggestion ready"}
            >
              {pendingDiff.tradeOffs[0] || pendingDiff.rationale || "AI suggestion ready"}
            </span>
          </div>
          {pendingDiff.tradeOffs.length > 1 && (
            <ul className="flex flex-col gap-0.5 pl-1 text-[11px] text-[#B4ABD0]">
              {pendingDiff.tradeOffs.slice(1, 3).map((note) => (
                <li key={note} className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-warning" aria-hidden="true" />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
