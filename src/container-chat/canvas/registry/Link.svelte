<script lang="ts" module>
  export const workspaceNavigation = Symbol('workspaceNavigation');
  export type WorkspaceNavigation = ReadonlyMap<string, () => void>;
</script>

<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import { getContext } from 'svelte';
  const navigation = getContext<(() => WorkspaceNavigation | undefined) | undefined>(workspaceNavigation);
  let { props }: BaseComponentProps<{ label: string; href: string }> = $props();
  const local = $derived(navigation?.()?.get(props.href));
  const safe = $derived(typeof props.href === 'string' &&
    (navigation?.() ? !!local || props.href === '/compliance' : /^(?:\/(?![\/\\])|#)[^\s\\]*$/u.test(props.href)));
  function visit(event: MouseEvent) {
    if (!navigation?.() || props.href === '/compliance') return;
    event.preventDefault();
    if (event.isTrusted && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) local?.();
  }
</script>
{#if safe}<a class="link" href={props.href} onclick={visit}>{props.label}</a>{:else}<span class="link off">{props.label}</span>{/if}
<style>.link { color: var(--pop-blue); font-weight: 700; text-decoration: underline 3px; } .off { color: inherit; text-decoration: none; }</style>
