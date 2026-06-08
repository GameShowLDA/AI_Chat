import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type AgentExecutionStatus = 'idle' | 'analyzing' | 'reading' | 'executing' | 'streaming' | 'waiting_permission' | 'done' | 'error';

export interface AgentToolCall {
  id: string;
  label: string;
  detail: string;
  status: 'pending' | 'success' | 'error';
  createdAt: string;
}

interface AgentStore {
  currentTask: string;
  executionStatus: AgentExecutionStatus;
  toolCalls: AgentToolCall[];
  statusLines: string[];
  isBusy: boolean;
  progress: number | null;
  appendStatus: (line: string) => void;
  setBusy: (busy: boolean) => void;
  setCurrentTask: (task: string) => void;
  setExecutionStatus: (status: AgentExecutionStatus) => void;
  setProgress: (progress: number | null) => void;
  addToolCall: (call: AgentToolCall) => void;
  clearStatus: () => void;
  clearExecution: () => void;
}

export const useAgentStore = create<AgentStore>()(
  persist(
    (set) => ({
      currentTask: 'Готов к работе.',
      executionStatus: 'idle',
      toolCalls: [],
      statusLines: ['Готов к работе.'],
      isBusy: false,
      progress: null,
      appendStatus: (line) => set((state) => ({ statusLines: [...state.statusLines, line].slice(-80) })),
      setBusy: (busy) => set({ isBusy: busy }),
      setCurrentTask: (task) => set({ currentTask: task }),
      setExecutionStatus: (status) => set({ executionStatus: status }),
      setProgress: (progress) => set({ progress }),
      addToolCall: (call) => set((state) => ({ toolCalls: [...state.toolCalls, call].slice(-100) })),
      clearStatus: () => set({ statusLines: ['Готов к работе.'] }),
      clearExecution: () =>
        set({
          currentTask: 'Готов к работе.',
          executionStatus: 'idle',
          toolCalls: [],
          progress: null,
          statusLines: ['Готов к работе.']
        })
    }),
    {
      name: 'ollama-studio-agent',
      storage: createJSONStorage(() => localStorage)
    }
  )
);
