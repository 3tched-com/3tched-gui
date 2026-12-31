import { expect, test } from 'vitest';
import { localTimes } from './local-times';

test('UTC times show on the viewer’s own clock', () => {
  const local = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString([], options);
  const now = new Date('2026-12-31T09:00:00Z');
  expect(localTimes('Live reads, 2026-12-31 08:26 UTC', now))
    .toBe(`Live reads, ${local('2026-12-31T08:26:00Z', { dateStyle: 'medium', timeStyle: 'short' })}`);
  expect(localTimes('Observed 08:26:11–08:29:23 UTC', now)).toBe(
    `Observed ${local('2026-12-31T08:26:11Z', { timeStyle: 'short' })}–${local('2026-12-31T08:29:23Z', { timeStyle: 'short' })}`);
  expect(localTimes('Running since 2026-12-28, 99:99 UTC', now)).toBe('Running since 2026-12-28, 99:99 UTC');
});
