import type { ReactNode } from "react";
import { PLATFORM_DELTAS, PLATFORM_LIST } from "../lib/stackMeta";
import type { TargetPlatform } from "../types/promptforge";
import {
  GlobeSimpleIcon,
  MobilePhoneIcon,
  SparkSolidIcon,
  UbuntuCircleIcon,
  WindowsFourPaneIcon,
} from "./Icons";
import { useTooltipMode } from "./TooltipContext";

interface TargetPlatformSwitcherProps {
  value: TargetPlatform;
  onChange: (platform: TargetPlatform) => void;
}

const PLATFORM_ICON: Record<TargetPlatform, ReactNode> = {
  Android: <MobilePhoneIcon />,
  "Web App": <GlobeSimpleIcon />,
  Windows: <WindowsFourPaneIcon />,
  Ubuntu: <UbuntuCircleIcon />,
};

export function TargetPlatformSwitcher({ value, onChange }: TargetPlatformSwitcherProps) {
  const { mode } = useTooltipMode();

  return (
    <div className="flex flex-col gap-[10px]">
      <span className="text-[12px] font-semibold tracking-[0.01em] text-[#C5BBE0]">
        Target Platform
      </span>

      <div
        role="radiogroup"
        aria-label="Target Platform"
        className="relative grid grid-cols-4 gap-[5px] rounded-[12px] border border-[#A78BFA]/[0.22] bg-[#0C0918]/85 p-[5px] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
      >
        {PLATFORM_LIST.map((platform, idx) => {
          const active = value === platform;
          const meta = PLATFORM_DELTAS[platform];
          const popoverAlign =
            idx === 0
              ? "left-0"
              : idx === PLATFORM_LIST.length - 1
                ? "right-0"
                : "left-1/2 -translate-x-1/2";
          const caretAlign =
            idx === 0
              ? "left-8"
              : idx === PLATFORM_LIST.length - 1
                ? "right-8"
                : "left-1/2 -translate-x-1/2";

          return (
            <div key={platform} className="group/seg relative flex flex-col">
              {/* Soft Hover Popover Card */}
              <div
                role="tooltip"
                className={`pointer-events-none absolute bottom-[calc(100%+12px)] ${popoverAlign} z-40 hidden w-[266px] rounded-[10px] border border-[#C4B5FD]/[0.26] bg-[#18112E]/95 px-3 py-[10px] text-left shadow-[0_14px_32px_rgba(5,3,14,0.68),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl group-hover/seg:block group-focus-within/seg:block`}
              >
                <div className="mb-[3px] flex items-center gap-[6px] text-[11px] font-semibold text-[#DDD6FE]">
                  <span
                    className="h-[6px] w-[6px] shrink-0 rounded-full bg-[#A855F7] shadow-[0_0_6px_rgba(168,85,247,0.7)]"
                    aria-hidden="true"
                  />
                  <span>{meta.title}</span>
                </div>
                <div className="text-[11.5px] leading-[1.35] text-[#C5BBE0]">{meta.deltas}</div>
                {mode === "beginner" && (
                  <div className="mt-1.5 border-t border-white/[0.08] pt-1.5 text-[11px] leading-[1.35] text-[#B4ABD0]">
                    {meta.beginnerNote}
                  </div>
                )}
                <span
                  aria-hidden="true"
                  className={`absolute top-full ${caretAlign} border-[6px] border-transparent border-t-[#C4B5FD]/[0.26]`}
                />
              </div>

              <button
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange(platform)}
                style={
                  active
                    ? { backgroundImage: "linear-gradient(135deg, #9333EA 0%, #7C3AED 100%)" }
                    : undefined
                }
                className={`inline-flex h-[38px] items-center justify-center gap-2 rounded-[8px] border px-2 text-[12.5px] transition-all duration-150 ${
                  active
                    ? "border-[#D8B4FE]/[0.45] font-semibold text-white shadow-[0_4px_18px_rgba(168,85,247,0.44),inset_0_1px_0_rgba(255,255,255,0.24)]"
                    : "border-transparent font-medium text-[#C5BBE0] hover:border-[#A78BFA]/[0.22] hover:bg-[#2D214A]/[0.72] hover:text-[#F5F2FF]"
                }`}
              >
                <span className="shrink-0">{PLATFORM_ICON[platform]}</span>
                <span className="truncate">{platform}</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Slim Mint-Tinted Micro-Hint */}
      <div className="flex justify-center">
        <div className="inline-flex items-center gap-[6px] rounded-full border border-[#10B981]/[0.22] bg-[#10B981]/[0.09] px-[11px] py-1 text-[11px] font-medium tracking-[0.005em] text-mint-status">
          <SparkSolidIcon className="h-3 w-3 shrink-0" />
          <span>Auto-adapts storage, IPC, auth &amp; packaging rules</span>
        </div>
      </div>
    </div>
  );
}
