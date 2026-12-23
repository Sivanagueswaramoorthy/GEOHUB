import { useState, useEffect, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { apiClient } from '../api/client';

export interface EffectiveModulesState {
  modules: Record<string, boolean>;
  loading: boolean;
  isModuleEnabled: (key: string) => boolean;
  refresh: () => Promise<void>;
}

const DEFAULT_EFFECTIVE_MODULES: Record<string, boolean> = {
  events: true,
  members: true,
  squads: true,
  finance: true,
  qr_attendance: true,
  archives: true,
  campaigns: true,
  forum: true,
  documents: true,
};

export function useEffectiveModules(): EffectiveModulesState {
  const { currentUser, isAuthenticated } = useApp();
  const [modules, setModules] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);

  const fetchModules = useCallback(async () => {
    if (!isAuthenticated || !currentUser) {
      setModules({});
      return;
    }

    if (currentUser.role === 'super_admin') {
      // SuperAdmin always has effective access to every canonical module
      setModules({ ...DEFAULT_EFFECTIVE_MODULES });
      return;
    }

    setLoading(true);
    try {
      const res: any = await apiClient.getEffectiveModules();
      if (res && typeof res === 'object') {
        const resolved = res.modules && typeof res.modules === 'object' ? res.modules : res;
        setModules({ ...DEFAULT_EFFECTIVE_MODULES, ...resolved });
      }
    } catch {
      // Fallback: all enabled by default in offline/local mode
      setModules({ ...DEFAULT_EFFECTIVE_MODULES });
    } finally {
      setLoading(false);
    }
  }, [currentUser, isAuthenticated]);

  useEffect(() => {
    fetchModules();
  }, [fetchModules]);

  const isModuleEnabled = useCallback(
    (key: string): boolean => {
      if (currentUser?.role === 'super_admin') return true;
      if (typeof modules[key] === 'boolean') {
        return modules[key];
      }
      return true; // Default permissive fallback
    },
    [currentUser?.role, modules]
  );

  return {
    modules,
    loading,
    isModuleEnabled,
    refresh: fetchModules,
  };
}
