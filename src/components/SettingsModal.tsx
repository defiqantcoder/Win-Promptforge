import { useState, type FormEvent } from "react";
import {
  DEFAULT_OLLAMA_BASE_URL,
  DEFAULT_OLLAMA_MODEL,
  deleteApiKey,
  listOllamaModels,
  setApiKey,
} from "../lib/tauri";
import type { AiProvider, AiProviderConfig } from "../types/promptforge";
import { CloseIcon, KeyIcon } from "./Icons";
import { InfoTooltip } from "./InfoTooltip";
import { useTooltipMode } from "./TooltipContext";

export type ThemePreset = "purple-glass" | "obsidian-mint" | "midnight";

interface SettingsModalProps {
  hasApiKey: boolean;
  aiConfig: AiProviderConfig;
  themePreset: ThemePreset;
  micaEnabled: boolean;
  onChangeAiConfig: (next: AiProviderConfig) => void;
  onChangeTheme: (preset: ThemePreset) => void;
  onToggleMica: () => void;
  onClose: () => void;
  onStatusChanged: (connected: boolean, message: string) => void;
  onNotify: (message: string, kind?: "info" | "error") => void;
}

const THEME_OPTIONS: Array<{ id: ThemePreset; name: string; swatch: string }> = [
  { id: "purple-glass", name: "Purple Glass", swatch: "#A855F7" },
  { id: "obsidian-mint", name: "Obsidian Mint", swatch: "#34D399" },
  { id: "midnight", name: "Midnight", swatch: "#60A5FA" },
];

export function SettingsModal({
  hasApiKey,
  aiConfig,
  themePreset,
  micaEnabled,
  onChangeAiConfig,
  onChangeTheme,
  onToggleMica,
  onClose,
  onStatusChanged,
  onNotify,
}: SettingsModalProps) {
  const { mode, setMode } = useTooltipMode();
  const [draftKey, setDraftKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [ollamaError, setOllamaError] = useState<string | null>(null);

  function setProvider(provider: AiProvider) {
    setError(null);
    setOllamaError(null);
    onChangeAiConfig({ ...aiConfig, provider });
  }

  async function handleRefreshOllamaModels() {
    setLoadingModels(true);
    setOllamaError(null);
    try {
      const models = await listOllamaModels(aiConfig.ollamaBaseUrl || DEFAULT_OLLAMA_BASE_URL);
      setOllamaModels(models);
      if (models.length === 0) {
        setOllamaError("Connected to Ollama, but no models are installed yet. Run: ollama pull llama3.2");
      } else {
        onNotify(`Found ${models.length} local Ollama model${models.length === 1 ? "" : "s"}.`);
        if (!aiConfig.ollamaModel.trim()) {
          onChangeAiConfig({ ...aiConfig, ollamaModel: models[0] });
        }
      }
    } catch (err) {
      setOllamaError(typeof err === "string" ? err : err instanceof Error ? err.message : "Could not reach Ollama.");
    } finally {
      setLoadingModels(false);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    const trimmed = draftKey.trim();
    if (!trimmed) {
      setError("Please enter a valid Gemini API key.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setApiKey(trimmed);
      setDraftKey("");
      onStatusChanged(true, "Gemini API key saved in Windows Credential Manager.");
      onClose();
    } catch (err) {
      setDraftKey("");
      setError(typeof err === "string" ? err : "Failed to save API key securely.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    setError(null);
    try {
      await deleteApiKey();
      setDraftKey("");
      onStatusChanged(false, "Gemini API key removed from Windows Credential Manager.");
    } catch (err) {
      setError(typeof err === "string" ? err : "Failed to remove API key.");
    } finally {
      setBusy(false);
    }
  }

  const isOllama = aiConfig.provider === "ollama";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-gutter-lg backdrop-blur-sm"
    >
      <div className="flex max-h-[calc(100vh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-dark-outline-variant bg-dark-surface-container shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-gutter-sm border-b border-dark-outline-variant/60 px-gutter-xl pb-gutter-md pt-gutter-xl">
          <div className="flex items-center gap-gutter-sm">
            <div className="flex h-8 w-8 items-center justify-center rounded-sm border border-electric-violet bg-grape-hover text-dark-primary">
              <KeyIcon />
            </div>
            <div>
              <h2 id="settings-modal-title" className="font-headline text-title-md text-dark-on-surface">
                Settings &amp; AI Provider
              </h2>
              <p className="text-body-sm text-dark-on-surface-variant">
                Gemini Vault • Local Ollama • Appearance • Tooltips
              </p>
            </div>
          </div>
          <InfoTooltip side="bottom" align="right" text="Close settings dialog">
            <button
              type="button"
              aria-label="Close settings"
              onClick={onClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-dark-on-surface-variant hover:bg-grape-hover"
            >
              <CloseIcon />
            </button>
          </InfoTooltip>
        </div>

        {/* Scrollable Body */}
        <div className="flex min-h-0 flex-1 flex-col gap-gutter-md overflow-y-auto px-gutter-xl py-gutter-md">

        {/* AI Provider Selector */}
        <div className="flex flex-col gap-2.5 rounded-default border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-label text-label-md text-dark-on-surface">AI Provider</span>
              <p className="text-[11px] text-dark-on-surface-variant">
                {isOllama
                  ? "Local Ollama server — no API key required"
                  : "Google Gemini API — key stored in Windows Credential Manager"}
              </p>
            </div>
            <div
              role="radiogroup"
              aria-label="AI provider"
              className="inline-flex h-7 items-center rounded-full border border-[#A78BFA]/[0.22] bg-[#0C0918]/80 p-[2px]"
            >
              <InfoTooltip align="right" text="Use Google Gemini API with Windows Credential Manager">
                <button
                  type="button"
                  role="radio"
                  aria-checked={!isOllama}
                  onClick={() => setProvider("gemini")}
                  className={`h-full rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                    !isOllama
                      ? "bg-grape-hover text-[#EDE9FE]"
                      : "text-[#8479A6] hover:text-[#C5BBE0]"
                  }`}
                >
                  Gemini
                </button>
              </InfoTooltip>
              <InfoTooltip align="right" text="Use a local Ollama server instead of Gemini">
                <button
                  type="button"
                  role="radio"
                  aria-checked={isOllama}
                  onClick={() => setProvider("ollama")}
                  className={`h-full rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                    isOllama
                      ? "bg-grape-hover text-mint-status"
                      : "text-[#8479A6] hover:text-[#C5BBE0]"
                  }`}
                >
                  Ollama
                </button>
              </InfoTooltip>
            </div>
          </div>
        </div>

        {/* Theme & Appearance Picker */}
        <div className="flex flex-col gap-2.5 rounded-default border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-label text-label-md text-dark-on-surface">
                Theme &amp; Appearance
              </span>
              <p className="text-[11px] text-dark-on-surface-variant">
                {micaEnabled
                  ? "Translucent Windows 11 glass blur enabled"
                  : "Reduced-blur low-GPU mode active"}
              </p>
            </div>
            <InfoTooltip
              align="right"
              text="Disable backdrop blur to lower GPU/RAM usage on 8GB laptops"
              beginnerTitle="Glass Blur (Mica Fallback)"
              beginnerText="Turns off translucent backdrop blur across overlays and headers for crisp solid surfaces and lower GPU usage."
            >
              <button
                type="button"
                aria-pressed={micaEnabled}
                onClick={onToggleMica}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  micaEnabled
                    ? "border-mint-status/40 bg-mint-status/10 text-mint-status"
                    : "border-dark-outline-variant bg-dark-surface-container-lowest text-dark-on-surface-variant hover:text-dark-on-surface"
                }`}
              >
                Glass Blur: {micaEnabled ? "On" : "Off"}
              </button>
            </InfoTooltip>
          </div>

          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme preset">
            {THEME_OPTIONS.map((t, idx) => {
              const selected = themePreset === t.id;
              const align = idx === 0 ? "left" : idx === THEME_OPTIONS.length - 1 ? "right" : "center";
              return (
                <InfoTooltip key={t.id} align={align} text={`Switch workspace theme to ${t.name}`} className="w-full">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onChangeTheme(t.id)}
                    className={`flex w-full items-center gap-2 rounded-[7px] border px-2.5 py-2 text-[12px] font-medium transition-colors ${
                      selected
                        ? "border-electric-violet bg-grape-hover text-white"
                        : "border-dark-outline-variant bg-dark-surface-container-lowest text-dark-on-surface-variant hover:text-white"
                    }`}
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: t.swatch }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{t.name}</span>
                  </button>
                </InfoTooltip>
              );
            })}
          </div>
        </div>

        {/* Hover Tooltips Toggle */}
        <div className="flex items-center justify-between gap-gutter-sm rounded-default border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md py-gutter-sm">
          <div>
            <div className="font-label text-label-md text-dark-on-surface">Hover Tooltips</div>
            <div className="text-body-sm text-dark-on-surface-variant">
              {mode === "beginner"
                ? "Beginner cards with plain-language context"
                : "Compact one-line Short pills"}
            </div>
          </div>
          <div
            role="group"
            aria-label="Hover tooltip style"
            className="inline-flex h-7 items-center rounded-full border border-[#A78BFA]/[0.22] bg-[#0C0918]/80 p-[2px]"
          >
            <button
              type="button"
              aria-pressed={mode === "beginner"}
              onClick={() => setMode("beginner")}
              className={`h-full rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                mode === "beginner"
                  ? "bg-grape-hover text-[#EDE9FE]"
                  : "text-[#8479A6] hover:text-[#C5BBE0]"
              }`}
            >
              Beginner
            </button>
            <button
              type="button"
              aria-pressed={mode === "short"}
              onClick={() => setMode("short")}
              className={`h-full rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                mode === "short"
                  ? "bg-grape-hover text-[#EDE9FE]"
                  : "text-[#8479A6] hover:text-[#C5BBE0]"
              }`}
            >
              Short
            </button>
          </div>
        </div>

        {isOllama ? (
          <>
            <div className="flex flex-col gap-gutter-md">
            <div className="rounded-default border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md text-body-sm text-mint-status">
              Prompts stay 100% local on your machine via Ollama. Make sure Ollama is running and
              your chosen model is pulled locally.
            </div>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-dark-on-surface">
                Ollama Base URL
              </span>
              <InfoTooltip text="Local or LAN Ollama server URL (default: http://localhost:11434)">
                <input
                  type="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={aiConfig.ollamaBaseUrl}
                  onChange={(e) =>
                    onChangeAiConfig({ ...aiConfig, ollamaBaseUrl: e.target.value })
                  }
                  placeholder={DEFAULT_OLLAMA_BASE_URL}
                  className="h-9 w-full rounded-default border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md font-mono text-mono-sm text-dark-on-surface placeholder:text-dark-outline focus:border-electric-violet focus:outline-none focus:ring-1 focus:ring-electric-violet"
                />
              </InfoTooltip>
            </label>

            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-dark-on-surface">Ollama Model</span>
                <InfoTooltip align="right" text="Query your Ollama server for installed models">
                  <button
                    type="button"
                    disabled={loadingModels}
                    onClick={() => void handleRefreshOllamaModels()}
                    className="rounded-full border border-dark-outline-variant bg-dark-surface-container-lowest px-2.5 py-0.5 text-[11px] font-medium text-dark-primary hover:bg-grape-hover disabled:opacity-50"
                  >
                    {loadingModels ? "Checking..." : "Refresh Models"}
                  </button>
                </InfoTooltip>
              </div>
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={aiConfig.ollamaModel}
                onChange={(e) =>
                  onChangeAiConfig({ ...aiConfig, ollamaModel: e.target.value })
                }
                placeholder={DEFAULT_OLLAMA_MODEL}
                className="h-9 w-full rounded-default border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md font-mono text-mono-sm text-dark-on-surface placeholder:text-dark-outline focus:border-electric-violet focus:outline-none focus:ring-1 focus:ring-electric-violet"
              />
              {ollamaModels.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {ollamaModels.map((modelName) => {
                    const selected = aiConfig.ollamaModel === modelName;
                    return (
                      <InfoTooltip key={modelName} text={`Select installed model ${modelName}`}>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeAiConfig({ ...aiConfig, ollamaModel: modelName })
                          }
                          className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition-colors ${
                            selected
                              ? "border-mint-status/50 bg-mint-status/15 text-mint-status"
                              : "border-dark-outline-variant bg-dark-surface-container-lowest text-dark-on-surface-variant hover:text-dark-on-surface"
                          }`}
                        >
                          {modelName}
                        </button>
                      </InfoTooltip>
                    );
                  })}
                </div>
              )}
            </div>

            {ollamaError && (
              <p className="rounded-sm border border-dark-error-container bg-dark-error-container/30 px-gutter-sm py-gutter-xs text-body-sm text-dark-error">
                {ollamaError}
              </p>
            )}
            </div>
          </>
        ) : (
          <>
            <div className="rounded-default border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md text-body-sm text-mint-status">
              Your Gemini API key is written directly to Windows Credential Manager via Rust. It is
              never returned to React, logged, or stored in localStorage.
            </div>

            <form id="settings-gemini-form" onSubmit={(e) => void handleSave(e)} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-dark-on-surface">
                  {hasApiKey ? "Replace Gemini API Key" : "Gemini API Key"}
                </span>
                <input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={draftKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                  placeholder="Paste your Gemini API key..."
                  className="h-9 rounded-default border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md font-mono text-mono-sm text-dark-on-surface placeholder:text-dark-outline focus:border-electric-violet focus:outline-none focus:ring-1 focus:ring-electric-violet"
                />
              </label>

              {error && (
                <p className="rounded-sm border border-dark-error-container bg-dark-error-container/30 px-gutter-sm py-gutter-xs text-body-sm text-dark-error">
                  {error}
                </p>
              )}
            </form>
          </>
        )}
        </div>

        {/* Pinned Footer */}
        <footer className="flex shrink-0 items-center justify-between gap-gutter-sm border-t border-dark-outline-variant/60 bg-dark-surface-container-lowest/40 px-gutter-xl pb-gutter-xl pt-gutter-md">
          {isOllama ? (
            <div className="flex w-full items-center justify-end gap-gutter-xs">
              <InfoTooltip align="right" text="Close settings and keep current Ollama configuration">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 rounded-default bg-electric-violet px-gutter-md font-label text-label-sm font-semibold text-dark-background hover:bg-dark-primary-container"
                >
                  Done
                </button>
              </InfoTooltip>
            </div>
          ) : (
            <>
              {hasApiKey ? (
                <InfoTooltip align="left" text="Delete stored Gemini API key from Windows Credential Manager">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDelete()}
                    className="h-8 rounded-default border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md font-label text-label-sm text-dark-error hover:bg-grape-hover disabled:opacity-50"
                  >
                    Remove Key
                  </button>
                </InfoTooltip>
              ) : (
                <span className="font-label text-label-sm text-amber-warning">No key stored</span>
              )}

              <div className="flex items-center gap-gutter-xs">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="h-8 rounded-default border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md font-label text-label-sm text-dark-on-surface-variant hover:bg-grape-hover"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="settings-gemini-form"
                  disabled={busy}
                  className="h-8 rounded-default bg-electric-violet px-gutter-md font-label text-label-sm font-semibold text-dark-background hover:bg-dark-primary-container disabled:opacity-50"
                >
                  {busy ? "Saving..." : "Save to Vault"}
                </button>
              </div>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
