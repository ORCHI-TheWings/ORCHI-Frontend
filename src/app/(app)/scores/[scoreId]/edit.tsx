import {router, useLocalSearchParams} from 'expo-router';
import {SymbolView, type SFSymbol} from 'expo-symbols';
import {useMemo, useState} from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {PropertyPanel, type Purpose} from '@/components/editor/property-panel';
import {PublishDialog} from '@/components/editor/publish-dialog';
import {StrokeLayer, strokeNear} from '@/components/editor/stroke-layer';
import {layoutScore, ScorePage, tempoText} from '@/components/score/score-page';
import {Button} from '@/components/ui/button';
import {Chip, ErrorText, Select} from '@/components/ui/controls';
import {ErrorView, LoadingView} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Spacing, WIDE_LAYOUT_MIN_WIDTH} from '@/constants/theme';
import {
  createDraft,
  groupMemberCount,
  listAnnotations,
  updateChangeSummary,
} from '@/data/editor';
import {groupNameOf} from '@/data/home';
import {
  getActiveVersion,
  getScore,
  listScoreParts,
  loadPartNotation,
} from '@/data/scores';
import {useAsync} from '@/hooks/use-async';
import {useDraftEditor} from '@/hooks/use-draft-editor';
import {
  readMemo,
  readStroke,
  readSymbol,
  strokeBody,
  type Stroke,
  type StrokeTool,
} from '@/score/annotations';
import {SYMBOL_LABELS, symbolOf, type DynamicSymbol} from '@/score/notation';

type Tool =
  'pen' | 'highlighter' | 'eraser' | 'text' | DynamicSymbol | 'deleteMeasure';

const TOOLS: {tool: Tool; label: string; icon?: SFSymbol; glyph: string}[] = [
  {tool: 'pen', label: '펜', icon: 'pencil', glyph: '✎'},
  {tool: 'highlighter', label: '형광펜', icon: 'highlighter', glyph: '▮'},
  {tool: 'eraser', label: '지우개', icon: 'eraser', glyph: '⌫'},
  {tool: 'text', label: '텍스트', icon: 'textformat', glyph: 'T'},
  {tool: 'p', label: 'p', glyph: 'p'},
  {tool: 'f', label: 'f', glyph: 'f'},
  {tool: 'crescendo', label: '크레센도', glyph: '<'},
  {tool: 'decrescendo', label: '데크레센도', glyph: '>'},
  {tool: 'accent', label: '악센트', glyph: '>'},
  {tool: 'staccato', label: '스타카토', glyph: '•'},
  {tool: 'deleteMeasure', label: '마디 삭제', icon: 'trash', glyph: '⌧'},
];

async function loadEditor(scoreId: string) {
  const [score, active, parts] = await Promise.all([
    getScore(scoreId),
    getActiveVersion(scoreId),
    listScoreParts(scoreId),
  ]);
  const [draft, groupName, memberCount] = await Promise.all([
    createDraft(scoreId, active.versionId),
    groupNameOf(score.groupId).catch(() => '그룹'),
    groupMemberCount(score.groupId).catch(() => null),
  ]);
  const annotations = await listAnnotations(draft.versionId);
  return {score, parts, draft, groupName, memberCount, annotations};
}

export default function ScoreEditorScreen() {
  const {scoreId} = useLocalSearchParams<{scoreId: string}>();
  const base = useAsync(scoreId ? `editor|${scoreId}` : null, () =>
    loadEditor(scoreId ?? ''),
  );
  const [partId, setPartId] = useState<string | undefined>();
  const selectedPartId = partId ?? base.data?.parts[0]?.scorePartId;
  const notation = useAsync(
    base.data && selectedPartId
      ? `editor-notation|${base.data.draft.versionId}|${selectedPartId}`
      : null,
    () =>
      loadPartNotation(base.data?.draft.versionId ?? '', selectedPartId ?? ''),
  );

  if (base.loading || (base.data && notation.loading)) return <LoadingView />;
  if (
    base.error ||
    notation.error ||
    !base.data ||
    !notation.data ||
    !selectedPartId
  ) {
    return (
      <ErrorView
        message={errorMessage(base.error ?? notation.error)}
        onRetry={() => {
          base.reload();
          notation.reload();
        }}
      />
    );
  }
  return (
    <Editor
      key={`${base.data.draft.versionId}|${selectedPartId}`}
      {...base.data}
      partId={selectedPartId}
      onPartChange={setPartId}
      measures={notation.data.measures}
      elements={notation.data.elements}
    />
  );
}

function Editor({
  score,
  parts,
  draft,
  groupName,
  memberCount,
  annotations: initialAnnotations,
  partId,
  onPartChange,
  measures: initialMeasures,
  elements: initialElements,
}: Awaited<ReturnType<typeof loadEditor>> & {
  partId: string;
  onPartChange: (id: string) => void;
  measures: Schemas['Measure'][];
  elements: Schemas['MusicElement'][];
}) {
  const editor = useDraftEditor({
    versionId: draft.versionId,
    measures: initialMeasures,
    elements: initialElements,
    annotations: initialAnnotations,
  });
  const [tool, setTool] = useState<Tool | null>('pen');
  const [showNotes, setShowNotes] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [pageHeights, setPageHeights] = useState<Record<number, number>>({});
  const [changesOpen, setChangesOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const part = parts.find(p => p.scorePartId === partId);
  const measureById = useMemo(
    () => new Map(editor.measures.map(m => [m.measureId, m])),
    [editor.measures],
  );
  const layout = useMemo(
    () =>
      layoutScore(editor.measures, editor.elements, {
        perSystem: containerWidth >= WIDE_LAYOUT_MIN_WIDTH - 120 ? 4 : 2,
        systemsPerPage: 8,
      }),
    [editor.measures, editor.elements, containerWidth],
  );

  // Marks drawn on the staff: evaluation symbols (elements) always, the rest when shown.
  const marks = useMemo(() => {
    const result: Record<string, {symbols: DynamicSymbol[]; memos: string[]}> =
      {};
    const entry = (measureId: string) =>
      (result[measureId] ??= {symbols: [], memos: []});
    for (const element of editor.elements) {
      const symbol = symbolOf(element);
      if (symbol) entry(element.measureId).symbols.push(symbol);
    }
    if (showNotes) {
      for (const annotation of editor.annotations) {
        if (!annotation.measureId) continue;
        const symbol = readSymbol(annotation);
        if (symbol) entry(annotation.measureId).symbols.push(symbol);
        const memo = readMemo(annotation);
        if (memo) entry(annotation.measureId).memos.push(memo);
      }
    }
    return result;
  }, [editor.elements, editor.annotations, showNotes]);

  const strokes = useMemo(
    () =>
      editor.annotations.map(readStroke).filter((s): s is Stroke => s !== null),
    [editor.annotations],
  );

  const pageWidth = Math.min(
    Math.max(containerWidth - Spacing.xl * 2, 280),
    760,
  );
  const drawTool: StrokeTool | null =
    tool === 'pen' || tool === 'highlighter' ? tool : null;
  const symbolTool: DynamicSymbol | null =
    tool && tool in SYMBOL_LABELS ? (tool as DynamicSymbol) : null;

  const onMeasurePress = (
    pageIndex: number,
    measureId: string,
    location: {x: number; y: number},
  ) => {
    const measure = measureById.get(measureId);
    if (!measure) return;
    if (tool === 'deleteMeasure') {
      editor.setExcluded(
        measure.isExcluded
          ? `${measure.displayNumber}마디 복원`
          : `${measure.displayNumber}마디 삭제`,
        measureId,
        !measure.isExcluded,
      );
      return;
    }
    if (tool === 'eraser') {
      const stroke = strokeNear(
        strokes.filter(s => s.page === pageIndex),
        location.x,
        location.y,
        pageWidth,
      );
      if (stroke) {
        editor.removeMany('필기 지우기', {
          annotations: [stroke.annotation],
          elements: [],
        });
        return;
      }
      const notes = editor.annotations.filter(a => a.measureId === measureId);
      const userSymbols = editor.elements.filter(
        e =>
          e.measureId === measureId &&
          e.elementType === 'SYMBOL' &&
          e.recognitionStatus === 'USER_ADDED',
      );
      if (notes.length + userSymbols.length > 0) {
        editor.removeMany(`${measure.displayNumber}마디 지시 지우기`, {
          annotations: notes,
          elements: userSymbols,
        });
      }
      return;
    }
    if (tool === 'text' || symbolTool) setSelected(measureId);
  };

  const applyProperty = ({purpose, text}: {purpose: Purpose; text: string}) => {
    const measure = selected ? measureById.get(selected) : undefined;
    if (!measure) return;
    const where = `${measure.displayNumber}마디`;
    if (tool === 'text') {
      editor.addAnnotation(`${where} 메모 추가`, {
        measureId: measure.measureId,
        sourcePosition: {},
        annotationType: 'MEMO',
        contentPayload: {text},
        visibility: 'SHARED',
      });
    } else if (symbolTool) {
      const label = `${where} ${SYMBOL_LABELS[symbolTool]} 추가`;
      if (purpose === 'evaluation') {
        // TODO(needs confirmation: api-spec §5.12): beat position/duration of a symbol is
        // not specified; the whole measure is used.
        editor.addElement(label, measure.measureId, {
          elementType: 'SYMBOL',
          beatOffset: 0,
          duration: 4,
          valuePayload: {symbol: symbolTool},
          sourcePosition: {},
        });
      } else {
        editor.addAnnotation(label, {
          measureId: measure.measureId,
          sourcePosition: {},
          annotationType: 'SYMBOL',
          contentPayload: {symbol: symbolTool},
          visibility: 'SHARED',
        });
      }
    }
    setSelected(null);
  };

  const saveDraft = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      // Every change is already saved by its own call; this stores the change list.
      await updateChangeSummary(draft.versionId, editor.changes.join('\n'));
      const now = new Date();
      setSavedAt(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      );
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const selectedMeasure = selected ? measureById.get(selected) : undefined;

  return (
    <View style={styles.root}>
      <View style={styles.toolbar}>
        <View style={styles.toolbarRow}>
          <ToolButton
            label="뒤로"
            glyph="←"
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.navigate(Routes.scores)
            }
          />
          <ToolButton
            label="실행 취소"
            glyph="↶"
            onPress={editor.undo}
            disabled={!editor.canUndo || editor.busy}
          />
          <ToolButton
            label="다시 실행"
            glyph="↷"
            onPress={editor.redo}
            disabled={!editor.canRedo || editor.busy}
          />
          <View style={styles.titleBox}>
            <AppText variant="bodyBold" numberOfLines={1}>
              {score.title} · {part?.partName}
            </AppText>
            <Select
              options={parts.map(p => ({
                value: p.scorePartId,
                label: p.partName,
              }))}
              value={partId}
              onChange={onPartChange}
              style={styles.partSelect}
            />
          </View>
          {/* Decision #2: no version numbers. */}
          <Chip label="편집 초안" />
          <Button
            label={savedAt ? `초안 저장됨 ${savedAt}` : '초안 저장'}
            size="sm"
            onPress={saveDraft}
            loading={saving}
          />
          <Button
            label="배포"
            size="sm"
            variant="primary"
            onPress={() => setPublishOpen(true)}
          />
          <View style={styles.switchRow}>
            <AppText variant="label">필기 표시</AppText>
            <Switch
              value={showNotes}
              onValueChange={setShowNotes}
              trackColor={{true: Colors.primary}}
              accessibilityLabel="필기 표시"
            />
          </View>
        </View>
        <ScrollView horizontal contentContainerStyle={styles.toolbarRow}>
          {TOOLS.map(item => (
            <ToolButton
              key={item.tool}
              label={item.label}
              glyph={item.glyph}
              icon={item.icon}
              selected={tool === item.tool}
              onPress={() => {
                setTool(tool === item.tool ? null : item.tool);
                setSelected(null);
              }}
            />
          ))}
        </ScrollView>
      </View>

      <View style={styles.flex}>
        <ScrollView
          style={styles.canvas}
          contentContainerStyle={styles.canvasContent}
          scrollEnabled={drawTool === null}
          onLayout={(event: LayoutChangeEvent) =>
            setContainerWidth(event.nativeEvent.layout.width)
          }
        >
          {containerWidth > 0
            ? layout.pages.map((systems, pageIndex) => (
                <View
                  key={systems[0]?.[0]?.measure.measureId ?? pageIndex}
                  onLayout={(event: LayoutChangeEvent) => {
                    const height = event.nativeEvent.layout.height;
                    setPageHeights(prev =>
                      prev[pageIndex] === height
                        ? prev
                        : {...prev, [pageIndex]: height},
                    );
                  }}
                >
                  <ScorePage
                    title={score.title}
                    partName={part?.partName ?? ''}
                    tempo={pageIndex === 0 ? tempoText(editor.elements) : null}
                    systems={systems}
                    width={pageWidth}
                    gap={containerWidth >= WIDE_LAYOUT_MIN_WIDTH - 120 ? 7 : 5}
                    pageNumber={pageIndex + 1}
                    marks={marks}
                    selectedMeasureId={selected}
                    onMeasurePress={(measureId, location) =>
                      onMeasurePress(pageIndex, measureId, location)
                    }
                  />
                  {showNotes && pageHeights[pageIndex] ? (
                    <StrokeLayer
                      width={pageWidth}
                      height={pageHeights[pageIndex]}
                      strokes={strokes.filter(s => s.page === pageIndex)}
                      drawTool={drawTool}
                      onStrokeEnd={(points, strokeTool) =>
                        editor.addAnnotation(
                          strokeTool === 'pen'
                            ? '펜 필기 추가'
                            : '형광펜 표시 추가',
                          strokeBody(pageIndex, points, strokeTool),
                        )
                      }
                    />
                  ) : null}
                </View>
              ))
            : null}
        </ScrollView>

        {selectedMeasure && (tool === 'text' || symbolTool) ? (
          <View style={styles.panelHost}>
            <PropertyPanel
              key={`${selectedMeasure.measureId}-${tool}`}
              measureNumber={selectedMeasure.displayNumber}
              symbol={symbolTool}
              onApply={applyProperty}
              onClose={() => setSelected(null)}
              busy={editor.busy}
            />
          </View>
        ) : null}
      </View>

      <View style={styles.footer}>
        <ErrorText message={editor.error ?? saveError} />
        {!showNotes && drawTool ? (
          <AppText variant="caption">필기 표시를 켜야 그릴 수 있어요.</AppText>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{expanded: changesOpen}}
          onPress={() => setChangesOpen(!changesOpen)}
        >
          <AppText>
            이번 초안 변경사항 {editor.changes.length}건{' '}
            {changesOpen ? '▼' : '▲'}
          </AppText>
        </Pressable>
        {changesOpen
          ? editor.changes.map((change, i) => (
              <AppText key={`${change}-${i}`} variant="caption">
                • {change}
              </AppText>
            ))
          : null}
      </View>

      {publishOpen ? (
        <PublishDialog
          visible
          onClose={() => setPublishOpen(false)}
          versionId={draft.versionId}
          groupId={score.groupId}
          groupName={groupName}
          memberCount={memberCount}
          changes={editor.changes}
          onPublished={() => {
            setPublishOpen(false);
            router.replace(Routes.scores);
          }}
        />
      ) : null}
    </View>
  );
}

function ToolButton({
  label,
  glyph,
  icon,
  selected = false,
  disabled = false,
  onPress,
}: {
  label: string;
  glyph: string;
  icon?: SFSymbol;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const fallback = <AppText style={styles.glyph}>{glyph}</AppText>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{selected, disabled}}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.tool,
        selected && styles.toolSelected,
        disabled && styles.toolDisabled,
      ]}
    >
      {icon ? (
        <SymbolView
          name={icon}
          size={18}
          tintColor={Colors.text}
          fallback={fallback}
        />
      ) : (
        fallback
      )}
      <AppText style={styles.toolLabel} numberOfLines={1}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: Colors.background},
  flex: {flex: 1},
  toolbar: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  titleBox: {
    flexGrow: 1,
    flexShrink: 1,
    alignItems: 'center',
    gap: 4,
    minWidth: 160,
  },
  partSelect: {minHeight: 30, minWidth: 140},
  switchRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.xs},
  tool: {
    width: 56,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 4,
    backgroundColor: Colors.background,
    gap: 2,
  },
  toolSelected: {
    backgroundColor: Colors.surfaceStrong,
    borderColor: Colors.borderStrong,
  },
  toolDisabled: {opacity: 0.4},
  glyph: {fontSize: 16, lineHeight: 20, fontWeight: '700'},
  toolLabel: {fontSize: 10, color: Colors.textMuted},
  canvas: {flex: 1, backgroundColor: Colors.surface},
  canvasContent: {padding: Spacing.xl, gap: Spacing.xl, alignItems: 'center'},
  panelHost: {position: 'absolute', top: Spacing.lg, right: Spacing.lg},
  footer: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    gap: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
});
