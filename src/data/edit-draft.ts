/**
 * Unsaved editor edits kept on the device, so they survive closing the app (team decision
 * 2026-12-24: the server keeps no drafts, the app holds edits until 저장). One entry per user
 * and score; it belongs to the version it was made on.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type {EditLog} from '@/hooks/use-edit-buffer';

export type EditDraft = EditLog & {
  /** The version the edits were made on; on another version they cannot be applied. */
  versionId: string;
  /**
   * Its status then. The first version keeps its id when saved (api-spec §5.8), so a copy made
   * on it as DRAFT is outdated once it is ACTIVE. Missing in copies written before this field.
   */
  versionStatus?: string;
  savedAt: string;
};

const PREFIX = 'orchi.editDraft.v1';
const keyOf = (userId: string, scoreId: string) =>
  `${PREFIX}.${userId}.${scoreId}`;

function isDraft(value: unknown): value is EditDraft {
  if (typeof value !== 'object' || value === null) return false;
  const draft = value as Partial<EditDraft>;
  return (
    typeof draft.versionId === 'string' &&
    typeof draft.savedAt === 'string' &&
    Array.isArray(draft.history) &&
    Array.isArray(draft.redo)
  );
}

/** The stored edits, or null when there are none or they cannot be read. */
export async function readEditDraft(
  userId: string,
  scoreId: string,
): Promise<EditDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(keyOf(userId, scoreId));
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    return isDraft(value) ? value : null;
  } catch {
    // Unreadable storage must not block the editor: start without the old edits.
    return null;
  }
}

export async function writeEditDraft(
  userId: string,
  scoreId: string,
  draft: EditDraft,
): Promise<void> {
  await AsyncStorage.setItem(keyOf(userId, scoreId), JSON.stringify(draft));
}

export async function clearEditDraft(
  userId: string,
  scoreId: string,
): Promise<void> {
  await AsyncStorage.removeItem(keyOf(userId, scoreId));
}
