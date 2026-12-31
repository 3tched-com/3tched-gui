import { applySpecPatch, defineCatalog, type JsonPatch, type Spec } from '@json-render/core';
import { schema } from '@json-render/svelte';
import { z } from 'zod';
import type { DesktopJsonPatch } from './wire';

const xid = z.string().regex(/^0x(?!00000000)[0-9a-fA-F]{8}$/);
const windowId = z.union([z.literal('terminal'), xid]);
const workspaceId = z.uint32();
const side = z.int().positive().max(3840);
const dimensions = { width: side, height: side };
const fitsDisplay = ({ width, height }: { width: number; height: number }) => width * height <= 8_294_400;

const workspaceItem = z.strictObject({
  id: workspaceId,
  name: z.string(),
  active: z.boolean()
});

const panelWindowItem = z.strictObject({
  id: windowId,
  title: z.string(),
  focused: z.boolean(),
  minimized: z.boolean()
});

const launcherItem = z.strictObject({
  id: z.string().min(1),
  label: z.string()
});

function uniqueIds(items: { id: string | number }[]): boolean {
  const ids = new Set<string | number>();
  for (const { id } of items) {
    if (ids.has(id)) return false;
    ids.add(id);
  }
  return true;
}

const workspaceProps = {
  display: z.string(),
  activeWorkspace: workspaceId,
  workspaces: z.array(workspaceItem).refine(uniqueIds)
};

export const xfceCatalog = defineCatalog(schema, {
  components: {
    DesktopWorkspace: {
      props: z.strictObject({
        ...workspaceProps,
        ...dimensions,
        windowCount: z.uint32()
      }).refine(fitsDisplay),
      slots: ['default'],
      description: 'Root XFCE desktop workspace canvas hosting the panel and application windows.'
    },
    DesktopPanel: {
      props: z.strictObject({
        ...workspaceProps,
        host: z.string(),
        windows: z.array(panelWindowItem),
        launchers: z.array(launcherItem).refine(uniqueIds)
      }),
      description: 'XFCE top panel with workspace switcher, app launchers, and open window buttons.'
    },
    DesktopWindow: {
      props: z.strictObject({
        windowId,
        title: z.string(),
        wmClass: z.string(),
        x: z.int32(),
        y: z.int32(),
        ...dimensions,
        focused: z.boolean(),
        minimized: z.literal(false),
        workspace: z.int32().min(-1),
        kind: z.enum(['terminal', 'x11'])
      }).refine(fitsDisplay),
      slots: ['default'],
      description: 'An XFCE desktop window with titlebar chrome, focus/minimize/close controls, and a child content slot.'
    },
    TerminalPane: {
      props: z.strictObject({
        cwd: z.string(),
        output: z.string(),
        lastExit: z.int32().nullable(),
        running: z.boolean()
      }),
      description: 'Interactive terminal pane executing commands inside Gnoppix with live streaming output.'
    },
    PixelViewport: {
      props: z.strictObject({
        windowId: xid,
        generation: z.uint32().positive(),
        ...dimensions
      }).refine(fitsDisplay),
      description: 'Live graphical content for one native XFCE window and viewport generation.'
    }
  },
  actions: {
    focusWindow: {
      params: z.strictObject({ windowId }),
      description: 'Focus and raise a desktop window by ID.'
    },
    closeWindow: {
      params: z.strictObject({ windowId }),
      description: 'Close a desktop window by ID.'
    },
    minimizeWindow: {
      params: z.strictObject({ windowId }),
      description: 'Toggle minimized state for a desktop window.'
    },
    switchWorkspace: {
      params: z.strictObject({ workspaceId }),
      description: 'Switch the active XFCE workspace.'
    },
    launchApp: {
      params: z.strictObject({ app: z.string() }),
      description: 'Launch an allowlisted desktop application inside Gnoppix.'
    },
    runCommand: {
      params: z.strictObject({ cmd: z.string(), cwd: z.string().nullable() }),
      description: 'Run a shell command in the Gnoppix TerminalPane.'
    },
    stopCommand: {
      params: z.strictObject({}),
      description: 'Interrupt the running TerminalPane command, as Ctrl-C does. A second time ends it.'
    }
  }
});

// No renderer expressions, state, visibility rules, actions or repeat bindings
// are accepted from the stream. Components dispatch only their own controls.
const components = xfceCatalog.data.components;
const elementId = z.string().regex(/^(?!__proto__$|constructor$|prototype$)[A-Za-z0-9_-]{1,80}$/);
const leaf = z.array(elementId).max(0).optional();
const element = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('DesktopWorkspace'), props: components.DesktopWorkspace.props, children: z.array(elementId) }),
  z.strictObject({ type: z.literal('DesktopPanel'), props: components.DesktopPanel.props, children: leaf }),
  z.strictObject({ type: z.literal('DesktopWindow'), props: components.DesktopWindow.props, children: z.tuple([elementId]) }),
  z.strictObject({ type: z.literal('TerminalPane'), props: components.TerminalPane.props, children: leaf }),
  z.strictObject({ type: z.literal('PixelViewport'), props: components.PixelViewport.props, children: leaf })
]);

/** Validate a complete tree, never the intermediate steps of a patch batch. */
export function validateDesktopSpec(spec: Spec): void {
  if (!spec || typeof spec !== 'object' || Object.keys(spec).some(key => key !== 'root' && key !== 'elements') ||
      !elementId.safeParse(spec.root).success || !spec.elements || typeof spec.elements !== 'object' || Array.isArray(spec.elements)) {
    throw new Error('Invalid desktop tree.');
  }
  const seen = new Set<string>();
  function take(id: string) {
    if (seen.has(id) || !Object.hasOwn(spec.elements, id)) throw new Error('Invalid desktop child reference.');
    seen.add(id);
    const result = element.safeParse(spec.elements[id]);
    if (!result.success) throw new Error('Invalid desktop element.');
    return result.data;
  }

  const root = take(spec.root);
  if (root.type !== 'DesktopWorkspace') throw new Error('Missing desktop workspace.');
  const { activeWorkspace, display, windowCount } = root.props;
  const panelIndex = root.children.findIndex(id => spec.elements[id]?.type === 'DesktopPanel');
  if (panelIndex < 0) throw new Error('Missing desktop panel.');
  const panel = take(root.children[panelIndex]);
  if (panel.type !== 'DesktopPanel' || panel.props.activeWorkspace !== activeWorkspace ||
      panel.props.display !== display || panel.props.windows.length !== windowCount) {
    throw new Error('Inconsistent desktop panel.');
  }

  const tasks = new Map<string, z.infer<typeof panelWindowItem>>();
  for (const task of panel.props.windows) {
    const key = task.id.toLowerCase();
    if (tasks.has(key)) throw new Error('Duplicate desktop task.');
    tasks.set(key, task);
  }
  for (const [index, id] of root.children.entries()) {
    if (index === panelIndex) continue;
    const window = take(id);
    if (window.type !== 'DesktopWindow') throw new Error('Invalid workspace child.');
    const props = window.props;
    const key = props.windowId.toLowerCase();
    const task = tasks.get(key);
    // Consuming each task once also makes every viewport identity unique.
    if (!task || task.minimized || task.id !== props.windowId ||
        (props.workspace !== -1 && props.workspace !== activeWorkspace)) {
      throw new Error('Invalid or hidden desktop window.');
    }
    tasks.delete(key);
    const content = take(window.children[0]);
    if (props.kind === 'terminal') {
      if (props.windowId !== 'terminal' || content.type !== 'TerminalPane') throw new Error('Invalid terminal window.');
    } else if (content.type !== 'PixelViewport' || content.props.windowId !== props.windowId ||
        content.props.width !== props.width || content.props.height !== props.height) {
      throw new Error('Invalid window viewport.');
    }
  }
  if (seen.size !== Object.keys(spec.elements).length) throw new Error('Unreachable desktop element.');
}

/** Apply incoming RFC 6902 JSON Patch frames progressively onto a flat @json-render/core Spec. */
export function applyDesktopPatches(current: Spec | null, patches: readonly DesktopJsonPatch[]): Spec {
  const next: Spec = current
    ? { root: current.root, elements: { ...current.elements }, ...(current.state ? { state: { ...current.state } } : {}) }
    : { root: '', elements: {} };
  for (const patch of patches) {
    applySpecPatch(next, patch as JsonPatch);
  }
  return next;
}
