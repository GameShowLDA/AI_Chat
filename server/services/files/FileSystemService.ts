import { constants } from 'node:fs';
import type { Stats } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { FileSearchResult, FileTreeNode, TextSearchResult } from '../../types.js';
import { env } from '../../config/env.js';

const projectRoot = path.resolve(env.projectRoot);
const allowedRoots = Array.from(new Set([projectRoot, os.homedir()].map((root) => path.resolve(root))));
const ignoredDirectories = new Set(['node_modules', '.git', 'dist', '.next', 'build', '.turbo', '.cache']);
const maxReadFileBytes = 2 * 1024 * 1024;
const maxTreeDepth = 4;
const maxSearchResults = 300;

export class FileSystemService {
  allowedRoots(): string[] {
    return allowedRoots;
  }

  resolveSafe(inputPath: string): string {
    const resolved = path.resolve(inputPath || projectRoot);
    const allowed = allowedRoots.some((root) => resolved === root || resolved.startsWith(`${root}${path.sep}`));
    if (!allowed) {
      throw new Error('Доступ к этому пути запрещён');
    }
    return resolved;
  }

  async tree(rootPath: string, depth = maxTreeDepth): Promise<FileTreeNode> {
    const safePath = this.resolveSafe(rootPath);
    return this.buildNode(safePath, Math.min(depth, maxTreeDepth));
  }

  async readFile(filePath: string): Promise<{ path: string; content: string; size: number; modifiedAt: string }> {
    const safePath = this.resolveSafe(filePath);
    const stat = await fs.stat(safePath);
    if (!stat.isFile()) throw new Error('Можно открыть только файл');
    if (stat.size > maxReadFileBytes) throw new Error('Файл слишком большой для редактора');
    const content = await fs.readFile(safePath, 'utf8');
    return { path: safePath, content, size: stat.size, modifiedAt: stat.mtime.toISOString() };
  }

  async writeFile(filePath: string, content: string): Promise<{ path: string; modifiedAt: string }> {
    const safePath = this.resolveSafe(filePath);
    await fs.mkdir(path.dirname(safePath), { recursive: true });
    await fs.writeFile(safePath, content, 'utf8');
    const stat = await fs.stat(safePath);
    return { path: safePath, modifiedAt: stat.mtime.toISOString() };
  }

  async createFile(filePath: string): Promise<{ path: string }> {
    const safePath = this.resolveSafe(filePath);
    await fs.mkdir(path.dirname(safePath), { recursive: true });
    await fs.writeFile(safePath, '', { flag: 'wx' });
    return { path: safePath };
  }

  async createFolder(folderPath: string): Promise<{ path: string }> {
    const safePath = this.resolveSafe(folderPath);
    await fs.mkdir(safePath, { recursive: true });
    return { path: safePath };
  }

  async rename(fromPath: string, toPath: string): Promise<{ path: string }> {
    const safeFrom = this.resolveSafe(fromPath);
    const safeTo = this.resolveSafe(toPath);
    await fs.rename(safeFrom, safeTo);
    return { path: safeTo };
  }

  async delete(targetPath: string): Promise<{ deleted: true }> {
    const safePath = this.resolveSafe(targetPath);
    if (allowedRoots.includes(safePath)) throw new Error('Нельзя удалить корневую разрешённую папку');
    await fs.rm(safePath, { recursive: true, force: false });
    return { deleted: true };
  }

  async searchFiles(rootPath: string, query: string): Promise<FileSearchResult[]> {
    const safeRoot = this.resolveSafe(rootPath);
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return [];
    const results: FileSearchResult[] = [];
    await this.walk(safeRoot, async (entryPath, stat) => {
      if (results.length >= maxSearchResults) return;
      const name = path.basename(entryPath);
      if (name.toLowerCase().includes(normalizedQuery)) {
        results.push({ path: entryPath, name, type: stat.isDirectory() ? 'directory' : 'file' });
      }
    });
    return results;
  }

  async searchText(rootPath: string, query: string): Promise<TextSearchResult[]> {
    const safeRoot = this.resolveSafe(rootPath);
    const needle = query.trim();
    if (!needle) return [];
    const results: TextSearchResult[] = [];
    await this.walk(safeRoot, async (entryPath, stat) => {
      if (results.length >= maxSearchResults || !stat.isFile() || stat.size > maxReadFileBytes) return;
      const content = await fs.readFile(entryPath, 'utf8').catch(() => '');
      const lines = content.split('\n');
      for (let index = 0; index < lines.length && results.length < maxSearchResults; index += 1) {
        const line = lines[index] ?? '';
        const column = line.toLowerCase().indexOf(needle.toLowerCase());
        if (column >= 0) {
          results.push({ path: entryPath, line: index + 1, column: column + 1, preview: line.trim().slice(0, 220) });
        }
      }
    });
    return results;
  }

  async openInFinder(targetPath: string): Promise<void> {
    const safePath = this.resolveSafe(targetPath);
    if (process.platform === 'darwin') {
      await this.spawnFixed('open', ['-R', safePath]);
      return;
    }
    if (process.platform === 'win32') {
      await this.spawnFixed('explorer.exe', ['/select,', safePath]);
      return;
    }
    await this.spawnFixed('xdg-open', [path.dirname(safePath)]);
  }

  async projectSummary(rootPath: string): Promise<{ root: string; files: string[]; packageJson?: string }> {
    const safeRoot = this.resolveSafe(rootPath);
    const files: string[] = [];
    await this.walk(safeRoot, async (entryPath, stat) => {
      if (files.length >= 800 || !stat.isFile()) return;
      files.push(path.relative(safeRoot, entryPath));
    });
    const packageJsonPath = path.join(safeRoot, 'package.json');
    const packageJson = await fs.readFile(packageJsonPath, 'utf8').catch(() => undefined);
    return { root: safeRoot, files, packageJson };
  }

  private async buildNode(targetPath: string, depth: number): Promise<FileTreeNode> {
    const stat = await fs.stat(targetPath);
    const node: FileTreeNode = {
      path: targetPath,
      name: path.basename(targetPath) || targetPath,
      type: stat.isDirectory() ? 'directory' : 'file',
      size: stat.size,
      modifiedAt: stat.mtime.toISOString()
    };
    if (!stat.isDirectory() || depth <= 0 || ignoredDirectories.has(node.name)) return node;
    const entries = await fs.readdir(targetPath, { withFileTypes: true });
    const visible = entries
      .filter((entry) => !entry.name.startsWith('.') || entry.name === '.github')
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
      .slice(0, 250);
    node.children = await Promise.all(visible.map((entry) => this.buildNode(path.join(targetPath, entry.name), depth - 1)));
    return node;
  }

  private async walk(rootPath: string, visitor: (entryPath: string, stat: Stats) => Promise<void>): Promise<void> {
    const stat = await fs.stat(rootPath);
    await visitor(rootPath, stat);
    if (!stat.isDirectory()) return;
    const entries = await fs.readdir(rootPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.name !== '.github') continue;
      if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
      await this.walk(path.join(rootPath, entry.name), visitor);
    }
  }

  private spawnFixed(command: string, args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, { shell: false });
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`Команда завершилась с кодом ${code}`))));
    });
  }

  async ensureReadable(targetPath: string): Promise<void> {
    await fs.access(this.resolveSafe(targetPath), constants.R_OK);
  }
}
