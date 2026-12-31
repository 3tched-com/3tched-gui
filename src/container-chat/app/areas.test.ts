import { expect, it } from 'vitest';
import { areaRequest, labelOf, menuOf, pageMenu, parseAreas, parseMenu, recallAreas, rememberAreas, suggestionsFor, type Menu } from './areas';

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

const menu: Menu = [
  { name: 'Control', items: [{ area: 'overview', label: 'Overview' }, { area: 'brand.new', label: 'New thing' }] },
  { name: 'Settings', items: [{ area: 'state', label: 'State' }] }
];
const menuSurface = { path: '/menu', name: 'menu', schema: 'workspace.menu', purpose: JSON.stringify({ menu: 1, sections: menu }) };
const sealed = (...surfaces: unknown[]) => ({ fields: { ui_surfaces: { default: [surface('overview'), ...surfaces] } } });

it('takes the menu from exactly one sealed menu surface', () => {
  expect(parseMenu(sealed(menuSurface))).toEqual(menu);
  expect(parseMenu(sealed())).toBeUndefined();
  expect(parseMenu(sealed(menuSurface, menuSurface))).toBeUndefined();
  expect(parseMenu(sealed({ ...menuSurface, purpose: JSON.stringify({ menu: 1, sections: menu, color: 'red' }) }))).toBeUndefined();
});

it('has the menu the door put in the page, and none without it', () => {
  expect(pageMenu()).toEqual([]);
  document.head.insertAdjacentHTML('beforeend', `<script type="application/json" id="workspace-menu">${menuSurface.purpose}</script>`);
  expect(pageMenu()).toEqual(menu);
  document.getElementById('workspace-menu')!.remove();
});

it('shows the sealed sections and order with only what is available here', () => {
  const shown = menuOf(menu, new Map([['not.listed', undefined], ['brand.new', 'A goal'], ['overview', undefined]]));
  expect(shown).toEqual([{ name: 'Control', items: [
    { id: 'overview', label: 'Overview', icon: 'BarChart3', hint: undefined },
    { id: 'brand.new', label: 'New thing', icon: 'Box', hint: 'A goal' }
  ] }]);
  expect(labelOf(menu, 'brand.new')).toBe('New thing');
  expect(labelOf(menu, 'not.listed')).toBe('Not listed');
});

it('names the sealed surface exactly and suggests only what can be read', () => {
  const [overview] = parseAreas({ surfaces: [surface('overview')] });
  expect(areaRequest(overview, 'Overview')).toContain('overview (system.overview)');
  expect(suggestionsFor([overview])).toHaveLength(2);
  expect(suggestionsFor(parseAreas({ surfaces: [surface('overview', [])] }))).toHaveLength(1);
});

it('has a full menu on a first visit and what was last offered after that', () => {
  localStorage.clear();
  const first = recallAreas(menu);
  expect(first.areas).toEqual([]);
  expect(first.places).toEqual(['overview', 'brand.new', 'state']);
  const areas = parseAreas({ surfaces: [surface('overview')] });
  rememberAreas(areas, ['chat', 'overview']);
  expect(recallAreas(menu)).toEqual({ areas, places: ['chat', 'overview'] });
  localStorage.setItem('3tched.areas', '{');
  expect(recallAreas(menu)).toEqual(first);
});
