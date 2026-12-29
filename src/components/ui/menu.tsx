import {type ComponentRef, type ReactNode, useRef, useState} from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';

import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';

export type MenuEntry =
  | {
      kind: 'item';
      key: string;
      label: string;
      /** Red, for actions that remove something. */
      destructive?: boolean;
      /** A short line under the label (e.g. where a same-named group sits). */
      note?: string;
      onPress: () => void;
    }
  | {kind: 'header'; key: string; label: string}
  | {kind: 'divider'; key: string};

/** Where a popover sits: right-aligned with its button, under it or (no room) above it. */
export type Anchor = {
  right: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
};

/** The anchor for a button measured in the window (`measureInWindow`). */
export function anchorAt(
  box: {x: number; y: number; width: number; height: number},
  window: {width: number; height: number},
): Anchor {
  const right = Math.max(Spacing.md, window.width - (box.x + box.width));
  const below = window.height - (box.y + box.height) - Spacing.xl;
  const above = box.y - Spacing.xl;
  return below >= 220 || below >= above
    ? {right, top: box.y + box.height + 4, maxHeight: below}
    : {right, bottom: window.height - box.y + 4, maxHeight: above};
}

/**
 * A card that floats at `anchor` over the screen; a tap outside it closes it. The menu below
 * and the 단원 추가 panel share it, so both read as belonging to their button.
 */
export function Popover({
  anchor,
  onClose,
  role,
  width,
  children,
}: {
  anchor: Anchor | null;
  onClose: () => void;
  role?: 'menu';
  width?: number;
  children: ReactNode;
}) {
  return (
    <Modal
      transparent
      visible={anchor !== null}
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="닫기"
        onPress={onClose}
        style={StyleSheet.absoluteFill}
      />
      {anchor ? (
        <View
          accessibilityRole={role}
          style={[
            styles.card,
            // A set width (a panel) may be wider than a menu's 300.
            width !== undefined && {width, maxWidth: width},
            {
              right: anchor.right,
              top: anchor.top,
              bottom: anchor.bottom,
              maxHeight: anchor.maxHeight,
            },
          ]}
        >
          {children}
        </View>
      ) : null}
    </Modal>
  );
}

/**
 * A button that opens a small menu right under it (above it near the bottom of the window),
 * so the menu reads as belonging to that button rather than as a dialog. Styled like the
 * menus of Notion, Linear and macOS: as wide as its longest item, a little padding around
 * rounded rows, and faint inset lines between blocks.
 */
export function PopupMenu({
  entries,
  accessibilityLabel,
  children,
}: {
  entries: MenuEntry[];
  accessibilityLabel: string;
  /** The button's face; `open` is true while the menu shows. */
  children: (open: boolean) => ReactNode;
}) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const button = useRef<ComponentRef<typeof Pressable>>(null);
  const window = useWindowDimensions();

  const open = () =>
    button.current?.measureInWindow((x, y, width, height) =>
      setAnchor(anchorAt({x, y, width, height}, window)),
    );
  const close = () => setAnchor(null);

  return (
    <>
      <Pressable
        ref={button}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{expanded: anchor !== null}}
        onPress={open}
        style={({pressed}) => pressed && styles.pressed}
      >
        {children(anchor !== null)}
      </Pressable>
      <Popover anchor={anchor} onClose={close} role="menu">
        <ScrollView contentContainerStyle={styles.menuContent}>
          {entries.map(entry =>
            entry.kind === 'divider' ? (
              <View key={entry.key} style={styles.divider} />
            ) : entry.kind === 'header' ? (
              <AppText key={entry.key} style={styles.header}>
                {entry.label}
              </AppText>
            ) : (
              <Pressable
                key={entry.key}
                accessibilityRole="menuitem"
                onPress={() => {
                  close();
                  entry.onPress();
                }}
                style={({pressed}) => [
                  styles.item,
                  pressed && styles.itemPressed,
                ]}
              >
                <View style={styles.itemText}>
                  <AppText
                    style={[
                      styles.itemLabel,
                      entry.destructive && styles.danger,
                    ]}
                  >
                    {entry.label}
                  </AppText>
                  {entry.note ? (
                    <AppText variant="caption">{entry.note}</AppText>
                  ) : null}
                </View>
              </Pressable>
            ),
          )}
        </ScrollView>
      </Popover>
    </>
  );
}

/** Fainter than Colors.line: menu lines should part blocks, not draw boxes. */
const MENU_LINE = '#EEEEF0';

const styles = StyleSheet.create({
  pressed: {opacity: 0.7},
  card: {
    position: 'absolute',
    minWidth: 176,
    maxWidth: 300,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.line,
    backgroundColor: Colors.background,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 16,
    shadowOffset: {width: 0, height: 6},
    elevation: 6,
  },
  menuContent: {padding: 6},
  header: {
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 2,
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textFaint,
  },
  item: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.md,
  },
  itemPressed: {backgroundColor: Colors.fieldFill},
  itemText: {flexShrink: 1, gap: 2},
  itemLabel: {fontSize: 15},
  danger: {color: Colors.danger},
  divider: {
    height: 1,
    marginVertical: 4,
    marginHorizontal: 4,
    backgroundColor: MENU_LINE,
  },
});
