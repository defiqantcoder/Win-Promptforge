import { useEffect, useState } from "react";
import { openOutputFolder } from "../lib/tauri";
import type { SavedProjectDraft } from "../types/promptforge";
import { ClockIcon, CloseIcon, FolderRevealIcon } from "./Icons";
import { InfoTooltip } from "./InfoTooltip";

interface RecentDraftsModalProps {
  drafts: SavedProjectDraft[];
  activeDraftId: string;
  onLoadDraft: (draft: SavedProjectDraft) => void;
  onDeleteDraft: (draftId: string) => void;
  onClose: () => void;
}

function formatRelativeTime(epochMs: number): string {
  if (!epochMs) return "Saved locally";
  const diffSec = Math.max(0, Math.floor((Date.now() - epochMs) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(epochMs).toLocaleDateString();
}

export function RecentDraftsModal({
  drafts,
  activeDraftId,
  onLoadDraft,
  onDeleteDraft,
  onClose,
}: RecentDraftsModalProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const trimmedQuery = query.trim().toLowerCase();
  const filtered = trimmedQuery
    ? drafts.filter(
        (d) =>
          d.name.toLowerCase().includes(trimmedQuery) ||
          d.context.targetPlatform.toLowerCase().includes(trimmedQuery) ||
          d.context.primaryLanguage.toLowerCase().includes(trimmedQuery)
      )
    : drafts;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="recent-drafts-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[calc(100vh-2rem)] w-full max-w-[560px] flex-col overflow-hidden rounded-[14px] border border-[#A78BFA]/25 bg-[#150F26]/95 shadow-[0_24px_60px_rgba(5,3,14,0.82)]">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#A78BFA]/[0.12] px-6 pb-4 pt-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#A78BFA]/30 bg-grape-hover text-[#DDD6FE]">
              <ClockIcon className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="recent-drafts-title"
                className="font-headline text-[16px] font-semibold text-[#F5F2FF]"
              >
                Local Drafts &amp; Projects ({drafts.length}/20)
              </h2>
              <p className="text-[12px] text-[#B4ABD0]">
                Cached offline in Windows <span className="font-mono text-[#DDD6FE]">app_data_dir</span>
              </p>
            </div>
          </div>

          <InfoTooltip side="bottom" align="right" text="Close drafts drawer">
            <button
              type="button"
              aria-label="Close recent drafts"
              onClick={onClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[#B4ABD0] hover:bg-grape-hover hover:text-white"
            >
              <CloseIcon />
            </button>
          </InfoTooltip>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 px-6 py-4">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search saved drafts by app name, OS, or language..."
          className="h-9 shrink-0 rounded-[8px] border border-[#A78BFA]/25 bg-[#0F0C1B] px-3 text-[12.5px] text-[#F5F2FF] placeholder:text-[#7C729B] focus:border-electric-violet focus:outline-none"
        />

        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <div className="rounded-[10px] border border-[#A78BFA]/15 bg-white/[0.02] p-6 text-center text-[12.5px] text-[#8479A6]">
              {drafts.length === 0
                ? "No local drafts stored yet. Edit or generate blueprints to cache up to 20 offline drafts."
                : "No saved drafts match your search."}
            </div>
          ) : (
            filtered.map((draft) => {
              const isCurrent = draft.id === activeDraftId;
              return (
                <div
                  key={draft.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-[10px] border px-3.5 py-2.5 transition-colors ${
                    isCurrent
                      ? "border-electric-violet/60 bg-[#231942]/70"
                      : "border-[#A78BFA]/18 bg-[#0F0C1B]/70 hover:border-[#A78BFA]/35"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-headline text-[13.5px] font-semibold text-[#F5F2FF]">
                        {draft.name}
                      </span>
                      {isCurrent && (
                        <span className="rounded-full bg-[#10B981]/15 px-2 py-[1px] text-[10.5px] font-medium text-mint-status">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#8479A6]">
                      <span>{draft.context.targetPlatform}</span>
                      <span>•</span>
                      <span>{draft.context.primaryLanguage}</span>
                      <span>•</span>
                      <span>{draft.context.complexityTier}</span>
                      <span>•</span>
                      <span>{formatRelativeTime(draft.updatedAtMs)}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {draft.outputFolder && (
                      <InfoTooltip align="right" text={`Open ${draft.outputFolder} in File Explorer`}>
                        <button
                          type="button"
                          aria-label={`Open folder for ${draft.name}`}
                          onClick={() => void openOutputFolder(draft.outputFolder!)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#A78BFA]/25 bg-white/[0.04] text-[#C5BBE0] hover:bg-grape-hover hover:text-white"
                        >
                          <FolderRevealIcon className="h-3.5 w-3.5" />
                        </button>
                      </InfoTooltip>
                    )}

                    <InfoTooltip align="right" text="Reload this draft offline into the workspace">
                      <button
                        type="button"
                        onClick={() => {
                          onLoadDraft(draft);
                          onClose();
                        }}
                        className="h-7 rounded-[6px] border border-[#A78BFA]/30 bg-grape-hover px-2.5 text-[11.5px] font-medium text-[#F5F2FF] hover:border-electric-violet"
                      >
                        Load
                      </button>
                    </InfoTooltip>

                    <InfoTooltip align="right" text="Delete draft from local app_data_dir store">
                      <button
                        type="button"
                        onClick={() => onDeleteDraft(draft.id)}
                        className="h-7 rounded-[6px] border border-[#F43F5E]/25 bg-[#F43F5E]/10 px-2 text-[11.5px] font-medium text-[#FDA4AF] hover:bg-[#F43F5E]/20"
                      >
                        Delete
                      </button>
                    </InfoTooltip>
                  </div>
                </div>
              );
            })
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
