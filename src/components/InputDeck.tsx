import type {
  ComplexityTier,
  ExpandableField,
  FieldDiff,
  ProjectContext,
} from "../types/promptforge";
import { AiSparkField } from "./AiSparkField";
import { BoltIcon, InfoIcon } from "./Icons";
import { InfoTooltip } from "./InfoTooltip";
import { LanguageStackSelector } from "./LanguageStackSelector";
import { TargetPlatformSwitcher } from "./TargetPlatformSwitcher";
import { useTooltipMode } from "./TooltipContext";

interface InputDeckProps {
  context: ProjectContext;
  pendingDiffs: Partial<Record<ExpandableField, FieldDiff>>;
  isGenerating: boolean;
  expandingField: string | null;
  onUpdateContext: (patch: Partial<ProjectContext>) => void;
  onExpandField: (fieldName: ExpandableField, currentValue: string) => void;
  onAcceptDiff: (fieldName: ExpandableField) => void;
  onRevertDiff: (fieldName: ExpandableField) => void;
  onOpenTierHelp: () => void;
  onGenerateAll: () => void;
}

const TIER_OPTIONS: Array<{
  tier: ComplexityTier;
  description: string;
  shortTip: string;
  beginnerTip: string;
}> = [
  {
    tier: "Simple",
    description: "Bulleted specs & defaults.",
    shortTip: "Concise checklists & sensible defaults.",
    beginnerTip: "Best for quick prototypes. Uses plain language and skips advanced architecture diagrams.",
  },
  {
    tier: "Balanced",
    description: "Full 4-file suite + architecture.",
    shortTip: "Structured 4-file blueprints with trade-offs.",
    beginnerTip: "Recommended default. Generates complete specs, plans, tasks, and guardrails without overwhelming jargon.",
  },
  {
    tier: "Pro",
    description: "IPC contracts & strict tests.",
    shortTip: "Deep schemas, edge cases & test plans.",
    beginnerTip: "For experienced teams. Adds strict API contracts, security threat notes, and thorough test checklists.",
  },
];

export function InputDeck({
  context,
  pendingDiffs,
  isGenerating,
  expandingField,
  onUpdateContext,
  onExpandField,
  onAcceptDiff,
  onRevertDiff,
  onOpenTierHelp,
  onGenerateAll,
}: InputDeckProps) {
  const { mode, setMode } = useTooltipMode();
  const anyExpanding = expandingField !== null;

  return (
    <section
      aria-label="Input Deck"
      className="flex flex-col gap-gutter-lg overflow-y-auto border-b border-dark-outline-variant bg-dark-surface p-gutter-lg lg:col-span-5 lg:border-b-0 lg:border-r"
    >
      {/* Header + Tooltip Verbosity Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h1 className="font-headline text-headline-md text-dark-on-surface">Input Deck</h1>
          <p className="text-body-sm text-dark-on-surface-variant">
            Configure target stack, security rules, and blueprint depth.
          </p>
        </div>

        <InfoTooltip
          align="right"
          text="Toggle between Short pills and Beginner explanation cards."
          beginnerTitle="Tooltip Mode"
          beginnerText="Beginner mode shows friendly plain-language explanations when you hover any control. Switch to Short for compact one-line tips."
        >
          <div
            role="group"
            aria-label="Tooltip verbosity"
            className="inline-flex h-7 items-center rounded-full border border-[#A78BFA]/[0.22] bg-[#0C0918]/80 p-[2px]"
          >
            <button
              type="button"
              aria-pressed={mode === "beginner"}
              onClick={() => setMode("beginner")}
              className={`h-full rounded-full px-2 font-label text-[11px] font-medium transition-colors duration-state-change ${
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
              className={`h-full rounded-full px-2 font-label text-[11px] font-medium transition-colors duration-state-change ${
                mode === "short"
                  ? "bg-grape-hover text-[#EDE9FE]"
                  : "text-[#8479A6] hover:text-[#C5BBE0]"
              }`}
            >
              Short
            </button>
          </div>
        </InfoTooltip>
      </div>

      {/* Application Name */}
      <AiSparkField
        id="app-name-field"
        label="Application Name"
        hint="Used for export folder & headers"
        tooltipShort="Project title used in subfolder exports and spec headers."
        tooltipBeginnerTitle="Application Name"
        tooltipBeginnerText="Pick a clear short name. PromptForge turns it into your export folder name and embeds it at the top of every blueprint file."
        value={context.appName}
        placeholder="e.g., PromptForge"
        context={context}
        pendingDiff={pendingDiffs.appName ?? null}
        isExpanding={expandingField === "appName"}
        disableSpark={anyExpanding && expandingField !== "appName"}
        onChange={(appName) => onUpdateContext({ appName })}
        onSpark={() => onExpandField("appName", context.appName)}
        onAcceptDiff={() => onAcceptDiff("appName")}
        onRevertDiff={() => onRevertDiff("appName")}
      />

      {/* Plain-Language App Idea */}
      <AiSparkField
        id="app-idea-field"
        label="App Idea"
        hint="Plain-language goal"
        tooltipShort="Describe what your app does in plain language."
        tooltipBeginnerTitle="Plain-Language Idea Expansion"
        tooltipBeginnerText="Write a sentence or two about what you want to build—no jargon needed. Click the spark button to let Gemini expand it into clear technical requirements."
        value={context.appIdea}
        placeholder="Describe your app in everyday language..."
        multiline
        rows={2}
        context={context}
        pendingDiff={pendingDiffs.appIdea ?? null}
        isExpanding={expandingField === "appIdea"}
        disableSpark={anyExpanding && expandingField !== "appIdea"}
        onChange={(appIdea) => onUpdateContext({ appIdea })}
        onSpark={() => onExpandField("appIdea", context.appIdea)}
        onAcceptDiff={() => onAcceptDiff("appIdea")}
        onRevertDiff={() => onRevertDiff("appIdea")}
      />

      {/* 4-Way Target Platform Switcher */}
      <TargetPlatformSwitcher
        value={context.targetPlatform}
        onChange={(targetPlatform) => onUpdateContext({ targetPlatform })}
      />

      {/* Language Selector + Pros/Cons Card */}
      <LanguageStackSelector
        primaryLanguage={context.primaryLanguage}
        secondaryLanguage={context.secondaryLanguage}
        context={context}
        isSuggesting={expandingField === "stackRecommendation"}
        pendingSuggestion={pendingDiffs.stackRecommendation ?? null}
        onChangePrimary={(primaryLanguage) => onUpdateContext({ primaryLanguage })}
        onChangeSecondary={(secondaryLanguage) => onUpdateContext({ secondaryLanguage })}
        onSuggestBestFit={() =>
          onExpandField(
            "stackRecommendation",
            `${context.primaryLanguage}${context.secondaryLanguage ? ` + ${context.secondaryLanguage}` : ""}`
          )
        }
        onAcceptSuggestion={() => onAcceptDiff("stackRecommendation")}
        onRevertSuggestion={() => onRevertDiff("stackRecommendation")}
      />

      {/* Authentication & Security with AI Spark & Diff Highlight */}
      <AiSparkField
        id="auth-security-field"
        label="Authentication & Security"
        hint="OS Vault Rules"
        tooltipShort="Routes API key through Windows Credential Manager."
        tooltipBeginnerTitle="Windows Credential Manager"
        tooltipBeginnerText="Keeps your Gemini API key encrypted inside Windows instead of saving it in a plain text file. Click the spark button to adapt these rules to your chosen OS and language."
        value={context.authSecurity}
        placeholder="Describe how secrets and user auth should be protected..."
        multiline
        rows={3}
        context={context}
        pendingDiff={pendingDiffs.authSecurity ?? null}
        isExpanding={expandingField === "authSecurity"}
        disableSpark={anyExpanding && expandingField !== "authSecurity"}
        onChange={(authSecurity) => onUpdateContext({ authSecurity })}
        onSpark={() => onExpandField("authSecurity", context.authSecurity)}
        onAcceptDiff={() => onAcceptDiff("authSecurity")}
        onRevertDiff={() => onRevertDiff("authSecurity")}
      />

      {/* Complexity Tier Selector */}
      <div className="flex flex-col gap-gutter-xs">
        <div className="flex items-center gap-1.5">
          <span className="text-[12px] font-semibold tracking-[0.01em] text-[#C5BBE0]">
            Complexity Tier
          </span>
          <InfoTooltip text="Compare Simple, Balanced, and Pro tiers">
            <button
              type="button"
              aria-label="Compare complexity tiers"
              onClick={onOpenTierHelp}
              className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[#867BA8] hover:bg-[#A78BFA]/15 hover:text-[#DDD6FE]"
            >
              <InfoIcon className="h-3.5 w-3.5" />
            </button>
          </InfoTooltip>
        </div>
        <div className="grid grid-cols-3 gap-gutter-sm">
          {TIER_OPTIONS.map(({ tier, description, shortTip, beginnerTip }) => {
            const active = context.complexityTier === tier;
            return (
              <InfoTooltip
                key={tier}
                text={shortTip}
                beginnerTitle={`${tier} Complexity`}
                beginnerText={beginnerTip}
                className="w-full"
              >
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUpdateContext({ complexityTier: tier })}
                  className={`flex w-full cursor-pointer flex-col gap-gutter-xs rounded-md border p-gutter-md text-left transition-colors duration-state-change ease-state-change hover:bg-grape-hover ${
                    active
                      ? "border-electric-violet bg-dark-surface-container"
                      : "border-dark-outline-variant bg-dark-surface-container-low"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-gutter-sm">
                    <span className="font-title text-title-md text-dark-on-surface">{tier}</span>
                    {active && (
                      <span className="font-label text-label-sm text-mint-status">Active</span>
                    )}
                  </div>
                  <p className="text-body-sm text-dark-on-surface-variant">{description}</p>
                </button>
              </InfoTooltip>
            );
          })}
        </div>
      </div>

      {/* Primary Generate CTA */}
      <div className="flex items-center justify-between gap-gutter-md pt-gutter-xs">
        <InfoTooltip
          align="left"
          text="Generate all 4 blueprints + Stitch prompts (Ctrl+Enter)."
          beginnerTitle="Generate Full Blueprint Suite"
          beginnerText="Sends your entire Input Deck to Gemini through Rust IPC and builds spec.md, plan.md, tasks.md, AGENTS.md, and Stitch UI prompts."
          className="flex-1"
        >
          <button
            type="button"
            disabled={isGenerating}
            onClick={onGenerateAll}
            style={{
              backgroundImage: "linear-gradient(135deg, #A855F7 0%, #7C3AED 100%)",
            }}
            className="inline-flex h-9 w-full items-center justify-center gap-gutter-sm rounded-default border border-[#D8B4FE]/35 px-gutter-lg text-white shadow-[0_4px_18px_rgba(168,85,247,0.38)] transition-all duration-state-change hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-40"
          >
            <BoltIcon className="h-4 w-4" />
            <span className="font-label text-label-md font-semibold">
              {isGenerating ? "Generating Blueprints..." : "Generate All Blueprints"}
            </span>
          </button>
        </InfoTooltip>
        <span className="shrink-0 font-mono text-mono-sm text-dark-outline">Ctrl + Enter</span>
      </div>
    </section>
  );
}
