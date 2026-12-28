// The rules of tomorrow's question, kept apart from the page so they can be tested.
export const BIG = 6, DAY = 86400000;
export const iso = (d) => new Date(d * DAY).toISOString().slice(0, 10);
/** What is written on Base beside the signature. */
export const note = (day, yes) => `M${BIG}+ on ${iso(day)}: ${yes ? "yes" : "no"} `;
/** Right, wrong or still open. A listed earthquake settles it at once; "none came" waits until an hour after the day. */
export function verdict(yes, quake, day, now) {
  if (quake) return yes ? "right" : "wrong";
  return now < (day + 1) * DAY + 3600000 ? "open" : yes ? "wrong" : "right";
}
