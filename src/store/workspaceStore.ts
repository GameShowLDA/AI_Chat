import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { OpenFile } from '../types/domain';

interface WorkspaceStore {
  rootPath: string;
  recentWorkspaces: string[];
  openFiles: OpenFile[];
  activeFilePath?: string;
  recentFiles: string[];
  terminalCwd: string;
  setRootPath: (rootPath: string) => void;
  addRecentWorkspace: (rootPath: string) => void;
  openFile: (file: OpenFile) => void;
  closeFile: (path: string) => void;
  setActiveFile: (path: string) => void;
  updateFileContent: (path: string, content: string) => void;
  markSaved: (path: string, content: string, modifiedAt?: string) => void;
  setTerminalCwd: (cwd: string) => void;
}

const defaultRoot = '';

export const useWorkspaceStore = create<WorkspaceStore>()(
  persist(
    (set) => ({
      rootPath: defaultRoot,
      recentWorkspaces: [],
      openFiles: [],
      activeFilePath: undefined,
      recentFiles: [],
      terminalCwd: defaultRoot,
      setRootPath: (rootPath) =>
        set((state) => {
          if (state.rootPath === rootPath && state.terminalCwd === rootPath) {
            return state;
          }

          return {
            rootPath,
            terminalCwd: rootPath,
            recentWorkspaces: rootPath ? [rootPath, ...state.recentWorkspaces.filter((item) => item !== rootPath)].slice(0, 10) : state.recentWorkspaces
          };
        }),
      addRecentWorkspace: (rootPath) =>
        set((state) => ({
          recentWorkspaces: [rootPath, ...state.recentWorkspaces.filter((item) => item !== rootPath)].slice(0, 10)
        })),
      openFile: (file) =>
        set((state) => ({
          openFiles: state.openFiles.some((item) => item.path === file.path) ? state.openFiles : [...state.openFiles, file],
          activeFilePath: file.path,
          recentFiles: [file.path, ...state.recentFiles.filter((item) => item !== file.path)].slice(0, 12)
        })),
      closeFile: (path) =>
        set((state) => {
          const openFiles = state.openFiles.filter((item) => item.path !== path);
          const activeFilePath = state.activeFilePath === path ? openFiles.at(-1)?.path : state.activeFilePath;
          return { openFiles, activeFilePath };
        }),
      setActiveFile: (path) => set((state) => (state.activeFilePath === path ? state : { activeFilePath: path })),
      updateFileContent: (path, content) =>
        set((state) => {
          let changed = false;
          const openFiles = state.openFiles.map((file) => {
            if (file.path !== path || file.content === content) return file;
            changed = true;
            return { ...file, content };
          });
          return changed ? { openFiles } : state;
        }),
      markSaved: (path, content, modifiedAt) =>
        set((state) => {
          let changed = false;
          const openFiles = state.openFiles.map((file) => {
            if (file.path !== path || (file.content === content && file.originalContent === content && file.modifiedAt === modifiedAt)) return file;
            changed = true;
            return { ...file, content, originalContent: content, modifiedAt };
          });
          return changed ? { openFiles } : state;
        }),
      setTerminalCwd: (cwd) => set((state) => (state.terminalCwd === cwd ? state : { terminalCwd: cwd }))
    }),
    { name: 'ollama-studio-workspace' }
  )
);
