import type { Span } from '../core/types';

const pattern = /\[[A-Z][A-Z0-9_]{1,63}\]/g;
export const tokensIn = (text: string): string[] => text.match(pattern) ?? [];

export function assertAnchoredEdit(masked: string, clause: Span & {original: string; replacement: string}): void {
  const {start, end, original, replacement} = clause;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || end > masked.length ||
    masked.slice(start, end) !== original) throw new Error('The selected passage has changed.');

  // A quote or replacement cannot cut through a vault token. A bounded window
  // is sufficient because the shield's tokens contain at most 66 code units.
  const crosses = (text: string, offset: number) => {
    const from = Math.max(0, offset - 66);
    for (const match of text.slice(from, offset + 66).matchAll(pattern)) {
      const begin = from + match.index;
      if (begin < offset && offset < begin + match[0].length) return true;
    }
    return false;
  };
  if (crosses(masked, start) || crosses(masked, end)) throw new Error('A quote split a privacy token.');
  const before = masked.slice(Math.max(0, start - 66), start);
  const joined = before + replacement + masked.slice(end, end + 66);
  if (crosses(joined, before.length) || crosses(joined, before.length + replacement.length)) {
    throw new Error('An edit would assemble a privacy token across a passage boundary.');
  }
  // A replacement may omit a protected detail. Every token retained must occur
  // in the quoted source, in the same order and no more often than in that source.
  const existing = tokensIn(original);
  let cursor = 0;
  for (const token of tokensIn(replacement)) {
    const index = existing.indexOf(token, cursor);
    if (index < 0) throw new Error('A replacement references a token outside its original passage.');
    cursor = index + 1;
  }
}
