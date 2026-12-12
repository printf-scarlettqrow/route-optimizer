export const errorMessage = (reason: unknown, fallback: string) =>
  reason instanceof Error ? reason.message : fallback;
