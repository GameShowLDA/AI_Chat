import {
  CopyOutlined,
  DeleteOutlined,
  FileAddOutlined,
  FileOutlined,
  FolderAddOutlined,
  FolderOpenOutlined,
  FolderOutlined,
  MoreOutlined,
  SearchOutlined
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Breadcrumb, Button, Dropdown, Input, Modal, Space, Tree, notification } from 'antd';
import type { DataNode } from 'antd/es/tree';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fileApi, workspaceApi } from '../../services/api';
import { fileName, joinPath, languageFromPath, parentPath } from '../../shared/lib/files';
import { useWorkspaceStore } from '../../store/workspaceStore';
import type { FileTreeNode } from '../../types/domain';

interface Props {
  onRefreshRequested?: () => void;
}

export function FileExplorer({ onRefreshRequested }: Props): React.ReactElement {
  const rootPath = useWorkspaceStore((state) => state.rootPath);
  const setRootPath = useWorkspaceStore((state) => state.setRootPath);
  const addRecentWorkspace = useWorkspaceStore((state) => state.addRecentWorkspace);
  const openFile = useWorkspaceStore((state) => state.openFile);
  const recentFiles = useWorkspaceStore((state) => state.recentFiles);
  const recentWorkspaces = useWorkspaceStore((state) => state.recentWorkspaces);
  const [query, setQuery] = useState('');
  const initializedRootRef = useRef<string | null>(null);
  const roots = useQuery({ queryKey: ['fs-roots'], queryFn: fileApi.roots });
  const tree = useQuery({ queryKey: ['fs-tree', rootPath], queryFn: () => fileApi.tree(rootPath) });
  const search = useQuery({
    queryKey: ['fs-search', rootPath, query],
    queryFn: () => fileApi.search(rootPath, query),
    enabled: query.trim().length > 1
  });

  const treeData = useMemo(() => (tree.data ? [toDataNode(tree.data)] : []), [tree.data]);
  const visibleRoot = rootPath || roots.data?.[0] || '';
  const normalizedVisibleRoot = visibleRoot.replace(/\\/g, '/');
  const breadcrumb = normalizedVisibleRoot.split('/').filter(Boolean);
  const breadcrumbPrefix = normalizedVisibleRoot.startsWith('/') ? '/' : '';

  useEffect(() => {
    const firstRoot = roots.data?.[0];
    if (!rootPath && firstRoot && initializedRootRef.current !== firstRoot) {
      initializedRootRef.current = firstRoot;
      setRootPath(firstRoot);
    }
  }, [rootPath, roots.data?.[0], setRootPath]);

  const refresh = () => {
    void tree.refetch();
    onRefreshRequested?.();
  };

  const openFolder = async () => {
    try {
      const folder = await workspaceApi.pickFolder();
      if (!folder) return;
      setRootPath(folder);
      addRecentWorkspace(folder);
      refresh();
    } catch {
      notification.info({ message: 'Выбор папки отменён' });
    }
  };

  const openPath = async (targetPath: string, isDirectory: boolean) => {
    if (isDirectory) {
      setRootPath(targetPath);
      return;
    }
    const file = await fileApi.read(targetPath);
    openFile({
      path: file.path,
      name: fileName(file.path),
      language: languageFromPath(file.path),
      originalContent: file.content,
      content: file.content,
      modifiedAt: file.modifiedAt
    });
  };

  const promptName = (title: string, placeholder: string, onOk: (name: string) => Promise<void>) => {
    let value = '';
    Modal.confirm({
      title,
      content: <Input autoFocus placeholder={placeholder} onChange={(event) => { value = event.target.value; }} />,
      okText: 'Создать',
      cancelText: 'Отмена',
      async onOk() {
        if (!value.trim()) throw new Error('Введите имя');
        await onOk(value.trim());
        refresh();
      }
    });
  };

  const contextItems = (targetPath: string, isDirectory: boolean) => [
    {
      key: 'new-file',
      icon: <FileAddOutlined />,
      label: 'Новый файл',
      onClick: () => promptName('Новый файл', 'index.ts', (name) => fileApi.createFile(joinPath(isDirectory ? targetPath : parentPath(targetPath), name)))
    },
    {
      key: 'new-folder',
      icon: <FolderAddOutlined />,
      label: 'Новая папка',
      onClick: () => promptName('Новая папка', 'src', (name) => fileApi.createFolder(joinPath(isDirectory ? targetPath : parentPath(targetPath), name)))
    },
    {
      key: 'rename',
      icon: <MoreOutlined />,
      label: 'Переименовать',
      onClick: () =>
        promptName('Переименовать', fileName(targetPath), (name) =>
          fileApi.rename(targetPath, joinPath(parentPath(targetPath), name))
        )
    },
    {
      key: 'copy',
      icon: <CopyOutlined />,
      label: 'Копировать путь',
      onClick: () => void navigator.clipboard.writeText(targetPath)
    },
    {
      key: 'finder',
      icon: <FolderOpenOutlined />,
      label: 'Открыть в Finder',
      onClick: () => fileApi.openFinder(targetPath)
    },
    {
      key: 'delete',
      danger: true,
      icon: <DeleteOutlined />,
      label: 'Удалить',
      onClick: () =>
        Modal.confirm({
          title: 'Удалить?',
          content: targetPath,
          okText: 'Удалить',
          okButtonProps: { danger: true },
          cancelText: 'Отмена',
          async onOk() {
            await fileApi.delete(targetPath);
            refresh();
          }
        })
    }
  ];

  return (
    <aside className="ide-panel file-explorer">
      <div className="ide-panel-title">
        <span>Файлы</span>
        <Space>
          <Button size="small" type="primary" onClick={() => void openFolder()}>
            Открыть папку
          </Button>
          <Dropdown menu={{ items: roots.data?.map((root) => ({ key: root, label: root, onClick: () => setRootPath(root) })) ?? [] }}>
            <Button size="small">Корень</Button>
          </Dropdown>
          <Button size="small" onClick={refresh}>Обновить</Button>
        </Space>
      </div>
      <div className="workspace-recents">
        <strong>Недавние папки</strong>
        <div className="recent-pill-list">
          {recentWorkspaces.map((item) => (
            <button key={item} onClick={() => { setRootPath(item); refresh(); }}>{item}</button>
          ))}
        </div>
      </div>
      <Breadcrumb className="breadcrumb" items={breadcrumb.map((part, index) => ({ title: part, onClick: () => setRootPath(`${breadcrumbPrefix}${breadcrumb.slice(0, index + 1).join('/')}`) }))} />
      <Input prefix={<SearchOutlined />} placeholder="Поиск файлов" value={query} onChange={(event) => setQuery(event.target.value)} />

      {query.trim().length > 1 ? (
        <div className="search-results">
          {search.data?.map((item) => (
            <button key={item.path} onClick={() => void openPath(item.path, item.type === 'directory')}>
              {item.type === 'directory' ? <FolderOutlined /> : <FileOutlined />} {item.name}
            </button>
          ))}
        </div>
      ) : (
        <Tree
          showIcon
          draggable
          treeData={treeData}
          virtual={false}
          onSelect={(_, info) => void openPath(String(info.node.key), Boolean(info.node.isLeaf === false))}
          onDrop={async (info) => {
            const source = String(info.dragNode.key);
            const target = String(info.node.key);
            const targetFolder = info.node.isLeaf ? parentPath(target) : target;
            await fileApi.rename(source, joinPath(targetFolder, fileName(source) || 'file'));
            notification.success({ message: 'Файл перемещён' });
            refresh();
          }}
          titleRender={(node) => (
            <Dropdown trigger={['contextMenu']} menu={{ items: contextItems(String(node.key), node.isLeaf === false) }}>
              <span>{node.title as string}</span>
            </Dropdown>
          )}
        />
      )}

      <div className="recent-files">
        <strong>Недавние файлы</strong>
        {recentFiles.map((item) => (
          <button key={item} onClick={() => void openPath(item, false)}>{fileName(item)}</button>
        ))}
      </div>
    </aside>
  );
}

function toDataNode(node: FileTreeNode): DataNode {
  return {
    key: node.path,
    title: node.name,
    icon: node.type === 'directory' ? <FolderOutlined /> : <FileOutlined />,
    isLeaf: node.type === 'file',
    children: node.children?.map(toDataNode)
  };
}
