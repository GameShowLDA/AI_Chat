import { CaretDownOutlined, CaretUpOutlined, ClearOutlined } from '@ant-design/icons';
import { Button, Space, Tag } from 'antd';
import { useTerminalStore } from '../../store/terminalStore';

export function TerminalPanel(): React.ReactElement {
  const cwd = useTerminalStore((state) => state.cwd);
  const lines = useTerminalStore((state) => state.lines);
  const isCollapsed = useTerminalStore((state) => state.isCollapsed);
  const clear = useTerminalStore((state) => state.clear);
  const toggleCollapsed = useTerminalStore((state) => state.toggleCollapsed);

  return (
    <section className={`terminal-panel ide-panel ${isCollapsed ? 'collapsed' : ''}`}>
      <div className="terminal-header">
        <div>
          <span>Логи сборки</span>
          <Tag>{cwd}</Tag>
        </div>
        <Space>
          <Button size="small" icon={isCollapsed ? <CaretUpOutlined /> : <CaretDownOutlined />} onClick={toggleCollapsed}>
            {isCollapsed ? 'Развернуть' : 'Свернуть'}
          </Button>
          <Button size="small" icon={<ClearOutlined />} onClick={clear}>
            Очистить
          </Button>
        </Space>
      </div>
      {!isCollapsed && (
        <>
          <div className="terminal-output">
            {lines.slice(-120).map((line, index) => (
              <pre key={`${index}-${line.slice(0, 16)}`}>{line}</pre>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
