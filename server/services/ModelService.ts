import { CommandService } from '../commands/CommandService.js';
import type { OllamaModel, RunningModel } from '../types.js';
import { OllamaService } from './ollama/OllamaService.js';

export interface CatalogModel {
  id: string;
  title: string;
  size: string;
  context: string;
  purpose: string;
  tags: string[];
  description: string;
}

export const catalogModels: CatalogModel[] = [
  { id: 'qwen2.5-coder:7b', title: 'Qwen2.5 Coder 7B', size: '4.7 ГБ', context: '32K', purpose: 'Код и чат', tags: ['код', 'чат'], description: 'Быстрая модель для программирования, ревью и повседневных задач.' },
  { id: 'qwen2.5-coder:14b', title: 'Qwen2.5 Coder 14B', size: '9 ГБ', context: '32K', purpose: 'C#, архитектура, рефакторинг', tags: ['код', 'reasoning'], description: 'Сильная модель для программирования, хорошо подходит для C#, архитектуры и рефакторинга.' },
  { id: 'qwen2.5-coder:32b', title: 'Qwen2.5 Coder 32B', size: '20 ГБ', context: '32K', purpose: 'Сложный код', tags: ['код', 'reasoning'], description: 'Мощная модель для сложной логики, проектирования и больших фрагментов кода.' },
  { id: 'deepseek-coder-v2', title: 'DeepSeek Coder V2', size: 'от 8.9 ГБ', context: '128K', purpose: 'Большие кодовые базы', tags: ['код', 'reasoning'], description: 'Подходит для сложной логики, анализа проектов и больших кодовых баз.' },
  { id: 'codellama', title: 'Code Llama', size: 'от 3.8 ГБ', context: '16K', purpose: 'Классические задачи кода', tags: ['код'], description: 'Надежная модель для генерации, объяснения и исправления кода.' },
  { id: 'mistral', title: 'Mistral', size: '4.1 ГБ', context: '8K', purpose: 'Чат и быстрые ответы', tags: ['чат'], description: 'Компактная универсальная модель для быстрых локальных ответов.' },
  { id: 'llama3', title: 'Llama 3', size: '4.7 ГБ', context: '8K', purpose: 'Чат и reasoning', tags: ['чат', 'reasoning'], description: 'Хорошо подходит для диалогов, идей, анализа и общего reasoning.' },
  { id: 'gemma', title: 'Gemma', size: 'от 5 ГБ', context: '8K', purpose: 'Чат и тексты', tags: ['чат'], description: 'Легкая универсальная модель для текстов, диалогов и локальной работы.' }
];

export class ModelService {
  constructor(
    private readonly ollama: OllamaService,
    private readonly commands: CommandService
  ) {}

  async installed(url?: string): Promise<OllamaModel[]> {
    const response = await this.ollama.tags(url);
    return response.models;
  }

  async running(url?: string): Promise<RunningModel[]> {
    const response = await this.ollama.ps(url);
    return response.models;
  }

  catalog(): CatalogModel[] {
    return catalogModels;
  }

  remove(model: string) {
    return this.commands.run('ollama-rm', [model]);
  }
}
