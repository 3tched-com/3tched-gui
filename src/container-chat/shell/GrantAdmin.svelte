<script lang="ts">
  import Busy from './Busy.svelte';
  import { onMount } from 'svelte';
  import { getDesktopSession } from '../app/session';
  import { assignments, confirmed, readGrants, type Change, type GrantView } from './grants';

  let { props: _props }: { props: Record<string, never> } = $props();
  const session = getDesktopSession()();
  const controller = new AbortController();
  let data = $state.raw<GrantView>();
  let selected = $state('');
  let search = $state('');
  let filter = $state('all');
  let limit = $state(30);
  let pending = $state.raw<Change>();
  let busy = $state(false);
  let notice = $state('');
  const subject = $derived(data?.subjects.find(s => s.id === selected));
  const rows = $derived(data && subject ? assignments(data, subject) : []);
  const review = $derived(rows.find(row => row.id === pending?.capability));
  const query = $derived(search.trim().toLowerCase());
  const visible = $derived(rows.filter(row => {
    if (filter === 'direct' && !row.direct) return false;
    if (filter === 'inherited' && !row.inherited.length) return false;
    if (filter === 'available' && (row.direct || !row.editable)) return false;
    return !query || row.id.toLowerCase().includes(query) || row.entries.some(e =>
      [e.plugin, e.purpose, e.description].some(v => v.toLowerCase().includes(query)));
  }));

  async function load(change?: Change) {
    if (!session || busy) return;
    busy = true;
    pending = undefined;
    notice = '';
    const signal = controller.signal;
    try {
      const receipt = change ? await session.call('elevation', 'change_grant', change, signal) : undefined;
      data = readGrants(await session.call('elevation', 'inspect_grants', {}, signal));
      if (!data.subjects.some(s => s.id === selected)) selected = data.subjects[0]?.id ?? '';
      if (receipt && change) {
        if (!confirmed(receipt, change, data)) throw new Error('Grant changed during readback');
        notice = `${change.grant ? 'Granted' : 'Revoked'} ${change.capability} for ${change.target}.`;
      }
    } catch {
      data = undefined;
      notice = change ? 'Change not confirmed. Refresh grants before deciding whether to try again.' :
        'Grants unavailable. This view requires ROOT or SUPERADMIN access and a current connection.';
    } finally { busy = false; }
  }

  onMount(() => {
    void load();
    return () => controller.abort();
  });
</script>

<section aria-labelledby="grants-title" aria-busy={busy}>
  <header>
    <h2 id="grants-title">Grants & capabilities</h2>
    <button type="button" disabled={busy} onclick={() => load()}>Refresh grants</button>
  </header>
  {#if busy}<Busy label="Reading the current grants" />{:else}<p role="status">{notice}</p>{/if}
  {#if data}
    <label>Identity or group
      <select bind:value={selected} disabled={busy || !!pending} onchange={() => { limit = 30; notice = ''; }}>
        {#each data.subjects as target (target.id)}
          <option value={target.id}>{target.alias ? `${target.alias} · ` : ''}{target.id}</option>
        {/each}
      </select>
    </label>
    {#if subject}
      <p>{subject.groups.length ? `Member of ${subject.groups.join(', ')}. ` : ''}{subject.direct.length} direct grants.
        {#if !subject.editable}Protected target · read only.{/if}</p>
      {#if pending && review}
        <div class="review" role="group" aria-label="Review change">
          <h3>{pending.grant ? 'Grant' : 'Revoke'} direct access?</h3>
          <p><strong>{pending.capability}</strong> · {pending.target}</p>
          {#if review.inherited.length}<p>Access remains through {review.inherited.join(', ')}.</p>{/if}
          {#if pending.target.startsWith('$')}<p>This changes access for all members of this group.</p>{/if}
          <button type="button" onclick={() => pending = undefined}>Cancel</button>
          <button class="confirm" type="button" onclick={(event) => { if (event.isTrusted && pending) void load(pending); }}>
            Confirm {pending.grant ? 'grant' : 'revocation'}
          </button>
        </div>
      {:else}
        <div class="filters">
          <label>Find a capability<input type="search" bind:value={search} oninput={() => limit = 30} placeholder="Name, plugin or purpose" /></label>
          <label>Access<select bind:value={filter} onchange={() => limit = 30}>
            <option value="all">All</option><option value="direct">Direct</option>
            <option value="inherited">Inherited</option><option value="available">Grantable</option>
          </select></label>
        </div>
        <p>{visible.length} matching capabilities</p>
        <ul>
          {#each visible.slice(0, limit) as row (row.id)}
            <li>
              <strong>{row.id}</strong>
              <p>{row.direct ? 'Direct' : 'No direct grant'}{row.inherited.length ? ` · Inherited from ${row.inherited.join(', ')}` : ''}</p>
              {#each row.entries as entry (entry.plugin)}
                <small>{entry.plugin} · {entry.purpose || 'No purpose declared'} · Subsidiary: {entry.subsidiary ? 'yes' : 'no'}</small>
                <p>{entry.description}</p>
              {:else}<p>Not in the current sealed catalog.</p>{/each}
              {#if row.editable}
                <button type="button" disabled={busy} aria-label={`${row.direct ? 'Revoke' : 'Grant'} ${row.id}`}
                  onclick={() => { if (data) pending = { generation: data.generation, catalog: data.catalog, target: selected, capability: row.id, grant: !row.direct }; }}>
                  {row.direct ? 'Revoke direct' : 'Grant direct'}
                </button>
              {/if}
            </li>
          {/each}
        </ul>
        {#if visible.length > limit}<button type="button" onclick={() => limit += 30}>Show more</button>{/if}
      {/if}
    {/if}
  {/if}
</section>

<style>
  section { color: var(--ink, #111); background: var(--paper, white); padding: 1rem; border: 3px solid; overflow-wrap: anywhere; }
  header, .filters { display: flex; flex-wrap: wrap; align-items: end; gap: .75rem; justify-content: space-between; }
  h2, h3, ul { margin: 0; padding: 0; }
  label { display: grid; gap: .25rem; font-weight: 800; min-width: 0; }
  .filters label:first-child { flex: 1 1 14rem; }
  button, select, input { min-width: 0; max-width: 100%; background: var(--paper, white); color: inherit; border: 2px solid; padding: .5rem; font: inherit; }
  button { cursor: pointer; font-weight: 800; }
  button:disabled { opacity: .6; cursor: wait; }
  button:hover:not(:disabled), .confirm { background: #ffe047; color: #141414; }
  p { margin: .45rem 0; }
  li { list-style: none; padding: .9rem 0; border-top: 2px solid; }
  .review { margin-top: 1rem; padding: 1rem; border: 3px solid; box-shadow: 4px 4px currentColor; }
</style>
