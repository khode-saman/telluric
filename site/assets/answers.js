// The rules of tomorrow's question, kept apart from the page so they can be tested.
export const BIG = 6, DAY = 86400000;
export const iso = (d) => new Date(d * DAY).toISOString().slice(0, 10);
/** What is written on Base beside the signature. */
export const note = (day, yes) => `M${BIG}+ on ${iso(day)}: ${yes ? "yes" : "no"} `;
/** The wallet's what-if result as it is saved on Base. `v` is an appraised card. */
export const outcome = (v) => (v.drop ? `what if Base had a token: ${v.drop.amount} of 1000000000, with ${v.drop.share}% shared (a game) ` : `magnitude ${v.magnitude.toFixed(1)} (a game) `);
/** Right, wrong or still open. A listed earthquake settles it at once; "none came" waits until an hour after the day. */
export function verdict(yes, quake, day, now) {
  if (quake) return yes ? "right" : "wrong";
  return now < (day + 1) * DAY + 3600000 ? "open" : yes ? "wrong" : "right";
}
