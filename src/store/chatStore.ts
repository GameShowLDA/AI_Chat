import { nanoid } from 'nanoid';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ChatAttachment, ChatMessage, ChatSession } from '../types/domain';
import { nowIso } from '../shared/lib/format';

interface ChatStore {
  conversations: ChatSession[];
  activeConversationId: string;
  createChat: () => string;
  setActiveChat: (id: string) => void;
  togglePinned: (id: string) => void;
  addMessage: (chatId: string, message: ChatMessage) => void;
  updateMessage: (chatId: string, messageId: string, content: string, streaming?: boolean, patch?: Partial<ChatMessage>) => void;
  replaceMessagesAfter: (chatId: string, messageId: string) => void;
  addAttachment: (chatId: string, attachment: ChatAttachment) => void;
  updateAttachment: (chatId: string, attachmentId: string, patch: Partial<ChatAttachment>) => void;
  removeAttachment: (chatId: string, attachmentId: string) => void;
}

function createInitialChat(): ChatSession {
  const now = nowIso();
  return {
    id: nanoid(),
    title: 'Новый чат',
    messages: [],
    attachments: [],
    pinned: false,
    createdAt: now,
    updatedAt: now
  };
}

const initialChat = createInitialChat();

type PersistedChatState = Partial<{
  chats: ChatSession[];
  conversations: ChatSession[];
  activeChatId: string;
  activeConversationId: string;
}>;

export const useChatStore = create<ChatStore>()(
  persist(
    (set) => ({
      conversations: [initialChat],
      activeConversationId: initialChat.id,
      createChat: () => {
        const chat = createInitialChat();
        set((state) => ({ conversations: [chat, ...state.conversations], activeConversationId: chat.id }));
        return chat.id;
      },
      setActiveChat: (id) => set({ activeConversationId: id }),
      togglePinned: (id) =>
        set((state) => ({
          conversations: state.conversations.map((chat) => (chat.id === id ? { ...chat, pinned: !chat.pinned } : chat))
        })),
      addMessage: (chatId, message) =>
        set((state) => ({
          conversations: state.conversations.map((chat) => {
            if (chat.id !== chatId) return chat;
            const title =
              chat.messages.length === 0 && message.role === 'user'
                ? message.content.slice(0, 42) || 'Новый чат'
                : chat.title;
            return { ...chat, title, messages: [...chat.messages, message], updatedAt: nowIso() };
          })
        })),
      addAttachment: (chatId, attachment) =>
        set((state) => ({
          conversations: state.conversations.map((chat) =>
            chat.id === chatId ? { ...chat, attachments: [...chat.attachments, attachment], updatedAt: nowIso() } : chat
          )
        })),
      updateAttachment: (chatId, attachmentId, patch) =>
        set((state) => ({
          conversations: state.conversations.map((chat) =>
            chat.id === chatId
              ? {
                  ...chat,
                  updatedAt: nowIso(),
                  attachments: chat.attachments.map((attachment) => (attachment.id === attachmentId ? { ...attachment, ...patch } : attachment))
                }
              : chat
          )
        })),
      removeAttachment: (chatId, attachmentId) =>
        set((state) => ({
          conversations: state.conversations.map((chat) =>
            chat.id === chatId
              ? { ...chat, updatedAt: nowIso(), attachments: chat.attachments.filter((attachment) => attachment.id !== attachmentId) }
              : chat
          )
        })),
      updateMessage: (chatId, messageId, content, streaming, patch) =>
        set((state) => {
          let changed = false;
          const conversations = state.conversations.map((chat) => {
            if (chat.id !== chatId) return chat;
            const messages = chat.messages.map((message) => {
              if (message.id !== messageId) return message;
              const nextMessage = { ...message, content, isStreaming: streaming, ...(patch ?? {}) };
              if (
                message.content === nextMessage.content &&
                message.isStreaming === nextMessage.isStreaming &&
                shallowEqual(message.agentProgress, nextMessage.agentProgress)
              ) {
                return message;
              }
              changed = true;
              return nextMessage;
            });
            return changed ? { ...chat, updatedAt: nowIso(), messages } : chat;
          });
          return changed ? { conversations } : state;
        }),
      replaceMessagesAfter: (chatId, messageId) =>
        set((state) => ({
          conversations: state.conversations.map((chat) => {
            if (chat.id !== chatId) return chat;
            const index = chat.messages.findIndex((message) => message.id === messageId);
            return index >= 0 ? { ...chat, messages: chat.messages.slice(0, index + 1) } : chat;
          })
        }))
    }),
    {
      name: 'ollama-studio-chats',
      version: 2,
      storage: createJSONStorage(() => localStorage),
      migrate: (persistedState) => {
        const state = persistedState as PersistedChatState | undefined;
        if (!state) {
          return { conversations: [initialChat], activeConversationId: initialChat.id };
        }

        if (Array.isArray(state.conversations)) {
          if (state.conversations.length === 0) {
            return { conversations: [initialChat], activeConversationId: initialChat.id };
          }
          return {
            conversations: state.conversations.map((chat) => ({ ...chat, attachments: chat.attachments ?? [] })),
            activeConversationId: state.activeConversationId ?? state.conversations[0]?.id ?? initialChat.id
          };
        }

        if (Array.isArray(state.chats)) {
          if (state.chats.length === 0) {
            return { conversations: [initialChat], activeConversationId: initialChat.id };
          }
          return {
            conversations: state.chats.map((chat) => ({ ...chat, attachments: chat.attachments ?? [] })),
            activeConversationId: state.activeChatId ?? state.chats[0]?.id ?? initialChat.id
          };
        }

        return { conversations: [initialChat], activeConversationId: initialChat.id };
      }
    }
  )
);

function shallowEqual<T extends object | undefined>(left: T, right: T): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord);
  const rightKeys = Object.keys(rightRecord);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) => leftRecord[key] === rightRecord[key]);
}
