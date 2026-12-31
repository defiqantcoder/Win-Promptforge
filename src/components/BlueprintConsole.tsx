import { useState, type MouseEvent } from "react";
import type { EnhanceSelectionTarget } from "../lib/diffState";
import { DEFAULT_DESIGN_MD } from "../lib/stackMeta";
import type {
  BlueprintBundle,
  BlueprintTab,
  ParseStitchZipRequest,
  ProjectContext,
  StitchZipSummary,
} from "../types/promptforge";
import { EditorContextMenu } from "./EditorContextMenu";
import { CopyIcon, RefreshIcon, SaveIcon, SparkIcon, SparkSolidIcon } from "./Icons";
import { InfoTooltip } from "./InfoTooltip";
import { StitchPanel } from "./StitchPanel";

export type FileTab = Exclude<BlueprintTab, "stitch">;

interface BlueprintConsoleProps {
  activeTab: BlueprintTab;
  blueprints: BlueprintBundle;
  previousBlueprints: BlueprintBundle | null;
  context: ProjectContext;
  stitchSummary: StitchZipSummary | null;
  stitchCustomDescription: string;
  isGenerating: boolean;
  isEnhancing: boolean;
  isEnhancingStitch: boolean;
  isFleshingOutStitch: boolean;
  isParsingZip: boolean;
  isRawMarkdown: boolean;
  isCompareMode: boolean;
  fullWidth: boolean;
  onSelectTab: (tab: BlueprintTab) => void;
  onEditMarkdown: (tab: FileTab, nextContent: string) => void;
  onRegenerate: () => void;
  onSaveAll: () => void;
  onImportStitchZip: (request: ParseStitchZipRequest) => Promise<void>;
  onChangeStitchCustomDescription: (value: string) => void;
  onEnhanceStitchPrompts: () => void;
  onFleshOutStitchDescription: () => void;
  onEnhanceSection: (target: EnhanceSelectionTarget) => void;
  onToggleRawMarkdown: () => void;
  onRevealActiveFile: () => void;
  onNotify: (message: string, kind?: "info" | "error") => void;
}

const FILE_TABS: Array<{ id: FileTab; label: string }> = [
  { id: "spec", label: "spec.md" },
  { id: "plan", label: "plan.md" },
  { id: "tasks", label: "tasks.md" },
  { id: "agents", label: "AGENTS.md" },
  { id: "prompts", label: "prompts.md" },
  { id: "design", label: "design.md" },
];

export function getMarkdownForTab(tab: FileTab, b: BlueprintBundle): string {
  switch (tab) {
    case "spec":
      return b.specMd;
    case "plan":
      return b.planMd;
    case "tasks":
      return b.tasksMd;
    case "agents":
      return b.agentsMd;
    case "prompts":
      return b.promptsMd;
    case "design":
      return b.designMd && b.designMd.trim() ? b.designMd : DEFAULT_DESIGN_MD;
  }
}

export function getFileNameForTab(tab: BlueprintTab): string {
  if (tab === "stitch") return "stitch-prompt.txt";
  return FILE_TABS.find((t) => t.id === tab)?.label ?? "spec.md";
}

function getLineClass(line: string): string {
  if (line.startsWith("# ")) return "font-bold text-dark-on-surface";
  if (line.startsWith("## ") || line.startsWith("### ")) return "font-bold text-dark-primary";
  if (
    line.includes("Windows Credential Manager") ||
    line.includes("keyring-rs") ||
    line.includes("[x]") ||
    line.includes("zero temp files")
  ) {
    return "text-mint-status";
  }
  return "text-dark-on-surface-variant";
}

export function BlueprintConsole({
  activeTab,
  blueprints,
  previousBlueprints,
  context,
  stitchSummary,
  stitchCustomDescription,
  isGenerating,
  isEnhancing,
  isEnhancingStitch,
  isFleshingOutStitch,
  isParsingZip,
  isRawMarkdown,
  isCompareMode,
  fullWidth,
  onSelectTab,
  onEditMarkdown,
  onRegenerate,
  onSaveAll,
  onImportStitchZip,
  onChangeStitchCustomDescription,
  onEnhanceStitchPrompts,
  onFleshOutStitchDescription,
  onEnhanceSection,
  onToggleRawMarkdown,
  onRevealActiveFile,
  onNotify,
}: BlueprintConsoleProps) {
  const [copied, setCopied] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    target: EnhanceSelectionTarget;
  } | null>(null);

  const shortStack =
    context.secondaryLanguage && context.secondaryLanguage !== "None"
      ? `${context.primaryLanguage.split(" ")[0]} + ${context.secondaryLanguage.split(" ")[0]}`
      : context.primaryLanguage.split(" ")[0];
  const platformDisplay =
    context.targetPlatform === "Windows" ? "Windows 11" : context.targetPlatform;

  async function handleCopy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onNotify(`Copied ${label} to clipboard.`);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      onNotify("Could not access clipboard. Check window focus and try again.", "error");
    }
  }

  const activeFileName = getFileNameForTab(activeTab);
  const activeMarkdown =
    activeTab === "stitch"
      ? [blueprints.stitchGlobalPrompt, ...blueprints.stitchScreenPrompts].join("\n\n---\n\n")
      : getMarkdownForTab(activeTab, blueprints);
  const previousMarkdown =
    activeTab !== "stitch" && previousBlueprints
      ? getMarkdownForTab(activeTab, previousBlueprints)
      : null;
  const lines = activeMarkdown.split(/\r?\n/);

  function handleEditorContextMenu(event: MouseEvent<HTMLDivElement>) {
    event.preventDefault();
    const el = event.target as HTMLElement | null;
    let target: EnhanceSelectionTarget;
    if (el instanceof HTMLTextAreaElement) {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const raw = el.value.slice(start, end);
      target =
        raw.trim().length > 0 && end > start
          ? { text: raw, range: { start, end } }
          : { text: "" };
    } else {
      const text = window.getSelection()?.toString() ?? "";
      target = { text };
    }
    setCtxMenu({ x: event.clientX, y: event.clientY, target });
  }

  return (
    <section
      aria-label="Blueprint Editor"
      className={`flex flex-col gap-gutter-md overflow-hidden bg-dark-background p-gutter-lg ${
        fullWidth ? "lg:col-span-12" : "lg:col-span-7"
      }`}
    >
      {/* Tabs + Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md border-b border-dark-outline-variant pb-gutter-sm">
        <div
          role="tablist"
          aria-label="Blueprint files"
          className="flex flex-wrap items-center gap-gutter-xs"
        >
          {FILE_TABS.map((tab, idx) => {
            const selected = activeTab === tab.id;
            const hasImportedDesign = tab.id === "design" && stitchSummary !== null;
            return (
              <InfoTooltip key={tab.id} side="bottom" text={`View ${tab.label} (Ctrl+${idx + 1})`}>
                <button
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => onSelectTab(tab.id)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-sm px-gutter-md font-mono text-mono-sm transition-colors duration-state-change ${
                    selected
                      ? "border border-dark-outline-variant bg-grape-hover text-dark-on-surface"
                      : "text-dark-on-surface-variant hover:bg-dark-surface-container-low hover:text-dark-on-surface"
                  }`}
                >
                  <span>{tab.label}</span>
                  {hasImportedDesign && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-mint-status shadow-[0_0_6px_rgba(52,211,153,0.7)]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              </InfoTooltip>
            );
          })}
          <InfoTooltip side="bottom" text="Open Stitch Studio prompt bundler & ZIP importer (Ctrl+7)">
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === "stitch"}
              onClick={() => onSelectTab("stitch")}
              className={`flex h-8 items-center gap-gutter-xs rounded-sm px-gutter-md font-label text-label-md transition-colors duration-state-change ${
                activeTab === "stitch"
                  ? "border border-dark-outline-variant bg-grape-hover text-dark-on-surface"
                  : "text-dark-primary hover:bg-dark-surface-container-low"
              }`}
            >
              <SparkIcon className="h-3.5 w-3.5" />
              <span>Stitch Studio</span>
            </button>
          </InfoTooltip>
        </div>

        <div className="flex shrink-0 items-center gap-gutter-xs">
          {activeTab !== "stitch" && (
            <InfoTooltip
              side="bottom"
              text={`Enhance ${activeFileName} with Gemini AI`}
              beginnerTitle={`AI Enhance ${activeFileName}`}
              beginnerText={`Uses Gemini to expand, tighten, and improve ${activeFileName} based on your current Project Context. You can also right-click to enhance a selected section.`}
            >
              <button
                type="button"
                disabled={isEnhancing || isGenerating}
                onClick={() => onEnhanceSection({ text: "" })}
                style={{
                  backgroundImage:
                    "linear-gradient(135deg, rgba(168, 85, 247, 0.24), rgba(124, 58, 237, 0.18))",
                }}
                className="inline-flex h-8 items-center gap-gutter-xs rounded-sm border border-[#C084FC]/[0.45] px-gutter-sm font-label text-label-sm font-semibold text-[#E9D5FF] shadow-[0_0_12px_rgba(168,85,247,0.28)] transition-all hover:brightness-115 disabled:opacity-50"
              >
                <SparkSolidIcon
                  className={`h-3.5 w-3.5 text-[#D8B4FE] ${isEnhancing ? "animate-pulse" : ""}`}
                />
                <span>{isEnhancing ? "Enhancing..." : "AI Enhance"}</span>
              </button>
            </InfoTooltip>
          )}
          <InfoTooltip side="bottom" text="Regenerate blueprint suite with current inputs">
            <button
              type="button"
              disabled={isGenerating}
              onClick={onRegenerate}
              className="inline-flex h-8 items-center gap-gutter-xs rounded-sm border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm font-label text-label-sm text-dark-on-surface-variant hover:bg-grape-hover hover:text-dark-on-surface disabled:opacity-50"
            >
              <RefreshIcon />
              <span>Regenerate</span>
            </button>
          </InfoTooltip>
          <InfoTooltip side="bottom" text={`Copy ${activeFileName} (Ctrl+Shift+C)`}>
            <button
              type="button"
              onClick={() => void handleCopy(activeMarkdown, activeFileName)}
              className="inline-flex h-8 items-center gap-gutter-xs rounded-sm border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm font-label text-label-sm text-dark-on-surface-variant hover:bg-grape-hover hover:text-dark-on-surface"
            >
              <CopyIcon />
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          </InfoTooltip>
          <InfoTooltip side="bottom" align="right" text="Export blueprint files to a local Windows folder (Ctrl+S)">
            <button
              type="button"
              onClick={onSaveAll}
              className="inline-flex h-8 items-center gap-gutter-xs rounded-sm border border-electric-violet bg-grape-hover px-gutter-md font-label text-label-sm text-dark-on-surface transition-colors hover:bg-electric-violet hover:text-dark-background"
            >
              <SaveIcon />
              <span>Export / Save</span>
            </button>
          </InfoTooltip>
        </div>
      </div>

      {/* Active Panel */}
      {activeTab !== "stitch" ? (
        <div
          role="tabpanel"
          onContextMenu={handleEditorContextMenu}
          className="flex flex-1 flex-col gap-gutter-md overflow-hidden rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest p-gutter-lg"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-sm">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span className="font-mono text-mono-sm text-dark-primary">{activeFileName}</span>
              <span className="rounded-full bg-dark-surface-container px-gutter-sm py-gutter-xs font-label text-label-sm text-mint-status">
                Synced • {lines.length} lines
              </span>
              {activeTab === "design" && stitchSummary && (
                <span className="rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-gutter-sm py-gutter-xs font-mono text-[11px] text-mint-status">
                  {stitchSummary.zipName} • {stitchSummary.screens.length} screens
                </span>
              )}
              {isRawMarkdown && (
                <span className="rounded-full border border-electric-violet/40 bg-grape-hover px-gutter-sm py-gutter-xs font-label text-label-sm text-dark-primary">
                  Raw Markdown
                </span>
              )}
              {isCompareMode && (
                <span className="rounded-full border border-amber-warning/40 bg-amber-warning/10 px-gutter-sm py-gutter-xs font-label text-label-sm text-amber-warning">
                  Compare View
                </span>
              )}
            </div>
            <span className="font-mono text-mono-sm text-dark-outline">
              Target: {platformDisplay} • {shortStack}
            </span>
          </div>

          {isCompareMode && previousMarkdown !== null ? (
            <div className="grid min-h-0 flex-1 grid-cols-1 gap-gutter-md overflow-hidden md:grid-cols-2">
              <div className="flex min-h-0 flex-col gap-gutter-xs overflow-hidden rounded-sm border border-dark-outline-variant bg-dark-surface p-gutter-md">
                <span className="font-mono text-mono-sm text-amber-warning">Previous Version</span>
                <pre className="flex-1 overflow-auto whitespace-pre-wrap break-words font-mono text-mono-sm leading-relaxed text-dark-on-surface-variant">
                  {previousMarkdown}
                </pre>
              </div>
              <div className="flex min-h-0 flex-col gap-gutter-xs overflow-hidden rounded-sm border border-mint-status/40 bg-dark-surface p-gutter-md">
                <span className="font-mono text-mono-sm text-mint-status">Current Version</span>
                <pre className="flex-1 overflow-auto whitespace-pre-wrap break-words font-mono text-mono-sm leading-relaxed text-dark-on-surface">
                  {activeMarkdown}
                </pre>
              </div>
            </div>
          ) : isRawMarkdown ? (
            <textarea
              aria-label={`Raw Markdown editor for ${activeFileName}`}
              value={activeMarkdown}
              onChange={(e) => onEditMarkdown(activeTab, e.target.value)}
              spellCheck={false}
              className="flex-1 resize-none rounded-sm border border-dark-outline-variant/60 bg-dark-surface p-gutter-md font-mono text-mono-sm leading-relaxed text-dark-on-surface focus:border-electric-violet focus:outline-none"
            />
          ) : (
            <div className="flex flex-1 flex-col gap-gutter-sm overflow-y-auto pr-gutter-xs font-mono text-mono-sm leading-relaxed">
              {lines.map((line, idx) => (
                <div key={`${activeTab}-${idx}`} className="flex gap-gutter-md">
                  <span className="w-6 shrink-0 select-none text-right text-dark-outline">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span className={`min-w-0 flex-1 whitespace-pre-wrap break-words ${getLineClass(line)}`}>
                    {line || " "}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <StitchPanel
          context={context}
          globalPrompt={blueprints.stitchGlobalPrompt}
          screenPrompts={blueprints.stitchScreenPrompts}
          customDescription={stitchCustomDescription}
          importSummary={stitchSummary}
          isParsingZip={isParsingZip}
          isEnhancingPrompts={isEnhancingStitch}
          isFleshingOutDescription={isFleshingOutStitch}
          onChangeCustomDescription={onChangeStitchCustomDescription}
          onEnhancePrompts={onEnhanceStitchPrompts}
          onFleshOutCustomDescription={onFleshOutStitchDescription}
          onImportZip={onImportStitchZip}
          onOpenDesignTab={() => onSelectTab("design")}
          onOpenTasksTab={() => onSelectTab("tasks")}
          onNotify={onNotify}
        />
      )}

      {ctxMenu && activeTab !== "stitch" && (
        <EditorContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          hasSelection={ctxMenu.target.text.trim().length > 0}
          isRawMarkdown={isRawMarkdown}
          isEnhancing={isEnhancing}
          onClose={() => setCtxMenu(null)}
          onCopySelection={() => {
            if (ctxMenu.target.text.trim()) {
              void handleCopy(ctxMenu.target.text, "selection");
            }
          }}
          onCopyEntireFile={() => void handleCopy(activeMarkdown, activeFileName)}
          onEnhanceWithAi={() => onEnhanceSection(ctxMenu.target)}
          onToggleRawMarkdown={onToggleRawMarkdown}
          onRevealInExplorer={onRevealActiveFile}
        />
      )}

      {/* Bottom Status Bar */}
      <footer className="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-dark-outline-variant pt-gutter-xs text-body-sm text-dark-outline">
        <span className="font-mono text-mono-sm">
          {platformDisplay} • {shortStack} • {context.complexityTier} Tier
          {stitchSummary ? ` • ${stitchSummary.screens.length} Stitch screens synced` : ""}
        </span>
        <span className="font-mono text-mono-sm">
          Right-Click Editor Menu • Ctrl+I Import Stitch ZIP • Ctrl+S Save
        </span>
      </footer>
    </section>
  );
}
