export function fileName(filePath: string): string {
  return filePath.split(/[\\/]+/).filter(Boolean).at(-1) ?? filePath;
}

export function parentPath(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  parts.pop();
  if (!parts.length) return normalized.startsWith('/') ? '/' : '';
  const prefix = normalized.startsWith('/') ? '/' : '';
  return `${prefix}${parts.join('/')}`;
}

export function joinPath(base: string, name: string): string {
  const separator = base.includes('\\') ? '\\' : '/';
  return `${base.replace(/[\\/]$/, '')}${separator}${name.replace(/^[\\/]/, '')}`;
}

export function languageFromPath(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    ts: 'typescript',
    tsx: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    json: 'json',
    md: 'markdown',
    html: 'html',
    css: 'css',
    cs: 'csharp',
    xml: 'xml',
    xaml: 'xml',
    yml: 'yaml',
    yaml: 'yaml'
  };
  return map[ext ?? ''] ?? 'plaintext';
}
