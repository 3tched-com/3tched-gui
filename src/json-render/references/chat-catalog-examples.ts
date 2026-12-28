import type { Spec } from "@json-render/core";
import { chatCatalog } from "../catalog/chat-catalog";

type Element = Spec["elements"][string];

const nested = (text: string): Element => ({ type: "text", props: { text } });

/** Example props for every JSON-declared chatbot catalog component. Style stays in CSS. */
export const chatCatalogExamples: Record<string, { props: Record<string, unknown>; children?: "text" | "menu" | "tiles" | "split" }> = {
  dashboardPanel: { props: { title: "Example panel", subtitle: "Rendered catalog component", tone: "info" }, children: "text" },
  dashboardDisclosure: { props: { title: "Example disclosure", summary: "Open to read the nested content.", initiallyOpen: true }, children: "text" },
  dashboardMetric: { props: { label: "Connected peers", value: "3", detail: "Illustrative sample", tone: "info" } },
  dashboardKeyValues: { props: { title: "Example facts", rows: [{ label: "Transport", value: "Admitted door" }, { label: "Status", value: "Reference only" }] } },
  dashboardTable: { props: { caption: "Example rows", columns: [{ id: "name", label: "Name" }, { id: "status", label: "Status" }], rows: [{ id: "one", cells: ["Example item", "Reference"] }], emptyLabel: "No rows" } },
  dashboardTabs: { props: { label: "Example tabs", tabs: [{ id: "one", label: "First", content: "First reference panel." }, { id: "two", label: "Second", content: "Second reference panel." }] } },
  dashboardFormPreview: { props: { title: "Example form", fields: [{ id: "name", label: "Name", type: "text", value: "Example", help: "Reference control; no request is sent." }] } },
  dashboardProgress: { props: { label: "Completion", value: 64, detail: "Illustrative percentage" } },
  dashboardBarChart: { props: { title: "Example bars", bars: [{ label: "State", value: 60 }, { label: "Method", value: 30 }] } },
  dashboardEventLog: { props: { title: "Example events", entries: [{ time: "Example 09:00", title: "State committed", detail: "Illustrative event.", tone: "info" }] } },
  dashboardStatus: { props: { label: "Preview", detail: "Rendered catalog status.", tone: "info" } },
  dashboardCode: { props: { title: "Example code", language: "json", code: "{\n  \"example\": true\n}" } },
  dashboardTree: { props: { title: "Example tree", nodes: [{ label: "Resource", detail: "Schema-derived fields", children: [{ label: "Methods", detail: "Admitted methods only" }] }] } },
  dashboardTopology: { props: { title: "Example topology", nodes: [{ id: "a", label: "Client", x: 10, y: 50 }, { id: "b", label: "Service", x: 90, y: 50 }], edges: [{ from: "a", to: "b", label: "Example link" }] } },
  notebookHeader: { props: { title: "Field notes", sourceCount: 1, url: "https://notebooklm.google.com/nb-1" } },
  notebookSourceList: { props: { sources: [{ id: "src-1", title: "Site survey" }] } },
  catalogComponent: { props: { name: "ExampleCatalogComponent" } },
  applicationOverlay: { props: { panel: "chat", title: "Example overlay", collapsed: true }, children: "text" },
  applicationInput: { props: { label: "Example input", value: "Example value" } },
  applicationButton: { props: { label: "Example button" } },
  applicationSelect: { props: { label: "Example select", value: "one", options: [{ id: "one", label: "One" }, { id: "two", label: "Two" }], valueField: "id", labelField: "label" } },
  statusBanner: { props: { title: "Example banner", message: "Inline notice from the chatbot catalog.", tone: "ok" } },
  grid: { props: {}, children: "text" },
  cardEl: { props: { title: "Example card", subtitle: "Titled surface" }, children: "text" },
  card: { props: { title: "Example group", subtitle: "Bordered group", tone: "ok" }, children: "text" },
  statCard: { props: { label: "Example metric", value: "12", sub: "Illustrative", tone: "ok" } },
  kv: { props: { label: "Example key", value: "Example value", kind: "text" } },
  notesPanel: { props: { title: "Example notes", subtitle: "Static pairs", notes: [{ title: "Note", desc: "Rendered catalog note." }] } },
  splitPane: { props: { direction: "horizontal" }, children: "split" },
  streamObject: { props: { pluginId: "json_render", member: null } },
  catalogIndex: { props: {} },
  schemaRenderer: { props: {} },
  toolApproval: { props: {} },
  container: { props: {}, children: "text" },
  pageHeader: { props: { title: "Example page", subtitle: "Catalog component preview" } },
  interfaceGeneration: { props: {} },
  workbenchNavigation: { props: {} },
  tchedRouterPicker: { props: { className: null } },
  chatModeSelector: { props: {} },
  antigravityChatContainer: { props: { streamId: "catalog-preview", title: "Example chat", mode: "live", placeholder: null, workspace: false, active: false, open: true }, children: "text" },
  menuBar: { props: { label: "Example menu" }, children: "menu" },
  menuSection: { props: { id: "example", label: "Example section" }, children: "menu" },
  menuItem: { props: { label: "Example item", route: "/catalog", wip: null, wipReason: null, placeholder: null } },
  generatedRegion: { props: { view: "catalog", title: "Example region", open: true, views: null, status: { catalog: "No generated region content in this reference." } } },
  routeView: { props: { view: "catalog", title: "Example route", views: null, status: { catalog: "No route view content in this reference." } } },
  chatMessage: { props: { role: "agent", content: "Example assistant reply." } },
  chatThread: { props: { streamId: "catalog-preview" } },
  autoTile: { props: { columns: 12, gap: 8, rowHeight: null, boardId: "catalog-preview", reorderable: false, fit: "content", className: null }, children: "tiles" },
  autoTileItem: { props: { size: "medium", contentType: "text", tileId: "example-tile", className: null }, children: "text" },
  heading: { props: { text: "Example heading", level: 2 } },
  text: { props: { text: "Example body text from the chatbot catalog." } },
  badge: { props: { text: "Ready", label: "Example badge", tone: "ok" } },
  row: { props: {}, children: "text" },
  stat: { props: { label: "Example stat", value: "7", unit: "items", trend: "flat" } },
};

function addExample(elements: Spec["elements"], name: string): string {
  const example = chatCatalogExamples[name];
  if (!example) throw new Error(`Missing catalog example: ${name}`);
  const id = `preview-${name}`;
  const children: string[] = [];
  if (example.children === "text") {
    const child = `${id}-text`;
    elements[child] = nested(`Nested content for ${name}.`);
    children.push(child);
  } else if (example.children === "split") {
    elements[`${id}-start`] = nested("Start pane");
    elements[`${id}-end`] = nested("End pane");
    children.push(`${id}-start`, `${id}-end`);
  } else if (example.children === "tiles") {
    const tile = `${id}-tile`;
    const text = `${tile}-text`;
    elements[text] = nested("Tile content");
    elements[tile] = { type: "autoTileItem", props: chatCatalogExamples.autoTileItem.props, children: [text] };
    children.push(tile);
  } else if (example.children === "menu") {
    if (name === "menuBar") {
      const section = `${id}-section`;
      const item = `${id}-item`;
      elements[item] = { type: "menuItem", props: chatCatalogExamples.menuItem.props };
      elements[section] = { type: "menuSection", props: { id: "example", label: "Example section" }, children: [item] };
      children.push(section);
    } else {
      const item = `${id}-item`;
      elements[item] = { type: "menuItem", props: chatCatalogExamples.menuItem.props };
      children.push(item);
    }
  }
  elements[id] = children.length
    ? { type: name, props: example.props, children }
    : { type: name, props: example.props };
  return id;
}

export function catalogReferenceSpec(header: Element, reference: Element): Spec {
  const names = Object.keys(chatCatalog.data.components);
  const missing = names.filter((name) => !chatCatalogExamples[name]);
  if (missing.length) throw new Error(`Catalog examples missing: ${missing.join(", ")}`);
  const elements: Spec["elements"] = {
    root: { type: "container", props: {}, children: ["header", "reference"] },
    header,
    reference,
  };
  for (const name of names) {
    const panel = `panel-${name}`;
    const preview = addExample(elements, name);
    elements[panel] = {
      type: "dashboardPanel",
      props: { title: name, subtitle: "Rendered with example props" },
      children: [preview],
    };
    (elements.root.children as string[]).push(panel);
  }
  return { root: "root", elements };
}

/** Gallery page: rendered candidate and catalog compositions, not name tables. */
export function galleryReferenceSpec(header: Element, reference: Element): Spec {
  return {
    root: "root",
    elements: {
      root: { type: "container", props: {}, children: ["header", "reference", "candidate", "catalog"] },
      header,
      reference,
      candidate: {
        type: "dashboardPanel",
        props: { title: "Candidate composition", subtitle: "Private until review and publication", tone: "info" },
        children: ["candidate-heading", "candidate-metric", "candidate-status", "candidate-text"],
      },
      "candidate-heading": { type: "heading", props: { text: "Example candidate", level: 2 } },
      "candidate-metric": { type: "dashboardMetric", props: { label: "Saved views", value: "1", detail: "Illustrative candidate", tone: "info" } },
      "candidate-status": { type: "dashboardStatus", props: { label: "Unreviewed", detail: "A visual example is not approval to execute a method.", tone: "warning" } },
      "candidate-text": { type: "text", props: { text: "This candidate composition is rendered from catalog components." } },
      catalog: {
        type: "card",
        props: { title: "Catalog composition", subtitle: "Approved shared entry", tone: "ok" },
        children: ["catalog-heading", "catalog-badge", "catalog-text"],
      },
      "catalog-heading": { type: "heading", props: { text: "Example catalog entry", level: 3 } },
      "catalog-badge": { type: "badge", props: { text: "Published", label: "Catalog", tone: "ok" } },
      "catalog-text": { type: "text", props: { text: "This catalog composition is rendered from catalog components." } },
    },
  };
}
