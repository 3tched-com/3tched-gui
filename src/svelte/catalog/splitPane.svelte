<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  let { props, children }: BaseComponentProps<{ direction?: "horizontal" | "vertical" }> = $props();
  const direction = $derived(props.direction ?? "horizontal");
</script>

<div class={`canvas-split canvas-split--${direction}`}>
  {@render children?.()}
</div>
