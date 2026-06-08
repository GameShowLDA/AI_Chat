export type CommandStatus = 'idle' | 'running' | 'success' | 'error' | 'cancelled';

export interface CommandResult {
  status: CommandStatus;
  stdout: string;
  stderr: string;
  code: number | null;
}

export interface OllamaModel {
  name: string;
  model: string;
  size: number;
  digest: string;
  modified_at: string;
  details?: {
    parent_model?: string;
    format?: string;
    family?: string;
    families?: string[];
    parameter_size?: string;
    quantization_level?: string;
  };
}

export interface RunningModel {
  name: string;
  model: string;
  size: number;
  digest: string;
  expires_at: string;
  size_vram: number;
  details?: OllamaModel['details'];
}

export type ModelRuntime = 'ollama' | 'local';
export type LocalModelKind = 'gguf' | 'mlx';

export interface LocalModelMetadata {
  architecture?: string;
  quantization?: string;
  context?: number;
  parameterSize?: string;
  format: LocalModelKind;
}

export interface LocalModelRecord {
  id: string;
  runtime: 'local';
  name: string;
  fileName: string;
  path: string;
  size: number;
  importedAt: string;
  kind: LocalModelKind;
  status: 'ready' | 'invalid';
  metadata: LocalModelMetadata;
  error?: string;
}

export interface AvailableModel {
  id: string;
  runtime: ModelRuntime;
  label: string;
  name: string;
  size?: number;
  details?: OllamaModel['details'];
  local?: LocalModelRecord;
}

export interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  images?: string[];
}

export interface ChatAttachmentPayload {
  id: string;
  serverId?: string;
  name: string;
  size: number;
  mimeType: string;
  kind: DocumentKind;
  status: 'uploading' | 'processing' | 'ready' | 'error';
  excerpt?: string;
  textPreview?: string;
}

export interface ChatRequestBody {
  model: string;
  messages: OllamaChatMessage[];
  temperature: number;
  numCtx: number;
  maxTokens: number;
  ollamaUrl?: string;
  attachmentIds?: string[];
  attachments?: ChatAttachmentPayload[];
}

export interface GenerateRequestBody {
  model: string;
  prompt: string;
  system?: string;
  temperature: number;
  numCtx: number;
  maxTokens: number;
  ollamaUrl?: string;
}

export interface FileTreeNode {
  path: string;
  name: string;
  type: 'file' | 'directory';
  size: number;
  modifiedAt: string;
  children?: FileTreeNode[];
}

export interface FileSearchResult {
  path: string;
  name: string;
  type: 'file' | 'directory';
}

export interface TextSearchResult {
  path: string;
  line: number;
  column: number;
  preview: string;
}

export interface TerminalRequestBody {
  command: string;
  cwd: string;
}

export interface TerminalResponse {
  cwd: string;
  stdout: string;
  stderr: string;
  code: number | null;
}

export type DocumentKind = 'pdf' | 'docx' | 'txt' | 'md' | 'json' | 'cs' | 'ts' | 'js' | 'xml' | 'xaml' | 'yaml' | 'log' | 'png' | 'jpg' | 'webp' | 'zip';

export interface DocumentRecord {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  kind: DocumentKind;
  wordCount: number;
  charCount: number;
  uploadedAt: string;
  storagePath: string;
  excerpt: string;
  textPreview: string;
  title?: string;
}

export interface DocumentUploadResponse {
  documents: DocumentRecord[];
}

export type PreflightStatus = 'ok' | 'missing' | 'broken';

export interface PreflightCheck {
  key: string;
  label: string;
  status: PreflightStatus;
  version?: string;
  detail?: string;
  installable: boolean;
  installCommand?: string;
  manualUrl?: string;
}

export interface PreflightModelCheck {
  name: string;
  installed: boolean;
  status: PreflightStatus;
  description: string;
}

export interface StartupDiagnostics {
  ready: boolean;
  summary: string;
  checks: PreflightCheck[];
  ollamaInstalled: boolean;
  ollamaRunning: boolean;
  ollamaUrl: string;
  requiredModels: PreflightModelCheck[];
  brewAvailable: boolean;
  localModels: LocalModelRecord[];
}

export interface StartupInstallRequest {
  dependency: 'node' | 'git' | 'python' | 'ollama';
}
