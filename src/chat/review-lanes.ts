/** Previously submitted review items remain visible in the gallery. */
export const HUMAN_REVIEW = "Human review: ";
/** A person chose this in chat. It is waiting as a candidate for the catalog. */
export const CATALOG_CANDIDATE = "Catalog candidate: ";

export type ReviewLane = "human" | "catalog";

export function reviewLane(title: string): ReviewLane | null {
  if (title.startsWith(HUMAN_REVIEW)) return "human";
  if (title.startsWith(CATALOG_CANDIDATE)) return "catalog";
  return null;
}

export function reviewTitle(lane: ReviewLane, name: string): string {
  return `${lane === "human" ? HUMAN_REVIEW : CATALOG_CANDIDATE}${name}`;
}

export function reviewLabel(title: string): string {
  return title.replace(/^Human review: /, "").replace(/^Catalog candidate: /, "");
}
