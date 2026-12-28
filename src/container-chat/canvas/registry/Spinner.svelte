<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  let { props }: BaseComponentProps<{ size?: string | null; label?: string | null }> = $props();
</script>
<span class="display spinner" data-size={props.size} role="status">{props.label ?? 'Loading…'}</span>
<style>
  .spinner { display: inline-flex; gap: .55rem; align-items: center; padding: .3rem .6rem; width: fit-content; }
  .spinner::before {
    content: ''; flex: none; width: 1em; height: 1em; border-radius: 50%;
    border: .15em solid currentColor; border-inline-end-color: transparent;
  }
  [data-size='sm']::before { font-size: .75rem; }
  [data-size='lg']::before { font-size: 1.5rem; }
  @media (prefers-reduced-motion: no-preference) {
    .spinner::before { animation: spin .9s linear infinite; }
  }
  @keyframes spin { to { transform: rotate(1turn); } }
</style>
