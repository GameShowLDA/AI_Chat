import type { ChatRequestBody, GenerateRequestBody } from '../types.js';
import { OllamaService } from './ollama/OllamaService.js';
import { DocumentService } from './documents/DocumentService.js';

type StatusCallback = (message: string) => void;

export class ChatService {
  constructor(
    private readonly ollama: OllamaService,
    private readonly documents: DocumentService
  ) {}

  async streamChat(body: ChatRequestBody, onChunk: (content: string) => void, onStatus: StatusCallback, signal: AbortSignal): Promise<void> {
    const messages = await this.prepareMessages(body, onStatus);
    console.info(
      `[chat] model=${body.model} messages=${messages.length} attachments=${(body.attachmentIds ?? []).length} ollama=${body.ollamaUrl ?? 'default'}`
    );
    await this.ollama.streamChat({ ...body, messages }, onChunk, signal);
  }

  streamGenerate(body: GenerateRequestBody, onChunk: (content: string) => void, signal: AbortSignal): Promise<void> {
    return this.ollama.streamGenerate(body, onChunk, signal);
  }

  private async prepareMessages(body: ChatRequestBody, onStatus: StatusCallback) {
    const messages = this.sanitizeMessages(body.messages);
    if (!body.model?.trim()) {
      throw new Error('Не выбрана модель Ollama.');
    }
    if (messages.length === 0) {
      throw new Error('Пустой запрос к Ollama: не найдено сообщений для отправки.');
    }
    if (!messages.some((message) => message.role === 'user')) {
      throw new Error('Пустой запрос к Ollama: не найдено сообщения пользователя.');
    }

    await this.ensureModelExists(body.model, body.ollamaUrl);

    const attachmentIds = this.extractAttachmentIds(body);
    if (attachmentIds.length === 0) {
      return messages;
    }

    onStatus('Читаю документ...');
    const { context, records } = await this.documents.loadContext(attachmentIds);
    const images = await this.documents.loadImages(attachmentIds);

    if (records.length === 0 && images.length === 0) {
      onStatus('Документы не найдены в кэше');
      return messages;
    }

    onStatus('Извлекаю текст...');
    onStatus('Анализирую структуру...');
    onStatus('Индексирую...');

    const textRecords = records.filter((record) => !this.isImageKind(record.kind));
    const imageRecords = records.filter((record) => this.isImageKind(record.kind));

    if (context.trim()) {
      const systemIndex = messages.findIndex((message) => message.role === 'system');
      const attachmentBlock = [
        'Ниже находятся вложенные документы пользователя.',
        'Используй их как часть контекста диалога.',
        context
      ].join('\n\n');

      if (systemIndex >= 0) {
        messages[systemIndex] = {
          ...messages[systemIndex],
          content: [messages[systemIndex].content, attachmentBlock].filter(Boolean).join('\n\n')
        };
      } else {
        messages.unshift({ role: 'system', content: attachmentBlock });
      }
    }

    if (images.length > 0) {
      const lastUserIndex = [...messages].reverse().findIndex((message) => message.role === 'user');
      if (lastUserIndex >= 0) {
        const index = messages.length - 1 - lastUserIndex;
        messages[index] = {
          ...messages[index],
          images: images.map((image) => image.data)
        };
      }
    }

    const statusSuffix = [];
    if (textRecords.length > 0) statusSuffix.push(`${textRecords.length} документ(ов)`);
    if (imageRecords.length > 0) statusSuffix.push(`${imageRecords.length} изображение(й)`);
    onStatus(statusSuffix.length > 0 ? `Готово · ${statusSuffix.join(', ')}` : 'Готово');
    return messages;
  }

  private sanitizeMessages(messages: ChatRequestBody['messages']): ChatRequestBody['messages'] {
    return messages
      .filter((message) => message && typeof message.content === 'string')
      .map((message) => ({
        role: message.role,
        content: message.content.trim()
      }))
      .filter((message) => Boolean(message.content) && this.isValidRole(message.role));
  }

  private isValidRole(role: string): role is 'system' | 'user' | 'assistant' {
    return role === 'system' || role === 'user' || role === 'assistant';
  }

  private async ensureModelExists(model: string, ollamaUrl?: string): Promise<void> {
    const tags = await this.ollama.tags(ollamaUrl);
    const target = model.trim();
    const found = tags.models.some((item) => item.name === target || item.model === target || item.name.startsWith(`${target}:`));
    if (!found) {
      throw new Error(`Модель "${target}" не найдена в Ollama. Обновите список моделей или выберите другую.`);
    }
  }

  private isImageKind(kind: string): kind is 'png' | 'jpg' | 'webp' {
    return kind === 'png' || kind === 'jpg' || kind === 'webp';
  }

  private extractAttachmentIds(body: ChatRequestBody): string[] {
    const ids = new Set<string>();
    for (const attachment of body.attachments ?? []) {
      if (attachment.status === 'ready' && attachment.serverId) {
        ids.add(attachment.serverId);
      }
    }
    for (const attachmentId of body.attachmentIds ?? []) {
      if (attachmentId.trim()) {
        ids.add(attachmentId.trim());
      }
    }
    return [...ids];
  }
}
