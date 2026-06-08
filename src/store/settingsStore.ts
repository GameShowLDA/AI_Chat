import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AppSettings } from '../types/domain';

const defaultSettings: AppSettings = {
  ollamaUrl: 'http://127.0.0.1:11434',
  startupModel: '',
  contextSize: 8192,
  temperature: 0.6,
  maxTokens: 2048,
  streaming: true,
  theme: 'dark',
  autoStart: false,
  autoConnect: true,
  defaultSystemPrompt:
    'Ты Ollama Studio, локальный AI-ассистент. Отвечай на русском, структурно и с практичными примерами.'
};

interface SettingsStore {
  settings: AppSettings;
  update: (patch: Partial<AppSettings>) => void;
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      settings: defaultSettings,
      update: (patch) => set((state) => ({ settings: { ...state.settings, ...patch } }))
    }),
    { name: 'ollama-studio-settings' }
  )
);
