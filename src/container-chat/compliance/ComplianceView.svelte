<script lang="ts">
  import type { Spec } from '@json-render/svelte';
  import Canvas from '../canvas/Canvas.svelte';
  import type { SealedComponent } from '../catalog/sealed-catalog';

  import { comicCatalogComponents } from '../catalog/comic-components';

  let { components, error }: { components?: SealedComponent[]; error?: string } = $props();
  const navigation: Spec = { root: 'navigation', elements: {
    navigation: { type: 'ContainerNavigation', props: { current: 'compliance' } }
  } };
  const spec = {
    root: 'compliance-root',
    elements: {
      'compliance-root': { type: 'CompliancePage', props: {} },
    },
  } as unknown as Spec;
</script>

<Canvas spec={navigation} components={comicCatalogComponents} label="Identity pages" compact />
{#if components}
  <Canvas {spec} {components} label="Compliance workspace" />
{:else if error}
  <p role="alert">Compliance unavailable: {error}</p>
{:else}
  <p role="status">Loading the sealed catalog for compliance…</p>
{/if}
