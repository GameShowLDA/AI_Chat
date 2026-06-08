import Editor from '@monaco-editor/react';
import { Button, Card, Input, Select, Tag } from 'antd';
import { useMemo, useState } from 'react';
import { usePromptStore } from '../../store/promptStore';
import { useSettingsStore } from '../../store/settingsStore';
import type { PromptCategory } from '../../types/domain';

const categories: PromptCategory[] = ['Coding', 'Architect', 'Debugger', 'Refactoring', 'C# Senior Developer', 'Avalonia Expert', 'WPF Expert'];

export function PromptsPage(): React.ReactElement {
  const settings = useSettingsStore((state) => state.settings);
  const prompts = usePromptStore((state) => state.prompts);
  const selectedPromptId = usePromptStore((state) => state.selectedPromptId);
  const selectPrompt = usePromptStore((state) => state.selectPrompt);
  const savePrompt = usePromptStore((state) => state.savePrompt);
  const selected = prompts.find((prompt) => prompt.id === selectedPromptId) ?? prompts[0];
  const [title, setTitle] = useState(selected.title);
  const [category, setCategory] = useState<PromptCategory>(selected.category);
  const [content, setContent] = useState(selected.content);

  const grouped = useMemo(() => categories.map((item) => ({ category: item, prompts: prompts.filter((prompt) => prompt.category === item) })), [prompts]);

  return (
    <section className="prompts-page">
      <header className="topbar glass">
        <div>
          <h1>Системные промпты</h1>
          <p>Пресеты для разработки, архитектуры и отладки</p>
        </div>
        <Button type="primary" onClick={() => savePrompt({ id: selected.builtIn ? undefined : selected.id, title, category, content })}>Сохранить промпт</Button>
      </header>

      <div className="prompt-layout">
        <Card title="Категории">
          {grouped.map((group) => (
            <div key={group.category} className="prompt-group">
              <Tag>{group.category}</Tag>
              {group.prompts.map((prompt) => (
                <button
                  className={`prompt-item ${prompt.id === selectedPromptId ? 'active' : ''}`}
                  key={prompt.id}
                  onClick={() => {
                    selectPrompt(prompt.id);
                    setTitle(prompt.title);
                    setCategory(prompt.category);
                    setContent(prompt.content);
                  }}
                >
                  {prompt.title}
                </button>
              ))}
            </div>
          ))}
        </Card>

        <Card title="Редактор промпта">
          <div className="vertical-stack">
            <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Название" />
            <Select value={category} onChange={setCategory} options={categories.map((item) => ({ value: item, label: item }))} />
            <Editor
              height="460px"
              language="markdown"
              theme={settings.theme === 'dark' ? 'vs-dark' : 'light'}
              value={content}
              onChange={(value) => setContent(value ?? '')}
              options={{ minimap: { enabled: false }, fontSize: 14, wordWrap: 'on' }}
            />
          </div>
        </Card>
      </div>
    </section>
  );
}
