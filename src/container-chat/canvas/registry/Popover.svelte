<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  let { props }: BaseComponentProps<{ trigger: string; content: string }> = $props();
  const id = $props.id();
</script>

<span class="pop">
  <button type="button" class="display" popovertarget={id}>{props.trigger}</button>
  <span {id} class="panel body" popover="auto">{props.content}</span>
</span>
<style>
  .body { color: inherit; max-width: min(28rem, calc(100vw - 2rem)); max-height: 65dvh; overflow: auto; }
</style>
