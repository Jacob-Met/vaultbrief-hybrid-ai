const irregular = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u2010-\u2015\u2212\uFF01-\uFF5E\u3000\u00A0]/;
const invisible = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const dashes = /[\u2010-\u2015\u2212]/g;

export function foldIdentity(value: string): string {
  return value.normalize('NFKC').replace(invisible,'').replace(dashes,'-');
}

export function detectionView(source: string): {text:string; starts?:number[]; ends?:number[]} {
  if (!irregular.test(source)) return {text:source};
  const parts: string[] = [], starts: number[] = [], ends: number[] = [];
  for (let at = 0; at < source.length; at++) {
    const char = source[at]!;
    const folded = irregular.test(char) ? foldIdentity(char) : char;
    parts.push(folded);
    for (let i = 0; i < folded.length; i++) {
      starts.push(at);
      ends.push(at + 1);
    }
  }
  return {text:parts.join(''), starts, ends};
}
