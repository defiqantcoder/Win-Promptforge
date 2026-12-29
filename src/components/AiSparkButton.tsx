import type { ProjectContext } from "../types/promptforge";
import { SparkSolidIcon } from "./Icons";
import { useTooltipMode } from "./TooltipContext";

interface AiSparkButtonProps {
  context: ProjectContext;
  fieldLabel: string;
  loading?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export function AiSparkButton({
  context,
  fieldLabel,
  loading = false,
  disabled = false,
  onClick,
}: AiSparkButtonProps) {
  const { mode } = useTooltipMode();
  const shortPrimary = context.primaryLanguage.split(" ")[0];

  return (
    <div className="group/spark relative inline-flex">
      {/* Floating Context Badge Tooltip */}
      <div
        role="tooltip"
        className="pointer-events-none absolute bottom-[calc(100%+10px)] -right-1 z-50 hidden items-center gap-[5px] whitespace-nowrap rounded-[8px] border border-[#C4B5FD]/[0.26] bg-[#18112E]/95 px-[11px] py-[6px] text-[11px] text-[#DDD6FE] shadow-[0_10px_26px_rgba(5,3,14,0.65),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl group-hover/spark:flex group-focus-within/spark:flex"
      >
        <span>
          Uses: <strong className="font-semibold text-white">App Name</strong> +{" "}
          <strong className="font-semibold text-white">Target OS ({context.targetPlatform})</strong>{" "}
          + <strong className="font-semibold text-white">Primary ({shortPrimary})</strong>
          {mode === "beginner" && (
            <>
              {" "}
              + <strong className="font-semibold text-white">{context.complexityTier}</strong>
            </>
          )}
        </span>
        <span
          aria-hidden="true"
          className="absolute right-[14px] top-full border-[5px] border-transparent border-t-[#C4B5FD]/[0.26]"
        />
      </div>

      <button
        type="button"
        disabled={disabled || loading}
        onClick={onClick}
        aria-label={`AI Auto-Fill ${fieldLabel}`}
        style={{
          backgroundImage:
            "linear-gradient(135deg, rgba(168, 85, 247, 0.28), rgba(124, 58, 237, 0.22))",
        }}
        className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] border border-[#C084FC]/[0.48] text-[#E9D5FF] shadow-[0_0_16px_rgba(168,85,247,0.42),inset_0_1px_0_rgba(255,255,255,0.18)] transition-all duration-150 hover:shadow-[0_0_22px_rgba(168,85,247,0.62),inset_0_1px_0_rgba(255,255,255,0.24)] hover:brightness-115 active:scale-95 disabled:opacity-50"
      >
        <SparkSolidIcon
          className={`h-[14px] w-[14px] drop-shadow-[0_0_6px_rgba(216,180,254,0.65)] ${
            loading ? "animate-pulse" : ""
          }`}
        />
      </button>
    </div>
  );
}
