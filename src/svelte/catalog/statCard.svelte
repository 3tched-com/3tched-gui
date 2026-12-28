<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  let { props }: BaseComponentProps<{
    label: string;
    value: string | number;
    sub?: string;
    variant?: string;
    unit?: string | null;
    trend?: "up" | "down" | "flat" | null;
  }> = $props();
</script>

<section class="canvas-stat-card" data-tone={props.variant ?? "default"} aria-label={props.label}>
  <span>{props.label}</span>
  <strong>{props.value}{#if props.unit} {props.unit}{/if}</strong>
  {#if props.trend}<small>Trend: {props.trend}</small>{/if}
  {#if props.sub}<small>{props.sub}</small>{/if}
</section>
