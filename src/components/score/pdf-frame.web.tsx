import {createElement} from 'react';
import {StyleSheet, View} from 'react-native';

import {Colors, Radius} from '@/constants/theme';

/** An uploaded PDF in the browser's own PDF viewer. */
export function PdfFrame({uri, height}: {uri: string; height: number}) {
  return (
    <View style={[styles.frame, {height}]}>
      {createElement('iframe', {
        src: uri,
        title: '원본 PDF',
        style: {border: 0, width: '100%', height: '100%'},
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignSelf: 'stretch',
    borderRadius: Radius.sm,
    overflow: 'hidden',
    backgroundColor: Colors.background,
  },
});
