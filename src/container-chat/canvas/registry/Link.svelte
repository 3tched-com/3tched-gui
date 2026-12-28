<script lang="ts" module>
  export const workspaceNavigation = Symbol('workspaceNavigation');
  export type WorkspaceNavigation = ReadonlyMap<string, () => void>;

  export function localResource(url: unknown): url is string {
    return typeof url === 'string' && /^(?:\/(?![\/\\])|#)[^\s\\\u0000-\u001f]*$/u.test(url);
  }
</script>

<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import { getContext } from 'svelte';
  const navigation = getContext<(() => WorkspaceNavigation | undefined) | undefined>(workspaceNavigation);
  let { props, on }: BaseComponentProps<{ label: string; href: string }> = $props();
  const local = $derived(navigation?.()?.get(props.href));
  const safe = $derived(navigation?.() ? !!local || props.href === '/compliance' : localResource(props.href));
  function visit(event: MouseEvent) {
    const press = on('press');
    if (press.bound && event.isTrusted) {
      event.preventDefault();
      press.emit();
      return;
    }
    if (!navigation?.() || props.href === '/compliance') return;
    event.preventDefault();
    if (event.isTrusted && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) local?.();
  }
</script>
{#if safe}<a class="link" href={props.href} onclick={visit}>{props.label}</a>{:else}<span class="link off">{props.label}</span>{/if}
<style>.link { color: var(--pop-blue); font-weight: 700; text-decoration: underline 3px; } .off { color: inherit; text-decoration: none; }</style>
