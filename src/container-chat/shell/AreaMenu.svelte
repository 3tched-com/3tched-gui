<script lang="ts">
  // The whole site, one pull-down per section. Pointing at a section opens it,
  // and so do a press and the keyboard. On a narrow page the sections fold
  // into one Menu button.
  import { onDestroy, tick } from 'svelte';
  import { getAreaMenu, SECTIONS } from '../app/areas';
  import Icon from './Icon.svelte';

  let { props: _props }: { props: Record<string, never> } = $props();
  const menu = getAreaMenu();
  const shown = $derived(menu());
  const uid = $props.id();
  let open = $state<string | null>(null);
  let expanded = $state(false);
  let nav: HTMLElement;
  let closing: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(closing));

  // The section names never change, so the bar is there from the first paint.
  const sections = $derived(shown.loading || shown.error
    ? SECTIONS.map(name => shown.sections.find(section => section.name === name) ?? { name, items: [] })
    : shown.sections);

  function show(name: string) {
    clearTimeout(closing);
    open = name;
  }
  function hover(event: PointerEvent, name: string) {
    if (event.pointerType === 'mouse') show(name);
  }
  function leave(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(closing);
    closing = setTimeout(() => { open = null; }, 150);
  }
  function trigger(name: string) {
    return nav.querySelector<HTMLElement>(`[data-section="${CSS.escape(name)}"]`);
  }
  async function enter(name: string, last = false) {
    show(name);
    await tick();
    const items = [...nav.querySelectorAll<HTMLElement>(`[data-items="${CSS.escape(name)}"] button`)];
    (last ? items.at(-1) : items[0])?.focus();
  }
  function move(event: KeyboardEvent, name: string) {
    const names = sections.map(section => section.name);
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return false;
    event.preventDefault();
    const next = names[(names.indexOf(name) + step + names.length) % names.length];
    if (open) show(next);
    trigger(next)?.focus();
    return true;
  }
  function sectionKey(event: KeyboardEvent, name: string) {
    if (move(event, name)) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      void enter(name, event.key === 'ArrowUp');
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation();
      open = null;
    }
  }
  function itemKey(event: KeyboardEvent, name: string) {
    if (move(event, name)) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      open = null;
      trigger(name)?.focus();
      return;
    }
    const items = [...nav.querySelectorAll<HTMLElement>(`[data-items="${CSS.escape(name)}"] button`)];
    const at = items.indexOf(event.target as HTMLElement);
    const next = event.key === 'ArrowDown' ? (at + 1) % items.length
      : event.key === 'ArrowUp' ? (at - 1 + items.length) % items.length
      : event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
      : undefined;
    if (next === undefined) return;
    event.preventDefault();
    items[next]?.focus();
  }
  function focusout(event: FocusEvent) {
    if (event.relatedTarget instanceof Node && !nav.contains(event.relatedTarget)) open = null;
  }
  function pick(event: MouseEvent, id: string) {
    // Only the person's own press picks an area.
    if (!event.isTrusted) return;
    open = null;
    expanded = false;
    shown.pick(id);
  }
</script>

<svelte:window onpointerdown={event => { if (open && !(event.target instanceof Node && nav.contains(event.target))) open = null; }} />
<nav class="areas" aria-label="Areas" bind:this={nav} onfocusout={focusout}>
  <button type="button" class="menu" aria-expanded={expanded} aria-controls="{uid}-sections" onclick={() => (expanded = !expanded)}>
    <Icon name="Menu" /> Menu
  </button>
  <ul class="sections" id="{uid}-sections" class:expanded>
    {#each sections as section, index (section.name)}
      {@const down = open === section.name}
      <li class="section" onpointerenter={event => hover(event, section.name)} onpointerleave={leave}>
        <button type="button" class="trigger" class:here={section.items.some(item => item.id === shown.current)}
          data-section={section.name} aria-expanded={down} aria-controls="{uid}-{index}"
          onclick={event => { if (event.detail === 0 || !down || !matchMedia('(hover: hover)').matches) open = down ? null : section.name; }}
          onkeydown={event => sectionKey(event, section.name)}>
          {section.name} <Icon name="ChevronDown" size=".9em" />
        </button>
        <div class="drop" id="{uid}-{index}" hidden={!down}>
          {#if section.items.length}
            <ul data-items={section.name} aria-label={section.name}>
              {#each section.items as item (item.id)}
                <li>
                  <button type="button" class="item" data-area={item.id} title={item.hint}
                    aria-current={item.id === shown.current ? 'page' : undefined}
                    onclick={event => pick(event, item.id)} onkeydown={event => itemKey(event, section.name)}>
                    <Icon name={item.icon} /> {item.label}
                  </button>
                </li>
              {/each}
            </ul>
          {:else if shown.error}
            <p role="alert">{shown.error}</p>
            <button type="button" class="item" onclick={shown.retry}>Try again</button>
          {:else}
            <p role="status">{shown.loading ? 'Reading what you can open…' : 'Nothing here for you yet.'}</p>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
</nav>

<style>
  .areas { position: relative; background: var(--paper); border-bottom: var(--outline); padding: 0 1.25rem; }
  ul { list-style: none; margin: 0; padding: 0; }
  .sections { display: flex; flex-wrap: wrap; gap: 0 .15rem; }
  .section { position: relative; }
  button { font: inherit; font-weight: 700; color: var(--ink); background: none; border: 0; cursor: pointer; display: flex; align-items: center; gap: .45rem; }
  .trigger { padding: .55rem .7rem; white-space: nowrap; border-bottom: 4px solid transparent; }
  .trigger[aria-expanded='true'] { background: var(--pop-yellow); }
  .trigger.here { border-bottom-color: var(--pop-red); }
  .drop {
    position: absolute; top: 100%; left: 0; z-index: 8; min-width: 13.5rem; padding: .35rem;
    background: var(--paper); border: var(--outline); box-shadow: 6px 6px 0 var(--ink);
  }
  .drop[hidden] { display: none; }
  .section:nth-last-child(-n+2) .drop { left: auto; right: 0; }
  .item { width: 100%; padding: .5rem .6rem; text-align: left; }
  .item :global(svg) { color: var(--pop-red); }
  .item:hover, .item:focus-visible { background: var(--pop-yellow); }
  .item[aria-current] { background: var(--pop-red); color: var(--paper); }
  .item[aria-current] :global(svg) { color: var(--pop-yellow); }
  p { margin: .4rem .6rem; font-weight: 700; }
  .menu { display: none; padding: .55rem .2rem; }
  @media (max-width: 60rem) {
    .menu { display: flex; }
    .sections {
      display: none; position: absolute; top: 100%; left: 0; right: 0; z-index: 8; flex-direction: column; flex-wrap: nowrap;
      max-height: calc(100dvh - 9rem); overflow: auto; background: var(--paper); border-bottom: var(--outline);
    }
    .sections.expanded { display: flex; }
    .trigger { width: 100%; justify-content: space-between; border-top: 2px solid var(--ink); }
    .drop { position: static; border-width: 0 0 0 4px; box-shadow: none; }
  }
</style>
