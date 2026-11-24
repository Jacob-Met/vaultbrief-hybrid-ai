import type { MemoOptions } from '../core/types';
import { rehydrate, verifyOutbound } from '../privacy';
import { assertAnchoredEdit } from './anchors';
import { applyExactReplacements } from './local';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c =>
  ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]!));

// Keep prose, addresses and decimal amounts readable in the Markdown source.
// Escape active Markdown delimiters and HTML rather than accepting model markup.
function markdown(s: string): string {
  return s.split(/\r?\n/).map(line => line.trimStart().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/[\\`*_{}\[\]#!|~]/g, char => '\\' + char)
    .replace(/^([=+-])/, '\\$1').replace(/^(\d+)([.)])(?=\s)/, '$1\\$2')).join('  \n');
}

export function exportMemo(options: MemoOptions): {content: string; mime: string; filename: string} {
  const {shield, audit, anonymized, acceptedIds} = options;
  if (options.original !== shield.original) throw new Error('The document changed after masking.');
  for (const clause of audit.clauses) assertAnchoredEdit(shield.masked, clause);
  const accepted = new Set(acceptedIds);
  const localText = (value: string) => anonymized ? value : rehydrate(value, shield);
  const title = anonymized ? 'Anonymized document review' : options.title;
  // Restore each source-anchored piece separately. Joining two edited strings
  // must never synthesize a token that can reveal an unrelated vault entry.
  const reviewed = applyExactReplacements(shield.masked, audit.clauses, acceptedIds, localText);
  const description = 'Prepared for review • ' + audit.model + ' • ' + (anonymized ? 'Anonymized' : 'Locally restored');
  const sections = audit.clauses.map(c => ({
    title: c.title,
    lines: [
      ['Review priority (heuristic)', c.severity + ' · ' + c.score + '/100 · ' + c.reference],
      ['Rationale', c.rationale], ['Original', localText(c.original)],
      [accepted.has(c.id) ? 'Accepted replacement' : 'Proposed replacement', localText(c.replacement)]
    ]
  }));
  if (anonymized && !verifyOutbound(JSON.stringify([title, description, audit.summary, sections, reviewed]), shield).safe) {
    throw new Error('A generated finding contains an identifier. Review the masked document before anonymized export.');
  }
  if (options.format === 'md') {
    const blocks = sections.map(s => '### ' + markdown(s.title) + '\n\n' +
      s.lines.map(([label, value]) => '**' + label + '**  \n' + markdown(value!)).join('\n\n'));
    const content = ['# ' + markdown(title), markdown(description), markdown(audit.summary),
      '## Findings', ...blocks, '## Reviewed document', markdown(reviewed)].join('\n\n') + '\n';
    return {content, mime: 'text/markdown;charset=utf-8', filename: 'vaultbrief-review.md'};
  }
  const findings = sections.map(s => '<section><h3>' + escapeHtml(s.title) + '</h3><dl>' + s.lines.map(([k,v]) =>
    '<dt>' + escapeHtml(k!) + '</dt><dd>' + escapeHtml(v!) + '</dd>').join('') + '</dl></section>').join('');
  const content = '<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;; base-uri &apos;none&apos;; form-action &apos;none&apos;"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escapeHtml(title) +
    '</title><style>@page{margin:18mm}*{box-sizing:border-box}body{max-width:48rem;margin:3rem auto;padding:0 1.25rem;color:#172522;font:17px/1.55 Georgia,serif}h1{line-height:1.15}h2{border-top:1px solid #9aaba2;padding-top:1rem}dt,small{font:600 .78rem/1.5 system-ui,sans-serif}dd{margin:0 0 .6rem}p,dd,h1,h3{white-space:pre-wrap;overflow-wrap:anywhere}section{break-inside:avoid}@media print{body{margin:0;padding:0;font-size:11pt}}</style>' +
    '<main><h1>' + escapeHtml(title) + '</h1><small>' + escapeHtml(description) + '</small><p>' + escapeHtml(audit.summary) +
    '</p><h2>Findings</h2>' + findings + '<h2>Reviewed document</h2><p>' + escapeHtml(reviewed) + '</p></main></html>';
  return {content, mime: 'text/html;charset=utf-8', filename: 'vaultbrief-review.html'};
}
