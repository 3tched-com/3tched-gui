<script lang="ts">
  // The container door's chat. The page is this origin, and the container is
  // the identity, so nothing here mints or sends a credential.
  import { onMount } from "svelte";
  import Desktop from "./shell/Desktop.svelte";
  import ComplianceView from "./compliance/ComplianceView.svelte";
  import { Session } from "./app/session";
  import { createDoor } from "./door/client";
  import "./comic/comic.css";

  let { openChat = false, path = '' }: { openChat?: boolean; path?: string } = $props();
  const compliance = $derived(path.replace(/^\/+|\/+$/g, '') === 'compliance');
  let session = $state<Session | null>(null);
  const catalog = $derived(session?.catalog);
  onMount(() => {
    const abort = new AbortController();
    const { door, subscribe } = createDoor({ baseUrl: window.location.origin });
    session = new Session(door, subscribe);
    void session.run(abort.signal);
    return () => {
      abort.abort();
      session?.stop();
    };
  });
</script>

{#if compliance}
  <ComplianceView components={$catalog?.components} error={$catalog?.error} />
{:else}
  {#key session}
    <Desktop {session} {openChat} />
  {/key}
{/if}
