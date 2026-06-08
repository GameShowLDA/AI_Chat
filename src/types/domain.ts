export type PageKey = 'chat' | 'models' | 'prompts' | 'settings';
export type ThemeMode = 'dark' | 'light';
export type MessageRole = 'system' | 'user' | 'assistant';
export type DocumentKind = 'pdf' | 'docx' | 'txt' | 'md' | 'json' | 'cs' | 'ts' | 'js' | 'xml' | 'xaml' | 'yaml' | 'log' | 'png' | 'jpg' | 'webp' | 'zip';
export type AttachmentStatus = 'uploading' | 'processing' | 'ready' | 'error';
export type AgentStepStatus = 'waiting' | 'running' | 'completed' | 'failed';

export interface AgentProgressStep {
  id: string;
  label: string;
  status: AgentStepStatus;
}

export interface AgentProgressState {
  title: string;
  steps: AgentProgressStep[];
  completed: boolean;
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: string;
  isStreaming?: boolean;
  agentProgress?: AgentProgressState;
  attachments?: ChatAttachment[];
}

export interface ChatAttachment {
  id: string;
  serverId?: string;
  name: string;
  size: number;
  mimeType: string;
  kind: DocumentKind;
  status: AttachmentStatus;
  uploadedAt?: string;
  error?: string;
  excerpt?: string;
  textPreview?: string;
  wordCount?: number;
  charCount?: number;
  localUrl?: string;
  uploadState?: 'idle' | 'uploading' | 'processing' | 'ready' | 'error';
  parsedState?: 'idle' | 'processing' | 'ready' | 'error';
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  attachments: ChatAttachment[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  systemPromptId?: string;
}

export interface AppSettings {
  ollamaUrl: string;
  startupModel: string;
  contextSize: number;
  temperature: number;
  maxTokens: number;
  streaming: boolean;
  theme: ThemeMode;
  autoStart: boolean;
  autoConnect: boolean;
  defaultSystemPrompt: string;
}

export interface PromptPreset {
  id: string;
  title: string;
  category: PromptCategory;
  content: string;
  builtIn: boolean;
}

export type PromptCategory =
  | 'Coding'
  | 'Architect'
  | 'Debugger'
  | 'Refactoring'
  | 'C# Senior Developer'
  | 'Avalonia Expert'
  | 'WPF Expert';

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

export interface RunningModel extends OllamaModel {
  expires_at: string;
  size_vram: number;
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

export interface CatalogModel {
  id: string;
  title: string;
  size: string;
  context: string;
  purpose: string;
  tags: string[];
  description: string;
}

export interface HealthResponse {
  installed: boolean;
  running: boolean;
  url: string;
  error?: string;
}

export interface FileTreeNode {
  path: string;
  name: string;
  type: 'file' | 'directory';
  size: number;
  modifiedAt: string;
  children?: FileTreeNode[];
}

export interface OpenFile {
  path: string;
  name: string;
  language: string;
  originalContent: string;
  content: string;
  modifiedAt?: string;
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

export interface ProjectSummary {
  root: string;
  files: string[];
  packageJson?: string;
}

export interface TerminalResponse {
  cwd: string;
  stdout: string;
  stderr: string;
  code: number | null;
}

export interface DocumentUploadResponse {
  documents: Array<{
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
  }>;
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

export type PermissionKind = 'read' | 'write' | 'create' | 'delete' | 'command';

export interface PermissionRequest {
  kind: PermissionKind;
  title: string;
  detail: string;
  workspaceRoot: string;
  rememberKey: string;
}

export interface WorkspacePermissionMap {
  [workspaceRoot: string]: Record<string, boolean>;
}
