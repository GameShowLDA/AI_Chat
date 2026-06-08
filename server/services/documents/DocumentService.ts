import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';
import type { DocumentKind, DocumentRecord } from '../../types.js';
import { env } from '../../config/env.js';

const supportedExtensions = new Map<string, DocumentKind>([
  ['.pdf', 'pdf'],
  ['.docx', 'docx'],
  ['.txt', 'txt'],
  ['.md', 'md'],
  ['.json', 'json'],
  ['.cs', 'cs'],
  ['.ts', 'ts'],
  ['.js', 'js'],
  ['.xml', 'xml'],
  ['.xaml', 'xaml'],
  ['.yaml', 'yaml'],
  ['.yml', 'yaml'],
  ['.log', 'log'],
  ['.png', 'png'],
  ['.jpg', 'jpg'],
  ['.jpeg', 'jpg'],
  ['.webp', 'webp'],
  ['.zip', 'zip']
]);

export class DocumentService {
  private readonly documentsRoot = path.join(env.projectRoot, '.ollama-studio', 'documents');

  async upload(file: Express.Multer.File): Promise<DocumentRecord> {
    const kind = this.detectKind(file);
    const id = randomUUID();
    const targetDir = path.join(this.documentsRoot, id);
    await fs.mkdir(targetDir, { recursive: true });
    const targetPath = path.join(targetDir, file.originalname);
    await fs.copyFile(file.path, targetPath);
    const text = await this.extractText(targetPath, kind);
    const preview = this.preview(text, 420);
    const record: DocumentRecord = {
      id,
      name: file.originalname,
      size: file.size,
      mimeType: file.mimetype,
      kind,
      wordCount: this.countWords(text),
      charCount: text.length,
      uploadedAt: new Date().toISOString(),
      storagePath: targetPath,
      excerpt: preview || this.fallbackExcerpt(kind, file.originalname),
      textPreview: this.preview(text, 12_000) || this.fallbackExcerpt(kind, file.originalname),
      title: this.extractTitle(text, file.originalname)
    };
    await fs.writeFile(path.join(targetDir, 'document.json'), JSON.stringify(record, null, 2), 'utf8');
    await fs.writeFile(path.join(targetDir, 'content.txt'), text, 'utf8');
    return record;
  }

  async getById(id: string): Promise<DocumentRecord> {
    const metadataPath = path.join(this.documentsRoot, id, 'document.json');
    const raw = await fs.readFile(metadataPath, 'utf8');
    return JSON.parse(raw) as DocumentRecord;
  }

  async getContent(id: string): Promise<string> {
    const contentPath = path.join(this.documentsRoot, id, 'content.txt');
    return fs.readFile(contentPath, 'utf8');
  }

  async remove(id: string): Promise<void> {
    await fs.rm(path.join(this.documentsRoot, id), { recursive: true, force: true });
  }

  async listByIds(ids: string[]): Promise<DocumentRecord[]> {
    const records: DocumentRecord[] = [];
    for (const id of ids) {
      try {
        records.push(await this.getById(id));
      } catch {
        // ignore missing documents
      }
    }
    return records;
  }

  async loadContext(ids: string[]): Promise<{ records: DocumentRecord[]; context: string }> {
    const records = await this.listByIds(ids);
    if (records.length === 0) {
      return { records, context: '' };
    }

    const chunks: string[] = [];
    for (const record of records) {
      const content = await this.getContent(record.id).catch(() => '');
      const normalized = this.normalize(content);
      chunks.push(
        [
          `Документ: ${record.name}`,
          `Тип: ${record.kind.toUpperCase()}`,
          `Размер: ${(record.size / 1024 / 1024).toFixed(1)} MB`,
          `Краткое содержание: ${record.excerpt}`,
          `Полный текст:`,
          this.chunkText(normalized, 18_000)
        ]
          .filter(Boolean)
          .join('\n')
      );
    }
    return { records, context: chunks.join('\n\n---\n\n') };
  }

  async loadImages(ids: string[]): Promise<Array<{ id: string; name: string; mimeType: string; data: string }>> {
    const images: Array<{ id: string; name: string; mimeType: string; data: string }> = [];
    for (const id of ids) {
      try {
        const record = await this.getById(id);
        if (!this.isImageKind(record.kind)) continue;
        const data = await fs.readFile(record.storagePath);
        images.push({ id: record.id, name: record.name, mimeType: record.mimeType, data: data.toString('base64') });
      } catch {
        // ignore missing images
      }
    }
    return images;
  }

  private detectKind(file: Express.Multer.File): DocumentKind {
    const ext = path.extname(file.originalname).toLowerCase();
    if (supportedExtensions.has(ext)) return supportedExtensions.get(ext) as DocumentKind;
    if (file.mimetype.includes('pdf')) return 'pdf';
    if (file.mimetype.includes('wordprocessingml')) return 'docx';
    if (file.mimetype.includes('markdown')) return 'md';
    if (file.mimetype.includes('json')) return 'json';
    if (file.mimetype.startsWith('image/')) return this.imageKindFromMime(file.mimetype);
    if (file.mimetype.includes('zip')) return 'zip';
    return 'txt';
  }

  private async extractText(filePath: string, kind: DocumentKind): Promise<string> {
    switch (kind) {
      case 'pdf': {
        const parser = new PDFParse({ data: await fs.readFile(filePath) });
        const result = await parser.getText();
        await parser.destroy().catch(() => undefined);
        return this.normalize(result.text);
      }
      case 'docx': {
        const result = await mammoth.extractRawText({ path: filePath });
        return this.normalize(result.value);
      }
      case 'json':
      case 'cs':
      case 'ts':
      case 'js':
      case 'xml':
      case 'xaml':
      case 'yaml':
      case 'log':
      case 'txt':
      case 'md':
        return this.normalize(await fs.readFile(filePath, 'utf8'));
      case 'zip':
        return this.normalize(await this.listZipContents(filePath));
      case 'png':
      case 'jpg':
      case 'webp':
        return '';
      default:
        return this.normalize(await fs.readFile(filePath, 'utf8'));
    }
  }

  private normalize(text: string): string {
    return text.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim();
  }

  private countWords(text: string): number {
    return text.trim() ? text.trim().split(/\s+/).length : 0;
  }

  private preview(text: string, length: number): string {
    return text.slice(0, length).trim();
  }

  private chunkText(text: string, length: number): string {
    return text.length <= length ? text : `${text.slice(0, length)}\n[...сокращено...]`;
  }

  private extractTitle(text: string, fallback: string): string {
    const firstLine = text.split('\n').find((line) => line.trim().length > 0)?.trim();
    return firstLine?.slice(0, 120) || fallback;
  }

  private fallbackExcerpt(kind: DocumentKind, name: string): string {
    if (this.isImageKind(kind)) {
      return `Изображение ${name}`;
    }
    if (kind === 'zip') {
      return `Архив ${name}`;
    }
    return name;
  }

  private isImageKind(kind: DocumentKind): boolean {
    return kind === 'png' || kind === 'jpg' || kind === 'webp';
  }

  private imageKindFromMime(mimeType: string): DocumentKind {
    if (mimeType.includes('png')) return 'png';
    if (mimeType.includes('webp')) return 'webp';
    return 'jpg';
  }

  private async listZipContents(filePath: string): Promise<string> {
    return new Promise((resolve) => {
      const child = spawn('unzip', ['-l', filePath], { shell: false });
      let output = '';
      child.stdout.on('data', (chunk: Buffer) => {
        output += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
        output += chunk.toString('utf8');
      });
      child.on('close', (code) => {
        if (code === 0 && output.trim()) {
          resolve(output);
        } else {
          resolve('Архив прикреплён. Содержимое архива будет анализироваться вручную при необходимости.');
        }
      });
      child.on('error', () => {
        resolve('Архив прикреплён. Содержимое архива будет анализироваться вручную при необходимости.');
      });
    });
  }
}
