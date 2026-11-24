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
test('a related-clause finding references only a passage that exists', () => {
  const solo = 'The agreement automatically renews annually.';
  const alone = analyzeLocally(solo, 'msa');
  expect(alone.clauses[0]!.rationale).not.toContain('See line');
  const text = solo + '\nSupplier may increase fees without advance notice.';
  const together = analyzeLocally(text, 'msa');
  expect(together.clauses[0]!.rationale).toContain('See line 2');
  expect(together.clauses[1]!.rationale).toContain('See also line 1');
  expect(applyExactReplacements(text, together.clauses, [together.clauses[0]!.id])).toContain('Supplier may increase fees without advance notice.');
});
test('safeguards and document context keep the risk assessment grounded', () => {
  const safe = 'This agreement shall not automatically renew.';
  const protection = analyzeLocally(safe, 'msa');
  expect(protection.clauses[0]?.severity).toBe('clean');
  expect(protection.clauses[0]?.replacement).toBe(safe);
  expect(analyzeLocally('Permission was denied.', 'nda').clauses).toHaveLength(0);
  const lease = analyzeLocally('Landlord may pass through capital improvements without cap.\nThe undersigned personally guarantees the lease.', 'lease');
  expect(lease.clauses[0]?.category).toBe('Lease costs');
  expect(lease.clauses[1]?.rationale).toContain('See line 1');
});
