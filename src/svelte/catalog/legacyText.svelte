<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { AppCatalog } from "../../json-render/catalog/catalog";
  let { props }: BaseComponentProps<InferComponentProps<AppCatalog, "text">> =
    $props();
</script>

<p class="canvas-copy">{props.text}</p>
