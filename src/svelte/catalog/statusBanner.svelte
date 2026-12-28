<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  let { props }: BaseComponentProps<{ title: string; message: string; tone?: string }> = $props();
</script>

<aside class="canvas-banner" data-tone={props.tone ?? "default"} role="status">
  {#if props.title}<strong>{props.title}</strong>{/if}
  {#if props.message}<p>{props.message}</p>{/if}
</aside>
