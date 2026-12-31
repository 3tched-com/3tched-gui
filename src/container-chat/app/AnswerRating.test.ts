import { expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '../../test/native';
import { ReceiptError } from '../door/types';
import Desktop from '../shell/Desktop.svelte';
import { Session } from './session';

it('offers a rating only for a recorded answer and sends the receipt it names', async () => {
  const turn = '6f1c2c4e-0a6b-4d8e-9b1f-2a3c4d5e6f70';
  let rate: string | null = null;
  let refuse = false;
  const rated: unknown[] = [];
  let end!: () => void;
  const untilClosed = new Promise<void>(resolve => { end = resolve; });
  const session = new Session({
    async callMethod(_plugin, method, args) {
      switch (method) {
        case 'get_context': return { outcome: 'completed', result: { mode: 'personal', allowed_modes: ['personal'] } };
        case 'list_components': return { outcome: 'completed', result: { components: [{ name: 'Heading', props_schema: { type: 'object' } }] } };
        case 'list_candidates': return { outcome: 'completed', result: { candidates: [], total: 0 } };
        case 'rate_chat_turn':
          if (refuse) throw new ReceiptError({ outcome: 'refused', success: false }, 'no retained preparation');
          rated.push(args);
          return { outcome: 'completed', success: true, result: {} };
        default: throw new Error(`Unexpected call: ${method}`);
      }
    }
  }, async function* () {
    yield { kind: 'heartbeat', catalog_hash: 'catalog', plugin_id: '', object_path: '', state_generation: 1n };
    await untilClosed;
  });
  const feed = session.run();
  vi.stubGlobal('fetch', async () => new Response([
    { type: 'start' }, { type: 'text-start', id: 't' }, { type: 'text-delta', id: 't', delta: 'Hello there' }, { type: 'text-end', id: 't' },
    { type: 'finish', messageMetadata: { status: 'complete', model: 'm', rate } }
  ].map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n',
    { headers: { 'content-type': 'text/event-stream', 'x-vercel-ai-ui-message-stream': 'v1' } }));
  try {
    render(Desktop, { session, openChat: true });
    const input = await screen.findByRole('textbox', { name: 'Message' });
    const send = async (count: number) => {
      fireEvent.input(input, { target: { value: `Hi ${count}` } });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      await waitFor(() => expect(screen.getAllByText('Hello there')).toHaveLength(count));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled());
    };
    await send(1);
    expect(screen.queryByRole('group', { name: 'Rate this answer' })).toBeNull();
    rate = turn;
    await send(2);
    const down = screen.getByRole('button', { name: 'Bad answer' });
    fireEvent.click(down);
    await waitFor(() => expect(down).toHaveAttribute('aria-pressed', 'true'));
    expect(rated).toEqual([{ operation_id: turn, up: false }]);
    fireEvent.click(down);
    expect(rated).toHaveLength(1);
    refuse = true;
    fireEvent.click(screen.getByRole('button', { name: 'Good answer' }));
    await screen.findByText('This answer can’t be rated.');
    expect(down).toHaveAttribute('aria-pressed', 'true');
  } finally {
    cleanup();
    end();
    vi.unstubAllGlobals();
    await feed;
  }
});
