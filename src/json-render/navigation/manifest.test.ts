import { describe, expect, it } from "vitest";
import { matchRoute, pagePrompt, visibleMenu } from "./manifest";

describe("navigation manifest", () => {
  it("matches routes, treating / as the overview page", () => {
    expect(matchRoute("/")?.item.id).toBe("overview");
    expect(matchRoute("/tched-router/config")?.section.label).toBe("ZeroClaw");
    expect(matchRoute("/nowhere")).toBeNull();
  });

  it("hides only items whose required capability is missing", () => {
    const manifest = [{ id: "s", label: "S", items: [
      { id: "open", label: "Open", route: "/open" },
      { id: "gated", label: "Gated", route: "/gated", requiredCapability: "cap.x" },
    ] }];
    expect(visibleMenu(["cap.y"], manifest)[0].items.map((item) => item.id)).toEqual(["open"]);
    expect(visibleMenu(["cap.x"], manifest)[0].items).toHaveLength(2);
    expect(visibleMenu(undefined, manifest)[0].items.map((item) => item.id)).toEqual(["open"]);
  });

  it("requests the selected page without embedding a template or example graph", () => {
    const prompt = pagePrompt(matchRoute("/containers")!);
    expect(prompt).toContain("Incus Containers");
    expect(prompt).not.toMatch(/"elements"|"root"|Static reference/);
  });
});
