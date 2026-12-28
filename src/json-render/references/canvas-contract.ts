import type { Spec } from "@json-render/core";
import profile from "../../../references/canvas-profile.json";
import { isInvocation } from "../../container-chat/canvas/actions";
import { catalogForProfile } from "./application-contract";
import { checkComponentValues, resolveApplicationValue, statePointer } from "./application-validation";

/** Only the generated declarations are available to chat, never the trusted shell. */
export const canvasCatalog = catalogForProfile(profile);
const declarations = new Map(profile.components.map(component => [component.name, component]));
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const keysAre = (value: object, allowed: string[]) => Object.keys(value).every(key => allowed.includes(key));
const safeKey = (key: string) => !!key && !["constructor", "__proto__", "prototype"].includes(key) && !/\p{Cc}/u.test(key);
const elementKeys = ["type", "props", "children", "repeat", "visible", "on"];
const literalProps = new Set(["className", "openPath", "src", "href", "url", "pluginId", "member"]);
const reserved = new Set(["plugins", "pluginFeeds"]);
const deferred = Symbol("feed or empty repeat");
const emptyRow = Symbol("empty repeat");

function localPath(value: unknown): asserts value is string {
  if (typeof value !== "string" || reserved.has(statePointer(value)[0])) throw new Error("Expected a local state pointer.");
}

function read(key: string, path: unknown, state: Record<string, unknown>, row: unknown): unknown {
  if (typeof path !== "string") throw new Error("Invalid canvas expression.");
  if (key === "$item" && safeKey(path) && !path.startsWith("$")) {
    if (row === emptyRow) return deferred;
    if (object(row) && Object.hasOwn(row, path)) return row[path];
  } else if (key === "$state" || key === "$bindState") {
    if (key === "$state" && path.startsWith("/plugins/")) {
      statePointer(path);
      return deferred;
    }
    localPath(path);
    return resolveApplicationValue({ $state: path }, state);
  }
  throw new Error(`Invalid or missing canvas binding: ${key}.`);
}

function data(value: unknown, state?: Record<string, unknown>, row?: unknown) {
  if (Array.isArray(value)) {
    for (const child of value) data(child, state, row);
  } else if (object(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (state && (key === "$state" || key === "$item") && Object.keys(value).length === 1) {
        read(key, child, state, row);
      } else {
        if (!safeKey(key) || key.startsWith("$") || ["html", "innerHTML", "dangerouslySetInnerHTML", "script", "style", "css"].includes(key) || (key === "className" && child !== null))
          throw new Error("Unsafe canvas data.");
        data(child, state, row);
      }
    }
  } else if (typeof value === "string" && /<(script|style)/i.test(value)) throw new Error("Executable canvas content is not allowed.");
}

function checkElement(element: Record<string, unknown>, state: Record<string, unknown>, row: unknown) {
  const name = element.type;
  if (typeof name !== "string" || !object(element.props)) throw new Error("Invalid canvas element.");
  const declaration = declarations.get(name);
  if (!declaration) throw new Error(`Invalid Canvas component: ${name}`);
  const fields: Record<string, unknown> = declaration.props_schema.properties;
  let resolved = element.props;
  const pending = new Set<string>();
  for (const [key, value] of Object.entries(element.props)) {
    const field = fields[key];
    if (!safeKey(key) || !Object.hasOwn(fields, key) || !object(field)) throw new Error(`Undeclared prop: ${name}.${key}`);
    const binding = object(value) ? Object.keys(value).find(prop => prop.startsWith("$")) : undefined;
    if (field["x-required-binding"] && binding !== "$bindState") throw new Error(`${name}.${key} requires a writable binding.`);
    if (key === "openPath") {
      localPath(value);
      if (typeof read("$state", value, state, row) !== "boolean") throw new Error("openPath requires a local boolean.");
    }
    if (binding && object(value)) {
      if (Object.keys(value).length !== 1 || literalProps.has(key) || (binding === "$bindState" && !field["x-bindable"])) throw new Error("Invalid canvas binding.");
      const bound = read(binding, value[binding], state, row);
      if (resolved === element.props) resolved = { ...element.props };
      if (bound === deferred) pending.add(key);
      resolved[key] = bound === deferred ? null : bound;
    } else data(value);
  }
  const result = canvasCatalog.data.components[name].props.safeParse(resolved);
  if (!result.success && result.error.issues.some(issue => issue.path.length !== 1 || !pending.has(String(issue.path[0])))) throw new Error(`Invalid Canvas component: ${name}`);
  if (!pending.size) checkComponentValues(name, resolved);
  const visible = element.visible;
  if (visible !== undefined && typeof visible !== "boolean") {
    if (!object(visible) || Object.keys(visible).length > 2) throw new Error("Invalid visibility condition.");
    const key = Object.hasOwn(visible, "$state") ? "$state" : "$item";
    read(key, visible[key], state, row);
    for (const [op, operand] of Object.entries(visible)) {
      if (op === key || (op === "not" && operand === true) || (["eq", "neq"].includes(op) && (operand === null || typeof operand !== "object"))) continue;
      throw new Error("Invalid visibility comparison.");
    }
  }
  if (element.on === undefined) return;
  if (!object(element.on)) throw new Error("Invalid canvas events.");
  for (const [event, binding] of Object.entries(element.on)) {
    if (!declaration.events.includes(event) || !object(binding) || !keysAre(binding, ["action", "params"]) || !object(binding.params)) throw new Error("Undeclared canvas event.");
    const { action, params } = binding;
    if (action === "setState") localPath(params.statePath);
    else if (action === "invokePlugin" && (name === "Button" || name === "applicationButton") && event === "press") {
      if (!isInvocation(params)) throw new Error("Invalid canvas invocation target or arguments.");
      if (params.resultStatePath !== undefined) localPath(params.resultStatePath);
    } else throw new Error("Undeclared canvas action or trigger.");
    if (!canvasCatalog.data.actions[action].params.safeParse(params).success) throw new Error("Invalid canvas action parameters.");
    data(params, state, row);
  }
}

/** Check the flat graph before mounting it or dispatching a gallery action. */
export function validateCanvasSpec(value: unknown): Spec {
  if (!object(value) || !keysAre(value, ["root", "elements", "state"]) || typeof value.root !== "string" || !object(value.elements)) throw new Error("Invalid canvas spec.");
  const state = value.state === undefined ? {} : value.state;
  if (!object(state) || Object.keys(state).some(key => reserved.has(key))) throw new Error("Canvas state must be local.");
  const limits = profile.limits;
  const elements = value.elements;
  const count = Object.keys(elements).length;
  if (!count || count > limits.max_elements) throw new Error("Canvas exceeds its element limit.");
  const stack = [{ node: value as unknown, depth: 0 }];
  let nodes = 0;
  while (stack.length) {
    const { node, depth } = stack.pop()!;
    if (++nodes > 32768 || depth > 64) throw new Error("Canvas exceeds its structure limit.");
    if (node && typeof node === "object") for (const child of Object.values(node)) stack.push({ node: child, depth: depth + 1 });
  }
  if (new TextEncoder().encode(JSON.stringify(value)).length > limits.max_bytes) throw new Error("Canvas exceeds its byte limit.");
  data(state);
  const seen = new Set<string>();
  let expanded = 0;
  function visit(id: string, depth: number, rows: unknown[] | undefined, factor: number) {
    expanded += factor;
    if (depth > limits.max_depth || expanded > 2048 || seen.has(id) || !safeKey(id) || !/^[a-zA-Z0-9_-]{1,80}$/.test(id) || !Object.hasOwn(elements, id)) throw new Error("Invalid or oversized canvas graph.");
    seen.add(id);
    const element = elements[id];
    if (!object(element) || !keysAre(element, elementKeys) || typeof element.type !== "string") throw new Error("Invalid canvas element.");
    if (rows?.length) for (const row of rows) checkElement(element, state, row);
    else checkElement(element, state, rows ? emptyRow : undefined);
    const children = element.children === undefined ? [] : element.children;
    if (!Array.isArray(children) || (children.length && !declarations.get(element.type)?.slots.length) || (element.type === "splitPane" && children.length !== 2)) throw new Error("Invalid canvas children.");
    const repeat = element.repeat;
    if (repeat !== undefined) {
      if (!children.length || !object(repeat) || !keysAre(repeat, ["statePath", "key"])) throw new Error("Invalid canvas repeat.");
      localPath(repeat.statePath);
      const items = read("$state", repeat.statePath, state, undefined);
      if (!Array.isArray(items) || items.length > 128) throw new Error("Repeat requires a bounded local array.");
      if (repeat.key !== undefined) {
        const key = repeat.key;
        if (typeof key !== "string" || !safeKey(key)) throw new Error("Unsafe repeat key.");
        const keys = new Set<string | number>();
        for (const item of items) {
          const id = object(item) ? item[key] : undefined;
          if ((typeof id !== "string" && typeof id !== "number") || id === "" || keys.has(id)) throw new Error("Invalid or duplicate repeat key.");
          keys.add(id);
        }
      }
      rows = items;
      factor *= Math.max(1, rows.length);
    }
    for (const child of children) {
      if (typeof child !== "string") throw new Error("Canvas children must be element IDs.");
      visit(child, depth + 1, rows, factor);
    }
  }
  visit(value.root, 0, undefined, 1);
  if (seen.size !== count) throw new Error("Canvas has unreachable elements.");
  return value as unknown as Spec;
}
