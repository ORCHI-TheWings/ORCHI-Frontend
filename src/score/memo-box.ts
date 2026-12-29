/** Line height of a memo, as a multiple of its font size. */
export const MEMO_LINE = 1.3;
/** The smallest box a memo can be written in or resized to, in line gaps. */
export const MEMO_MIN_GAPS = 1.6;

/** A memo's box on its page, in page pixels: top-left corner and line height. */
export type MemoBox = {x: number; y: number; h: number};

export const memoFontSize = (h: number) => h / MEMO_LINE;
