import { FileImageOutlined, FileTextOutlined, PaperClipOutlined, PauseCircleOutlined, SendOutlined, SyncOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Input, Modal, Select, Space, Tooltip, notification } from 'antd';
import { nanoid } from 'nanoid';
import { useEffect, useMemo, useRef, useState } from 'react';
import { VirtualizedMessages } from '../../features/chat/VirtualizedMessages';
import { createChatStream, documentApi, healthApi, modelApi } from '../../services/api';
import { useChatStore } from '../../store/chatStore';
import { useChatInputStore } from '../../store/chatInputStore';
import { usePromptStore } from '../../store/promptStore';
import { useSettingsStore } from '../../store/settingsStore';
import type { ChatAttachment, ChatMessage } from '../../types/domain';
import { nowIso } from '../../shared/lib/format';
import { isLikelyOllamaPayloadError, pickFallbackModel } from '../../shared/lib/ollama';

const supportedExtensions = new Set(['pdf', 'docx', 'txt', 'md', 'json', 'cs', 'ts', 'js', 'xml', 'xaml', 'yaml', 'yml', 'log', 'png', 'jpg', 'jpeg', 'webp', 'zip']);
const supportedMimePrefixes = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/',
  'application/json',
  'image/',
  'application/zip',
  'application/x-zip'
];

export function ChatPage(): React.ReactElement {
  const settings = useSettingsStore((state) => state.settings);
  const conversations = useChatStore((state) => state.conversations);
  const activeConversationId = useChatStore((state) => state.activeConversationId);
  const addMessage = useChatStore((state) => state.addMessage);
  const updateMessage = useChatStore((state) => state.updateMessage);
  const replaceMessagesAfter = useChatStore((state) => state.replaceMessagesAfter);
  const pendingAttachments = useChatInputStore((state) => state.pendingAttachmentsByChatId[activeConversationId] ?? []);
  const addPendingAttachment = useChatInputStore((state) => state.addPendingAttachment);
  const updatePendingAttachment = useChatInputStore((state) => state.updatePendingAttachment);
  const removePendingAttachment = useChatInputStore((state) => state.removePendingAttachment);
  const prompts = usePromptStore((state) => state.prompts);
  const selectedPromptId = usePromptStore((state) => state.selectedPromptId);
  const selectedPrompt = prompts.find((prompt) => prompt.id === selectedPromptId);
  const activeChat = conversations.find((chat) => chat.id === activeConversationId) ?? conversations[0] ?? null;
  const activeChatId = activeChat?.id ?? activeConversationId;
  const activeMessages = activeChat?.messages ?? [];
  const [model, setModel] = useState(settings.startupModel);
  const [text, setText] = useState('');
  const [isStreaming, setStreaming] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const fileRefMap = useRef(new Map<string, File>());
  const objectUrlMap = useRef(new Map<string, string>());

  const availableModels = useQuery({
    queryKey: ['available-models', settings.ollamaUrl],
    queryFn: () => modelApi.available(settings.ollamaUrl)
  });
  const health = useQuery({
    queryKey: ['health', settings.ollamaUrl],
    queryFn: () => healthApi.check(settings.ollamaUrl),
    refetchInterval: 7000
  });

  const modelOptions = useMemo(() => availableModels.data?.map((item) => ({ value: item.id, label: item.label })) ?? [], [availableModels.data]);
  const selectedModel = model || settings.startupModel || modelOptions[0]?.value;
  const readyAttachments = pendingAttachments.filter((attachment) => attachment.status === 'ready' && Boolean(attachment.serverId));
  const blockingAttachments = pendingAttachments.filter((attachment) => attachment.status === 'uploading' || attachment.status === 'processing');

  useEffect(() => {
    const urlMap = objectUrlMap.current;
    return () => {
      for (const url of urlMap.values()) {
        URL.revokeObjectURL(url);
      }
      urlMap.clear();
    };
  }, []);

  const send = async (options?: { prompt?: string; history?: ChatMessage[]; skipUserMessage?: boolean }) => {
    if (!selectedModel) {
      notification.error({ message: 'Модель не выбрана', description: 'Выберите Ollama-модель или импортированную локальную модель.' });
      return;
    }

    if (blockingAttachments.length > 0) {
      notification.info({ message: 'Дождитесь обработки вложений', description: 'Сначала завершите загрузку документов.' });
      return;
    }

    const prompt = (options?.prompt ?? text).trim();
    const skipUserMessage = options?.skipUserMessage ?? false;
    const history = options?.history ?? activeMessages;
    if (!prompt) return;

    const attachmentsSnapshot = readyAttachments.map((attachment) => ({ ...attachment }));
    const userMessage: ChatMessage = { id: nanoid(), role: 'user', content: prompt, createdAt: nowIso(), attachments: attachmentsSnapshot };
    const assistantId = nanoid();
    const assistantMessage: ChatMessage = { id: assistantId, role: 'assistant', content: '', createdAt: nowIso(), isStreaming: true };

    if (!skipUserMessage) {
      addMessage(activeChatId, {
        ...userMessage,
        attachments: attachmentsSnapshot
      });
      setText('');
    }
    addMessage(activeChatId, assistantMessage);
    setStreaming(true);

    const system: ChatMessage = { id: 'system', role: 'system', content: selectedPrompt?.content || settings.defaultSystemPrompt, createdAt: nowIso() };
    const attachmentIds = attachmentsSnapshot.map((attachment) => attachment.serverId!).filter(Boolean);
    const messages = skipUserMessage ? history : [...history, userMessage];

    let statusText = '';
    let answerText = '';
    let responseStarted = false;

    const updateAssistant = (isFinal = false) => {
      const content = [statusText, answerText].filter(Boolean).join(responseStarted && statusText && answerText ? '\n\n' : '\n');
      updateMessage(activeChatId, assistantId, content, !isFinal);
    };

    controllerRef.current = createChatStream(
      settings,
      selectedModel,
      [system, ...messages],
      attachmentsSnapshot,
      (token) => {
        responseStarted = true;
        answerText += token;
        updateAssistant();
      },
      (message) => {
        statusText = statusText ? `${statusText}\n● ${message}` : `● ${message}`;
        updateAssistant();
      },
      () => {
        updateAssistant(true);
        setStreaming(false);
      },
      (message) => {
        updateMessage(activeChatId, assistantId, `Ошибка подключения: ${message}`, false);
        if (isLikelyOllamaPayloadError(message)) {
          const fallbackModel = pickFallbackModel(modelOptions.map((option) => String(option.value)), selectedModel);
          if (fallbackModel) {
            Modal.confirm({
              title: 'Модель вернула ошибку',
              content: `Попробовать ${fallbackModel}?`,
              okText: 'Да',
              cancelText: 'Нет',
              onOk: () => {
                setModel(fallbackModel);
                void send({
                  prompt,
                  history: [...history, userMessage],
                  skipUserMessage: true
                });
              }
            });
          }
        }
        setStreaming(false);
      },
      attachmentIds
    );
    for (const attachment of attachmentsSnapshot) {
      if (attachment.localUrl) {
        URL.revokeObjectURL(attachment.localUrl);
      }
      fileRefMap.current.delete(attachment.id);
      objectUrlMap.current.delete(attachment.id);
      removePendingAttachment(activeChatId, attachment.id);
    }
  };

  const stop = () => {
    controllerRef.current?.abort();
    setStreaming(false);
  };

  const processAttachment = async (attachmentId: string, file: File) => {
    updatePendingAttachment(activeConversationId, attachmentId, {
      status: 'processing',
      uploadState: 'processing',
      parsedState: 'processing',
      error: undefined
    });

    try {
      const response = await documentApi.upload([file]);
      const uploaded = response.documents[0];
      if (!uploaded) throw new Error('Не удалось обработать документ');
      updatePendingAttachment(activeConversationId, attachmentId, {
        serverId: uploaded.id,
        status: 'ready',
        uploadState: 'ready',
        parsedState: 'ready',
        uploadedAt: uploaded.uploadedAt,
        excerpt: uploaded.excerpt,
        textPreview: uploaded.textPreview,
        wordCount: uploaded.wordCount,
        charCount: uploaded.charCount,
        name: uploaded.name,
        size: uploaded.size,
        mimeType: uploaded.mimeType,
        kind: uploaded.kind,
        error: undefined
      });
    } catch (error) {
      updatePendingAttachment(activeConversationId, attachmentId, {
        status: 'error',
        uploadState: 'error',
        parsedState: 'error',
        error: error instanceof Error ? error.message : 'Не удалось загрузить документ'
      });
    }
  };

  const uploadAttachments = async (files: File[]) => {
    const validFiles = files.filter((file) => isSupported(file));
    if (validFiles.length === 0) {
      notification.info({ message: 'Поддерживаются PDF, DOCX, TXT, MD, JSON, код, изображения и ZIP' });
      return;
    }

    for (const file of validFiles) {
      const attachmentId = nanoid();
      const localUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;
      if (localUrl) {
        objectUrlMap.current.set(attachmentId, localUrl);
      }
      fileRefMap.current.set(attachmentId, file);
      addPendingAttachment(activeConversationId, {
        id: attachmentId,
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        kind: kindFromFile(file),
        status: 'uploading',
        uploadState: 'uploading',
        parsedState: 'idle',
        localUrl
      });

      void processAttachment(attachmentId, file);
    }
  };

  const retryAttachment = async (attachmentId: string) => {
    const file = fileRefMap.current.get(attachmentId);
    if (!file) {
      notification.error({ message: 'Файл недоступен для повтора' });
      return;
    }
    await processAttachment(attachmentId, file);
  };

  const removeAttachmentDraft = (attachmentId: string) => {
    const localUrl = objectUrlMap.current.get(attachmentId);
    if (localUrl) {
      URL.revokeObjectURL(localUrl);
      objectUrlMap.current.delete(attachmentId);
    }
    fileRefMap.current.delete(attachmentId);
    removePendingAttachment(activeConversationId, attachmentId);
  };

  return (
    <section className="chat-page">
      <header className="topbar glass">
        <div>
          <h1>Чат</h1>
          <p>{health.data?.running ? 'Подключено к Ollama' : 'Ollama недоступна · можно использовать локальную модель'}</p>
        </div>
        <Space wrap>
          <Select value={selectedModel} placeholder="Выберите модель" options={modelOptions} onChange={setModel} className="model-select" />
          <Button icon={<SyncOutlined />} onClick={() => void availableModels.refetch()}>
            Обновить список моделей
          </Button>
        </Space>
      </header>

      {!health.data?.running && (
        <Alert className="connection-alert" type="warning" showIcon title="Ollama не запущена" description="Приложение работает без Ollama. Импортируйте GGUF/MLX модель в разделе «Модели» или выберите уже импортированную локальную модель." />
      )}

      <VirtualizedMessages
        messages={activeMessages}
        onEdit={(messageId, content) => updateMessage(activeChatId, messageId, content)}
        onRegenerate={(messageId) => {
          const index = activeMessages.findIndex((message) => message.id === messageId);
          const previous = activeMessages.slice(0, Math.max(0, index));
          replaceMessagesAfter(activeChatId, previous.at(-1)?.id ?? messageId);
          const lastUserMessage = [...previous].reverse().find((message) => message.role === 'user');
          if (lastUserMessage) {
            void send({
              prompt: lastUserMessage.content,
              history: previous.filter((message) => message.role !== 'assistant' || message.content.trim()),
              skipUserMessage: true
            });
          }
        }}
      />

      <footer
        className={`composer glass attachment-dropzone ${dropActive ? 'drag-active' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDropActive(true);
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDropActive(false);
          void uploadAttachments(Array.from(event.dataTransfer.files));
        }}
        onPaste={(event) => {
          const files = Array.from(event.clipboardData.files ?? []);
          if (files.length > 0) {
            event.preventDefault();
            void uploadAttachments(files);
          }
        }}
      >
        {pendingAttachments.length > 0 && (
          <div className="attachment-preview-list">
            {pendingAttachments.map((attachment) => (
              <div key={attachment.id} className={`attachment-preview ${attachment.status}`}>
                <div className="attachment-meta">
                  {isImageKind(attachment.kind) && attachment.localUrl ? <img className="attachment-thumbnail" src={attachment.localUrl} alt={attachment.name} /> : null}
                  <span className="attachment-kind-icon">{attachmentIcon(attachment.kind)}</span>
                  <div>
                    <strong>{attachment.name}</strong>
                    <div className="attachment-size">{formatBytes(attachment.size)}</div>
                    {attachment.status === 'error' && attachment.error ? <div className="attachment-error">{attachment.error}</div> : null}
                    {attachment.status === 'ready' ? <div className="attachment-ready">✓ Готово</div> : null}
                    {attachment.status === 'processing' || attachment.status === 'uploading' ? (
                      <div className="attachment-uploading">⟳ Обработка...</div>
                    ) : null}
                    {attachment.status === 'ready' && attachment.excerpt ? <div className="attachment-excerpt">{attachment.excerpt}</div> : null}
                  </div>
                </div>
                <Space>
                  {attachment.status === 'error' && (
                    <Button size="small" onClick={() => void retryAttachment(attachment.id)}>
                      Повторить
                    </Button>
                  )}
                  <Button size="small" danger onClick={() => removeAttachmentDraft(attachment.id)}>
                    Удалить
                  </Button>
                </Space>
              </div>
            ))}
          </div>
        )}

        <div className="composer-row">
          <Space>
            <Tooltip title="Добавить документ">
              <Button className="attachment-button" icon={<PaperClipOutlined />} onClick={() => fileInputRef.current?.click()}>
                📎
              </Button>
            </Tooltip>
            <input
              ref={fileInputRef}
              type="file"
              hidden
              multiple
              accept=".pdf,.docx,.txt,.md,.json,.cs,.ts,.js,.xml,.xaml,.yaml,.yml,.log,.png,.jpg,.jpeg,.webp,.zip,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,application/json,image/*,application/zip"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = '';
                void uploadAttachments(files);
              }}
            />
          </Space>
          <Input.TextArea
            value={text}
            autoSize={{ minRows: 2, maxRows: 7 }}
            placeholder="Введите сообщение..."
            onChange={(event) => setText(event.target.value)}
            onPressEnter={(event) => {
              if (!event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
          />
          <Tooltip title={isStreaming ? 'Остановить генерацию' : 'Отправить'}>
            <Button type="primary" shape="circle" icon={isStreaming ? <PauseCircleOutlined /> : <SendOutlined />} onClick={isStreaming ? stop : () => void send()} />
          </Tooltip>
        </div>
      </footer>
    </section>
  );
}

function isSupported(file: File): boolean {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  return supportedExtensions.has(extension) || supportedMimePrefixes.some((prefix) => file.type.startsWith(prefix));
}

function kindFromFile(file: File): ChatAttachment['kind'] {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (extension === 'pdf' || file.type === 'application/pdf') return 'pdf';
  if (extension === 'docx' || file.type.includes('wordprocessingml')) return 'docx';
  if (extension === 'json' || file.type.includes('json')) return 'json';
  if (extension === 'cs') return 'cs';
  if (extension === 'ts') return 'ts';
  if (extension === 'js') return 'js';
  if (extension === 'xml') return 'xml';
  if (extension === 'xaml') return 'xaml';
  if (extension === 'yaml' || extension === 'yml') return 'yaml';
  if (extension === 'log') return 'log';
  if (extension === 'png' || file.type.includes('png')) return 'png';
  if (extension === 'jpg' || extension === 'jpeg' || file.type.includes('jpeg')) return 'jpg';
  if (extension === 'webp' || file.type.includes('webp')) return 'webp';
  if (extension === 'zip' || file.type.includes('zip')) return 'zip';
  if (extension === 'md' || file.type.includes('markdown')) return 'md';
  return 'txt';
}

function attachmentIcon(kind: ChatAttachment['kind']): React.ReactNode {
  switch (kind) {
    case 'png':
    case 'jpg':
    case 'webp':
      return <FileImageOutlined />;
    default:
      return <FileTextOutlined />;
  }
}

function isImageKind(kind: ChatAttachment['kind']): boolean {
  return kind === 'png' || kind === 'jpg' || kind === 'webp';
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} Б`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} КБ`;
  return `${(size / 1024 / 1024).toFixed(1)} МБ`;
}
