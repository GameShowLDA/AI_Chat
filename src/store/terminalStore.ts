import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface TerminalStore {
  cwd: string;
  lines: string[];
  isCollapsed: boolean;
  setCwd: (cwd: string) => void;
  appendLine: (line: string) => void;
  clear: () => void;
  toggleCollapsed: () => void;
}

const defaultCwd = '/Users/daniillukashin/OllamaTest';

export const useTerminalStore = create<TerminalStore>()(
  persist(
    (set) => ({
      cwd: defaultCwd,
      lines: ['Терминал готов.'],
      isCollapsed: false,
      setCwd: (cwd) => set({ cwd }),
      appendLine: (line) => set((state) => ({ lines: [...state.lines, line].slice(-300) })),
      clear: () => set({ lines: ['Терминал очищен.'] }),
      toggleCollapsed: () => set((state) => ({ isCollapsed: !state.isCollapsed }))
    }),
    { name: 'ollama-studio-terminal' }
  )
);
