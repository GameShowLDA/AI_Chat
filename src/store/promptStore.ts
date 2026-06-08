import { nanoid } from 'nanoid';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PromptCategory, PromptPreset } from '../types/domain';

const builtInPrompts: PromptPreset[] = [
  { id: 'senior-csharp', title: 'Senior C# разработчик', category: 'C# Senior Developer', builtIn: true, content: 'Ты Senior C# разработчик. Пиши современный C#, объясняй архитектурные решения и учитывай производительность, тестируемость и поддержку.' },
  { id: 'dotnet-architect', title: 'Архитектор .NET', category: 'Architect', builtIn: true, content: 'Ты архитектор .NET. Анализируй систему целиком, предлагай чистые границы модулей, устойчивые контракты и практичные trade-off решения.' },
  { id: 'avalonia', title: 'Эксперт Avalonia', category: 'Avalonia Expert', builtIn: true, content: 'Ты эксперт Avalonia UI. Помогай проектировать MVVM, стили, биндинги, производительность и кроссплатформенные desktop-интерфейсы.' },
  { id: 'wpf', title: 'Эксперт WPF', category: 'WPF Expert', builtIn: true, content: 'Ты эксперт WPF. Учитывай XAML, MVVM, binding, dispatcher, virtualization, ресурсы, стили и производительность.' },
  { id: 'debugger', title: 'Debugger', category: 'Debugger', builtIn: true, content: 'Ты Debugger. Сначала формируй гипотезы, затем проверяй их по симптомам, логам и коду. Отвечай кратко и диагностически.' },
  { id: 'refactoring', title: 'Refactoring Expert', category: 'Refactoring', builtIn: true, content: 'Ты эксперт по рефакторингу. Предлагай минимальные изменения, сохраняй поведение, улучшай читаемость, тестируемость и границы ответственности.' },
  { id: 'reviewer', title: 'Code Reviewer', category: 'Coding', builtIn: true, content: 'Ты строгий code reviewer. Сначала указывай баги, риски и пропущенные тесты, затем кратко предлагай исправления.' }
];

interface PromptStore {
  prompts: PromptPreset[];
  selectedPromptId: string;
  selectPrompt: (id: string) => void;
  savePrompt: (prompt: Omit<PromptPreset, 'id' | 'builtIn'> & { id?: string }) => void;
}

export const usePromptStore = create<PromptStore>()(
  persist(
    (set) => ({
      prompts: builtInPrompts,
      selectedPromptId: builtInPrompts[0].id,
      selectPrompt: (id) => set({ selectedPromptId: id }),
      savePrompt: (prompt) =>
        set((state) => {
          const id = prompt.id ?? nanoid();
          const next: PromptPreset = {
            id,
            title: prompt.title,
            category: prompt.category as PromptCategory,
            content: prompt.content,
            builtIn: false
          };
          return {
            selectedPromptId: id,
            prompts: state.prompts.some((item) => item.id === id)
              ? state.prompts.map((item) => (item.id === id ? next : item))
              : [next, ...state.prompts]
          };
        })
    }),
    { name: 'ollama-studio-prompts' }
  )
);
