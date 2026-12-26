import {StyleSheet, View} from 'react-native';

import {ToolButton, type DockTool} from '@/components/editor/tool-dock';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';

/**
 * The tools behind "악보 고치기": they change the recognized score (marks, measures, notes)
 * rather than draw over it, so they sit apart from the pens.
 */
export function FixMenu<K extends string>({
  groups,
  selected,
  onSelect,
}: {
  groups: {title: string; tools: DockTool<K>[]}[];
  selected: K | null;
  onSelect: (key: K) => void;
}) {
  return (
    <View style={styles.panel} accessibilityLabel="악보 고치기">
      {groups.map(group => (
        <View key={group.title} style={styles.group}>
          <AppText variant="caption" style={styles.title}>
            {group.title}
          </AppText>
          <View style={styles.row}>
            {group.tools.map(tool => (
              <ToolButton
                key={tool.key}
                tool={tool}
                selected={selected === tool.key}
                vertical
                onPress={() => onSelect(tool.key)}
              />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    padding: Spacing.sm,
    gap: Spacing.sm,
    borderRadius: Radius.lg,
    backgroundColor: Colors.background,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: {width: 0, height: 2},
    elevation: 6,
    maxWidth: 320,
  },
  group: {gap: 2},
  title: {paddingHorizontal: 6},
  row: {flexDirection: 'row', flexWrap: 'wrap', gap: 2},
});
