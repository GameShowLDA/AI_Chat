import { spawn } from 'node:child_process';
import path from 'node:path';
import type { Response } from 'express';
import type { TerminalResponse } from '../types.js';
import { FileSystemService } from '../services/files/FileSystemService.js';

const blockedTokens = /[;&|`$<>]/;

export class TerminalService {
  constructor(private readonly fileSystem: FileSystemService) {}

  async run(rawCommand: string, rawCwd: string): Promise<TerminalResponse> {
    const cwd = this.fileSystem.resolveSafe(rawCwd || '/Users/daniillukashin/OllamaTest');
    const parts = this.tokenize(rawCommand);
    const [command, ...args] = parts;
    if (!command) throw new Error('Введите команду');

    if (command === 'cd') {
      const next = this.fileSystem.resolveSafe(path.resolve(cwd, args[0] ?? '/Users/daniillukashin/OllamaTest'));
      await this.fileSystem.ensureReadable(next);
      return { cwd: next, stdout: next, stderr: '', code: 0 };
    }

    return this.spawnSafe(command, args, cwd);
  }

  async stream(rawCommand: string, rawCwd: string, res: Response): Promise<void> {
    const cwd = this.fileSystem.resolveSafe(rawCwd || '/Users/daniillukashin/OllamaTest');
    const parts = this.tokenize(rawCommand);
    const [command, ...args] = parts;
    if (!command) throw new Error('Введите команду');
    if (command === 'cd') {
      const next = this.fileSystem.resolveSafe(path.resolve(cwd, args[0] ?? '/Users/daniillukashin/OllamaTest'));
      await this.fileSystem.ensureReadable(next);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive'
      });
      res.write(`event: done\n`);
      res.write(`data: ${JSON.stringify({ cwd: next, stdout: next, stderr: '', code: 0 })}\n\n`);
      res.end();
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    });

    const send = (event: string, payload: unknown) => {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    const child = spawn(command, args, { cwd, shell: false });
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stdout += text;
      send('output', { stream: 'stdout', text });
    });
    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stderr += text;
      send('output', { stream: 'stderr', text });
    });
    child.on('error', (error) => {
      send('error', { error: error.message });
      res.end();
    });
    child.on('close', (code) => {
      send('done', { cwd, stdout, stderr, code });
      res.end();
    });

    res.on('close', () => {
      child.kill('SIGTERM');
    });
  }

  private tokenize(rawCommand: string): string[] {
    if (blockedTokens.test(rawCommand)) throw new Error('Shell-операторы запрещены');
    const matches = rawCommand.match(/"([^"]*)"|'([^']*)'|[^\s]+/g) ?? [];
    return matches.map((item) => item.replace(/^["']|["']$/g, ''));
  }

  private spawnSafe(command: string, args: string[], cwd: string): Promise<TerminalResponse> {
    return new Promise((resolve) => {
      const child = spawn(command, args, { cwd, shell: false });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.on('error', (error) => resolve({ cwd, stdout, stderr: error.message, code: null }));
      child.on('close', (code) => resolve({ cwd, stdout, stderr, code }));
    });
  }
}
