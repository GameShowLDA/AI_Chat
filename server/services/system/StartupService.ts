import { spawn } from 'node:child_process';
import { env } from '../../config/env.js';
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
    description: 'Сильная модель для анализа кода, сложной логики и больших кодовых баз'
  },
  {
    name: 'nomic-embed-text',
    description: 'Модель эмбеддингов для поиска по проекту и контекстного анализа'
  }
] as const;

export class StartupService {
  constructor(private readonly ollamaService = new OllamaService()) {}

  async diagnostics(): Promise<StartupDiagnostics> {
    const [brew, node, npm, git, python, ollamaInstalled, ollamaHealth, modelOutput] = await Promise.all([
      this.checkCommand('brew', ['--version']),
      this.checkCommand('node', ['--version']),
      this.checkCommand('npm', ['--version']),
      this.checkCommand('git', ['--version']),
      this.checkCommand('python3', ['--version']),
      this.ollamaService.isInstalled(),
      this.ollamaService.health(env.ollamaUrl),
      this.checkCommand('ollama', ['list'])
    ]);

    const installedModels = this.parseInstalledModels(modelOutput.stdout);
    const requiredModels = REQUIRED_MODELS.map((model) => ({
      name: model.name,
      installed: installedModels.some((item) => item === model.name || item.startsWith(`${model.name}:`)),
      status: installedModels.some((item) => item === model.name || item.startsWith(`${model.name}:`)) ? 'ok' : 'missing',
      description: model.description
    })) satisfies PreflightModelCheck[];

    const checks: PreflightCheck[] = [
      this.toCheck('node', 'Node.js', node, 'https://nodejs.org', 'brew install node', true),
      this.toCheck('npm', 'npm', npm, 'https://nodejs.org', 'brew install node', true),
      this.toCheck('git', 'Git', git, 'https://git-scm.com/downloads', 'brew install git', true),
      this.toCheck('python', 'Python 3', python, 'https://www.python.org/downloads/', 'brew install python@3.12', true),
      this.toCheck('brew', 'Homebrew', brew, 'https://brew.sh', undefined, false),
      {
        key: 'ollama',
        label: 'Ollama',
        status: ollamaInstalled ? (ollamaHealth.running ? 'ok' : 'broken') : 'missing',
        version: ollamaInstalled ? (await this.checkCommand('ollama', ['--version'])).stdout.trim() || undefined : undefined,
        detail: ollamaInstalled
          ? ollamaHealth.running
            ? 'Подключение к локальному API активно'
            : ollamaHealth.error ?? 'Ollama установлена, но не отвечает'
          : 'Ollama не установлена',
        installable: true,
        installCommand: 'brew install --cask ollama',
        manualUrl: 'https://ollama.com/download'
      }
    ];

    const ready = checks.every((check) => check.status === 'ok') && requiredModels.every((model) => model.installed);
    const summary = this.buildSummary(checks, requiredModels, ready);

    return {
      ready,
      summary,
      checks,
      ollamaInstalled,
      ollamaRunning: ollamaHealth.running,
      ollamaUrl: env.ollamaUrl,
      requiredModels,
      brewAvailable: brew.code === 0
    };
  }

  async install(request: StartupInstallRequest): Promise<CommandOutput> {
    switch (request.dependency) {
      case 'node':
        return this.installBrew('node');
      case 'git':
        return this.installBrew('git');
      case 'python':
        return this.installBrew('python@3.12');
      case 'ollama':
        return this.installCask('ollama');
    }
  }

  async pullModel(model: string, onChunk: (chunk: string) => void): Promise<void> {
    await this.ollamaService.pull(model, onChunk);
  }

  private toCheck(
    key: string,
    label: string,
    output: CommandOutput,
    manualUrl: string,
    installCommand?: string,
    installable = true
  ): PreflightCheck {
    if (output.code === 0) {
      return { key, label, status: 'ok', version: output.stdout.trim() || undefined, installable, installCommand, manualUrl };
    }
    const detail = output.stderr.trim() || output.stdout.trim() || 'Не найдено';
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
    if (ready) return 'Все проверки пройдены. Среда готова к работе.';
    const parts: string[] = [];
    if (missingChecks.length) parts.push(`Не хватает: ${missingChecks.join(', ')}`);
    if (missingModels.length) parts.push(`Модели не установлены: ${missingModels.join(', ')}`);
    return parts.join(' • ') || 'Есть проблемы в окружении.';
  }

  private parseInstalledModels(stdout: string): string[] {
    return stdout
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(1)
      .map((line) => line.split(/\s+/)[0] ?? '')
      .filter(Boolean);
  }

  private checkCommand(command: string, args: string[]): Promise<CommandOutput> {
    return new Promise((resolve) => {
      const child = spawn(command, args, { shell: false });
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

  private installBrew(packageName: string): Promise<CommandOutput> {
    return this.runInstall('brew', ['install', packageName]);
  }

  private installCask(caskName: string): Promise<CommandOutput> {
    return this.runInstall('brew', ['install', '--cask', caskName]);
  }

  private runInstall(command: string, args: string[]): Promise<CommandOutput> {
    return new Promise((resolve) => {
      const child = spawn(command, args, { shell: false });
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
}
