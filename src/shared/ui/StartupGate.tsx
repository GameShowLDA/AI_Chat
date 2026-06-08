import { CheckCircleFilled, ExclamationCircleFilled, LoadingOutlined, ReloadOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Modal, Space, Spin, Tag, Typography, notification } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPullStream, serverApi, startupApi } from '../../services/api';
import type { PreflightCheck } from '../../types/domain';

interface StartupGateProps {
  children: React.ReactNode;
}

const PROMPT_STORAGE_KEY = 'ollama-studio-startup-prompts';

export function StartupGate({ children }: StartupGateProps): React.ReactElement {
  const navigate = useNavigate();
  const diagnosticsQuery = useQuery({
    queryKey: ['startup-diagnostics'],
    queryFn: () => startupApi.diagnostics(),
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 30_000
  });
  const diagnostics = diagnosticsQuery.data ?? null;
  const [installing, setInstalling] = useState<string | null>(null);
  const promptedRef = useRef<Set<string>>(new Set(readPromptedKeys()));
  const reloadDiagnostics = useCallback(async () => {
    await diagnosticsQuery.refetch();
  }, [diagnosticsQuery.refetch]);
  const installDependency = useCallback(
    async (dependency: 'node' | 'git' | 'python' | 'ollama', label: string): Promise<void> => {
      setInstalling(dependency);
      try {
        const result = await startupApi.install(dependency);
        if (result.code === 0) {
          notification.success({ message: `${label} установлена` });
          await reloadDiagnostics();
          return;
        }

        throw new Error(result.stderr || result.stdout || 'Ошибка установки');
      } catch (error) {
        Modal.error({
          title: `Не удалось автоматически установить ${label}`,
          content: (
            <Space direction="vertical">
              <Typography.Text>{error instanceof Error ? error.message : 'Неизвестная ошибка установки'}</Typography.Text>
              <Typography.Link href={manualUrlForDependency(dependency)} target="_blank" rel="noreferrer">
                {manualUrlForDependency(dependency)}
              </Typography.Link>
            </Space>
          ),
          okText: 'Повторить проверку',
          centered: true,
          onOk: () => void reloadDiagnostics()
        });
      } finally {
        setInstalling(null);
      }
    },
    [reloadDiagnostics]
  );

  useEffect(() => {
    if (!diagnostics) return;

    for (const check of diagnostics.checks) {
      if (check.key === 'ollama') continue;
      if ((check.status === 'missing' || check.status === 'broken') && check.installable && check.installCommand && !promptedRef.current.has(check.key)) {
        promptedRef.current.add(check.key);
        persistPromptedKeys(promptedRef.current);

        Modal.confirm({
          title: `Не найден ${check.label}.`,
          content: `Попробовать установить автоматически?\n\n${check.installCommand}`,
          okText: 'Да',
          cancelText: 'Нет',
          centered: true,
          async onOk() {
            const dependency = dependencyFromCheck(check);
            if (!dependency) return;
            await installDependency(dependency, check.label);
          }
        });
      }
    }
  }, [diagnostics, installDependency]);

  const missingChecks = useMemo(() => diagnostics?.checks.filter((check) => check.status !== 'ok') ?? [], [diagnostics]);
  const missingModels = useMemo(() => diagnostics?.requiredModels.filter((model) => !model.installed) ?? [], [diagnostics]);
  const loading = diagnosticsQuery.isLoading && !diagnostics;
  const loadError = diagnosticsQuery.error instanceof Error ? diagnosticsQuery.error.message : null;

  const startOllama = async () => {
    try {
      await serverApi.start();
      notification.success({ message: 'Ollama запускается' });
      await reloadDiagnostics();
    } catch (error) {
      notification.error({
        message: 'Не удалось запустить Ollama',
        description: error instanceof Error ? error.message : 'Проверьте, установлена ли Ollama.'
      });
    }
  };

  const pullModel = async (model: string) => {
    setInstalling(model);
    try {
      await new Promise<void>((resolve, reject) => {
        createPullStream(
          model,
          () => undefined,
          () => resolve(),
          (message) => reject(new Error(message))
        );
      });
      notification.success({ message: `Модель ${model} загружена` });
      await reloadDiagnostics();
    } catch (error) {
      notification.error({
        message: `Не удалось скачать ${model}`,
        description: error instanceof Error ? error.message : 'Проверьте подключение к Ollama.'
      });
    } finally {
      setInstalling(null);
    }
  };

  return (
    <div className="startup-gate">
      {loading && (
        <Card className="startup-card">
          <Space align="center">
            <Spin indicator={<LoadingOutlined spin />} />
            <div>
              <Typography.Title level={4}>Проверяем окружение</Typography.Title>
              <Typography.Text type="secondary">Сканируем локальные зависимости и Ollama...</Typography.Text>
            </div>
          </Space>
        </Card>
      )}

      {!loading && loadError && !diagnostics && (
        <Card className="startup-card startup-card-warning">
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Typography.Title level={4} style={{ marginBottom: 0 }}>
              Проверка окружения недоступна
            </Typography.Title>
            <Typography.Text type="secondary">{loadError}</Typography.Text>
            <Space>
              <Button icon={<ReloadOutlined />} onClick={() => void reloadDiagnostics()}>
                Повторить проверку
              </Button>
            </Space>
          </Space>
        </Card>
      )}

      {diagnostics && !diagnostics.ollamaInstalled && (
        <Card className="startup-card startup-card-warning">
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <div>
              <Typography.Title level={4} style={{ marginBottom: 4 }}>
                Ollama не найден
              </Typography.Title>
              <Typography.Text type="secondary">
                Приложение продолжает работать. Можно установить Ollama или использовать импортированную локальную GGUF/MLX модель.
              </Typography.Text>
            </div>
            <Space wrap>
              <Button type="primary" onClick={() => window.open('https://ollama.com/download', '_blank', 'noreferrer')}>
                Установить Ollama
              </Button>
              <Button onClick={() => navigate('/models')}>
                Использовать локальную модель
              </Button>
            </Space>
          </Space>
        </Card>
      )}

      {diagnostics && !diagnostics.ready && (
        <Card className="startup-card startup-card-warning">
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Space align="start" style={{ width: '100%', justifyContent: 'space-between' }}>
              <div>
                <Typography.Title level={4} style={{ marginBottom: 4 }}>
                  Проверка окружения
                </Typography.Title>
                <Typography.Text type="secondary">{diagnostics.summary}</Typography.Text>
              </div>
              <Button icon={<ReloadOutlined />} onClick={() => void reloadDiagnostics()}>
                Повторить проверку
              </Button>
            </Space>

            {diagnostics.checks.map((check) => (
              <CheckRow
                key={check.key}
                check={check}
                installing={installing === check.key}
                onAction={check.key === 'ollama' && check.status !== 'ok' ? startOllama : undefined}
                onInstall={
                  check.status !== 'ok' && check.installable && check.installCommand
                    ? () => {
                        const dependency = dependencyFromCheck(check);
                        if (dependency) void installDependency(dependency, check.label);
                      }
                    : undefined
                }
              />
            ))}

            {missingModels.length > 0 && (
              <div className="startup-models">
                <Typography.Text strong>Требуемые модели</Typography.Text>
                {missingModels.map((model) => (
                  <div key={model.name} className="startup-model-row">
                    <div>
                      <Typography.Text>{model.name}</Typography.Text>
                      <div>
                        <Typography.Text type="secondary">{model.description}</Typography.Text>
                      </div>
                    </div>
                    <Button type="primary" loading={installing === model.name} onClick={() => void pullModel(model.name)}>
                      Скачать
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {missingChecks.some((check) => check.detail?.includes('brew')) && (
              <Alert
                type="info"
                showIcon
                message="Для автоматической установки нужен Homebrew"
                description="Если Homebrew не установлен, используйте кнопки с ручной инструкцией в сообщениях об ошибках."
              />
            )}
          </Space>
        </Card>
      )}

      {diagnostics?.ready && (
        <div className="startup-ready-bar">
          <CheckCircleFilled />
          <span>{diagnostics.summary}</span>
          <Tag color="green">Готово</Tag>
        </div>
      )}

      {children}
    </div>
  );
}

function CheckRow({
  check,
  installing,
  onAction,
  onInstall
}: {
  check: PreflightCheck;
  installing: boolean;
  onAction?: () => void;
  onInstall?: () => void;
}): React.ReactElement {
  const statusColor = check.status === 'ok' ? 'green' : check.status === 'broken' ? 'red' : 'gold';
  const icon = check.status === 'ok' ? <CheckCircleFilled /> : <ExclamationCircleFilled />;
  return (
    <div className="startup-check-row">
      <Space align="start">
        <Tag color={statusColor} icon={icon}>
          {check.status === 'ok' ? 'Установлено' : check.status === 'broken' ? 'Сломано' : 'Не найдено'}
        </Tag>
        <div>
          <Typography.Text strong>{check.label}</Typography.Text>
          <div className="startup-check-detail">
            {check.version ? <span>{check.version}</span> : null}
            {check.detail ? <span>{check.detail}</span> : null}
          </div>
        </div>
      </Space>
      <Space>
        {onAction && (
          <Button onClick={onAction} loading={installing}>
            Запустить Ollama
          </Button>
        )}
        {onInstall && check.installable && (
          <Button type="primary" onClick={onInstall} loading={installing}>
            Установить автоматически
          </Button>
        )}
      </Space>
    </div>
  );
}

function dependencyFromCheck(check: PreflightCheck): 'node' | 'git' | 'python' | 'ollama' | null {
  if (check.key === 'node') return 'node';
  if (check.key === 'git') return 'git';
  if (check.key === 'python') return 'python';
  if (check.key === 'ollama') return 'ollama';
  return null;
}

function manualUrlForDependency(dependency: 'node' | 'git' | 'python' | 'ollama'): string {
  switch (dependency) {
    case 'node':
      return 'https://nodejs.org';
    case 'git':
      return 'https://git-scm.com/downloads';
    case 'python':
      return 'https://www.python.org/downloads/';
    case 'ollama':
      return 'https://ollama.com/download';
  }
}

function readPromptedKeys(): string[] {
  try {
    const value = sessionStorage.getItem(PROMPT_STORAGE_KEY);
    return value ? (JSON.parse(value) as string[]) : [];
  } catch {
    return [];
  }
}

function persistPromptedKeys(keys: Set<string>): void {
  try {
    sessionStorage.setItem(PROMPT_STORAGE_KEY, JSON.stringify([...keys]));
  } catch {
    // ignore storage issues in private mode
  }
}
