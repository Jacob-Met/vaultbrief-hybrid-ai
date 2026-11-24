// Detect identifiers split by a physical PDF line. The projection is local
// and offsets map back to the original text, including CRLF and indentation.
interface Join { at:number; skipped:number }
export interface WrappedView {
  text:string;
  crossing(start:number,end:number): {start:number;end:number} | undefined;
}

function looksContinuous(left: string, right: string): boolean {
  if (/[\d-]$/.test(left) && /^[\d-]/.test(right)) return true;
  if (/[@.]$/.test(left) && /^[\p{L}\d-]/u.test(right)) return /@/.test(left) || right.includes('@');
  if (/^[@.]/.test(right) && /[\p{L}\d-]$/u.test(left)) return right.startsWith('@') || left.includes('@') || right.includes('@');
  if (/[\w.-]+@[\w.-]*$/u.test(left) && /^[\p{L}\d-]+\.[\p{L}\d-]+/u.test(right)) return true;
  if (!/@|\[at\]|\(at\)/i.test(left) && /\p{Ll}$/u.test(left) && /^[\p{Ll}\d._%+-]+@[\p{L}\d-]+\.[\p{L}\d-]+/u.test(right)) return true;
  if (/\b[A-Z]{2}\d{2}(?:[ \t]?[A-Z0-9])*$/.test(left) && /^[A-Z0-9]{2,}\b/.test(right)) return true;
  return /\b(?:account|acct)\b[^:]{0,28}[:#]?[ \t]*[A-Z0-9-]*\d[A-Z0-9-]*$/i.test(left)
    && /^[A-Z0-9-]*\d[A-Z0-9-]*\b/.test(right);
}

export function wrappedView(text: string): WrappedView | undefined {
  if (!text.includes('\n') && !text.includes('\r')) return;
  const parts: string[] = [], joins: Join[] = [];
  let previous = 0, skipped = 0, prefix = '';
  for (const match of text.matchAll(/\r\n|[\r\n]/g)) {
    let start = match.index!, end = start + match[0].length;
    while (start > previous && /[ \t]/.test(text[start-1]!)) start--;
    while (end < text.length && /[ \t]/.test(text[end]!)) end++;
    const local = text.slice(Math.max(previous,start-120),start).split(/[\r\n\f]/).at(-1)!;
    const left = (prefix + local).slice(-120);
    const right = text.slice(end,end+120).split(/[\r\n\f]/,1)[0]!;
    if (!looksContinuous(left,right)) { prefix=''; continue; }
    prefix = left;
    parts.push(text.slice(previous,start));
    const at = start - skipped;
    skipped += end-start;
    joins.push({at,skipped});
    previous = end;
  }
  if (!joins.length) return;
  parts.push(text.slice(previous));
  // Count joins at/before an offset. An exclusive end exactly on a join
  // still belongs to the preceding line.
  function count(offset:number): number {
    let low=0, high=joins.length;
    while (low<high) {
      const mid=(low+high)>>>1;
      if (joins[mid]!.at<=offset) low=mid+1;
      else high=mid;
    }
    return low;
  }
  return {text:parts.join(''),crossing(start,end) {
    const before=count(start), after=count(end-1);
    if (before===after) return;
    return {start:start+(joins[before-1]?.skipped??0),end:end+(joins[after-1]?.skipped??0)};
  }};
}
