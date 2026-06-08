import { Empty } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChatMessage } from '../../types/domain';
import { MessageBubble } from './MessageBubble';

interface Props {
  messages: ChatMessage[];
  onEdit: (messageId: string, content: string) => void;
  onRegenerate: (messageId: string) => void;
}

const rowHeight = 188;
const overscan = 5;

export function VirtualizedMessages({ messages, onEdit, onRegenerate }: Props): React.ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(720);

  useEffect(() => {
    if (!containerRef.current) return undefined;
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height));
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  const virtual = useMemo(() => {
    const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const visibleCount = Math.ceil(height / rowHeight) + overscan * 2;
    const end = Math.min(messages.length, start + visibleCount);
    return { start, end, offset: start * rowHeight, total: messages.length * rowHeight };
  }, [height, messages.length, scrollTop]);

  if (messages.length === 0) {
    return (
      <div className="empty-chat">
        <Empty description="Напишите первый запрос локальной модели" />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="messages-viewport"
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
    >
      <div style={{ height: virtual.total, position: 'relative' }}>
        <div style={{ transform: `translateY(${virtual.offset}px)` }}>
          {messages.slice(virtual.start, virtual.end).map((message) => (
            <div key={`${message.id}-${message.agentProgress?.completed ? 'completed' : 'active'}`} style={{ minHeight: rowHeight }}>
              <MessageBubble message={message} onEdit={onEdit} onRegenerate={onRegenerate} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
