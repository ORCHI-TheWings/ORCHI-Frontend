import {openBrowserAsync} from 'expo-web-browser';
import {ActivityIndicator, StyleSheet, View} from 'react-native';

import type {Schemas} from '@/api/client';
import {Button} from '@/components/ui/button';
import {Dialog} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Colors, Spacing} from '@/constants/theme';
import {usePdfExport} from '@/hooks/use-pdf-export';
import {formatRelativeDay} from '@/lib/format';

/**
 * Confirm, make, and open a PDF of the version on screen (SHARE-003, SHARE-007).
 * TODO(needs confirmation: SHARE-007, DEC-10, api-spec PDF 출력 규칙): what the PDF contains
 * (shared instructions, excluded measures, personal notes) is decided by the server's
 * export; the dialog only says which version is exported.
 */
export function PdfExportDialog({
  visible,
  onClose,
  scoreTitle,
  version,
}: {
  visible: boolean;
  onClose: () => void;
  scoreTitle: string;
  version: Schemas['ScoreVersion'];
}) {
  const {state, start, reset} = usePdfExport(version.versionId);
  const close = () => {
    // A finished or failed export starts over next time; one in progress keeps going.
    if (state.phase === 'ready' || state.phase === 'failed') reset();
    onClose();
  };
  const busy = state.phase === 'requesting' || state.phase === 'making';

  const footer =
    state.phase === 'ready' ? (
      <>
        <Button label="닫기" onPress={close} />
        <Button
          label="PDF 열기"
          variant="primary"
          onPress={() => void openBrowserAsync(state.url)}
        />
      </>
    ) : (
      <>
        <Button label="취소" onPress={close} />
        <Button
          label={state.phase === 'failed' ? '다시 시도' : 'PDF 만들기'}
          variant="primary"
          loading={busy}
          disabled={busy}
          onPress={() => void start()}
        />
      </>
    );

  return (
    <Dialog
      visible={visible}
      title="PDF로 내보내기"
      onClose={close}
      footer={footer}
    >
      <AppText>
        {scoreTitle} · {formatRelativeDay(version.createdAt)} 버전
        {version.changeSummary ? ` (${version.changeSummary})` : ''}
      </AppText>
      <AppText variant="caption">
        지금 보고 있는 버전을 PDF로 만들어요. 같은 버전은 한 번 만든 파일을 다시
        내려받아요.
      </AppText>
      {busy ? (
        <View style={styles.row}>
          <ActivityIndicator color={Colors.textSecondary} />
          <AppText variant="caption">
            {state.phase === 'making' && state.job.status === 'RUNNING'
              ? 'PDF를 만드는 중이에요…'
              : '요청을 보내는 중이에요…'}
          </AppText>
        </View>
      ) : null}
      {state.phase === 'ready' ? (
        <AppText style={styles.done}>PDF가 준비됐어요.</AppText>
      ) : null}
      {state.phase === 'failed' ? (
        <AppText style={styles.error}>{state.message}</AppText>
      ) : null}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  row: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  done: {fontWeight: '700'},
  error: {fontWeight: '700', color: Colors.text},
});
