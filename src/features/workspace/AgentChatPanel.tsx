import { PauseCircleOutlined, SendOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Input, Modal, Select, Space, Typography, notification } from 'antd';
import { nanoid } from 'nanoid';
import { useMemo, useRef, useState } from 'react';
import { VirtualizedMessages } from '../chat/VirtualizedMessages';
import { TerminalPanel } from './TerminalPanel';
import { createChatStream, fileApi, healthApi, modelApi, projectApi, terminalApi } from '../../services/api';
import { useAgentStore } from '../../store/agentStore';
import { useChatStore } from '../../store/chatStore';
import { usePermissionDialog } from '../../shared/hooks/usePermissionDialog';
import { usePromptStore } from '../../store/promptStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useTerminalStore } from '../../store/terminalStore';
import { useWorkspaceStore } from '../../store/workspaceStore';
import type { AgentProgressStep, ChatMessage, AgentStepStatus } from '../../types/domain';
import { nowIso } from '../../shared/lib/format';
import { isLikelyOllamaPayloadError, pickFallbackModel } from '../../shared/lib/ollama';
import { classifyIntent } from '../../shared/lib/intentRouter';
import { joinPath } from '../../shared/lib/files';

export function AgentChatPanel(): React.ReactElement {
  const settings = useSettingsStore((state) => state.settings);
  const rootPath = useWorkspaceStore((state) => state.rootPath);
  const conversations = useChatStore((state) => state.conversations);
  const activeConversationId = useChatStore((state) => state.activeConversationId);
  const addMessage = useChatStore((state) => state.addMessage);
  const updateMessage = useChatStore((state) => state.updateMessage);
  const replaceMessagesAfter = useChatStore((state) => state.replaceMessagesAfter);
  const appendStatus = useAgentStore((state) => state.appendStatus);
  const setBusy = useAgentStore((state) => state.setBusy);
  const setCurrentTask = useAgentStore((state) => state.setCurrentTask);
  const setExecutionStatus = useAgentStore((state) => state.setExecutionStatus);
  const setProgress = useAgentStore((state) => state.setProgress);
  const appendTerminalLine = useTerminalStore((state) => state.appendLine);
  const setTerminalCwd = useTerminalStore((state) => state.setCwd);
  const { requestPermission } = usePermissionDialog();
  const prompts = usePromptStore((state) => state.prompts);
  const selectedPromptId = usePromptStore((state) => state.selectedPromptId);
  const selectedPrompt = prompts.find((prompt) => prompt.id === selectedPromptId);
  const [text, setText] = useState('');
  const [model, setModel] = useState(settings.startupModel);
  const [isStreaming, setStreaming] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const terminalSourceRef = useRef<EventSource | null>(null);

  const activeConversation = conversations.find((conversation) => conversation.id === activeConversationId) ?? conversations[0];

  const availableModels = useQuery({
    queryKey: ['agent-available-models', settings.ollamaUrl],
    queryFn: () => modelApi.available(settings.ollamaUrl)
  });
  const health = useQuery({
    queryKey: ['agent-health', settings.ollamaUrl],
    queryFn: () => healthApi.check(settings.ollamaUrl),
    refetchInterval: 7000
  });

  const modelOptions = useMemo(() => availableModels.data?.map((item) => ({ value: item.id, label: item.label })) ?? [], [availableModels.data]);
  const selectedModel = model || settings.startupModel || modelOptions[0]?.value;

  const appendTerminalOutput = (stream: 'stdout' | 'stderr', chunk: string) => {
    const prefix = stream === 'stdout' ? '' : '[stderr] ';
    const line = `${prefix}${chunk.trimEnd()}`.trim();
    appendTerminalLine(line);
    if (line) {
      appendStatus(line);
    }
  };

  const updateAssistantProgress = (
    conversationId: string,
    assistantId: string,
    title: string,
    steps: AgentProgressStep[],
    answer: string,
    completed: boolean
  ) => {
    updateMessage(
      conversationId,
      assistantId,
      answer,
      !completed,
      { agentProgress: { title, steps, completed } }
    );
  };

  const runAgent = async (prompt: string, history: ChatMessage[], options?: { appendUserMessage?: boolean }) => {
    const appendUserMessage = options?.appendUserMessage ?? true;
    const conversationId = activeConversation.id;
    const intent = classifyIntent(prompt);

    setBusy(true);
    setCurrentTask(prompt);
    setExecutionStatus('analyzing');
    setProgress(10);
    setStreaming(true);
    appendStatus(`Классифицирую запрос как: ${intent.kind}`);

    const userMessage: ChatMessage = { id: nanoid(), role: 'user', content: prompt, createdAt: nowIso() };
    const assistantId = nanoid();

    if (appendUserMessage) {
      addMessage(conversationId, userMessage);
    }
    const initialSteps = createWorkflowSteps(intent.kind, intent.targetPath);
    const assistantTitle = promptTitleFromIntent(intent.kind);
    addMessage(conversationId, {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: nowIso(),
      isStreaming: true,
      agentProgress: { title: assistantTitle, steps: initialSteps, completed: false }
    });
    if (appendUserMessage) {
      setText('');
    }

    let workflowSteps = initialSteps;
    let answerText = '';
    const syncAssistant = (completed = false) => updateAssistantProgress(conversationId, assistantId, assistantTitle, workflowSteps, answerText, completed);
    const setStepStatus = (stepId: string, status: AgentStepStatus) => {
      let changed = false;
      workflowSteps = workflowSteps.map((step) => {
        if (step.id !== stepId) return step;
        changed = true;
        return { ...step, status };
      });
      if (changed) {
        syncAssistant(false);
      }
    };

    if (intent.kind === 'terminal' && intent.explicitCommand) {
      setStepStatus('analyze', 'completed');
      setStepStatus('read', 'completed');
      setStepStatus('stack', 'completed');
      setStepStatus('build', 'running');
      setExecutionStatus('waiting_permission');
      setProgress(25);
      const runAllowed = await requestPermission({
        kind: 'command',
        title: `AI хочет выполнить: ${intent.explicitCommand}`,
        detail: `Команда:\n${intent.explicitCommand}\n\nРабочая папка:\n${rootPath}`,
        workspaceRoot: rootPath,
        rememberKey: intent.explicitCommand
      });

      if (!runAllowed) {
        workflowSteps = workflowSteps.map((step) => (step.id === 'build' ? { ...step, status: 'failed' } : step));
        syncAssistant(false);
        appendStatus('Команда отклонена.');
        setExecutionStatus('error');
        setProgress(null);
        setBusy(false);
        setStreaming(false);
        return;
      }

      setExecutionStatus('executing');
      setProgress(50);
      answerText = `Запускаю команду: ${intent.explicitCommand}`;
      syncAssistant(false);
      appendStatus(`Запускаю ${intent.explicitCommand}...`);
      terminalSourceRef.current?.close();
      terminalSourceRef.current = terminalApi.stream(
        intent.explicitCommand,
        rootPath,
        (stream, chunk) => appendTerminalOutput(stream, chunk),
        (result) => {
          setTerminalCwd(result.cwd);
          answerText = `Команда завершилась с кодом ${result.code ?? 'ошибка'}.`;
          workflowSteps = workflowSteps.map((step) => (step.id === 'build' ? { ...step, status: result.code === 0 ? 'completed' : 'failed' } : step));
          syncAssistant(true);
          appendStatus(`Команда завершилась с кодом ${result.code ?? 'ошибка'}.`);
          terminalSourceRef.current = null;
          setExecutionStatus(result.code === 0 ? 'done' : 'error');
          setProgress(result.code === 0 ? 100 : null);
          setBusy(false);
          setStreaming(false);
        },
        (error) => {
          answerText = `Ошибка: ${error}`;
          workflowSteps = workflowSteps.map((step) => (step.id === 'build' ? { ...step, status: 'failed' } : step));
          syncAssistant(false);
          appendStatus(`Терминал: ${error}`);
          terminalSourceRef.current = null;
          setExecutionStatus('error');
          setProgress(null);
          setBusy(false);
          setStreaming(false);
        }
      );
      return;
    }

    setExecutionStatus('waiting_permission');
    setProgress(25);
    setStepStatus('analyze', 'running');
    const readAllowed = await requestPermission({
      kind: 'read',
      title: intent.targetPath ? `AI хочет прочитать файл: ${intent.targetPath}` : 'AI хочет прочитать проект',
      detail: intent.targetPath
        ? `Агенту нужен доступ к файлу:\n${joinPath(rootPath, intent.targetPath)}`
        : `Агенту нужен доступ к рабочей папке:\n${rootPath}`,
      workspaceRoot: rootPath,
      rememberKey: intent.targetPath ? `read-file:${intent.targetPath}` : 'read-project'
    });

    if (!readAllowed) {
      workflowSteps = workflowSteps.map((step) => (step.id === 'analyze' ? { ...step, status: 'failed' } : step));
      syncAssistant(false);
      appendStatus('Чтение проекта отклонено.');
      setExecutionStatus('error');
      setProgress(null);
      setBusy(false);
      setStreaming(false);
      return;
    }

    setExecutionStatus('reading');
    setProgress(45);
    appendStatus('Читаю структуру проекта...');
    setStepStatus('analyze', 'completed');
    setStepStatus('read', 'running');
    const summary = await projectApi.summary(rootPath);
    appendStatus(`Обнаружено ${summary.files.length} файлов.`);
    setProgress(60);
    setStepStatus('read', 'completed');
    setStepStatus('stack', 'running');

    const targetFileContent =
      intent.kind === 'file' && intent.targetPath ? await fileApi.read(joinPath(rootPath, intent.targetPath)).then((file) => file.content).catch(() => '') : '';
    setStepStatus('stack', 'completed');

    const systemPrompt = [
      selectedPrompt?.content ?? settings.defaultSystemPrompt,
      `Рабочая папка: ${rootPath}`,
      `Файлы: ${summary.files.slice(0, 300).join('\n')}`,
      summary.packageJson ? `package.json:\n${summary.packageJson}` : '',
      targetFileContent ? `Целевой файл:\n${targetFileContent}` : ''
    ]
      .filter(Boolean)
      .join('\n\n');

    controllerRef.current = createChatStream(
      settings,
      selectedModel,
      [
        { id: 'system', role: 'system', content: systemPrompt, createdAt: nowIso() },
        ...history,
        ...(appendUserMessage ? [userMessage] : [])
      ],
      [],
      (token) => {
        setExecutionStatus('streaming');
        setProgress(80);
        answerText += token;
        updateMessage(conversationId, assistantId, answerText, true, {
          agentProgress: { title: assistantTitle, steps: workflowSteps, completed: false }
        });
      },
      (message) => {
        appendStatus(message);
      },
      () => {
        workflowSteps = workflowSteps.map((step) => (step.status === 'running' ? { ...step, status: 'completed' } : step));
        answerText = answerText || 'Готово.';
        updateAssistantProgress(conversationId, assistantId, assistantTitle, workflowSteps, answerText, true);
        appendStatus('Ответ получен.');
        setExecutionStatus('done');
        setProgress(100);
        setBusy(false);
        setStreaming(false);
      },
      (message) => {
        workflowSteps = workflowSteps.map((step) => (step.status === 'running' ? { ...step, status: 'failed' } : step));
        answerText = `Ошибка: ${message}`;
        updateAssistantProgress(conversationId, assistantId, assistantTitle, workflowSteps, answerText, false);
        appendStatus(`Ошибка: ${message}`);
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
                void runAgent(prompt, [...history, userMessage], { appendUserMessage: false });
              }
            });
          }
        }
        setExecutionStatus('error');
        setProgress(null);
        setBusy(false);
        setStreaming(false);
      }
    );

    if (intent.kind === 'fix') {
      setExecutionStatus('executing');
      setProgress(90);
      setStepStatus('build', 'running');
      const buildCommand = detectBuildCommand(summary.packageJson, summary.files);
      if (buildCommand) {
        const runAllowed = await requestPermission({
          kind: 'command',
          title: `AI хочет выполнить: ${buildCommand}`,
          detail: `Команда:\n${buildCommand}\n\nРабочая папка:\n${rootPath}`,
          workspaceRoot: rootPath,
          rememberKey: buildCommand
        });
        if (runAllowed) {
          appendStatus(`Запускаю ${buildCommand}...`);
          terminalSourceRef.current?.close();
          terminalSourceRef.current = terminalApi.stream(
            buildCommand,
            rootPath,
            (stream, chunk) => appendTerminalOutput(stream, chunk),
            (result) => {
              setTerminalCwd(result.cwd);
              appendStatus(`Команда завершилась с кодом ${result.code ?? 'ошибка'}.`);
              terminalSourceRef.current = null;
              setStepStatus('build', result.code === 0 ? 'completed' : 'failed');
            },
            (error) => {
              appendStatus(`Терминал: ${error}`);
              terminalSourceRef.current = null;
              setStepStatus('build', 'failed');
            }
          );
        }
      }
      setStepStatus('fix', 'running');
    }
  };

  const send = async () => {
    const prompt = text.trim();
    if (!prompt) return;
    if (!selectedModel) {
      notification.error({ message: 'Модель не выбрана' });
      return;
    }

    const conversationHistory = activeConversation.messages;
    await runAgent(prompt, conversationHistory);
  };

  const stop = () => {
    controllerRef.current?.abort();
    terminalSourceRef.current?.close();
    setStreaming(false);
    setBusy(false);
    setExecutionStatus('idle');
    setProgress(null);
    appendStatus('Генерация остановлена.');
  };

  return (
    <section className="agent-chat-panel ide-panel">
      <div className="agent-chat-header">
        <div>
          <Typography.Text strong>Агент</Typography.Text>
          <div className="status-chip">{health.data?.running ? 'Подключено к Ollama' : 'Локальный режим доступен'}</div>
        </div>
        <Space>
          <Select value={selectedModel} placeholder="Модель" options={modelOptions} onChange={setModel} />
        </Space>
      </div>

      <div className="agent-messages">
        <VirtualizedMessages
          messages={activeConversation.messages}
          onEdit={(messageId, content) => updateMessage(activeConversation.id, messageId, content)}
          onRegenerate={(messageId) => {
            const index = activeConversation.messages.findIndex((message) => message.id === messageId);
            const previous = activeConversation.messages.slice(0, Math.max(0, index));
            replaceMessagesAfter(activeConversation.id, previous.at(-1)?.id ?? messageId);
            const lastUserMessage = [...previous].reverse().find((message) => message.role === 'user');
            if (lastUserMessage) {
              setText(lastUserMessage.content);
              void runAgent(lastUserMessage.content, previous.filter((message) => message.role !== 'assistant' || message.content.trim()), {
                appendUserMessage: false
              });
            }
          }}
        />
      </div>

      <footer className="agent-composer">
        <Input.TextArea
          value={text}
          autoSize={{ minRows: 2, maxRows: 5 }}
          placeholder="Опиши задачу для агента..."
          onChange={(event) => setText(event.target.value)}
          onPressEnter={(event) => {
            if (!event.shiftKey) {
              event.preventDefault();
              void send();
            }
          }}
        />
        <Space>
          <Button type="primary" icon={isStreaming ? <PauseCircleOutlined /> : <SendOutlined />} onClick={isStreaming ? stop : () => void send()}>
            {isStreaming ? 'Стоп' : 'Отправить'}
          </Button>
        </Space>
      </footer>

      <div className="agent-terminal-slot">
        <TerminalPanel />
      </div>
    </section>
  );
}

function detectBuildCommand(packageJson: string | undefined, files: string[]): string | null {
  if (packageJson) return 'npm run build';
  if (files.some((item) => item.endsWith('.sln') || item.endsWith('.csproj'))) return 'dotnet build';
  if (files.some((item) => item.endsWith('Cargo.toml'))) return 'cargo build';
  return null;
}

function createWorkflowSteps(kind: string, targetPath?: string): AgentProgressStep[] {
  const stepsByKind: Record<string, Array<[string, string]>> = {
    analysis: [
      ['analyze', 'Анализирую структуру проекта'],
      ['read', 'Читаю package.json'],
      ['stack', 'Определяю стек']
    ],
    file: [
      ['analyze', targetPath ? `Открываю файл ${targetPath}` : 'Анализирую запрос'],
      ['read', 'Читаю файл'],
      ['stack', 'Готовлю контекст']
    ],
    fix: [
      ['analyze', 'Анализирую структуру проекта'],
      ['read', 'Читаю package.json'],
      ['stack', 'Определяю стек'],
      ['build', 'Запускаю сборку'],
      ['fix', 'Исправляю ошибки'],
      ['retry', 'Повторная сборка']
    ],
    terminal: [
      ['analyze', 'Проверяю команду'],
      ['build', 'Запускаю команду'],
      ['retry', 'Показываю результат']
    ],
    chat: [
      ['analyze', 'Анализирую запрос'],
      ['read', 'Готовлю ответ']
    ]
  };

  return (stepsByKind[kind] ?? stepsByKind.chat).map(([id, label]) => ({ id, label, status: 'waiting' as AgentStepStatus }));
}

function promptTitleFromIntent(kind: string): string {
  switch (kind) {
    case 'fix':
      return 'Исправляю проект…';
    case 'file':
      return 'Изучаю файл…';
    case 'terminal':
      return 'Выполняю команду…';
    case 'analysis':
      return 'Анализирую проект…';
    default:
      return 'Готовлю ответ…';
  }
}
