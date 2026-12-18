import {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {Button} from '@/components/ui/button';
import {Checkbox, ErrorText, TextField} from '@/components/ui/controls';
import {Dialog} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Colors, Spacing} from '@/constants/theme';
import {
  createAnnouncement,
  publishVersion,
  updateChangeSummary,
} from '@/data/editor';

type Stage = 'form' | 'announceFailed' | 'done';

/**
 * "변경사항 배포" (S7). Decision #22: the target is always the score's group, shown by name.
 */
export function PublishDialog({
  visible,
  onClose,
  versionId,
  groupId,
  groupName,
  memberCount,
  changes,
  onPublished,
}: {
  visible: boolean;
  onClose: () => void;
  versionId: string;
  groupId: string;
  groupName: string;
  memberCount: number | null;
  changes: string[];
  onPublished: () => void;
}) {
  const [sendNotice, setSendNotice] = useState(true);
  const [notice, setNotice] = useState(
    changes[0] ? `${changes[0]} 지시를 확인해 주세요` : '악보가 업데이트됐어요',
  );
  const [stage, setStage] = useState<Stage>('form');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const announce = async () => {
    try {
      await createAnnouncement(groupId, notice.trim());
      setStage('done');
    } catch (e) {
      // TODO(needs confirmation: plan.md 5.1 #24): publish and announcement are separate
      // calls; when only the announcement fails, the user can retry it here.
      setStage('announceFailed');
      setError(`배포는 됐지만 공지를 보내지 못했어요. ${errorMessage(e)}`);
    }
  };

  const publish = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      // changeSummary is free text; the change list of this session is saved into it.
      await updateChangeSummary(versionId, changes.join('\n'));
      await publishVersion(versionId);
      if (sendNotice && notice.trim()) await announce();
      else setStage('done');
    } catch (e) {
      setError(errorMessage(e));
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

  if (stage === 'done') {
    return (
      <Dialog
        visible={visible}
        title="배포했어요"
        onClose={onPublished}
        footer={
          <Button
            label="악보 목록으로"
            variant="primary"
            onPress={onPublished}
          />
        }
      >
        <AppText>
          {groupName} 구성원에게 새 악보가 적용돼요. 연습 중인 단원은 연습을
          마친 뒤 적용돼요.
        </AppText>
      </Dialog>
    );
  }

  return (
    <Dialog
      visible={visible}
      title="변경사항 배포"
      onClose={stage === 'announceFailed' ? onPublished : onClose}
      footer={
        stage === 'announceFailed' ? (
          <>
            <Button label="공지 없이 닫기" onPress={onPublished} />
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
              label="배포하기"
              variant="primary"
              onPress={publish}
              loading={submitting}
            />
          </>
        )
      }
    >
      <View style={styles.section}>
        <AppText variant="bodyBold">배포 대상</AppText>
        <AppText>
          {groupName}
          {memberCount !== null ? ` (${memberCount}명)` : ''}
        </AppText>
      </View>

      <View style={styles.section}>
        <AppText variant="bodyBold">포함되는 변경</AppText>
        {changes.length === 0 ? (
          <AppText variant="caption">이번 편집에서 바뀐 내용이 없어요.</AppText>
        ) : (
          changes.map((change, i) => (
            <AppText key={`${change}-${i}`}>• {change}</AppText>
          ))
        )}
      </View>

      <View style={styles.info}>
        <AppText variant="caption">
          연습 중인 단원에게는 연습 종료 후 적용됩니다
        </AppText>
      </View>

      <View style={styles.section}>
        <Checkbox
          checked={sendNotice}
          onChange={setSendNotice}
          label="그룹 공지 함께 보내기"
        />
        <TextField
          value={notice}
          onChangeText={setNotice}
          editable={sendNotice && stage === 'form' && !submitting}
          accessibilityLabel="공지 내용"
        />
      </View>
      <ErrorText message={error} />
    </Dialog>
  );
}

const styles = StyleSheet.create({
  section: {gap: Spacing.sm},
  info: {
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
});
