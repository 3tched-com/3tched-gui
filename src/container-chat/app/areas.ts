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

// Nothing in 3tched backs these yet, so they stay out of the menu. Each one
// comes in by itself as soon as its sealed surface has something to read.
const UNBACKED: ReadonlySet<string> = new Set(['containers', 'channels', 'integrations', 'estop']);
const isBacked = (area: Area) => area.reads.length > 0 || !UNBACKED.has(area.name);

export function parseAreas(value: unknown): Area[] {
  const listed = z.object({ surfaces: z.array(z.unknown()) }).parse(value).surfaces;
  const areas = new Map<string, Area>();
  for (const raw of listed) {
    const { data } = row.safeParse(raw);
    if (data && data.schema !== REFERENCE_SUBJECT && isBacked(data) && !areas.has(data.name)) areas.set(data.name, data);
  }
  return [...areas.values()];
}

/** How an area looks in the menu. The surfaces are sealed without any design; this is all of it. */
type Look = { section: string; label: string; icon: IconName };

const SECTIONS = ['Chat', 'UI model', 'Control', 'Agents', 'Infrastructure', 'Threetched', 'Data', 'Settings'] as const;
const OTHER = 'More';

const looks: Record<string, Look> = {
  quickstart: { section: 'Chat', label: 'Quick start', icon: 'Rocket' },
  chat: { section: 'Chat', label: 'Chat', icon: 'MessageSquare' },
  seals: { section: 'Chat', label: 'Accountability', icon: 'ScrollText' },
  catalog: { section: 'UI model', label: 'Catalog', icon: 'FileText' },
  gallery: { section: 'UI model', label: 'Gallery', icon: 'Sparkles' },
  generate: { section: 'UI model', label: 'Generate', icon: 'Zap' },
  cms: { section: 'UI model', label: 'Content', icon: 'FilePen' },
  overview: { section: 'Control', label: 'Overview', icon: 'BarChart3' },
  orchestration: { section: 'Control', label: 'Orchestration', icon: 'Orbit' },
  llm: { section: 'Control', label: 'LLM', icon: 'Radio' },
  'browser.desktop': { section: 'Control', label: 'Desktop', icon: 'Monitor' },
  agents: { section: 'Agents', label: 'Agents', icon: 'Bot' },
  models: { section: 'Agents', label: 'Routable models', icon: 'Radio' },
  tools: { section: 'Agents', label: 'Tools', icon: 'Zap' },
  workflows: { section: 'Agents', label: 'Workflows', icon: 'GitBranch' },
  security: { section: 'Agents', label: 'Security', icon: 'Shield' },
  skills: { section: 'Agents', label: 'Skills', icon: 'ScrollText' },
  knowledge: { section: 'Agents', label: 'Knowledge', icon: 'Brain' },
  embedding: { section: 'Agents', label: 'Embedding pipeline', icon: 'Orbit' },
  containers: { section: 'Infrastructure', label: 'Containers', icon: 'Box' },
  'privacy-network': { section: 'Infrastructure', label: 'Privacy network', icon: 'Globe' },
  ovs: { section: 'Infrastructure', label: 'Open vSwitch', icon: 'Network' },
  openflow: { section: 'Infrastructure', label: 'OpenFlow', icon: 'Workflow' },
  btrfs: { section: 'Infrastructure', label: 'BTRFS storage', icon: 'Monitor' },
  'data.inventory': { section: 'Infrastructure', label: 'Data stores', icon: 'Monitor' },
  gateway: { section: 'Threetched', label: 'Gateway', icon: 'Webhook' },
  channels: { section: 'Threetched', label: 'Channels', icon: 'Wifi' },
  schedules: { section: 'Threetched', label: 'Cron', icon: 'Clock' },
  integrations: { section: 'Threetched', label: 'Integrations', icon: 'Puzzle' },
  hardware: { section: 'Threetched', label: 'Hardware', icon: 'Usb' },
  config: { section: 'Settings', label: 'Config', icon: 'Settings' },
  inspector: { section: 'Settings', label: 'Inspector', icon: 'Bug' },
  state: { section: 'Settings', label: 'State', icon: 'Monitor' },
  livelog: { section: 'Settings', label: 'Logs', icon: 'ScrollText' },
  estop: { section: 'Settings', label: 'E-stop', icon: 'AlertTriangle' },
  grants: { section: 'Settings', label: 'Grants', icon: 'KeyRound' },
  routing: { section: 'Settings', label: 'Routing', icon: 'Route' },
  grpc: { section: 'Settings', label: 'gRPC diagnostics', icon: 'Radio' },
  explorer: { section: 'Settings', label: 'gRPC explorer', icon: 'Radio' },
  invoke: { section: 'Settings', label: 'Invoke', icon: 'Play' },
  blobs: { section: 'Data', label: 'Sealed blobs', icon: 'Package' },
  plugins: { section: 'Data', label: 'Stream', icon: 'Package' }
};

/** A sealed surface this page has no picture for is still offered, under its own name. */
export function lookOf(name: string): Look {
  if (Object.hasOwn(looks, name)) return looks[name];
  const words = name.replace(/[_.-]+/gu, ' ').trim();
  return { section: OTHER, label: words.charAt(0).toUpperCase() + words.slice(1), icon: 'Box' };
}

/** Places the page itself serves. They open without a sealed area. */
export const HOST_PLACES: readonly string[] = ['chat', 'gallery', 'seals', 'livelog', 'grants', 'routing', 'browser.desktop'];

const REMEMBERED = '3tched.areas';
const remembered = z.object({ areas: z.array(row), places: z.array(identifier) });
export type Remembered = z.infer<typeof remembered>;

/**
 * What the menu shows until the live list arrives: what this browser was last
 * offered here, and on a first visit every area this page knows. The live list
 * replaces it, and opening an area is always checked against current grants.
 */
export function recallAreas(): Remembered {
  try {
    const { areas, places } = remembered.parse(JSON.parse(localStorage.getItem(REMEMBERED) ?? ''));
    return { areas: areas.filter(isBacked), places: places.filter(id => !UNBACKED.has(id)) };
  } catch {
    return { areas: [], places: Object.keys(looks).filter(id => !UNBACKED.has(id)) };
  }
}
export function rememberAreas(areas: Area[], places: string[]) {
  try {
    localStorage.setItem(REMEMBERED, JSON.stringify({ areas, places }));
  } catch {
    // Without storage the next visit starts from every area this page knows.
  }
}

export type MenuItem = Look & { id: string; hint?: string };
export type MenuSection = { name: string; items: MenuItem[] };

/** Group what is available the way the first dashboard did. A section with nothing in it is left out. */
export function menuOf(available: { id: string; hint?: string }[]): MenuSection[] {
  const items = available.map(({ id, hint }) => ({ ...lookOf(id), id, hint }));
  const order = Object.keys(looks);
  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  return [...SECTIONS, OTHER].map(name => ({
    name, items: items.filter(item => item.section === name).sort((a, b) => rank(a.id) - rank(b.id))
  })).filter(section => section.items.length);
}

/**
 * What a pick asks the chatbot. The exact `name (schema)` is how the backend
 * recognises the sealed surface, so this turn carries that one in full.
 */
export function areaRequest(area: Area): string {
  const { label } = lookOf(area.name);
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
