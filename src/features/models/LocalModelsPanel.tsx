import { DeleteOutlined, FolderOpenOutlined, ImportOutlined, ReloadOutlined } from '@ant-design/icons';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, Button, Progress, Space, Tag, notification } from 'antd';
import { useRef, useState } from 'react';
import { modelApi } from '../../services/api';
import { formatBytes } from '../../shared/lib/format';
import type { LocalModelRecord } from '../../types/domain';

interface ImportState {
  fileName: string;
  loaded: number;
  total: number;
  percent: number;
  bytesPerSecond?: number;
  etaSeconds?: number;
}

export function LocalModelsPanel(): React.ReactElement {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importState, setImportState] = useState<ImportState | null>(null);
  const localModels = useQuery({ queryKey: ['local-models'], queryFn: modelApi.local });

  const refresh = () => {
    void localModels.refetch();
  };

  const remove = useMutation({
    mutationFn: modelApi.removeLocal,
    onSuccess: () => {
      notification.success({ message: 'Модель удалена' });
      refresh();
    },
    onError: (error: Error) => notification.error({ message: 'Не удалось удалить модель', description: error.message })
  });

  const validate = useMutation({
    mutationFn: modelApi.validateLocal,
    onSuccess: () => {
      notification.success({ message: 'Модель проверена' });
      refresh();
    },
    onError: (error: Error) => notification.error({ message: 'Проверка не прошла', description: error.message })
  });

  const importModel = async (file: File) => {
    setImportState({ fileName: file.name, loaded: 0, total: file.size, percent: 0 });
    try {
      await modelApi.importLocal(file, (progress) => setImportState({ fileName: file.name, ...progress }));
      notification.success({ message: 'Модель импортирована' });
      refresh();
    } catch (error) {
      notification.error({ message: 'Не удалось импортировать модель', description: error instanceof Error ? error.message : 'Ошибка импорта' });
    } finally {
      setImportState(null);
    }
  };

  return (
    <div className="local-model-panel">
      <div className="local-model-actions">
        <Space wrap>
          <Button type="primary" icon={<ImportOutlined />} onClick={() => fileInputRef.current?.click()}>
            Импортировать модель
          </Button>
          <Button icon={<FolderOpenOutlined />} onClick={() => void modelApi.openLocalFolder()}>
            Открыть папку
          </Button>
          <Button icon={<ReloadOutlined />} onClick={refresh}>
            Обновить
          </Button>
        </Space>
        <input
          ref={fileInputRef}
          type="file"
          hidden
          accept=".gguf,.mlx"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void importModel(file);
          }}
        />
      </div>

      {importState && (
        <div className="local-import-progress">
          <strong>Копирование модели: {importState.fileName}</strong>
          <Progress percent={importState.percent} status="active" />
          <div className="local-import-stats">
            <span>{formatBytes(importState.loaded)} / {formatBytes(importState.total)}</span>
            <span>{importState.etaSeconds !== undefined ? `Осталось: ${formatDuration(importState.etaSeconds)}` : ''}</span>
          </div>
        </div>
      )}

      {localModels.data?.length ? (
        <div className="model-list">
          {localModels.data.map((model) => (
            <LocalModelRow
              key={model.id}
              model={model}
              onValidate={() => validate.mutate(model.id)}
              onRemove={() => remove.mutate(model.id)}
              validating={validate.isPending}
              removing={remove.isPending}
            />
          ))}
        </div>
      ) : (
        <Alert
          type="info"
          showIcon
          title="Локальные модели не импортированы"
          description="Добавьте .gguf модель. На macOS можно использовать MLX runtime; для GGUF используется llama.cpp."
        />
      )}
    </div>
  );
}

function LocalModelRow({
  model,
  onValidate,
  onRemove,
  validating,
  removing
}: {
  model: LocalModelRecord;
  onValidate: () => void;
  onRemove: () => void;
  validating: boolean;
  removing: boolean;
}): React.ReactElement {
  return (
    <div className="model-row">
      <div>
        <strong>{model.name}</strong>
        <p>
          {model.metadata.architecture ?? model.kind.toUpperCase()} · {model.metadata.quantization ?? 'quantization n/a'} ·{' '}
          {model.metadata.context ? `${model.metadata.context} ctx` : 'context n/a'}
        </p>
        <Space wrap>
          <Tag color={model.status === 'ready' ? 'green' : 'red'}>{model.status === 'ready' ? 'Готова' : 'Ошибка'}</Tag>
          <Tag>{model.kind.toUpperCase()}</Tag>
          <Tag>{formatBytes(model.size)}</Tag>
          {model.metadata.parameterSize ? <Tag>{model.metadata.parameterSize}</Tag> : null}
        </Space>
        {model.error ? <div className="model-error">{model.error}</div> : null}
      </div>
      <Space>
        <Button onClick={onValidate} loading={validating}>Проверить</Button>
        <Button danger icon={<DeleteOutlined />} onClick={onRemove} loading={removing}>Удалить</Button>
      </Space>
    </div>
  );
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.ceil(seconds)} с`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.ceil(seconds % 60);
  return `${minutes} мин ${rest} с`;
}
