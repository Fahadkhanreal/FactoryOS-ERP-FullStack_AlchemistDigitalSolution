'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api';
import { FactoryDatabase, User, UserRole } from './types';

interface AuthContextValue {
  user: User | null;
  db: FactoryDatabase | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  loginDemo: (role: UserRole) => Promise<User>;
  logout: () => Promise<void>;
  refreshDb: () => Promise<void>;
  resetDemo: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [db, setDb] = useState<FactoryDatabase | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshDb = useCallback(async () => {
    const currentUser = await api.getCurrentUser();
    setUser(currentUser);
    if (currentUser) {
      try {
        const snapshot = await api.getDatabaseSnapshot();
        setDb(snapshot);
      } catch {
        setDb(null);
      }
    } else {
      setDb(null);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const currentUser = await api.getCurrentUser();
        if (!mounted) return;
        setUser(currentUser);
        if (currentUser) {
          try {
            const snapshot = await api.getDatabaseSnapshot();
            if (mounted) setDb(snapshot);
          } catch {
            if (mounted) setDb(null);
          }
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const u = await api.login(email, password);
    const snapshot = await api.getDatabaseSnapshot();
    setUser(u);
    setDb(snapshot);
    return u;
  }, []);

  const loginDemo = useCallback(async (role: UserRole) => {
    const u = await api.loginAsDemoRole(role);
    const snapshot = await api.getDatabaseSnapshot();
    setUser(u);
    setDb(snapshot);
    return u;
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
  }, []);

  const resetDemo = useCallback(async () => {
    const snapshot = await api.resetDemoData();
    const currentUser = await api.getCurrentUser();
    setDb(snapshot);
    setUser(currentUser);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, db, loading, login, loginDemo, logout, refreshDb, resetDemo }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
