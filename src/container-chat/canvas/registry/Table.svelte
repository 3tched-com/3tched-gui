<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import { stripCapabilities } from '../../catalog/runnable';
  type Col = { key?: string; label?: string; header?: string } | string;
  let { props }: BaseComponentProps<{ columns: Col[]; rows: Record<string, unknown>[] | unknown[][]; caption?: string | null }> = $props();
  const cols = $derived((props.columns ?? []).map(c => typeof c === 'string' ? { key: c, label: c } : { key: c.key ?? '', label: c.label ?? c.header ?? c.key ?? '' }));
  const rows = $derived(stripCapabilities(props.rows ?? []));
  const cell = (r: Record<string, unknown> | unknown[], index: number, key: string) => String((Array.isArray(r) ? r[index] : r[key]) ?? '');
</script>

<div class="table-scroll">
  <table class="panel tbl">
    {#if props.caption}<caption class="display">{props.caption}</caption>{/if}
    <thead><tr>{#each cols as c, ci (ci)}<th class="display" scope="col">{c.label}</th>{/each}</tr></thead>
    <tbody>
      {#each rows as row, ri (ri)}
        <tr>{#each cols as c, ci (ci)}<td>{cell(row, ci, c.key)}</td>{/each}</tr>
      {:else}
        <tr><td colspan={Math.max(1, cols.length)}>No records to display.</td></tr>
      {/each}
    </tbody>
  </table>
</div>
<style>.table-scroll { max-width: 100%; overflow-x: auto; } .tbl { overflow-wrap: break-word; border-collapse: collapse; width: 100%; box-sizing: border-box; box-shadow: none; margin-top: 0.5rem; } th, td { border: 2px solid var(--ink); padding: 0.35rem 0.6rem; text-align: left; } th { background: var(--pop-yellow); }</style>
