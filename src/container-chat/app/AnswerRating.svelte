<script lang="ts">
  import { getDesktopSession, isRefused } from './session';
  import Icon from '../shell/Icon.svelte';

  /** `turn` is the answer's own receipt. The server offers one only for a turn it recorded. */
  let { props }: { props: { turn: string } } = $props();
  const read = getDesktopSession();
  let rated = $state<boolean>();
  let busy = $state(false);
  let note = $state('');

  async function rate(up: boolean) {
    const session = read();
    if (busy || rated === up || !session) return;
    busy = true;
    note = '';
    try {
      const receipt = await session.call('agents', 'rate_chat_turn', { operation_id: props.turn, up });
      if (receipt.outcome === 'completed' && !receipt.error) rated = up;
      else note = 'The rating could not be confirmed.';
    } catch (error) {
      note = isRefused(error) ? 'This answer can’t be rated.' : 'The rating could not be confirmed.';
    } finally { busy = false; }
  }
</script>

<div class="rate" role="group" aria-label="Rate this answer">
  <button type="button" aria-label="Good answer" title="Good answer" aria-pressed={rated === true} disabled={busy} onclick={() => rate(true)}><Icon name="ThumbsUp" size="1rem" /></button>
  <button type="button" aria-label="Bad answer" title="Bad answer" aria-pressed={rated === false} disabled={busy} onclick={() => rate(false)}><Icon name="ThumbsDown" size="1rem" /></button>
  <span role="status">{note || (rated === undefined ? '' : 'Thanks, that helps me learn.')}</span>
</div>

<style>
  .rate { display: flex; align-items: center; gap: .35rem; margin-top: .4rem; font-size: .8rem; }
  button { display: inline-flex; padding: .3rem; color: var(--ink); background: var(--paper); border: 2px solid var(--ink); border-radius: 8px; cursor: pointer; }
  button:hover, button:focus-visible, button[aria-pressed='true'] { background: var(--pop-yellow); }
  button:disabled { opacity: .6; cursor: default; }
</style>
