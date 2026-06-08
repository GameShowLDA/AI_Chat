import { env } from '../../config/env.js';
import type { ChatRequestBody, GenerateRequestBody, OllamaModel, RunningModel } from '../../types.js';

interface TagsResponse {
  models: OllamaModel[];
}

interface PsResponse {
  models: RunningModel[];
}

export class OllamaService {
  constructor(private readonly baseUrl = env.ollamaUrl) {}

  async health(url = this.baseUrl): Promise<{ running: boolean; url: string; error?: string }> {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1800) });
      return { running: response.ok, url };
    } catch (error) {
      return { running: false, url, error: error instanceof Error ? error.message : 'Ошибка подключения' };
    }
  }

  async isInstalled(): Promise<boolean> {
    const { spawn } = await import('node:child_process');
    return new Promise((resolve) => {
      const child = spawn('ollama', ['--version'], { shell: false });
      child.on('error', () => resolve(false));
      child.on('close', (code) => resolve(code === 0));
    });
  }

  async tags(url = this.baseUrl): Promise<TagsResponse> {
    return this.json<TagsResponse>(`${url}/api/tags`);
  }

  async ps(url = this.baseUrl): Promise<PsResponse> {
    return this.json<PsResponse>(`${url}/api/ps`);
  }

  async streamChat(body: ChatRequestBody, onChunk: (content: string) => void, signal: AbortSignal): Promise<void> {
    const url = `${body.ollamaUrl ?? this.baseUrl}/api/chat`;
    await this.stream(url, {
      model: body.model,
      messages: body.messages,
      stream: true,
      options: {
        temperature: body.temperature,
        num_ctx: body.numCtx,
        num_predict: body.maxTokens
      }
    }, onChunk, signal);
  }

  async streamGenerate(body: GenerateRequestBody, onChunk: (content: string) => void, signal: AbortSignal): Promise<void> {
    const url = `${body.ollamaUrl ?? this.baseUrl}/api/generate`;
    await this.stream(url, {
      model: body.model,
      prompt: body.prompt,
      system: body.system,
      stream: true,
      options: {
        temperature: body.temperature,
        num_ctx: body.numCtx,
        num_predict: body.maxTokens
      }
    }, onChunk, signal);
  }

  private async json<T>(url: string): Promise<T> {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`Ollama вернула статус ${response.status}`);
    return (await response.json()) as T;
  }

  private async stream(url: string, payload: unknown, onChunk: (content: string) => void, signal: AbortSignal): Promise<void> {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });
    if (!response.ok || !response.body) {
      const responseText = await response.text().catch(() => '');
      const detail = parseOllamaError(responseText);
      if (response.status === 400) {
        throw new Error(`Модель вернула ошибку 400. ${detail || 'Проверяю формат запроса...'}`);
      }
      throw new Error(`Ошибка Ollama: ${response.status}${detail ? ` — ${detail}` : ''}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const parsed = JSON.parse(line) as { message?: { content?: string }; response?: string; done?: boolean };
        const content = parsed.message?.content ?? parsed.response ?? '';
        if (content) onChunk(content);
        if (parsed.done) return;
      }
    }
  }

  async pull(model: string, onChunk: (chunk: string) => void): Promise<void> {
    const { spawn } = await import('node:child_process');
    await new Promise<void>((resolve, reject) => {
      const child = spawn('ollama', ['pull', model], { shell: false });
      child.stdout.on('data', (chunk: Buffer) => onChunk(chunk.toString('utf8')));
      child.stderr.on('data', (chunk: Buffer) => onChunk(chunk.toString('utf8')));
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Ollama pull завершилась с кодом ${code ?? 'ошибка'}`));
      });
    });
  }
}

function parseOllamaError(responseText: string): string {
  if (!responseText.trim()) return '';
  try {
    const parsed = JSON.parse(responseText) as { error?: string; message?: string; details?: string };
    return parsed.error ?? parsed.message ?? parsed.details ?? responseText.slice(0, 240);
  } catch {
    return responseText.slice(0, 240);
  }
}
