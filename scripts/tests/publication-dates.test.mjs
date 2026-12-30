import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { orderedDates, publicationFields } from '../../src/data/publication-dates.ts';

const schema = z.object(publicationFields);

test('publication metadata accepts optional calendar dates and rejects malformed sitemap values', t => {
  const warn = t.mock.method(console, 'warn', () => {});
  assert.deepEqual(schema.parse({}), { date: '', modified: '' });
  assert.deepEqual(schema.parse({ date: '2024-02-29', modified: '' }), { date: '2024-02-29', modified: '' });
  assert.equal(warn.mock.callCount(), 0);
  for (const invalid of ['2026-02-29', '29.12.2026', '20261229', '0000-01-01', 123]) {
    assert.deepEqual(schema.parse({ date: invalid, modified: invalid }), { date: '', modified: '' });
  }
  assert.equal(warn.mock.callCount(), 10);
});

test('sitemap falls back to publication when the revision predates it', t => {
  t.mock.method(console, 'warn', () => {});
  const date = '2026-12-29';
  assert.deepEqual(orderedDates(date, '2026-12-28'), { date, modified: '' });
  assert.deepEqual(orderedDates(date, '2026-12-30'), { date, modified: '2026-12-30' });
});
