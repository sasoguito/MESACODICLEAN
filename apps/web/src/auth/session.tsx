import { router } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";

import { ApiError, mesa, setAuthFailureHandler, setTokens } from "@/api/client";
import type { AuthResponse, BusinessOut, EmployeeOut, UserOut } from "@/api/types";
import { decideBootFailure } from "@/auth/bootDecision";
import {
  clearProfileCache,
  clearTokens,
  loadProfileCache,
  loadTokens,
  saveProfileCache,
  saveTokens,
  type CachedProfile,
} from "@/auth/storage";
import { rules } from "@/logic/rules";
import { ActionButton, font } from "@/ui/ui";

export type Profile = {
  user: UserOut;
  business: BusinessOut;
  employee: EmployeeOut | null;
};

type SessionValue = {
  ready: boolean;
  profile: Profile | null;
  offlineBlocked: boolean;
  signIn: (auth: AuthResponse) => Promise<void>;
  refreshProfile: () => Promise<void>;
  /** Actualiza el negocio en sesión/caché sin pedir login (caché omite photo_url). */
  applyBusiness: (business: BusinessOut) => Promise<void>;
  signOut: () => Promise<void>;
  retryBoot: () => Promise<void>;
};

const SessionContext = createContext<SessionValue | null>(null);

async function persistProfile(profile: Profile) {
  await saveProfileCache(profile);
}

function OfflineBlocked({ onRetry }: { onRetry: () => void }) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: rules.canvas,
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        gap: 16,
      }}>
      <Text style={{ fontFamily: font.bold, fontSize: 22, color: rules.ink, textAlign: "center" }}>
        Sin conexión · Reintentar
      </Text>
      <Text style={{ fontFamily: font.regular, fontSize: 16, color: rules.muted, textAlign: "center" }}>
        No pudimos cargar tu sesión. Revisa la red e inténtalo de nuevo.
      </Text>
      <ActionButton label="Reintentar" onPress={onRetry} />
    </View>
  );
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [offlineBlocked, setOfflineBlocked] = useState(false);
  const signingOut = useRef(false);

  const localSignOut = useCallback(async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    try {
      setTokens(null, null);
      await clearTokens();
      await clearProfileCache();
      setProfile(null);
      setOfflineBlocked(false);
    } finally {
      signingOut.current = false;
    }
  }, []);

  const applyProfile = useCallback(async (next: Profile) => {
    setProfile(next);
    setOfflineBlocked(false);
    await persistProfile(next);
  }, []);

  const bootWithStoredTokens = useCallback(async () => {
    const stored = await loadTokens();
    if (!stored) {
      setProfile(null);
      setOfflineBlocked(false);
      return;
    }
    setTokens(stored.accessToken, stored.refreshToken);
    try {
      const me = await mesa.me();
      await applyProfile(me);
    } catch (error) {
      const apiError =
        error instanceof ApiError
          ? { status: error.status, code: error.code }
          : { status: 0, code: "RED" };
      const cached = await loadProfileCache();
      const decision = decideBootFailure(apiError, Boolean(cached));
      if (decision.action === "use_cache" && cached) {
        setProfile(cached);
        setOfflineBlocked(false);
        return;
      }
      if (decision.action === "clear_and_login") {
        await localSignOut();
        return;
      }
      setProfile(null);
      setOfflineBlocked(true);
    }
  }, [applyProfile, localSignOut]);

  useEffect(() => {
    setAuthFailureHandler(() => {
      void (async () => {
        await localSignOut();
        router.replace("/login?razon=sesion");
      })();
    });
    return () => setAuthFailureHandler(null);
  }, [localSignOut]);

  useEffect(() => {
    let alive = true;
    (async () => {
      await bootWithStoredTokens();
      if (alive) setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [bootWithStoredTokens]);

  const value = useMemo<SessionValue>(
    () => ({
      ready,
      profile,
      offlineBlocked,
      signIn: async (auth: AuthResponse) => {
        setTokens(auth.access_token, auth.refresh_token);
        await saveTokens({ accessToken: auth.access_token, refreshToken: auth.refresh_token });
        const me = await mesa.me();
        await applyProfile(me);
      },
      refreshProfile: async () => {
        const me = await mesa.me();
        await applyProfile(me);
      },
      applyBusiness: async (business: BusinessOut) => {
        if (!profile) return;
        await applyProfile({ ...profile, business });
      },
      signOut: async () => {
        try {
          await mesa.logout();
        } catch {
          // La sesión local se cierra aunque el servidor no responda.
        }
        await localSignOut();
      },
      retryBoot: async () => {
        setReady(false);
        await bootWithStoredTokens();
        setReady(true);
      },
    }),
    [ready, profile, offlineBlocked, applyProfile, bootWithStoredTokens, localSignOut],
  );

  return (
    <SessionContext.Provider value={value}>
      {ready && offlineBlocked ? <OfflineBlocked onRetry={() => void value.retryBoot()} /> : children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession fuera de SessionProvider");
  return value;
}

export type { CachedProfile };
