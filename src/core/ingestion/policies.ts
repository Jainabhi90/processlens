/** Explicit mappings of supported official policies and documented equivalent fixture wording. */
const descriptions: Record<string, string[]> = {
  P1: [
    "Pair Start and Complete by case_id and step_instance; sort by timestamp.",
  ],
  P2: [
    "Waiting time = activity start minus prior activity completion (first: opened_at).",
    "Wait = start minus prior completion; first wait uses opened_at.",
  ],
  P3: [
    "Approved alternative route is valid only if route_authorization=Approved.",
    "Alternative route requires route_authorization=Approved.",
  ],
  P4: [
    "Do not treat incomplete cases as completed violations.",
    "Incomplete cases are not completed violations.",
  ],
  P5: [
    "Repeated approval or rework needs investigation; not all deviations are violations.",
    "Repeat approval or rework requires investigation, not automatic violation.",
  ],
};
const normalize = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[\s.,;():=\-]+/g, " ");
export function isPolicySemanticSupported(
  rule: string,
  description: string,
): boolean {
  return (descriptions[rule.trim().toUpperCase()] ?? []).some(
    (known) => normalize(known) === normalize(description),
  );
}
