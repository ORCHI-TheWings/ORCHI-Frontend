import {router, usePathname} from 'expo-router';
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {Pressable, StyleSheet, useWindowDimensions, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';

import {NavIcon} from '@/components/shell/nav-icon';
import {AppText} from '@/components/ui/text';
import {NAV_ITEMS, navKeyForPath} from '@/constants/routes';
import {Colors, WIDE_LAYOUT_MIN_WIDTH} from '@/constants/theme';

type ShellContextValue = {
  /** Hides the sidebar/bottom bar (practice "전체화면"). */
  fullscreen: boolean;
  setFullscreen: (value: boolean) => void;
  wide: boolean;
};

const ShellContext = createContext<ShellContextValue>({
  fullscreen: false,
  setFullscreen: () => {},
  wide: true,
});

export function useShell() {
  return useContext(ShellContext);
}

function NavButton({
  item,
  selected,
  compact,
}: {
  item: (typeof NAV_ITEMS)[number];
  selected: boolean;
  compact: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{selected}}
      accessibilityLabel={item.label}
      onPress={() => router.navigate(item.href)}
      style={[
        compact ? styles.barItem : styles.sideItem,
        selected && styles.itemSelected,
      ]}
    >
      <NavIcon name={item.key} color={Colors.text} />
      <AppText
        variant="label"
        style={[styles.itemLabel, selected && styles.itemLabelSelected]}
      >
        {item.label}
      </AppText>
    </Pressable>
  );
}

/**
 * Signed-in frame from the mockups: left sidebar on wide screens (iPad), bottom bar below
 * WIDE_LAYOUT_MIN_WIDTH (phones; proposed, no phone mockup).
 */
export function AppShell({children}: {children: ReactNode}) {
  const {width} = useWindowDimensions();
  const wide = width >= WIDE_LAYOUT_MIN_WIDTH;
  const [fullscreen, setFullscreen] = useState(false);
  const pathname = usePathname();
  const active = navKeyForPath(pathname);

  const value = useMemo(
    () => ({fullscreen, setFullscreen, wide}),
    [fullscreen, wide],
  );

  const main = NAV_ITEMS.filter(item => item.key !== 'settings');
  const settings = NAV_ITEMS.find(item => item.key === 'settings');

  return (
    <ShellContext.Provider value={value}>
      <SafeAreaView
        style={[styles.root, wide && styles.rootWide]}
        edges={['top', 'left', 'right', 'bottom']}
      >
        {wide && !fullscreen ? (
          <View style={styles.sidebar} accessibilityRole="tablist">
            {main.map(item => (
              <NavButton
                key={item.key}
                item={item}
                selected={item.key === active}
                compact={false}
              />
            ))}
            <View style={styles.flex} />
            {settings ? (
              <NavButton
                item={settings}
                selected={active === 'settings'}
                compact={false}
              />
            ) : null}
          </View>
        ) : null}
        <View style={styles.content}>{children}</View>
        {!wide && !fullscreen ? (
          <View style={styles.bottomBar} accessibilityRole="tablist">
            {NAV_ITEMS.map(item => (
              <NavButton
                key={item.key}
                item={item}
                selected={item.key === active}
                compact
              />
            ))}
          </View>
        ) : null}
      </SafeAreaView>
    </ShellContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: Colors.background},
  rootWide: {flexDirection: 'row'},
  flex: {flex: 1},
  sidebar: {
    width: 76,
    paddingVertical: 16,
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.sidebar,
    borderRightWidth: 1,
    borderRightColor: Colors.line,
  },
  sideItem: {
    width: 60,
    height: 58,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  itemSelected: {backgroundColor: Colors.navSelected},
  itemLabel: {color: Colors.text, fontSize: 11},
  itemLabelSelected: {color: Colors.text, fontWeight: '700'},
  content: {flex: 1, backgroundColor: Colors.background},
  bottomBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    backgroundColor: Colors.background,
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  barItem: {
    flex: 1,
    height: 58,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
});
