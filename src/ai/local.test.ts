import { expect, test } from 'bun:test';
import { analyzeLocally, applyExactReplacements } from './local';

test('flagged excerpts map exactly back to their masked text', () => {
  const text = '[PARTY_A] keeps a copy.\n   The contract automatically renews annually. The tenant pays all structural repairs.';
  const {clauses, route} = analyzeLocally(text, 'lease');
  expect(route).toBe('local-rules');
  expect(clauses.map(c => c.category)).toEqual(['Term & notice', 'Lease costs']);
  for (const c of clauses) expect(text.slice(c.start, c.end)).toBe(c.original);
  expect(applyExactReplacements(text, clauses, [clauses[0]!.id])).toContain(clauses[0]!.replacement);
  expect(() => applyExactReplacements(' ' + text, clauses, [clauses[0]!.id])).toThrow();
  const overlap = {...clauses[0]!, id: 'copy'};
  expect(() => applyExactReplacements(text, [...clauses, overlap], [overlap.id, clauses[0]!.id])).toThrow();
});
