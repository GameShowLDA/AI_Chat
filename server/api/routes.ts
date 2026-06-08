import { Router } from 'express';
import multer from 'multer';
import { CommandService } from '../commands/CommandService.js';
import { TerminalService } from '../commands/TerminalService.js';
import { ChatService } from '../services/ChatService.js';
import { DocumentService } from '../services/documents/DocumentService.js';
import { ModelService } from '../services/ModelService.js';
import { FileSystemService } from '../services/files/FileSystemService.js';
import { OllamaService } from '../services/ollama/OllamaService.js';
import { StartupService } from '../services/system/StartupService.js';
import { WorkspaceService } from '../services/workspace/WorkspaceService.js';
import type { ChatRequestBody, GenerateRequestBody, StartupInstallRequest, TerminalRequestBody } from '../types.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';

const router = Router();
const commandService = new CommandService();
const fileSystemService = new FileSystemService();
const terminalService = new TerminalService(fileSystemService);
const workspaceService = new WorkspaceService();
const ollamaService = new OllamaService();
const startupService = new StartupService(ollamaService);
const modelService = new ModelService(ollamaService, commandService);
const documentService = new DocumentService();
const chatService = new ChatService(ollamaService, documentService);
const upload = multer({ dest: path.join(env.projectRoot, '.ollama-studio', 'incoming') });
void fs.mkdir(path.join(env.projectRoot, '.ollama-studio', 'incoming'), { recursive: true });

router.get('/startup/diagnostics', async (_req, res, next) => {
  try {
    res.json(await startupService.diagnostics());
  } catch (error) {
    next(error);
  }
});

router.post('/startup/install', async (req, res, next) => {
  try {
    const body = req.body as StartupInstallRequest;
    res.json(await startupService.install(body));
  } catch (error) {
    next(error);
  }
});

router.get('/health', async (req, res) => {
  const url = typeof req.query.url === 'string' ? req.query.url : undefined;
  const [installed, health] = await Promise.all([ollamaService.isInstalled(), ollamaService.health(url)]);
  res.json({ installed, ...health });
});

router.get('/models/installed', async (req, res, next) => {
  try {
    const url = typeof req.query.url === 'string' ? req.query.url : undefined;
    res.json(await modelService.installed(url));
  } catch (error) {
    next(error);
  }
});

router.get('/models/available', async (req, res, next) => {
  try {
    const url = typeof req.query.url === 'string' ? req.query.url : undefined;
    res.json(await modelService.available(url));
  } catch (error) {
    next(error);
  }
});

router.get('/models/running', async (req, res, next) => {
  try {
    const url = typeof req.query.url === 'string' ? req.query.url : undefined;
    res.json(await modelService.running(url));
  } catch (error) {
    next(error);
  }
});

router.get('/models/catalog', (_req, res) => {
  res.json(modelService.catalog());
});

router.get('/models/local', async (_req, res, next) => {
  try {
    res.json(await modelService.local());
  } catch (error) {
    next(error);
  }
});

router.post('/models/local/import', upload.single('model'), async (req, res, next) => {
  try {
    if (!req.file) throw new Error('Файл модели не передан.');
    try {
      res.json(await modelService.importLocal(req.file));
    } finally {
      await fs.unlink(req.file.path).catch(() => undefined);
    }
  } catch (error) {
    next(error);
  }
});

router.post('/models/local/:id/validate', async (req, res, next) => {
  try {
    res.json(await modelService.validateLocal(req.params.id));
  } catch (error) {
    next(error);
  }
});

router.delete('/models/local/:id', async (req, res, next) => {
  try {
    await modelService.removeLocal(req.params.id);
    res.json({ deleted: true });
  } catch (error) {
    next(error);
  }
});

router.post('/models/local/open-folder', async (_req, res, next) => {
  try {
    await modelService.openLocalFolder();
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.delete('/models/:model', async (req, res, next) => {
  try {
    res.json(await modelService.remove(req.params.model));
  } catch (error) {
    next(error);
  }
});

router.post('/server/start', async (_req, res, next) => {
  try {
    res.json(await commandService.startServer());
  } catch (error) {
    next(error);
  }
});

router.post('/server/serve', (_req, res) => {
  res.json(commandService.serveFallback());
});

router.post('/server/stop', async (_req, res, next) => {
  try {
    res.json(await commandService.stopServer());
  } catch (error) {
    next(error);
  }
});

router.post('/server/restart', async (_req, res, next) => {
  try {
    await commandService.stopServer();
    res.json(await commandService.startServer());
  } catch (error) {
    next(error);
  }
});

router.get('/downloads/pull', (req, res) => {
  const model = typeof req.query.model === 'string' ? req.query.model : '';
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive'
  });

  const send = (event: string, payload: unknown) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const startedAt = Date.now();
  const id = commandService.startPull(
    model,
    (chunk) => send('progress', { chunk, elapsedMs: Date.now() - startedAt }),
    (result) => {
      send('done', result);
      res.end();
    }
  );
  send('started', { id, model });
  req.on('close', () => commandService.cancelPull(id));
});

router.post('/downloads/:id/cancel', (req, res) => {
  res.json({ cancelled: commandService.cancelPull(req.params.id) });
});

router.post('/chat/stream', (req, res) => {
  streamSse(res, (signal, send, status) => chatService.streamChat(req.body as ChatRequestBody, send, status, signal));
});

router.post('/generate/stream', (req, res) => {
  streamSse(res, (signal, send) => chatService.streamGenerate(req.body as GenerateRequestBody, send, signal));
});

router.get('/files/roots', (_req, res) => {
  res.json(fileSystemService.allowedRoots());
});

router.get('/files/tree', async (req, res, next) => {
  try {
    const root = typeof req.query.root === 'string' ? req.query.root : env.projectRoot;
    const depth = typeof req.query.depth === 'string' ? Number(req.query.depth) : undefined;
    res.json(await fileSystemService.tree(root, depth));
  } catch (error) {
    next(error);
  }
});

router.get('/files/read', async (req, res, next) => {
  try {
    const filePath = typeof req.query.path === 'string' ? req.query.path : '';
    res.json(await fileSystemService.readFile(filePath));
  } catch (error) {
    next(error);
  }
});

router.post('/files/write', async (req, res, next) => {
  try {
    const body = req.body as { path?: string; content?: string };
    res.json(await fileSystemService.writeFile(body.path ?? '', body.content ?? ''));
  } catch (error) {
    next(error);
  }
});

router.post('/files/create-file', async (req, res, next) => {
  try {
    const body = req.body as { path?: string };
    res.json(await fileSystemService.createFile(body.path ?? ''));
  } catch (error) {
    next(error);
  }
});

router.post('/files/create-folder', async (req, res, next) => {
  try {
    const body = req.body as { path?: string };
    res.json(await fileSystemService.createFolder(body.path ?? ''));
  } catch (error) {
    next(error);
  }
});

router.post('/files/rename', async (req, res, next) => {
  try {
    const body = req.body as { from?: string; to?: string };
    res.json(await fileSystemService.rename(body.from ?? '', body.to ?? ''));
  } catch (error) {
    next(error);
  }
});

router.delete('/files/delete', async (req, res, next) => {
  try {
    const filePath = typeof req.query.path === 'string' ? req.query.path : '';
    res.json(await fileSystemService.delete(filePath));
  } catch (error) {
    next(error);
  }
});

router.get('/files/search', async (req, res, next) => {
  try {
    const root = typeof req.query.root === 'string' ? req.query.root : env.projectRoot;
    const query = typeof req.query.query === 'string' ? req.query.query : '';
    res.json(await fileSystemService.searchFiles(root, query));
  } catch (error) {
    next(error);
  }
});

router.get('/files/search-text', async (req, res, next) => {
  try {
    const root = typeof req.query.root === 'string' ? req.query.root : env.projectRoot;
    const query = typeof req.query.query === 'string' ? req.query.query : '';
    res.json(await fileSystemService.searchText(root, query));
  } catch (error) {
    next(error);
  }
});

router.post('/files/open-finder', async (req, res, next) => {
  try {
    const body = req.body as { path?: string };
    await fileSystemService.openInFinder(body.path ?? '');
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.get('/project/summary', async (req, res, next) => {
  try {
    const root = typeof req.query.root === 'string' ? req.query.root : env.projectRoot;
    res.json(await fileSystemService.projectSummary(root));
  } catch (error) {
    next(error);
  }
});

router.post('/terminal/run', async (req, res, next) => {
  try {
    const body = req.body as TerminalRequestBody;
    res.json(await terminalService.run(body.command, body.cwd));
  } catch (error) {
    next(error);
  }
});

router.get('/terminal/stream', async (req, res, next) => {
  try {
    const command = typeof req.query.command === 'string' ? req.query.command : '';
    const cwd = typeof req.query.cwd === 'string' ? req.query.cwd : env.projectRoot;
    await terminalService.stream(command, cwd, res);
  } catch (error) {
    next(error);
  }
});

router.post('/workspace/pick-folder', async (_req, res, next) => {
  try {
    res.json({ path: await workspaceService.pickFolder() });
  } catch (error) {
    next(error);
  }
});

router.post('/documents/upload', upload.array('files', 8), async (req, res, next) => {
  try {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const documents = [];
    for (const file of files) {
      try {
        documents.push(await documentService.upload(file));
      } finally {
        await fs.unlink(file.path).catch(() => undefined);
      }
    }
    res.json({ documents });
  } catch (error) {
    next(error);
  }
});

router.get('/documents/:id', async (req, res, next) => {
  try {
    res.json(await documentService.getById(req.params.id));
  } catch (error) {
    next(error);
  }
});

router.delete('/documents/:id', async (req, res, next) => {
  try {
    await documentService.remove(req.params.id);
    res.json({ deleted: true });
  } catch (error) {
    next(error);
  }
});

function streamSse(
  res: Parameters<Parameters<typeof router.post>[1]>[1],
  runner: (signal: AbortSignal, send: (content: string) => void, status: (message: string) => void) => Promise<void>
): void {
  const controller = new AbortController();
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive'
  });
  const send = (event: string, payload: unknown) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };
  runner(
    controller.signal,
    (content) => send('token', { content }),
    (message) => send('status', { message })
  )
    .then(() => send('done', { ok: true }))
    .catch((error: unknown) => send('error', { error: error instanceof Error ? error.message : 'Ошибка генерации' }))
    .finally(() => res.end());
  res.on('close', () => controller.abort());
}

export { router };
