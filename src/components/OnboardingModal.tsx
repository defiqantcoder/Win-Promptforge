import { useState, type FormEvent } from "react";
import { pickOutputFolder, setApiKey } from "../lib/tauri";
import { CheckIcon, CloseIcon, FolderIcon, KeyIcon, SparkSolidIcon } from "./Icons";
import { InfoTooltip } from "./InfoTooltip";

interface OnboardingModalProps {
  hasApiKey: boolean;
  defaultFolder: string | null;
  onSelectFolder: (folder: string) => void;
  onKeySaved: () => void;
  onClose: () => void;
}

export function OnboardingModal({
  hasApiKey,
  defaultFolder,
  onSelectFolder,
  onKeySaved,
  onClose,
}: OnboardingModalProps) {
  const [draftKey, setDraftKey] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSaveKey(event: FormEvent) {
    event.preventDefault();
    const trimmed = draftKey.trim();
    if (!trimmed) {
      setError("Please paste a valid Gemini API key.");
      return;
    }
    setSavingKey(true);
    setError(null);
    try {
      await setApiKey(trimmed);
      setDraftKey("");
      onKeySaved();
    } catch (err) {
      setDraftKey("");
      setError(typeof err === "string" ? err : "Failed to store API key in Windows Credential Manager.");
    } finally {
      setSavingKey(false);
    }
  }

  async function handlePickFolder() {
    try {
      const picked = await pickOutputFolder(defaultFolder ?? undefined);
      if (picked) onSelectFolder(picked);
    } catch {
      setError("Could not open Windows folder picker.");
    }
  }

  const step1Done = hasApiKey;
  const step2Done = Boolean(defaultFolder);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div
        style={{
          backgroundImage:
            "radial-gradient(ellipse 70% 40% at 50% 0%, rgba(168, 85, 247, 0.16), transparent 70%), linear-gradient(180deg, rgba(26, 19, 49, 0.97) 0%, rgba(15, 12, 27, 0.99) 100%)",
        }}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-[560px] flex-col overflow-hidden rounded-[14px] border border-[#A78BFA]/25 shadow-[0_24px_60px_rgba(5,3,14,0.82),inset_0_1px_0_rgba(255,255,255,0.08)]"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#A78BFA]/[0.12] px-6 pb-4 pt-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#C084FC]/45 bg-[#A855F7]/20 text-[#E9D5FF]">
              <SparkSolidIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 id="onboarding-title" className="font-headline text-[18px] font-semibold text-[#F5F2FF]">
                Welcome to PromptForge
              </h2>
              <p className="text-[12.5px] text-[#B4ABD0]">
                Windows 11 AI Blueprint &amp; Stitch Workstation
              </p>
            </div>
          </div>
          <InfoTooltip side="bottom" align="right" text="Skip setup for now">
            <button
              type="button"
              aria-label="Close welcome modal"
              onClick={onClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[#B4ABD0] hover:bg-grape-hover hover:text-white"
            >
              <CloseIcon />
            </button>
          </InfoTooltip>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-4">

        {/* 3-Step Horizontal Checklist */}
        <div className="grid grid-cols-3 gap-2.5">
          <div
            className={`flex items-center gap-2 rounded-[9px] border px-3 py-2 text-[12px] ${
              step1Done
                ? "border-[#10B981]/35 bg-[#10B981]/10 text-mint-status"
                : "border-[#A78BFA]/25 bg-white/[0.03] text-[#DDD6FE]"
            }`}
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-[11px] font-semibold">
              {step1Done ? <CheckIcon className="h-3 w-3" /> : "1"}
            </span>
            <span className="truncate font-medium">API Key Vault</span>
          </div>

          <div
            className={`flex items-center gap-2 rounded-[9px] border px-3 py-2 text-[12px] ${
              step2Done
                ? "border-[#10B981]/35 bg-[#10B981]/10 text-mint-status"
                : "border-[#A78BFA]/20 bg-white/[0.03] text-[#B4ABD0]"
            }`}
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-[11px] font-semibold">
              {step2Done ? <CheckIcon className="h-3 w-3" /> : "2"}
            </span>
            <span className="truncate font-medium">Output Folder</span>
          </div>

          <div className="flex items-center gap-2 rounded-[9px] border border-[#A78BFA]/20 bg-white/[0.03] px-3 py-2 text-[12px] text-[#B4ABD0]">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-[11px] font-semibold">
              3
            </span>
            <span className="truncate font-medium">Launch Studio</span>
          </div>
        </div>

        {/* Step 1: Credential Manager API Key */}
        <form onSubmit={(e) => void handleSaveKey(e)} className="flex flex-col gap-2.5 rounded-[10px] border border-[#A78BFA]/20 bg-[#141024]/80 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#F5F2FF]">
              <KeyIcon className="h-3.5 w-3.5 text-[#C4B5FD]" />
              <span>Gemini API Key (Windows Credential Manager)</span>
            </span>
            {hasApiKey && (
              <span className="rounded-full bg-[#10B981]/15 px-2 py-0.5 text-[11px] font-medium text-mint-status">
                Connected
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              placeholder={hasApiKey ? "Key saved — paste new key to replace..." : "Paste your Gemini API key..."}
              className="h-9 flex-1 rounded-[8px] border border-[#A78BFA]/25 bg-[#0F0C1B] px-3 font-mono text-[12px] text-[#F5F2FF] placeholder:text-[#7C729B] focus:border-electric-violet focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingKey}
              className="h-9 rounded-[8px] border border-[#A78BFA]/30 bg-grape-hover px-3.5 text-[12px] font-semibold text-[#F5F2FF] hover:border-electric-violet disabled:opacity-50"
            >
              {savingKey ? "Saving..." : "Save Key"}
            </button>
          </div>
          <p className="text-[11px] text-mint-status">
            Encrypted by Windows Credential Manager via Rust keyring. Never stored in React or localStorage.
          </p>
        </form>

        {/* Step 2: Default Output Folder */}
        <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[#A78BFA]/20 bg-[#141024]/80 p-3.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#F5F2FF]">
              <FolderIcon className="h-3.5 w-3.5 text-[#C4B5FD]" />
              <span>Default Blueprint Export Folder</span>
            </div>
            <p className="truncate font-mono text-[11px] text-[#8479A6]">
              {defaultFolder ?? "Not selected yet (you can also pick on Ctrl+S)"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handlePickFolder()}
            className="h-8 shrink-0 rounded-[8px] border border-[#A78BFA]/30 bg-grape-hover px-3 text-[12px] font-medium text-[#F5F2FF] hover:border-electric-violet"
          >
            Choose Folder...
          </button>
        </div>

        {error && (
          <p className="rounded-[6px] border border-dark-error-container bg-dark-error-container/30 px-3 py-1.5 text-[12px] text-dark-error">
            {error}
          </p>
        )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-[#A78BFA]/[0.12] bg-[#0A0714]/[0.38] px-6 pb-5 pt-3.5">
          <button
            type="button"
            onClick={onClose}
            style={{ backgroundImage: "linear-gradient(135deg, #9333EA 0%, #7C3AED 100%)" }}
            className="h-9 rounded-[8px] border border-[#D8B4FE]/40 px-5 text-[12.5px] font-semibold text-white shadow-[0_4px_16px_rgba(147,51,234,0.4)] hover:brightness-110"
          >
            Launch Workstation
          </button>
        </div>
      </div>
    </div>
  );
}
