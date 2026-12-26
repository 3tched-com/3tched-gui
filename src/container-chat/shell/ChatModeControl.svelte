<script lang="ts">
  import { CHAT_MODES, type ChatMode } from '../../chat/chat-mode';
  import type { Session } from '../app/session';

  let { session }: { session: Session } = $props();
  const context = $derived(session.context);
  const revision = $derived(session.contextRevision);
  const active = $derived(session.active);
  let note = $state('');
  let contextError = $state('');
  $effect(() => {
    $revision;
    contextError = '';
    let current = true;
    void session.readContext().catch((error: unknown) => {
      if (current) contextError = error instanceof Error ? error.message : 'Chat context unavailable.';
    });
    return () => { current = false; };
  });

  const modes = $derived(CHAT_MODES.filter(entry => $context?.allowed.includes(entry.id)));

  async function pickMode(mode: ChatMode) {
    const here = $context;
    if ($active || !here?.allowed.includes(mode)) return;
    note = 'Selecting chat mode…';
    try {
      await session.selectContext(mode, mode === 'project' ? here.project : undefined);
      note = '';
    } catch (error) {
      note = `Mode selection not confirmed: ${(error as Error).message}`;
    }
  }
</script>

<fieldset class="mode" aria-label="Chat mode">
  <legend>Mode</legend>
  {#each modes as entry (entry.id)}
    <label><input type="radio" name="chat-mode" checked={$context?.mode === entry.id}
      disabled={!!$active || (entry.id === 'project' && !$context?.project)}
      onchange={() => void pickMode(entry.id)} />{$context?.labels?.[entry.id] ?? entry.label}</label>
  {/each}
  <span role="status">{$context ? note : contextError || 'Reading current chat mode…'}</span>
</fieldset>

<style>
  .mode { margin: 0; padding: .2rem .65rem .4rem; border: 0; background: var(--paper); font-size: .85rem; font-weight: 700; }
  .mode label { display: inline-flex; gap: 0.3rem; align-items: center; margin-right: 0.8rem; cursor: pointer; }
</style>
