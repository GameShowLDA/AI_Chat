import Editor from '@monaco-editor/react';
import { Button, Card, Form, Input, InputNumber, Select, Slider, Switch, notification } from 'antd';
import { LocalModelsPanel } from '../../features/models/LocalModelsPanel';
import { useSettingsStore } from '../../store/settingsStore';
import type { AppSettings } from '../../types/domain';

export function SettingsPage(): React.ReactElement {
  const settings = useSettingsStore((state) => state.settings);
  const update = useSettingsStore((state) => state.update);

  return (
    <section className="stack-page">
      <header className="topbar glass">
        <div>
          <h1>Настройки</h1>
          <p>Подключение, модель, генерация и тема</p>
        </div>
        <Button type="primary" onClick={() => notification.success({ message: 'Настройки сохранены локально' })}>Сохранить настройки</Button>
      </header>

      <Card title="Подключение">
        <Form layout="vertical" initialValues={settings} onValuesChange={(_, values: AppSettings) => update(values)}>
          <div className="settings-grid">
            <Form.Item label="Ollama URL" name="ollamaUrl"><Input /></Form.Item>
            <Form.Item label="Startup model" name="startupModel"><Input placeholder="например qwen2.5-coder:14b" /></Form.Item>
            <Form.Item label="Тема" name="theme"><Select options={[{ value: 'dark', label: 'Тёмная' }, { value: 'light', label: 'Светлая' }]} /></Form.Item>
            <Form.Item label="Потоковые ответы" name="streaming" valuePropName="checked"><Switch /></Form.Item>
            <Form.Item label="Автозапуск Ollama" name="autoStart" valuePropName="checked"><Switch /></Form.Item>
            <Form.Item label="Auto-connect on launch" name="autoConnect" valuePropName="checked"><Switch /></Form.Item>
          </div>
        </Form>
      </Card>

      <Card title="Настройки модели">
        <div className="settings-grid">
          <label>Температура<Slider min={0} max={2} step={0.1} value={settings.temperature} onChange={(temperature) => update({ temperature })} /></label>
          <label>Контекст<InputNumber min={1024} max={131072} step={1024} value={settings.contextSize} onChange={(value) => update({ contextSize: Number(value ?? 8192) })} /></label>
          <label>Максимальное количество токенов<InputNumber min={128} max={32768} step={128} value={settings.maxTokens} onChange={(value) => update({ maxTokens: Number(value ?? 2048) })} /></label>
        </div>
      </Card>

      <Card title="Локальные модели">
        <LocalModelsPanel />
      </Card>

      <Card title="Системный промпт">
        <Editor
          height="260px"
          language="markdown"
          theme={settings.theme === 'dark' ? 'vs-dark' : 'light'}
          value={settings.defaultSystemPrompt}
          onChange={(value) => update({ defaultSystemPrompt: value ?? '' })}
          options={{ minimap: { enabled: false }, fontSize: 14, wordWrap: 'on' }}
        />
      </Card>
    </section>
  );
}
