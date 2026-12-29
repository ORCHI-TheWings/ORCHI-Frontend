import {Pressable, StyleSheet, View} from 'react-native';

import type {Schemas} from '@/api/client';

/** Where the "?" of an uncertain note is on its page, in screen pixels. */
export type UncertainSpot = {
  element: Schemas['MusicElement'];
  x: number;
  y: number;
};

/** Touch target around each "?", at least 44 pt. */
const TARGET = 44;

/**
 * Tap targets over the "?" marks of one page. It sits above the drawing layers, so a "?"
 * opens the check whatever tool is in use; everywhere else touches pass through.
 */
export function UncertainMarkLayer({
  spots,
  onPress,
}: {
  spots: UncertainSpot[];
  onPress: (spot: UncertainSpot) => void;
}) {
  if (spots.length === 0) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {spots.map(spot => (
        <Pressable
          key={spot.element.elementId}
          accessibilityRole="button"
          accessibilityLabel="인식이 불확실한 음표 확인"
          onPress={() => onPress(spot)}
          style={[
            styles.target,
            {left: spot.x - TARGET / 2, top: spot.y - TARGET / 2},
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  target: {
    position: 'absolute',
    width: TARGET,
    height: TARGET,
    borderRadius: TARGET / 2,
  },
});
