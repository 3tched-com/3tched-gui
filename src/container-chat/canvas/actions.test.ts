import { expect, test } from 'vitest';
import { filledArguments } from './actions';

test('a field nobody filled in is left out of the call', () => {
  expect(filledArguments({ job_id: 'a', note: '', force: false, config: { name: 'b', model: '' }, tools: [''] }))
    .toEqual({ job_id: 'a', force: false, config: { name: 'b' }, tools: [''] });
});
