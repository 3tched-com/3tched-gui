import { getBoundProp } from '@json-render/svelte';
import { fromStore, writable } from 'svelte/store';
import { isLocalPath } from './feed-path';

/**
 * Two-way binding for inputs, limited to local view state. Feed data under /plugins is
 * read-only (requirement 6b.5): a binding into it reads but never writes.
 */
export function localBind<T>(value: () => T | undefined, path: () => string | undefined) {
  const bound = getBoundProp(value, path);
  // A literal initial value still needs a local draft (e.g. uncontrolled tabs).
  // Bound values instead belong to the drawing's provider, never the component.
  const draft = fromStore(writable<{ initial?: T; value?: T }>());
  return {
    get readonly() {
      return path() !== undefined && !isLocalPath(path());
    },
    get current(): T | undefined {
      const initial = bound.current;
      if (path() !== undefined) return initial;
      const edit = draft.current;
      return edit && edit.initial === initial ? edit.value : initial;
    },
    set current(v: T | undefined) {
      const p = path();
      if (p === undefined) draft.current = { initial: value(), value: v };
      else if (isLocalPath(p)) bound.current = v;
    }
  };
}
