<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { BaseComponentProps } from '@json-render/svelte';
  import { choiceInOptions, parsePickerModels, parsePickerOptions, type PickerChoice, type PickerModels, type PickerOptions } from '../../chat/native-routing';
  import { isRefused } from '../app/session';
  import { getPickerDone, getPickerSession, type PickerProps } from './picker';
  import PickerCombo from './PickerCombo.svelte';

  let { props }: BaseComponentProps<PickerProps> = $props();
  const session = getPickerSession()();
  // A confirmed pick collapses the dropdown host; a refusal keeps it open to show why.
  const done = getPickerDone();
  type Context = Awaited<ReturnType<typeof session.readContext>>;
  const { active } = session;
  const refreshHint = ' Close and reopen the picker to refresh.';
  let contextReady = $state(false);
  const context = $derived(contextReady ? session.context : undefined);
  const writing = $derived($active === 'context' || $active === 'model');
  const current = $derived($context?.mode);
  let options = $state.raw<PickerOptions>();
  let listing = $state.raw<PickerModels>();
  const catalogs = new Map<string, PickerModels>();
  let modelRequest = 0;
  let provider = $state('');
  let model = $state('');
  let committed = $state.raw<PickerChoice>();
  let contextError = $state('');
  let note = $state('Loading provider options…');
  let modelNote = $state('');
  const models = $derived(listing?.models.map(key => ({ key, label: key })) ?? []);
  // Any admitted mode can change its own model. Without the select grant the
  // model controls are not shown at all.
  const selectable = $derived(options?.can_select === true);
  const writable = $derived(selectable && committed?.mode === current);
  const canApply = $derived(writable && !$active && options && current && choiceInOptions({ mode: current, provider, model }, options));
  let disposed = false;
  onDestroy(() => { disposed = true; });

  // Configure / Reconfigure: providers the sealed PickerOptions marks as
  // unconfigured or misconfigured, each with the Provider Auth workflow to start.
  const needsAuth = $derived((options?.providers ?? []).filter(entry =>
    entry.action && (entry.config_state === 'unconfigured' || entry.config_state === 'misconfigured')));
  let authBusy = $state(false);
  let authNote = $state('');
  let authLink = $state('');
  let authCode = $state('');
  let credentialFor = $state('');
  let credential = $state('');

  async function configure(entry: PickerOptions['providers'][number], secret?: string) {
    if (authBusy) return;
    authBusy = true;
    authNote = entry.action + ' ' + entry.label + '…';
    authLink = '';
    authCode = '';
    try {
      const args: Record<string, string> = { provider: entry.key };
      if (secret) args.credential = secret;
      const body = await session.pickerCall('threetched', 'PickerConfigure', args);
      if (disposed) return;
      const status = typeof body.status === 'string' ? body.status : '';
      authNote = typeof body.message === 'string' ? body.message : '';
      if (status === 'pending') {
        authLink = typeof body.verification_uri === 'string' && body.verification_uri.startsWith('https://') ? body.verification_uri : '';
        authCode = typeof body.user_code === 'string' ? body.user_code : '';
        credentialFor = '';
      } else if (status === 'needs_credential') {
        credentialFor = entry.key;
      } else if (status === 'saved') {
        credentialFor = '';
        options = parsePickerOptions(await session.pickerCall('threetched', 'PickerOptions'));
      }
    } catch (error) {
      if (!disposed) authNote = entry.action + ' failed: ' + (error as Error).message;
    } finally {
      credential = '';
      authBusy = false;
    }
  }

  // Do not race an earlier drawer's pending mutation. Provider browsing does
  // not otherwise wait for model readback or for the renderer catalog.
  let started = false;
  $effect(() => {
    if (started || writing) return;
    started = true;
    void session.pickerCall('threetched', 'PickerOptions').then(parsePickerOptions).then(
      result => { if (!disposed) { options = result; note = ''; } },
      error => { if (!disposed) note = `Provider options unavailable: ${error.message}${refreshHint}`; }
    );
    if (session.hasConfirmedContext) contextReady = true;
    else void session.readContext().then(
      () => { if (!disposed) contextReady = true; },
      error => { if (!disposed) contextError = `Chat mode unavailable: ${error.message}${refreshHint}`; }
    );
  });

  async function chooseProvider(key: string) {
    const here = $context;
    const request = ++modelRequest;
    provider = key;
    model = committed?.provider === key ? committed.model : '';
    listing = catalogs.get(key);
    modelNote = '';
    if (!key || !here) return;
    if (!listing) {
      modelNote = 'Loading models…';
      try {
        const result = await session.pickerCall('threetched', 'PickerModels', { provider: key });
        if (disposed || request !== modelRequest || here !== $context) return;
        listing = parsePickerModels(result, key);
        if (listing.live) catalogs.set(key, listing);
      } catch {
        if (disposed || request !== modelRequest || here !== $context) return;
      }
    }
    modelNote = listing?.models.length ? '' : 'No model suggestions. You can enter a model ID.';
  }

  let inspected: Context | undefined;
  $effect(() => {
    const here = $context;
    if (!here || !options || inspected === here || writing) return;
    inspected = here;
    committed = undefined;
    void chooseProvider('');
    if (!options.modes.some(entry => entry.id === here.mode)) note = 'Current model unavailable.';
    else if (!options.providers.length) note = 'No providers available.';
    else void readSelection(here, options);
  });

  async function readSelection(here: Context, listed: PickerOptions, warning = '') {
    const request = modelRequest;
    committed = undefined;
    note = `${warning}Reading model selection…`;
    try {
      const selected = await session.readSelection(here.mode, listed);
      if (disposed || $context !== here) return;
      committed = selected;
      note = warning;
      if (request !== modelRequest) return;
      if (listed.providers.some(entry => entry.key === selected.provider)) void chooseProvider(selected.provider);
      else if (selected.provider) note += 'The current provider is not listed.';
      else note += 'No model is bound.';
    } catch (error) {
      if (!disposed && $context === here) note = `${warning}Current selection unavailable: ${(error as Error).message}${refreshHint}`;
    }
  }

  async function commit() {
    const here = $context;
    if (!canApply || !here || !options) return;
    note = 'Setting model…';
    try {
      const result = await session.selectModel({ mode: here.mode, provider, model }, options);
      if (disposed || $context !== here) return;
      committed = result;
      note = `Model set to ${result.model}.`;
      done();
    } catch (error) {
      if (disposed || $context !== here) return;
      const warning = `Model selection not confirmed: ${(error as Error).message} `;
      if (isRefused(error)) note = warning;
      else await readSelection(here, options, warning);
    }
  }
</script>

<fieldset data-chat-picker>
  <legend>Settings</legend>
  {#if contextError}<span role="status">{contextError}</span>{/if}
  {#each props.controls as control (control.field)}
    {#if options && selectable && control.field === 'provider'}
      <PickerCombo label={control.label} description={control.description} options={options.providers} value={provider}
        disabled={writing || !current || !options.providers.length} choose={key => void chooseProvider(key)} />
      {#if options.help}<small>{options.help}</small>{/if}
    {:else if options && selectable && control.field === 'model'}
      {#key provider}
        <PickerCombo label={control.label} description={control.description} options={models} value={model}
          allowText disabled={writing || !provider} choose={id => model = id} />
      {/key}
      <span role="status">{modelNote}</span>
    {/if}
  {/each}
  {#snippet authRow(entry: PickerOptions['providers'][number])}
    <span class="auth-row" data-provider-state={entry.config_state}>
      <span>{entry.label}</span>
      {#if entry.config_state === 'misconfigured'}<small class="badge" title={entry.reason}>{entry.reason === 'OAuth token expired' ? 'Expired' : 'Needs auth'}</small>{/if}
      <button type="button" disabled={authBusy || writing} onclick={() => void configure(entry)}>{entry.action}</button>
    </span>
  {/snippet}
  {#if selectable && needsAuth.length}
    <div data-picker-auth role="group" aria-label="Provider authentication">
      {#each needsAuth.filter(entry => entry.key === provider || entry.config_state === 'misconfigured') as entry (entry.key)}
        {@render authRow(entry)}
      {/each}
      {#if needsAuth.some(entry => entry.key !== provider && entry.config_state === 'unconfigured')}
        <details>
          <summary>Configure another provider</summary>
          {#each needsAuth.filter(entry => entry.key !== provider && entry.config_state === 'unconfigured') as entry (entry.key)}
            <div>{@render authRow(entry)}</div>
          {/each}
        </details>
      {/if}
      {#if credentialFor}
        <form onsubmit={event => { event.preventDefault(); const entry = needsAuth.find(item => item.key === credentialFor); if (entry && credential) void configure(entry, credential); }}>
          <label>Credential <input type="password" autocomplete="off" bind:value={credential} /></label>
          <button type="submit" disabled={authBusy || !credential}>Save</button>
        </form>
      {/if}
      {#if authLink}<a href={authLink} target="_blank" rel="noopener noreferrer">{authLink}</a>{/if}
      {#if authCode}<output aria-label="Sign-in code">{authCode}</output>{/if}
      {#if authNote}<span role="status">{authNote}</span>{/if}
    </div>
  {/if}
  {#if selectable}
    {#if committed?.model}<output>Current model: {committed.provider} / {committed.model}</output>{/if}
    <button type="button" disabled={!canApply} onclick={commit}>Set model</button>
    <span role="status">{note}</span>
  {:else if !options}
    <span role="status">{note}</span>
  {/if}
</fieldset>

<style>
  [data-picker-auth] { margin-block: 0.5rem; }
  .auth-row { display: flex; align-items: center; gap: 0.5rem; margin-block: 0.25rem; }
  .auth-row .badge { opacity: 0.75; }
</style>
