<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import { localResource } from './Link.svelte';
  let { props }: BaseComponentProps<{ src: string; alt: string; width?: number | null; height?: number | null }> = $props();
  let failed = $state<string>();
</script>
{#if localResource(props.src) && props.src !== failed}
  <img class="panel img" src={props.src} alt={props.alt} width={props.width ?? undefined} height={props.height ?? undefined}
    loading="lazy" decoding="async" onerror={() => failed = props.src} />
{:else}
  <span role="status">Image unavailable: {props.alt}</span>
{/if}
<style>.img { padding: 0; max-width: 100%; display: block; }</style>
