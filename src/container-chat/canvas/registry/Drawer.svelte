<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import Dialog from './Dialog.svelte';
  const options: BaseComponentProps<{ title: string; description?: string | null; openPath: string }> = $props();
</script>

<Dialog {...options} drawer />
