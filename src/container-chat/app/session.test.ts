import { get } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import type { PickerOptions } from '../../chat/native-routing';
import { createDoor } from '../door/client';
import { ReceiptError, type Door, type Receipt } from '../door/types';
import { Session } from './session';

const personal = { mode: 'personal', allowed_modes: ['personal', 'project'] };
const project = { ...personal, mode: 'project', project_id: 'p1' };
const offered: PickerOptions = {
  modes: [{ id: 'project', label: 'Project' }, { id: 'personal', label: 'Personal' }],
  providers: [{ key: 'family', label: 'Family' }],
  can_select: true, help: ''
};
const binding = { mode: 'project', provider: 'family', model: 'configured' } as const;
const completed = (result: unknown): Receipt => ({ outcome: 'completed', result });

function setup() {
  const callMethod = vi.fn<Door['callMethod']>();
  const session = new Session({ callMethod }, () => { throw new Error('Unexpected subscription.'); });
  return { session, callMethod };
}

it('coalesces reseals behind one catalog read without starving chat or publishing stale components', async () => {
  const first = Promise.withResolvers<Receipt>();
  const latest = Promise.withResolvers<Receipt>();
  const last = Promise.withResolvers<Receipt>();
  const reads = [first, latest, last];
  const settled = Promise.withResolvers<void>();
  const reseal = Promise.withResolvers<void>();
  const end = Promise.withResolvers<void>();
  const abort = new AbortController();
  const frame = (catalog_hash: string) => ({
    kind: 'heartbeat' as const, catalog_hash, plugin_id: '', object_path: '', state_generation: 1n,
  });
  let generation = 0;
  const session = new Session({
    async callMethod(_plugin, method) {
      if (method === 'get_context') return completed(personal);
      if (method === 'list_components') return reads.shift()!.promise;
      throw new Error(`Unexpected call: ${method}`);
    }
  }, async function* () {
    yield frame(String(++generation));
    if (generation < 4) yield frame(String(generation + 1));
    else if (generation === 4) {
      settled.resolve();
      await reseal.promise;
      yield frame('5');
    } else await end.promise;
  });
  const published: string[] = [];
  const unsubscribe = session.catalog.subscribe(({ components }) => {
    if (components) published.push(components[0].name);
  });
  const listed = (name: string) => completed({ components: [{ name, props_schema: { type: 'object' } }] });
  const feed = session.run(abort.signal);
  try {
    await settled.promise;
    expect(reads).toHaveLength(2);
    await expect(session.turnMode()).resolves.toBe('personal');
    first.resolve(listed('Obsolete'));
    latest.resolve(listed('Current'));
    // The list is published once for drawings and again with its actions.
    await vi.waitFor(() => expect([...new Set(published)]).toEqual(['Current']));

    reseal.resolve();
    await vi.waitFor(() => expect(reads).toHaveLength(0));
    expect(get(session.catalog).components).toBeUndefined();
    abort.abort();
    last.resolve(listed('After unmount'));
    end.resolve();
    await feed;
    expect([...new Set(published)]).toEqual(['Current']);
  } finally {
    abort.abort();
    reseal.resolve();
    end.resolve();
    unsubscribe();
  }
});

it('reconnects after a dropped response body but stops on an invalid gRPC response', async () => {
  vi.useFakeTimers();
  const fetch = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response(new ReadableStream({
      start(controller) { controller.error(new TypeError('connection reset')); }
    }), { headers: { 'content-type': 'application/grpc-web+proto' } }))
    .mockRejectedValueOnce(new TypeError('connection refused'))
    .mockResolvedValueOnce(new Response('bad response', { headers: { 'content-type': 'text/html' } }));
  try {
    const { subscribe } = createDoor({ baseUrl: 'https://example.test' });
    const methods: string[] = [];
    const session = new Session({
      async callMethod(_plugin, method) {
        methods.push(method);
        return completed({ components: [{ name: 'Text', props_schema: {} }] });
      }
    }, subscribe);
    const feed = session.run();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(get(session.picker)).toMatch(/reconnect/i);
    await vi.runAllTimersAsync();
    await feed;
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(methods.filter(m => m === 'list_components')).toHaveLength(3);
    expect(methods.filter(m => m === 'list_actions')).toHaveLength(3);
    expect(session.status).toBe('error');
    expect(get(session.picker)).toContain('INTERNAL');
  } finally {
    fetch.mockRestore();
    vi.useRealTimers();
  }
});

it('subscribes only to the chat plugins without schemas after the session starts', async () => {
  const abort = new AbortController();
  const calls: { ids: string[]; includeSchema?: boolean }[] = [];
  const session = new Session({
    async callMethod(_plugin, method) {
      if (method === 'list_components') return completed({ components: [{ name: 'Text', props_schema: {} }] });
      return completed({});
    }
  }, async function* (ids, signal, _tags, includeSchema) {
    calls.push({ ids: [...ids], includeSchema });
    await new Promise<void>(resolve => {
      if (!signal || signal.aborted) return resolve();
      signal.addEventListener('abort', () => resolve(), { once: true });
    });
  });
  const feed = session.run(abort.signal);
  const stopAreas = session.watchAreas();
  try {
    await vi.waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(1));
    expect(calls).toEqual([{ ids: ['threetched', 'json_render'], includeSchema: false }]);
  } finally {
    stopAreas();
    abort.abort();
    session.stop();
    await feed;
  }
});

it('ends every feed when logout is reported, even if the page stays open', async () => {
  const opened: AbortSignal[] = [];
  let loggedOut = false;
  const session = new Session({
    async callMethod(_plugin, method) {
      if (loggedOut) throw Object.assign(new Error('login ended'), { code: 'UNAUTHENTICATED' });
      if (method === 'list_components') return completed({ components: [{ name: 'Text', props_schema: {} }] });
      return completed({});
    },
  }, async function* (_ids, signal) {
    if (signal) opened.push(signal);
    await new Promise<void>(resolve => {
      if (!signal || signal.aborted) return resolve();
      signal.addEventListener('abort', () => resolve(), { once: true });
    });
  });
  const feed = session.run();
  const stopAreas = session.watchAreas();
  const stopDesktop = session.watchDesktop();
  const stopConfirmations = session.watchConfirmations();
  try {
    await vi.waitFor(() => expect(opened.length).toBeGreaterThanOrEqual(3));
    loggedOut = true;
    await expect(session.readAreas()).resolves.toBeUndefined();
    expect(opened.every(signal => signal.aborted)).toBe(true);
    await feed;
    expect(session.status).toBe('stopped');
  } finally {
    stopAreas();
    stopDesktop();
    stopConfirmations();
    session.stop();
  }
});

it('ends every feed when the chat stream closes cleanly', async () => {
  const opened: AbortSignal[] = [];
  const closeChat = Promise.withResolvers<void>();
  const session = new Session({
    async callMethod(_plugin, method) {
      if (method === 'list_components') return completed({ components: [{ name: 'Text', props_schema: {} }] });
      return completed({});
    },
  }, async function* (ids, signal) {
    if (signal) opened.push(signal);
    if (ids[0] === 'threetched') {
      await closeChat.promise;
      return;
    }
    await new Promise<void>(resolve => {
      if (!signal || signal.aborted) return resolve();
      signal.addEventListener('abort', () => resolve(), { once: true });
    });
  });
  const feed = session.run();
  const stopAreas = session.watchAreas();
  const stopDesktop = session.watchDesktop();
  const stopConfirmations = session.watchConfirmations();
  try {
    await vi.waitFor(() => expect(opened.length).toBeGreaterThanOrEqual(3));
    closeChat.resolve();
    await feed;
    expect(opened.every(signal => signal.aborted)).toBe(true);
    expect(session.status).toBe('stopped');
  } finally {
    stopAreas();
    stopDesktop();
    stopConfirmations();
    closeChat.resolve();
    session.stop();
  }
});

it('ends every feed this session opened when the session stops', async () => {
  const abort = new AbortController();
  const opened: AbortSignal[] = [];
  const session = new Session({
    async callMethod(_plugin, method) {
      if (method === 'list_components') return completed({ components: [{ name: 'Text', props_schema: {} }] });
      return completed({});
    },
  }, async function* (_ids, signal) {
    if (signal) opened.push(signal);
    await new Promise<void>(resolve => {
      if (!signal || signal.aborted) return resolve();
      signal.addEventListener('abort', () => resolve(), { once: true });
    });
  });
  const feed = session.run(abort.signal);
  const stopAreas = session.watchAreas();
  const stopDesktop = session.watchDesktop();
  const stopConfirmations = session.watchConfirmations();
  try {
    await vi.waitFor(() => expect(opened.length).toBeGreaterThanOrEqual(3));
    session.stop();
    expect(opened.every(signal => signal.aborted)).toBe(true);
    await feed;
    expect(session.status).toBe('stopped');
  } finally {
    stopAreas();
    stopDesktop();
    stopConfirmations();
    abort.abort();
    session.stop();
  }
});

it('cancels a pending reconnect on unmount without reloading the catalog', async () => {
  vi.useFakeTimers();
  const abort = new AbortController();
  const callMethod = vi.fn<Door['callMethod']>().mockResolvedValue(completed({ components: [] }));
  const subscribe = vi.fn(() => { throw Object.assign(new Error('offline'), { code: 'UNAVAILABLE' }); });
  try {
    const session = new Session({ callMethod }, subscribe);
    const feed = session.run(abort.signal);
    await vi.advanceTimersByTimeAsync(0);
    expect(get(session.picker)).toMatch(/reconnect/i);
    abort.abort();
    await feed;
    expect(session.status).toBe('stopped');
    expect(vi.getTimerCount()).toBe(0);
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(callMethod.mock.calls.map(([, method]) => method)).toEqual(['list_components']);
  } finally {
    abort.abort();
    vi.useRealTimers();
  }
});

it('stops on an authorization failure without exposing private error text', async () => {
  const subscribe = vi.fn(() => {
    throw Object.assign(new Error('private backend detail'), { code: 'PERMISSION_DENIED' });
  });
  const session = new Session({ callMethod: async () => completed({}) }, subscribe);
  await session.run();
  expect(subscribe).toHaveBeenCalledTimes(1);
  expect(get(session.picker)).toContain('PERMISSION_DENIED');
  expect(get(session.picker)).not.toContain('private backend detail');
});

it('bounds retries even when each interrupted hydration delivered initial frames', async () => {
  vi.useFakeTimers();
  let opens = 0;
  try {
    const session = new Session({ callMethod: async () => completed({}) }, async function* () {
      if (++opens > 20) throw new Error('Unbounded retry');
      yield { kind: 'initial', plugin_id: 'project', object_path: '/', state_generation: 1n, catalog_hash: 'cat' };
      throw Object.assign(new Error('lost cursor'), { code: 'DATA_LOSS' });
    });
    const feed = session.run();
    await vi.advanceTimersByTimeAsync(0);
    expect(opens).toBe(1);
    await vi.advanceTimersByTimeAsync(40_000);
    expect(opens).toBeGreaterThan(1);
    expect(session.status).toBe('connecting');
    await vi.runAllTimersAsync();
    await feed;
    expect(get(session.picker)).toContain('DATA_LOSS');
    expect(session.status).toBe('error');
  } finally {
    vi.useRealTimers();
  }
});

it('keeps the previous project available for chat after a refused switch', async () => {
  const { session, callMethod } = setup();
  callMethod.mockResolvedValueOnce(completed(project))
    .mockRejectedValueOnce(new ReceiptError({ outcome: 'refused' }, 'Denied'));
  await session.readContext();
  await expect(session.selectContext('project', 'p2')).rejects.toThrow('Denied');
  expect(get(session.context)).toMatchObject({ mode: 'project', project: 'p1' });
  await expect(session.turnMode()).resolves.toBe('project');
  expect(callMethod).toHaveBeenCalledTimes(2);
});

it.each([
  new ReceiptError({ outcome: 'outcome_unknown' }, 'Unreadable'),
  new Error('Disconnected'),
  completed({ mode: 'project', project_id: 'another-project' }),
])('reconciles an uncertain switch with a read, not another write: %s', async failure => {
  const { session, callMethod } = setup();
  callMethod.mockResolvedValueOnce(completed(personal));
  if (failure instanceof Error) callMethod.mockRejectedValueOnce(failure);
  else callMethod.mockResolvedValueOnce(failure);
  callMethod.mockResolvedValueOnce(completed(project));
  await session.readContext();
  await expect(session.selectContext('project', 'p1')).rejects.toThrow();
  expect(get(session.context)).toMatchObject({ mode: 'project', project: 'p1' });
  await expect(session.turnMode()).resolves.toBe('project');
  expect(callMethod.mock.calls.map(([, method]) => method)).toEqual(['get_context', 'select_context', 'get_context']);
});

it('blocks turns when reconciliation fails and an earlier read arrives late', async () => {
  const { session, callMethod } = setup();
  const earlierRead = Promise.withResolvers<Receipt>();
  callMethod.mockResolvedValueOnce(completed(personal))
    .mockReturnValueOnce(earlierRead.promise)
    .mockRejectedValueOnce(new Error('Disconnected'))
    .mockRejectedValueOnce(new Error('Unavailable'));
  await session.readContext();
  const earlier = session.readContext();
  await expect(session.selectContext('project', 'p1')).rejects.toThrow();
  earlierRead.resolve(completed(personal));
  await expect(earlier).rejects.toThrow();
  await expect(session.turnMode()).rejects.toThrow(/confirm/i);
});

it('ignores a late binding for the previous project, selects in the committed mode and refuses a forged Personal selection', async () => {
  const { session, callMethod } = setup();
  const previous = Promise.withResolvers<Receipt>();
  // The door returns the empty pair for an unbound agent; the desktop answers
  // with its own shipped default instead of leaving the chat waiting.
  const unbound = { mode: 'project', provider: 'custom', model: 'deepseek-v4.1-flash-1214' };
  callMethod.mockResolvedValueOnce(completed(project))
    .mockReturnValueOnce(previous.promise)
    .mockResolvedValueOnce(completed({ mode: 'project', project_id: 'p2' }))
    .mockResolvedValueOnce(completed({ ...project, project_id: 'p2' }))
    .mockResolvedValueOnce(completed({ mode: 'project', provider: '', model: '' }))
    .mockResolvedValueOnce(completed(binding));
  await session.readContext();
  const stale = session.readSelection('project', offered);
  await session.selectContext('project', 'p2');
  await expect(session.readSelection('project', offered)).resolves.toEqual(unbound);
  previous.resolve(completed(binding));
  await expect(stale).rejects.toThrow();
  await expect(session.selectModel(binding, offered)).resolves.toMatchObject({ provider: binding.provider, model: binding.model });
  await expect(session.selectModel({ ...binding, mode: 'personal' }, offered)).rejects.toThrow();
  expect(callMethod).toHaveBeenCalledTimes(6);
});

it('allows a typed ID for an explicitly unbound Personal agent only with the selection grant', async () => {
  const { session, callMethod } = setup();
  const choice = { ...binding, mode: 'personal' } as const;
  callMethod.mockResolvedValueOnce(completed(personal))
    .mockResolvedValueOnce(completed({ mode: 'personal', provider: '', model: '' }))
    .mockResolvedValueOnce(completed(choice));
  await session.readContext();
  await session.readSelection('personal', offered);
  await expect(session.selectModel(choice, { ...offered, can_select: false })).rejects.toThrow();
  await expect(session.selectModel(choice, offered)).resolves.toEqual(choice);
  expect(callMethod).toHaveBeenCalledTimes(3);
});

it('does not interpret a refused binding read as permission to set a model', async () => {
  const { session, callMethod } = setup();
  callMethod.mockResolvedValueOnce(completed(personal))
    .mockRejectedValueOnce(new ReceiptError({ outcome: 'refused' }, 'Not owned'));
  await session.readContext();
  await expect(session.readSelection('personal', offered)).rejects.toThrow('Not owned');
  await expect(session.selectModel({ ...binding, mode: 'personal' }, offered)).rejects.toThrow();
  expect(callMethod).toHaveBeenCalledTimes(2);
  await expect(session.turnMode()).resolves.toBe('personal');
});

it('does not switch contexts during a turn or accept a mode outside admission', async () => {
  const { session, callMethod } = setup();
  callMethod.mockResolvedValueOnce(completed(personal));
  await session.sendTurn(async mode => {
    expect(mode).toBe('personal');
    await expect(session.selectContext('project', 'p1')).rejects.toThrow();
  });
  await expect(session.selectContext('ui_render')).rejects.toThrow();
  expect(callMethod).toHaveBeenCalledTimes(1);
});

it('clears one thread\'s kept memory through the sealed chat_sdk.ClearMemory and refuses an unclear receipt', async () => {
  const { session, callMethod } = setup();
  const thread = '11111111-1111-4111-8111-111111111111';
  callMethod.mockResolvedValueOnce(completed({ cleared: true }));
  await expect(session.clearThreadMemory(thread)).resolves.toBe(true);
  expect(callMethod).toHaveBeenLastCalledWith('chat_sdk', 'ClearMemory', { chat_id: thread });
  callMethod.mockResolvedValueOnce(completed({ cleared: false }));
  await expect(session.clearThreadMemory(thread)).resolves.toBe(false);
  callMethod.mockResolvedValueOnce({ outcome: 'refused' });
  await expect(session.clearThreadMemory(thread)).rejects.toBeInstanceOf(ReceiptError);
  callMethod.mockResolvedValueOnce(completed({}));
  await expect(session.clearThreadMemory(thread)).rejects.toThrow('no result');
});

it('offers only the service actions this caller holds, from the sealed service schema', async () => {
  const answers: Record<string, unknown> = {
    get_own_desktop_resources: { resources: { host_services: [
      { resource_id: 'r', host_id: 'h', service: 'pilot', binding_revision: 1, state: 'enabled' }] } },
    get_own_identity: { held_capabilities: ['service.inspect'] }
  };
  const session = new Session({ callMethod: async (_plugin, method) => completed(answers[method]) }, async function* (plugins) {
    expect(plugins).toEqual(['service']);
    yield {
      kind: 'initial', schema: true, plugin_id: 'service', object_path: '', state_generation: 0n,
      value: { methods: { inspect: { required_capability: 'service.inspect' }, run: { required_capability: 'service.run' } } }
    };
  });
  expect(await session.adminServices()).toEqual([{ name: 'pilot', scope: 'Backend host', actions: ['inspect'] }]);
  answers.get_own_desktop_resources = { resources: { host_services: [] } };
  expect(await session.adminServices()).toEqual([]);
  session.stop();
});

it('lists no players when none are mounted for this caller', async () => {
  const session = new Session({ callMethod: async () => { throw Object.assign(new Error('absent'), { code: 'NOT_FOUND' }); } },
    () => { throw new Error('Unexpected subscription.'); });
  expect(await session.nativePlayers()).toEqual({ choices: [] });
  session.stop();
});
