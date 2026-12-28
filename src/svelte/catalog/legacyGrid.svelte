<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { AppCatalog } from "../../json-render/catalog/catalog";
  let { children }: BaseComponentProps<InferComponentProps<AppCatalog, "grid">> = $props();
</script>

<div class="canvas-grid">
  {@render children?.()}
</div>
