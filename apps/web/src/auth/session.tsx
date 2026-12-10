import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { ApiError, mesa, setTokens } from "@/api/client";
import type { AuthResponse, BusinessOut, EmployeeOut, UserOut } from "@/api/types";
import { clearTokens, loadTokens, saveTokens } from "@/auth/storage";

type Profile = {
  user: UserOut;
  business: BusinessOut;
  employee: EmployeeOut | null;
};

type SessionValue = {
  ready: boolean;
  profile: Profile | null;
  signIn: (auth: AuthResponse) => Promise<void>;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);

  async function adopt(auth: AuthResponse) {
    setTokens(auth.access_token, auth.refresh_token);
    await saveTokens({ accessToken: auth.access_token, refreshToken: auth.refresh_token });
    const me = await mesa.me();
    setProfile(me);
  }

  useEffect(() => {
    let alive = true;
    (async () => {
      const stored = await loadTokens();
      if (stored) {
        setTokens(stored.accessToken, stored.refreshToken);
        try {
          const me = await mesa.me();
          if (alive) setProfile(me);
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 401) {
            if (alive) setProfile(null);
          }
          if (error instanceof ApiError && (error.status === 401 || error.code === "RED")) {
            await clearTokens();
            setTokens(null, null);
          }
        }
      }
      if (alive) setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      ready,
      profile,
      signIn: adopt,
      refreshProfile: async () => {
        const me = await mesa.me();
        setProfile(me);
      },
      signOut: async () => {
        try {
          await mesa.logout();
        } catch {
          // La sesión local se cierra aunque el servidor no responda.
        }
        setTokens(null, null);
        await clearTokens();
        setProfile(null);
      },
    }),
    [ready, profile],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession fuera de SessionProvider");
  return value;
}
