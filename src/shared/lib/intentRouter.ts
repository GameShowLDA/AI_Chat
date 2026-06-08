export type AgentIntentKind = 'analysis' | 'file' | 'fix' | 'terminal' | 'chat';

export interface AgentIntent {
  kind: AgentIntentKind;
  explicitCommand?: string;
  targetPath?: string;
  requiresBuild?: boolean;
}

const commandPrefixes = ['npm', 'node', 'git', 'dotnet', 'cargo', 'python', 'ollama', 'ls', 'cd', 'pwd', 'cat', 'mkdir', 'touch'];
const analysisHints = ['распиши', 'объясни', 'опиши', 'архитект', 'структур', 'какие файлы', 'tree', 'summary'];
const fileHints = ['package.json', 'прочитай файл', 'покажи файл', 'открой файл', 'read file'];
const fixHints = ['исправь', 'найди ошибки', 'fix', 'ошиб', 'bug', 'rebuild', 'build errors'];

export function classifyIntent(message: string): AgentIntent {
  const normalized = message.trim().toLowerCase();
  const explicitCommand = extractExplicitCommand(message);

  if (explicitCommand) {
    return { kind: 'terminal', explicitCommand };
  }

  const targetPath = extractTargetPath(message);
  if (fileHints.some((hint) => normalized.includes(hint)) || targetPath) {
    return { kind: 'file', targetPath };
  }

  if (fixHints.some((hint) => normalized.includes(hint))) {
    return { kind: 'fix', requiresBuild: true };
  }

  if (analysisHints.some((hint) => normalized.includes(hint))) {
    return { kind: 'analysis' };
  }

  return { kind: 'chat' };
}

function extractExplicitCommand(message: string): string | undefined {
  const trimmed = message.trim();
  const direct = trimmed.match(/^(?:run|execute|запусти|выполни|execute command|run command)\s+(.+)$/i);
  if (direct?.[1]) return direct[1].trim();

  if (/^[a-zA-Z0-9._/-]+(\s+.+)?$/.test(trimmed)) {
    const firstToken = trimmed.split(/\s+/, 1)[0];
    if (commandPrefixes.includes(firstToken)) return trimmed;
  }

  return undefined;
}

function extractTargetPath(message: string): string | undefined {
  const match = message.match(/\b([A-Za-z0-9._/-]+\.(?:json|ts|tsx|js|jsx|md|html|css|cs|xml|xaml|yaml|yml|sln|csproj|toml))\b/);
  return match?.[1];
}
