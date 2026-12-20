import {type ReactNode, useState} from 'react';

import {errorMessage} from '@/api/errors';
import {Button} from '@/components/ui/button';
import {ErrorText} from '@/components/ui/controls';
import {Dialog} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';

/**
 * Asks before an action such as deleting. While the action runs both buttons are disabled;
 * on failure the dialog stays open and shows why (`describeError` turns the error into text).
 * Mount it only while open.
 */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  destructive = false,
  onConfirm,
  onClose,
  describeError = errorMessage,
}: {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  /** Resolve to close the dialog; reject to keep it open with the error. */
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
  describeError?: (error: unknown) => string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  };

  return (
    <Dialog
      visible
      title={title}
      onClose={busy ? () => {} : onClose}
      width={440}
      footer={
        <>
          <Button label="취소" size="lg" onPress={onClose} disabled={busy} />
          <Button
            label={confirmLabel}
            variant={destructive ? 'danger' : 'primary'}
            size="lg"
            onPress={confirm}
            loading={busy}
          />
        </>
      }
    >
      {typeof body === 'string' ? <AppText>{body}</AppText> : body}
      <ErrorText message={error} />
    </Dialog>
  );
}
