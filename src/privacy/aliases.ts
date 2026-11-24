import type { Candidate } from './patterns';
import { foldIdentity } from './fold';

// Defined roles and ordinary contract language should remain available for review.
const common = new Set(('agreement mutual disclosure confidential confidentiality information permitted purpose '+
  'notice notices section article schedule exhibit signature signed authorized representative party parties '+
  'contract master enterprise services commercial office lease medical explanation benefits member patient '+
  'directors employees agents vendor client provider customer supplier recipient discloser landlord tenant '+
  'company corporation limited incorporated holdings group systems labs technologies design partners '+
  'indemnity intellectual property billing insurance name address contact effective dated date '+
  'march may june august first last facility expenses annual fees clause report hereby laws remedies '+
  'llc inc corp ltd llp plc gmbh and the').split(/\s+/));
const words = /[\p{L}\p{M}]+(?:[-’'][\p{L}\p{M}]+)*/gu;
const key = (word:string) => foldIdentity(word).toLowerCase();

export function addAliases(text: string, spans: Candidate[]): void {
  const identities = new Map<string,'person'|'company'>();
  for (const span of spans) {
    if (span.kind !== 'person' && span.kind !== 'company') continue;
    const value = text.slice(span.start,span.end);
    const parts = value.match(words) ?? [];
    const components = span.kind === 'company' ? parts.slice(0,1) : [parts[0],parts.at(-1)];
    for (const component of components) {
      if (!component || component.length < 3 || common.has(key(component))) continue;
      identities.set(key(component),span.kind);
    }
    const following = text.slice(span.end,span.end+90);
    const nickname = /^[ \t]*\([ \t]*(?:(?:doing business as|d\/b\/a|hereinafter)[ \t]+)?["“']([\p{L}][\p{L}\d’-]{1,30})["”'][ \t]*\)/iu.exec(following)?.[1];
    if (nickname && !common.has(key(nickname))) identities.set(key(nickname),span.kind);
  }
  if (!identities.size) return;
  for (const found of text.matchAll(words)) {
    const kind = identities.get(key(found[0]));
    if (kind) spans.push({start:found.index!,end:found.index!+found[0].length,kind,priority:100});
  }
}
