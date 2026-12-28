<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import Select from './Select.svelte';
  type Item = { label: string; value: string };
  let { props, bindings, emit, on }: BaseComponentProps<{ label: string; items: Item[]; value?: string | null }> = $props();
</script>

<Select props={{ label: props.label, options: props.items, value: props.value }}
  {bindings} {on} emit={() => emit('select')} />
