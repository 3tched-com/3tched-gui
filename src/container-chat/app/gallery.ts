import type { Spec } from '@json-render/svelte';
import { createContext } from 'svelte';
import type { SealedComponent } from '../catalog/sealed-catalog';
import { candidateTitle } from '../../chat/ui-gallery';
import type { Session } from './session';
import { ReceiptError } from '../door/types';

export type CandidateSummary = {
  composite_description?: string;
  candidate_id: string; name: string; content_hash: string; spec_hash: string; created_at: string; promoted_entry_id?: string | null;
};
export type Candidate = CandidateSummary & { description: string; profile_sha256: string; spec: Spec; cozo_relations?: Record<string, unknown[]> };
export type EntrySummary = { composite_description?: string; entry_id: string; name: string; description: string; promoted_at: string; status: string };
type Entry = EntrySummary & { from_candidate_id: string; content_hash: string; spec: Spec };
type Page = { next_before?: string | null; total: number };

function nameOf(spec: Spec) {
  const root = spec.elements[spec.root];
  const heading = Object.values(spec.elements).find(el => el.type === 'Heading');
  for (const text of [root?.props.title, heading?.props.text, root?.props.caption, spec.root]) {
    if (typeof text === 'string' && text.trim()) return candidateTitle(text);
  }
  throw new Error('The canvas has no root.');
}

// Only the application template is compiled. Model text is JSON string data,
// never Svelte markup. Neither saving nor previewing evaluates stored code.
// The compiler stays off the first paint: the menu does not save a drawing.
async function artifacts(spec: Spec) {
  const data = JSON.stringify(JSON.stringify(spec)).replace(/[<\u007f-\u009f\u2028\u2029]/gu,
    ch => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
  const svelte_source = `<script>
  import { JsonUIProvider, Renderer } from '@json-render/svelte';
  let { registry, feeds = {} } = $props();
  const spec = JSON.parse(${data});
</script>
<JsonUIProvider initialState={{ plugins: feeds }}><Renderer {spec} {registry} /></JsonUIProvider>`;
  // Static import would put the compiler on the first-paint bundle.
  const { compile } = await import('svelte/compiler');
  const output = compile(svelte_source, { filename: 'Candidate.svelte', generate: 'client' });
  // Gallery text accepts LF but not the compiler's indentation tabs.
  return { svelte_source, compiled_output: output.js.code.replaceAll('\t', '  ').trim() };
}

type Review = Pick<Candidate, 'candidate_id' | 'content_hash'>;
export interface Gallery {
  saveCandidate(spec: Spec, area?: { id: string; label: string }): Promise<Candidate>;
  listCandidates(before?: string): Promise<Page & { candidates: CandidateSummary[] }>;
  listCatalog(before?: string): Promise<Page & { entries: EntrySummary[] }>;
  getCandidate(item: CandidateSummary): Promise<Candidate>;
  getCatalogEntry(id: string): Promise<Entry>;
  promoteCandidate(candidate: Review): Promise<Entry>;
  deleteCandidate(id: string): Promise<void>;
  retireCatalogEntry(id: string): Promise<void>;
}

// Older private home copies are still drawings, never publication candidates.
const HOME_NAME = 'Workspace home';
const HOME_MARKER = '3tched.workspace.home.v1';

export function isHome(item: Candidate) {
  return item.name === HOME_NAME && item.description === HOME_MARKER;
}

// A drawing of an area says which sealed surface it came from.
const AREA_DESCRIPTION = /^Rendered from the ([A-Za-z0-9][A-Za-z0-9_.-]{0,127}) surface\.$/u;

export function areaOf(item: Candidate): string | undefined {
  return AREA_DESCRIPTION.exec(item.description)?.[1];
}

export function isDrawing(item: Candidate) {
  return item.description === '' || isHome(item) || areaOf(item) !== undefined;
}

/**
 * The newest saved drawing of each area, one read at a time. `first` is asked
 * before every read, so an area someone just opened does not wait its turn.
 */
export async function* readAreas(gallery: Gallery, areas: { id: string; label: string }[], first: () => string | undefined,
  signal?: AbortSignal): AsyncGenerator<[id: string, item: Candidate]> {
  const left = new Map(areas.map(area => [candidateTitle(area.label), area.id]));
  let before: string | undefined;
  // Two pages are the last forty or so drawings.
  for (let pages = 0; pages < 2 && left.size; pages++) {
    const page = await gallery.listCandidates(before);
    const summaries = page.candidates.filter(summary => summary.composite_description == null && !!summary.spec_hash);
    while (summaries.length) {
      signal?.throwIfAborted();
      const wanted = first();
      const at = Math.max(0, summaries.findIndex(summary => wanted !== undefined && left.get(summary.name) === wanted));
      const [summary] = summaries.splice(at, 1);
      const id = left.get(summary.name);
      if (id === undefined) continue;
      const item = await gallery.getCandidate(summary).catch(() => undefined);
      signal?.throwIfAborted();
      if (!item || areaOf(item) !== id || item.spec_hash !== summary.spec_hash) continue;
      left.delete(summary.name);
      yield [id, item];
    }
    if (!page.next_before) return;
    before = page.next_before;
  }
}

export async function readHome(gallery: Gallery, signal?: AbortSignal): Promise<Candidate | undefined> {
  let before: string | undefined;
  do {
    const page = await gallery.listCandidates(before);
    signal?.throwIfAborted();
    for (const summary of page.candidates) {
      // Principal-scoped pages arrive newest first. Component definitions are not drawings.
      if (summary.composite_description != null) continue;
      const item = await gallery.getCandidate(summary);
      signal?.throwIfAborted();
      if (!isDrawing(item) || Object.keys(item.cozo_relations ?? {}).length) continue;
      if (!summary.spec_hash || item.spec_hash !== summary.spec_hash) throw new Error('Unconfirmed drawing.');
      return item;
    }
    const next = page.next_before;
    if (!next) return;
    if (before && next >= before) throw new Error('Invalid gallery cursor.');
    before = next;
  } while (true);
}

/** The mounted container has principal-owned candidates, not dashboard review queues. */
export function galleryFor(session: Session): Gallery {
  async function call<T>(method: string, args: Record<string, unknown>): Promise<T> {
    const receipt = await session.call('json_render', method, args);
    if (receipt.outcome !== 'completed' || receipt.error) {
      throw new ReceiptError(receipt, 'Gallery operation not confirmed. Refresh before trying again.');
    }
    const body = receipt.result as { result?: unknown } | undefined;
    return (body?.result ?? body) as T;
  }
  async function getCatalogEntry(entry_id: string) {
    const { entry } = await call<{ entry: Entry }>('get_catalog_entry', { entry_id });
    if (entry?.entry_id !== entry_id || entry.status !== 'active') throw new Error('Active catalog entry not confirmed.');
    return entry;
  }
  return {
    async saveCandidate(spec: Spec, area) {
      const name = area ? candidateTitle(area.label) : nameOf(spec);
      const { candidate } = await call<{ candidate: Candidate }>('save_candidate', {
        name, description: area ? `Rendered from the ${area.id} surface.` : '', spec, ...await artifacts(spec)
      });
      if (!candidate?.candidate_id || !candidate.content_hash || candidate.name !== name) {
        throw new Error('Save not confirmed. Refresh Candidates before trying again.');
      }
      return candidate;
    },
    listCandidates: before => call<Page & { candidates: CandidateSummary[] }>('list_candidates', before ? { before } : {}),
    listCatalog: before => call<Page & { entries: EntrySummary[] }>('list_catalog', before ? { before } : {}),
    async getCandidate(item: CandidateSummary) {
      const { candidate } = await call<{ candidate: Candidate }>('get_candidate', { candidate_id: item.candidate_id });
      if (candidate?.candidate_id !== item.candidate_id || !item.content_hash || candidate.content_hash !== item.content_hash) {
        throw new Error('Candidate changed. Refresh Candidates before reviewing it.');
      }
      return candidate;
    },
    getCatalogEntry,
    async promoteCandidate({ candidate_id, content_hash }: Review) {
      const { entry } = await call<{ entry: Entry }>('promote_candidate', { candidate_id });
      if (!entry?.entry_id || entry.from_candidate_id !== candidate_id || entry.content_hash !== content_hash) {
        throw new Error('Publication not confirmed. Refresh Catalog before trying again.');
      }
      const saved = await getCatalogEntry(entry.entry_id);
      if (saved.from_candidate_id !== candidate_id || saved.content_hash !== content_hash) {
        throw new Error('Published content could not be confirmed. Refresh Catalog.');
      }
      return saved;
    },
    async deleteCandidate(candidate_id: string) {
      const result = await call<{ deleted: boolean }>('delete_candidate', { candidate_id });
      if (result.deleted !== true) throw new Error('Candidate deletion not confirmed. Refresh Candidates.');
    },
    async retireCatalogEntry(entry_id: string) {
      const { entry } = await call<{ entry: Entry }>('retire_catalog_entry', { entry_id });
      if (entry?.entry_id !== entry_id || entry.status !== 'retired') throw new Error('Retirement not confirmed. Refresh Catalog.');
    }
  };
}

export const [getGallery, setGallery] = createContext<() => {
  api: Gallery;
  components: SealedComponent[];
  feeds: Record<string, unknown>;
  canPreview: (spec: Spec) => boolean;
  show: (spec: Spec) => void;
  ondelete: () => void;
  forma: boolean;
}>();
