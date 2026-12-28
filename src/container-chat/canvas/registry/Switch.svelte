<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import Checkbox from './Checkbox.svelte';
  const options: BaseComponentProps<{ label?: string | null; name: string; checked?: boolean | null }> = $props();
</script>

<Checkbox {...options} asSwitch />
