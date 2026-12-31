import { expect, it } from 'vitest';
import { areaRequest, menuOf, parseAreas, recallAreas, rememberAreas, suggestionsFor } from './areas';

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

it('has a full menu on a first visit and what was last offered after that', () => {
  localStorage.clear();
  const first = recallAreas();
  expect(first.areas).toEqual([]);
  expect(menuOf(first.places.map(id => ({ id }))).map(section => section.name)).toHaveLength(8);
  const areas = parseAreas({ surfaces: [surface('overview')] });
  rememberAreas(areas, ['chat', 'overview']);
  expect(recallAreas()).toEqual({ areas, places: ['chat', 'overview'] });
  localStorage.setItem('3tched.areas', '{');
  expect(recallAreas()).toEqual(first);
});

it('leaves out an area nothing backs, until it has something to read', () => {
  const unbacked = ['containers', 'channels', 'integrations', 'estop'];
  expect(parseAreas({ surfaces: [...unbacked, 'tools'].map(name => surface(name, [])) }).map(area => area.name)).toEqual(['tools']);
  expect(parseAreas({ surfaces: [surface('containers')] })).toHaveLength(1);
  localStorage.clear();
  expect(recallAreas().places).not.toEqual(expect.arrayContaining([expect.stringMatching(/^(containers|channels|integrations|estop)$/)]));
  localStorage.setItem('3tched.areas', JSON.stringify({ areas: [surface('estop', [])], places: ['chat', 'estop'] }));
  expect(recallAreas()).toEqual({ areas: [], places: ['chat'] });
});
