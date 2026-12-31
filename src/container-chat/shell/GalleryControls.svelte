<script lang="ts">
  import Busy from './Busy.svelte';
  import { onMount } from 'svelte';
  import type { Spec } from '@json-render/svelte';
  import type { BaseComponentProps } from '@json-render/svelte';
  import { getGallery, isHome, type Candidate, type CandidateSummary, type EntrySummary } from '../app/gallery';
  import Canvas from '../canvas/Canvas.svelte';

  let { props }: BaseComponentProps<{ view: 'candidates' | 'catalog' }> = $props();
  const context = getGallery();
  const { api } = context();
  let candidates = $state.raw<CandidateSummary[]>([]);
  let entries = $state.raw<EntrySummary[]>([]);
  let reviewed = $state.raw<Candidate>();
  let before = $state<string>();
  let total = $state(0);
  let busy = $state(false);
  let error = $state('');
  let status = $state('');
  let alive = true;
  const privateView = $derived(props.view === 'candidates');
  let previews = $state.raw<Record<string, { spec?: Spec; error?: string }>>({});

  async function run(action: () => Promise<void>) {
    if (busy || !alive) return;
    busy = true;
    status = error = '';
    reviewed = undefined;
    try { await action(); }
    catch (e) { error = e instanceof Error ? e.message : 'Gallery operation not confirmed.'; }
    finally { busy = false; }
  }

  async function previewCandidate(item: CandidateSummary) {
    try {
      const candidate = await api.getCandidate(item);
      if (!alive) return;
      if (!context().canPreview(candidate.spec)) {
        previews = { ...previews, [item.candidate_id]: { error: 'This canvas contains components unavailable in this browser.' } };
        return;
      }
      previews = { ...previews, [item.candidate_id]: { spec: candidate.spec } };
    } catch (e) {
      if (alive) previews = { ...previews, [item.candidate_id]: { error: e instanceof Error ? e.message : 'This candidate could not be previewed.' } };
    }
  }

  async function previewEntry(item: EntrySummary) {
    try {
      const entry = await api.getCatalogEntry(item.entry_id);
      if (!alive) return;
      if (!context().canPreview(entry.spec)) {
        previews = { ...previews, [item.entry_id]: { error: 'This canvas contains components unavailable in this browser.' } };
        return;
      }
      previews = { ...previews, [item.entry_id]: { spec: entry.spec } };
    } catch (e) {
      if (alive) previews = { ...previews, [item.entry_id]: { error: e instanceof Error ? e.message : 'This catalog entry could not be previewed.' } };
    }
  }

  async function load(cursor?: string) {
    if (!alive) return;
    const page = privateView ? await api.listCandidates(cursor) : await api.listCatalog(cursor);
    if ('candidates' in page) {
      candidates = cursor ? [...candidates, ...page.candidates] : page.candidates;
      if (!cursor) previews = {};
      void Promise.all(page.candidates.filter(item => !item.composite_description).map(previewCandidate));
    } else {
      entries = cursor ? [...entries, ...page.entries] : page.entries;
      if (!cursor) previews = {};
      void Promise.all(page.entries.filter(item => !item.composite_description).map(previewEntry));
    }
    before = page.next_before ?? undefined;
    total = page.total;
  }

  function publish(candidate: Candidate) {
    void run(async () => {
      const entry = await api.promoteCandidate(candidate);
      status = `Published “${entry.name}” to the shared catalog.`;
      await load();
    });
  }

  onMount(() => {
    void run(load);
    return () => { alive = false; };
  });
</script>

<section class="panel" aria-label={privateView ? 'Candidate gallery' : 'Active catalog'}>
  <header>
    <h2 class="display">{privateView ? 'My candidates' : 'Shared catalog'} ({total})</h2>
    <button type="button" disabled={busy} onclick={() => void run(load)}>Refresh</button>
  </header>
  {#if privateView}
    <p>Saved drawings are private. Reusable components contain structure only, not the values shown in chat.</p>
    {#each candidates as item (item.candidate_id)}
      <article>
        <strong>{item.name}</strong>
        <small>{new Date(item.created_at).toLocaleString()}</small>
        <button type="button" disabled={busy} onclick={() => void run(async () => {
          const { show } = context();
          const candidate = await api.getCandidate(item);
          if (alive) show(candidate.spec);
        })}>Show</button>
        {#if item.promoted_entry_id}
          <span>Published</span>
        {:else}
          <button type="button" disabled={busy} aria-expanded={reviewed?.candidate_id === item.candidate_id}
            onclick={() => void run(async () => { reviewed = await api.getCandidate(item); })}>Review for publication</button>
        {/if}
        <button type="button" disabled={busy} onclick={() => {
          if (confirm(`Delete the private candidate “${item.name}”? Published entries are not affected.`)) {
            void run(async () => {
              await api.deleteCandidate(item.candidate_id);
              if (alive) context().ondelete();
              await load();
            });
          }
        }}>Delete</button>
        <div class="preview" aria-label={`Preview of ${item.name}`}>
          {#if previews[item.candidate_id]?.spec}
            <svelte:boundary>
              <Canvas spec={previews[item.candidate_id].spec} components={context().components} feeds={context().feeds} label={`Preview of ${item.name}`} compact forma={context().forma} />
              {#snippet failed()}<p role="alert">This candidate could not be previewed.</p>{/snippet}
            </svelte:boundary>
          {:else if previews[item.candidate_id]?.error}
            <p role="alert">{previews[item.candidate_id].error}</p>
          {:else}
            <Busy label="Loading preview" />
          {/if}
        </div>
        {#if reviewed?.candidate_id === item.candidate_id}
          {@const candidate = reviewed}
          <div class="review">
            <svelte:boundary>
              <Canvas spec={candidate.spec} components={context().components} feeds={context().feeds} label="Publication preview" compact forma={context().forma} />
              {#if candidate.description}<p>{candidate.description}</p>{/if}
              {#if isHome(candidate)}
                <p>This copy is a private home choice and cannot be published here.</p>
              {:else if candidate.promoted_entry_id}
                <p>This candidate is already published.</p>
              {:else if Object.keys(candidate.cozo_relations ?? {}).length}
                <p>This candidate includes backend changes. Canvas review alone cannot approve them.</p>
              {:else if !context().canPreview(candidate.spec)}
                <p>This canvas contains components unavailable in this browser. Publication is disabled.</p>
              {:else}
                <p>Publishing shares this view and its embedded data with everyone. Check it for private information.</p>
                <button type="button" disabled={busy} onclick={() => publish(candidate)}>Publish to shared catalog</button>
              {/if}
              {#snippet failed()}<p role="alert">This candidate could not be previewed. Publication is disabled.</p>{/snippet}
            </svelte:boundary>
            <button type="button" onclick={() => (reviewed = undefined)}>Cancel</button>
          </div>
        {/if}
      </article>
    {:else}
      {#if !busy && !error}<p>No saved candidates.</p>{/if}
    {/each}
  {:else}
    {#each entries as item (item.entry_id)}
      <article>
        <strong>{item.name}</strong>
        <small>{new Date(item.promoted_at).toLocaleString()}</small>
        {#if item.description}<span>{item.description}</span>{/if}
        {#if item.composite_description}
          <small>Reusable component · available to chat</small>
        {:else}
        <button type="button" disabled={busy} onclick={() => void run(async () => {
          const { show } = context();
          const entry = await api.getCatalogEntry(item.entry_id);
          if (alive) show(entry.spec);
        })}>Show</button>
        {/if}
        <button type="button" disabled={busy} onclick={() => {
          if (confirm(`Retire “${item.name}” from the shared catalog for everyone?`)) {
            void run(async () => { await api.retireCatalogEntry(item.entry_id); await load(); });
          }
        }}>Retire</button>
        <div class="preview" aria-label={`Preview of ${item.name}`}>
          {#if previews[item.entry_id]?.spec}
            <svelte:boundary>
              <Canvas spec={previews[item.entry_id].spec} components={context().components} feeds={context().feeds} label={`Preview of ${item.name}`} compact forma={context().forma} />
              {#snippet failed()}<p role="alert">This catalog entry could not be previewed.</p>{/snippet}
            </svelte:boundary>
          {:else if previews[item.entry_id]?.error}
            <p role="alert">{previews[item.entry_id].error}</p>
          {:else}
            <Busy label="Loading preview" />
          {/if}
        </div>
      </article>
    {:else}
      {#if !busy && !error}<p>No published entries.</p>{/if}
    {/each}
  {/if}
  {#if before}<button type="button" disabled={busy} onclick={() => void run(() => load(before))}>Load older</button>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
  {#if busy}<Busy label="Working" />{:else}<p role="status">{status}</p>{/if}
</section>

<style>
  header, article { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; padding: .6rem 0; }
  article { border-top: 2px solid var(--ink); overflow-wrap: anywhere; }
  strong, h2 { margin: 0 auto 0 0; }
  .review, .preview { flex: 1 1 100%; min-width: 0; overflow: auto; }
  .preview { border: 2px solid var(--ink); padding: .6rem; background: var(--paper, #fff); }
  button { cursor: pointer; border: 2px solid var(--ink); background: var(--pop-yellow); color: var(--ink); padding: .35rem .6rem; font-weight: 700; }
  button:disabled { cursor: default; opacity: .6; }
</style>
