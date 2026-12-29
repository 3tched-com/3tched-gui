import { createContext } from 'svelte';
import type { DesktopLink } from '../app/desktop-link';

export type DesktopActionDispatcher = (action: string, params: Record<string, unknown>) => void;

// Only the trusted desktop host supplies a link. No transport details enter a spec.
export const [getDesktopLink, setDesktopLink] = createContext<() => DesktopLink | null>();

export function getDesktopActionDispatcher(): DesktopActionDispatcher {
  const link = getDesktopLink();
  return (action, params) => link()?.sendAction(action, params);
}
