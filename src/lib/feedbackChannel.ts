import type { FeedbackCategory } from './types';

export interface FeedbackModalPreset {
  category?: FeedbackCategory;
  pagePath?: string;
}

interface FeedbackModalState {
  isOpen: boolean;
  preset: FeedbackModalPreset | null;
}

type ModalListener = (state: FeedbackModalState) => void;
type UpdateListener = () => void;

const modalListeners = new Set<ModalListener>();
const updateListeners = new Set<UpdateListener>();

let currentModalState: FeedbackModalState = {
  isOpen: false,
  preset: null,
};

function emitModalState(): void {
  for (const listener of modalListeners) {
    listener(currentModalState);
  }
}

export function openFeedbackModal(preset?: FeedbackModalPreset): void {
  currentModalState = {
    isOpen: true,
    preset: preset ?? null,
  };
  emitModalState();
}

export function closeFeedbackModal(): void {
  currentModalState = {
    isOpen: false,
    preset: null,
  };
  emitModalState();
}

export function getFeedbackModalState(): FeedbackModalState {
  return currentModalState;
}

export function subscribeToFeedbackModal(listener: ModalListener): () => void {
  modalListeners.add(listener);
  return () => {
    modalListeners.delete(listener);
  };
}

export function notifyFeedbackUpdated(): void {
  for (const listener of updateListeners) {
    listener();
  }
}

export function subscribeToFeedbackUpdated(listener: UpdateListener): () => void {
  updateListeners.add(listener);
  return () => {
    updateListeners.delete(listener);
  };
}
