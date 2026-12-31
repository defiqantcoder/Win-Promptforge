import { useEffect, useMemo, useState } from "react";
import {
  openOutputFolder,
  pickOutputFolder,
  revealInExplorer,
  saveAllBlueprints,
  validateBlueprintsForExport,
} from "../lib/tauri";
import type {
  BlueprintBundle,
  PreExportValidationResult,
  SaveBlueprintsResult,
} from "../types/promptforge";
import {
  ArchiveFileIcon,
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  FolderIcon,
  FolderRevealIcon,
  SaveIcon,
} from "./Icons";
import { InfoTooltip } from "./InfoTooltip";

interface ExportConfirmModalProps {
  appName: string;
  bundle: BlueprintBundle;
  initialBaseDir: string | null;
  onBaseDirChange: (dir: string) => void;
  onSaved: (result: SaveBlueprintsResult) => void;
  onExportZip: (selectedFiles: string[]) => void;
  onClose: () => void;
}

function formatByteSize(text: string): string {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function slugifyProject(appName: string): string {
  const slug = appName
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-_]/g, "_")
    .replace(/^[-_.]+|[-_.]+$/g, "");
  return slug || "promptforge-project";
}

export function ExportConfirmModal({
  appName,
  bundle,
  initialBaseDir,
  onBaseDirChange,
  onSaved,
  onExportZip,
  onClose,
}: ExportConfirmModalProps) {
  const availableFiles = useMemo(() => {
    const stitchPromptContent = [
      "# Global Aesthetic Token Prompt",
      bundle.stitchGlobalPrompt,
      ...bundle.stitchScreenPrompts,
    ].join("\n\n");

    const list: Array<{ name: string; sizeLabel: string }> = [
      { name: "spec.md", sizeLabel: formatByteSize(bundle.specMd) },
      { name: "plan.md", sizeLabel: formatByteSize(bundle.planMd) },
      { name: "tasks.md", sizeLabel: formatByteSize(bundle.tasksMd) },
      { name: "AGENTS.md", sizeLabel: formatByteSize(bundle.agentsMd) },
      { name: "prompts.md", sizeLabel: formatByteSize(bundle.promptsMd) },
    ];
    if (bundle.designMd && bundle.designMd.trim()) {
      list.push({ name: "design.md", sizeLabel: formatByteSize(bundle.designMd) });
    }
    list.push({
      name: "stitch-prompt.txt",
      sizeLabel: formatByteSize(stitchPromptContent),
    });
    return list;
  }, [bundle]);

  const [selectedSet, setSelectedSet] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const f of availableFiles) {
      init[f.name] = true;
    }
    return init;
  });
  const [createSubfolder, setCreateSubfolder] = useState(true);
  const [overwriteExisting, setOverwriteExisting] = useState(true);
  const [baseDir, setBaseDir] = useState<string | null>(initialBaseDir);
  const [saving, setSaving] = useState(false);
  const [savedResult, setSavedResult] = useState<SaveBlueprintsResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [validation, setValidation] = useState<PreExportValidationResult | null>(null);
  const [validating, setValidating] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setValidating(true);
    void validateBlueprintsForExport(bundle)
      .then((res) => {
        if (!cancelled) {
          setValidation(res);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setValidation(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setValidating(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [bundle]);

  const exportBlocked = validating || (validation !== null && !validation.passed);

  const selectedFiles = availableFiles
    .filter((f) => Boolean(selectedSet[f.name]))
    .map((f) => f.name);

  function toggleFile(name: string) {
    setSavedResult(null);
    setSelectedSet((prev) => ({ ...prev, [name]: !prev[name] }));
  }

  async function handleBrowseFolder() {
    setError(null);
    try {
      const picked = await pickOutputFolder(baseDir ?? undefined);
      if (picked) {
        setBaseDir(picked);
        onBaseDirChange(picked);
        setSavedResult(null);
      }
    } catch (err) {
      setError(typeof err === "string" ? err : "Could not open folder picker.");
    }
  }

  async function handleSaveToFolder() {
    if (selectedFiles.length === 0) {
      setError("Select at least one file to write to disk.");
      return;
    }
    setError(null);
    let targetDir = baseDir;
    if (!targetDir) {
      try {
        targetDir = await pickOutputFolder();
      } catch (err) {
        setError(typeof err === "string" ? err : "Could not open folder picker.");
        return;
      }
      if (!targetDir) return;
      setBaseDir(targetDir);
      onBaseDirChange(targetDir);
    }

    setSaving(true);
    try {
      const result = await saveAllBlueprints({
        dirPath: targetDir,
        appName,
        bundle,
        selectedFiles,
        createSubfolder,
        overwriteExisting,
      });
      setSavedResult(result);
      onSaved(result);
    } catch (err) {
      setError(
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Atomic blueprint export failed."
      );
    } finally {
      setSaving(false);
    }
  }

  const previewPath = baseDir
    ? createSubfolder
      ? `${baseDir.replace(/[\\/]+$/, "")}\\${slugifyProject(appName)}`
      : baseDir
    : "Choose destination folder via Browse...";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <section
        style={{
          backgroundImage:
            "radial-gradient(ellipse 75% 40% at 50% 0%, rgba(168, 85, 247, 0.18), transparent 70%), linear-gradient(180deg, rgba(29, 21, 54, 0.96) 0%, rgba(15, 12, 27, 0.98) 100%)",
        }}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-[488px] flex-col overflow-hidden rounded-[14px] border border-[#A78BFA]/[0.22] bg-dark-background text-[#F5F2FF] shadow-[0_24px_56px_rgba(5,3,14,0.78),inset_0_1px_0_rgba(255,255,255,0.08)]"
      >
        {/* Header */}
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[#A78BFA]/[0.11] px-5 pb-3.5 pt-[18px]">
          <div>
            <div className="mb-[3px] flex items-center gap-[9px]">
              <span
                className="inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[7px] border border-[#C4B5FD]/[0.28] bg-[#A855F7]/[0.16] text-[#D8B4FE]"
                aria-hidden="true"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
              </span>
              <h2
                id="export-modal-title"
                className="font-headline text-[16px] font-semibold tracking-[-0.015em] text-[#F5F2FF]"
              >
                Export &amp; Save Blueprints
              </h2>
            </div>
            <p className="pl-[35px] text-[12px] text-[#C5BBE0]/85">
              Atomic temp-file writes to Windows disk or single ZIP bundle.
            </p>
          </div>
          <InfoTooltip side="bottom" align="right" text="Close export dialog">
            <button
              type="button"
              aria-label="Close export modal"
              onClick={onClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] bg-white/[0.04] text-[#C5BBE0] transition-colors hover:bg-white/[0.1] hover:text-white"
            >
              <CloseIcon />
            </button>
          </InfoTooltip>
        </header>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col gap-[14px] overflow-y-auto px-5 py-4">
          {/* Files to Write */}
          <div>
            <div className="mb-[7px] flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[#F5F2FF]">Files to Write</span>
              <span className="rounded-full border border-[#A78BFA]/[0.22] bg-[#A78BFA]/[0.12] px-2 py-[2px] text-[11px] font-medium text-[#C4B5FD]">
                {selectedFiles.length} of {availableFiles.length} selected
              </span>
            </div>

            <div className="flex flex-col gap-[2px] rounded-[10px] border border-[#A78BFA]/[0.14] bg-[#0A0714]/[0.48] p-[5px]">
              {availableFiles.map((file) => {
                const checked = Boolean(selectedSet[file.name]);
                return (
                  <label
                    key={file.name}
                    className="flex cursor-pointer items-center justify-between rounded-[7px] px-[9px] py-[7px] transition-colors hover:bg-[#2D214A]/[0.65]"
                  >
                    <span className="flex min-w-0 items-center gap-[10px]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleFile(file.name)}
                        className="sr-only"
                      />
                      <span
                        aria-hidden="true"
                        style={
                          checked
                            ? { backgroundImage: "linear-gradient(135deg, #A855F7, #7C3AED)" }
                            : undefined
                        }
                        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4.5px] border transition-colors ${
                          checked
                            ? "border-[#C084FC] text-white"
                            : "border-[#A78BFA]/40 bg-[#0F0C1B]/80 text-transparent"
                        }`}
                      >
                        <CheckIcon className="h-[11px] w-[11px]" />
                      </span>
                      <span className="font-mono text-[12px] text-[#F5F2FF]">{file.name}</span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#8479A6]">
                      {file.sizeLabel}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Options Toggles */}
          <div className="flex flex-col gap-2">
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[9px] border border-[#A78BFA]/[0.14] bg-white/[0.03] px-3 py-[9px] transition-colors hover:bg-white/[0.045]">
              <span className="flex min-w-0 flex-col gap-[2px]">
                <span className="text-[12.5px] font-medium text-[#F5F2FF]">
                  Create subfolder from project name
                </span>
                <span className="text-[11px] text-[#8479A6]">
                  Writes into `{slugifyProject(appName)}` inside the target directory
                </span>
              </span>
              <input
                type="checkbox"
                checked={createSubfolder}
                onChange={(e) => {
                  setCreateSubfolder(e.target.checked);
                  setSavedResult(null);
                }}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                style={
                  createSubfolder
                    ? { backgroundImage: "linear-gradient(135deg, #A855F7, #7C3AED)" }
                    : undefined
                }
                className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${
                  createSubfolder
                    ? "border-[#D8B4FE]/50"
                    : "border-white/12 bg-white/12"
                }`}
              >
                <span
                  className={`absolute left-[2px] top-[2px] h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                    createSubfolder ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </span>
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[9px] border border-[#FBBF24]/[0.28] bg-[#FBBF24]/[0.08] px-3 py-[9px]">
              <span className="flex min-w-0 flex-col gap-[2px]">
                <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#FDE68A]">
                  <svg
                    className="h-3.5 w-3.5 shrink-0 text-[#FBBF24]"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M8 2.25L14 13H2L8 2.25Z" />
                    <path d="M8 6.25V9M8 11h.01" />
                  </svg>
                  <span>Overwrite existing files</span>
                </span>
                <span className="text-[11px] text-[#FDE68A]/75">
                  Atomically replaces matching filenames via temp-file swap
                </span>
              </span>
              <input
                type="checkbox"
                checked={overwriteExisting}
                onChange={(e) => setOverwriteExisting(e.target.checked)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                style={
                  overwriteExisting
                    ? { backgroundImage: "linear-gradient(135deg, #F59E0B, #D97706)" }
                    : undefined
                }
                className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${
                  overwriteExisting
                    ? "border-[#FDE047]/50"
                    : "border-white/12 bg-white/12"
                }`}
              >
                <span
                  className={`absolute left-[2px] top-[2px] h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                    overwriteExisting ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </span>
            </label>
          </div>

          {/* Destination Folder Path Bar */}
          <div>
            <div className="mb-[7px] flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[#F5F2FF]">Destination Folder</span>
            </div>
            <div className="flex items-center gap-2">
              <div
                title={previewPath}
                className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[8px] border border-[#A78BFA]/[0.22] bg-[#0B0816]/[0.68] px-[11px]"
              >
                <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[#C4B5FD]" />
                <span className="truncate font-mono text-[11.5px] text-[#C5BBE0]">
                  {previewPath}
                </span>
              </div>
              <InfoTooltip align="right" text="Choose target folder in Windows File Explorer">
                <button
                  type="button"
                  onClick={() => void handleBrowseFolder()}
                  className="h-9 shrink-0 rounded-[8px] border border-[#A78BFA]/[0.28] bg-[#2D214A]/[0.72] px-[13px] text-[12px] font-medium text-[#F5F2FF] transition-colors hover:border-[#C4B5FD]/[0.44] hover:bg-[#38295C]"
                >
                  Browse...
                </button>
              </InfoTooltip>
            </div>
          </div>

          {/* Pre-Export Validation Gate */}
          <div
            className={`rounded-[9px] border px-3 py-2.5 ${
              validating
                ? "border-[#A78BFA]/20 bg-[#18112E]/70"
                : validation && !validation.passed
                  ? "border-dark-error-container bg-dark-error-container/25"
                  : validation && validation.diagnostics.length > 0
                    ? "border-[#FBBF24]/35 bg-[#FBBF24]/10"
                    : "border-[#10B981]/30 bg-[#10B981]/10"
            }`}
          >
            {validating ? (
              <span className="text-[12px] text-[#C5BBE0]">
                Running pre-export validation checks...
              </span>
            ) : validation && !validation.passed ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-dark-error">
                    Export Blocked — {validation.blockingCount} validation{" "}
                    {validation.blockingCount === 1 ? "issue" : "issues"}
                  </span>
                </div>
                <ul className="flex max-h-36 flex-col gap-1.5 overflow-y-auto pr-1">
                  {validation.diagnostics.map((d, idx) => (
                    <li
                      key={`${d.code}-${idx}`}
                      className={`rounded-[6px] border px-2.5 py-1.5 text-[11.5px] ${
                        d.severity === "warning"
                          ? "border-[#FBBF24]/40 bg-[#0F0C1B]/70"
                          : "border-dark-error-container/60 bg-[#0F0C1B]/70"
                      }`}
                    >
                      <div
                        className={`flex items-center gap-1.5 font-mono text-[10.5px] font-semibold ${
                          d.severity === "warning" ? "text-[#FDE68A]" : "text-dark-error"
                        }`}
                      >
                        <span>[{d.file}]</span>
                        <span>{d.code}</span>
                      </div>
                      <p className="mt-0.5 text-[#F5F2FF]">{d.message}</p>
                      <p className="mt-0.5 text-[11px] text-[#C5BBE0]">{d.remediation}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : validation && validation.diagnostics.length > 0 ? (
              <div className="flex flex-col gap-2">
                <span className="flex items-center gap-1.5 text-[12px] font-medium text-[#FDE68A]">
                  <CheckIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Pre-export checks passed with {validation.diagnostics.length}{" "}
                    {validation.diagnostics.length === 1 ? "warning" : "warnings"}
                  </span>
                </span>
                <ul className="flex max-h-28 flex-col gap-1.5 overflow-y-auto pr-1">
                  {validation.diagnostics.map((d, idx) => (
                    <li
                      key={`${d.code}-${idx}`}
                      className="rounded-[6px] border border-[#FBBF24]/35 bg-[#0F0C1B]/70 px-2.5 py-1.5 text-[11.5px]"
                    >
                      <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[#FDE68A]">
                        <span>[{d.file}]</span>
                        <span>{d.code}</span>
                      </div>
                      <p className="mt-0.5 text-[#F5F2FF]">{d.message}</p>
                      <p className="mt-0.5 text-[11px] text-[#C5BBE0]">{d.remediation}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <span className="flex items-center gap-1.5 text-[12px] font-medium text-mint-status">
                <CheckIcon className="h-3.5 w-3.5 shrink-0" />
                <span>Pre-export checks passed (design tokens, tasks, spec, and security rules aligned)</span>
              </span>
            )}
          </div>

          {error && (
            <p className="rounded-[7px] border border-dark-error-container bg-dark-error-container/30 px-3 py-1.5 text-[12px] text-dark-error">
              {error}
            </p>
          )}

          {savedResult && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[#10B981]/35 bg-[#10B981]/12 px-3 py-2">
              <span className="flex items-center gap-1.5 text-[12px] font-medium text-mint-status">
                <CheckIcon className="h-3.5 w-3.5 shrink-0" />
                <span>Saved {savedResult.files.length} files atomically</span>
              </span>
              <div className="flex items-center gap-1.5">
                <InfoTooltip align="right" text="Highlight exported file in Windows File Explorer">
                  <button
                    type="button"
                    onClick={() =>
                      void revealInExplorer(
                        savedResult.firstFilePath ?? savedResult.folderPath
                      )
                    }
                    className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-[#10B981]/35 bg-[#0F0C1B]/70 px-2.5 text-[11.5px] font-medium text-mint-status hover:bg-[#10B981]/20"
                  >
                    <FolderRevealIcon className="h-3.5 w-3.5" />
                    <span>Reveal in Explorer</span>
                  </button>
                </InfoTooltip>
                <InfoTooltip align="right" text="Open output directory in Windows File Explorer">
                  <button
                    type="button"
                    onClick={() => void openOutputFolder(savedResult.folderPath)}
                    className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-[#A78BFA]/30 bg-grape-hover px-2.5 text-[11.5px] font-medium text-[#F5F2FF] hover:border-electric-violet"
                  >
                    <span>Open Folder</span>
                  </button>
                </InfoTooltip>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="flex shrink-0 items-center justify-end gap-2.5 border-t border-[#A78BFA]/10 bg-[#0A0714]/[0.38] px-5 pb-[18px] pt-3.5">
          <InfoTooltip side="top" align="right" text="Bundle selected files into an atomic .zip archive">
            <button
              type="button"
              disabled={selectedFiles.length === 0 || saving || exportBlocked}
              onClick={() => onExportZip(selectedFiles)}
              className="inline-flex h-9 items-center gap-[7px] rounded-[8px] border border-[#A78BFA]/[0.26] bg-white/[0.045] px-[15px] text-[12.5px] font-medium text-[#F5F2FF] transition-colors hover:border-[#C4B5FD]/40 hover:bg-grape-hover disabled:opacity-45"
            >
              <ArchiveFileIcon className="h-[13px] w-[13px]" />
              <span>Export as ZIP</span>
            </button>
          </InfoTooltip>

          <InfoTooltip side="top" align="right" text="Write selected files atomically to the destination folder">
            <button
              type="button"
              disabled={selectedFiles.length === 0 || saving || exportBlocked}
              onClick={() => void handleSaveToFolder()}
              style={{
                backgroundImage: "linear-gradient(135deg, #9333EA 0%, #7C3AED 100%)",
              }}
              className="inline-flex h-9 items-center gap-[7px] rounded-[8px] border border-[#D8B4FE]/[0.42] px-[17px] text-[12.5px] font-semibold text-white shadow-[0_6px_20px_rgba(147,51,234,0.4),inset_0_1px_0_rgba(255,255,255,0.22)] transition-all hover:brightness-110 disabled:opacity-45"
            >
              <SaveIcon className="h-[13px] w-[13px]" />
              <span>{saving ? "Saving..." : "Save to Folder"}</span>
            </button>
          </InfoTooltip>
        </footer>
      </section>
    </div>
  );
}
