/** "18분", "1시간 5분", "40초" */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}초`;
  const minutes = Math.floor(s / 60);
  if (minutes < 60) return `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}시간 ${rest}분` : `${hours}시간`;
}

/** "12시간", "3.5시간", "40분" for stat cards. */
export function formatHours(seconds: number): string {
  if (seconds < 3600) return formatDuration(seconds);
  const hours = Math.round(seconds / 360) / 10;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)}시간`;
}

function startOfDay(date: Date): number {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
}

/** "오늘", "어제", "10월 9일" (device time zone). */
export function formatRelativeDay(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const diffDays = Math.round(
    (startOfDay(now) - startOfDay(date)) / 86_400_000,
  );
  if (diffDays === 0) return '오늘';
  if (diffDays === 1) return '어제';
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

/** "10월 12일" */
export function formatMonthDay(iso: string): string {
  const date = new Date(iso);
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

/** "10월 12일 14:05" */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${formatMonthDay(iso)} ${hh}:${mm}`;
}

/** Request timestamps must carry an offset (api-spec §1). toISOString() uses `Z`. */
export function nowIso(): string {
  return new Date().toISOString();
}

export function percent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

/** "2026-12-19" in the device time zone. */
export function localDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
