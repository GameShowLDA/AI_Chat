import { EditOutlined, ReloadOutlined } from '@ant-design/icons';
import { Avatar, Button, Input, Space, Tooltip } from 'antd';
import { motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import type { AgentProgressStep, ChatAttachment, ChatMessage } from '../../types/domain';
import { MarkdownMessage } from './MarkdownMessage';

interface Props {
  message: ChatMessage;
  onEdit: (messageId: string, content: string) => void;
  onRegenerate: (messageId: string) => void;
}

export function MessageBubble({ message, onEdit, onRegenerate }: Props): React.ReactElement {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [detailsOpen, setDetailsOpen] = useState(Boolean(message.agentProgress && !message.agentProgress.completed));
  const isUser = message.role === 'user';
  const progress = message.agentProgress;
  const completedCount = useMemo(() => progress?.steps.filter((step) => step.status === 'completed').length ?? 0, [progress]);

  return (
    <motion.article className={`message-row ${isUser ? 'user' : 'assistant'}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <Avatar className="message-avatar">{isUser ? 'Вы' : 'AI'}</Avatar>
      <div className="message-card">
        <div className="message-meta">
          <span>{isUser ? 'Вы' : 'Ollama'}</span>
          <Space>
            {isUser && (
              <Tooltip title="Редактировать сообщение">
                <Button size="small" icon={<EditOutlined />} onClick={() => setEditing(true)} />
              </Tooltip>
            )}
            {!isUser && (
              <Tooltip title="Повторить ответ">
                <Button size="small" icon={<ReloadOutlined />} onClick={() => onRegenerate(message.id)} />
              </Tooltip>
            )}
          </Space>
        </div>
        {message.attachments && message.attachments.length > 0 && (
          <div className="message-attachments">
            {message.attachments.map((attachment) => (
              <div key={attachment.id} className={`message-attachment ${attachment.status}`}>
                <span className="attachment-kind-icon">{attachmentIcon(attachment.kind)}</span>
                <div className="message-attachment-body">
                  <div className="message-attachment-name">{attachment.name}</div>
                  <div className="message-attachment-meta">{formatAttachmentMeta(attachment)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
        {progress && !isUser && (
          <div className="agent-progress-inline">
            <div className="agent-progress-header">
              <div className="agent-progress-title">
                <span className={`agent-progress-dot ${progress.completed ? 'done' : 'running'}`} />
                <strong>{progress.title}</strong>
              </div>
              <button
                type="button"
                className="agent-progress-toggle"
                onClick={() => setDetailsOpen((state) => !state)}
              >
                {detailsOpen ? `▲ Ход работы (${progress.steps.length})` : `▼ Ход работы (${progress.steps.length})`}
              </button>
            </div>
            {detailsOpen && (
              <div className="agent-progress-list">
                {progress.steps.map((step) => (
                  <AgentProgressLine key={step.id} step={step} />
                ))}
                {progress.completed && <div className="agent-progress-mini">✓ Выполнено · {completedCount}/{progress.steps.length}</div>}
              </div>
            )}
          </div>
        )}
        {editing ? (
          <Space.Compact direction="vertical" className="edit-box">
            <Input.TextArea rows={5} value={draft} onChange={(event) => setDraft(event.target.value)} />
            <Space>
              <Button type="primary" onClick={() => { onEdit(message.id, draft); setEditing(false); }}>Сохранить</Button>
              <Button onClick={() => setEditing(false)}>Отмена</Button>
            </Space>
          </Space.Compact>
        ) : (
          <div className="markdown-body">
            {message.content ? <MarkdownMessage content={message.content} /> : null}
          </div>
        )}
      </div>
    </motion.article>
  );
}

function AgentProgressLine({ step }: { step: AgentProgressStep }): React.ReactElement {
  const symbol = step.status === 'completed' ? '✓' : step.status === 'running' ? '⟳' : step.status === 'failed' ? '✗' : '○';
  return (
    <div className={`agent-progress-line ${step.status}`}>
      <span className="agent-progress-symbol">{symbol}</span>
      <span>{step.label}</span>
    </div>
  );
}

function attachmentIcon(kind: ChatAttachment['kind']): React.ReactNode {
  switch (kind) {
    case 'png':
    case 'jpg':
    case 'webp':
      return '🖼';
    default:
      return '📄';
  }
}

function formatAttachmentMeta(attachment: ChatAttachment): string {
  const size = formatBytes(attachment.size);
  const status = attachment.status === 'ready' ? 'Готово' : attachment.status === 'processing' ? 'Обработка…' : attachment.status === 'uploading' ? 'Загрузка…' : 'Ошибка';
  return `${size} · ${status}`;
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} Б`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} КБ`;
  return `${(size / 1024 / 1024).toFixed(1)} МБ`;
}
