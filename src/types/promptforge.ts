export type TargetPlatform = "Android" | "Web App" | "Windows" | "Ubuntu";

export type ComplexityTier = "Simple" | "Balanced" | "Pro";

export type BlueprintTab =
  | "spec"
  | "plan"
  | "tasks"
  | "agents"
  | "prompts"
  | "design"
  | "stitch";

export type ExpandableField =
  | "appName"
  | "appIdea"
  | "authSecurity"
  | "stackRecommendation"
  | "stitchCustomDescription";

export interface ProjectContext {
  appName: string;
  appIdea: string;
  targetPlatform: TargetPlatform;
  primaryLanguage: string;
  secondaryLanguage: string | null;
  complexityTier: ComplexityTier;
  authSecurity: string;
  extraNotes?: string;
}

export type AiProvider = "gemini" | "ollama";

export interface AiProviderConfig {
  provider: AiProvider;
  ollamaBaseUrl: string;
  ollamaModel: string;
}

export interface ExpandFieldRequest {
  fieldName: string;
  currentValue: string;
  context: ProjectContext;
  aiConfig?: AiProviderConfig;
}

export interface ExpandFieldResponse {
  field_name: string;
  expanded_text: string;
  context_used: string[];
  trade_offs: string[];
}

export interface FieldDiff {
  suggestedValue: string;
  previousValue: string;
  contextUsed: string[];
  tradeOffs: string[];
  rationale?: string | null;
}

export interface BlueprintBundle {
  specMd: string;
  planMd: string;
  tasksMd: string;
  agentsMd: string;
  promptsMd: string;
  designMd?: string | null;
  stitchGlobalPrompt: string;
  stitchScreenPrompts: string[];
}

export interface EnhanceStitchPromptsRequest {
  context: ProjectContext;
  currentGlobalPrompt: string;
  currentScreenPrompts: string[];
  customDescription?: string | null;
  aiConfig?: AiProviderConfig;
}

export interface EnhanceStitchPromptsResponse {
  stitchGlobalPrompt: string;
  stitchScreenPrompts: string[];
}

export interface PreExportDiagnostic {
  severity: string;
  file: string;
  code: string;
  message: string;
  remediation: string;
}

export interface PreExportValidationResult {
  passed: boolean;
  blockingCount: number;
  diagnostics: PreExportDiagnostic[];
}

export interface ParseStitchZipRequest {
  zipPath?: string | null;
  zipBase64?: string | null;
  fileName?: string | null;
}

export interface StitchColorToken {
  hex: string;
  tokenName?: string | null;
  occurrences: number;
}

export interface StitchScreenManifestItem {
  slug: string;
  title: string;
  htmlPath: string;
  hasScreenshot: boolean;
  highlights: string[];
}

export interface StitchZipSummary {
  zipName: string;
  designMd: string;
  hexColors: StitchColorToken[];
  fonts: string[];
  radii: string[];
  spacing: string[];
  screens: StitchScreenManifestItem[];
}

export interface SaveBlueprintsRequest {
  dirPath: string;
  appName: string;
  bundle: BlueprintBundle;
  selectedFiles?: string[] | null;
  createSubfolder: boolean;
  overwriteExisting: boolean;
}

export interface SaveBlueprintsResult {
  folderPath: string;
  files: string[];
  firstFilePath?: string | null;
}

export interface SavedProjectDraft {
  id: string;
  name: string;
  updatedAtMs: number;
  outputFolder?: string | null;
  context: ProjectContext;
  blueprints: BlueprintBundle;
  stitchSummary?: StitchZipSummary | null;
}

export interface SaveDraftInput {
  id?: string | null;
  outputFolder?: string | null;
  context: ProjectContext;
  blueprints: BlueprintBundle;
  stitchSummary?: StitchZipSummary | null;
}
