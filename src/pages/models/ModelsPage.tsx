import { CloudDownloadOutlined, DeleteOutlined, PlayCircleOutlined, PoweroffOutlined, ReloadOutlined } from '@ant-design/icons';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Progress, Skeleton, Space, Tag, notification } from 'antd';
import { useState } from 'react';
import { createPullStream, healthApi, modelApi, serverApi } from '../../services/api';
import { useSettingsStore } from '../../store/settingsStore';
import { formatBytes } from '../../shared/lib/format';

export function ModelsPage(): React.ReactElement {
  const settings = useSettingsStore((state) => state.settings);
  const [downloads, setDownloads] = useState<Record<string, { text: string; active: boolean; id?: string }>>({});
  const health = useQuery({ queryKey: ['health', settings.ollamaUrl], queryFn: () => healthApi.check(settings.ollamaUrl), refetchInterval: 6000 });
  const installed = useQuery({ queryKey: ['installed-models', settings.ollamaUrl], queryFn: () => modelApi.installed(settings.ollamaUrl) });
  const running = useQuery({ queryKey: ['running-models', settings.ollamaUrl], queryFn: () => modelApi.running(settings.ollamaUrl) });
  const catalog = useQuery({ queryKey: ['catalog-models'], queryFn: modelApi.catalog });
  const refresh = () => {
    void health.refetch();
    void installed.refetch();
    void running.refetch();
  };
  const remove = useMutation({
    mutationFn: modelApi.remove,
    onSuccess: () => {
      notification.success({ message: 'Модель удалена' });
      refresh();
    },
    onError: (error: Error) => notification.error({ message: 'Ошибка удаления', description: error.message })
  });

  const pull = (model: string) => {
    setDownloads((state) => ({ ...state, [model]: { text: 'Подготовка загрузки...', active: true } }));
    createPullStream(
      model,
      (text, id) => setDownloads((state) => ({ ...state, [model]: { text, active: true, id: id ?? state[model]?.id } })),
      () => {
        setDownloads((state) => ({ ...state, [model]: { text: 'Загрузка завершена', active: false } }));
        refresh();
      },
      (message) => setDownloads((state) => ({ ...state, [model]: { text: message, active: false } }))
    );
  };

  return (
    <section className="stack-page">
      <header className="topbar glass">
        <div>
          <h1>Модели</h1>
          <p>{health.data?.installed ? (health.data.running ? 'Ollama запущена' : 'Ollama не запущена') : 'Ollama не установлена'}</p>
        </div>
        <Space wrap>
          <Button icon={<PlayCircleOutlined />} onClick={() => serverApi.start().then(refresh)}>Запустить сервер</Button>
          <Button icon={<PoweroffOutlined />} onClick={() => serverApi.stop().then(refresh)}>Остановить сервер</Button>
          <Button icon={<ReloadOutlined />} onClick={() => serverApi.restart().then(refresh)}>Перезапустить</Button>
        </Space>
      </header>

      {health.data && !health.data.installed && (
        <Alert type="warning" showIcon title="Ollama не установлена" description="Установите Ollama с официального сайта, затем нажмите «Обновить список моделей»." />
      )}

      <div className="grid two">
        <Card title="Установленные модели" extra={<Button onClick={refresh}>Обновить список моделей</Button>}>
          {installed.isLoading ? <Skeleton active /> : installed.data?.length ? (
            <div className="model-list">
              {installed.data.map((model) => (
                <div className="model-row" key={model.digest}>
                  <div>
                    <strong>{model.name}</strong>
                    <p>{model.details?.parameter_size ?? 'Размер параметров не указан'} · {model.details?.quantization_level ?? 'Квантование не указано'}</p>
                    <Tag>{model.details?.family ?? 'local'}</Tag>
                    <Tag>{formatBytes(model.size)}</Tag>
                  </div>
                  <Button danger icon={<DeleteOutlined />} onClick={() => remove.mutate(model.name)}>Удалить</Button>
                </div>
              ))}
            </div>
          ) : <Alert type="info" title="Установленные модели не найдены" description="Скачайте модель из каталога ниже." />}
        </Card>

        <Card title="Запущенные модели">
          {running.isLoading ? <Skeleton active /> : running.data?.length ? (
            <div className="model-list">
              {running.data.map((model) => (
                <div className="model-row" key={model.digest}>
                  <div>
                    <strong>{model.name}</strong>
                    <p>VRAM: {formatBytes(model.size_vram)} · До: {new Date(model.expires_at).toLocaleString('ru-RU')}</p>
                  </div>
                  <Tag color="green">Активна</Tag>
                </div>
              ))}
            </div>
          ) : <Alert type="info" title="Сейчас нет запущенных моделей" />}
        </Card>
      </div>

      <Card title="Доступные модели">
        <div className="catalog-grid">
          {catalog.data?.map((model) => {
            const download = downloads[model.id];
            return (
              <Card key={model.id} className="catalog-card">
                <div className="catalog-title">{model.title}</div>
                <p>{model.description}</p>
                <Space wrap>
                  <Tag>Размер: {model.size}</Tag>
                  <Tag>Контекст: {model.context}</Tag>
                  <Tag>{model.purpose}</Tag>
                  {model.tags.map((tag) => <Tag key={tag}>{tag}</Tag>)}
                </Space>
                {download && (
                  <div className="download-state">
                    <Progress percent={download.active ? 67 : 100} status={download.active ? 'active' : 'success'} showInfo={false} />
                    <small>{download.text.replace(/\u001b\[[0-9;]*m/g, '').slice(-120)}</small>
                  </div>
                )}
                <Button block type="primary" icon={<CloudDownloadOutlined />} loading={download?.active} onClick={() => pull(model.id)}>Скачать</Button>
              </Card>
            );
          })}
        </div>
      </Card>
    </section>
  );
}
