import {router} from 'expo-router';
import {useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  type LayoutRectangle,
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import {GestureDetector, usePanGesture} from 'react-native-gesture-handler';

import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {Button} from '@/components/ui/button';
import {
  ErrorText,
  Select,
  TextField,
  ToggleChip,
} from '@/components/ui/controls';
import {Icon} from '@/components/ui/icon';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Radius, Spacing} from '@/constants/theme';
import {loadMyGroups} from '@/data/group-tree';
import {listInstruments} from '@/data/scores';
import {type PickedFile, UPLOAD_LIMITS, UploadError} from '@/data/upload';
import {useAsync} from '@/hooks/use-async';
import {type UploadState, useScoreUpload} from '@/hooks/use-score-upload';
import {useTitleFromPage} from '@/hooks/use-title-from-page';
import {PickError, pickImages, pickPdf, takePhoto} from '@/lib/pick-files';

type Source = 'IMAGE' | 'PDF';
type PageItem = PickedFile & {key: string};
/** One part is one instrument and one desk number, e.g. flute + 1st. */
type PartDraft = {
  key: string;
  instrumentId: string | undefined;
  desk: string | undefined;
};

/** For an instrument with a single part (e.g. tuba): the name carries no number. */
const NO_DESK = 'none';

const DESK_OPTIONS = [
  ...['1st', '2nd', '3rd', '4th'].map(desk => ({value: desk, label: desk})),
  {value: NO_DESK, label: '해당 없음'},
];

async function loadUploadOptions(userId: string) {
  const [groups, instruments] = await Promise.all([
    loadMyGroups(userId),
    listInstruments(),
  ]);
  return {groups: groups.managed, instruments};
}

/** Score upload (N3, SCORE-001·004): a new score from photos or one PDF, with its parts. */
export default function ScoreUploadScreen() {
  const user = useCurrentUser();
  const options = useAsync(`upload-options|${user.userId}`, () =>
    loadUploadOptions(user.userId),
  );
  const goBack = () =>
    router.canGoBack() ? router.back() : router.navigate(Routes.scores);

  if (options.loading) {
    return (
      <>
        <ScreenHeader title="악보 올리기" onBack={goBack} />
        <LoadingView />
      </>
    );
  }
  if (options.error || !options.data) {
    return (
      <>
        <ScreenHeader title="악보 올리기" onBack={goBack} />
        <ErrorView
          message={errorMessage(options.error)}
          onRetry={options.reload}
        />
      </>
    );
  }
  if (options.data.groups.length === 0) {
    return (
      <>
        <ScreenHeader title="악보 올리기" onBack={goBack} />
        <EmptyView
          title="악보를 올릴 수 있는 그룹이 없어요"
          body="관리하는 그룹에만 악보를 올릴 수 있어요."
          action={
            <Button
              label="그룹으로 가기"
              onPress={() => router.navigate(Routes.groups)}
            />
          }
        />
      </>
    );
  }
  return <UploadForm {...options.data} onBack={goBack} />;
}

function UploadForm({
  groups,
  instruments,
  onBack,
}: Awaited<ReturnType<typeof loadUploadOptions>> & {onBack: () => void}) {
  const upload = useScoreUpload();
  const nextKey = useRef(0);
  const newKey = () => String((nextKey.current += 1));

  const [groupId, setGroupId] = useState(groups[0]?.group.groupId);
  const [title, setTitle] = useState('');
  const [source, setSource] = useState<Source>('IMAGE');
  const [pages, setPages] = useState<PageItem[]>([]);
  // 곡명 from the first photo (issue #42); a PDF is not read.
  const titleRead = useTitleFromPage({
    groupId,
    page: source === 'IMAGE' ? pages[0] : undefined,
    title,
    setTitle,
  });
  // Drag to reorder. Slot rectangles are kept by index (all thumbs share one
  // size). While dragging, the order stays put and thumbs are only shifted on
  // screen: moving a node mid-gesture would cancel the gesture on web.
  const slots = useRef<LayoutRectangle[]>([]);
  // Mirrors `drag` for the gesture callbacks, which may hold an older render.
  const dragRef = useRef<DragState | null>(null);
  const [drag, setDragState] = useState<DragState | null>(null);
  const setDrag = (next: DragState | null) => {
    dragRef.current = next;
    setDragState(next);
  };
  const [pickError, setPickError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [parts, setParts] = useState<PartDraft[]>(() => [
    {key: 'p0', instrumentId: undefined, desk: undefined},
  ]);

  const groupOptions = groups.map(node => ({
    value: node.group.groupId,
    label: [...node.path, node.group.name].join(' · '),
  }));
  const instrumentOptions = instruments.map(i => ({
    value: i.instrumentId,
    label: i.name,
  }));

  // A row counts once both are picked; an untouched row is ignored.
  const namedParts = parts.flatMap(p => {
    const instrument = instruments.find(i => i.instrumentId === p.instrumentId);
    return instrument && p.desk
      ? [
          {
            partName:
              p.desk === NO_DESK
                ? instrument.name
                : `${instrument.name} ${p.desk}`,
            instrumentId: instrument.instrumentId,
          },
        ]
      : [];
  });
  const halfPicked = parts.some(p => !p.instrumentId !== !p.desk);
  const duplicated =
    new Set(namedParts.map(p => p.partName)).size < namedParts.length;
  const missing = !groupId
    ? '올릴 그룹을 골라 주세요'
    : !title.trim()
      ? '곡명을 입력해 주세요'
      : pages.length === 0
        ? source === 'PDF'
          ? 'PDF를 골라 주세요'
          : '사진을 추가해 주세요'
        : halfPicked
          ? '파트마다 악기와 파트를 모두 골라 주세요'
          : namedParts.length === 0
            ? '파트를 하나 이상 골라 주세요'
            : duplicated
              ? '같은 파트가 두 번 들어 있어요'
              : null;

  const changeSource = (next: Source) => {
    if (next === source) return;
    // PDF and photos can't be mixed in one version (api-spec §5.9).
    setSource(next);
    setPages([]);
    setPickError(null);
  };

  const addFiles = async (pick: () => Promise<PickedFile[]>) => {
    setPickError(null);
    setPicking(true);
    try {
      const picked = await pick();
      setPages(prev =>
        source === 'PDF'
          ? picked.slice(0, 1).map(f => ({...f, key: newKey()}))
          : [...prev, ...picked.map(f => ({...f, key: newKey()}))].slice(
              0,
              UPLOAD_LIMITS.imageMaxCount,
            ),
      );
    } catch (error) {
      setPickError(
        error instanceof PickError
          ? error.message
          : '파일을 가져오지 못했어요. 다시 시도해 주세요.',
      );
    } finally {
      setPicking(false);
    }
  };
  const remaining = UPLOAD_LIMITS.imageMaxCount - pages.length;

  const movePage = (key: string, to: number) =>
    setPages(prev => {
      const from = prev.findIndex(p => p.key === key);
      if (from < 0 || to < 0 || to >= prev.length || to === from) return prev;
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });

  const startDrag = (key: string) => {
    const from = pages.findIndex(p => p.key === key);
    if (from < 0 || !slots.current[from]) return;
    setDrag({
      key,
      from,
      to: from,
      dx: 0,
      dy: 0,
      slots: slots.current.slice(0, pages.length),
    });
  };
  const moveDrag = (dx: number, dy: number) => {
    const current = dragRef.current;
    if (!current) return;
    const origin = current.slots[current.from];
    const x = origin.x + origin.width / 2 + dx;
    const y = origin.y + origin.height / 2 + dy;
    let to = current.from;
    let best = Infinity;
    current.slots.forEach((slot, i) => {
      const distance = Math.hypot(
        slot.x + slot.width / 2 - x,
        slot.y + slot.height / 2 - y,
      );
      if (distance < best) {
        best = distance;
        to = i;
      }
    });
    setDrag({...current, dx, dy, to});
  };
  const dropDrag = () => {
    const current = dragRef.current;
    if (current) movePage(current.key, current.to);
    setDrag(null);
  };

  const submit = () => {
    if (missing || !groupId) return;
    upload.start({
      groupId,
      title: title.trim(),
      fileType: source,
      files: pages,
      parts: namedParts,
    });
  };

  if (upload.state.phase !== 'idle') {
    return (
      <UploadProgress
        state={upload.state}
        title={title.trim()}
        firstPage={source === 'IMAGE' ? pages[0]?.uri : undefined}
        fileLabel={source === 'PDF' ? 'PDF' : `사진 ${pages.length}장`}
        fileCount={pages.length}
        partCount={namedParts.length}
        onRetry={upload.retry}
      />
    );
  }

  const fileNote =
    source === 'PDF'
      ? '1개 · 50MB · 30쪽까지'
      : pages.length > 1
        ? `사진 ${pages.length}장 · 길게 눌러 끌면 순서가 바뀌어요`
        : '최대 30장 · 장당 15MB';

  return (
    <View style={styles.flex}>
      <ScreenHeader title="악보 올리기" onBack={onBack} />
      <ScreenBody style={styles.body}>
        <Card title="올릴 그룹" note="관리하는 그룹만">
          <Select
            accessibilityLabel="올릴 그룹"
            options={groupOptions}
            value={groupId}
            onChange={setGroupId}
          />
        </Card>
        <Card title="곡명">
          <TextField
            accessibilityLabel="곡명"
            value={title}
            onChangeText={setTitle}
            maxLength={100}
          />
          {titleRead.reading ? (
            <View style={styles.titleNote}>
              <ActivityIndicator size="small" color={Colors.textMuted} />
              <AppText variant="caption">첫 장에서 곡명을 읽고 있어요</AppText>
            </View>
          ) : titleRead.fromPage ? (
            <AppText variant="caption" style={styles.titleNote}>
              악보에서 읽은 곡명이에요. 맞는지 확인해 주세요.
            </AppText>
          ) : null}
        </Card>

        <Card title="원본" note={fileNote}>
          <View style={styles.row} accessibilityRole="radiogroup">
            <ToggleChip
              accessibilityRole="radio"
              label="사진"
              selected={source === 'IMAGE'}
              onPress={() => changeSource('IMAGE')}
            />
            <ToggleChip
              accessibilityRole="radio"
              label="PDF"
              selected={source === 'PDF'}
              onPress={() => changeSource('PDF')}
            />
          </View>
          {source === 'IMAGE' ? (
            <View style={styles.pages}>
              {pages.map((page, index) => (
                <PageThumb
                  key={page.key}
                  page={page}
                  index={index}
                  count={pages.length}
                  pageNo={dragSlot(drag, index) + 1}
                  offset={dragOffset(drag, index)}
                  dragged={drag?.key === page.key}
                  onLayout={layout => {
                    slots.current[index] = layout;
                  }}
                  onDragStart={() => startDrag(page.key)}
                  onDragMove={moveDrag}
                  onDragEnd={dropDrag}
                  onMove={to => movePage(page.key, to)}
                  onRemove={() =>
                    setPages(prev => prev.filter(p => p.key !== page.key))
                  }
                />
              ))}
              {remaining > 0 ? (
                <View style={styles.addColumn}>
                  <AddTile
                    icon="plus"
                    label="사진 추가"
                    busy={picking}
                    onPress={() => void addFiles(() => pickImages(remaining))}
                  />
                  {Platform.OS !== 'web' ? (
                    <Button
                      label="카메라"
                      size="sm"
                      disabled={picking}
                      onPress={() =>
                        void addFiles(async () => {
                          const photo = await takePhoto(pages.length);
                          return photo ? [photo] : [];
                        })
                      }
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : pages[0] ? (
            <View style={styles.pdfRow}>
              <Icon name="file" size={28} />
              <View style={styles.pdfText}>
                <AppText style={styles.bold} numberOfLines={1}>
                  {pages[0].name}
                </AppText>
                <AppText variant="caption">
                  {formatBytes(pages[0].byteSize)}
                </AppText>
              </View>
              <Button
                label="바꾸기"
                size="sm"
                disabled={picking}
                onPress={() =>
                  void addFiles(async () => {
                    const pdf = await pickPdf();
                    return pdf ? [pdf] : [];
                  })
                }
              />
            </View>
          ) : (
            <AddTile
              icon="file"
              label="PDF 고르기"
              wide
              busy={picking}
              onPress={() =>
                void addFiles(async () => {
                  const pdf = await pickPdf();
                  return pdf ? [pdf] : [];
                })
              }
            />
          )}
          <ErrorText message={pickError} />
        </Card>

        <Card
          title="파트"
          note={namedParts.length ? `${namedParts.length}개` : undefined}
        >
          {parts.map((part, index) => (
            <View
              key={part.key}
              style={[styles.partRow, index > 0 && styles.partDivider]}
            >
              <Select
                accessibilityLabel={`파트 ${index + 1} 악기`}
                placeholder="악기"
                options={instrumentOptions}
                value={part.instrumentId}
                onChange={instrumentId =>
                  setParts(prev =>
                    prev.map(p =>
                      p.key === part.key ? {...p, instrumentId} : p,
                    ),
                  )
                }
                style={styles.partInstrument}
              />
              <Select
                accessibilityLabel={`파트 ${index + 1} 번호`}
                placeholder="파트"
                options={DESK_OPTIONS}
                value={part.desk}
                onChange={desk =>
                  setParts(prev =>
                    prev.map(p => (p.key === part.key ? {...p, desk} : p)),
                  )
                }
                style={styles.partDesk}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`파트 ${index + 1} 빼기`}
                disabled={parts.length === 1}
                onPress={() =>
                  setParts(prev => prev.filter(p => p.key !== part.key))
                }
                style={({pressed}) => [
                  styles.iconButton,
                  parts.length === 1 && styles.dim,
                  pressed && styles.pressed,
                ]}
              >
                <Icon name="trash" />
              </Pressable>
            </View>
          ))}
          <View style={styles.row}>
            <Button
              label="+ 파트 추가"
              size="sm"
              onPress={() =>
                setParts(prev => [
                  ...prev,
                  {key: newKey(), instrumentId: undefined, desk: undefined},
                ])
              }
            />
          </View>
        </Card>
      </ScreenBody>

      <View style={styles.footer}>
        <View style={styles.footerInner}>
          <View style={styles.summary}>
            <AppText style={styles.summaryTitle} numberOfLines={1}>
              {[
                title.trim() || '새 악보',
                pages.length
                  ? source === 'PDF'
                    ? 'PDF'
                    : `사진 ${pages.length}장`
                  : null,
                namedParts.length ? `파트 ${namedParts.length}개` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
            {upload.state.formError ? (
              <ErrorText message={errorMessage(upload.state.formError)} />
            ) : missing ? (
              <AppText variant="caption">{missing}</AppText>
            ) : null}
          </View>
          <Button
            label="올리기"
            variant="primary"
            size="lg"
            disabled={missing !== null}
            onPress={submit}
            style={styles.submit}
          />
        </View>
      </View>
    </View>
  );
}

type DragState = {
  key: string;
  from: number;
  to: number;
  dx: number;
  dy: number;
  slots: LayoutRectangle[];
};

/** The slot thumb `index` would land in if the drag ended now. */
function dragSlot(drag: DragState | null, index: number): number {
  if (!drag) return index;
  if (index === drag.from) return drag.to;
  if (drag.from < drag.to && index > drag.from && index <= drag.to)
    return index - 1;
  if (drag.to < drag.from && index >= drag.to && index < drag.from)
    return index + 1;
  return index;
}

/** Where thumb `index` is drawn relative to its own slot during a drag. */
function dragOffset(
  drag: DragState | null,
  index: number,
): {x: number; y: number} | null {
  if (!drag) return null;
  if (index === drag.from) return {x: drag.dx, y: drag.dy};
  const shown = dragSlot(drag, index);
  const at = drag.slots[index];
  const target = drag.slots[shown];
  if (shown === index || !at || !target) return null;
  return {x: target.x - at.x, y: target.y - at.y};
}

function PageThumb({
  page,
  index,
  count,
  pageNo,
  offset,
  dragged,
  onLayout,
  onDragStart,
  onDragMove,
  onDragEnd,
  onMove,
  onRemove,
}: {
  page: PageItem;
  index: number;
  count: number;
  /** Page number shown under the thumb; follows the drag preview. */
  pageNo: number;
  /** Where the dragged thumb sits relative to its slot; null when at rest. */
  offset: {x: number; y: number} | null;
  dragged: boolean;
  onLayout: (layout: LayoutRectangle) => void;
  onDragStart: () => void;
  onDragMove: (dx: number, dy: number) => void;
  onDragEnd: () => void;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  // The gesture reads the latest props through a ref, so a re-render during
  // the drag doesn't hand it stale callbacks.
  const handlers = useRef({onDragStart, onDragMove, onDragEnd});
  useEffect(() => {
    handlers.current = {onDragStart, onDragMove, onDragEnd};
  });
  const pan = usePanGesture({
    runOnJS: true,
    // A long press first, so a plain swipe still scrolls the form.
    activateAfterLongPress: 250,
    onActivate: () => handlers.current.onDragStart(),
    onUpdate: event =>
      handlers.current.onDragMove(event.translationX, event.translationY),
    onDeactivate: () => handlers.current.onDragEnd(),
  });

  return (
    <View
      onLayout={event => onLayout(event.nativeEvent.layout)}
      style={[
        styles.thumbColumn,
        offset && {
          transform: [{translateX: offset.x}, {translateY: offset.y}],
        },
        dragged && styles.thumbColumnDragged,
      ]}
    >
      <View style={styles.thumbFrame}>
        <GestureDetector gesture={pan}>
          <View
            accessible
            accessibilityLabel={`${index + 1}쪽`}
            accessibilityHint="길게 눌러 끌면 순서가 바뀌어요"
            accessibilityActions={[
              {name: 'forward', label: '앞으로 옮기기'},
              {name: 'backward', label: '뒤로 옮기기'},
            ]}
            onAccessibilityAction={event => {
              if (event.nativeEvent.actionName === 'forward' && index > 0)
                onMove(index - 1);
              if (
                event.nativeEvent.actionName === 'backward' &&
                index < count - 1
              )
                onMove(index + 1);
            }}
            style={[styles.thumb, dragged && styles.thumbDragged]}
          >
            <Image
              source={{uri: page.uri}}
              style={styles.thumbImage}
              resizeMode="cover"
            />
          </View>
        </GestureDetector>
        {dragged ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${index + 1}쪽 빼기`}
            onPress={onRemove}
            hitSlop={6}
            style={styles.removeBadge}
          >
            <View style={styles.removeDot}>
              <Icon
                name="close"
                size={14}
                strokeWidth={2.4}
                color={Colors.onPrimary}
              />
            </View>
          </Pressable>
        )}
      </View>
      <AppText style={styles.pageNo}>{pageNo}쪽</AppText>
    </View>
  );
}

function AddTile({
  icon,
  label,
  busy,
  wide,
  onPress,
}: {
  icon: 'plus' | 'file';
  label: string;
  busy: boolean;
  wide?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy}
      onPress={onPress}
      style={({pressed}) => [
        styles.addTile,
        wide && styles.addTileWide,
        pressed && styles.pressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={Colors.text} />
      ) : (
        <>
          <Icon name={icon} color={Colors.textSecondary} />
          <AppText style={styles.addLabel}>{label}</AppText>
        </>
      )}
    </Pressable>
  );
}

type StepState = 'done' | 'now' | 'failed' | 'todo';

function UploadProgress({
  state,
  title,
  firstPage,
  fileLabel,
  fileCount,
  partCount,
  onRetry,
}: {
  state: UploadState;
  title: string;
  firstPage: string | undefined;
  fileLabel: string;
  fileCount: number;
  partCount: number;
  onRetry: () => void;
}) {
  const order = ['score', 'parts', 'files', 'recognize'] as const;
  const current = order.indexOf(state.step);
  const finished = state.phase === 'done';
  const stepState = (index: number): StepState => {
    if (finished || index < current) return 'done';
    if (index > current) return 'todo';
    if (state.phase === 'failed' || state.phase === 'recognitionFailed')
      return 'failed';
    return 'now';
  };
  const uploading = state.phase === 'running' || state.phase === 'failed';
  const scoreId = state.scoreId;

  const failure =
    state.phase === 'failed'
      ? state.error instanceof UploadError
        ? '원본을 올리지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.'
        : errorMessage(state.error, {
            byCode: {
              UPLOAD_MISMATCH:
                '올린 파일이 확인되지 않았어요. 다시 시도해 주세요.',
              UNKNOWN_UPLOAD:
                '올린 파일이 확인되지 않았어요. 다시 시도해 주세요.',
            },
          })
      : null;

  return (
    <View style={styles.flex}>
      <ScreenHeader
        title="악보 올리기"
        onBack={uploading ? undefined : () => router.replace(Routes.scores)}
      />
      <ScreenBody style={styles.progressBody}>
        <View style={styles.progressHead}>
          <View style={styles.progressThumb}>
            {firstPage ? (
              <Image source={{uri: firstPage}} style={styles.thumbImage} />
            ) : (
              <Icon name="file" size={28} color={Colors.textSecondary} />
            )}
          </View>
          <View style={styles.flexShrink}>
            <AppText style={styles.progressTitle} numberOfLines={1}>
              {title}
            </AppText>
            <AppText variant="caption">
              {[fileLabel, `파트 ${partCount}개`].join(' · ')}
            </AppText>
          </View>
        </View>

        <ProgressRow label="악보 만들기" state={stepState(0)} />
        <ProgressRow
          label="파트 등록"
          state={stepState(1)}
          detail={`${state.partsDone}/${partCount}`}
        />
        <ProgressRow
          label="원본 올리기"
          state={stepState(2)}
          detail={
            fileCount > 1 ? `${state.filesDone}/${fileCount}장` : undefined
          }
        />
        {stepState(2) === 'now' && fileCount > 0 ? (
          <View style={styles.barTrack}>
            <View
              style={[
                styles.barFill,
                {width: `${(state.filesDone / fileCount) * 100}%`},
              ]}
            />
          </View>
        ) : null}
        <ProgressRow
          label="악보 읽기"
          state={stepState(3)}
          detail={
            state.phase === 'recognizing'
              ? '몇 분 걸려요'
              : state.phase === 'recognitionFailed'
                ? '읽지 못했어요'
                : undefined
          }
        />

        {failure ? <ErrorText message={failure} /> : null}
        {state.phase === 'recognitionFailed' ? (
          // TODO(needs confirmation: api-spec §5.10, flow-04-recognition): re-recognition is
          // not allowed and what the user does after a failed recognition is not decided.
          <ErrorText message="악보를 읽지 못했어요. 원본이 선명한지 확인하고 새로 올려 주세요." />
        ) : null}

        <View style={styles.progressActions}>
          {state.phase === 'failed' ? (
            <Button
              label="다시 시도"
              variant="primary"
              size="lg"
              onPress={onRetry}
              style={styles.flex}
            />
          ) : (
            <>
              <Button
                label="목록으로"
                size="lg"
                disabled={uploading}
                onPress={() => router.replace(Routes.scores)}
                style={styles.flex}
              />
              <Button
                label="편집기에서 확인"
                variant="primary"
                size="lg"
                disabled={!finished || !scoreId}
                onPress={() =>
                  scoreId && router.replace(Routes.scoreEditor(scoreId))
                }
                style={styles.flex}
              />
            </>
          )}
        </View>
        {state.phase === 'recognizing' ? (
          <AppText variant="caption" style={styles.center}>
            화면을 나가도 악보 읽기는 계속돼요
          </AppText>
        ) : null}
        {state.phase === 'running' ? (
          <AppText variant="caption" style={styles.center}>
            원본을 다 올릴 때까지 화면을 닫지 마세요
          </AppText>
        ) : null}
      </ScreenBody>
    </View>
  );
}

function ProgressRow({
  label,
  state,
  detail,
}: {
  label: string;
  state: StepState;
  detail?: string;
}) {
  return (
    <View style={styles.progressRow}>
      {state === 'done' ? (
        <View style={[styles.mark, styles.markDone]}>
          <Icon
            name="check"
            size={14}
            strokeWidth={2.6}
            color={Colors.onPrimary}
          />
        </View>
      ) : state === 'now' ? (
        <View style={styles.mark}>
          <ActivityIndicator color={Colors.text} />
        </View>
      ) : state === 'failed' ? (
        <View style={[styles.mark, styles.markFailed]}>
          <Icon
            name="close"
            size={14}
            strokeWidth={2.6}
            color={Colors.onPrimary}
          />
        </View>
      ) : (
        <View style={[styles.mark, styles.markTodo]} />
      )}
      <AppText
        style={[
          styles.progressLabel,
          state === 'now' && styles.bold,
          state === 'todo' && styles.todoText,
        ]}
      >
        {label}
      </AppText>
      {detail ? (
        <AppText style={styles.progressDetail}>{detail}</AppText>
      ) : null}
    </View>
  );
}

function Card({
  title,
  note,
  style,
  children,
}: {
  title: string;
  note?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.card, style]}>
      <View style={styles.cardHeader}>
        <AppText style={styles.cardTitle}>{title}</AppText>
        {note ? <AppText variant="caption">{note}</AppText> : null}
      </View>
      {children}
    </View>
  );
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
  return `${Math.max(1, Math.round(bytes / 1024))}KB`;
}

const THUMB_W = 104;
const THUMB_H = 136;

const styles = StyleSheet.create({
  titleNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  flex: {flex: 1},
  flexShrink: {flexShrink: 1, minWidth: 0, gap: 4},
  body: {gap: Spacing.md},
  bold: {fontWeight: '700'},
  center: {textAlign: 'center'},
  dim: {opacity: 0.3},
  pressed: {opacity: 0.7},
  row: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm},
  card: {
    borderWidth: 1.5,
    borderColor: Colors.line,
    borderRadius: Radius.xl,
    paddingVertical: 18,
    paddingHorizontal: 20,
    gap: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  cardTitle: {fontSize: 15, lineHeight: 20, fontWeight: '700'},
  pages: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md},
  thumbColumn: {width: THUMB_W, alignItems: 'center', gap: 6},
  thumb: {
    width: THUMB_W,
    height: THUMB_H,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.sidebar,
    overflow: 'hidden',
  },
  thumbFrame: {width: THUMB_W, height: THUMB_H},
  thumbColumnDragged: {zIndex: 10},
  thumbDragged: {
    borderWidth: 2.5,
    borderColor: Colors.text,
    opacity: 0.92,
    transform: [{scale: 1.05}],
  },
  thumbImage: {width: '100%', height: '100%'},
  // The dark dot stays small; the pressable area around it is 44 (#39).
  removeBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(17,17,17,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageNo: {
    fontSize: 13,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  addColumn: {width: THUMB_W, gap: Spacing.sm},
  addTile: {
    width: THUMB_W,
    height: THUMB_H,
    borderRadius: 8,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#C4C4CA',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addTileWide: {width: '100%', height: 96},
  addLabel: {fontSize: 13, fontWeight: '600', color: Colors.textSecondary},
  pdfRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: Colors.fieldFill,
  },
  pdfText: {flex: 1, minWidth: 0},
  partRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  partDivider: {
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    paddingTop: 14,
  },
  partInstrument: {flex: 1.6},
  partDesk: {flex: 1},
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    paddingHorizontal: Spacing.xl,
    paddingTop: 14,
    paddingBottom: Spacing.lg,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    backgroundColor: Colors.background,
  },
  footerInner: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
  },
  summary: {flex: 1, minWidth: 0, gap: 2},
  summaryTitle: {fontSize: 15, lineHeight: 20, fontWeight: '700'},
  submit: {width: 200},
  progressBody: {maxWidth: 560, width: '100%', alignSelf: 'center', gap: 0},
  progressHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.xl,
  },
  progressThumb: {
    width: 64,
    height: 82,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.sidebar,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTitle: {fontSize: 22, lineHeight: 30, fontWeight: '700'},
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  mark: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markDone: {backgroundColor: Colors.text},
  markFailed: {backgroundColor: Colors.danger},
  markTodo: {borderWidth: 1.5, borderColor: Colors.line},
  progressLabel: {flex: 1, fontSize: 16, lineHeight: 22},
  todoText: {color: Colors.textSecondary},
  progressDetail: {
    fontSize: 13,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.fieldFill,
    marginLeft: 40,
    marginTop: Spacing.sm,
    marginBottom: Spacing.sm,
    overflow: 'hidden',
  },
  barFill: {height: 8, borderRadius: 4, backgroundColor: Colors.text},
  progressActions: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.sm,
  },
});
