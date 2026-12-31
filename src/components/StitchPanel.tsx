import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  isTauriRuntime,
  onWindowDragDrop,
  pickStitchZipFile,
  uint8ArrayToBase64,
} from "../lib/tauri";
import type {
  ParseStitchZipRequest,
  ProjectContext,
  StitchZipSummary,
} from "../types/promptforge";
import {
  ArchiveFileIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  CopyIcon,
  ShieldCheckIcon,
  SparkSolidIcon,
  UploadArrowIcon,
} from "./Icons";
import { InfoTooltip } from "./InfoTooltip";

interface StitchPanelProps {
  context: ProjectContext;
  globalPrompt: string;
  screenPrompts: string[];
  customDescription: string;
  importSummary: StitchZipSummary | null;
  isParsingZip: boolean;
  isEnhancingPrompts: boolean;
  isFleshingOutDescription: boolean;
  onChangeCustomDescription: (value: string) => void;
  onEnhancePrompts: () => void;
  onFleshOutCustomDescription: () => void;
  onImportZip: (request: ParseStitchZipRequest) => Promise<void>;
  onOpenDesignTab: () => void;
  onOpenTasksTab: () => void;
  onNotify: (message: string, kind?: "info" | "error") => void;
}

function splitPromptRow(raw: string, index: number): { title: string; body: string } {
  const trimmed = raw.trim();
  const emSplit = trimmed.indexOf(" — ");
  if (emSplit > 0 && emSplit <= 72) {
    return {
      title: trimmed.slice(0, emSplit).trim(),
      body: trimmed.slice(emSplit + 3).trim(),
    };
  }
  const colonSplit = trimmed.indexOf(": ");
  if (colonSplit > 0 && colonSplit <= 64) {
    return {
      title: trimmed.slice(0, colonSplit).trim(),
      body: trimmed.slice(colonSplit + 2).trim(),
    };
  }
  return {
    title: `Screen ${String(index + 1).padStart(2, "0")} Prompt`,
    body: trimmed,
  };
}

export function StitchPanel({
  context,
  globalPrompt,
  screenPrompts,
  customDescription,
  importSummary,
  isParsingZip,
  isEnhancingPrompts,
  isFleshingOutDescription,
  onChangeCustomDescription,
  onEnhancePrompts,
  onFleshOutCustomDescription,
  onImportZip,
  onOpenDesignTab,
  onOpenTasksTab,
  onNotify,
}: StitchPanelProps) {
  const [openRows, setOpenRows] = useState<Record<number, boolean>>({ 0: true });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sequenceCopied, setSequenceCopied] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    onWindowDragDrop({
      onHover: (hovering) => setIsDragOver(hovering),
      onDropZipPath: (zipPath) => {
        const parts = zipPath.split(/[\\/]/);
        const fileName = parts[parts.length - 1] || "stitch-export.zip";
        void onImportZip({ zipPath, fileName });
      },
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, [onImportZip]);

  async function copyWithFeedback(text: string, id: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onNotify(`Copied ${label} to clipboard.`);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1300);
    } catch {
      onNotify("Could not access clipboard. Check window focus and try again.", "error");
    }
  }

  async function handleCopySequence() {
    const total = 1 + screenPrompts.length;
    const combined = [globalPrompt, ...screenPrompts].join("\n\n---\n\n");
    try {
      await navigator.clipboard.writeText(combined);
      setSequenceCopied(true);
      onNotify(`Copied sequence (${total} Stitch prompts) to clipboard.`);
      window.setTimeout(() => setSequenceCopied(false), 1500);
    } catch {
      onNotify("Could not access clipboard. Check window focus and try again.", "error");
    }
  }

  async function ingestBrowserFile(file: File) {
    if (!file.name.toLowerCase().endsWith(".zip")) {
      onNotify("Please drop a valid .zip export archive from Google Stitch.", "error");
      return;
    }
    if (file.size > 64 * 1024 * 1024) {
      onNotify("Stitch .zip archive exceeds the 64 MB in-memory limit.", "error");
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      const zipBase64 = uint8ArrayToBase64(new Uint8Array(buffer));
      await onImportZip({ zipBase64, fileName: file.name });
    } catch {
      onNotify("Failed reading the dropped .zip archive in memory.", "error");
    }
  }

  async function handleBrowseZip() {
    if (isParsingZip) return;
    if (isTauriRuntime()) {
      try {
        const zipPath = await pickStitchZipFile();
        if (!zipPath) return;
        const parts = zipPath.split(/[\\/]/);
        const fileName = parts[parts.length - 1] || "stitch-export.zip";
        await onImportZip({ zipPath, fileName });
      } catch (err) {
        onNotify(
          typeof err === "string" ? err : "Could not open the Stitch .zip dialog.",
          "error"
        );
      }
    } else {
      fileInputRef.current?.click();
    }
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) {
      void ingestBrowserFile(file);
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragOver) setIsDragOver(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragOver(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void ingestBrowserFile(file);
    }
  }

  const totalSequenceCount = 1 + screenPrompts.length;

  return (
    <div
      role="tabpanel"
      aria-label="Stitch Studio Pipeline and ZIP Importer"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 75% 36% at 50% 0%, rgba(168, 85, 247, 0.14), transparent 70%), radial-gradient(ellipse 50% 30% at 85% 95%, rgba(52, 211, 153, 0.05), transparent 70%)",
      }}
      className="flex flex-1 flex-col gap-5 overflow-y-auto rounded-[12px] border border-[#A78BFA]/20 bg-dark-surface-container-lowest p-5"
    >
      {/* Top Section: Prompt Bundler */}
      <div className="flex flex-col gap-[11px]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-headline text-[13.5px] font-semibold tracking-[-0.01em] text-[#F5F2FF]">
                Prompt Bundler
              </h2>
              <span className="rounded-full border border-[#A78BFA]/20 bg-[#A78BFA]/10 px-[9px] py-[2px] text-[11px] font-medium text-[#C4B5FD]">
                Pipeline &amp; Importer
              </span>
              <span className="rounded-full border border-[#10B981]/25 bg-[#10B981]/10 px-[8px] py-[2px] font-mono text-[10.5px] font-medium text-mint-status">
                {screenPrompts.length} screens &amp; menus
              </span>
            </div>
            <p className="text-[11.5px] text-[#8479A6]">
              Copy global tokens and sequential screen &amp; menu prompts into Stitch
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <InfoTooltip
              align="right"
              text={`AI Enhance all Stitch prompts for ${context.appName || "your app"} (${context.targetPlatform}, ${context.complexityTier})`}
              beginnerTitle="AI Enhance Stitch Prompts"
              beginnerText="Uses Gemini to flesh out your Global Token Prompt and generate detailed UI prompts for every screen, navigation menu, modal, and dialog your app needs—incorporating any custom direction below."
            >
              <button
                type="button"
                disabled={isEnhancingPrompts || isFleshingOutDescription}
                onClick={onEnhancePrompts}
                style={{
                  backgroundImage:
                    "linear-gradient(135deg, rgba(168, 85, 247, 0.24), rgba(124, 58, 237, 0.18))",
                }}
                className="inline-flex h-8 items-center gap-[6px] rounded-[8px] border border-[#C084FC]/[0.45] px-[12px] text-[12px] font-semibold text-[#E9D5FF] shadow-[0_0_16px_rgba(168,85,247,0.32),inset_0_1px_0_rgba(255,255,255,0.16)] transition-all duration-150 hover:brightness-115 active:translate-y-px disabled:opacity-50"
              >
                <SparkSolidIcon
                  className={`h-[13px] w-[13px] text-[#D8B4FE] ${
                    isEnhancingPrompts ? "animate-pulse" : ""
                  }`}
                />
                <span>{isEnhancingPrompts ? "Enhancing..." : "AI Enhance"}</span>
              </button>
            </InfoTooltip>

            <InfoTooltip
              align="right"
              text="Copy Global Aesthetic Token Prompt + all screen & menu prompts in order."
              beginnerTitle="Copy Full Stitch Sequence"
              beginnerText="Copies your Global Aesthetic Token Prompt followed by every per-screen and per-menu prompt so you can paste them into Google Stitch."
            >
              <button
                type="button"
                onClick={() => void handleCopySequence()}
                style={{
                  backgroundImage: "linear-gradient(135deg, #9333EA 0%, #7C3AED 100%)",
                }}
                className="inline-flex h-8 items-center gap-[7px] rounded-[8px] border border-[#D8B4FE]/[0.42] px-[14px] text-[12px] font-semibold text-white shadow-[0_4px_16px_rgba(147,51,234,0.38),inset_0_1px_0_rgba(255,255,255,0.22)] transition-all duration-150 hover:brightness-110 active:translate-y-px"
              >
                <CopyIcon className="h-[13px] w-[13px]" />
                <span>
                  {sequenceCopied
                    ? `Copied Sequence (${totalSequenceCount} Prompts)`
                    : "Copy All Prompts in Sequence"}
                </span>
              </button>
            </InfoTooltip>
          </div>
        </div>

        {/* Optional User-Created Stitch Description + AI Flesh Out */}
        <div className="flex flex-col gap-2 rounded-[10px] border border-[#A78BFA]/20 bg-[#191230]/[0.58] px-[14px] py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label
                htmlFor="stitch-custom-description"
                className="text-[12px] font-semibold text-[#EDE9FE]"
              >
                Custom Stitch Direction
              </label>
              <span className="rounded-full border border-[#A78BFA]/20 bg-white/[0.04] px-2 py-px text-[10px] font-medium text-[#A99EC9]">
                Optional
              </span>
            </div>

            <div className="flex items-center gap-2">
              {customDescription.trim().length > 0 && (
                <InfoTooltip text="Clear custom Stitch direction">
                  <button
                    type="button"
                    onClick={() => onChangeCustomDescription("")}
                    className="text-[11px] font-medium text-[#8479A6] transition-colors hover:text-[#DDD6FE]"
                  >
                    Clear
                  </button>
                </InfoTooltip>
              )}

              <InfoTooltip
                align="right"
                text="Expand your notes (or draft from app context) using Gemini AI"
                beginnerTitle="AI Flesh Out Direction"
                beginnerText="Turns rough UI ideas into a structured Stitch design brief covering layout, navigation menus, key screens, and visual density. Then click AI Enhance to regenerate all screen prompts from it."
              >
                <button
                  type="button"
                  disabled={isFleshingOutDescription || isEnhancingPrompts}
                  onClick={onFleshOutCustomDescription}
                  className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-[#C084FC]/40 bg-[#A855F7]/[0.18] px-2.5 text-[11px] font-semibold text-[#E9D5FF] transition-all hover:bg-[#A855F7]/30 hover:text-white disabled:opacity-50"
                >
                  <SparkSolidIcon
                    className={`h-3 w-3 ${isFleshingOutDescription ? "animate-pulse" : ""}`}
                  />
                  <span>
                    {isFleshingOutDescription ? "Fleshing Out..." : "AI Flesh Out"}
                  </span>
                </button>
              </InfoTooltip>
            </div>
          </div>

          <textarea
            id="stitch-custom-description"
            rows={3}
            value={customDescription}
            onChange={(e) => onChangeCustomDescription(e.target.value)}
            placeholder="Optional: describe extra screens, menus, layout style, or UI details you want included (or click AI Flesh Out to draft one from your app idea)..."
            spellCheck={false}
            className="w-full resize-y rounded-[8px] border border-[#A78BFA]/20 bg-[#0A0714]/[0.55] px-3 py-2 text-[12px] leading-[1.48] text-[#DDD6FE] placeholder:text-[#7C729B] focus:border-[#A855F7]/55 focus:outline-none"
          />
        </div>

        {/* Global Aesthetic Token Prompt Card */}
        <article className="flex items-start justify-between gap-3 rounded-[10px] border border-[#A855F7]/[0.28] bg-[#1E1636]/[0.62] px-[14px] py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center gap-[6px] text-[11.5px] font-semibold text-[#DDD6FE]">
              <ClockIcon className="h-3 w-3 shrink-0" />
              <span>Global Aesthetic Token Prompt</span>
            </div>
            <p className="whitespace-pre-wrap break-words font-mono text-[11px] leading-[1.45] text-[#C5BBE0]">
              {globalPrompt}
            </p>
          </div>

          <InfoTooltip
            align="right"
            text="Copy Global Token Prompt"
            beginnerTitle="Global Design Tokens"
            beginnerText="Paste this first in Google Stitch to lock in the #0F0C1B Purple Glass colors, borders, and font stack across all screens."
          >
            <button
              type="button"
              aria-label="Copy Global Token Prompt"
              onClick={() =>
                void copyWithFeedback(globalPrompt, "global-token", "Global Token Prompt")
              }
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border transition-colors duration-state-change ${
                copiedId === "global-token"
                  ? "border-[#10B981]/30 bg-[#10B981]/12 text-mint-status"
                  : "border-[#A78BFA]/20 bg-white/[0.04] text-[#C5BBE0] hover:border-[#C4B5FD]/[0.36] hover:bg-grape-hover hover:text-white"
              }`}
            >
              {copiedId === "global-token" ? (
                <CheckIcon className="h-3 w-3" />
              ) : (
                <CopyIcon className="h-[13px] w-[13px]" />
              )}
            </button>
          </InfoTooltip>
        </article>

        {/* Expandable Per-Screen Prompt Rows */}
        <div className="overflow-hidden rounded-[10px] border border-[#A78BFA]/[0.15] bg-[#0A0714]/[0.45]">
          {screenPrompts.map((promptText, idx) => {
            const isOpen = Boolean(openRows[idx]);
            const { title, body } = splitPromptRow(promptText, idx);
            const rowKey = `screen-${idx}`;
            const isRowCopied = copiedId === rowKey;

            return (
              <div
                key={rowKey}
                className="border-b border-[#A78BFA]/10 last:border-b-0"
              >
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpenRows((prev) => ({ ...prev, [idx]: !prev[idx] }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setOpenRows((prev) => ({ ...prev, [idx]: !prev[idx] }));
                    }
                  }}
                  className="flex cursor-pointer items-center justify-between gap-2.5 px-3 py-[9px] transition-colors duration-state-change hover:bg-[#2D214A]/[0.45]"
                >
                  <div className="flex min-w-0 items-center gap-[9px]">
                    <ChevronRightIcon
                      className={`h-3 w-3 shrink-0 transition-transform duration-150 ${
                        isOpen ? "rotate-90 text-[#C4B5FD]" : "text-[#8479A6]"
                      }`}
                    />
                    <span className="rounded-[4px] bg-[#A78BFA]/[0.14] px-[6px] py-px font-mono text-[10.5px] font-semibold text-[#C4B5FD]">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="break-words text-[12.5px] font-medium text-[#F5F2FF]">
                      {title}
                    </span>
                  </div>

                  <div onClick={(e) => e.stopPropagation()}>
                    <InfoTooltip
                      align="right"
                      text={`Copy Screen ${String(idx + 1).padStart(2, "0")} prompt`}
                    >
                      <button
                        type="button"
                        aria-label={`Copy ${title}`}
                        onClick={() =>
                          void copyWithFeedback(promptText, rowKey, `${title} prompt`)
                        }
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border transition-colors duration-state-change ${
                          isRowCopied
                            ? "border-[#10B981]/30 bg-[#10B981]/12 text-mint-status"
                            : "border-[#A78BFA]/20 bg-white/[0.04] text-[#C5BBE0] hover:border-[#C4B5FD]/[0.36] hover:bg-grape-hover hover:text-white"
                        }`}
                      >
                        {isRowCopied ? (
                          <CheckIcon className="h-3 w-3" />
                        ) : (
                          <CopyIcon className="h-[13px] w-[13px]" />
                        )}
                      </button>
                    </InfoTooltip>
                  </div>
                </div>

                {isOpen && (
                  <div className="whitespace-pre-wrap break-words pb-[11px] pl-[33px] pr-3 font-mono text-[11px] leading-[1.48] text-[#C5BBE0]">
                    {body}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="h-px bg-[#A78BFA]/[0.12]" role="separator" />

      {/* Bottom Section: ZIP to design.md Importer */}
      <div className="flex flex-col gap-[11px]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-headline text-[13.5px] font-semibold tracking-[-0.01em] text-[#F5F2FF]">
              ZIP to design.md Importer
            </h2>
            <p className="text-[11.5px] text-[#8479A6]">
              Extract design tokens, typography, and screen manifests directly from Stitch exports
            </p>
          </div>

          {importSummary && (
            <InfoTooltip
              align="right"
              text="Jump to generated design.md tab"
              beginnerTitle="Inspect Generated design.md"
              beginnerText="Opens the design.md tab in the Blueprint Console to inspect or edit all extracted colors, fonts, radii, spacing, and screens."
            >
              <button
                type="button"
                onClick={onOpenDesignTab}
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[#A78BFA]/30 bg-grape-hover px-3 font-mono text-[11px] text-[#DDD6FE] transition-colors hover:border-electric-violet hover:text-white"
              >
                <span>Open design.md →</span>
              </button>
            </InfoTooltip>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".zip,application/zip"
          onChange={handleFileInputChange}
          className="hidden"
        />

        {/* Drag-and-Drop Zone */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          style={{
            backgroundImage:
              "radial-gradient(ellipse 60% 70% at 50% 50%, rgba(168, 85, 247, 0.09), transparent 75%)",
          }}
          className={`flex flex-col items-center gap-2.5 rounded-[12px] border-[1.5px] border-dashed px-[18px] py-5 text-center transition-all duration-150 ${
            isDragOver
              ? "border-[#C084FC] bg-[#21173E]/85 shadow-[0_0_24px_rgba(168,85,247,0.28)]"
              : "border-[#A855F7]/[0.45] bg-[#0C0918]/[0.62] hover:border-[#C084FC]/[0.72] hover:bg-[#18112E]/[0.72]"
          }`}
        >
          <div
            className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#C4B5FD]/[0.28] bg-[#A855F7]/[0.16] text-[#DDD6FE]"
            aria-hidden="true"
          >
            <UploadArrowIcon className={isParsingZip ? "animate-bounce" : ""} />
          </div>

          <div className="text-[13px] font-semibold text-[#F5F2FF]">
            {isParsingZip
              ? "Parsing Stitch .zip archive in memory..."
              : isDragOver
                ? "Release to extract design.md tokens in memory"
                : "Drop completed Stitch .zip export here"}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <InfoTooltip
              text="Choose a local Stitch .zip file to parse in Rust memory"
              beginnerTitle="In-Memory Stitch Importer"
              beginnerText="Reads your Stitch .zip directly inside Rust using the zip crate—no temporary folders are ever extracted to your hard drive."
            >
              <button
                type="button"
                disabled={isParsingZip}
                onClick={() => void handleBrowseZip()}
                className="h-[30px] rounded-[7px] border border-[#A78BFA]/30 bg-grape-hover px-[13px] text-[12px] font-medium text-[#F5F2FF] transition-colors hover:border-[#C4B5FD]/[0.45] hover:bg-[#3B2B61] disabled:opacity-50"
              >
                {isParsingZip ? "Parsing..." : "Browse ZIP..."}
              </button>
            </InfoTooltip>

            <span className="inline-flex items-center gap-[5px] text-[11.5px] font-medium text-mint-status">
              <ShieldCheckIcon />
              <span>Parsed in memory — zero temp files</span>
            </span>
          </div>
        </div>

        {/* Completed State Preview Card */}
        {importSummary && (
          <div className="flex flex-col gap-3 rounded-[11px] border border-[#A78BFA]/20 bg-[#1E1636]/[0.62] px-[15px] py-[13px]">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-[7px] font-mono text-[12px] font-semibold text-[#F5F2FF]">
                <ArchiveFileIcon className="h-[14px] w-[14px] shrink-0 text-[#C4B5FD]" />
                <span>{importSummary.zipName}</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <InfoTooltip
                  align="right"
                  text="Click to inspect synced checklist in tasks.md"
                >
                  <button
                    type="button"
                    onClick={onOpenTasksTab}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#10B981]/12 px-2.5 py-[3px] text-[11px] font-semibold text-mint-status transition-colors hover:bg-[#10B981]/20"
                  >
                    <CheckIcon className="h-[11px] w-[11px]" />
                    <span>
                      {importSummary.screens.length}{" "}
                      {importSummary.screens.length === 1 ? "screen" : "screens"} detected →
                      synced to tasks.md &amp; design.md
                    </span>
                  </button>
                </InfoTooltip>
              </div>
            </div>

            {/* Swatches + Font Stack */}
            <div className="grid grid-cols-1 gap-3.5 border-t border-[#A78BFA]/[0.12] pt-2.5 md:grid-cols-[1.2fr_1fr]">
              <div>
                <div className="mb-[7px] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#8479A6]">
                  Extracted Hex Swatches
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {importSummary.hexColors.slice(0, 8).map((swatch) => (
                    <InfoTooltip
                      key={swatch.hex}
                      text={
                        swatch.tokenName
                          ? `${swatch.tokenName} (${swatch.hex}) — click to copy`
                          : `Click to copy ${swatch.hex}`
                      }
                    >
                      <button
                        type="button"
                        onClick={() =>
                          void copyWithFeedback(swatch.hex, `hex-${swatch.hex}`, swatch.hex)
                        }
                        className="inline-flex items-center gap-[5px] rounded-[6px] border border-[#A78BFA]/[0.16] bg-[#0A0714]/[0.55] py-[3px] pl-1 pr-[7px] font-mono text-[10.5px] text-[#C5BBE0] transition-colors hover:border-[#C4B5FD]/40 hover:text-white"
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-[3.5px] border border-white/[0.22]"
                          style={{ backgroundColor: swatch.hex }}
                          aria-hidden="true"
                        />
                        <span>{swatch.hex}</span>
                      </button>
                    </InfoTooltip>
                  ))}
                  {importSummary.hexColors.length > 8 && (
                    <span className="font-mono text-[10.5px] text-[#8479A6]">
                      +{importSummary.hexColors.length - 8} more in design.md
                    </span>
                  )}
                </div>
              </div>

              <div>
                <div className="mb-[7px] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#8479A6]">
                  Detected Font Stack
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(importSummary.fonts.length > 0
                    ? importSummary.fonts.slice(0, 6)
                    : ["System UI"]
                  ).map((font) => (
                    <span
                      key={font}
                      className="rounded-[6px] border border-[#A78BFA]/20 bg-[#A78BFA]/[0.11] px-2 py-[3px] text-[11px] text-[#DDD6FE]"
                    >
                      {font}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Radii / Spacing & Detected Screen Manifest */}
            <div className="grid grid-cols-1 gap-3.5 border-t border-[#A78BFA]/[0.12] pt-2.5 md:grid-cols-[1.2fr_1fr]">
              <div>
                <div className="mb-[7px] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#8479A6]">
                  Detected Screen Manifest
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {importSummary.screens.slice(0, 6).map((screen, idx) => (
                    <span
                      key={screen.htmlPath}
                      title={screen.htmlPath}
                      className="inline-flex items-center gap-1 rounded-[6px] border border-[#A78BFA]/[0.16] bg-[#0A0714]/55 px-2 py-[3px] text-[11px] text-[#C5BBE0]"
                    >
                      <span className="font-mono text-[10px] text-[#C4B5FD]">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="max-w-[170px] truncate">{screen.title}</span>
                    </span>
                  ))}
                  {importSummary.screens.length > 6 && (
                    <button
                      type="button"
                      onClick={onOpenDesignTab}
                      className="font-mono text-[10.5px] text-[#C4B5FD] underline hover:text-white"
                    >
                      +{importSummary.screens.length - 6} more →
                    </button>
                  )}
                </div>
              </div>

              <div>
                <div className="mb-[7px] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#8479A6]">
                  Radii &amp; Spacing Scale
                </div>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] text-[#C5BBE0]">
                  {importSummary.radii.slice(0, 4).map((r) => (
                    <span
                      key={`r-${r}`}
                      className="rounded-[5px] border border-[#A78BFA]/[0.16] bg-[#0A0714]/55 px-1.5 py-0.5"
                    >
                      r:{r}
                    </span>
                  ))}
                  {importSummary.spacing.slice(0, 4).map((s) => (
                    <span
                      key={`s-${s}`}
                      className="rounded-[5px] border border-[#10B981]/[0.22] bg-[#10B981]/[0.08] px-1.5 py-0.5 text-mint-status"
                    >
                      sp:{s}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
