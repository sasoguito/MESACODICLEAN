/** Server / fallback guide keys → UI panel index (cuenta_pey shares API key panel). */
export const PEY_UI_STEP_BY_KEY: Record<string, number> = {
  cuenta_pey: 0,
  api_key: 0,
  api: 0,
  clabe: 1,
  webhook: 2,
  verificar: 3,
  test: 3,
  done: 4,
};

export const PEY_TOTAL_STEPS = 5;

export function peyUiStepForKey(key: string, hasVerificationIntent = false): number {
  if (key === "verificar" && hasVerificationIntent) return 4;
  return PEY_UI_STEP_BY_KEY[key] ?? 0;
}

export function peyStepFromOnboarding(input: {
  state?: string | null;
  steps: { key: string; status: string }[];
  verification_intent?: unknown;
}): number {
  if (input.state === "vinculado") return PEY_TOTAL_STEPS - 1;
  const hasIntent = Boolean(input.verification_intent);
  const current = input.steps.find((item) => item.status === "current");
  if (current) return peyUiStepForKey(current.key, hasIntent);
  for (let i = input.steps.length - 1; i >= 0; i -= 1) {
    const item = input.steps[i];
    if (item?.status === "done") {
      const mapped = peyUiStepForKey(item.key, hasIntent);
      return Math.min(mapped + (item.key === "verificar" ? 0 : 1), PEY_TOTAL_STEPS - 1);
    }
  }
  return 0;
}
