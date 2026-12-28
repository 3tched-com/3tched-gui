<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  let { props }: BaseComponentProps<{ label: string; value: string | number | boolean; kind?: string }> = $props();
  const display = $derived(
    typeof props.value === "string" || typeof props.value === "number" || typeof props.value === "boolean"
      ? String(props.value)
      : props.value == null
        ? ""
        : JSON.stringify(props.value),
  );
</script>

<div class="canvas-kv" data-kind={props.kind ?? "text"}>
  <span>{props.label}</span>
  <code>{display}</code>
</div>
