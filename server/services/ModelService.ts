import { CommandService } from '../commands/CommandService.js';
import type { AvailableModel, OllamaModel, RunningModel } from '../types.js';
import { LocalModelService } from './local/LocalModelService.js';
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
  { id: 'qwen2.5-coder:7b', title: 'Qwen2.5 Coder 7B', size: '4.7 GB', context: '32K', purpose: 'Код и чат', tags: ['код', 'чат'], description: 'Быстрая модель для программирования, ревью и повседневных задач.' },
  { id: 'qwen2.5-coder:14b', title: 'Qwen2.5 Coder 14B', size: '9 GB', context: '32K', purpose: 'C#, архитектура, рефакторинг', tags: ['код', 'reasoning'], description: 'Сильная модель для программирования, C#, архитектуры и рефакторинга.' },
  { id: 'qwen2.5-coder:32b', title: 'Qwen2.5 Coder 32B', size: '20 GB', context: '32K', purpose: 'Сложный код', tags: ['код', 'reasoning'], description: 'Модель для сложной логики, проектирования и больших фрагментов кода.' },
  { id: 'deepseek-coder-v2', title: 'DeepSeek Coder V2', size: 'от 8.9 GB', context: '128K', purpose: 'Большие кодовые базы', tags: ['код', 'reasoning'], description: 'Подходит для анализа проектов и больших кодовых баз.' },
  { id: 'codellama', title: 'Code Llama', size: 'от 3.8 GB', context: '16K', purpose: 'Классические задачи кода', tags: ['код'], description: 'Надежная модель для генерации, объяснения и исправления кода.' },
  { id: 'mistral', title: 'Mistral', size: '4.1 GB', context: '8K', purpose: 'Чат и быстрые ответы', tags: ['чат'], description: 'Компактная универсальная модель для быстрых локальных ответов.' },
  { id: 'llama3', title: 'Llama 3', size: '4.7 GB', context: '8K', purpose: 'Чат и reasoning', tags: ['чат', 'reasoning'], description: 'Подходит для диалогов, идей, анализа и общего reasoning.' },
  { id: 'gemma', title: 'Gemma', size: 'от 5 GB', context: '8K', purpose: 'Чат и тексты', tags: ['чат'], description: 'Легкая универсальная модель для текстов и диалогов.' }
];

export class ModelService {
  constructor(
    private readonly ollama: OllamaService,
    private readonly commands: CommandService,
    private readonly localModels = new LocalModelService()
  ) {}

  async installed(url?: string): Promise<OllamaModel[]> {
    try {
      const response = await this.ollama.tags(url);
      return response.models;
    } catch {
      return [];
    }
  }

  async running(url?: string): Promise<RunningModel[]> {
    try {
      const response = await this.ollama.ps(url);
      return response.models;
    } catch {
      return [];
    }
  }

  async available(url?: string): Promise<AvailableModel[]> {
    const [ollamaModels, localModels] = await Promise.all([this.installed(url), this.localModels.list()]);
    return [
      ...ollamaModels.map((model) => ({
        id: `ollama:${model.name}`,
        runtime: 'ollama' as const,
        label: `[Ollama] ${model.name}`,
        name: model.name,
        size: model.size,
        details: model.details
      })),
      ...localModels.map((model) => ({
        id: `local:${model.id}`,
        runtime: 'local' as const,
        label: `[Локальная] ${model.name}`,
        name: model.name,
        size: model.size,
        local: model
      }))
    ];
  }

  catalog(): CatalogModel[] {
    return catalogModels;
  }

  remove(model: string) {
    return this.commands.run('ollama-rm', [model]);
  }

  local() {
    return this.localModels.list();
  }

  importLocal(file: Express.Multer.File) {
    return this.localModels.importUploaded(file);
  }

  validateLocal(id: string) {
    return this.localModels.validate(id);
  }

  removeLocal(id: string) {
    return this.localModels.remove(id);
  }

  openLocalFolder() {
    return this.localModels.openFolder();
  }
}
