import { extractMentionedLanguages } from "./stackMeta.ts";
import type { ExpandableField, FieldDiff, ProjectContext } from "../types/promptforge.ts";

export type PendingDiffMap = Partial<Record<ExpandableField, FieldDiff>>;

export interface EnhanceSelectionTarget {
  text: string;
  range?: { start: number; end: number };
}

export function applyAcceptDiff(
  context: ProjectContext,
  pendingDiffs: PendingDiffMap,
  fieldName: ExpandableField
): { nextContext: ProjectContext; nextDiffs: PendingDiffMap; applied: boolean } {
  const diff = pendingDiffs[fieldName];
  if (!diff) {
    return { nextContext: context, nextDiffs: pendingDiffs, applied: false };
  }

  let nextContext: ProjectContext;
  if (fieldName === "stackRecommendation") {
    const parsed = extractMentionedLanguages(diff.suggestedValue);
    nextContext = {
      ...context,
      extraNotes: diff.suggestedValue,
      ...(parsed.primary ? { primaryLanguage: parsed.primary } : {}),
      ...(parsed.secondary && parsed.secondary !== parsed.primary
        ? { secondaryLanguage: parsed.secondary }
        : {}),
    };
  } else {
    nextContext = {
      ...context,
      [fieldName]: diff.suggestedValue,
    };
  }

  const nextDiffs: PendingDiffMap = { ...pendingDiffs };
  delete nextDiffs[fieldName];
  return { nextContext, nextDiffs, applied: true };
}

export function applyRevertDiff(
  context: ProjectContext,
  pendingDiffs: PendingDiffMap,
  fieldName: ExpandableField
): { nextContext: ProjectContext; nextDiffs: PendingDiffMap } {
  const diff = pendingDiffs[fieldName];
  const nextContext =
    diff && fieldName !== "stackRecommendation"
      ? { ...context, [fieldName]: diff.previousValue }
      : context;

  const nextDiffs: PendingDiffMap = { ...pendingDiffs };
  delete nextDiffs[fieldName];
  return { nextContext, nextDiffs };
}

export function applySectionReplacement(
  fullContent: string,
  target: EnhanceSelectionTarget,
  replacement: string
): { content: string; error?: string } {
  const trimmed = target.text.trim();
  if (!trimmed) {
    return { content: replacement };
  }

  if (target.range) {
    const { start, end } = target.range;
    if (
      start >= 0 &&
      end > start &&
      end <= fullContent.length &&
      fullContent.slice(start, end) === target.text
    ) {
      return {
        content: fullContent.slice(0, start) + replacement + fullContent.slice(end),
      };
    }
    return {
      content: fullContent,
      error:
        "Document changed while enhancing selection. Re-select the section and try again.",
    };
  }

  const exactNeedle = fullContent.includes(target.text) ? target.text : trimmed;
  const firstIdx = fullContent.indexOf(exactNeedle);
  if (firstIdx === -1) {
    return {
      content: fullContent,
      error:
        "Could not locate the selected section in the document. Switch to Raw Markdown (Ctrl+M) to select an exact range.",
    };
  }

  const secondIdx = fullContent.indexOf(exactNeedle, firstIdx + 1);
  if (secondIdx !== -1) {
    return {
      content: fullContent,
      error:
        "Selected text appears multiple times in this file. Switch to Raw Markdown (Ctrl+M) to enhance the exact range.",
    };
  }

  return {
    content:
      fullContent.slice(0, firstIdx) +
      replacement +
      fullContent.slice(firstIdx + exactNeedle.length),
  };
}
