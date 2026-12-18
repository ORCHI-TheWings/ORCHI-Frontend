import {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {Button} from '@/components/ui/button';
import {ErrorText, Select, TextField} from '@/components/ui/controls';
import {Dialog} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Spacing} from '@/constants/theme';
import {createGroup, createSubGroup} from '@/data/groups';

type ParentOption = {groupId: string; label: string};

/**
 * Creates a top-level group, or a subgroup when `parents` is given.
 * Mount it only while open so the form starts empty each time.
 */
export function CreateGroupDialog({
  userId,
  parents,
  defaultParentId,
  onClose,
  onCreated,
}: {
  userId: string;
  parents?: ParentOption[];
  defaultParentId?: string;
  onClose: () => void;
  onCreated: (groupId: string) => void;
}) {
  const sub = parents !== undefined;
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState(
    defaultParentId ?? parents?.[0]?.groupId,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('그룹 이름을 입력해 주세요.');
      return;
    }
    if (sub && !parentId) {
      setError('상위 그룹을 골라 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // TODO(needs confirmation: api-spec §5.2 createSubGroup leaderUserId): the screen has no
      // leader picker; the creator becomes the subgroup leader.
      const group =
        sub && parentId
          ? await createSubGroup(parentId, trimmed, userId)
          : await createGroup(trimmed);
      onCreated(group.groupId);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Dialog
      visible
      title={sub ? '하위 그룹 만들기' : '그룹 만들기'}
      onClose={onClose}
      footer={
        <>
          <Button label="취소" onPress={onClose} disabled={busy} />
          <Button
            label="만들기"
            variant="primary"
            onPress={submit}
            loading={busy}
          />
        </>
      }
    >
      <View style={styles.body}>
        {sub ? (
          <View style={styles.field}>
            <AppText variant="caption">상위 그룹</AppText>
            <Select
              options={(parents ?? []).map(p => ({
                value: p.groupId,
                label: p.label,
              }))}
              value={parentId}
              onChange={setParentId}
            />
          </View>
        ) : (
          <AppText variant="caption">
            만든 사람이 그룹 관리자가 돼요. 단원은 관리자가 이메일로 추가해요.
          </AppText>
        )}
        <TextField
          label="그룹 이름"
          value={name}
          onChangeText={setName}
          placeholder={sub ? '예: 플루트 1st' : '예: OO 오케스트라'}
          autoFocus
          editable={!busy}
          onSubmitEditing={submit}
        />
        <ErrorText message={error} />
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  body: {gap: Spacing.md},
  field: {gap: Spacing.xs},
});
