import Editor, { DiffEditor } from '@monaco-editor/react';
import { CloseOutlined, SaveOutlined } from '@ant-design/icons';
import { Button, Empty, Input, Modal, Space, Tabs, Tooltip, notification } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { editor as MonacoEditor } from 'monaco-editor';
import { fileApi } from '../../services/api';
import { useSettingsStore } from '../../store/settingsStore';
import { useWorkspaceStore } from '../../store/workspaceStore';

export function CodeEditor(): React.ReactElement {
  const theme = useSettingsStore((state) => state.settings.theme);
  const openFiles = useWorkspaceStore((state) => state.openFiles);
  const activeFilePath = useWorkspaceStore((state) => state.activeFilePath);
  const setActiveFile = useWorkspaceStore((state) => state.setActiveFile);
  const closeFile = useWorkspaceStore((state) => state.closeFile);
  const updateFileContent = useWorkspaceStore((state) => state.updateFileContent);
  const markSaved = useWorkspaceStore((state) => state.markSaved);
  const [search, setSearch] = useState('');
  const [replace, setReplace] = useState('');
  const [goLine, setGoLine] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);

  const activeFile = openFiles.find((file) => file.path === activeFilePath);
  const hasUnsaved = activeFile ? activeFile.content !== activeFile.originalContent : false;

  const save = useCallback(
    async (path: string, content: string) => {
      const result = await fileApi.write(path, content);
      markSaved(path, content, result.modifiedAt);
      notification.success({ message: 'Файл сохранён' });
    },
    [markSaved]
  );

  const tabs = useMemo(
    () =>
      openFiles.map((file) => ({
        key: file.path,
        label: `${file.content !== file.originalContent ? '● ' : ''}${file.name}`,
        children: null,
        closeIcon: <CloseOutlined />
      })),
    [openFiles]
  );

  useEffect(() => {
    const handler = (event: Event) => {
      const line = (event as CustomEvent<number>).detail;
      if (Number.isFinite(line) && editorRef.current) {
        editorRef.current.revealLineInCenter(line);
        editorRef.current.setPosition({ lineNumber: line, column: 1 });
        editorRef.current.focus();
      }
    };
    window.addEventListener('ollama-studio-go-line', handler);
    return () => window.removeEventListener('ollama-studio-go-line', handler);
  }, []);

  if (!activeFile) {
    return (
      <section className="editor-shell ide-panel">
        <Empty description="Откройте файл из проводника" />
      </section>
    );
  }

  const replaceOnce = () => {
    if (!search) return;
    const nextContent = activeFile.content.replace(search, replace);
    updateFileContent(activeFile.path, nextContent);
  };

  return (
    <section className="editor-shell ide-panel">
      <div className="editor-tabs">
        <Tabs
          type="editable-card"
          hideAdd
          activeKey={activeFile.path}
          items={tabs}
          onChange={setActiveFile}
          onEdit={(targetKey) => closeFile(String(targetKey))}
        />
      </div>
      <div className="editor-toolbar">
        <Space wrap>
          <Input size="small" placeholder="Поиск в файле" value={search} onChange={(event) => setSearch(event.target.value)} />
          <Input size="small" placeholder="Заменить" value={replace} onChange={(event) => setReplace(event.target.value)} />
          <Button size="small" onClick={replaceOnce}>Заменить</Button>
          <Input size="small" className="line-input" placeholder="Строка" value={goLine} onChange={(event) => setGoLine(event.target.value)} />
          <Button size="small" onClick={() => window.dispatchEvent(new CustomEvent('ollama-studio-go-line', { detail: Number(goLine) }))}>Перейти</Button>
        </Space>
        <Space>
          <Button size="small" onClick={() => setReviewOpen(true)} disabled={!hasUnsaved}>Diff</Button>
          <Tooltip title="Сохранить">
            <Button size="small" type="primary" icon={<SaveOutlined />} onClick={() => setReviewOpen(true)} />
          </Tooltip>
        </Space>
      </div>
      <FileEditor
        key={activeFile.path}
        theme={theme}
        file={activeFile}
        onContentChange={(nextContent) => updateFileContent(activeFile.path, nextContent)}
        onMount={(editor) => {
          editorRef.current = editor;
        }}
      />
      <Modal
        title="Предпросмотр изменений"
        open={reviewOpen}
        width="86vw"
        okText="Принять"
        cancelText="Отклонить"
        onOk={() => {
          void save(activeFile.path, activeFile.content);
          setReviewOpen(false);
        }}
        onCancel={() => {
          setReviewOpen(false);
        }}
      >
        <DiffEditor
          height="62vh"
          language={activeFile.language}
          theme={theme === 'dark' ? 'vs-dark' : 'light'}
          original={activeFile.originalContent}
          modified={activeFile.content}
          options={{ readOnly: true, renderSideBySide: true, automaticLayout: true }}
        />
      </Modal>
    </section>
  );
}

function FileEditor({
  file,
  theme,
  onContentChange,
  onMount
}: {
  file: { path: string; language: string; content: string };
  theme: 'dark' | 'light';
  onContentChange: (content: string) => void;
  onMount: (editor: MonacoEditor.IStandaloneCodeEditor) => void;
}): React.ReactElement {
  const [content, setContent] = useState(file.content);

  return (
    <Editor
      height="100%"
      path={file.path}
      language={file.language}
      theme={theme === 'dark' ? 'vs-dark' : 'light'}
      value={content}
      onChange={(value) => {
        const nextContent = value ?? '';
        setContent(nextContent);
        onContentChange(nextContent);
      }}
      onMount={onMount}
      options={{ minimap: { enabled: true }, wordWrap: 'on', fontSize: 14, tabSize: 2, smoothScrolling: true, automaticLayout: true }}
    />
  );
}
