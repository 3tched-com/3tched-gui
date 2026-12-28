<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { AppCatalog } from "../../json-render/catalog/catalog";
  let { props }: BaseComponentProps<InferComponentProps<AppCatalog, "badge">> =
    $props();
</script>

<span class={`canvas-badge canvas-badge--${props.tone ?? "default"}`}
  >{props.text ?? props.label}</span
>
