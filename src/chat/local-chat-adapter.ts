import type {
  ChatAdapter,
  ChatRequest,
  ChatResponse,
  ProviderOption,
  RouteSelection,
} from "./chat-adapter";

const LOCAL_PROVIDERS: ProviderOption[] = [
  {
    id: "local-lab",
    label: "Local Lab",
    models: [
      {
        id: "atlas-compact",
        label: "Atlas Compact",
        detail: "Fast deterministic response path",
      },
      {
        id: "atlas-reasoning",
        label: "Atlas Reasoning",
        detail: "Long-form local simulation",
      },
    ],
  },
  {
    id: "browser-sim",
    label: "Browser Simulator",
    models: [
      {
        id: "pattern-engine-v2",
        label: "Pattern Engine v2",
        detail: "Schema layout preview",
      },
      {
        id: "fixture-small",
        label: "Fixture Small",
        detail: "Minimal test fixture",
      },
    ],
  },
];

let messageSequence = 0;

function responseId(): string {
  messageSequence += 1;
  return `local-agent-${messageSequence}`;
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, milliseconds));
}

function assertSelection(selection: RouteSelection): RouteSelection {
  const provider = LOCAL_PROVIDERS.find((entry) => entry.id === selection.providerId);
  const model = provider?.models.find((entry) => entry.id === selection.modelId);
  if (!provider || !model) {
    throw new Error("That local provider/model route is not available.");
  }
  return selection;
}

export function createLocalChatAdapter(delayMilliseconds = 420): ChatAdapter {
  return {
    kind: "local",
    providers: LOCAL_PROVIDERS,
    uiSurfaces: {
      async purposes() {
        return {
          "/chat": "vite, svelte-kit, json-render, ai-sdk, chat-sdk",
          "/models": "vite, svelte-kit, json-render, ai-sdk, chat-sdk",
        };
      },
    },
    async selectRoute(selection) {
      await wait(90);
      return assertSelection(selection);
    },
    async submit(request: ChatRequest): Promise<ChatResponse> {
      assertSelection(request.route);
      await wait(delayMilliseconds);
      return {
        message: {
          id: responseId(),
          role: "agent",
          content: "You’re offline. Open the reference library to preview examples, or connect to the door to generate an interface.",
        },
      };
    },
  };
}
