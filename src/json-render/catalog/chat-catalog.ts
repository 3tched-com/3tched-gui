import { canvasCatalog } from "../references/canvas-contract";
import { defineCatalog } from "@json-render/core";
import { schema } from "@json-render/svelte/schema";
import { z } from "zod";

/**
 * Active chatbot catalog. Every JSON-declared reference element the chatbot
 * may render is declared here and implemented in chat-registry.ts.
 * `appCatalog` remains the broader copied contract.
 */
export const chatCatalog = defineCatalog(schema, {
  components: {
    ...canvasCatalog.data.components,
    toolApproval: {
      props: z.object({}),
      slots: [],
      description: "Trusted human-only confirmation for an exact pending chat mutation; arguments and digest come from the admitted backend, never model props.",
    },
    interfaceGeneration: {
      props: z.object({}),
      slots: [],
      description: "Trusted post-login interface generation status and explicit retry. Uses the authenticated runtime, never grants permissions or substitutes local samples.",
    },
    workbenchNavigation: {
      props: z.object({}),
      slots: [],
      description: "Local workspace navigation for canvas, independent accountability evidence, compliance, and recorded schema routing; does not select a chat mode or grant permissions.",
    },
    tchedRouterPicker: {
      props: z.object({ className: z.string().nullable() }),
      slots: [],
      description: "Mode-aware provider and model selection from one shared catalog; selecting a model sets the route immediately with confirmed state and contextual errors; Control Plane model changes require root password authorization for each task through the adapter.",
    },
    chatModeSelector: {
      props: z.object({}),
      slots: [],
      description: "Door-authoritative session mode selection and its subscribed knowledge notices; unavailable projects are hidden.",
    },
    antigravityChatContainer: {
      props: z.object({
        streamId: z.string(),
        title: z.string().nullable(),
        mode: z.enum(["live", "accountability"]).nullable(),
        placeholder: z.string().nullable(),
        workspace: z.boolean().nullable(),
        active: z.boolean().nullable(),
        open: z.boolean().nullable(),
      }),
      slots: ["default"],
      description: "Interactive chat frame beside the selected data view in the application spec. On the chat route it fills the content area. On a page it stays below the view, with its composer outside the data canvas. Bind open with $bindState to collapse it without unmounting the conversation.",
    },
    menuBar: {
      props: z.object({ label: z.string() }),
      slots: ["default"],
      description: "Horizontal application menu bar (role menubar). Its children are menuSection elements, left to right. Wraps to a second row instead of hiding sections; only one pulldown is open at a time.",
    },
    menuSection: {
      props: z.object({ id: z.string(), label: z.string() }),
      slots: ["default"],
      description: "One menu bar entry: a trigger plus its pulldown, whose children are menuItem elements in order. Opens on hover, click, Enter or Space and closes shortly after the pointer leaves, or on Escape. Marks itself active when it holds the current page.",
    },
    menuItem: {
      props: z.object({
        label: z.string(),
        route: z.string().nullable(),
        wip: z.boolean().nullable(),
        wipReason: z.string().nullable(),
        placeholder: z.boolean().nullable(),
      }),
      slots: [],
      description: "One link in a menu pulldown that navigates to route. Marks the current page itself; wip items show wipReason when hovered; placeholder items (route null) are shown disabled and do not navigate.",
    },
    generatedRegion: {
      props: z.object({
        view: z.string(),
        title: z.string().nullable(),
        open: z.boolean().nullable().optional(),
        views: z.record(z.string(), z.unknown()).nullable(),
        status: z.record(z.string(), z.string()).nullable(),
      }),
      slots: [],
      events: ["missing", "retry"] as const,
      description: "A fixed region (such as the menu) whose content the chatbot renders. Bind open with $bindState to collapse it in place. Emits missing when the region has no content yet, and retry from its error state.",
    },
    routeView: {
      props: z.object({
        view: z.string().nullable(),
        title: z.string().nullable(),
        views: z.record(z.string(), z.unknown()).nullable(),
        status: z.record(z.string(), z.string()).nullable(),
      }),
      slots: [],
      events: ["missing", "retry"] as const,
      description: "Shows the view for the current route. Emits missing when that route has no view yet, and retry from its error state. Views already visited stay mounted but hidden.",
    },
    chatMessage: {
      props: z.object({
        role: z.enum(["user", "agent", "system"]),
        content: z.string(),
      }),
      slots: [],
      description: "Individual message in the local Json Render state thread.",
    },
    chatThread: {
      props: z.object({ streamId: z.string() }),
      slots: [],
      description: "Conversation messages from the selected verified session scope.",
    },
    autoTile: {
      props: z.object({
        columns: z.number().nullable(),
        gap: z.number().nullable(),
        rowHeight: z.number().nullable(),
        boardId: z.string().nullable(),
        reorderable: z.boolean().nullable(),
        fit: z.enum(["content", "hint"]).nullable(),
        className: z.string().nullable(),
      }),
      slots: ["default"],
      events: ["reorder"] as const,
      description: "Dense golden-ratio tile board with local pointer and keyboard reordering.",
    },
    autoTileItem: {
      props: z.object({
        size: z.enum(["small", "medium", "large"]).nullable(),
        contentType: z.string().nullable(),
        tileId: z.string().nullable(),
        className: z.string().nullable(),
      }),
      slots: ["default"],
      events: ["resize"] as const,
      description: "One deterministic Mondrian tile with a visible drag handle.",
    },
  },
  actions: {
    ...canvasCatalog.data.actions,
    generateView: {
      params: z.object({ view: z.string(), retry: z.boolean().nullable() }),
      description: "Restore a route's saved view through the authenticated gallery, or ask the chatbot through the door for a missing view; keep the result under /shell/pages. An explicit retry belongs to that view's error state.",
    },
  },
});

export type ChatCatalog = typeof chatCatalog;
