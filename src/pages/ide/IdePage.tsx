import { ArrowLeftOutlined, FolderOpenOutlined, ReloadOutlined, LockOutlined } from '@ant-design/icons';
import { Button, Space, Typography, notification } from 'antd';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { workspaceApi } from '../../services/api';
import { FileExplorer } from '../../features/workspace/FileExplorer';
import { CodeEditor } from '../../features/workspace/CodeEditor';
import { AgentChatPanel } from '../../features/workspace/AgentChatPanel';
import { usePermissionStore } from '../../store/permissionStore';
import { useWorkspaceStore } from '../../store/workspaceStore';

export function IdePage(): React.ReactElement {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const rootPath = useWorkspaceStore((state) => state.rootPath);
  const activeFilePath = useWorkspaceStore((state) => state.activeFilePath);
  const setRootPath = useWorkspaceStore((state) => state.setRootPath);
  const addRecentWorkspace = useWorkspaceStore((state) => state.addRecentWorkspace);
  const resetWorkspace = usePermissionStore((state) => state.resetWorkspace);
  const hasEditor = Boolean(activeFilePath);

  const openFolder = async () => {
    try {
      const folder = await workspaceApi.pickFolder();
      if (!folder) return;
      setRootPath(folder);
      addRecentWorkspace(folder);
      await queryClient.invalidateQueries({ queryKey: ['fs-tree', folder] });
    } catch {
      notification.info({ message: 'Выбор папки отменён' });
    }
  };

  return (
    <section className="ide-page">
      <header className="ide-topbar">
        <div className="ide-topbar-left">
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/chat')}>
            Назад
          </Button>
          <div>
            <Typography.Title level={4}>IDE агента</Typography.Title>
            <Typography.Text type="secondary">{rootPath}</Typography.Text>
          </div>
        </div>
        <Space>
          <Button icon={<FolderOpenOutlined />} onClick={() => void openFolder()}>
            Открыть папку
          </Button>
          <Button icon={<LockOutlined />} onClick={() => {
            resetWorkspace(rootPath);
            notification.success({ message: 'Разрешения рабочей папки сброшены' });
          }}>
            Сбросить разрешения
          </Button>
          <Button icon={<ReloadOutlined />} onClick={() => void queryClient.invalidateQueries({ queryKey: ['fs-tree', rootPath] })}>
            Обновить
          </Button>
        </Space>
      </header>

      <Group orientation="horizontal" className={`ide-grid ${hasEditor ? 'has-editor' : 'no-editor'}`}>
        <Panel defaultSize={18} minSize={14} className="ide-column ide-files-column">
          <FileExplorer />
        </Panel>
        {hasEditor && (
          <>
            <Separator className="resize-handle vertical" />
            <Panel defaultSize={34} minSize={26} className="ide-column ide-editor-column">
              <CodeEditor />
            </Panel>
          </>
        )}
        <Separator className="resize-handle vertical" />
        <Panel defaultSize={hasEditor ? 48 : 82} minSize={34} className="ide-column ide-agent-column">
          <AgentChatPanel />
        </Panel>
      </Group>
    </section>
  );
}
