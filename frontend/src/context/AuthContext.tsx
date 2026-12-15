"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  ApiRequestError,
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
} from "@/lib/auth-api";
import {
  clearAccessToken,
  getAccessToken,
  saveAccessToken,
} from "@/lib/auth-storage";
import type { LoginPayload, UserProfile } from "@/types/auth";

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (payload: LoginPayload) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<UserProfile | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshUser = useCallback(async (): Promise<UserProfile | null> => {
    const stored = getAccessToken();
    if (!stored) {
      setToken(null);
      setUser(null);
      setIsLoading(false);
      return null;
    }

    try {
      const profile = await fetchCurrentUser(stored);
      setToken(stored);
      setUser(profile);
      return profile;
    } catch (error) {
      if (
        error instanceof ApiRequestError &&
        (error.status === 401 || error.status === 403)
      ) {
        clearAccessToken();
        setToken(null);
        setUser(null);
      }
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (payload: LoginPayload): Promise<UserProfile> => {
    const response = await loginAccount(payload);
    saveAccessToken(response.access_token, payload.remember_me);
    setToken(response.access_token);
    setUser(response.user);
    setIsLoading(false);
    return response.user;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    const activeToken = token ?? getAccessToken();
    if (activeToken) {
      try {
        await logoutAccount(activeToken);
      } catch {
        // Proceed with local session cleanup even if token already expired.
      }
    }
    clearAccessToken();
    setToken(null);
    setUser(null);
    router.replace("/login");
  }, [router, token]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isLoading,
      isAuthenticated: user !== null && token !== null,
      login,
      logout,
      refreshUser,
    }),
    [isLoading, login, logout, refreshUser, token, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return ctx;
}
