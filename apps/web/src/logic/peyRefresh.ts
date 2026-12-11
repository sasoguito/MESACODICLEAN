import { ApiError, mesa } from "@/api/client";
import type { PeyIntegrationOut, PeyOnboardingStatus } from "@/api/types";

/** True when a registered CLABE is still waiting on Pey approval. */
export function needsClabeRefresh(
  pey: Pick<PeyIntegrationOut, "clabe_configured" | "codi_status"> | null | undefined,
): boolean {
  if (!pey?.clabe_configured) return false;
  const status = (pey.codi_status || "").toUpperCase();
  return status !== "ACTIVE";
}

/**
 * Pulls live CLABE status from Pey when not yet ACTIVE.
 * Ignores soft 409 (no CLABE / no key). Returns fresh onboarding afterward.
 */
export async function refreshClabeThenOnboarding(
  onboarding?: PeyOnboardingStatus | null,
): Promise<PeyOnboardingStatus> {
  const pey = onboarding?.pey ?? (await mesa.pey().catch(() => null));
  if (needsClabeRefresh(pey)) {
    try {
      await mesa.refreshPeyBankAccount();
    } catch (err) {
      if (!(err instanceof ApiError && (err.status === 409 || err.status === 404))) {
        // Soft-fail: still return onboarding so the UI can paint.
      }
    }
  }
  return mesa.onboarding();
}
