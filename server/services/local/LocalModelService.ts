import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env.js';
import type { LocalModelKind, LocalModelMetadata, LocalModelRecord } from '../../types.js';

const supportedExtensions = new Set(['.gguf', '.mlx']);

export class LocalModelService {
  readonly modelsRoot = path.join(env.projectRoot, 'models');
  private readonly indexPath = path.join(this.modelsRoot, 'index.json');

  async list(): Promise<LocalModelRecord[]> {
    await this.ensureRoot();
    try {
      const raw = await fs.readFile(this.indexPath, 'utf8');
      return JSON.parse(raw) as LocalModelRecord[];
    } catch {
      return [];
    }
  }

  async importUploaded(file: Express.Multer.File): Promise<LocalModelRecord> {
    await this.ensureRoot();
    const extension = path.extname(file.originalname).toLowerCase();
    if (!supportedExtensions.has(extension)) {
      throw new Error('Поддерживаются только .gguf и .mlx файлы.');
    }

    const id = randomUUID();
    const safeName = this.safeFileName(file.originalname);
    const targetName = `${id}-${safeName}`;
    const targetPath = path.join(this.modelsRoot, targetName);
    await fs.copyFile(file.path, targetPath);

    const kind: LocalModelKind = extension === '.gguf' ? 'gguf' : 'mlx';
    const metadata = kind === 'gguf' ? await readGgufMetadata(targetPath) : { format: 'mlx' as const };
    const stat = await fs.stat(targetPath);
    const record: LocalModelRecord = {
      id,
      runtime: 'local',
      name: path.basename(file.originalname, extension),
      fileName: safeName,
      path: targetPath,
      size: stat.size,
      importedAt: new Date().toISOString(),
      kind,
      status: 'ready',
      metadata
    };

    const records = await this.list();
    records.push(record);
    await this.save(records);
    return record;
  }

  async remove(id: string): Promise<void> {
    const records = await this.list();
    const record = records.find((item) => item.id === id);
    if (record) {
      await fs.rm(record.path, { recursive: true, force: true });
    }
    await this.save(records.filter((item) => item.id !== id));
  }

  async validate(id: string): Promise<LocalModelRecord> {
    const records = await this.list();
    const index = records.findIndex((item) => item.id === id);
    if (index < 0) throw new Error('Локальная модель не найдена.');
    const record = records[index];
    try {
      const stat = await fs.stat(record.path);
      const metadata = record.kind === 'gguf' ? await readGgufMetadata(record.path) : { format: 'mlx' as const };
      const updated: LocalModelRecord = { ...record, size: stat.size, status: 'ready', metadata, error: undefined };
      records[index] = updated;
      await this.save(records);
      return updated;
    } catch (error) {
      const updated: LocalModelRecord = {
        ...record,
        status: 'invalid',
        error: error instanceof Error ? error.message : 'Ошибка проверки модели'
      };
      records[index] = updated;
      await this.save(records);
      return updated;
    }
  }

  async get(id: string): Promise<LocalModelRecord> {
    const record = (await this.list()).find((item) => item.id === id);
    if (!record) throw new Error('Локальная модель не найдена.');
    return record;
  }

  async openFolder(): Promise<void> {
    await this.ensureRoot();
    await openFolder(this.modelsRoot);
  }

  private async ensureRoot(): Promise<void> {
    await fs.mkdir(this.modelsRoot, { recursive: true });
  }

  private async save(records: LocalModelRecord[]): Promise<void> {
    await this.ensureRoot();
    await fs.writeFile(this.indexPath, JSON.stringify(records, null, 2), 'utf8');
  }

  private safeFileName(name: string): string {
    return path.basename(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_');
  }
}

async function readGgufMetadata(filePath: string): Promise<LocalModelMetadata> {
  const file = await fs.open(filePath, 'r');
  try {
    const stat = await file.stat();
    if (stat.size < 24) throw new Error('Файл слишком мал для GGUF.');
    const buffer = Buffer.alloc(Math.min(stat.size, 16 * 1024 * 1024));
    await file.read(buffer, 0, buffer.length, 0);
    const reader = new GgufReader(buffer);
    return reader.read();
  } finally {
    await file.close();
  }
}

class GgufReader {
  private offset = 0;

  constructor(private readonly buffer: Buffer) {}

  read(): LocalModelMetadata {
    const magic = this.stringBytes(4);
    if (magic !== 'GGUF') throw new Error('Файл не является GGUF.');
    this.u32();
    this.u64();
    const metadataCount = Number(this.u64());
    const values = new Map<string, unknown>();

    for (let index = 0; index < metadataCount && this.offset < this.buffer.length; index += 1) {
      const key = this.ggufString();
      const type = this.u32();
      values.set(key, this.value(type));
    }

    const architecture = stringValue(values.get('general.architecture'));
    const quantization =
      stringValue(values.get('general.file_type')) ??
      stringValue(values.get('general.quantization_version')) ??
      stringValue(values.get(`${architecture}.quantization_version`));
    const context = numberValue(values.get(`${architecture}.context_length`)) ?? numberValue(values.get('llama.context_length'));
    const parameterSize = stringValue(values.get('general.size_label')) ?? stringValue(values.get('general.parameter_count'));

    return {
      format: 'gguf',
      architecture,
      quantization,
      context,
      parameterSize
    };
  }

  private value(type: number): unknown {
    switch (type) {
      case 0:
        return this.u8();
      case 1:
        return this.i8();
      case 2:
        return this.u16();
      case 3:
        return this.i16();
      case 4:
        return this.u32();
      case 5:
        return this.i32();
      case 6:
        return this.f32();
      case 7:
        return Boolean(this.u8());
      case 8:
        return this.ggufString();
      case 9:
        return this.array();
      case 10:
        return this.u64();
      case 11:
        return this.i64();
      case 12:
        return this.f64();
      default:
        throw new Error(`Неизвестный тип GGUF metadata: ${type}`);
    }
  }

  private array(): unknown[] {
    const type = this.u32();
    const length = Number(this.u64());
    const result: unknown[] = [];
    for (let index = 0; index < length; index += 1) {
      const item = this.value(type);
      if (index < 512) result.push(item);
    }
    return result;
  }

  private ggufString(): string {
    const length = Number(this.u64());
    return this.stringBytes(length);
  }

  private stringBytes(length: number): string {
    this.ensure(length);
    const value = this.buffer.toString('utf8', this.offset, this.offset + length);
    this.offset += length;
    return value;
  }

  private ensure(length: number): void {
    if (this.offset + length > this.buffer.length) throw new Error('Недостаточно данных для чтения GGUF metadata.');
  }

  private u8(): number {
    this.ensure(1);
    return this.buffer.readUInt8(this.offset++);
  }

  private i8(): number {
    this.ensure(1);
    return this.buffer.readInt8(this.offset++);
  }

  private u16(): number {
    this.ensure(2);
    const value = this.buffer.readUInt16LE(this.offset);
    this.offset += 2;
    return value;
  }

  private i16(): number {
    this.ensure(2);
    const value = this.buffer.readInt16LE(this.offset);
    this.offset += 2;
    return value;
  }

  private u32(): number {
    this.ensure(4);
    const value = this.buffer.readUInt32LE(this.offset);
    this.offset += 4;
    return value;
  }

  private i32(): number {
    this.ensure(4);
    const value = this.buffer.readInt32LE(this.offset);
    this.offset += 4;
    return value;
  }

  private f32(): number {
    this.ensure(4);
    const value = this.buffer.readFloatLE(this.offset);
    this.offset += 4;
    return value;
  }

  private f64(): number {
    this.ensure(8);
    const value = this.buffer.readDoubleLE(this.offset);
    this.offset += 8;
    return value;
  }

  private u64(): bigint {
    this.ensure(8);
    const value = this.buffer.readBigUInt64LE(this.offset);
    this.offset += 8;
    return value;
  }

  private i64(): bigint {
    this.ensure(8);
    const value = this.buffer.readBigInt64LE(this.offset);
    this.offset += 8;
    return value;
  }
}

function stringValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  return undefined;
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  return undefined;
}

async function openFolder(targetPath: string): Promise<void> {
  const { spawn } = await import('node:child_process');
  const command = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, [targetPath], { shell: false });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`Не удалось открыть папку моделей: ${code}`))));
  });
}
