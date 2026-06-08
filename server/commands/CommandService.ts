import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import type { CommandResult } from '../types.js';

type CommandName =
  | 'ollama-list'
  | 'ollama-ps'
  | 'ollama-pull'
  | 'ollama-rm'
  | 'ollama-start-app'
  | 'ollama-serve'
  | 'ollama-stop-app';

interface CommandSpec {
  command: string;
  args: string[];
}

const isWindows = process.platform === 'win32';

export class CommandService {
  private downloads = new Map<string, ChildProcessWithoutNullStreams>();
  private serveProcess: ChildProcessWithoutNullStreams | null = null;

  async run(name: CommandName, dynamicArgs: string[] = []): Promise<CommandResult> {
    const spec = this.createSpec(name, dynamicArgs);
    return this.spawnAndCollect(spec);
  }

  startPull(model: string, onProgress: (chunk: string) => void, onClose: (result: CommandResult) => void): string {
    this.assertSafeModel(model);
    const id = `${model}-${Date.now()}`;
    const child = spawn('ollama', ['pull', model], { shell: false });
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stdout += text;
      onProgress(text);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stderr += text;
      onProgress(text);
    });
    child.on('close', (code) => {
      this.downloads.delete(id);
      onClose({ status: code === 0 ? 'success' : 'error', stdout, stderr, code });
    });
    this.downloads.set(id, child);
    return id;
  }

  cancelPull(id: string): boolean {
    const child = this.downloads.get(id);
    if (!child) return false;
    child.kill('SIGTERM');
    this.downloads.delete(id);
    return true;
  }

  async startServer(): Promise<CommandResult> {
    if (process.platform !== 'darwin') {
      return this.serveFallback();
    }
    const result = await this.run('ollama-start-app');
    await delay(900);
    return result;
  }

  serveFallback(): CommandResult {
    if (this.serveProcess) {
      return { status: 'running', stdout: 'ollama serve уже запущен из Ollama Studio', stderr: '', code: 0 };
    }
    this.serveProcess = spawn('ollama', ['serve'], { shell: false });
    this.serveProcess.on('error', () => {
      this.serveProcess = null;
    });
    this.serveProcess.on('close', () => {
      this.serveProcess = null;
    });
    return { status: 'running', stdout: 'ollama serve запущен', stderr: '', code: 0 };
  }

  async stopServer(): Promise<CommandResult> {
    if (this.serveProcess) {
      this.serveProcess.kill('SIGTERM');
      this.serveProcess = null;
    }
    return this.run('ollama-stop-app');
  }

  private createSpec(name: CommandName, dynamicArgs: string[]): CommandSpec {
    switch (name) {
      case 'ollama-list':
        return { command: 'ollama', args: ['list'] };
      case 'ollama-ps':
        return { command: 'ollama', args: ['ps'] };
      case 'ollama-pull': {
        const [model] = dynamicArgs;
        this.assertSafeModel(model);
        return { command: 'ollama', args: ['pull', model] };
      }
      case 'ollama-rm': {
        const [model] = dynamicArgs;
        this.assertSafeModel(model);
        return { command: 'ollama', args: ['rm', model] };
      }
      case 'ollama-start-app':
        return { command: 'open', args: ['-a', 'Ollama'] };
      case 'ollama-serve':
        return { command: 'ollama', args: ['serve'] };
      case 'ollama-stop-app':
        if (process.platform === 'darwin') return { command: 'osascript', args: ['-e', 'quit app "Ollama"'] };
        if (isWindows) return { command: 'taskkill', args: ['/IM', 'ollama.exe', '/F'] };
        return { command: 'pkill', args: ['-f', 'ollama serve'] };
    }
  }

  private assertSafeModel(model: string | undefined): asserts model is string {
    if (!model || !/^[a-zA-Z0-9._:-]+$/.test(model)) {
      throw new Error('Недопустимое имя модели');
    }
  }

  private spawnAndCollect(spec: CommandSpec): Promise<CommandResult> {
    return new Promise((resolve) => {
      const child = spawn(spec.command, spec.args, { shell: false });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.on('error', (error) => {
        resolve({ status: 'error', stdout, stderr: error.message, code: null });
      });
      child.on('close', (code) => {
        resolve({ status: code === 0 ? 'success' : 'error', stdout, stderr, code });
      });
    });
  }
}
