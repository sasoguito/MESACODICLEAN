import type { PeyOnboardingStatus } from "@/api/types";

export type CodiReadiness = {
  ready: boolean;
  missing: string[];
};

/** A partir de onboarding-status, qué falta para cobrar con CoDi. */
export function codiReadiness(onboarding: PeyOnboardingStatus | null | undefined): CodiReadiness {
  if (!onboarding) {
    return {
      ready: false,
      missing: ["Falta la API key", "Falta la CLABE", "Falta el secreto del webhook"],
    };
  }
  const pey = onboarding.pey;
  const missing: string[] = [];
  if (!pey.api_key_configured) missing.push("Falta la API key");
  if (!pey.clabe_configured) missing.push("Falta la CLABE");
  if (!pey.webhook_configured) missing.push("Falta el secreto del webhook");
  return { ready: missing.length === 0, missing };
}
