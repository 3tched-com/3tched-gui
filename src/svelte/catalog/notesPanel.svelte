<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { ChatCatalog } from "../../json-render/catalog/chat-catalog";
  let { props }: BaseComponentProps<InferComponentProps<ChatCatalog, "notesPanel">> = $props();
</script>

<section class="canvas-notes" aria-label={props.title ?? "Notes"}>
  {#if props.title}<h3>{props.title}</h3>{/if}
  {#if props.subtitle}<p>{props.subtitle}</p>{/if}
  <dl>
    {#each props.notes as note, index (index)}
      <div>
        <dt>{note.title}</dt>
        <dd>{note.desc}</dd>
      </div>
    {/each}
  </dl>
</section>
