import { useEffect } from "react";
import { CloseIcon } from "./Icons";
import { InfoTooltip } from "./InfoTooltip";

interface ShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{
  group: string;
  items: Array<{ keys: string; description: string }>;
}> = [
  {
    group: "Workspace & File",
    items: [
      { keys: "Ctrl + N", description: "New idea / fresh offline draft" },
      { keys: "Ctrl + B", description: "Open local drafts drawer (20-project store)" },
      { keys: "Ctrl + O", description: "Choose or open output folder" },
      { keys: "Ctrl + S", description: "Save all blueprints to disk" },
      { keys: "Ctrl + I", description: "Import Stitch .zip → design.md" },
      { keys: "Ctrl + Shift + E", description: "Export all blueprints as .zip" },
    ],
  },
  {
    group: "AI & Blueprints",
    items: [
      { keys: "Ctrl + Enter", description: "Generate all blueprints via Gemini" },
      { keys: "Ctrl + E", description: "Enhance selected section with AI" },
      { keys: "Ctrl + D", description: "Compare active tab with previous" },
      { keys: "Ctrl + Z / Y", description: "Undo / Redo workspace changes" },
    ],
  },
  {
    group: "Navigation & View",
    items: [
      { keys: "Ctrl + 1–7", description: "Switch spec, plan, tasks, AGENTS, prompts, design, Stitch" },
      { keys: "Ctrl + M", description: "Toggle Raw Markdown editor" },
      { keys: "Ctrl + \\", description: "Toggle split Input Deck visibility" },
      { keys: "Shift + Alt + R", description: "Reveal active file in File Explorer" },
    ],
  },
];

export function ShortcutsModal({ onClose }: ShortcutsModalProps) {
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-gutter-lg backdrop-blur-sm"
    >
      <div className="flex max-h-[calc(100vh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-dark-outline-variant bg-dark-surface-container shadow-2xl">
        <div className="flex shrink-0 items-center justify-between gap-gutter-sm border-b border-dark-outline-variant/60 px-gutter-xl pb-gutter-md pt-gutter-xl">
          <div>
            <h2 id="shortcuts-modal-title" className="font-headline text-title-md text-dark-on-surface">
              Keyboard Shortcuts
            </h2>
            <p className="text-body-sm text-dark-on-surface-variant">
              Press <span className="font-mono text-dark-primary">Esc</span> to close
            </p>
          </div>
          <InfoTooltip side="bottom" align="right" text="Close shortcuts overlay">
            <button
              type="button"
              aria-label="Close shortcuts"
              onClick={onClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-dark-on-surface-variant hover:bg-grape-hover"
            >
              <CloseIcon />
            </button>
          </InfoTooltip>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-gutter-xl py-gutter-md">
          {SHORTCUT_GROUPS.map((section) => (
            <div key={section.group} className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8479A6]">
                {section.group}
              </span>
              <ul className="flex flex-col gap-1">
                {section.items.map((item) => (
                  <li
                    key={item.keys}
                    className="flex items-center justify-between gap-gutter-md rounded-sm bg-dark-surface-container-low px-gutter-md py-1.5 text-body-sm"
                  >
                    <span className="text-dark-on-surface-variant">{item.description}</span>
                    <span className="shrink-0 rounded-[5px] border border-[#A78BFA]/20 bg-[#0F0C1B] px-2 py-0.5 font-mono text-[11px] text-dark-primary">
                      {item.keys}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
