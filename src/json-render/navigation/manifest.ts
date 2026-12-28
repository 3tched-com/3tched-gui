import type { Spec } from "@json-render/core";
import { catalogPresentationMessage } from "../references/reference-chat";

/** Sections the shell may show. No section outside this list is permitted. */
export const SECTION_ORDER = ['Chat', 'UI Model', 'Control', 'Agent', 'Infrastructure', 'ZeroClaw', 'Settings', 'Blobs', 'Plugins', 'Coming Soon'] as const;
export type SectionLabel = typeof SECTION_ORDER[number];

export interface NavItem {
  id: string;
  label: string;
  route: string | null;
  /** Lucide icon name shown beside the label in the menu. */
  icon?: string;
  /** Numeric sort position within its section. */
  order?: number;
  wip?: boolean;
  /** Shown to the user when wip is true. */
  wipReason?: string;
  placeholder?: boolean;
  requiredCapability?: string;
}

export interface NavSection {
  id: string;
  /** Must be one of SECTION_ORDER. */
  label: SectionLabel;
  items: NavItem[];
}

const item = (label: string, route: string, extra: Partial<NavItem> = {}): NavItem => ({
  id: route.slice(1).replaceAll("/", "-"),
  label,
  route,
  ...extra,
});
const wip = (label: string, route: string, wipReason = 'Work in progress') =>
  item(label, route, { wip: true, wipReason });
const soon = (label: string): NavItem => ({
  id: label.toLowerCase().replaceAll(" ", "-"),
  label,
  route: null,
  placeholder: true,
});

export const CHAT_VIEW = "antigravity-chat";

export const navigationManifest: NavSection[] = [
  { id: "chat", label: "Chat", items: [item("Chat", "/antigravity/chat"), item("Accountability", "/accountability")] },
  {
    id: "ui-model",
    label: "UI Model",
    items: [item("Catalog", "/catalog"), item("Gallery", "/gallery"), item("Generate", "/generate"), item("Antigravity LLM", "/antigravity-llm")],
  },
  {
    id: "control",
    label: "Control",
    items: [item("Overview", "/overview"), item("Orchestration", "/orchestration"), item("Services", "/services"), item("LLM", "/llm")],
  },
  {
    id: "agent",
    label: "Agent",
    items: [
      item("Agents", "/agents"),
      item("Assistant", "/assistant"),
      item("Routable Models", "/models"),
      item("Tools", "/tools"),
      item("Workflows", "/workflows"),
      item("Security", "/security"),
      item("Skills", "/skills"),
      item("Knowledge", "/knowledge"),
      item("Embedding Pipeline", "/embedding"),
    ],
  },
  {
    id: "infrastructure",
    label: "Infrastructure",
    items: [
      item("Containers", "/containers"),
      item("Privacy Network", "/privacy-network"),
      item("Network Control", "/netmaker"),
      item("Open vSwitch", "/ovs"),
      item("OpenFlow", "/openflow"),
      item("BTRFS Storage", "/btrfs"),
      item("Data Stores", "/data-stores"),
    ],
  },
  {
    id: "zeroclaw",
    label: "ZeroClaw",
    items: [
      item("3tched Config", "/tched-router/config"),
      wip("Gateway", "/gateway"),
      wip("Channels", "/channels"),
      wip("Cron", "/cron"),
      wip("Integrations", "/integrations"),
      wip("Hardware", "/hardware"),
    ],
  },
  {
    id: "settings",
    label: "Settings",
    items: [
      item("Config", "/config"),
      item("Inspector", "/inspector"),
      item("State", "/state"),
      item("Logs", "/logs"),
      wip("E-Stop", "/estop"),
      item("gRPC Diagnostics", "/grpc"),
      item("gRPC Explorer", "/explorer"),
      item("Invoke", "/invoke"),
    ],
  },
  { id: "blobs", label: "Blobs", items: [item("Sealed Blobs", "/blobs")] },
  { id: "plugins", label: "Plugins", items: [item("Stream", "/plugins")] },
  {
    id: "coming-soon",
    label: "Coming Soon",
    items: [soon("Dreams"), soon("Reflections"), soon("Observability"), soon("Live Trace")],
  },
];

/** Svelte's renderer cannot filter a repeat by item, so filtering happens in the data. */
export function visibleMenu(capabilities: readonly string[] | undefined, manifest = navigationManifest): NavSection[] {
  return manifest
    .map((section) => ({
      ...section,
      items: section.items.filter(
        (entry) => !entry.requiredCapability || capabilities?.includes(entry.requiredCapability),
      ),
    }))
    .filter((section) => section.items.length > 0);
}

/** Navigation is available before inference; the manifest is its only data source. */
export function menuSpec(sections: Array<{ id: string; label: string; items: Array<Partial<NavItem>> }>): Spec {
  const elements: Spec["elements"] = {
    menu: { type: "menuBar", props: { label: "Main" }, children: sections.map((section) => `section-${section.id}`) },
  };
  for (const section of sections) {
    const items = section.items.map((entry, index) => `item-${section.id}-${index}`);
    elements[`section-${section.id}`] = {
      type: "menuSection",
      props: { id: section.id, label: section.label },
      children: items,
    };
    section.items.forEach((entry, index) => {
      elements[items[index]] = {
        type: "menuItem",
        props: {
          label: entry.label ?? "",
          route: entry.route ?? null,
          wip: entry.wip ?? null,
          wipReason: entry.wipReason ?? null,
          placeholder: entry.placeholder ?? null,
        },
      };
    });
  }
  return { root: "menu", elements };
}

export interface RouteMatch {
  section: NavSection;
  item: NavItem;
}

/** Page intent only. The shell already owns navigation, chat and model controls. */
export function pagePrompt({ section, item }: RouteMatch): string {
  return catalogPresentationMessage(
    `Render the ${section.label} › ${item.label} page region without shell controls.${item.wip ? " Work in progress: read only." : ""}`,
  );
}

export function matchRoute(pathname: string, manifest = navigationManifest): RouteMatch | null {
  const path = pathname === "/" ? "/overview" : pathname.replace(/\/+$/, "");
  for (const section of manifest) {
    for (const entry of section.items) {
      if (entry.route === path) return { section, item: entry };
    }
  }
  return null;
}
