import {
  Fragment,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {Animated, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {GestureDetector, usePanGesture} from 'react-native-gesture-handler';

import {Icon, type IconName} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Colors, Radius} from '@/constants/theme';
import {HIGHLIGHTER_OPACITY} from '@/score/pen-style';

export type DockSide = 'top' | 'bottom' | 'left' | 'right';

export type DockTool<K extends string> = {
  key: K;
  label: string;
  icon?: IconName;
  /** Shown instead of an icon (dynamics such as p, f). */
  glyph?: string;
  /** Icon without the caption below it (music marks). */
  hideLabel?: boolean;
  /** Short text under the icon or glyph instead of the label (marks that look alike). */
  caption?: string;
  /** Tools after this one start a new group (a divider is drawn). */
  endsGroup?: boolean;
  /** A pen slot or the highlighter: drawn in its current color instead of a caption. */
  swatch?: {kind: 'pen' | 'highlighter'; color: string; width: number};
  /** A black text button instead of an icon ("악보 고치기 ▴"). */
  text?: string;
};

const EDGE_GAP = 16;
const BAR_THICKNESS = {vertical: 64, horizontal: 60};

/**
 * Room the bar takes at its edge, so the score can start beside it instead of under it (#30).
 * The score stays scrollable and zoomable underneath; this only sets where it begins.
 */
export function dockInset(side: DockSide): {
  left: number;
  right: number;
  top: number;
  bottom: number;
} {
  const inset = {left: 0, right: 0, top: 0, bottom: 0};
  inset[side] =
    side === 'left' || side === 'right'
      ? BAR_THICKNESS.vertical + EDGE_GAP
      : BAR_THICKNESS.horizontal + 12;
  return inset;
}

/**
 * Editing tools on a bar that floats over the score; the score never moves for it.
 * Drag the grip (⋮⋮) and let go near an edge: the bar snaps to that edge. Top and bottom
 * lay the tools out in a row, left and right in a column.
 */
export function ToolDock<K extends string>({
  side,
  onSideChange,
  tools,
  selected,
  onSelect,
  panel,
  extra,
}: {
  side: DockSide;
  onSideChange: (side: DockSide) => void;
  tools: DockTool<K>[];
  selected: K | null;
  onSelect: (key: K) => void;
  /** Options of the selected tool, shown beside the bar on the score's side. */
  panel?: ReactNode;
  /** Shown after the tools, e.g. the 펜슬로만 switch. */
  extra?: ReactNode;
}) {
  const vertical = side === 'left' || side === 'right';
  const overlay = useRef<ComponentRef<typeof View>>(null);
  const frame = useRef({x: 0, y: 0, width: 0, height: 0});
  const [drag] = useState(() => new Animated.ValueXY());
  const [target, setTarget] = useState<DockSide | null>(null);

  const nearestSide = (absoluteX: number, absoluteY: number): DockSide => {
    const {x, y, width, height} = frame.current;
    const px = absoluteX - x;
    const py = absoluteY - y;
    const distances: [DockSide, number][] = [
      ['left', px],
      ['right', width - px],
      ['top', py],
      ['bottom', height - py],
    ];
    distances.sort((a, b) => a[1] - b[1]);
    return distances[0][0];
  };

  const grip = usePanGesture({
    runOnJS: true,
    minDistance: 4,
    onActivate: () => {
      overlay.current?.measureInWindow((x, y, width, height) => {
        frame.current = {x, y, width, height};
      });
    },
    onUpdate: event => {
      drag.setValue({x: event.translationX, y: event.translationY});
      const next = nearestSide(event.absoluteX, event.absoluteY);
      setTarget(prev => (prev === next ? prev : next));
    },
    onDeactivate: event => {
      if (!event.canceled) {
        onSideChange(nearestSide(event.absoluteX, event.absoluteY));
      }
    },
    onFinalize: () => {
      drag.setValue({x: 0, y: 0});
      setTarget(null);
    },
  });

  const dragging = target !== null;

  return (
    <View
      ref={overlay}
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
    >
      {dragging
        ? (['top', 'bottom', 'left', 'right'] as const).map(edge => (
            <View
              key={edge}
              pointerEvents="none"
              style={[
                styles.target,
                styles[`target_${edge}`],
                edge === target && styles.targetOn,
              ]}
            />
          ))
        : null}
      <View
        pointerEvents="box-none"
        style={[styles.anchor, styles[`anchor_${side}`]]}
      >
        <Animated.View
          accessibilityRole="toolbar"
          accessibilityLabel="편집 도구"
          style={[
            styles.bar,
            vertical ? styles.barVertical : styles.barHorizontal,
            dragging && styles.barLifted,
            {transform: drag.getTranslateTransform()},
          ]}
        >
          <GestureDetector gesture={grip}>
            <View
              accessible
              accessibilityLabel="도구 막대 옮기기"
              accessibilityHint="끌어서 화면 가장자리에 놓으면 그쪽에 붙어요"
              style={vertical ? styles.gripVertical : styles.gripHorizontal}
            >
              <View style={vertical ? styles.rotate : undefined}>
                <Icon name="grip" size={18} color={Colors.textFaint} />
              </View>
            </View>
          </GestureDetector>
          {/* A bar longer than the screen scrolls instead of running under the footer. */}
          <ScrollView
            horizontal={!vertical}
            style={styles.tools}
            contentContainerStyle={
              vertical ? styles.toolsVertical : styles.toolsHorizontal
            }
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
          >
            {tools.map(tool => (
              <Fragment key={tool.key}>
                <ToolButton
                  tool={tool}
                  selected={selected === tool.key}
                  vertical={vertical}
                  onPress={() => onSelect(tool.key)}
                />
                {tool.endsGroup ? (
                  <View style={vertical ? styles.dividerH : styles.dividerV} />
                ) : null}
              </Fragment>
            ))}
            {extra}
          </ScrollView>
        </Animated.View>
      </View>
      {panel && !dragging ? (
        <View
          pointerEvents="box-none"
          style={[styles.panel, styles[`panel_${side}`]]}
        >
          {panel}
        </View>
      ) : null}
    </View>
  );
}

export function ToolButton<K extends string>({
  tool,
  selected,
  vertical,
  onPress,
}: {
  tool: DockTool<K>;
  selected: boolean;
  vertical: boolean;
  onPress: () => void;
}) {
  const color = selected ? Colors.onPrimary : Colors.text;
  if (tool.text) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tool.label}
        accessibilityState={{selected}}
        onPress={onPress}
        style={({pressed}) => [
          styles.textButton,
          vertical && styles.textButtonVertical,
          pressed && styles.pressed,
        ]}
      >
        <AppText
          style={[styles.textButtonLabel, vertical && styles.textSmall]}
          numberOfLines={vertical ? 3 : 1}
        >
          {tool.text}
        </AppText>
      </Pressable>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tool.label}
      accessibilityState={{selected}}
      onPress={onPress}
      style={({pressed}) => [
        styles.tool,
        vertical ? styles.toolVertical : styles.toolHorizontal,
        selected && styles.toolOn,
        pressed && styles.pressed,
      ]}
    >
      {tool.swatch?.kind === 'pen' ? (
        // A pen slot is just its color, as in note apps.
        <View
          style={[
            styles.dot,
            {backgroundColor: tool.swatch.color},
            selected && styles.dotOn,
          ]}
        />
      ) : tool.swatch?.kind === 'highlighter' ? (
        <View
          style={[
            styles.highlight,
            {
              backgroundColor: tool.swatch.color,
              opacity: HIGHLIGHTER_OPACITY + 0.35,
            },
          ]}
        />
      ) : tool.icon ? (
        <Icon name={tool.icon} size={22} color={color} />
      ) : (
        <AppText style={[styles.glyph, {color}]}>{tool.glyph}</AppText>
      )}
      {!tool.swatch && (tool.caption || (tool.icon && !tool.hideLabel)) ? (
        <AppText style={[styles.toolLabel, {color}]} numberOfLines={1}>
          {tool.caption ?? tool.label}
        </AppText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  anchor: {position: 'absolute'},
  // Each anchor is bounded on both ends so the bar can never be longer than the canvas.
  anchor_left: {left: EDGE_GAP, top: EDGE_GAP, bottom: EDGE_GAP},
  anchor_right: {right: EDGE_GAP, top: EDGE_GAP, bottom: EDGE_GAP},
  anchor_top: {
    left: EDGE_GAP,
    right: EDGE_GAP,
    top: 12,
    alignItems: 'center',
  },
  anchor_bottom: {
    left: EDGE_GAP,
    right: EDGE_GAP,
    bottom: 12,
    alignItems: 'center',
  },
  tools: {flexShrink: 1},
  toolsVertical: {alignItems: 'center', gap: 2},
  toolsHorizontal: {flexDirection: 'row', alignItems: 'center', gap: 2},
  bar: {
    backgroundColor: Colors.background,
    borderRadius: Radius.xl,
    alignItems: 'center',
    gap: 2,
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: {width: 0, height: 2},
    elevation: 4,
  },
  barVertical: {
    width: BAR_THICKNESS.vertical,
    maxHeight: '100%',
    paddingTop: 4,
    paddingBottom: 8,
  },
  barHorizontal: {
    flexDirection: 'row',
    height: BAR_THICKNESS.horizontal,
    maxWidth: '100%',
    paddingLeft: 4,
    paddingRight: 8,
  },
  barLifted: {
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: {width: 0, height: 10},
    elevation: 10,
  },
  gripVertical: {
    width: 56,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gripHorizontal: {
    width: 28,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rotate: {transform: [{rotate: '90deg'}]},
  tool: {
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  toolVertical: {width: 56, minHeight: 48},
  toolHorizontal: {width: 48, height: 50},
  toolOn: {backgroundColor: Colors.text},
  pressed: {opacity: 0.7},
  glyph: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '700',
    fontStyle: 'italic',
    fontFamily: 'Georgia',
  },
  toolLabel: {fontSize: 10, lineHeight: 13, fontWeight: '600'},
  dot: {width: 22, height: 22, borderRadius: 11},
  // A black pen stays visible on the black selected background.
  dotOn: {borderWidth: 2, borderColor: Colors.onPrimary},
  textButton: {
    height: 40,
    paddingHorizontal: 14,
    marginHorizontal: 2,
    borderRadius: 10,
    backgroundColor: Colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textButtonVertical: {
    width: 52,
    height: undefined,
    minHeight: 48,
    paddingHorizontal: 4,
    paddingVertical: 6,
    marginHorizontal: 0,
    marginVertical: 2,
  },
  textButtonLabel: {color: Colors.onPrimary, fontSize: 14, fontWeight: '700'},
  textSmall: {fontSize: 11, lineHeight: 14, textAlign: 'center'},
  highlight: {
    width: 26,
    height: 12,
    borderRadius: 3,
    transform: [{skewX: '-14deg'}],
  },
  panel: {position: 'absolute'},
  panel_left: {left: EDGE_GAP + BAR_THICKNESS.vertical + 8, top: EDGE_GAP},
  panel_right: {right: EDGE_GAP + BAR_THICKNESS.vertical + 8, top: EDGE_GAP},
  panel_top: {
    left: EDGE_GAP,
    right: EDGE_GAP,
    top: 12 + BAR_THICKNESS.horizontal + 8,
    alignItems: 'center',
  },
  panel_bottom: {
    left: EDGE_GAP,
    right: EDGE_GAP,
    bottom: 12 + BAR_THICKNESS.horizontal + 8,
    alignItems: 'center',
  },
  dividerH: {
    alignSelf: 'stretch',
    height: 1,
    marginVertical: 4,
    marginHorizontal: 6,
    backgroundColor: Colors.line,
  },
  dividerV: {
    alignSelf: 'stretch',
    width: 1,
    marginHorizontal: 4,
    marginVertical: 6,
    backgroundColor: Colors.line,
  },
  target: {
    position: 'absolute',
    borderRadius: Radius.xl,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#C8C8CC',
  },
  targetOn: {
    borderColor: Colors.text,
    backgroundColor: 'rgba(17,17,17,0.04)',
  },
  target_left: {left: EDGE_GAP, top: EDGE_GAP, bottom: EDGE_GAP, width: 64},
  target_right: {right: EDGE_GAP, top: EDGE_GAP, bottom: EDGE_GAP, width: 64},
  target_top: {left: EDGE_GAP, right: EDGE_GAP, top: 12, height: 60},
  target_bottom: {left: EDGE_GAP, right: EDGE_GAP, bottom: 12, height: 60},
});
