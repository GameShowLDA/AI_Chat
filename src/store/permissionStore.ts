import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { WorkspacePermissionMap } from '../types/domain';

interface PermissionStore {
  workspacePermissions: WorkspacePermissionMap;
  hasPermission: (workspaceRoot: string, key: string) => boolean;
  grant: (workspaceRoot: string, key: string) => void;
  resetWorkspace: (workspaceRoot: string) => void;
  resetAll: () => void;
}

export const usePermissionStore = create<PermissionStore>()(
  persist(
    (set, get) => ({
      workspacePermissions: {},
      hasPermission: (workspaceRoot, key) => Boolean(get().workspacePermissions[workspaceRoot]?.[key]),
      grant: (workspaceRoot, key) =>
        set((state) => ({
          workspacePermissions: {
            ...state.workspacePermissions,
            [workspaceRoot]: { ...(state.workspacePermissions[workspaceRoot] ?? {}), [key]: true }
          }
        })),
      resetWorkspace: (workspaceRoot) =>
        set((state) => {
          const next = { ...state.workspacePermissions };
          delete next[workspaceRoot];
          return { workspacePermissions: next };
        }),
      resetAll: () => set({ workspacePermissions: {} })
    }),
    { name: 'ollama-studio-permissions' }
  )
);
