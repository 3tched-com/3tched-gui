<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import { localResource } from './Link.svelte';
  let { props }: BaseComponentProps<{ src?: string | null; name: string; size?: string | null }> = $props();
  let failed = $state<string | null>();
  const initials = $derived((props.name ?? '?').split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase());
</script>
<span class="avatar display" data-size={props.size ?? 'md'} title={props.name}>
  {#if localResource(props.src) && props.src !== failed}
    <img src={props.src} alt={props.name} loading="lazy" onerror={() => failed = props.src} />
  {:else}
    {initials}
  {/if}
</span>
<style>.avatar { display: inline-grid; place-items: center; width: 2.6rem; height: 2.6rem; border: var(--outline); border-radius: 50%; background: var(--pop-yellow); overflow: hidden; } [data-size='lg'] { width: 4rem; height: 4rem; } [data-size='sm'] { width: 1.8rem; height: 1.8rem; } img { width: 100%; height: 100%; object-fit: cover; }</style>
