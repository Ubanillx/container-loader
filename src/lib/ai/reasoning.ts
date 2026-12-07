import type { CodexStatus } from "@/lib/codex/types";

export function modelReasoning(status: CodexStatus | null, model: string, preference: string | null) {
  const entry = status?.models.find((candidate) => candidate.model === model);
  const efforts = entry?.supportedReasoningEfforts?.map(({ reasoningEffort }) => reasoningEffort) ?? [];
  const runtimeDefault = model === status?.model ? status.defaultEffort : null;
  const effort = [preference, runtimeDefault, entry?.defaultReasoningEffort]
    .find((value): value is string => Boolean(value && efforts.includes(value)));
  return { efforts, effort };
}
