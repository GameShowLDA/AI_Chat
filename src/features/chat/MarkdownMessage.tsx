import { CheckOutlined, CopyOutlined } from '@ant-design/icons';
import { Button, Tooltip } from 'antd';
import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import 'highlight.js/styles/github-dark.css';

interface Props {
  content: string;
}

export function MarkdownMessage({ content }: Props): React.ReactElement {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeHighlight]}
      components={{
        pre({ children }) {
          return <CodeBlock>{children}</CodeBlock>;
        }
      }}
    >
      {content}
    </ReactMarkdown>
  );
}

function CodeBlock({ children }: React.PropsWithChildren): React.ReactElement {
  const [copied, setCopied] = useState(false);
  const text = extractText(children);

  return (
    <div className="code-block">
      <div className="code-toolbar">
        <span>Код</span>
        <Tooltip title={copied ? 'Скопировано' : 'Копировать код'}>
          <Button
            size="small"
            icon={copied ? <CheckOutlined /> : <CopyOutlined />}
            onClick={() => {
              void navigator.clipboard.writeText(text);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1400);
            }}
          />
        </Tooltip>
      </div>
      <pre>{children}</pre>
    </div>
  );
}

function extractText(node: React.ReactNode): string {
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (node && typeof node === 'object' && 'props' in node) {
    const props = node.props as { children?: React.ReactNode };
    return extractText(props.children);
  }
  return '';
}
