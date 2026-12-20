import {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {Button} from '@/components/ui/button';
import {ErrorText, TextField} from '@/components/ui/controls';
import {Icon, type IconName} from '@/components/ui/icon';
import {Dialog} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';
import {createGroup} from '@/data/groups';

/**
 * Creates a top-level group; the creator becomes its leader. Subgroups are staged on the
 * management screen instead. Mount it only while open so the form starts empty each time.
 */
export function CreateGroupDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (groupId: string) => void;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('그룹 이름을 입력해 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const group = await createGroup(trimmed);
      onCreated(group.groupId);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Dialog
      visible
      title="새 그룹 만들기"
      onClose={onClose}
      width={480}
      footer={
        <>
          <Button label="취소" size="lg" onPress={onClose} disabled={busy} />
          <Button
            label="만들기"
            variant="primary"
            size="lg"
            onPress={submit}
            loading={busy}
            disabled={!name.trim()}
          />
        </>
      }
    >
      <View style={styles.field}>
        <AppText style={styles.label}>그룹 이름</AppText>
        <TextField
          value={name}
          onChangeText={setName}
          placeholder="예: OO 오케스트라"
          maxLength={50}
          autoFocus
          editable={!busy}
          onSubmitEditing={submit}
          accessibilityLabel="그룹 이름"
        />
        <ErrorText message={error} />
      </View>
      <View style={styles.info}>
        <InfoLine icon="person" text="만든 사람이 그룹 관리자가 돼요." />
        <InfoLine icon="plus" text="단원은 관리 화면에서 이메일로 추가해요." />
      </View>
    </Dialog>
  );
}

function InfoLine({icon, text}: {icon: IconName; text: string}) {
  return (
    <View style={styles.infoLine}>
      <Icon name={icon} size={18} color={Colors.textSecondary} />
      <AppText style={styles.infoText}>{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {gap: Spacing.sm},
  label: {fontSize: 14, fontWeight: '700'},
  info: {
    gap: Spacing.sm,
    padding: Spacing.lg,
    borderRadius: Radius.lg,
    backgroundColor: Colors.sidebar,
  },
  infoLine: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  infoText: {flex: 1, fontSize: 14, color: Colors.textSecondary},
});
