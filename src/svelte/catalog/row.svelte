<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  let {
    children,
  }: BaseComponentProps<Record<string, never>> = $props();
</script>

<div class="canvas-row">{@render children?.()}</div>
