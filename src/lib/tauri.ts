import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import type {
  AiProviderConfig,
  BlueprintBundle,
  EnhanceStitchPromptsRequest,
  EnhanceStitchPromptsResponse,
  ExpandFieldRequest,
  ExpandFieldResponse,
  ParseStitchZipRequest,
  PreExportValidationResult,
  ProjectContext,
  SaveBlueprintsRequest,
  SaveBlueprintsResult,
  SaveDraftInput,
  SavedProjectDraft,
  StitchZipSummary,
} from "../types/promptforge";

const BROWSER_FALLBACK_DRAFTS_KEY = "promptforge.browserDraftsFallback.v1";
const MAX_SAVED_DRAFTS = 20;

export const DEFAULT_OLLAMA_BASE_URL = "http://localhost:11434";
export const DEFAULT_OLLAMA_MODEL = "llama3.2";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const slice = bytes.subarray(i, i + CHUNK_SIZE);
    parts.push(String.fromCharCode(...slice));
  }
  return window.btoa(parts.join(""));
}

export async function setApiKey(apiKey: string): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error("Windows Credential Manager is only available inside the desktop app.");
  }
  await invoke("set_api_key", { apiKey });
}

export async function hasApiKey(): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }
  return invoke<boolean>("has_api_key");
}

export async function deleteApiKey(): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke("delete_api_key");
}

export async function listOllamaModels(baseUrl?: string): Promise<string[]> {
  if (!isTauriRuntime()) {
    throw new Error("Listing local Ollama models requires the PromptForge desktop runtime.");
  }
  return invoke<string[]>("list_ollama_models", { baseUrl: baseUrl ?? null });
}

export async function expandField(request: ExpandFieldRequest): Promise<ExpandFieldResponse> {
  if (!isTauriRuntime()) {
    throw new Error("AI expansion requires the PromptForge desktop runtime.");
  }
  return invoke<ExpandFieldResponse>("expand_field", { request });
}

export async function generateBlueprints(
  context: ProjectContext,
  aiConfig?: AiProviderConfig
): Promise<BlueprintBundle> {
  if (!isTauriRuntime()) {
    throw new Error("Blueprint generation requires the PromptForge desktop runtime.");
  }
  return invoke<BlueprintBundle>("generate_blueprints", {
    context,
    aiConfig: aiConfig ?? null,
  });
}

export async function enhanceStitchPrompts(
  request: EnhanceStitchPromptsRequest
): Promise<EnhanceStitchPromptsResponse> {
  if (!isTauriRuntime()) {
    throw new Error("AI Stitch enhancement requires the PromptForge desktop runtime.");
  }
  return invoke<EnhanceStitchPromptsResponse>("enhance_stitch_prompts", { request });
}

export async function syncBlueprintsWithDesign(
  bundle: BlueprintBundle,
  summary: StitchZipSummary
): Promise<BlueprintBundle> {
  if (!isTauriRuntime()) {
    return bundle;
  }
  return invoke<BlueprintBundle>("sync_blueprints_with_design", { bundle, summary });
}

export async function syncDesignMarkdown(
  bundle: BlueprintBundle,
  designMd: string,
  summary?: StitchZipSummary | null
): Promise<BlueprintBundle> {
  if (!isTauriRuntime()) {
    return bundle;
  }
  return invoke<BlueprintBundle>("sync_design_markdown", {
    bundle,
    designMd,
    summary: summary ?? null,
  });
}

export async function validateBlueprintsForExport(
  bundle: BlueprintBundle
): Promise<PreExportValidationResult> {
  if (!isTauriRuntime()) {
    return { passed: true, blockingCount: 0, diagnostics: [] };
  }
  return invoke<PreExportValidationResult>("validate_blueprints_for_export", { bundle });
}

export async function pickStitchZipFile(): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  const selected = await open({
    multiple: false,
    directory: false,
    title: "Select Completed Google Stitch .zip Export",
    filters: [{ name: "Stitch Export ZIP", extensions: ["zip"] }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function parseStitchZip(
  request: ParseStitchZipRequest
): Promise<StitchZipSummary> {
  if (!isTauriRuntime()) {
    throw new Error("In-memory Stitch .zip parsing requires the PromptForge desktop runtime.");
  }
  return invoke<StitchZipSummary>("parse_stitch_zip", { request });
}

export async function onWindowDragDrop(handlers: {
  onHover: (hovering: boolean) => void;
  onDropZipPath: (zipPath: string) => void;
}): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return getCurrentWindow().onDragDropEvent((event) => {
    const payload = event.payload;
    if (payload.type === "enter" || payload.type === "over") {
      handlers.onHover(true);
    } else if (payload.type === "leave") {
      handlers.onHover(false);
    } else if (payload.type === "drop") {
      handlers.onHover(false);
      const zipPath = payload.paths.find((p) => p.toLowerCase().endsWith(".zip"));
      if (zipPath) {
        handlers.onDropZipPath(zipPath);
      }
    }
  });
}

export async function pickOutputFolder(defaultPath?: string): Promise<string | null> {
  if (!isTauriRuntime()) {
    throw new Error("Native folder picker requires the PromptForge desktop runtime.");
  }
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Select Blueprint Output Folder",
    defaultPath,
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickZipSavePath(defaultName: string): Promise<string | null> {
  if (!isTauriRuntime()) {
    throw new Error("Native Save dialog requires the PromptForge desktop runtime.");
  }
  const selected = await save({
    title: "Export Blueprints as ZIP",
    defaultPath: `${defaultName}.zip`,
    filters: [{ name: "ZIP Archive", extensions: ["zip"] }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function saveAllBlueprints(
  request: SaveBlueprintsRequest
): Promise<SaveBlueprintsResult> {
  if (!isTauriRuntime()) {
    throw new Error("Saving to disk requires the PromptForge desktop runtime.");
  }
  return invoke<SaveBlueprintsResult>("save_all_blueprints", { request });
}

export async function exportBlueprintsZip(
  zipPath: string,
  bundle: BlueprintBundle,
  selectedFiles?: string[]
): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error("ZIP export requires the PromptForge desktop runtime.");
  }
  return invoke<string>("export_blueprints_zip", {
    zipPath,
    bundle,
    selectedFiles: selectedFiles ?? null,
  });
}

export async function openOutputFolder(path: string): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error("Opening File Explorer requires the PromptForge desktop runtime.");
  }
  await invoke("open_output_folder", { path });
}

export async function revealInExplorer(path: string): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error("Revealing files in Explorer requires the PromptForge desktop runtime.");
  }
  await invoke("reveal_in_explorer", { path });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isValidProjectContext(value: unknown): value is SavedProjectDraft["context"] {
  if (!isRecord(value)) return false;
  return (
    typeof value.appName === "string" &&
    typeof value.appIdea === "string" &&
    typeof value.targetPlatform === "string" &&
    typeof value.primaryLanguage === "string" &&
    (value.secondaryLanguage === undefined || typeof value.secondaryLanguage === "string") &&
    typeof value.complexityTier === "string" &&
    typeof value.authSecurity === "string" &&
    (value.extraNotes === undefined || typeof value.extraNotes === "string")
  );
}

function isValidBlueprintBundle(value: unknown): value is SavedProjectDraft["blueprints"] {
  if (!isRecord(value)) return false;
  return (
    typeof value.specMd === "string" &&
    typeof value.planMd === "string" &&
    typeof value.tasksMd === "string" &&
    typeof value.agentsMd === "string" &&
    (value.promptsMd === undefined || typeof value.promptsMd === "string") &&
    (value.designMd === undefined || value.designMd === null || typeof value.designMd === "string") &&
    typeof value.stitchGlobalPrompt === "string" &&
    isStringArray(value.stitchScreenPrompts)
  );
}

function isValidSavedProjectDraft(value: unknown): value is SavedProjectDraft {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.trim().length > 0 &&
    typeof value.name === "string" &&
    typeof value.updatedAtMs === "number" &&
    Number.isFinite(value.updatedAtMs) &&
    (value.outputFolder === undefined || value.outputFolder === null || typeof value.outputFolder === "string") &&
    isValidProjectContext(value.context) &&
    isValidBlueprintBundle(value.blueprints) &&
    (value.stitchSummary === undefined || value.stitchSummary === null || isRecord(value.stitchSummary))
  );
}

function readBrowserFallbackDrafts(): SavedProjectDraft[] {
  try {
    const raw = window.localStorage.getItem(BROWSER_FALLBACK_DRAFTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isValidSavedProjectDraft)
      .map((d) => ({
        ...d,
        blueprints: {
          ...d.blueprints,
          promptsMd: typeof d.blueprints.promptsMd === "string" ? d.blueprints.promptsMd : "",
        },
      }))
      .slice(0, MAX_SAVED_DRAFTS);
  } catch {
    return [];
  }
}

export async function listProjectDrafts(): Promise<SavedProjectDraft[]> {
  if (!isTauriRuntime()) {
    return readBrowserFallbackDrafts();
  }
  return invoke<SavedProjectDraft[]>("list_project_drafts");
}

export async function saveProjectDraft(
  draft: SaveDraftInput
): Promise<SavedProjectDraft[]> {
  if (!isTauriRuntime()) {
    const existing = readBrowserFallbackDrafts();
    const id =
      draft.id?.trim() ||
      draft.context.appName.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, "-") ||
      "promptforge-project";
    const entry: SavedProjectDraft = {
      id,
      name: draft.context.appName.trim() || "Untitled Blueprint",
      updatedAtMs: Date.now(),
      outputFolder: draft.outputFolder ?? null,
      context: draft.context,
      blueprints: draft.blueprints,
      stitchSummary: draft.stitchSummary ?? null,
    };
    const next = [entry, ...existing.filter((d) => d.id !== id)].slice(0, MAX_SAVED_DRAFTS);
    try {
      window.localStorage.setItem(BROWSER_FALLBACK_DRAFTS_KEY, JSON.stringify(next));
    } catch {
      // Ignore browser storage quota errors
    }
    return next;
  }
  return invoke<SavedProjectDraft[]>("save_project_draft", { draft });
}

export async function deleteProjectDraft(draftId: string): Promise<SavedProjectDraft[]> {
  if (!isTauriRuntime()) {
    const next = readBrowserFallbackDrafts().filter((d) => d.id !== draftId);
    try {
      window.localStorage.setItem(BROWSER_FALLBACK_DRAFTS_KEY, JSON.stringify(next));
    } catch {
      // Ignore browser storage quota errors
    }
    return next;
  }
  return invoke<SavedProjectDraft[]>("delete_project_draft", { draftId });
}

export async function minimizeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().minimize();
}

export async function toggleMaximizeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().toggleMaximize();
}

export async function isWindowMaximized(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return getCurrentWindow().isMaximized();
}

export async function onWindowResized(callback: () => void): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return getCurrentWindow().onResized(callback);
}

export async function closeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().close();
}
