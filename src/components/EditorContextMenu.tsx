import { useEffect, useRef } from "react";
import { CodeIcon, CopyIcon, FileTextIcon, FolderRevealIcon, SparkIcon } from "./Icons";

export interface EditorContextMenuProps {
  x: number;
  y: number;
  hasSelection: boolean;
  isRawMarkdown: boolean;
  isEnhancing: boolean;
  onClose: () => void;
  onCopySelection: () => void;
  onCopyEntireFile: () => void;
  onEnhanceWithAi: () => void;
  onToggleRawMarkdown: () => void;
  onRevealInExplorer: () => void;
}

const MENU_WIDTH = 284;
const MENU_HEIGHT = 210;

const ITEM_CLASS =
  "group/ctx flex w-full items-center justify-between gap-[14px] rounded-[6px] px-[10px] py-[7px] text-left text-[12.5px] font-medium leading-[1.2] text-[#C8C1E2] transition-colors duration-state-change hover:bg-grape-hover hover:text-[#F4F1FF] disabled:cursor-not-allowed disabled:opacity-45";

const SHORTCUT_CLASS =
  "shrink-0 font-mono text-[11px] font-normal tabular-nums text-[#8E82B4] transition-colors duration-state-change group-hover/ctx:text-[#B4A8D8]";

export function EditorContextMenu({
  x,
  y,
  hasSelection,
  isRawMarkdown,
  isEnhancing,
  onClose,
  onCopySelection,
  onCopyEntireFile,
  onEnhanceWithAi,
  onToggleRawMarkdown,
  onRevealInExplorer,
}: EditorContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  const clampedLeft = Math.max(8, Math.min(x, window.innerWidth - MENU_WIDTH - 8));
  const clampedTop = Math.max(44, Math.min(y, window.innerHeight - MENU_HEIGHT - 8));

  useEffect(() => {
    function handleMouseDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  function run(fn: () => void) {
    onClose();
    fn();
  }

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Blueprint Editor Context Menu"
      style={{
        left: clampedLeft,
        top: clampedTop,
        backgroundImage:
          "radial-gradient(ellipse 90% 45% at 50% 0%, rgba(139, 92, 246, 0.16), transparent 70%), linear-gradient(180deg, rgba(33, 24, 60, 0.94) 0%, rgba(15, 12, 27, 0.97) 100%)",
      }}
      className="fixed z-50 flex w-[284px] flex-col gap-[2px] rounded-[10px] border border-[#A78BFA]/22 bg-dark-background p-[6px] shadow-[0_18px_42px_rgba(6,4,15,0.7),0_2px_8px_rgba(6,4,15,0.4),inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl"
    >
      <button
        type="button"
        role="menuitem"
        disabled={!hasSelection}
        title={hasSelection ? "Copy highlighted text" : "Highlight text first to copy selection"}
        onClick={() => run(onCopySelection)}
        className={ITEM_CLASS}
      >
        <span className="flex min-w-0 items-center gap-[9px]">
          <CopyIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/ctx:text-[#B794F4]" />
          <span className="truncate">Copy Selection</span>
        </span>
        <span className={SHORTCUT_CLASS}>Ctrl+C</span>
      </button>

      <button
        type="button"
        role="menuitem"
        title="Copy the entire active Markdown blueprint file"
        onClick={() => run(onCopyEntireFile)}
        className={ITEM_CLASS}
      >
        <span className="flex min-w-0 items-center gap-[9px]">
          <FileTextIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/ctx:text-[#B794F4]" />
          <span className="truncate">Copy Entire File</span>
        </span>
        <span className={SHORTCUT_CLASS}>Ctrl+Shift+C</span>
      </button>

      <div className="my-1 mx-2 h-px bg-[#A78BFA]/[0.12]" role="separator" />

      <button
        type="button"
        role="menuitem"
        disabled={isEnhancing}
        title="Send highlighted text (or active file) to Gemini via Rust IPC to enhance"
        onClick={() => run(onEnhanceWithAi)}
        className={ITEM_CLASS}
      >
        <span className="flex min-w-0 items-center gap-[9px]">
          <SparkIcon className="h-3.5 w-3.5 shrink-0 text-[#B794F4]" />
          <span className="truncate">
            {isEnhancing ? "Enhancing with AI..." : "Enhance Section with AI"}
          </span>
        </span>
        <span className={SHORTCUT_CLASS}>Ctrl+E</span>
      </button>

      <button
        type="button"
        role="menuitem"
        title="Switch between editable raw Markdown and line-numbered preview"
        onClick={() => run(onToggleRawMarkdown)}
        className={ITEM_CLASS}
      >
        <span className="flex min-w-0 items-center gap-[9px]">
          <CodeIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/ctx:text-[#B794F4]" />
          <span className="truncate">
            {isRawMarkdown ? "Switch to Line Preview" : "Switch to Raw Markdown"}
          </span>
        </span>
        <span className={SHORTCUT_CLASS}>Ctrl+M</span>
      </button>

      <div className="my-1 mx-2 h-px bg-[#A78BFA]/[0.12]" role="separator" />

      <button
        type="button"
        role="menuitem"
        title="Reveal the saved file in Windows File Explorer"
        onClick={() => run(onRevealInExplorer)}
        className={ITEM_CLASS}
      >
        <span className="flex min-w-0 items-center gap-[9px]">
          <FolderRevealIcon className="h-3.5 w-3.5 shrink-0 text-[#A99CD0] group-hover/ctx:text-[#B794F4]" />
          <span className="truncate">Reveal File in File Explorer</span>
        </span>
        <span className={SHORTCUT_CLASS}>Shift+Alt+R</span>
      </button>
    </div>
  );
}
