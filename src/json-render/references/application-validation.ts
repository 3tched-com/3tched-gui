import type { Spec } from "@json-render/core";
import { isInvocation } from "../../container-chat/canvas/actions";
import { applicationCatalog, applicationProfile } from "./application-contract";
import { dashboardElementSchemas } from "../catalog/dashboard-elements";

export type ApplicationSpec = Spec & { target_contracts?: Record<string, string> };
// Ownership is established by the application consumer's validation, never by
// guessing from component names or the presence of an event on a gallery spec.
const admittedApplications = new WeakSet<object>();
export function isValidatedApplicationSpec(value: unknown): value is ApplicationSpec {
  return typeof value === "object" && value !== null && admittedApplications.has(value);
}
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
export function statePointer(path: string): string[] {
  if (!path.startsWith("/") || path.length > 512) throw new Error("Invalid application state pointer.");
  return path.slice(1).split("/").map(segment => {
    if (/~(?![01])/u.test(segment)) throw new Error("Invalid application state escape.");
    const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
    if (!key || /[\u0000-\u001f\u007f-\u009f]/u.test(key) || ["__proto__", "prototype", "constructor"].includes(key)) throw new Error("Unsafe application state pointer.");
    return key;
  });
}
export function resolveApplicationValue(value: unknown, state: unknown): unknown {
  if (Array.isArray(value)) return value.map(item => resolveApplicationValue(item, state));
  if (!object(value)) return value;
  const binding = value.$state ?? value.$bindState;
  if (binding !== undefined) {
    if (Object.keys(value).length !== 1 || typeof binding !== "string") throw new Error("Invalid application binding.");
    let current = state;
    for (const key of statePointer(binding)) {
      if (Array.isArray(current)) {
        if (!/^(0|[1-9][0-9]*)$/u.test(key) || !Object.hasOwn(current, key)) throw new Error("Application array binding is absent.");
        current = current[Number(key)];
      } else {
        if (!object(current) || !Object.hasOwn(current, key)) throw new Error("Application state binding is absent.");
        current = current[key];
      }
    }
    return current;
  }
  if (Object.keys(value).some(key => key.startsWith("$"))) throw new Error("Unsupported application expression.");
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolveApplicationValue(item, state)]));
}
/** Relations across otherwise well-typed fields in the sealed profile. */
export function checkComponentValues(name: string, props: Record<string, unknown>) {
  if (Object.hasOwn(dashboardElementSchemas, name)) {
    const dashboard = dashboardElementSchemas[name as keyof typeof dashboardElementSchemas];
    if (!dashboard.props.safeParse(props).success) throw new Error(`Invalid dashboard data: ${name}`);
  }
  switch (name) {
    case "Table":
      if (Array.isArray(props.rows) && props.rows.some(row => !Array.isArray(props.columns) || row.length !== props.columns.length))
        throw new Error("Every table row needs one cell per column.");
      break;
    case "ToggleGroup":
      if (props.value != null && Array.isArray(props.value) !== (props.type === "multiple"))
        throw new Error("The toggle group's value must match the selection mode.");
      break;
    case "Slider": {
      const min = Number(props.min ?? 0);
      const max = Number(props.max ?? 100);
      if (min >= max || (typeof props.value === "number" && (props.value < min || props.value > max)))
        throw new Error("The slider needs an increasing range containing its value.");
      break;
    }
    case "Progress":
      if (Number(props.value) > Number(props.max ?? 100)) throw new Error("Progress exceeds its maximum.");
      break;
    case "Pagination":
      if (Number(props.page ?? 1) > Number(props.totalPages)) throw new Error("Page is out of range.");
      break;
    case "applicationSelect":
      if (Array.isArray(props.options) && new Set(props.options.map(option => option.id)).size !== props.options.length)
        throw new Error("Options must have unique identifiers.");
      break;
  }
}

export function validateApplicationSpec(value: unknown): ApplicationSpec {
  if (!object(value) || Object.keys(value).some(key => !["root", "elements", "state", "target_contracts"].includes(key)) || typeof value.root !== "string" || !object(value.elements)) throw new Error("Invalid application spec.");
  const pending: { value: unknown; depth: number }[] = [{ value, depth: 0 }];
  let nodes = 0;
  while (pending.length) {
    const next = pending.pop()!;
    if (++nodes > 32_768 || next.depth > 64) throw new Error("Application structure exceeds its bound.");
    if (next.value && typeof next.value === "object")
      for (const child of Object.values(next.value)) pending.push({ value: child, depth: next.depth + 1 });
  }
  if (new TextEncoder().encode(JSON.stringify(value)).length > applicationProfile.limits.max_bytes) throw new Error("Application exceeds byte bound.");
  const state = value.state ?? {};
  if (!object(state) || "plugins" in state || "pluginFeeds" in state) throw new Error("Application state must be local.");
  if (value.target_contracts !== undefined && (!object(value.target_contracts) || Object.keys(value.target_contracts).length > 256 || Object.entries(value.target_contracts).some(([plugin, hash]) => !plugin || typeof hash !== "string" || !hash.length || hash.length > 256))) throw new Error("Invalid target pins.");
  const elements = value.elements;
  if (!Object.keys(elements).length || Object.keys(elements).length > applicationProfile.limits.max_elements) throw new Error("Application exceeds element bound.");
  for (const [id, element] of Object.entries(elements)) {
    if (!/^[a-zA-Z0-9_-]{1,80}$/u.test(id) || !object(element) || Object.keys(element).some(key => !["type", "props", "children", "on"].includes(key)) || typeof element.type !== "string" || !object(element.props)) throw new Error("Invalid application element.");
    const declaration = applicationProfile.components.find(c => c.name === element.type);
    const resolved = resolveApplicationValue(element.props, state);
    if (!declaration || !applicationCatalog.data.components[element.type].props.safeParse(resolved).success || !object(resolved)) throw new Error("Undeclared component or invalid application props.");
    checkComponentValues(element.type, resolved);
    const fields: Record<string, unknown> = declaration.props_schema.properties;
    for (const [key, prop] of Object.entries(element.props)) {
      const field = fields[key];
      if (!object(field) || !Object.hasOwn(fields, key)) throw new Error("Unknown application property.");
      const bound = object(prop) && typeof prop.$bindState === "string";
      if ((field["x-required-binding"] && !bound) || (bound && !field["x-bindable"])) throw new Error("Invalid writable state binding.");
      if (key === "openPath" && (typeof prop !== "string" || typeof resolveApplicationValue({ $state: prop }, state) !== "boolean")) throw new Error("openPath requires a local boolean.");
    }
    if (element.children !== undefined && (!Array.isArray(element.children) || element.children.some(child => typeof child !== "string") || (!declaration.slots.length && element.children.length))) throw new Error("Invalid component children.");
    if (element.on !== undefined) {
      if (!object(element.on)) throw new Error("Invalid application events.");
      for (const [event, binding] of Object.entries(element.on)) {
        if (!declaration.events.includes(event) || !object(binding) || Object.keys(binding).length !== 2 || typeof binding.action !== "string") throw new Error("Undeclared event or action binding.");
        const params = binding.params;
        if (!object(params) || !Object.hasOwn(applicationCatalog.data.actions, binding.action)) throw new Error("Undeclared application action.");
        if (!applicationCatalog.data.actions[binding.action].params.safeParse(resolveApplicationValue(params, state)).success) throw new Error("Invalid application parameters.");
        if (binding.action === "setState") {
          if (typeof params.statePath !== "string" || ["plugins", "pluginFeeds"].includes(statePointer(params.statePath)[0])) throw new Error("Expected a local pointer.");
        } else {
          if (!["Button", "applicationButton"].includes(element.type) || event !== "press" || !isInvocation(params) || typeof params.capability !== "string") throw new Error("Invalid application action trigger or target.");
          if (!object(value.target_contracts) || typeof value.target_contracts[params.plugin] !== "string") throw new Error("Target plugin contract pin is absent.");
          if (params.resultStatePath && ["plugins", "pluginFeeds"].includes(statePointer(params.resultStatePath)[0])) throw new Error("Expected a local result pointer.");
        }
      }
    }
  }
  const seen = new Set<string>();
  const visit = (id: string, depth: number) => {
    if (depth > applicationProfile.limits.max_depth || seen.has(id) || !Object.hasOwn(elements, id)) throw new Error("Invalid application graph.");
    seen.add(id);
    const element = elements[id] as { children?: string[] };
    for (const child of element.children ?? []) visit(child, depth + 1);
  };
  visit(value.root, 0);
  if (seen.size !== Object.keys(elements).length) throw new Error("Unreachable application elements.");
  admittedApplications.add(value);
  return value as unknown as ApplicationSpec;
}
