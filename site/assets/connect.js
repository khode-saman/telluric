// The window in which a visitor picks a wallet and waits for it to answer.
import { el } from "./lib.js";

const EN = {
  title: "Pick your wallet", last: "Last used", close: "Close", back: "Choose another wallet",
  wait: (n) => `Approve in ${n}`, hint: "Your wallet should have opened. If not, look for its icon in your browser.",
  no: "You declined the request. Pick a wallet to try again.", busy: "Your wallet already has a request open. Approve it there first.", bad: "The wallet did not answer. Try again.",
  none: "No wallet found in this browser.", open: "Open in", get: "Install", fine: "Connecting only shares your public address. Nothing is signed and nothing is paid.",
};
const FA = {
  title: "انتخاب کیف‌پول", last: "آخرین انتخاب", close: "بستن", back: "انتخاب کیف‌پول دیگر",
  wait: (n) => `در ${n} تأیید کن`, hint: "کیف‌پول باید باز شده باشد. اگر نشد، آیکونش را در مرورگر پیدا کن.",
  no: "درخواست رد شد. برای تلاش دوباره یک کیف‌پول انتخاب کن.", busy: "یک درخواست باز در کیف‌پول داری. اول همان را تأیید کن.", bad: "کیف‌پول پاسخ نداد. دوباره امتحان کن.",
  none: "در این مرورگر کیف‌پولی پیدا نشد.", open: "باز کردن در", get: "نصب", fine: "با اتصال فقط آدرس عمومی‌ات دیده می‌شود. چیزی امضا یا پرداخت نمی‌شود.",
};

/** A wallet's own icon, but only as embedded image data, so no picture is ever fetched from elsewhere. */
function mark({ name, icon }) {
  const letter = () => el("span", { className: "mark", ariaHidden: "true" }, name.slice(0, 1).toUpperCase());
  if (!/^data:image\//.test(icon ?? "")) return letter();
  const img = el("img", { className: "mark", alt: "", src: icon });
  img.onerror = () => img.replaceWith(letter());
  return img;
}

export function chooseWallet({ list, last, changes }) {
  const persian = Boolean(document.querySelector(".deploy")), t = persian ? FA : EN;
  return new Promise((done, fail) => {
    const body = el("div"), title = el("h2", { id: "connect-title" }, t.title);
    const box = el("dialog", { className: "connect" }, el("div", { className: "crest" }, title, el("button", { type: "button", className: "shut", ariaLabel: t.close, onclick: () => box.close() }, "×")), body);
    box.setAttribute("aria-labelledby", "connect-title");
    if (persian) { box.dir = "rtl"; box.classList.add("deploy"); }
    let turn = 0, choosing = true;
    const stop = changes(() => { if (choosing) choices(); });
    const settle = (f, v) => { stop(); turn++; box.onclose = null; box.close(); box.remove(); f(v); };
    box.onclose = () => settle(fail, new Error(""));
    // A click on the backdrop lands on the dialog itself.
    box.onclick = (e) => { if (e.target === box) box.close(); };

    function choices(trouble) {
      choosing = true;
      const found = list().sort((a, b) => (b.id === last) - (a.id === last));
      const rows = found.map((w) => el("button", { type: "button", onclick: () => ask(w) }, mark(w), w.name, el("small", {}, w.id === last ? t.last : "")));
      if (!found.length) {
        const here = location.host + location.pathname, phone = /android|iphone|ipad/i.test(navigator.userAgent);
        const ways = phone ? [["MetaMask", `https://metamask.app.link/dapp/${here}`], ["Base", `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(location.href)}`]] : [["MetaMask", "https://metamask.io/download"], ["Rabby", "https://rabby.io"]];
        rows.push(...ways.map(([name, href]) => el("a", { href, target: phone ? "_self" : "_blank", rel: "noopener" }, mark({ name }), `${phone ? t.open : t.get} ${name}`, "")));
      }
      body.replaceChildren(...(trouble ? [el("p", { className: "trouble", role: "alert" }, trouble)] : []), ...(found.length ? [] : [el("p", { className: "none" }, t.none)]), el("div", { className: "choices" }, ...rows), el("p", { className: "fine" }, t.fine));
    }

    async function ask(w) {
      const mine = ++turn;
      choosing = false;
      const again = el("button", { type: "button", className: "plain", onclick: () => { turn++; choices(); } }, t.back);
      body.replaceChildren(el("div", { className: "waiting", role: "status" }, el("div", { className: "pulse" }, mark(w)), el("strong", {}, t.wait(w.name)), el("span", {}, t.hint), again));
      again.focus();
      try {
        const [account] = await w.provider.request({ method: "eth_requestAccounts" });
        if (mine !== turn) return;
        if (!account) throw new Error("no account");
        settle(done, { wallet: w, account });
      } catch (e) {
        if (mine === turn) choices(e?.code === 4001 ? t.no : e?.code === -32002 ? t.busy : t.bad);
      }
    }

    document.body.append(box);
    choices();
    box.showModal();
    // With a single wallet there is nothing to pick.
    if (list().length === 1) ask(list()[0]);
  });
}
