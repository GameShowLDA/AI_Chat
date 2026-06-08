import { spawn } from 'node:child_process';
import { env } from '../../config/env.js';
import { LocalModelService } from '../local/LocalModelService.js';
import { OllamaService } from '../ollama/OllamaService.js';
import type { PreflightCheck, PreflightModelCheck, StartupDiagnostics, StartupInstallRequest } from '../../types.js';

interface CommandOutput {
  code: number | null;
  stdout: string;
  stderr: string;
}

const REQUIRED_MODELS = [
  {
    name: 'deepseek-coder-v2',
    description: 'Code analysis and generation model'
  },
  {
    name: 'nomic-embed-text',
    description: 'Embeddings model for project search and context analysis'
  }
] as const;

const isWindows = process.platform === 'win32';
const npmCommand = isWindows ? 'npm.cmd' : 'npm';
const windowsScriptPattern = /\.(?:cmd|bat)$/i;

export class StartupService {
  constructor(
    private readonly ollamaService = new OllamaService(),
    private readonly localModels = new LocalModelService()
  ) {}

  async diagnostics(): Promise<StartupDiagnostics> {
    const [brew, node, npm, git, python, ollamaInstalled, ollamaHealth, modelOutput] = await Promise.all([
      this.checkCommand('brew', ['--version']),
      this.checkCommand('node', ['--version']),
      this.checkCommand(npmCommand, ['--version']),
      this.checkCommand('git', ['--version']),
      this.checkAnyCommand(isWindows ? [['python', ['--version']], ['py', ['--version']]] : [['python3', ['--version']], ['python', ['--version']]]),
      this.ollamaService.isInstalled(),
      this.ollamaService.health(env.ollamaUrl),
      this.checkCommand('ollama', ['list'])
    ]);

    const brewAvailable = brew.code === 0;
    const localModels = await this.localModels.list();
    const installedModels = this.parseInstalledModels(modelOutput.stdout);
    const requiredModels = REQUIRED_MODELS.map((model) => ({
      name: model.name,
      installed: installedModels.some((item) => item === model.name || item.startsWith(`${model.name}:`)),
      status: installedModels.some((item) => item === model.name || item.startsWith(`${model.name}:`)) ? 'ok' : 'missing',
      description: model.description
    })) satisfies PreflightModelCheck[];

    const checks: PreflightCheck[] = [
      this.toCheck('node', 'Node.js', node, 'https://nodejs.org', this.installCommand('node', brewAvailable)),
      this.toCheck('npm', 'npm', npm, 'https://nodejs.org', this.installCommand('node', brewAvailable)),
      this.toCheck('git', 'Git', git, 'https://git-scm.com/downloads', this.installCommand('git', brewAvailable)),
      this.toCheck('python', 'Python 3', python, 'https://www.python.org/downloads/', this.installCommand('python', brewAvailable)),
      {
        key: 'ollama',
        label: 'Ollama',
        status: ollamaInstalled ? (ollamaHealth.running ? 'ok' : 'broken') : 'missing',
        version: ollamaInstalled ? (await this.checkCommand('ollama', ['--version'])).stdout.trim() || undefined : undefined,
        detail: ollamaInstalled
          ? ollamaHealth.running
            ? 'Connected to local Ollama API'
            : ollamaHealth.error ?? 'Ollama is installed but not responding'
          : 'Ollama is not installed',
        installable: Boolean(this.installCommand('ollama', brewAvailable)),
        installCommand: this.installCommand('ollama', brewAvailable),
        manualUrl: 'https://ollama.com/download'
      }
    ];

    const requiredChecksReady = checks.filter((check) => check.key !== 'ollama').every((check) => check.status === 'ok');
    const ready = requiredChecksReady;
    const summary = this.buildSummary(checks, requiredModels, ready);

    return {
      ready,
      summary,
      checks,
      ollamaInstalled,
      ollamaRunning: ollamaHealth.running,
      ollamaUrl: env.ollamaUrl,
      requiredModels,
      brewAvailable,
      localModels
    };
  }

  async install(request: StartupInstallRequest): Promise<CommandOutput> {
    const brew = await this.checkCommand('brew', ['--version']);
    if (brew.code !== 0) {
      return {
        code: null,
        stdout: '',
        stderr: 'Automatic installation is only available when Homebrew is installed. Use the manual download link.'
      };
    }

    switch (request.dependency) {
      case 'node':
        return this.runInstall('brew', ['install', 'node']);
      case 'git':
        return this.runInstall('brew', ['install', 'git']);
      case 'python':
        return this.runInstall('brew', ['install', 'python@3.12']);
      case 'ollama':
        return this.runInstall('brew', ['install', '--cask', 'ollama']);
    }
  }

  async pullModel(model: string, onChunk: (chunk: string) => void): Promise<void> {
    await this.ollamaService.pull(model, onChunk);
  }

  private installCommand(dependency: StartupInstallRequest['dependency'], brewAvailable: boolean): string | undefined {
    if (!brewAvailable) return undefined;
    switch (dependency) {
      case 'node':
        return 'brew install node';
      case 'git':
        return 'brew install git';
      case 'python':
        return 'brew install python@3.12';
      case 'ollama':
        return 'brew install --cask ollama';
    }
  }

  private toCheck(key: string, label: string, output: CommandOutput, manualUrl: string, installCommand?: string): PreflightCheck {
    const installable = Boolean(installCommand);
    if (output.code === 0) {
      return { key, label, status: 'ok', version: output.stdout.trim() || undefined, installable, installCommand, manualUrl };
    }
    const detail = output.stderr.trim() || output.stdout.trim() || 'Not found';
    return {
      key,
      label,
      status: 'missing',
      detail,
      installable,
      installCommand,
      manualUrl
    };
  }

  private buildSummary(checks: PreflightCheck[], models: PreflightModelCheck[], ready: boolean): string {
    const missingChecks = checks.filter((check) => check.status !== 'ok').map((check) => check.label);
    const missingModels = models.filter((model) => !model.installed).map((model) => model.name);
    if (ready) return 'Environment is ready.';
    const parts: string[] = [];
    if (missingChecks.length) parts.push(`Missing: ${missingChecks.join(', ')}`);
    if (missingModels.length) parts.push(`Models not installed: ${missingModels.join(', ')}`);
    return parts.join(' | ') || 'Environment has issues.';
  }

  private parseInstalledModels(stdout: string): string[] {
    return stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(1)
      .map((line) => line.split(/\s+/)[0] ?? '')
      .filter(Boolean);
  }

  private async checkAnyCommand(commands: Array<[string, string[]]>): Promise<CommandOutput> {
    let last: CommandOutput = { code: null, stdout: '', stderr: 'Not found' };
    for (const [command, args] of commands) {
      const output = await this.checkCommand(command, args);
      if (output.code === 0) return output;
      last = output;
    }
    return last;
  }

  private checkCommand(command: string, args: string[]): Promise<CommandOutput> {
    return new Promise((resolve) => {
      let child;
      try {
        child = this.spawnCommand(command, args);
      } catch (error) {
        resolve({ code: null, stdout: '', stderr: error instanceof Error ? error.message : String(error) });
        return;
      }

      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.on('error', (error) => resolve({ code: null, stdout, stderr: error.message }));
      child.on('close', (code) => resolve({ code, stdout, stderr }));
    });
  }

  private runInstall(command: string, args: string[]): Promise<CommandOutput> {
    return new Promise((resolve) => {
      let child;
      try {
        child = this.spawnCommand(command, args);
      } catch (error) {
        resolve({ code: null, stdout: '', stderr: error instanceof Error ? error.message : String(error) });
        return;
      }

      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.on('error', (error) => resolve({ code: null, stdout, stderr: error.message }));
      child.on('close', (code) => resolve({ code, stdout, stderr }));
    });
  }

  private spawnCommand(command: string, args: string[]) {
    if (isWindows && windowsScriptPattern.test(command)) {
      return spawn('cmd.exe', ['/d', '/s', '/c', quoteWindowsCommand([command, ...args])], { shell: false });
    }

    return spawn(command, args, { shell: false });
  }
}

function quoteWindowsCommand(parts: string[]): string {
  return parts.map((part) => (/[ "'&|<>^]/.test(part) ? `"${part.replace(/"/g, '\\"')}"` : part)).join(' ');
}
