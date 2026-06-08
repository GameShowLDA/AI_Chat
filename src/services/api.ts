import type {
  AppSettings,
  AvailableModel,
  CatalogModel,
  ChatAttachment,
  ChatMessage,
  FileSearchResult,
  FileTreeNode,
  HealthResponse,
  DocumentUploadResponse,
  LocalModelRecord,
  OllamaModel,
  ProjectSummary,
  StartupDiagnostics,
  StartupInstallRequest,
  RunningModel,
  TerminalResponse,
  TextSearchResult
} from '../types/domain';
import { http } from './http';

export const healthApi = {
  async check(url: string): Promise<HealthResponse> {
    const { data } = await http.get<HealthResponse>('/health', { params: { url } });
    return data;
  }
};

export const modelApi = {
  async available(url: string): Promise<AvailableModel[]> {
    const { data } = await http.get<AvailableModel[]>('/models/available', { params: { url } });
    return data;
  },
  async installed(url: string): Promise<OllamaModel[]> {
    const { data } = await http.get<OllamaModel[]>('/models/installed', { params: { url } });
    return data;
  },
  async running(url: string): Promise<RunningModel[]> {
    const { data } = await http.get<RunningModel[]>('/models/running', { params: { url } });
    return data;
  },
  async catalog(): Promise<CatalogModel[]> {
    const { data } = await http.get<CatalogModel[]>('/models/catalog');
    return data;
  },
  async remove(model: string): Promise<void> {
    await http.delete(`/models/${encodeURIComponent(model)}`);
  },
  async local(): Promise<LocalModelRecord[]> {
    const { data } = await http.get<LocalModelRecord[]>('/models/local');
    return data;
  },
  async importLocal(file: File, onProgress: (state: { loaded: number; total: number; percent: number; bytesPerSecond?: number; etaSeconds?: number }) => void): Promise<LocalModelRecord> {
    const formData = new FormData();
    formData.append('model', file);
    const startedAt = Date.now();
    const { data } = await http.post<LocalModelRecord>('/models/local/import', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 0,
      onUploadProgress: (event) => {
        const total = event.total ?? file.size;
        const loaded = event.loaded;
        const elapsedSeconds = Math.max(0.001, (Date.now() - startedAt) / 1000);
        const bytesPerSecond = loaded / elapsedSeconds;
        const remaining = Math.max(0, total - loaded);
        onProgress({
          loaded,
          total,
          percent: total ? Math.round((loaded / total) * 100) : 0,
          bytesPerSecond,
          etaSeconds: bytesPerSecond > 0 ? remaining / bytesPerSecond : undefined
        });
      }
    });
    return data;
  },
  async validateLocal(id: string): Promise<LocalModelRecord> {
    const { data } = await http.post<LocalModelRecord>(`/models/local/${encodeURIComponent(id)}/validate`);
    return data;
  },
  async removeLocal(id: string): Promise<void> {
    await http.delete(`/models/local/${encodeURIComponent(id)}`);
  },
  async openLocalFolder(): Promise<void> {
    await http.post('/models/local/open-folder');
  }
};

export const serverApi = {
  start: () => http.post('/server/start'),
  stop: () => http.post('/server/stop'),
  restart: () => http.post('/server/restart'),
  serve: () => http.post('/server/serve')
};

export const startupApi = {
  async diagnostics(): Promise<StartupDiagnostics> {
    const { data } = await http.get<StartupDiagnostics>('/startup/diagnostics');
    return data;
  },
  async install(dependency: StartupInstallRequest['dependency']) {
    const { data } = await http.post('/startup/install', { dependency });
    return data as { code: number | null; stdout: string; stderr: string };
  }
};

export const workspaceApi = {
  async pickFolder(): Promise<string> {
    const { data } = await http.post<{ path: string }>('/workspace/pick-folder');
    return data.path;
  }
};

export const fileApi = {
  async roots(): Promise<string[]> {
    const { data } = await http.get<string[]>('/files/roots');
    return data;
  },
  async tree(root: string): Promise<FileTreeNode> {
    const { data } = await http.get<FileTreeNode>('/files/tree', { params: { root, depth: 4 } });
    return data;
  },
  async read(path: string): Promise<{ path: string; content: string; size: number; modifiedAt: string }> {
    const { data } = await http.get<{ path: string; content: string; size: number; modifiedAt: string }>('/files/read', { params: { path } });
    return data;
  },
  async write(path: string, content: string): Promise<{ path: string; modifiedAt: string }> {
    const { data } = await http.post<{ path: string; modifiedAt: string }>('/files/write', { path, content });
    return data;
  },
  async createFile(path: string): Promise<void> {
    await http.post('/files/create-file', { path });
  },
  async createFolder(path: string): Promise<void> {
    await http.post('/files/create-folder', { path });
  },
  async rename(from: string, to: string): Promise<void> {
    await http.post('/files/rename', { from, to });
  },
  async delete(path: string): Promise<void> {
    await http.delete('/files/delete', { params: { path } });
  },
  async search(root: string, query: string): Promise<FileSearchResult[]> {
    const { data } = await http.get<FileSearchResult[]>('/files/search', { params: { root, query } });
    return data;
  },
  async searchText(root: string, query: string): Promise<TextSearchResult[]> {
    const { data } = await http.get<TextSearchResult[]>('/files/search-text', { params: { root, query } });
    return data;
  },
  async openFinder(path: string): Promise<void> {
    await http.post('/files/open-finder', { path });
  }
};

export const documentApi = {
  async upload(files: File[]): Promise<DocumentUploadResponse> {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));
    const { data } = await http.post<DocumentUploadResponse>('/documents/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return data;
  },
  async remove(id: string): Promise<void> {
    await http.delete(`/documents/${encodeURIComponent(id)}`);
  }
};

export const projectApi = {
  async summary(root: string): Promise<ProjectSummary> {
    const { data } = await http.get<ProjectSummary>('/project/summary', { params: { root } });
    return data;
  }
};

export const terminalApi = {
  async run(command: string, cwd: string): Promise<TerminalResponse> {
    const { data } = await http.post<TerminalResponse>('/terminal/run', { command, cwd });
    return data;
  },
  stream(
    command: string,
    cwd: string,
    onOutput: (stream: 'stdout' | 'stderr', text: string) => void,
    onDone: (result: TerminalResponse) => void,
    onError: (message: string) => void
  ): EventSource {
    const source = new EventSource(`/local-api/terminal/stream?command=${encodeURIComponent(command)}&cwd=${encodeURIComponent(cwd)}`);
    source.addEventListener('output', (event) => {
      const payload = JSON.parse((event as MessageEvent<string>).data) as { stream: 'stdout' | 'stderr'; text: string };
      onOutput(payload.stream, payload.text);
    });
    source.addEventListener('done', (event) => {
      const payload = JSON.parse((event as MessageEvent<string>).data) as TerminalResponse;
      source.close();
      onDone(payload);
    });
    source.addEventListener('error', (event) => {
      const data = (event as MessageEvent<string>).data;
      onError(data ? JSON.parse(data).error ?? 'Ошибка терминала' : 'Ошибка терминала');
      source.close();
    });
    source.onerror = () => {
      source.close();
      onError('Ошибка терминала');
    };
    return source;
  }
};

export function createChatStream(
  settings: AppSettings,
  model: string,
  messages: ChatMessage[],
  attachments: ChatAttachment[],
  onToken: (token: string) => void,
  onStatus: (message: string) => void,
  onDone: () => void,
  onError: (message: string) => void,
  attachmentIds: string[] = []
): AbortController {
  const controller = new AbortController();
  fetch('/local-api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: messages.map(({ role, content }) => ({ role, content })),
      temperature: settings.temperature,
      numCtx: settings.contextSize,
      maxTokens: settings.maxTokens,
      ollamaUrl: settings.ollamaUrl,
      attachmentIds,
      attachments
    }),
    signal: controller.signal
  })
    .then(async (response) => {
      if (!response.body) throw new Error('Пустой поток ответа');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';
        for (const event of events) {
          const eventName = event.match(/^event: (.+)$/m)?.[1];
          const dataRaw = event.match(/^data: (.+)$/m)?.[1];
          if (!dataRaw) continue;
          const data = JSON.parse(dataRaw) as { content?: string; error?: string; message?: string };
          if (eventName === 'token' && data.content) onToken(data.content);
          if (eventName === 'status' && data.message) onStatus(data.message);
          if (eventName === 'error') onError(data.error ?? 'Ошибка генерации');
          if (eventName === 'done') onDone();
        }
      }
    })
    .catch((error: unknown) => {
      if (!controller.signal.aborted) onError(error instanceof Error ? error.message : 'Ошибка подключения');
    });
  return controller;
}

export function createPullStream(
  model: string,
  onProgress: (text: string, id?: string) => void,
  onDone: () => void,
  onError: (message: string) => void
): EventSource {
  const source = new EventSource(`/local-api/downloads/pull?model=${encodeURIComponent(model)}`);
  source.addEventListener('started', (event) => {
    const payload = JSON.parse((event as MessageEvent<string>).data) as { id: string };
    onProgress('Загрузка началась', payload.id);
  });
  source.addEventListener('progress', (event) => {
    const payload = JSON.parse((event as MessageEvent<string>).data) as { chunk: string };
    onProgress(payload.chunk);
  });
  source.addEventListener('done', () => {
    source.close();
    onDone();
  });
  source.onerror = () => {
    source.close();
    onError('Ошибка загрузки модели');
  };
  return source;
}
