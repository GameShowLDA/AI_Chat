import {
  ApiOutlined,
  CodeOutlined,
  MessageOutlined,
  PlusOutlined,
  PushpinFilled,
  PushpinOutlined,
  RobotOutlined,
  SettingOutlined
} from '@ant-design/icons';
import { Button, Input, Tooltip } from 'antd';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useChatStore } from '../../store/chatStore';

const navItems: Array<{ key: string; label: string; icon: React.ReactNode; path: string }> = [
  { key: 'chat', label: 'Чат', icon: <MessageOutlined />, path: '/chat' },
  { key: 'models', label: 'Модели', icon: <ApiOutlined />, path: '/models' },
  { key: 'prompts', label: 'Промпты', icon: <RobotOutlined />, path: '/prompts' },
  { key: 'settings', label: 'Настройки', icon: <SettingOutlined />, path: '/settings' }
];

export function Sidebar(): React.ReactElement {
  const location = useLocation();
  const navigate = useNavigate();
  const conversations = useChatStore((state) => state.conversations);
  const activeConversationId = useChatStore((state) => state.activeConversationId);
  const setActiveChat = useChatStore((state) => state.setActiveChat);
  const createChat = useChatStore((state) => state.createChat);
  const togglePinned = useChatStore((state) => state.togglePinned);
  const [search, setSearch] = useState('');

  const filtered = useMemo(
    () =>
      [...conversations]
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt))
        .filter((chat) => chat.title.toLowerCase().includes(search.toLowerCase())),
    [conversations, search]
  );

  return (
    <aside className="sidebar glass">
      <div className="brand">
        <div className="brand-mark">OS</div>
        <div>
          <div className="brand-title">Ollama Studio</div>
          <div className="brand-subtitle">Локальная AI-студия</div>
        </div>
      </div>

      <Button className={`ide-launcher ${location.pathname === '/ide' ? 'active' : ''}`} icon={<CodeOutlined />} onClick={() => navigate('/ide')}>
        IDE
      </Button>

      <nav className="nav-list">
        {navItems.map((item) => (
          <button
            key={item.key}
            className={`nav-button ${location.pathname === item.path ? 'active' : ''}`}
            onClick={() => navigate(item.path)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-section">
        <div className="section-heading">
          <span>История чатов</span>
          <Tooltip title="Новый чат">
            <Button
              size="small"
              shape="circle"
              icon={<PlusOutlined />}
            onClick={() => {
              const id = createChat();
              setActiveChat(id);
              navigate('/chat');
            }}
          />
        </Tooltip>
        </div>
        <Input.Search placeholder="Поиск по чатам" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>

      <div className="chat-list">
        {filtered.map((chat) => (
          <button
            key={chat.id}
            className={`chat-list-item ${activeConversationId === chat.id ? 'active' : ''}`}
            onClick={() => {
              setActiveChat(chat.id);
              navigate('/chat');
            }}
          >
            <span className="chat-title">{chat.title}</span>
            <Tooltip title={chat.pinned ? 'Открепить' : 'Закрепить'}>
              <span
                className="pin-button"
                onClick={(event) => {
                  event.stopPropagation();
                  togglePinned(chat.id);
                }}
              >
                {chat.pinned ? <PushpinFilled /> : <PushpinOutlined />}
              </span>
            </Tooltip>
          </button>
        ))}
      </div>
    </aside>
  );
}
