export function fileName(filePath: string): string {
  return filePath.split('/').filter(Boolean).at(-1) ?? filePath;
}

export function parentPath(filePath: string): string {
  const parts = filePath.split('/').filter(Boolean);
  parts.pop();
  return `/${parts.join('/')}`;
}

export function joinPath(base: string, name: string): string {
  return `${base.replace(/\/$/, '')}/${name.replace(/^\//, '')}`;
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
