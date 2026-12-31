import { useEffect, useRef, useState } from "react";
import {
  closeWindow,
  isWindowMaximized,
  minimizeWindow,
  onWindowResized,
  toggleMaximizeWindow,
} from "../lib/tauri";
import type { AiProvider, SavedProjectDraft } from "../types/promptforge";
import {
  ArchiveFileIcon,
  BrandSparkIcon,
  ChevronRightIcon,
  ClockIcon,
  CloseIcon,
  CodeIcon,
  CompareIcon,
  CopyIcon,
  DownloadIcon,
  ExitIcon,
  FolderIcon,
  InfoIcon,
  LinesIcon,
  MaximizeIcon,
  MinimizeIcon,
  PlusIcon,
  RedoIcon,
  RefreshIcon,
  RestoreIcon,
  SaveIcon,
  SettingsIcon,
  SparkIcon,
  UndoIcon,
} from "./Icons";

type MenuId = "file" | "edit" | "blueprints" | "view" | "help";

export interface TitleBarActions {
  onNewIdea: () => void;
  onOpenOutputFolder: () => void;
  onSaveAllBlueprints: () => void;
  onExportZip: () => void;
  onImportStitchZip: () => void;
  onSelectRecentDraft: (draft: SavedProjectDraft) => void;
  onOpenDraftsManager: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onFormatVariables: () => void;
  onGenerateAll: () => void;
  onRegenerateActiveTab: () => void;
  onToggleCompare: () => void;
  onCopyActiveMarkdown: () => void;
  onCopyStitchPrompt: () => void;
  onToggleRawMarkdown: () => void;
  onOpenStitchStudio: () => void;
  onToggleSplitOutput: () => void;
  onToggleTooltipMode: () => void;
  onOpenShortcuts: () => void;
  onOpenDocs: () => void;
  onOpenAbout: () => void;
  onOpenSettings: () => void;
  onSwitchWorkspaceFolder: () => void;
}

interface TitleBarProps {
  hasApiKey: boolean;
  aiProvider?: AiProvider;
  ollamaModel?: string;
  workspaceName: string;
  recentDrafts: SavedProjectDraft[];
  canUndo: boolean;
  canRedo: boolean;
  isRawMarkdown: boolean;
  isSplitOutput: boolean;
  isCompareMode: boolean;
  tooltipMode: "beginner" | "short";
  actions: TitleBarActions;
}

const MENUS: Array<{ id: MenuId; label: string; tip: string }> = [
  { id: "file", label: "File", tip: "Workspace, save, export & recent projects" },
  { id: "edit", label: "Edit", tip: "Undo, redo & format variables" },
  { id: "blueprints", label: "Blueprints", tip: "Generate, compare & copy blueprint artifacts" },
  { id: "view", label: "View", tip: "Raw Markdown, Stitch Studio & split layout" },
  { id: "help", label: "Help", tip: "Shortcuts, documentation & version info" },
];

const DROPDOWN_CLASS =
  "absolute left-0 top-[calc(100%+5px)] z-50 flex w-[264px] flex-col gap-[2px] rounded-[10px] border border-[#A78BFA]/22 bg-[#150F26]/95 p-[6px] shadow-[0_18px_42px_rgba(6,4,15,0.68),0_2px_8px_rgba(6,4,15,0.4),inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl";

const ITEM_CLASS =
  "group/item flex w-full items-center justify-between gap-3 rounded-[6px] px-[10px] py-[7px] text-left text-[12.5px] font-medium leading-[1.2] text-[#C6BFE0] transition-colors duration-state-change hover:bg-grape-hover hover:text-[#F4F1FF] disabled:cursor-not-allowed disabled:opacity-40";

const SHORTCUT_CLASS =
  "shrink-0 font-mono text-[11px] font-normal tabular-nums text-[#8479A6] group-hover/item:text-[#B4A8D8]";

export function TitleBar({
  hasApiKey,
  aiProvider = "gemini",
  ollamaModel,
  workspaceName,
  recentDrafts,
  canUndo,
  canRedo,
  isRawMarkdown,
  isSplitOutput,
  isCompareMode,
  tooltipMode,
  actions,
}: TitleBarProps) {
  const [openMenu, setOpenMenu] = useState<MenuId | null>(null);
  const [recentOpen, setRecentOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    isWindowMaximized()
      .then(setMaximized)
      .catch(() => {});
    onWindowResized(() => {
      isWindowMaximized()
        .then(setMaximized)
        .catch(() => {});
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
        setRecentOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenMenu(null);
        setRecentOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  function runAndClose(fn: () => void) {
    setOpenMenu(null);
    setRecentOpen(false);
    fn();
  }

  return (
    <header
      role="banner"
      aria-label="PromptForge Window Title Bar"
      className="relative z-40 grid h-10 shrink-0 select-none grid-cols-[1fr_auto_1fr] items-center border-t border-b border-t-white/[0.07] border-b-[#A78BFA]/[0.14] bg-dark-background text-[#F4F1FF]"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 48% 120% at 18% 0%, rgba(124, 58, 237, 0.16), transparent 70%), radial-gradient(ellipse 36% 100% at 82% 0%, rgba(52, 211, 153, 0.06), transparent 70%), linear-gradient(180deg, rgba(34, 24, 62, 0.72) 0%, rgba(15, 12, 27, 0.94) 100%)",
      }}
    >
      {/* Left Cluster: Spark Logo, Brand, 5-Menu Strip */}
      <div className="flex h-full min-w-0 items-center gap-[6px] pl-3">
        <div
          className="relative mr-[2px] inline-flex items-center gap-2 pr-2 after:absolute after:right-0 after:top-1/2 after:h-[14px] after:w-px after:-translate-y-1/2 after:bg-white/[0.08]"
          data-tauri-drag-region
        >
          <BrandSparkIcon className="h-[18px] w-[18px] shrink-0 drop-shadow-[0_0_6px_rgba(167,139,250,0.35)]" />
          <span
            className="whitespace-nowrap font-headline text-[12.5px] font-semibold tracking-[-0.01em] text-[#F4F1FF]"
            data-tauri-drag-region
          >
            PromptForge
          </span>
        </div>

        <nav ref={navRef} aria-label="Application Menu" className="flex h-full items-center gap-px">
          {MENUS.map((menu) => {
            const expanded = openMenu === menu.id;
            return (
              <div key={menu.id} className="relative flex items-center">
                <button
                  type="button"
                  title={menu.tip}
                  aria-expanded={expanded}
                  aria-haspopup="menu"
                  onClick={() => {
                    setOpenMenu((prev) => (prev === menu.id ? null : menu.id));
                    setRecentOpen(false);
                  }}
                  onMouseEnter={() => {
                    if (openMenu !== null && openMenu !== menu.id) {
                      setOpenMenu(menu.id);
                      setRecentOpen(false);
                    }
                  }}
                  className={`inline-flex h-[26px] items-center rounded-[5px] px-[9px] text-[12px] font-medium transition-colors duration-state-change ${
                    expanded
                      ? "bg-[#A78BFA]/[0.14] text-[#F4F1FF]"
                      : "text-[#B4ABD0] hover:bg-white/[0.065] hover:text-[#F4F1FF]"
                  }`}
                >
                  {menu.label}
                </button>

                {/* FILE DROPDOWN */}
                {expanded && menu.id === "file" && (
                  <div className={DROPDOWN_CLASS} role="menu" aria-label="File Menu">
                    <button
                      type="button"
                      role="menuitem"
                      title="Reset inputs and start a fresh blueprint idea"
                      onClick={() => runAndClose(actions.onNewIdea)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <PlusIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">New Idea</span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+N</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      title="Choose or open the blueprint output folder in File Explorer"
                      onClick={() => runAndClose(actions.onOpenOutputFolder)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Open Output Folder...</span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+O</span>
                    </button>

                    <div className="my-1 mx-2 h-px bg-[#A78BFA]/[0.12]" role="separator" />

                    <button
                      type="button"
                      role="menuitem"
                      title="Save spec.md, plan.md, tasks.md, AGENTS.md, and stitch-prompt.txt to disk"
                      onClick={() => runAndClose(actions.onSaveAllBlueprints)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <SaveIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Save All Blueprints</span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+S</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      title="Package all blueprints into a single .zip archive"
                      onClick={() => runAndClose(actions.onExportZip)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <DownloadIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Export as ZIP...</span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+Shift+E</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      title="Import a completed Google Stitch .zip export in memory to generate design.md"
                      onClick={() => runAndClose(actions.onImportStitchZip)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <ArchiveFileIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Import Stitch .zip...</span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+I</span>
                    </button>

                    <div className="my-1 mx-2 h-px bg-[#A78BFA]/[0.12]" role="separator" />

                    <div
                      className="relative"
                      onMouseEnter={() => setRecentOpen(true)}
                      onMouseLeave={() => setRecentOpen(false)}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        aria-haspopup="menu"
                        aria-expanded={recentOpen}
                        title="Open a recently saved project folder"
                        onClick={() => setRecentOpen((prev) => !prev)}
                        className={ITEM_CLASS}
                      >
                        <span className="flex min-w-0 items-center gap-[9px]">
                          <ClockIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                          <span className="truncate">Recent Projects</span>
                        </span>
                        <ChevronRightIcon className="h-3 w-3 shrink-0 text-[#8479A6] group-hover/item:text-[#F4F1FF]" />
                      </button>

                      {recentOpen && (
                        <div
                          role="menu"
                          aria-label="Recent Projects"
                          className="absolute -top-[6px] left-[calc(100%+6px)] z-50 flex w-[236px] flex-col gap-[2px] rounded-[10px] border border-[#A78BFA]/22 bg-[#150F26]/95 p-[6px] shadow-[0_16px_36px_rgba(6,4,15,0.68),inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl"
                        >
                          {recentDrafts.length === 0 ? (
                            <span className="px-[10px] py-[7px] text-[12px] text-[#8479A6]">
                              No local drafts yet
                            </span>
                          ) : (
                            recentDrafts.slice(0, 8).map((draft) => (
                              <button
                                key={draft.id}
                                type="button"
                                role="menuitem"
                                title={`${draft.name} (${draft.context.targetPlatform} • ${draft.context.primaryLanguage})`}
                                onClick={() => runAndClose(() => actions.onSelectRecentDraft(draft))}
                                className={ITEM_CLASS}
                              >
                                <span className="truncate">{draft.name}</span>
                                <span className={SHORTCUT_CLASS}>
                                  {draft.context.targetPlatform}
                                </span>
                              </button>
                            ))
                          )}
                          <div className="my-1 mx-2 h-px bg-[#A78BFA]/[0.12]" role="separator" />
                          <button
                            type="button"
                            role="menuitem"
                            title="Browse, search, reload, or delete all 20 offline drafts"
                            onClick={() => runAndClose(actions.onOpenDraftsManager)}
                            className={ITEM_CLASS}
                          >
                            <span className="truncate text-[#DDD6FE]">
                              Manage Drafts ({recentDrafts.length}/20)...
                            </span>
                            <span className={SHORTCUT_CLASS}>Ctrl+B</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      role="menuitem"
                      title="Close PromptForge"
                      onClick={() => runAndClose(() => void closeWindow())}
                      className="group/danger flex w-full items-center justify-between gap-3 rounded-[6px] px-[10px] py-[7px] text-left text-[12.5px] font-medium leading-[1.2] text-[#C6BFE0] transition-colors duration-state-change hover:bg-[#C42B1C]/[0.22] hover:text-[#FFD6D2]"
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <ExitIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/danger:text-[#F87171]" />
                        <span className="truncate">Exit</span>
                      </span>
                    </button>
                  </div>
                )}

                {/* EDIT DROPDOWN */}
                {expanded && menu.id === "edit" && (
                  <div className={DROPDOWN_CLASS} role="menu" aria-label="Edit Menu">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={!canUndo}
                      title="Undo last workspace or blueprint change"
                      onClick={() => runAndClose(actions.onUndo)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <UndoIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Undo</span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+Z</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      disabled={!canRedo}
                      title="Redo previously undone change"
                      onClick={() => runAndClose(actions.onRedo)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <RedoIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Redo</span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+Y</span>
                    </button>

                    <div className="my-1 mx-2 h-px bg-[#A78BFA]/[0.12]" role="separator" />

                    <button
                      type="button"
                      role="menuitem"
                      title="Normalize whitespace and clean variable formatting"
                      onClick={() => runAndClose(actions.onFormatVariables)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <CodeIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Format Variables</span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Shift+Alt+F</span>
                    </button>
                  </div>
                )}

                {/* BLUEPRINTS DROPDOWN */}
                {expanded && menu.id === "blueprints" && (
                  <div className={DROPDOWN_CLASS} role="menu" aria-label="Blueprints Menu">
                    <button
                      type="button"
                      role="menuitem"
                      title="Generate the full 4-file blueprint suite + Stitch prompts via Gemini"
                      onClick={() => runAndClose(actions.onGenerateAll)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <SparkIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Generate All</span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+Enter</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      title="Regenerate only the currently active blueprint file via Gemini"
                      onClick={() => runAndClose(actions.onRegenerateActiveTab)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <RefreshIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Regenerate Active Tab</span>
                      </span>
                    </button>

                    <div className="my-1 mx-2 h-px bg-[#A78BFA]/[0.12]" role="separator" />

                    <button
                      type="button"
                      role="menuitem"
                      title="Compare the active tab with its previous version"
                      onClick={() => runAndClose(actions.onToggleCompare)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <CompareIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">
                          {isCompareMode ? "Exit Version Compare" : "Compare with Previous Version"}
                        </span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+D</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      title="Copy the active blueprint tab as raw Markdown"
                      onClick={() => runAndClose(actions.onCopyActiveMarkdown)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <CopyIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Copy Active Tab as Markdown</span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+Shift+C</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      title="Copy Global Aesthetic Token Prompt and screen prompts"
                      onClick={() => runAndClose(actions.onCopyStitchPrompt)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <LinesIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Copy Stitch UI Prompt</span>
                      </span>
                    </button>
                  </div>
                )}

                {/* VIEW DROPDOWN */}
                {expanded && menu.id === "view" && (
                  <div className={DROPDOWN_CLASS} role="menu" aria-label="View Menu">
                    <button
                      type="button"
                      role="menuitem"
                      title="Switch between editable raw Markdown and line-numbered preview"
                      onClick={() => runAndClose(actions.onToggleRawMarkdown)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <CodeIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">
                          {isRawMarkdown ? "Line-Numbered Preview" : "Raw Markdown Mode"}
                        </span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+M</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      title="Open the Stitch Studio prompt & ZIP inspector tab"
                      onClick={() => runAndClose(actions.onOpenStitchStudio)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <SparkIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Stitch Studio</span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+7</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      title="Toggle split Input Deck visibility for focused reading"
                      onClick={() => runAndClose(actions.onToggleSplitOutput)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <CompareIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">
                          {isSplitOutput ? "Focus Blueprint Console" : "Show Split Input Deck"}
                        </span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+\</span>
                    </button>

                    <div className="my-1 mx-2 h-px bg-[#A78BFA]/[0.12]" role="separator" />

                    <button
                      type="button"
                      role="menuitem"
                      title="Switch hover tooltip verbosity between Beginner cards and Short pills"
                      onClick={() => runAndClose(actions.onToggleTooltipMode)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <InfoIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">
                          Tooltips: {tooltipMode === "beginner" ? "Beginner → Short" : "Short → Beginner"}
                        </span>
                      </span>
                    </button>
                  </div>
                )}

                {/* HELP DROPDOWN */}
                {expanded && menu.id === "help" && (
                  <div className={DROPDOWN_CLASS} role="menu" aria-label="Help Menu">
                    <button
                      type="button"
                      role="menuitem"
                      title="View PromptForge workflow guide"
                      onClick={() => runAndClose(actions.onOpenDocs)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <LinesIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Documentation</span>
                      </span>
                      <span className={SHORTCUT_CLASS}>F1</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      title="Show all keyboard shortcuts"
                      onClick={() => runAndClose(actions.onOpenShortcuts)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <CodeIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">Keyboard Shortcuts</span>
                      </span>
                      <span className={SHORTCUT_CLASS}>Ctrl+/</span>
                    </button>

                    <div className="my-1 mx-2 h-px bg-[#A78BFA]/[0.12]" role="separator" />

                    <button
                      type="button"
                      role="menuitem"
                      title="About PromptForge for Windows 11"
                      onClick={() => runAndClose(actions.onOpenAbout)}
                      className={ITEM_CLASS}
                    >
                      <span className="flex min-w-0 items-center gap-[9px]">
                        <InfoIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/item:text-[#A78BFA]" />
                        <span className="truncate">About PromptForge</span>
                      </span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Center Cluster: Draggable Spacer + Workspace Pill */}
      <div className="flex h-full items-center justify-center px-2" data-tauri-drag-region>
        <button
          type="button"
          title="Switch Workspace Output Folder (Ctrl+O)"
          onClick={actions.onSwitchWorkspaceFolder}
          className="hidden h-6 items-center gap-[6px] rounded-full border border-[#A78BFA]/[0.15] bg-white/[0.04] px-[11px] text-[11.5px] leading-none text-[#B4ABD0] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-colors duration-state-change hover:border-[#A78BFA]/[0.28] hover:bg-[#A78BFA]/[0.09] sm:inline-flex"
        >
          <FolderIcon className="h-3 w-3 shrink-0 text-[#9F7AEA]" />
          <span className="font-normal text-[#7C729B]">Workspace:</span>
          <span className="max-w-[160px] truncate font-mono font-medium tracking-[-0.005em] text-[#DDD6FE]">
            {workspaceName}
          </span>
        </button>
      </div>

      {/* Right Cluster: API Status Pill, Settings Gear, Native 46px Windows 11 Controls */}
      <div className="flex h-full items-center justify-end" data-tauri-drag-region>
        <div className="flex items-center gap-[6px] pr-[10px]">
          <button
            type="button"
            onClick={actions.onOpenSettings}
            title={
              aiProvider === "ollama"
                ? `Using local Ollama (${ollamaModel || "llama3.2"}) — click to configure`
                : hasApiKey
                  ? "Gemini API Key Connected (Windows Credential Manager)"
                  : "No Gemini API key stored — click to configure"
            }
            className={`inline-flex h-6 items-center gap-[6px] rounded-full border px-[9px] text-[11px] font-medium transition-colors duration-state-change ${
              aiProvider === "ollama" || hasApiKey
                ? "border-mint-status/[0.18] bg-mint-status/[0.06] text-[#B4ABD0] hover:border-mint-status/[0.32] hover:bg-mint-status/[0.12] hover:text-[#F4F1FF]"
                : "border-amber-warning/[0.24] bg-amber-warning/[0.08] text-amber-warning hover:bg-amber-warning/[0.14]"
            }`}
          >
            <span
              className={`h-[7px] w-[7px] shrink-0 rounded-full ${
                aiProvider === "ollama" || hasApiKey
                  ? "bg-mint-status shadow-[0_0_8px_rgba(52,211,153,0.48)]"
                  : "bg-amber-warning"
              }`}
              aria-hidden="true"
            />
            <span>{aiProvider === "ollama" ? "Ollama" : hasApiKey ? "API" : "API Key"}</span>
          </button>

          <button
            type="button"
            title="API Key & Settings"
            aria-label="Settings"
            onClick={actions.onOpenSettings}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[#B4ABD0] transition-colors duration-state-change hover:bg-white/[0.065] hover:text-[#F4F1FF]"
          >
            <SettingsIcon />
          </button>
        </div>

        <div
          role="group"
          aria-label="Window Controls"
          className="flex h-full items-stretch border-l border-white/[0.06]"
        >
          <button
            type="button"
            title="Minimize"
            aria-label="Minimize"
            onClick={() => void minimizeWindow()}
            className="inline-flex h-full w-[46px] items-center justify-center text-[#B4ABD0] transition-colors duration-100 hover:bg-white/[0.075] hover:text-white active:bg-white/[0.045]"
          >
            <MinimizeIcon />
          </button>
          <button
            type="button"
            title={maximized ? "Restore Down" : "Maximize"}
            aria-label={maximized ? "Restore" : "Maximize"}
            onClick={() => void toggleMaximizeWindow()}
            className="inline-flex h-full w-[46px] items-center justify-center text-[#B4ABD0] transition-colors duration-100 hover:bg-white/[0.075] hover:text-white active:bg-white/[0.045]"
          >
            {maximized ? <RestoreIcon /> : <MaximizeIcon />}
          </button>
          <button
            type="button"
            title="Close"
            aria-label="Close"
            onClick={() => void closeWindow()}
            className="inline-flex h-full w-[46px] items-center justify-center text-[#B4ABD0] transition-colors duration-100 hover:bg-[#C42B1C] hover:text-white active:bg-[#B12518]"
          >
            <CloseIcon />
          </button>
        </div>
      </div>
    </header>
  );
}
