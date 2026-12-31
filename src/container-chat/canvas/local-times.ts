import type { Spec } from '@json-render/svelte';

const CLOCK = String.raw`\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?`;
const STAMP = new RegExp(String.raw`\b(\d{4}-\d{2}-\d{2})[T ](${CLOCK}) ?(?:UTC\b|Z\b)`, 'g');
const RANGE = new RegExp(String.raw`(?<![\d:-])(${CLOCK})( ?[–-] ?)(${CLOCK}) ?UTC\b`, 'g');
const TIME = new RegExp(String.raw`(?<![\d:-])(${CLOCK}) ?UTC\b`, 'g');

/** Reads come back in UTC. Show each time as the viewer's own clock has it. */
export function localTimes(text: string, now = new Date()): string {
  if (!text.includes('UTC') && !text.includes('Z')) return text;
  const show = (date: string, clock: string, options: Intl.DateTimeFormatOptions) => {
    const at = new Date(`${date}T${clock}Z`);
    return Number.isNaN(at.getTime()) ? undefined : at.toLocaleString([], options);
  };
  const today = now.toISOString().slice(0, 10);
  const clock = (value: string) => show(today, value, { timeStyle: 'short' });
  return text
    .replace(STAMP, (all, date, value) => show(date, value, { dateStyle: 'medium', timeStyle: 'short' }) ?? all)
    .replace(RANGE, (all, first, dash, last) => {
      const [from, to] = [clock(first), clock(last)];
      return from && to ? (from === to ? from : from + dash + to) : all;
    })
    .replace(TIME, (all, value) => clock(value) ?? all);
}

function shown(value: unknown): unknown {
  if (typeof value === 'string') return localTimes(value);
  if (Array.isArray(value)) return value.map(shown);
  if (!value || typeof value !== 'object') return value;
  // Bindings keep their paths, and code is quoted as it came.
  return Object.fromEntries(Object.entries(value)
    .map(([key, child]) => [key, key.startsWith('$') || key === 'code' ? child : shown(child)]));
}

/** For display only. A saved or streamed drawing keeps the times it was given. */
export function withLocalTimes(spec: Spec): Spec {
  return { ...spec, elements: Object.fromEntries(Object.entries(spec.elements)
    .map(([id, element]) => [id, { ...element, props: shown(element.props) as typeof element.props }])) };
}
