import { supabase } from './supabase';
import type {
  CampaignMessage,
  CampaignMessageDiceData,
  TableMessageType,
} from './types';

export interface TableChannelState {
  isOpen: boolean;
  messages: CampaignMessage[];
  unreadCount: number;
  activeFilter: 'all' | 'chat' | 'roll' | 'whisper';
}

type TableChannelListener = (state: TableChannelState) => void;

const LEGACY_STORAGE_KEY = 'dnd_table_messages_v1';
const STORAGE_KEY_PREFIX = 'dnd_table_messages_v2_';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(val: string | null | undefined): val is string {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

export function purgeLegacyTableChatStorage() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors (e.g. SSR or restricted environments)
  }
}

function getOfflineStorageKey(campaignId: string): string | null {
  if (!campaignId || isValidUuid(campaignId)) return null;
  return `${STORAGE_KEY_PREFIX}${campaignId}`;
}

function loadOfflineMessages(campaignId = 'local'): CampaignMessage[] {
  purgeLegacyTableChatStorage();
  const key = getOfflineStorageKey(campaignId);
  if (!key) return [];
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (m): m is CampaignMessage =>
            Boolean(m && typeof m === 'object' && typeof m.id === 'string' && m.id !== 'msg-welcome-1')
        );
      }
    }
  } catch {
    // ignore
  }
  return [];
}

function persistMessagesIfOffline(campaignId: string, messages: CampaignMessage[]) {
  const key = getOfflineStorageKey(campaignId);
  if (!key) return;
  try {
    if (typeof localStorage === 'undefined') return;
    if (messages.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(messages.slice(-100)));
    }
  } catch {
    // ignore
  }
}

purgeLegacyTableChatStorage();

let channelState: TableChannelState = {
  isOpen: false,
  messages: loadOfflineMessages('local'),
  unreadCount: 0,
  activeFilter: 'all',
};

const pendingInsertIds = new Set<string>();

// Context metadata updated by TableChatDrawer so automatic dice rolls know who rolled
let activeSenderContext: {
  campaignId: string;
  userId: string | null;
  senderName: string;
  senderRole: 'player' | 'gm' | 'admin';
} = {
  campaignId: 'local',
  userId: null,
  senderName: 'Adventurer',
  senderRole: 'player',
};

const listeners = new Set<TableChannelListener>();

function notifyListeners() {
  const snapshot: TableChannelState = {
    ...channelState,
    messages: [...channelState.messages],
  };
  listeners.forEach((l) => l(snapshot));
}

export function getTableChannelState(): TableChannelState {
  return {
    ...channelState,
    messages: [...channelState.messages],
  };
}

export function subscribeToTableChannel(listener: TableChannelListener): () => void {
  listeners.add(listener);
  listener({ ...channelState, messages: [...channelState.messages] });
  return () => {
    listeners.delete(listener);
  };
}

export function setTableSenderContext(ctx: {
  campaignId?: string;
  userId?: string | null;
  senderName?: string;
  senderRole?: 'player' | 'gm' | 'admin';
}) {
  const prevCampaignId = activeSenderContext.campaignId;
  const prevUserId = activeSenderContext.userId;
  const nextCampaignId = ctx.campaignId || activeSenderContext.campaignId;
  const nextUserId = ctx.userId !== undefined ? ctx.userId : activeSenderContext.userId;

  activeSenderContext = {
    campaignId: nextCampaignId,
    userId: nextUserId,
    senderName: ctx.senderName || activeSenderContext.senderName,
    senderRole: ctx.senderRole || activeSenderContext.senderRole,
  };

  const campaignChanged = nextCampaignId !== prevCampaignId;
  const loggedOut = prevUserId !== null && nextUserId === null;
  const userChanged = prevUserId !== null && nextUserId !== null && prevUserId !== nextUserId;
  if (campaignChanged || loggedOut || userChanged) {
    channelState = {
      ...channelState,
      messages: isValidUuid(nextCampaignId) ? [] : loadOfflineMessages(nextCampaignId),
      unreadCount: 0,
    };
    notifyListeners();
  }
}

export function openTableChat() {
  channelState = { ...channelState, isOpen: true, unreadCount: 0 };
  notifyListeners();
}

export function closeTableChat() {
  channelState = { ...channelState, isOpen: false };
  notifyListeners();
}

export function toggleTableChat() {
  const nextOpen = !channelState.isOpen;
  channelState = {
    ...channelState,
    isOpen: nextOpen,
    unreadCount: nextOpen ? 0 : channelState.unreadCount,
  };
  notifyListeners();
}

export function setTableChatFilter(filter: 'all' | 'chat' | 'roll' | 'whisper') {
  channelState = { ...channelState, activeFilter: filter };
  notifyListeners();
}

export function clearTableMessages() {
  purgeLegacyTableChatStorage();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(`${STORAGE_KEY_PREFIX}local`);
      const activeKey = getOfflineStorageKey(activeSenderContext.campaignId);
      if (activeKey) localStorage.removeItem(activeKey);
    }
  } catch {
    // ignore
  }
  channelState = { ...channelState, messages: [], unreadCount: 0 };
  notifyListeners();
}

export function replaceCampaignTableMessages(campaignId: string, dbMessages: CampaignMessage[]) {
  purgeLegacyTableChatStorage();
  const byId = new Map<string, CampaignMessage>();
  for (const msg of dbMessages) {
    if (msg && msg.id) {
      byId.set(msg.id, msg);
    }
  }
  // Preserve any in-flight local optimistic messages for this campaign not yet reflected in DB
  for (const existing of channelState.messages) {
    if (
      existing.campaign_id === campaignId &&
      pendingInsertIds.has(existing.id) &&
      !byId.has(existing.id)
    ) {
      byId.set(existing.id, existing);
    }
  }

  const merged = Array.from(byId.values())
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .slice(-100);

  channelState = {
    ...channelState,
    messages: merged,
    unreadCount: 0,
  };
  notifyListeners();
}

export function removeTableMessageById(messageId: string) {
  if (!messageId) return;
  const nextMessages = channelState.messages.filter((m) => m.id !== messageId);
  if (nextMessages.length === channelState.messages.length) return;
  channelState = {
    ...channelState,
    messages: nextMessages,
  };
  persistMessagesIfOffline(activeSenderContext.campaignId, nextMessages);
  notifyListeners();
}

export async function clearCampaignChatInDatabase(options: {
  campaignId?: string | null;
  canManageCampaign: boolean;
}): Promise<{ ok: boolean; scope: 'campaign' | 'local' | 'local_view'; error?: string }> {
  const { campaignId, canManageCampaign } = options;
  if (!campaignId || !isValidUuid(campaignId)) {
    clearTableMessages();
    return { ok: true, scope: 'local' };
  }

  if (!canManageCampaign) {
    clearTableMessages();
    return { ok: true, scope: 'local_view' };
  }

  try {
    const { error } = await supabase
      .from('campaign_messages')
      .delete()
      .eq('campaign_id', campaignId);

    if (error) {
      return { ok: false, scope: 'campaign', error: error.message };
    }

    clearTableMessages();
    return { ok: true, scope: 'campaign' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to clear campaign chat';
    return { ok: false, scope: 'campaign', error: message };
  }
}

/**
 * Pure privacy & visibility filter for Table Chat messages:
 * - GMs/Admins can see all messages (including secret rolls and whispers).
 * - Secret rolls ('secret_roll') are only visible to GMs/Admins or the sender.
 * - Whispers ('whisper') are only visible to GMs/Admins, the sender, or the targeted recipient.
 */
export function canUserViewMessage(
  msg: CampaignMessage,
  viewer: {
    userId?: string | null;
    characterId?: string | null;
    characterName?: string | null;
    username?: string | null;
    isGM?: boolean;
  }
): boolean {
  if (viewer.isGM) return true;

  if (msg.message_type === 'secret_roll' || msg.is_secret_roll) {
    return Boolean(viewer.userId && msg.sender_id === viewer.userId);
  }

  if (msg.message_type === 'whisper' || msg.is_whisper) {
    if (viewer.userId && (msg.sender_id === viewer.userId || msg.recipient_id === viewer.userId)) {
      return true;
    }
    if (viewer.characterId && msg.recipient_id === viewer.characterId) {
      return true;
    }
    if (msg.recipient_name) {
      const target = msg.recipient_name.trim().toLowerCase();
      if (viewer.characterName && viewer.characterName.trim().toLowerCase() === target) {
        return true;
      }
      if (viewer.username && viewer.username.trim().toLowerCase() === target) {
        return true;
      }
    }
    return false;
  }

  return true;
}

function generateMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function ingestRealtimeTableMessage(incoming: CampaignMessage) {
  if (
    isValidUuid(activeSenderContext.campaignId) &&
    incoming.campaign_id &&
    incoming.campaign_id !== activeSenderContext.campaignId
  ) {
    return;
  }
  const incomingTime = new Date(incoming.created_at).getTime();
  const exists = channelState.messages.some((m) => {
    if (m.id === incoming.id) return true;
    const mTime = new Date(m.created_at).getTime();
    return (
      m.content === incoming.content &&
      m.sender_name === incoming.sender_name &&
      m.message_type === incoming.message_type &&
      Math.abs(incomingTime - mTime) < 2500
    );
  });
  if (exists) return;

  const nextMessages = [...channelState.messages, incoming].slice(-100);
  channelState = {
    ...channelState,
    messages: nextMessages,
    unreadCount: channelState.isOpen ? 0 : channelState.unreadCount + 1,
  };
  persistMessagesIfOffline(incoming.campaign_id || activeSenderContext.campaignId, nextMessages);
  notifyListeners();
}

export async function sendTableMessage(params: {
  content: string;
  messageType?: TableMessageType;
  recipientId?: string | null;
  recipientName?: string | null;
  diceData?: CampaignMessageDiceData | null;
  senderName?: string;
  senderRole?: 'player' | 'gm' | 'admin';
  senderId?: string | null;
  campaignId?: string;
}): Promise<CampaignMessage> {
  const campaignId = params.campaignId || activeSenderContext.campaignId || 'local';
  const senderId = params.senderId !== undefined ? params.senderId : activeSenderContext.userId;
  const senderName = params.senderName || activeSenderContext.senderName || 'Adventurer';
  const senderRole = params.senderRole || activeSenderContext.senderRole || 'player';
  const messageType: TableMessageType = params.messageType || 'chat';
  const isWhisper = messageType === 'whisper';
  const isSecretRoll = messageType === 'secret_roll';

  const localMsg: CampaignMessage = {
    id: generateMessageId(),
    campaign_id: campaignId,
    sender_id: senderId,
    sender_name: senderName,
    sender_role: senderRole,
    recipient_id: params.recipientId || null,
    recipient_name: params.recipientName || null,
    message_type: messageType,
    content: params.content,
    dice_data: params.diceData || null,
    is_whisper: isWhisper,
    is_secret_roll: isSecretRoll,
    created_at: new Date().toISOString(),
  };

  const nextMessages = [...channelState.messages, localMsg].slice(-100);
  channelState = {
    ...channelState,
    messages: nextMessages,
    unreadCount: channelState.isOpen ? 0 : channelState.unreadCount + 1,
  };
  persistMessagesIfOffline(campaignId, nextMessages);
  notifyListeners();

  if (campaignId && campaignId !== 'local' && !campaignId.startsWith('demo-') && isValidUuid(campaignId)) {
    pendingInsertIds.add(localMsg.id);
    try {
      await supabase.from('campaign_messages').insert({
        id: localMsg.id,
        campaign_id: campaignId,
        sender_id: isValidUuid(senderId) ? senderId : null,
        sender_name: senderName,
        sender_role: senderRole,
        recipient_id: isValidUuid(params.recipientId) ? params.recipientId : null,
        recipient_name: params.recipientName || null,
        message_type: messageType,
        content: params.content,
        dice_data: params.diceData || null,
        is_whisper: isWhisper,
        is_secret_roll: isSecretRoll,
      });
    } catch {
      // Offline / local fallback already applied
    } finally {
      pendingInsertIds.delete(localMsg.id);
    }
  }

  return localMsg;
}

export function broadcastDiceRollToTable(
  diceData: CampaignMessageDiceData,
  options?: {
    isSecret?: boolean;
    senderName?: string;
  }
) {
  const isSecret = Boolean(options?.isSecret);
  const modStr =
    diceData.modifier > 0
      ? `+${diceData.modifier}`
      : diceData.modifier < 0
      ? `${diceData.modifier}`
      : '';
  const formula = `${diceData.count}${diceData.dieType}${modStr}`;

  const summaryText = `${diceData.label} (${formula}) → ${diceData.total}${
    diceData.isCrit ? ' [NATURAL 20!]' : diceData.isFumble ? ' [NATURAL 1!]' : ''
  }`;

  void sendTableMessage({
    content: summaryText,
    messageType: isSecret ? 'secret_roll' : 'roll',
    diceData,
    senderName: options?.senderName,
  });
}
