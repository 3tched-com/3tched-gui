/** Design intent for dashboard-initiated turns. User chat goes to the door unchanged. */
export function catalogPresentationMessage(intent: string): string {
  return [
    intent,
    "Compose a responsive light/dark canvas for this task using the sealed catalog and verified data. Show gaps honestly. Bind state with $state and editable values with $bindState. Use only declared, granted actions on explicit user input.",
  ].join("\n");
}
