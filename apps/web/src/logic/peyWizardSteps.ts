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

export type PeyGuideRow = {
  key: string;
  title: string;
  description: string;
  status: string;
  /** 0-based UI panel; badge/header display = panelStep + 1 */
  panelStep: number;
};

function mergeStatus(a: string | undefined, b: string | undefined): string {
  if (a === "current" || b === "current") return "current";
  if (a === "done" && b === "done") return "done";
  if (a === "done" || b === "done") return "current";
  return a || b || "pending";
}

/** Five unique guide rows aligned with UI panels (no duplicate badge numbers). */
export function buildPeyGuideRows(input: {
  state?: string | null;
  steps?: { key: string; title?: string; description?: string; status: string }[] | null;
}): PeyGuideRow[] {
  const vinculado = input.state === "vinculado";
  const byKey = new Map((input.steps ?? []).map((step) => [step.key, step]));
  const cuenta = byKey.get("cuenta_pey");
  const api = byKey.get("api_key") ?? byKey.get("api");
  const clabe = byKey.get("clabe");
  const webhook = byKey.get("webhook");
  const verificar = byKey.get("verificar") ?? byKey.get("test");

  return [
    {
      key: "api_key",
      title: api?.title || cuenta?.title || "API key",
      description: api?.description || cuenta?.description || "",
      status: mergeStatus(cuenta?.status, api?.status),
      panelStep: 0,
    },
    {
      key: "clabe",
      title: clabe?.title || "CLABE",
      description: clabe?.description || "",
      status: clabe?.status || "pending",
      panelStep: 1,
    },
    {
      key: "webhook",
      title: webhook?.title || "Webhook",
      description: webhook?.description || "",
      status: webhook?.status || "pending",
      panelStep: 2,
    },
    {
      key: "verificar",
      title: verificar?.title || "Prueba $0.01",
      description: verificar?.description || "",
      status: verificar?.status || "pending",
      panelStep: 3,
    },
    {
      key: "done",
      title: "Listo",
      description: "",
      status: vinculado ? "done" : "pending",
      panelStep: 4,
    },
  ];
}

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
