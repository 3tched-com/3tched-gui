<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  let {
    children,
  }: BaseComponentProps<Record<string, never>> =
    $props();
</script>

<div class="catalog-stack">
  {@render children?.()}
</div>
