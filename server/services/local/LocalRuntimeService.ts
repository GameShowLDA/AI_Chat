import { spawn } from 'node:child_process';
import type { ChatRequestBody, LocalModelRecord } from '../../types.js';

export class LocalRuntimeService {
  async streamChat(model: LocalModelRecord, body: ChatRequestBody, onChunk: (content: string) => void, signal: AbortSignal): Promise<void> {
    if (model.kind === 'mlx') {
      return this.streamMlx(model, body, onChunk, signal);
    }
    return this.streamLlamaCpp(model, body, onChunk, signal);
  }

  private streamLlamaCpp(model: LocalModelRecord, body: ChatRequestBody, onChunk: (content: string) => void, signal: AbortSignal): Promise<void> {
    const command = process.env.LLAMA_CPP_BIN || process.env.LLAMA_CLI || 'llama-cli';
    const args = [
      '-m',
      model.path,
      '-p',
      this.prompt(body.messages),
      '-n',
      String(body.maxTokens || 2048),
      '--ctx-size',
      String(body.numCtx || 8192),
      '--temp',
      String(body.temperature ?? 0.6)
    ];
    return this.spawnAndStream(command, args, onChunk, signal, [
      'Не найден локальный runtime для GGUF.',
      'Установите llama.cpp и добавьте llama-cli в PATH или задайте LLAMA_CPP_BIN.',
      'Приложение продолжает работать без Ollama; ошибка относится только к запуску выбранной локальной модели.'
    ].join('\n'));
  }

  private streamMlx(model: LocalModelRecord, body: ChatRequestBody, onChunk: (content: string) => void, signal: AbortSignal): Promise<void> {
    if (process.platform !== 'darwin') {
      throw new Error('MLX runtime поддерживается только на macOS Apple Silicon. Для Windows/Linux импортируйте GGUF и используйте llama.cpp.');
    }
    const command = process.env.MLX_LM_BIN || 'python3';
    const args = process.env.MLX_LM_BIN
      ? ['generate', '--model', model.path, '--prompt', this.prompt(body.messages), '--max-tokens', String(body.maxTokens || 2048)]
      : ['-m', 'mlx_lm', 'generate', '--model', model.path, '--prompt', this.prompt(body.messages), '--max-tokens', String(body.maxTokens || 2048)];
    return this.spawnAndStream(command, args, onChunk, signal, 'Не найден MLX runtime. Установите mlx-lm или задайте MLX_LM_BIN.');
  }

  private spawnAndStream(
    command: string,
    args: string[],
    onChunk: (content: string) => void,
    signal: AbortSignal,
    missingRuntimeMessage: string
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, { shell: false, windowsHide: true });
      let stderr = '';
      const abort = () => child.kill('SIGTERM');
      signal.addEventListener('abort', abort, { once: true });
      child.stdout.on('data', (chunk: Buffer) => onChunk(chunk.toString('utf8')));
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.on('error', () => reject(new Error(missingRuntimeMessage)));
      child.on('close', (code) => {
        signal.removeEventListener('abort', abort);
        if (signal.aborted) {
          resolve();
          return;
        }
        if (code === 0) resolve();
        else reject(new Error(stderr.trim() || `Локальный runtime завершился с кодом ${code ?? 'ошибка'}.`));
      });
    });
  }

  private prompt(messages: ChatRequestBody['messages']): string {
    return messages
      .map((message) => {
        const role = message.role === 'assistant' ? 'Assistant' : message.role === 'system' ? 'System' : 'User';
        return `${role}: ${message.content}`;
      })
      .join('\n\n')
      .concat('\n\nAssistant:');
  }
}
