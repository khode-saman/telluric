// Counts visits and a few deeds with Vercel Web Analytics. Addresses, results and link codes never leave the page:
// only the bare name of the page or deed is sent.
import { SITE } from "./site.js";

const live = location.origin === SITE && !navigator.globalPrivacyControl;
const send = (path) => { if (live) window.va("pageview", { path }); };
export const page = (path) => path.replace(/^\/([wt])\/.+/, "/$1/card").replace(/(.)\/$/, "$1");
/** `deed` is one of checked, saved, posted or copied. It shows up as the page /did/<deed>. */
export const did = (deed) => send(`/did/${deed}`);

if (live && !window.va) {
  window.va = function () { (window.vaq = window.vaq || []).push(arguments); };
  // Whatever happens above, an address or a query never goes out.
  window.va("beforeSend", (e) => { const u = new URL(e.url); return { ...e, url: u.origin + page(u.pathname) }; });
  const s = document.createElement("script");
  s.defer = true; s.src = "/_vercel/insights/script.js"; s.dataset.disableAutoTrack = "1";
  document.head.append(s);
  send(page(location.pathname));
}
