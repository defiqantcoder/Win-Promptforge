import type { ReactNode } from "react";
import { InfoIcon } from "./Icons";
import { useTooltipMode } from "./TooltipContext";

interface InfoTooltipProps {
  /** Short one-line description (shown in Short mode and as fallback). */
  text: string;
  /** Optional heading shown in Beginner mode card. */
  beginnerTitle?: string;
  /** Optional plain-language explanation shown in Beginner mode card. */
  beginnerText?: string;
  /** Horizontal alignment of the floating tooltip relative to its trigger. */
  align?: "left" | "center" | "right";
  /** Vertical placement of the floating tooltip relative to its trigger. */
  side?: "top" | "bottom";
  children: ReactNode;
  className?: string;
}

const ALIGN_POSITION: Record<"left" | "center" | "right", string> = {
  left: "left-0",
  center: "left-1/2 -translate-x-1/2",
  right: "right-0",
};

const CARET_POSITION: Record<"left" | "center" | "right", string> = {
  left: "left-5",
  center: "left-1/2 -translate-x-1/2",
  right: "right-5",
};

export function InfoTooltip({
  text,
  beginnerTitle,
  beginnerText,
  align = "center",
  side = "top",
  children,
  className = "",
}: InfoTooltipProps) {
  const { mode } = useTooltipMode();
  const showBeginnerCard = mode === "beginner" && Boolean(beginnerText || beginnerTitle);
  const posClass = ALIGN_POSITION[align];
  const caretClass = CARET_POSITION[align];
  const isBottom = side === "bottom";
  const verticalClass = isBottom ? "top-[calc(100%+9px)]" : "bottom-[calc(100%+9px)]";
  const caretVerticalClass = isBottom
    ? "bottom-full border-b-[#A78BFA]/30"
    : "top-full border-t-[#A78BFA]/30";

  return (
    <span className={`group/tip relative inline-flex ${className}`}>
      {children}

      {showBeginnerCard ? (
        <span
          role="tooltip"
          className={`pointer-events-none absolute ${verticalClass} ${posClass} z-50 hidden w-max max-w-[320px] flex-col gap-1 rounded-[10px] border border-[#A78BFA]/30 bg-[#1A142B]/95 px-[14px] py-[11px] text-left shadow-[0_14px_34px_rgba(5,3,14,0.68),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl group-hover/tip:flex group-focus-within/tip:flex`}
        >
          {beginnerTitle && (
            <span className="flex items-center gap-[6px] text-[11.5px] font-semibold text-[#C4B5FD]">
              <InfoIcon className="h-3 w-3 shrink-0" />
              <span>{beginnerTitle}</span>
            </span>
          )}
          <span className="text-[12px] font-normal leading-[1.45] text-white">
            {beginnerText ?? text}
          </span>
          <span
            aria-hidden="true"
            className={`absolute ${caretVerticalClass} ${caretClass} border-[6px] border-transparent`}
          />
        </span>
      ) : (
        <span
          role="tooltip"
          className={`pointer-events-none absolute ${verticalClass} ${posClass} z-50 hidden w-max max-w-[290px] items-center rounded-full border border-[#A78BFA]/30 bg-[#1A142B]/95 px-[13px] py-[7px] text-[12px] font-medium leading-[1.25] text-white shadow-[0_12px_28px_rgba(5,3,14,0.65),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl group-hover/tip:inline-flex group-focus-within/tip:inline-flex`}
        >
          <span>{text}</span>
          <span
            aria-hidden="true"
            className={`absolute ${caretVerticalClass} ${caretClass} border-[5px] border-transparent`}
          />
        </span>
      )}
    </span>
  );
}
