import { useCallback, useEffect, useRef, useState } from "react";
import {
  BlueprintConsole,
  getFileNameForTab,
  getMarkdownForTab,
  type FileTab,
} from "./components/BlueprintConsole";
import { ComplexityTierModal } from "./components/ComplexityTierModal";
import { ExportConfirmModal } from "./components/ExportConfirmModal";
import { InputDeck } from "./components/InputDeck";
import { OnboardingModal } from "./components/OnboardingModal";
import { RecentDraftsModal } from "./components/RecentDraftsModal";
import { SettingsModal, type ThemePreset } from "./components/SettingsModal";
import { ShortcutsModal } from "./components/ShortcutsModal";
import { TitleBar, type TitleBarActions } from "./components/TitleBar";
import { useTooltipMode } from "./components/TooltipContext";
import {
  applyAcceptDiff,
  applyRevertDiff,
  applySectionReplacement,
  mergeSyncedDesignState,
  type EnhanceSelectionTarget,
} from "./lib/diffState";
import {
  DEFAULT_AUTH_SECURITY,
  DEFAULT_BLUEPRINTS,
  syncStitchScreensIntoPrompts,
  syncStitchScreensIntoTasks,
} from "./lib/stackMeta";
import {
  DEFAULT_OLLAMA_BASE_URL,
  DEFAULT_OLLAMA_MODEL,
  deleteProjectDraft,
  enhanceStitchPrompts,
  expandField,
  exportBlueprintsZip,
  generateBlueprints,
  hasApiKey,
  listProjectDrafts,
  openOutputFolder,
  parseStitchZip,
  pickOutputFolder,
  pickStitchZipFile,
  pickZipSavePath,
  revealInExplorer,
  saveProjectDraft,
  syncBlueprintsWithDesign,
  syncDesignMarkdown,
} from "./lib/tauri";
import type {
  AiProviderConfig,
  BlueprintBundle,
  BlueprintTab,
  ExpandableField,
  FieldDiff,
  ParseStitchZipRequest,
  ProjectContext,
  SaveBlueprintsResult,
  SavedProjectDraft,
  StitchZipSummary,
} from "./types/promptforge";

interface WorkspaceSnapshot {
  context: ProjectContext;
  blueprints: BlueprintBundle;
}

const MAX_HISTORY = 20;
const TAB_ORDER: BlueprintTab[] = [
  "spec",
  "plan",
  "tasks",
  "agents",
  "prompts",
  "design",
  "stitch",
];
const THEME_STORAGE_KEY = "promptforge.themePreset.v1";
const MICA_STORAGE_KEY = "promptforge.micaEnabled.v1";

const INITIAL_CONTEXT: ProjectContext = {
  appName: "PromptForge",
  appIdea:
    "A lightweight native Windows 11 desktop workstation that transforms plain-language app ideas into structured AI-ready blueprints and Google Stitch UI prompts.",
  targetPlatform: "Windows",
  primaryLanguage: "Rust",
  secondaryLanguage: "TypeScript / React",
  complexityTier: "Balanced",
  authSecurity: DEFAULT_AUTH_SECURITY,
};

function loadInitialTheme(): ThemePreset {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "purple-glass" || saved === "obsidian-mint" || saved === "midnight") {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return "purple-glass";
}

const AI_PROVIDER_STORAGE_KEY = "promptforge.aiProvider.v1";

function loadInitialAiConfig(): AiProviderConfig {
  try {
    const raw = window.localStorage.getItem(AI_PROVIDER_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === "object" && parsed !== null) {
        const obj = parsed as Record<string, unknown>;
        return {
          provider: obj.provider === "ollama" ? "ollama" : "gemini",
          ollamaBaseUrl:
            typeof obj.ollamaBaseUrl === "string" && obj.ollamaBaseUrl.trim()
              ? obj.ollamaBaseUrl
              : DEFAULT_OLLAMA_BASE_URL,
          ollamaModel:
            typeof obj.ollamaModel === "string" && obj.ollamaModel.trim()
              ? obj.ollamaModel
              : DEFAULT_OLLAMA_MODEL,
        };
      }
    }
  } catch {
    // Ignore storage access or malformed JSON errors
  }
  return {
    provider: "gemini",
    ollamaBaseUrl: DEFAULT_OLLAMA_BASE_URL,
    ollamaModel: DEFAULT_OLLAMA_MODEL,
  };
}

function loadInitialMica(): boolean {
  try {
    const saved = window.localStorage.getItem(MICA_STORAGE_KEY);
    if (saved === "off") return false;
  } catch {
    // Ignore storage access errors
  }
  return true;
}

function updateBlueprintTab(
  bundle: BlueprintBundle,
  tab: FileTab,
  value: string
): BlueprintBundle {
  switch (tab) {
    case "spec":
      return { ...bundle, specMd: value };
    case "plan":
      return { ...bundle, planMd: value };
    case "tasks":
      return { ...bundle, tasksMd: value };
    case "agents":
      return { ...bundle, agentsMd: value };
    case "prompts":
      return { ...bundle, promptsMd: value };
    case "design":
      return { ...bundle, designMd: value };
  }
}

function folderBaseName(path: string): string {
  const parts = path.replace(/[\\/]+$/, "").split(/[\\/]/);
  return parts[parts.length - 1] || "core-agents";
}

function errMsg(err: unknown, fallback: string): string {
  if (typeof err === "string" && err.trim()) return err;
  if (err instanceof Error && err.message.trim()) return err.message;
  return fallback;
}

export default function App() {
  const { mode: tooltipMode, toggleMode: toggleTooltipMode } = useTooltipMode();
  const [activeDraftId, setActiveDraftId] = useState<string>("promptforge");
  const [savedDrafts, setSavedDrafts] = useState<SavedProjectDraft[]>([]);
  const [draftsHydrated, setDraftsHydrated] = useState(false);

  const [context, setContext] = useState<ProjectContext>(INITIAL_CONTEXT);
  const [blueprints, setBlueprints] = useState<BlueprintBundle>(DEFAULT_BLUEPRINTS);
  const [previousBlueprints, setPreviousBlueprints] = useState<BlueprintBundle | null>(null);
  const [stitchSummary, setStitchSummary] = useState<StitchZipSummary | null>(null);
  const [undoStack, setUndoStack] = useState<WorkspaceSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<WorkspaceSnapshot[]>([]);

  const [activeTab, setActiveTab] = useState<BlueprintTab>("spec");
  const [isRawMarkdown, setIsRawMarkdown] = useState(false);
  const [isSplitOutput, setIsSplitOutput] = useState(true);
  const [isCompareMode, setIsCompareMode] = useState(false);

  const [outputBaseDir, setOutputBaseDir] = useState<string | null>(null);
  const [lastSavedFolder, setLastSavedFolder] = useState<string | null>(null);

  const [keyConnected, setKeyConnected] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [tierHelpOpen, setTierHelpOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [draftsModalOpen, setDraftsModalOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(() => {
    try {
      return window.localStorage.getItem("promptforge.onboarded.v1") !== "1";
    } catch {
      return false;
    }
  });
  const [themePreset, setThemePreset] = useState<ThemePreset>(loadInitialTheme);
  const [micaEnabled, setMicaEnabled] = useState<boolean>(loadInitialMica);
  const [aiConfig, setAiConfig] = useState<AiProviderConfig>(loadInitialAiConfig);

  useEffect(() => {
    try {
      window.localStorage.setItem(AI_PROVIDER_STORAGE_KEY, JSON.stringify(aiConfig));
    } catch {
      // Ignore storage quota errors
    }
  }, [aiConfig]);

  const [pendingDiffs, setPendingDiffs] = useState<Partial<Record<ExpandableField, FieldDiff>>>({});
  const [isGenerating, setIsGenerating] = useState(false);
  const [isParsingZip, setIsParsingZip] = useState(false);
  const [isEnhancingStitch, setIsEnhancingStitch] = useState(false);
  const [isFleshingOutStitch, setIsFleshingOutStitch] = useState(false);
  const [stitchCustomDescription, setStitchCustomDescription] = useState("");
  const [expandingField, setExpandingField] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: "info" | "error"; text: string } | null>(null);

  // Refs for pure Undo/Redo and hydration-safe autosave guarding
  const undoStackRef = useRef<WorkspaceSnapshot[]>(undoStack);
  const redoStackRef = useRef<WorkspaceSnapshot[]>(redoStack);
  const workspaceRef = useRef<WorkspaceSnapshot>({ context, blueprints });
  const userEditedSinceMountRef = useRef(false);
  const skipNextAutosaveRef = useRef(false);

  undoStackRef.current = undoStack;
  redoStackRef.current = redoStack;
  workspaceRef.current = { context, blueprints };

  // Mirror themePreset and micaEnabled to root document and localStorage
  useEffect(() => {
    document.documentElement.dataset.theme = themePreset;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themePreset);
    } catch {
      // Ignore storage quota errors
    }
  }, [themePreset]);

  useEffect(() => {
    const micaVal = micaEnabled ? "on" : "off";
    document.documentElement.dataset.mica = micaVal;
    try {
      window.localStorage.setItem(MICA_STORAGE_KEY, micaVal);
    } catch {
      // Ignore storage quota errors
    }
  }, [micaEnabled]);

  // Check API key status + safely reload local offline drafts from app_data_dir on startup
  useEffect(() => {
    let active = true;
    hasApiKey()
      .then((connected) => {
        if (active) setKeyConnected(connected);
      })
      .catch(() => {
        if (active) setKeyConnected(false);
      });

    listProjectDrafts()
      .then((drafts) => {
        if (!active) return;
        setSavedDrafts(drafts);
        // Never clobber edits the user already made before startup hydration finished
        if (drafts.length > 0 && !userEditedSinceMountRef.current) {
          const latest = drafts[0];
          skipNextAutosaveRef.current = true;
          invalidateDesignSync();
          setActiveDraftId(latest.id);
          setContext(latest.context);
          setBlueprints(latest.blueprints);
          setStitchSummary(latest.stitchSummary ?? null);
          if (latest.outputFolder) {
            setLastSavedFolder(latest.outputFolder);
            setOutputBaseDir(latest.outputFolder);
          }
        }
      })
      .catch(() => {
        // Safe offline fallback: keep default workspace if store is empty/unavailable
      })
      .finally(() => {
        if (active) setDraftsHydrated(true);
      });

    return () => {
      active = false;
    };
  }, []);

  // Debounced auto-save of active workspace into local 20-draft app_data_dir JSON store
  useEffect(() => {
    if (!draftsHydrated) return;
    if (!userEditedSinceMountRef.current) return;
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      saveProjectDraft({
        id: activeDraftId,
        outputFolder: lastSavedFolder ?? outputBaseDir,
        context,
        blueprints,
        stitchSummary,
      })
        .then((updatedList) => {
          setSavedDrafts(updatedList);
        })
        .catch(() => {
          // Non-fatal background persistence
        });
    }, 900);

    return () => window.clearTimeout(timer);
  }, [
    activeDraftId,
    blueprints,
    context,
    draftsHydrated,
    lastSavedFolder,
    outputBaseDir,
    stitchSummary,
  ]);

  const notify = useCallback((text: string, kind: "info" | "error" = "info") => {
    setBanner({ kind, text });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const pushHistory = useCallback((snap: WorkspaceSnapshot) => {
    const nextUndo = [...undoStackRef.current.slice(-(MAX_HISTORY - 1)), snap];
    undoStackRef.current = nextUndo;
    redoStackRef.current = [];
    setUndoStack(nextUndo);
    setRedoStack([]);
  }, []);

  const handleLoadDraft = useCallback(
    (draft: SavedProjectDraft) => {
      pushHistory(workspaceRef.current);
      userEditedSinceMountRef.current = true;
      skipNextAutosaveRef.current = true;
      invalidateDesignSync();
      setActiveDraftId(draft.id);
      setContext(draft.context);
      setBlueprints(draft.blueprints);
      setStitchSummary(draft.stitchSummary ?? null);
      setLastSavedFolder(draft.outputFolder ?? null);
      if (draft.outputFolder) {
        setOutputBaseDir(draft.outputFolder);
      }
      setPendingDiffs({});
      setIsCompareMode(false);
      notify(`Loaded offline draft "${draft.name}".`);
    },
    [notify, pushHistory]
  );

  const handleDeleteDraft = useCallback(
    async (draftId: string) => {
      try {
        const updated = await deleteProjectDraft(draftId);
        setSavedDrafts(updated);
        notify("Removed draft from local app_data_dir store.");
      } catch (err) {
        notify(errMsg(err, "Could not delete local draft."), "error");
      }
    },
    [notify]
  );

  const handleUpdateContext = useCallback(
    (patch: Partial<ProjectContext>) => {
      userEditedSinceMountRef.current = true;
      pushHistory(workspaceRef.current);
      setContext((prev) => ({ ...prev, ...patch }));
    },
    [pushHistory]
  );

  const designSyncTimerRef = useRef<number | null>(null);
  const designSyncSeqRef = useRef(0);

  const invalidateDesignSync = useCallback(() => {
    designSyncSeqRef.current += 1;
    if (designSyncTimerRef.current !== null) {
      window.clearTimeout(designSyncTimerRef.current);
      designSyncTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      designSyncSeqRef.current += 1;
      if (designSyncTimerRef.current !== null) {
        window.clearTimeout(designSyncTimerRef.current);
        designSyncTimerRef.current = null;
      }
    };
  }, []);

  const handleEditMarkdown = useCallback(
    (tab: FileTab, nextContent: string) => {
      userEditedSinceMountRef.current = true;
      invalidateDesignSync();
      const seq = designSyncSeqRef.current;
      setBlueprints((prev) => updateBlueprintTab(prev, tab, nextContent));
      if (tab === "design") {
        designSyncTimerRef.current = window.setTimeout(() => {
          designSyncTimerRef.current = null;
          if (seq !== designSyncSeqRef.current) return;
          void syncDesignMarkdown(
            workspaceRef.current.blueprints,
            nextContent,
            stitchSummary
          )
            .then((synced) => {
              if (seq !== designSyncSeqRef.current) return;
              setBlueprints((prev) => {
                if (seq !== designSyncSeqRef.current) return prev;
                return mergeSyncedDesignState(prev, synced);
              });
            })
            .catch(() => {});
        }, 450);
      }
    },
    [invalidateDesignSync, stitchSummary]
  );

  const handleUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;

    const last = stack[stack.length - 1];
    const current = workspaceRef.current;
    const nextUndo = stack.slice(0, -1);
    const nextRedo = [...redoStackRef.current.slice(-(MAX_HISTORY - 1)), current];

    userEditedSinceMountRef.current = true;
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    invalidateDesignSync();
    setContext(last.context);
    setBlueprints(last.blueprints);
    notify("Undid last change.");
  }, [invalidateDesignSync, notify]);

  const handleRedo = useCallback(() => {
    const stack = redoStackRef.current;
    if (stack.length === 0) return;

    const next = stack[stack.length - 1];
    const current = workspaceRef.current;
    const nextRedo = stack.slice(0, -1);
    const nextUndo = [...undoStackRef.current.slice(-(MAX_HISTORY - 1)), current];

    userEditedSinceMountRef.current = true;
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    setRedoStack(nextRedo);
    setUndoStack(nextUndo);
    invalidateDesignSync();
    setContext(next.context);
    setBlueprints(next.blueprints);
    notify("Redid change.");
  }, [invalidateDesignSync, notify]);

  const handleFormatVariables = useCallback(() => {
    userEditedSinceMountRef.current = true;
    pushHistory(workspaceRef.current);
    setContext((prev) => ({
      ...prev,
      appName: prev.appName.trim().replace(/\s+/g, " "),
      appIdea: prev.appIdea.trim().replace(/\s+/g, " "),
      authSecurity: prev.authSecurity.trim().replace(/\s+/g, " "),
    }));
    invalidateDesignSync();
    setBlueprints((prev) => ({
      ...prev,
      specMd: prev.specMd.trim(),
      planMd: prev.planMd.trim(),
      tasksMd: prev.tasksMd.trim(),
      agentsMd: prev.agentsMd.trim(),
      promptsMd: prev.promptsMd.trim(),
      designMd: prev.designMd ? prev.designMd.trim() : prev.designMd,
    }));
    notify("Formatted workspace variables and Markdown whitespace.");
  }, [invalidateDesignSync, notify, pushHistory]);

  const handleGenerateAll = useCallback(async () => {
    if (isGenerating) return;
    setIsGenerating(true);
    setBanner(null);
    try {
      const result = await generateBlueprints(context, aiConfig);
      userEditedSinceMountRef.current = true;
      pushHistory(workspaceRef.current);
      setPreviousBlueprints(workspaceRef.current.blueprints);
      const nextTasks = stitchSummary
        ? syncStitchScreensIntoTasks(result.tasksMd, stitchSummary)
        : result.tasksMd;
      let merged: BlueprintBundle = {
        ...result,
        tasksMd: nextTasks,
        designMd: result.designMd ?? workspaceRef.current.blueprints.designMd,
      };
      if (stitchSummary) {
        merged = await syncBlueprintsWithDesign(merged, stitchSummary);
      }
      invalidateDesignSync();
      setBlueprints(merged);
      void saveProjectDraft({
        id: activeDraftId,
        outputFolder: lastSavedFolder ?? outputBaseDir,
        context,
        blueprints: merged,
        stitchSummary,
      })
        .then(setSavedDrafts)
        .catch(() => {});
      notify(
        aiConfig.provider === "ollama"
          ? `Blueprints updated from Ollama (${aiConfig.ollamaModel || DEFAULT_OLLAMA_MODEL}) and cached offline.`
          : "Blueprints updated from Gemini and cached offline."
      );
    } catch (err) {
      notify(errMsg(err, "Failed to generate blueprints."), "error");
    } finally {
      setIsGenerating(false);
    }
  }, [
    activeDraftId,
    aiConfig,
    context,
    isGenerating,
    lastSavedFolder,
    notify,
    outputBaseDir,
    pushHistory,
    stitchSummary,
  ]);

  const handleImportStitchZip = useCallback(
    async (request: ParseStitchZipRequest) => {
      if (isParsingZip) return;
      setIsParsingZip(true);
      setBanner(null);
      try {
        const summary = await parseStitchZip(request);
        const current = workspaceRef.current;
        userEditedSinceMountRef.current = true;
        pushHistory(current);
        setPreviousBlueprints(current.blueprints);
        setStitchSummary(summary);
        const preSynced: BlueprintBundle = {
          ...current.blueprints,
          designMd: summary.designMd,
          tasksMd: syncStitchScreensIntoTasks(current.blueprints.tasksMd, summary),
          stitchScreenPrompts: syncStitchScreensIntoPrompts(
            current.blueprints.stitchScreenPrompts,
            summary
          ),
        };
        const merged = await syncBlueprintsWithDesign(preSynced, summary);
        invalidateDesignSync();
        setBlueprints(merged);
        void saveProjectDraft({
          id: activeDraftId,
          outputFolder: lastSavedFolder ?? outputBaseDir,
          context: current.context,
          blueprints: merged,
          stitchSummary: summary,
        })
          .then(setSavedDrafts)
          .catch(() => {});
        notify(
          `Parsed ${summary.zipName} in memory: ${summary.screens.length} screens & ${summary.hexColors.length} colors synced to design.md & tasks.md.`
        );
      } catch (err) {
        notify(errMsg(err, "Failed to parse Stitch .zip archive."), "error");
      } finally {
        setIsParsingZip(false);
      }
    },
    [activeDraftId, isParsingZip, lastSavedFolder, notify, outputBaseDir, pushHistory]
  );

  const handleTriggerImportStitchDialog = useCallback(async () => {
    setActiveTab("stitch");
    try {
      const zipPath = await pickStitchZipFile();
      if (!zipPath) return;
      const parts = zipPath.split(/[\\/]/);
      const fileName = parts[parts.length - 1] || "stitch-export.zip";
      await handleImportStitchZip({ zipPath, fileName });
    } catch (err) {
      notify(errMsg(err, "Could not open Stitch .zip picker."), "error");
    }
  }, [handleImportStitchZip, notify]);

  const handleExpandField = useCallback(
    async (fieldName: ExpandableField, currentValue: string) => {
      if (expandingField) return;
      setExpandingField(fieldName);
      setBanner(null);
      try {
        const result = await expandField({
          fieldName,
          currentValue,
          context,
          aiConfig,
        });
        setPendingDiffs((prev) => ({
          ...prev,
          [fieldName]: {
            suggestedValue: result.expanded_text,
            previousValue: currentValue,
            contextUsed: result.context_used,
            tradeOffs: result.trade_offs,
            rationale: result.trade_offs[0] ?? "AI suggestion ready",
          },
        }));
      } catch (err) {
        notify(errMsg(err, "AI expansion failed."), "error");
      } finally {
        setExpandingField(null);
      }
    },
    [aiConfig, context, expandingField, notify]
  );

  const handleAcceptDiff = useCallback(
    (fieldName: ExpandableField) => {
      const current = workspaceRef.current;
      const { nextContext, nextDiffs, applied } = applyAcceptDiff(
        current.context,
        pendingDiffs,
        fieldName
      );
      if (!applied) return;

      userEditedSinceMountRef.current = true;
      pushHistory(current);
      setContext(nextContext);
      setPendingDiffs(nextDiffs);
      notify(
        fieldName === "stackRecommendation"
          ? `Applied AI stack recommendation (${nextContext.primaryLanguage}${nextContext.secondaryLanguage ? ` + ${nextContext.secondaryLanguage}` : ""}).`
          : `Accepted AI suggestion for ${fieldName}.`
      );
    },
    [notify, pendingDiffs, pushHistory]
  );

  const handleRevertDiff = useCallback(
    (fieldName: ExpandableField) => {
      const current = workspaceRef.current;
      const { nextContext, nextDiffs } = applyRevertDiff(
        current.context,
        pendingDiffs,
        fieldName
      );
      userEditedSinceMountRef.current = true;
      setContext(nextContext);
      setPendingDiffs(nextDiffs);
      notify("Reverted to previous value.");
    },
    [notify, pendingDiffs]
  );

  const handleEnhanceSection = useCallback(
    async (target: EnhanceSelectionTarget) => {
      if (activeTab === "stitch" || expandingField) return;
      const fileTab: FileTab = activeTab;
      const fileName = getFileNameForTab(fileTab);
      const fullContent = getMarkdownForTab(fileTab, workspaceRef.current.blueprints);
      const hasSelection = target.text.trim().length > 0;
      const promptInput = hasSelection ? target.text : fullContent;

      setExpandingField(fileName);
      setBanner(null);
      try {
        const result = await expandField({
          fieldName: hasSelection ? `${fileName} (selected section)` : fileName,
          currentValue: promptInput,
          context: workspaceRef.current.context,
          aiConfig,
        });
        const latestContent = getMarkdownForTab(fileTab, workspaceRef.current.blueprints);
        const applied = applySectionReplacement(latestContent, target, result.expanded_text);
        if (applied.error) {
          notify(applied.error, "error");
          return;
        }
        userEditedSinceMountRef.current = true;
        pushHistory(workspaceRef.current);
        setPreviousBlueprints(workspaceRef.current.blueprints);
        invalidateDesignSync();
        setBlueprints((prev) => updateBlueprintTab(prev, fileTab, applied.content));
        const providerLabel =
          aiConfig.provider === "ollama"
            ? `Ollama (${aiConfig.ollamaModel || DEFAULT_OLLAMA_MODEL})`
            : "Gemini";
        notify(
          hasSelection
            ? `Enhanced selected section in ${fileName}.`
            : `Regenerated ${fileName} via ${providerLabel}.`
        );
      } catch (err) {
        notify(errMsg(err, `Failed to enhance ${fileName}.`), "error");
      } finally {
        setExpandingField(null);
      }
    },
    [activeTab, aiConfig, expandingField, notify, pushHistory]
  );

  const handleEnhanceStitchPrompts = useCallback(async () => {
    if (isEnhancingStitch || isFleshingOutStitch) return;
    setIsEnhancingStitch(true);
    setBanner(null);
    try {
      const current = workspaceRef.current;
      const result = await enhanceStitchPrompts({
        context: current.context,
        currentGlobalPrompt: current.blueprints.stitchGlobalPrompt,
        currentScreenPrompts: current.blueprints.stitchScreenPrompts,
        customDescription: stitchCustomDescription.trim() || null,
        aiConfig,
      });
      userEditedSinceMountRef.current = true;
      pushHistory(current);
      setPreviousBlueprints(current.blueprints);
      invalidateDesignSync();
      const merged: BlueprintBundle = {
        ...current.blueprints,
        stitchGlobalPrompt: result.stitchGlobalPrompt,
        stitchScreenPrompts: result.stitchScreenPrompts,
      };
      setBlueprints(merged);
      void saveProjectDraft({
        id: activeDraftId,
        outputFolder: lastSavedFolder ?? outputBaseDir,
        context: current.context,
        blueprints: merged,
        stitchSummary,
      })
        .then(setSavedDrafts)
        .catch(() => {});
      const providerLabel =
        aiConfig.provider === "ollama"
          ? `Ollama (${aiConfig.ollamaModel || DEFAULT_OLLAMA_MODEL})`
          : "Gemini";
      notify(
        `Enhanced Stitch suite via ${providerLabel} with ${result.stitchScreenPrompts.length} detailed screen & menu prompts.`
      );
    } catch (err) {
      notify(errMsg(err, "Failed to enhance Stitch prompts."), "error");
    } finally {
      setIsEnhancingStitch(false);
    }
  }, [
    activeDraftId,
    aiConfig,
    invalidateDesignSync,
    isEnhancingStitch,
    isFleshingOutStitch,
    lastSavedFolder,
    notify,
    outputBaseDir,
    pushHistory,
    stitchCustomDescription,
    stitchSummary,
  ]);

  const handleFleshOutStitchDescription = useCallback(async () => {
    if (isFleshingOutStitch || isEnhancingStitch) return;
    setIsFleshingOutStitch(true);
    setBanner(null);
    try {
      const result = await expandField({
        fieldName: "stitchCustomDescription",
        currentValue: stitchCustomDescription,
        context: workspaceRef.current.context,
      });
      setStitchCustomDescription(result.expanded_text);
      notify("Fleshed out custom Stitch direction via Gemini.");
    } catch (err) {
      notify(errMsg(err, "Failed to flesh out custom Stitch direction."), "error");
    } finally {
      setIsFleshingOutStitch(false);
    }
  }, [isEnhancingStitch, isFleshingOutStitch, notify, stitchCustomDescription]);

  const handleOpenExportModal = useCallback(() => {
    setExportModalOpen(true);
  }, []);

  const handleExportSaved = useCallback(
    (res: SaveBlueprintsResult) => {
      setLastSavedFolder(res.folderPath);
      void saveProjectDraft({
        id: activeDraftId,
        outputFolder: res.folderPath,
        context: workspaceRef.current.context,
        blueprints: workspaceRef.current.blueprints,
        stitchSummary,
      })
        .then(setSavedDrafts)
        .catch(() => {});
      notify(`Atomically wrote ${res.files.length} files to ${res.folderPath}`);
    },
    [activeDraftId, notify, stitchSummary]
  );

  const handleOpenOutputFolder = useCallback(async () => {
    try {
      if (lastSavedFolder) {
        await openOutputFolder(lastSavedFolder);
        return;
      }
      const picked = await pickOutputFolder(outputBaseDir ?? undefined);
      if (!picked) return;
      setOutputBaseDir(picked);
      setLastSavedFolder(picked);
      await openOutputFolder(picked);
    } catch (err) {
      notify(errMsg(err, "Could not open output folder."), "error");
    }
  }, [lastSavedFolder, notify, outputBaseDir]);

  const handleSwitchWorkspaceFolder = useCallback(async () => {
    try {
      const picked = await pickOutputFolder(outputBaseDir ?? undefined);
      if (!picked) return;
      setOutputBaseDir(picked);
      setLastSavedFolder(picked);
      notify(`Workspace folder set to ${picked}`);
    } catch (err) {
      notify(errMsg(err, "Could not select workspace folder."), "error");
    }
  }, [notify, outputBaseDir]);

  const handleExportZip = useCallback(
    async (selectedFiles?: string[]) => {
      try {
        const slug =
          workspaceRef.current.context.appName.trim().toLowerCase().replace(/\s+/g, "-") ||
          "promptforge-blueprints";
        const zipPath = await pickZipSavePath(slug);
        if (!zipPath) return;
        const saved = await exportBlueprintsZip(
          zipPath,
          workspaceRef.current.blueprints,
          selectedFiles
        );
        notify(`Atomically exported ZIP archive to ${saved}`);
      } catch (err) {
        notify(errMsg(err, "Failed to export ZIP archive."), "error");
      }
    },
    [notify]
  );

  const handleRevealActiveFile = useCallback(async () => {
    if (!lastSavedFolder) {
      setExportModalOpen(true);
      notify("Choose a destination folder and save blueprints first to reveal in File Explorer.");
      return;
    }
    const fileName = getFileNameForTab(activeTab);
    const sep = lastSavedFolder.includes("\\") ? "\\" : "/";
    const fullPath = `${lastSavedFolder.replace(/[\\/]+$/, "")}${sep}${fileName}`;
    try {
      await revealInExplorer(fullPath);
    } catch (err) {
      notify(errMsg(err, "Could not reveal file in File Explorer."), "error");
    }
  }, [activeTab, lastSavedFolder, notify]);

  const handleCopyActiveMarkdown = useCallback(async () => {
    const fileName = getFileNameForTab(activeTab);
    const currentBlueprints = workspaceRef.current.blueprints;
    const content =
      activeTab === "stitch"
        ? [currentBlueprints.stitchGlobalPrompt, ...currentBlueprints.stitchScreenPrompts].join(
            "\n\n---\n\n"
          )
        : getMarkdownForTab(activeTab, currentBlueprints);
    try {
      await navigator.clipboard.writeText(content);
      notify(`Copied ${fileName} to clipboard.`);
    } catch {
      notify("Could not access clipboard.", "error");
    }
  }, [activeTab, notify]);

  const handleCopyStitchPrompt = useCallback(async () => {
    const currentBlueprints = workspaceRef.current.blueprints;
    const combined = [
      currentBlueprints.stitchGlobalPrompt,
      ...currentBlueprints.stitchScreenPrompts,
    ].join("\n\n---\n\n");
    try {
      await navigator.clipboard.writeText(combined);
      notify("Copied Stitch UI prompts to clipboard.");
    } catch {
      notify("Could not access clipboard.", "error");
    }
  }, [notify]);

  const handleResetWorkspace = useCallback(() => {
    userEditedSinceMountRef.current = true;
    pushHistory(workspaceRef.current);
    const freshId = `draft-${Date.now()}`;
    setActiveDraftId(freshId);
    setContext(INITIAL_CONTEXT);
    invalidateDesignSync();
    setBlueprints(DEFAULT_BLUEPRINTS);
    setStitchSummary(null);
    setStitchCustomDescription("");
    setLastSavedFolder(null);
    setPendingDiffs({});
    setIsCompareMode(false);
    setActiveTab("spec");
    notify("Started a new blueprint draft (previous draft preserved in history).");
  }, [notify, pushHistory]);

  const handleToggleCompare = useCallback(() => {
    if (!previousBlueprints) {
      notify("Generate, enhance, or import a Stitch ZIP first to compare versions.");
      return;
    }
    setIsCompareMode((prev) => !prev);
  }, [notify, previousBlueprints]);

  // Global keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const mod = event.ctrlKey || event.metaKey;
      const target = event.target as HTMLElement | null;
      const inEditable =
        target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

      if (mod && event.key === "Enter") {
        event.preventDefault();
        void handleGenerateAll();
        return;
      }
      if (mod && event.shiftKey && event.key.toLowerCase() === "e") {
        event.preventDefault();
        void handleExportZip();
        return;
      }
      if (mod && event.shiftKey && event.key.toLowerCase() === "c") {
        event.preventDefault();
        void handleCopyActiveMarkdown();
        return;
      }
      if (event.shiftKey && event.altKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        handleFormatVariables();
        return;
      }
      if (event.shiftKey && event.altKey && event.key.toLowerCase() === "r") {
        event.preventDefault();
        void handleRevealActiveFile();
        return;
      }
      if (mod && !event.shiftKey) {
        const key = event.key.toLowerCase();
        if (key === "n") {
          event.preventDefault();
          handleResetWorkspace();
          return;
        }
        if (key === "b") {
          event.preventDefault();
          setDraftsModalOpen((prev) => !prev);
          return;
        }
        if (key === "o") {
          event.preventDefault();
          void handleOpenOutputFolder();
          return;
        }
        if (key === "s") {
          event.preventDefault();
          handleOpenExportModal();
          return;
        }
        if (key === "i") {
          event.preventDefault();
          void handleTriggerImportStitchDialog();
          return;
        }
        if (key === "m") {
          event.preventDefault();
          setIsRawMarkdown((prev) => !prev);
          return;
        }
        if (key === "d") {
          event.preventDefault();
          handleToggleCompare();
          return;
        }
        if (key === "e") {
          if (target instanceof HTMLTextAreaElement && isRawMarkdown) {
            event.preventDefault();
            const start = target.selectionStart;
            const end = target.selectionEnd;
            const raw = target.value.slice(start, end);
            void handleEnhanceSection(
              raw.trim().length > 0 && end > start
                ? { text: raw, range: { start, end } }
                : { text: "" }
            );
            return;
          }
          if (!inEditable) {
            event.preventDefault();
            void handleEnhanceSection({ text: window.getSelection()?.toString() ?? "" });
            return;
          }
        }
        if (key === "\\") {
          event.preventDefault();
          setIsSplitOutput((prev) => !prev);
          return;
        }
        if (key === "/") {
          event.preventDefault();
          setShortcutsOpen((prev) => !prev);
          return;
        }
        if (key === "z" && !inEditable) {
          event.preventDefault();
          handleUndo();
          return;
        }
        if (key === "y" && !inEditable) {
          event.preventDefault();
          handleRedo();
          return;
        }
        const idx = Number(event.key) - 1;
        if (idx >= 0 && idx < TAB_ORDER.length) {
          event.preventDefault();
          setActiveTab(TAB_ORDER[idx]);
        }
      }
      if (event.key === "F1") {
        event.preventDefault();
        notify(
          "PromptForge: Configure stack on the left, press Ctrl+Enter to generate, Ctrl+B for offline drafts."
        );
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    handleCopyActiveMarkdown,
    handleEnhanceSection,
    handleExportZip,
    handleFormatVariables,
    handleGenerateAll,
    handleOpenExportModal,
    handleOpenOutputFolder,
    handleRedo,
    handleResetWorkspace,
    handleRevealActiveFile,
    handleToggleCompare,
    handleTriggerImportStitchDialog,
    handleUndo,
    isRawMarkdown,
    notify,
  ]);

  const titleBarActions: TitleBarActions = {
    onNewIdea: handleResetWorkspace,
    onOpenOutputFolder: () => void handleOpenOutputFolder(),
    onSaveAllBlueprints: handleOpenExportModal,
    onExportZip: () => void handleExportZip(),
    onImportStitchZip: () => void handleTriggerImportStitchDialog(),
    onSelectRecentDraft: handleLoadDraft,
    onOpenDraftsManager: () => setDraftsModalOpen(true),
    onUndo: handleUndo,
    onRedo: handleRedo,
    onFormatVariables: handleFormatVariables,
    onGenerateAll: () => void handleGenerateAll(),
    onRegenerateActiveTab: () => void handleEnhanceSection({ text: "" }),
    onToggleCompare: handleToggleCompare,
    onCopyActiveMarkdown: () => void handleCopyActiveMarkdown(),
    onCopyStitchPrompt: () => void handleCopyStitchPrompt(),
    onToggleRawMarkdown: () => setIsRawMarkdown((prev) => !prev),
    onOpenStitchStudio: () => setActiveTab("stitch"),
    onToggleSplitOutput: () => setIsSplitOutput((prev) => !prev),
    onToggleTooltipMode: () => {
      toggleTooltipMode();
      notify(
        `Switched hover tooltips to ${tooltipMode === "beginner" ? "Short" : "Beginner"} mode.`
      );
    },
    onOpenShortcuts: () => setShortcutsOpen(true),
    onOpenDocs: () =>
      notify(
        "Workflow: Describe app → pick Target Platform & Stack → Ctrl+Enter to generate → Ctrl+S atomic export."
      ),
    onOpenAbout: () =>
      notify(
        "PromptForge v0.1.0 (Windows 11) • Tauri v2 + Rust + React 19 • Offline 20-Draft Store"
      ),
    onOpenSettings: () => setSettingsOpen(true),
    onSwitchWorkspaceFolder: () => void handleSwitchWorkspaceFolder(),
  };

  const workspaceDisplay = lastSavedFolder
    ? folderBaseName(lastSavedFolder)
    : context.appName.trim().toLowerCase().replace(/\s+/g, "-") || "core-agents";

  return (
    <div
      data-theme={themePreset}
      data-mica={micaEnabled ? "on" : "off"}
      className="flex h-screen flex-col overflow-hidden bg-dark-background text-dark-on-surface"
    >
      <TitleBar
        hasApiKey={keyConnected}
        aiProvider={aiConfig.provider}
        ollamaModel={aiConfig.ollamaModel}
        workspaceName={workspaceDisplay}
        recentDrafts={savedDrafts}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        isRawMarkdown={isRawMarkdown}
        isSplitOutput={isSplitOutput}
        isCompareMode={isCompareMode}
        tooltipMode={tooltipMode}
        actions={titleBarActions}
      />

      {banner && (
        <div
          role="status"
          className={`flex shrink-0 items-center justify-between border-b px-gutter-lg py-gutter-xs text-body-sm ${
            banner.kind === "error"
              ? "border-dark-error-container bg-dark-error-container/30 text-dark-error"
              : "border-dark-outline-variant bg-grape-hover text-mint-status"
          }`}
        >
          <span className="truncate">{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="ml-gutter-md shrink-0 font-label text-label-sm underline opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      <main className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
        {isSplitOutput && (
          <InputDeck
            context={context}
            pendingDiffs={pendingDiffs}
            isGenerating={isGenerating}
            expandingField={expandingField}
            onUpdateContext={handleUpdateContext}
            onExpandField={(field, val) => void handleExpandField(field, val)}
            onAcceptDiff={handleAcceptDiff}
            onRevertDiff={handleRevertDiff}
            onOpenTierHelp={() => setTierHelpOpen(true)}
            onGenerateAll={() => void handleGenerateAll()}
          />
        )}

        <BlueprintConsole
          activeTab={activeTab}
          blueprints={blueprints}
          previousBlueprints={previousBlueprints}
          context={context}
          stitchSummary={stitchSummary}
          stitchCustomDescription={stitchCustomDescription}
          isGenerating={isGenerating}
          isEnhancing={expandingField !== null}
          isEnhancingStitch={isEnhancingStitch}
          isFleshingOutStitch={isFleshingOutStitch}
          isParsingZip={isParsingZip}
          isRawMarkdown={isRawMarkdown}
          isCompareMode={isCompareMode}
          fullWidth={!isSplitOutput}
          onSelectTab={setActiveTab}
          onEditMarkdown={handleEditMarkdown}
          onRegenerate={() => void handleGenerateAll()}
          onSaveAll={handleOpenExportModal}
          onImportStitchZip={handleImportStitchZip}
          onChangeStitchCustomDescription={setStitchCustomDescription}
          onEnhanceStitchPrompts={() => void handleEnhanceStitchPrompts()}
          onFleshOutStitchDescription={() => void handleFleshOutStitchDescription()}
          onEnhanceSection={(target) => void handleEnhanceSection(target)}
          onToggleRawMarkdown={() => setIsRawMarkdown((prev) => !prev)}
          onRevealActiveFile={() => void handleRevealActiveFile()}
          onNotify={notify}
        />
      </main>

      {settingsOpen && (
        <SettingsModal
          hasApiKey={keyConnected}
          aiConfig={aiConfig}
          themePreset={themePreset}
          micaEnabled={micaEnabled}
          onChangeAiConfig={setAiConfig}
          onChangeTheme={setThemePreset}
          onToggleMica={() => setMicaEnabled((prev) => !prev)}
          onClose={() => setSettingsOpen(false)}
          onStatusChanged={(connected, message) => {
            setKeyConnected(connected);
            notify(message);
          }}
          onNotify={notify}
        />
      )}

      {onboardingOpen && (
        <OnboardingModal
          hasApiKey={keyConnected}
          defaultFolder={outputBaseDir}
          onSelectFolder={(folder) => setOutputBaseDir(folder)}
          onKeySaved={() => {
            setKeyConnected(true);
            notify("Gemini API key saved in Windows Credential Manager.");
          }}
          onClose={() => {
            setOnboardingOpen(false);
            try {
              window.localStorage.setItem("promptforge.onboarded.v1", "1");
            } catch {
              // Ignore storage quota errors
            }
          }}
        />
      )}

      {tierHelpOpen && (
        <ComplexityTierModal
          currentTier={context.complexityTier}
          onSelectTier={(tier) => handleUpdateContext({ complexityTier: tier })}
          onClose={() => setTierHelpOpen(false)}
        />
      )}

      {exportModalOpen && (
        <ExportConfirmModal
          appName={context.appName}
          bundle={blueprints}
          initialBaseDir={outputBaseDir}
          onBaseDirChange={setOutputBaseDir}
          onSaved={handleExportSaved}
          onExportZip={(selectedFiles) => void handleExportZip(selectedFiles)}
          onClose={() => setExportModalOpen(false)}
        />
      )}

      {draftsModalOpen && (
        <RecentDraftsModal
          drafts={savedDrafts}
          activeDraftId={activeDraftId}
          onLoadDraft={handleLoadDraft}
          onDeleteDraft={(id) => void handleDeleteDraft(id)}
          onClose={() => setDraftsModalOpen(false)}
        />
      )}

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
    </div>
  );
}
