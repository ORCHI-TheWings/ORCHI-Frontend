import {router, usePathname} from 'expo-router';
import {SymbolView, type SFSymbol} from 'expo-symbols';
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {Pressable, StyleSheet, useWindowDimensions, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';

import {Logo} from '@/components/logo';
import {AppText} from '@/components/ui/text';
import {
  NAV_ITEMS,
  navKeyForPath,
  Routes,
  type NavItemKey,
} from '@/constants/routes';
import {Colors, WIDE_LAYOUT_MIN_WIDTH} from '@/constants/theme';

const ICONS: Record<NavItemKey, SFSymbol> = {
  home: 'house',
  scores: 'music.note.list',
  practice: 'music.mic',
  history: 'clock.arrow.circlepath',
  groups: 'person.3',
  settings: 'gearshape',
};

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

function NavIcon({name, selected}: {name: NavItemKey; selected: boolean}) {
  const color = selected ? Colors.text : Colors.textMuted;
  return (
    <SymbolView
      name={ICONS[name]}
      tintColor={color}
      size={22}
      fallback={
        <View
          style={[
            styles.fallbackIcon,
            {backgroundColor: selected ? Colors.text : Colors.surfaceStrong},
          ]}
        />
      }
    />
  );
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
      <NavIcon name={item.key} selected={selected} />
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
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="홈으로"
              onPress={() => router.navigate(Routes.home)}
              style={styles.logo}
            >
              <Logo size={36} />
            </Pressable>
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
  root: {flex: 1, backgroundColor: Colors.surface},
  rootWide: {flexDirection: 'row'},
  flex: {flex: 1},
  sidebar: {
    width: 72,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.surface,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: Colors.border,
  },
  logo: {marginBottom: 12},
  sideItem: {
    width: 56,
    height: 60,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  itemSelected: {backgroundColor: Colors.surfaceStrong},
  itemLabel: {color: Colors.textMuted},
  itemLabelSelected: {color: Colors.text, fontWeight: '700'},
  content: {flex: 1, backgroundColor: Colors.background},
  bottomBar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  barItem: {
    flex: 1,
    paddingVertical: 6,
    alignItems: 'center',
    gap: 2,
  },
  fallbackIcon: {width: 18, height: 18, borderRadius: 9},
});
