import {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import type {Schemas} from '@/api/client';
import {Button} from '@/components/ui/button';
import {ToggleChip} from '@/components/ui/controls';
import {Dialog} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Spacing} from '@/constants/theme';
import {noteCorrection, notePitch, shiftPitch} from '@/score/notation';

type Element = Schemas['MusicElement'];
type Patch = Omit<Schemas['MusicElementCorrection'], 'elementId'>;

/** Note lengths offered when correcting, in beats. */
const DURATIONS: {beats: number; label: string}[] = [
  {beats: 0.5, label: '8분'},
  {beats: 1, label: '4분'},
  {beats: 1.5, label: '점4분'},
  {beats: 2, label: '2분'},
  {beats: 3, label: '점2분'},
  {beats: 4, label: '온'},
];

const STATUS_LABEL: Partial<Record<Schemas['RecognitionStatus'], string>> = {
  UNCERTAIN: '불확실',
  CORRECTED: '정정됨',
};

/**
 * Check and correct the recognized notes of one measure (READ-008): pitch and length.
 * Accepting an uncertain note as it is also counts as checked (it becomes CORRECTED).
 * TODO(needs confirmation: api-spec §5.12 E4): moving a note (beatOffset) and correcting
 * rests are allowed by the API, but there is no design for them; only pitch and length here.
 */
export function CorrectionDialog({
  visible,
  title,
  notes,
  initialElementId,
  busy,
  error,
  onApply,
  onClose,
}: {
  visible: boolean;
  title: string;
  notes: Element[];
  /** The note picked first; otherwise the first uncertain note of the measure. */
  initialElementId?: string;
  busy: boolean;
  error: string | null;
  onApply: (before: Element, patch: Patch, label: string) => void;
  onClose: () => void;
}) {
  const firstPick =
    notes.find(n => n.elementId === initialElementId) ??
    notes.find(n => n.recognitionStatus === 'UNCERTAIN') ??
    notes[0];
  const [selectedId, setSelectedId] = useState(firstPick?.elementId);
  const selected = notes.find(n => n.elementId === selectedId) ?? firstPick;
  const [draft, setDraft] = useState<{pitch: string | null; duration: number}>(
    () => ({
      pitch: firstPick ? notePitch(firstPick) : null,
      duration: firstPick?.duration ?? 1,
    }),
  );

  const pick = (note: Element) => {
    setSelectedId(note.elementId);
    setDraft({pitch: notePitch(note), duration: note.duration});
  };
  const shift = (semitones: number) =>
    setDraft(d => ({
      ...d,
      pitch: d.pitch ? (shiftPitch(d.pitch, semitones) ?? d.pitch) : d.pitch,
    }));

  const original = selected ? notePitch(selected) : null;
  const changed =
    !!selected &&
    (draft.pitch !== original || draft.duration !== selected.duration);
  const confirmOnly =
    !!selected && !changed && selected.recognitionStatus === 'UNCERTAIN';

  const apply = () => {
    if (!selected) return;
    const what = `${title} ${original ?? '음표'}`;
    onApply(
      selected,
      noteCorrection(selected, draft),
      confirmOnly ? `${what} 인식 확인` : `${what} → ${draft.pitch ?? ''} 정정`,
    );
  };

  return (
    <Dialog
      visible={visible}
      title={`${title} 인식 확인`}
      onClose={onClose}
      footer={
        <>
          <Button label="닫기" onPress={onClose} />
          <Button
            label={confirmOnly ? '맞게 인식됐어요' : '정정하기'}
            variant="primary"
            loading={busy}
            disabled={busy || !(changed || confirmOnly)}
            onPress={apply}
          />
        </>
      }
    >
      {notes.length === 0 ? (
        <AppText variant="caption">이 마디에는 고칠 음표가 없어요.</AppText>
      ) : (
        <>
          <AppText variant="caption">
            고칠 음표를 고르세요. ? 표시는 인식이 불확실한 음표예요.
          </AppText>
          <View style={styles.chips}>
            {notes.map(note => (
              <ToggleChip
                key={note.elementId}
                accessibilityRole="radio"
                label={`${note.beatOffset + 1}박 ${notePitch(note) ?? '?'}${
                  STATUS_LABEL[note.recognitionStatus]
                    ? ` · ${STATUS_LABEL[note.recognitionStatus]}`
                    : ''
                }`}
                selected={note.elementId === selected?.elementId}
                onPress={() => pick(note)}
              />
            ))}
          </View>

          <AppText style={styles.label}>음높이</AppText>
          <View style={styles.row}>
            <Button label="옥타브 ↓" size="sm" onPress={() => shift(-12)} />
            <Button label="반음 ↓" size="sm" onPress={() => shift(-1)} />
            <AppText style={styles.pitch}>{draft.pitch ?? '–'}</AppText>
            <Button label="반음 ↑" size="sm" onPress={() => shift(1)} />
            <Button label="옥타브 ↑" size="sm" onPress={() => shift(12)} />
          </View>

          <AppText style={styles.label}>길이</AppText>
          <View style={styles.chips}>
            {DURATIONS.map(d => (
              <ToggleChip
                key={d.beats}
                accessibilityRole="radio"
                label={d.label}
                selected={draft.duration === d.beats}
                onPress={() => setDraft(prev => ({...prev, duration: d.beats}))}
              />
            ))}
          </View>
        </>
      )}
      {error ? <AppText style={styles.error}>{error}</AppText> : null}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  label: {fontWeight: '700', marginTop: Spacing.sm},
  pitch: {
    minWidth: 56,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  error: {fontWeight: '700'},
});
