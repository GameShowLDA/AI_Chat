import { create } from 'zustand';
import type { ChatAttachment } from '../types/domain';

interface ChatInputStore {
  pendingAttachmentsByChatId: Record<string, ChatAttachment[]>;
  setPendingAttachments: (chatId: string, attachments: ChatAttachment[]) => void;
  addPendingAttachment: (chatId: string, attachment: ChatAttachment) => void;
  updatePendingAttachment: (chatId: string, attachmentId: string, patch: Partial<ChatAttachment>) => void;
  removePendingAttachment: (chatId: string, attachmentId: string) => void;
  clearPendingAttachments: (chatId: string) => void;
}

export const useChatInputStore = create<ChatInputStore>((set) => ({
  pendingAttachmentsByChatId: {},
  setPendingAttachments: (chatId, attachments) =>
    set((state) => ({
      pendingAttachmentsByChatId: { ...state.pendingAttachmentsByChatId, [chatId]: attachments }
    })),
  addPendingAttachment: (chatId, attachment) =>
    set((state) => ({
      pendingAttachmentsByChatId: {
        ...state.pendingAttachmentsByChatId,
        [chatId]: [...(state.pendingAttachmentsByChatId[chatId] ?? []), attachment]
      }
    })),
  updatePendingAttachment: (chatId, attachmentId, patch) =>
    set((state) => ({
      pendingAttachmentsByChatId: {
        ...state.pendingAttachmentsByChatId,
        [chatId]: (state.pendingAttachmentsByChatId[chatId] ?? []).map((attachment) =>
          attachment.id === attachmentId ? { ...attachment, ...patch } : attachment
        )
      }
    })),
  removePendingAttachment: (chatId, attachmentId) =>
    set((state) => ({
      pendingAttachmentsByChatId: {
        ...state.pendingAttachmentsByChatId,
        [chatId]: (state.pendingAttachmentsByChatId[chatId] ?? []).filter((attachment) => attachment.id !== attachmentId)
      }
    })),
  clearPendingAttachments: (chatId) =>
    set((state) => ({
      pendingAttachmentsByChatId: { ...state.pendingAttachmentsByChatId, [chatId]: [] }
    }))
}));
