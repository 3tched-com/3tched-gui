<script lang="ts">
  import { icons, type IconName } from './icons';
  let { name, size = '1.2em' }: { name: IconName; size?: string } = $props();
</script>

<svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width="2.25"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
  {#each icons[name] as [tag, attributes], index (index)}
    <svelte:element this={tag} xmlns="http://www.w3.org/2000/svg" {...attributes} />
  {/each}
</svg>

<style>svg { flex: none; }</style>
