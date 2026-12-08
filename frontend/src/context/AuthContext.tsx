import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiClient, registerUnauthorizedHandler } from '../api/client';
import { hasRoleAccess } from '../auth/rbac';
import type { EmployeeOut, EmployeeRole } from '../types/api';

const TOKEN_STORAGE_KEY = 'smartbin_ops_token';

interface AuthContextValue {
  token: string | null;
  employee: EmployeeOut | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  signIn: (email: string, password: string) => Promise<EmployeeOut>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasRole: (allowedRoles?: readonly EmployeeRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage write failures
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(readStoredToken);
  const [employee, setEmployee] = useState<EmployeeOut | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(readStoredToken()));

  const clearSession = useCallback(() => {
    writeStoredToken(null);
    setToken(null);
    setEmployee(null);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(clearSession);
    return () => registerUnauthorizedHandler(null);
  }, [clearSession]);

  useEffect(() => {
    let active = true;
    if (!token) {
      setEmployee(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    apiClient
      .getMe(token)
      .then((profile) => {
        if (active) {
          setEmployee(profile);
        }
      })
      .catch(() => {
        if (active) {
          clearSession();
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [token, clearSession]);

  const signIn = useCallback(async (email: string, password: string): Promise<EmployeeOut> => {
    const res = await apiClient.login(email, password);
    writeStoredToken(res.access_token);
    setToken(res.access_token);
    setEmployee(res.employee);
    setIsLoading(false);
    return res.employee;
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    const activeToken = token;
    clearSession();
    if (activeToken) {
      try {
        await apiClient.logout(activeToken);
      } catch {
        // Session is already cleared client-side
      }
    }
  }, [token, clearSession]);

  const refreshProfile = useCallback(async (): Promise<void> => {
    if (!token) return;
    const profile = await apiClient.getMe(token);
    setEmployee(profile);
  }, [token]);

  const hasRole = useCallback(
    (allowedRoles?: readonly EmployeeRole[]) => hasRoleAccess(employee?.role, allowedRoles),
    [employee?.role],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      employee,
      isLoading,
      isAuthenticated: Boolean(token && employee),
      signIn,
      signOut,
      refreshProfile,
      hasRole,
    }),
    [token, employee, isLoading, signIn, signOut, refreshProfile, hasRole],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
