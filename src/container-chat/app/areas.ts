import { z } from 'zod';
import { createContext } from 'svelte';
import type { IconName } from '../shell/icons';

const identifier = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/u);
const row = z.object({
  name: identifier, schema: identifier, goal: z.string().trim().min(1),
  reads: z.array(identifier),
  forms: z.array(z.object({ method: identifier, fields: z.array(z.string()) })).default([])
});

/** One sealed surface this caller can open. `reads` and `forms` hold only the methods its grants allow. */
export type Area = z.infer<typeof row>;

// The generator also lists subjects from the reference captures. They have no
// sealed surface, so they are material for the chatbot and never a place to go.
const REFERENCE_SUBJECT = 'dashboard.subject';

export function parseAreas(value: unknown): Area[] {
  const listed = z.object({ surfaces: z.array(z.unknown()) }).parse(value).surfaces;
  const areas = new Map<string, Area>();
  for (const raw of listed) {
    const { data } = row.safeParse(raw);
    if (data && data.schema !== REFERENCE_SUBJECT && !areas.has(data.name)) areas.set(data.name, data);
  }
  return [...areas.values()];
}

/**
 * The whole site as the sealed `workspace.menu` surface lists it: its sections,
 * what each holds, their names and their order. The surface carries no design.
 */
const menuSurface = z.object({ path: z.literal('/menu'), name: z.literal('menu'), schema: z.literal('workspace.menu'), purpose: z.string() });
const menuPurpose = z.strictObject({
  menu: z.literal(1),
  sections: z.array(z.strictObject({
    name: z.string().trim().min(1),
    items: z.array(z.strictObject({ area: identifier, label: z.string().trim().min(1) })).min(1)
  })).min(1)
});
export type Menu = z.infer<typeof menuPurpose>['sections'];

function parseMenuPurpose(text: string): Menu | undefined {
  try {
    return menuPurpose.parse(JSON.parse(text)).sections;
  } catch {
    return undefined;
  }
}

/** The menu from the pinned threetched schema, when it declares exactly one valid menu surface. */
export function parseMenu(value: unknown): Menu | undefined {
  const sealed = z.object({ fields: z.object({ ui_surfaces: z.object({ default: z.array(z.unknown()) }) }) }).safeParse(value);
  const found = (sealed.data?.fields.ui_surfaces.default ?? []).flatMap(raw => menuSurface.safeParse(raw).data ?? []);
  return found.length === 1 ? parseMenuPurpose(found[0].purpose) : undefined;
}

/** The same surface as the door puts it in the page, so the menu is there at first paint. */
export function pageMenu(): Menu {
  return parseMenuPurpose(document.getElementById('workspace-menu')?.textContent ?? '') ?? [];
}

/** The pictures are the page's own. An area without one gets a plain box. */
const pictures: Record<string, IconName> = {
  quickstart: 'Rocket',
  chat: 'MessageSquare',
  seals: 'ScrollText',
  catalog: 'FileText',
  gallery: 'Sparkles',
  generate: 'Zap',
  cms: 'FilePen',
  overview: 'BarChart3',
  orchestration: 'Orbit',
  llm: 'Radio',
  'browser.desktop': 'Monitor',
  agents: 'Bot',
  models: 'Radio',
  tools: 'Zap',
  workflows: 'GitBranch',
  security: 'Shield',
  skills: 'ScrollText',
  knowledge: 'Brain',
  embedding: 'Orbit',
  containers: 'Box',
  'privacy-network': 'Globe',
  ovs: 'Network',
  openflow: 'Workflow',
  btrfs: 'Monitor',
  'data.inventory': 'Monitor',
  gateway: 'Webhook',
  channels: 'Wifi',
  schedules: 'Clock',
  integrations: 'Puzzle',
  hardware: 'Usb',
  config: 'Settings',
  inspector: 'Bug',
  state: 'Monitor',
  livelog: 'ScrollText',
  estop: 'AlertTriangle',
  grants: 'KeyRound',
  routing: 'Route',
  grpc: 'Radio',
  explorer: 'Radio',
  invoke: 'Play',
  blobs: 'Package',
  plugins: 'Package'
};

/** An area's name in the menu, or its own name in plain words when the menu has none for it. */
export function labelOf(menu: Menu, area: string): string {
  const item = menu.flatMap(section => section.items).find(item => item.area === area);
  if (item) return item.label;
  const words = area.replace(/[_.-]+/gu, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Places the page itself serves. They open without a sealed area. */
export const HOST_PLACES: readonly string[] = ['chat', 'gallery', 'seals', 'livelog', 'grants', 'routing', 'browser.desktop'];

const REMEMBERED = '3tched.areas';
const remembered = z.object({ areas: z.array(row), places: z.array(identifier) });
export type Remembered = z.infer<typeof remembered>;

/**
 * What the menu shows until the live list arrives: what this browser was last
 * offered here, and on a first visit everything in the menu. The live list
 * replaces it, and opening an area is always checked against current grants.
 */
export function recallAreas(menu: Menu): Remembered {
  try {
    return remembered.parse(JSON.parse(localStorage.getItem(REMEMBERED) ?? ''));
  } catch {
    return { areas: [], places: menu.flatMap(section => section.items.map(item => item.area)) };
  }
}
export function rememberAreas(areas: Area[], places: string[]) {
  try {
    localStorage.setItem(REMEMBERED, JSON.stringify({ areas, places }));
  } catch {
    // Without storage the next visit starts from everything in the menu.
  }
}

export type MenuItem = { id: string; label: string; icon: IconName; hint?: string };
export type MenuSection = { name: string; items: MenuItem[] };

/** The sealed menu with only what is available here. A section with nothing in it is left out. */
export function menuOf(menu: Menu, available: ReadonlyMap<string, string | undefined>): MenuSection[] {
  return menu.map(({ name, items }) => ({
    name,
    items: items.filter(({ area }) => available.has(area)).map(({ area, label }) => ({
      id: area, label, icon: Object.hasOwn(pictures, area) ? pictures[area] : 'Box' as const, hint: available.get(area)
    }))
  })).filter(section => section.items.length);
}

/**
 * What a pick asks the chatbot. The exact `name (schema)` is how the backend
 * recognises the sealed surface, so this turn carries that one in full.
 */
export function areaRequest(area: Area, label: string): string {
  const ask = `Render the ${label} area: ${area.name} (${area.schema}). Read its live data first and show only what those reads return. ` +
    'Say in plain words what could not be read. Do not change anything.' +
    (area.forms.length
      ? " Below the live data place this area's form. Leave submitting to me."
      : '');
  return area.name === 'quickstart'
    ? `${ask} Every suggestion must be a request I can type here or a link to an area.`
    : ask;
}

/** Questions to start from. Each one needs an area this caller can really read. */
const questions: { area: string; text: string }[] = [
  { area: 'overview', text: 'How is this system doing right now?' },
  { area: 'agents', text: 'Which agents are there, and what does each one do?' },
  { area: 'privacy-network', text: 'Is the private network connected?' },
  { area: 'skills', text: 'Which skills can you use here?' }
];

export function suggestionsFor(areas: Area[]): string[] {
  const readable = new Set(areas.filter(area => area.reads.length).map(area => area.name));
  return ['What can I do here?', ...questions.filter(q => readable.has(q.area)).map(q => q.text)];
}

export type AreaMenuState = {
  sections: MenuSection[];
  current?: string;
  pick: (id: string) => void;
};
export const [getAreaMenu, setAreaMenu] = createContext<() => AreaMenuState>();

export type AreaStatusState = {
  label: string;
  renderedAt?: number;
  working: boolean;
  problem: string;
  again?: () => void;
};
export const [getAreaStatus, setAreaStatus] = createContext<() => AreaStatusState>();

export type SuggestionsState = { items: string[]; disabled: boolean; ask: (text: string) => void };
export const [getSuggestions, setSuggestions] = createContext<() => SuggestionsState>();
