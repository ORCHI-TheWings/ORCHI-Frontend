import {type ComponentRef, useRef, useState} from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';

import {Icon} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';
import type {NoteFilter} from '@/score/annotations';

const LABELS: Record<NoteFilter, string> = {
  ALL: '모두 보기',
  MINE: '내 필기만',
  SHARED: '공유 필기만',
  NONE: '숨기기',
};

/** What the button says: plain "필기" while everything shows, else the choice in force. */
const BUTTON_LABELS: Record<NoteFilter, string> = {
  ALL: '필기',
  MINE: '내 필기만',
  SHARED: '공유 필기만',
  NONE: '필기 숨김',
};

const MENU_WIDTH = 200;

/**
 * "필기 ▾": one small button that opens a menu under it, like a note app's layer menu (#41).
 * It joins the old 필기 보기 switch (숨기기) and the 전체 · 내 · 공유 choice. 내 필기만 and
 * 공유 필기만 are offered only when both kinds are there to tell apart.
 */
export function NoteFilterMenu({
  value,
  onChange,
  bothKinds,
}: {
  value: NoteFilter;
  onChange: (value: NoteFilter) => void;
  bothKinds: boolean;
}) {
  const [anchor, setAnchor] = useState<{right: number; top: number} | null>(
    null,
  );
  const button = useRef<ComponentRef<typeof Pressable>>(null);
  const window = useWindowDimensions();
  const open = () =>
    button.current?.measureInWindow((x, y, width, height) =>
      setAnchor({right: window.width - (x + width), top: y + height + 4}),
    );
  const close = () => setAnchor(null);
  const choose = (next: NoteFilter) => {
    onChange(next);
    close();
  };
  const options: NoteFilter[] = bothKinds ? ['ALL', 'MINE', 'SHARED'] : ['ALL'];
  const filtered = value !== 'ALL';

  return (
    <>
      <Pressable
        ref={button}
        accessibilityRole="button"
        accessibilityLabel={`필기 보기: ${LABELS[value]}`}
        accessibilityState={{expanded: anchor !== null}}
        onPress={open}
        style={styles.hit}
      >
        <View style={[styles.button, filtered && styles.buttonOn]}>
          <AppText style={[styles.buttonText, filtered && styles.textOn]}>
            {BUTTON_LABELS[value]}
          </AppText>
          <Icon
            name="down"
            size={16}
            color={filtered ? Colors.onPrimary : Colors.textSecondary}
          />
        </View>
      </Pressable>
      <Modal
        transparent
        visible={anchor !== null}
        animationType="fade"
        onRequestClose={close}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="닫기"
          onPress={close}
          style={StyleSheet.absoluteFill}
        />
        {anchor ? (
          <View
            accessibilityRole="menu"
            style={[styles.menu, {top: anchor.top, right: anchor.right}]}
          >
            {options.map(option => (
              <MenuItem
                key={option}
                label={LABELS[option]}
                selected={option === value}
                onPress={() => choose(option)}
              />
            ))}
            <View style={styles.divider} />
            <MenuItem
              label={LABELS.NONE}
              selected={value === 'NONE'}
              onPress={() => choose('NONE')}
            />
          </View>
        ) : null}
      </Modal>
    </>
  );
}

function MenuItem({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityState={{selected}}
      onPress={onPress}
      style={({pressed}) => [styles.item, pressed && styles.itemPressed]}
    >
      <View style={styles.check}>
        {selected ? <Icon name="check" size={16} /> : null}
      </View>
      <AppText style={selected ? styles.bold : undefined}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: {minHeight: 44, justifyContent: 'center'},
  button: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  buttonOn: {backgroundColor: Colors.primary, borderColor: Colors.primary},
  buttonText: {fontSize: 13, fontWeight: '600', color: Colors.text},
  textOn: {color: Colors.onPrimary},
  menu: {
    position: 'absolute',
    width: MENU_WIDTH,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.lg,
    backgroundColor: Colors.background,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: {width: 0, height: 4},
    elevation: 6,
  },
  item: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    gap: Spacing.sm,
  },
  itemPressed: {backgroundColor: Colors.sidebar},
  check: {width: 16},
  bold: {fontWeight: '700'},
  divider: {
    height: 1,
    marginVertical: Spacing.xs,
    backgroundColor: Colors.line,
  },
});
