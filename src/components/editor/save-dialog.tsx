import {useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import type {Schemas} from '@/api/client';
import {ApiError, errorMessage} from '@/api/errors';
import {Button} from '@/components/ui/button';
import {Checkbox, ErrorText, TextField} from '@/components/ui/controls';
import {Icon} from '@/components/ui/icon';
import {Dialog} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Colors, Spacing} from '@/constants/theme';
import {
  createAnnouncement,
  saveEdits,
  staleSaveOf,
  type StaleSave,
} from '@/data/editor';
import {getUserSummary} from '@/data/groups';
import {getVersion, VERSION_NOT_READY_MESSAGE} from '@/data/scores';
import {useAsync} from '@/hooks/use-async';
import type {SaveEdits} from '@/hooks/use-edit-buffer';
import {formatDateTime} from '@/lib/format';

type Stage =
  | {kind: 'form'}
  | {kind: 'stale'; stale: StaleSave}
  | {kind: 'confirmLatest'; stale: StaleSave}
  | {kind: 'announceFailed'}
  | {kind: 'done'};

/**
 * "변경사항 저장": saving publishes at once (api-spec v1.3 E-23, team decision 2026-12-24).
 * Decision #22: the target is always the score's group, shown by name.
 */
export function SaveDialog({
  visible,
  onClose,
  versionId,
  baseVersionStatus,
  groupId,
  group,
  memberCount,
  changes,
  edits,
  onSaveSucceeded,
  onSaved,
  onOpenLatest,
}: {
  visible: boolean;
  onClose: () => void;
  versionId: string;
  baseVersionStatus: Schemas['ScoreEditSaveRequest']['baseVersionStatus'];
  groupId: string;
  group: {name: string; kind: Schemas['PartGroup']['kind']};
  memberCount: number | null;
  changes: string[];
  edits: SaveEdits;
  /** The save request succeeded (before any announcement and before the dialog closes). */
  onSaveSucceeded: () => void;
  /** Saved: back to the list, or keep editing the new version. */
  onSaved: (next: 'list' | 'continue') => void;
  /** Someone saved first and the user chose to drop the edits and open their version. */
  onOpenLatest: () => void;
}) {
  // A personal group has nobody else to tell (api-spec §5.2 E-22).
  const ensemble = group.kind === 'ENSEMBLE';
  const [sendNotice, setSendNotice] = useState(ensemble);
  // Only the uploaded first version can be saved without edits.
  const asUploaded = changes.length === 0;
  const [notice, setNotice] = useState(
    asUploaded ? '새 악보가 올라왔어요' : `${changes[0]} 지시를 확인해 주세요`,
  );
  const [stage, setStage] = useState<Stage>({kind: 'form'});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A version still being read cannot be saved (409 VERSION_NOT_READY). Read the current
  // state each time the dialog opens: recognition may have finished.
  const current = useAsync(visible ? `save-readiness|${versionId}` : null, () =>
    getVersion(versionId),
  );
  const recognizing = current.data?.readiness === 'RECOGNIZING';
  const stale =
    stage.kind === 'stale' || stage.kind === 'confirmLatest'
      ? stage.stale
      : null;
  const savedBy = useAsync(
    stale?.publishedBy ? `user|${stale.publishedBy}` : null,
    () => getUserSummary(stale?.publishedBy ?? ''),
  );

  const announce = async () => {
    try {
      await createAnnouncement(groupId, notice.trim());
      setStage({kind: 'done'});
    } catch (e) {
      // TODO(needs confirmation: plan.md 5.1 #24): saving and the announcement are separate
      // calls; when only the announcement fails, the user can retry it here.
      setStage({kind: 'announceFailed'});
      setError(`저장은 됐지만 공지를 보내지 못했어요. ${errorMessage(e)}`);
    }
  };

  const save = async () => {
    if (submitting || recognizing) return;
    setSubmitting(true);
    setError(null);
    try {
      await saveEdits(versionId, {
        baseVersionStatus,
        // changeSummary is free text; the change list of this session goes into it.
        changeSummary: groupChanges(changes).join('\n') || null,
        ...edits,
      });
      onSaveSucceeded();
      if (ensemble && sendNotice && notice.trim()) await announce();
      else setStage({kind: 'done'});
    } catch (e) {
      const staleSave = staleSaveOf(e);
      if (staleSave) {
        setStage({kind: 'stale', stale: staleSave});
        return;
      }
      setError(
        errorMessage(e, {
          byCode: {VERSION_NOT_READY: VERSION_NOT_READY_MESSAGE},
        }),
      );
      if (e instanceof ApiError && e.code === 'VERSION_NOT_READY') {
        current.reload();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const retryAnnouncement = async () => {
    setSubmitting(true);
    setError(null);
    await announce();
    setSubmitting(false);
  };

  if (stage.kind === 'done') {
    // Team decision 2026-12-26: one short message for every group.
    return (
      <Dialog
        visible={visible}
        title="배포되었습니다"
        onClose={() => onSaved('continue')}
        footer={
          <>
            <Button label="악보 목록으로" onPress={() => onSaved('list')} />
            <Button
              label="계속 편집"
              variant="primary"
              onPress={() => onSaved('continue')}
            />
          </>
        }
      >
        {null}
      </Dialog>
    );
  }

  if (stage.kind === 'stale') {
    const who = savedBy.data?.displayName ?? '다른 관리자';
    const when = stage.stale.publishedAt
      ? `${formatDateTime(stage.stale.publishedAt)}에 `
      : '';
    return (
      <Dialog
        visible={visible}
        title="다른 사람이 먼저 저장했어요"
        onClose={onClose}
        footer={
          <>
            <Button label="닫기" onPress={onClose} />
            <Button
              label="최신 악보 열기"
              variant="primary"
              onPress={() =>
                setStage({kind: 'confirmLatest', stale: stage.stale})
              }
            />
          </>
        }
      >
        <AppText>
          {who}님이 {when}이 악보를 먼저 저장했어요. 지금 편집은 저장되지 않았고
          이 화면에만 남아 있어요.
        </AppText>
        {/* TODO(needs confirmation: api-spec §5.8 STALE_BASE_VERSION): the new version has
            new ids, so the edits cannot be moved onto it; the user can only drop them. */}
      </Dialog>
    );
  }

  if (stage.kind === 'confirmLatest') {
    return (
      <Dialog
        visible={visible}
        title="최신 악보를 열까요?"
        onClose={() => setStage({kind: 'stale', stale: stage.stale})}
        footer={
          <>
            <Button
              label="취소"
              onPress={() => setStage({kind: 'stale', stale: stage.stale})}
            />
            <Button
              label="최신 악보 열기"
              variant="danger"
              onPress={onOpenLatest}
            />
          </>
        }
      >
        <AppText>
          최신 악보를 열면 지금 편집한 내용이 사라져요. 되돌릴 수 없어요.
        </AppText>
      </Dialog>
    );
  }

  return (
    <Dialog
      visible={visible}
      title={asUploaded ? '악보 저장' : '변경사항 저장'}
      onClose={
        stage.kind === 'announceFailed' ? () => onSaved('continue') : onClose
      }
      footer={
        stage.kind === 'announceFailed' ? (
          <>
            <Button
              label="공지 없이 닫기"
              onPress={() => setStage({kind: 'done'})}
            />
            <Button
              label="공지 다시 보내기"
              variant="primary"
              onPress={retryAnnouncement}
              loading={submitting}
            />
          </>
        ) : (
          <>
            <Button label="취소" onPress={onClose} disabled={submitting} />
            <Button
              label="저장하기"
              variant="primary"
              onPress={save}
              loading={submitting}
              disabled={recognizing || current.loading}
            />
          </>
        )
      }
    >
      {recognizing ? (
        <AppText variant="bodyBold">
          악보를 아직 읽는 중이라 저장할 수 없어요. 인식이 끝난 뒤 다시 열어
          주세요.
        </AppText>
      ) : null}
      <View style={styles.section}>
        <AppText variant="bodyBold">반영 대상</AppText>
        <AppText>
          {group.name}
          {ensemble && memberCount !== null ? ` (${memberCount}명)` : ''}
        </AppText>
      </View>

      {asUploaded ? (
        <AppText>편집 없이 올린 그대로 저장해요.</AppText>
      ) : (
        <View style={styles.section}>
          <AppText variant="bodyBold">포함되는 변경 {changes.length}건</AppText>
          <ChangeList changes={changes} />
        </View>
      )}

      <View style={styles.info}>
        <AppText variant="caption">
          {ensemble
            ? '저장하면 바로 구성원에게 반영돼요. 연습 중인 단원에게는 연습을 마친 뒤 적용돼요.'
            : '저장하면 바로 이 악보에 반영돼요.'}
        </AppText>
      </View>

      {ensemble ? (
        <View style={styles.section}>
          <Checkbox
            checked={sendNotice}
            onChange={setSendNotice}
            label="그룹 공지 함께 보내기"
          />
          <TextField
            value={notice}
            onChangeText={setNotice}
            editable={sendNotice && stage.kind === 'form' && !submitting}
            accessibilityLabel="공지 내용"
          />
        </View>
      ) : null}
      <ErrorText message={error} />
    </Dialog>
  );
}

/**
 * The same change made several times becomes one line with its count ("펜 필기 추가 5건"),
 * in the order each first happened.
 */
export function groupChanges(changes: string[]): string[] {
  const counts = new Map<string, number>();
  for (const change of changes) {
    counts.set(change, (counts.get(change) ?? 0) + 1);
  }
  return [...counts].map(([change, count]) =>
    count > 1 ? `${change} ${count}건` : change,
  );
}

/** Changes shown before "N건 더 보기": the list stays short so the notice below is in view. */
const FOLDED_COUNT = 2;

/** The first changes, and the rest behind a toggle. */
function ChangeList({changes: all}: {changes: string[]}) {
  const [open, setOpen] = useState(false);
  const changes = groupChanges(all);
  const hidden = changes.length - FOLDED_COUNT;
  const shown = open || hidden <= 0 ? changes : changes.slice(0, FOLDED_COUNT);
  return (
    <View style={styles.changes}>
      {shown.map((change, i) => (
        <AppText key={`${change}-${i}`}>• {change}</AppText>
      ))}
      {hidden > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{expanded: open}}
          onPress={() => setOpen(!open)}
          hitSlop={6}
          style={({pressed}) => [styles.more, pressed && styles.pressed]}
        >
          <AppText variant="caption" style={styles.moreText}>
            {open ? '접기' : `${hidden}건 더 보기`}
          </AppText>
          <Icon
            name={open ? 'up' : 'down'}
            size={16}
            color={Colors.textSecondary}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {gap: Spacing.sm},
  changes: {gap: 4},
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 36,
    alignSelf: 'flex-start',
  },
  moreText: {fontWeight: '700', color: Colors.textSecondary},
  pressed: {opacity: 0.7},
  info: {
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
});
