import { expect, it } from 'vitest';
import { areaRequest, menuOf, parseAreas, suggestionsFor } from './areas';

const surface = (name: string, reads: string[] = [`${name}.read`], schema = `system.${name}`) =>
  ({ name, schema, goal: `See ${name}`, structure: ['a part'], reads });

it('offers the sealed surfaces and never a subject from the reference captures', () => {
  const areas = parseAreas({ surfaces: [
    surface('overview'), surface('netmaker', [], 'dashboard.subject'), { name: 'broken' }, surface('brand.new')
  ] });
  expect(areas.map(area => area.name)).toEqual(['overview', 'brand.new']);
  expect(areas[0].forms).toEqual([]);
  expect(() => parseAreas({})).toThrow();
});

it('groups areas as the first dashboard did, with unknown ones under their own name', () => {
  const menu = menuOf([{ id: 'state' }, { id: 'brand.new' }, { id: 'llm' }, { id: 'overview' }]);
  expect(menu.map(section => [section.name, section.items.map(item => item.label)])).toEqual([
    ['Control', ['Overview', 'LLM']], ['Settings', ['State']], ['More', ['Brand new']]
  ]);
});

it('names the sealed surface exactly and suggests only what can be read', () => {
  const [overview] = parseAreas({ surfaces: [surface('overview')] });
  expect(areaRequest(overview)).toContain('overview (system.overview)');
  expect(suggestionsFor([overview])).toHaveLength(2);
  expect(suggestionsFor(parseAreas({ surfaces: [surface('overview', [])] }))).toHaveLength(1);
});
