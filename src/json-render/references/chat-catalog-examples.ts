import type { Spec } from "@json-render/core";

type Element = Spec["elements"][string];

const nested = (text: string): Element => ({ type: "Text", props: { text } });

/** Offline examples of the dashboard primitives. Shell-only controls never enter a canvas. */
const examples: Record<string, { props: Element["props"]; children?: "text" | "split"; on?: Element["on"] }> = {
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
  applicationOverlay: { props: { title: "Optional details", collapsed: true }, children: "text" },
  applicationInput: { props: { label: "Draft title", value: { $bindState: "/draft" } } },
  applicationButton: {
    props: { label: "Apply draft title" },
    on: { press: { action: "setState", params: { statePath: "/title", value: { $state: "/draft" } } } },
  },
  applicationSelect: { props: { label: "Status", value: { $bindState: "/status" }, options: [{ id: "Draft", name: "Draft" }, { id: "Ready", name: "Ready" }], valueField: "id", labelField: "name" } },
  statusBanner: { props: { title: "Example banner", message: "Inline notice from the chatbot catalog.", tone: "ok" } },
  Grid: { props: { columns: 2, gap: "md" }, children: "split" },
  Card: { props: { title: "Example group", description: "Bordered group", tone: "ok" }, children: "text" },
  kv: { props: { label: "Example key", value: "Example value", kind: "text" } },
  notesPanel: { props: { title: "Example notes", subtitle: "Static pairs", notes: [{ title: "Note", desc: "Rendered catalog note." }] } },
  splitPane: { props: { direction: "horizontal" }, children: "split" },
  streamObject: { props: { pluginId: "json_render" } },
  catalogIndex: { props: {} },
  schemaRenderer: { props: {} },
  container: { props: {}, children: "text" },
  pageHeader: { props: { title: "Example page", subtitle: "Catalog component preview" } },
  Heading: { props: { text: { $state: "/title" }, level: "h2" } },
  Text: { props: { text: { $state: "/draft" } } },
  Badge: { props: { text: { $state: "/status" }, tone: "ok" } },
  row: { props: {}, children: "text" },
  stat: { props: { label: "Example stat", value: "7", unit: "items", trend: "flat" } },
};

export function catalogReferenceSpec(header: Element, reference: Element): Spec {
  const children = ["header", "reference"];
  const elements: Spec["elements"] = {
    root: { type: "container", props: {}, children }, header, reference,
  };
  for (const [type, example] of Object.entries(examples)) {
    const panel = `panel-${type}`;
    const id = `preview-${type}`;
    const preview: Element = { type, props: example.props };
    if (example.on) preview.on = example.on;
    if (example.children) {
      preview.children = [`${id}-start`];
      elements[`${id}-start`] = nested(`Nested content for ${type}.`);
      if (example.children === "split") {
        elements[`${id}-end`] = nested("End pane");
        preview.children.push(`${id}-end`);
      }
    }
    elements[id] = preview;
    elements[panel] = { type: "dashboardPanel", props: { title: type }, children: [id] };
    children.push(panel);
  }
  return { root: "root", elements, state: { title: "Example heading", draft: "Draft title", status: "Draft" } };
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
      "candidate-heading": { type: "Heading", props: { text: "Example candidate", level: "h2" } },
      "candidate-metric": { type: "dashboardMetric", props: { label: "Saved views", value: "1", detail: "Illustrative candidate", tone: "info" } },
      "candidate-status": { type: "dashboardStatus", props: { label: "Unreviewed", detail: "A visual example is not approval to execute a method.", tone: "warning" } },
      "candidate-text": { type: "Text", props: { text: "This candidate composition is rendered from catalog components." } },
      catalog: {
        type: "Card",
        props: { title: "Catalog composition", description: "Approved shared entry", tone: "ok" },
        children: ["catalog-heading", "catalog-badge", "catalog-text"],
      },
      "catalog-heading": { type: "Heading", props: { text: "Example catalog entry", level: "h3" } },
      "catalog-badge": { type: "Badge", props: { text: "Published", tone: "ok" } },
      "catalog-text": { type: "Text", props: { text: "This catalog composition is rendered from catalog components." } },
    },
  };
}
