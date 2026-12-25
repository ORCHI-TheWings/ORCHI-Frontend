import {useCallback, useEffect, useRef, useState} from 'react';

import {
  clearEditDraft,
  readEditDraft,
  writeEditDraft,
  type EditDraft,
} from '@/data/edit-draft';
import {useAsync} from '@/hooks/use-async';
import type {EditLog} from '@/hooks/use-edit-buffer';
import {nowIso} from '@/lib/format';

/**
 * Keeps the editor's change log on the device while editing, so the edits survive closing
 * the app. Edits found from an earlier visit are offered first; nothing is written until the
 * user has chosen, so opening the editor never wipes them.
 */
export function useEditDraft({
  userId,
  scoreId,
  versionId,
  log,
}: {
  userId: string;
  scoreId: string;
  versionId: string;
  log: EditLog;
}) {
  const stored = useAsync(`edit-draft|${userId}|${scoreId}`, () =>
    readEditDraft(userId, scoreId),
  );
  const [decided, setDecided] = useState(false);
  const found = !decided && !stored.loading ? stored.data : null;
  const hasEdits = (draft: EditDraft) =>
    draft.history.length + draft.redo.length > 0;
  /** Edits on the version being opened: they can be continued. */
  const offer =
    found && found.versionId === versionId && hasEdits(found) ? found : null;
  /** Edits on an older version (someone saved since): they can only be dropped. */
  const outdated =
    found && found.versionId !== versionId && hasEdits(found) ? found : null;
  const ready = !stored.loading && (decided || (!offer && !outdated));

  // Writes run one after another, so an older write never lands after a newer one.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const enqueue = useCallback((task: () => Promise<void>) => {
    queue.current = queue.current.then(task).catch(() => {
      // TODO(needs confirmation: team decision 2026-12-24 local temp save): a failed write
      // is not shown; the edits on screen are still there and can be saved to the server.
    });
    return queue.current;
  }, []);

  // Set once the edits were saved or thrown away: the session is over, write nothing more.
  const finished = useRef(false);
  useEffect(() => {
    if (!ready || finished.current) return;
    if (log.history.length + log.redo.length === 0) {
      void enqueue(() => clearEditDraft(userId, scoreId));
    } else {
      void enqueue(() =>
        writeEditDraft(userId, scoreId, {versionId, savedAt: nowIso(), ...log}),
      );
    }
  }, [ready, log, enqueue, userId, scoreId, versionId]);

  return {
    /** Still reading the device: wait before showing the editor's state. */
    checking: stored.loading,
    offer,
    outdated,
    /** The user chose to continue the offered edits (after replaying them). */
    keep: () => setDecided(true),
    /** Drops the stored edits the user chose not to continue; new edits are kept again. */
    clear: () => {
      setDecided(true);
      return enqueue(() => clearEditDraft(userId, scoreId));
    },
    /** The edits were saved or thrown away: removes them and stops keeping this session. */
    finish: () => {
      finished.current = true;
      setDecided(true);
      return enqueue(() => clearEditDraft(userId, scoreId));
    },
  };
}
