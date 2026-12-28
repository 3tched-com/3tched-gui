<script lang="ts">
  import { tryGetRuntime } from "./runtime.svelte";
  const runtime = tryGetRuntime();
  const views = [
    ["canvas", "Canvas"],
    ["accountability", "Accountability"],
    ["compliance", "Compliance"],
    ["routing", "Schema routing"],
    ["threetched", "threetched"],
  ] as const;
</script>

<nav class="workbench-navigation" aria-label="Identity workspace">
  {#each views as [id, label] (id)}<button
      type="button"
      aria-current={runtime?.view === id ? "page" : undefined}
      aria-pressed={runtime?.view === id}
      onclick={() => { if (runtime) runtime.view = id; }}>{label}</button
    >{/each}
</nav>
