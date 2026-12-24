import { $, el } from "./lib.js";
import { client, connect, useBase, explain } from "./chain.js";
import { encodeDeployData, formatEther, getAddress, isAddress, parseAbi } from "./viem.js";

const STORE = "telluric-deploy";
const ABI = {
  TelluricLedger: parseAbi(["constructor(address guardian, address reporter)", "function guardian() view returns (address)", "function reporter() view returns (address)"]),
  ForecastArena: parseAbi(["constructor(address ledger)", "function ledger() view returns (address)"]),
  DaySpirit: parseAbi(["constructor(address ledger, address arena)", "function ledger() view returns (address)", "function arena() view returns (address)"]),
  DailyCheckIn: [],
};
const NAMES = Object.keys(ABI);
const code = await fetch("/assets/bytecode.json").then((r) => r.json());
let me, state = { tx: {}, at: {} };
try { state = JSON.parse(localStorage.getItem(STORE)) ?? state; } catch { /* resume is then unavailable */ }
const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* see above */ } };
const say = (t) => { $("message").textContent = t; $("message").hidden = !t; };
const args = (n, at) => ({ TelluricLedger: [state.guardian, state.reporter], ForecastArena: [at.TelluricLedger], DaySpirit: [at.TelluricLedger, at.ForecastArena], DailyCheckIn: [] })[n];
const initcode = (n, at) => (NAMES.indexOf(n) === 3 ? code[n] : encodeDeployData({ abi: ABI[n], bytecode: code[n], args: args(n, at) }));

function steps(now) {
  $("steps").replaceChildren(...NAMES.map((n) => el("p", {}, `${state.at[n] ? "✓" : n === now ? "…" : "–"} ${n} `, state.at[n] ? el("a", { href: `https://basescan.org/address/${state.at[n]}`, dir: "ltr" }, el("code", {}, state.at[n])) : "")));
}
function finish() {
  if (!NAMES.every((n) => state.at[n])) return;
  $("json").textContent = JSON.stringify({ ...state.at, guardian: state.guardian, reporter: state.reporter }, null, 2);
  $("result").hidden = false;
}
if (state.reporter) $("reporter").value = state.reporter;
steps();
finish();

$("connect").onclick = async () => {
  try {
    say("");
    me = await connect($("wallets"));
    await useBase(me.provider);
    const balance = await client.getBalance({ address: me.account });
    $("who").replaceChildren("مدیر: ", el("code", { dir: "ltr" }, me.account), ` · موجودی روی Base: ${Number(formatEther(balance)).toFixed(6)} ETH`);
    if (state.guardian && state.guardian !== me.account) return say(`این دیپلوی با کیف‌پول ${state.guardian} شروع شده. با همان ادامه بده.`);
    $("estimate").disabled = false;
  } catch (e) { say(explain(e)); }
};
$("reporter").oninput = () => { $("deploy").disabled = true; };
$("estimate").onclick = async () => {
  try {
    say("");
    const raw = $("reporter").value.trim();
    if (!isAddress(raw)) throw new Error("آدرس ربات درست نیست. باید با 0x شروع شود و ۴۲ حرف باشد.");
    const reporter = getAddress(raw);
    if (reporter === me.account) throw new Error("ربات و مدیر باید دو کیف‌پول جدا باشند.");
    if (state.tx.TelluricLedger && state.reporter !== reporter) throw new Error(`قرارداد اول با ربات ${state.reporter} ساخته شده. همان آدرس را بگذار.`);
    state.guardian = me.account; state.reporter = reporter;
    const stand = { TelluricLedger: state.at.TelluricLedger ?? me.account, ForecastArena: state.at.ForecastArena ?? me.account };
    const left = NAMES.filter((n) => !state.at[n]);
    const gas = (await Promise.all(left.map((n) => client.estimateGas({ account: me.account, data: initcode(n, stand) })))).reduce((a, b) => a + b, 0n);
    const [price, balance] = await Promise.all([client.getGasPrice(), client.getBalance({ address: me.account })]);
    const cost = gas * price;
    $("cost").textContent = `تخمین برای ${left.length} قرارداد: حدود ${Number(formatEther(cost)).toFixed(7)} ETH، به‌علاوه‌ی کارمزد کوچک داده. مبلغ نهایی را کیف‌پول نشان می‌دهد.`;
    if (balance < cost * 2n) throw new Error("موجودی کیف‌پول مدیر کم است. کمی ETH روی شبکه‌ی Base به آن بفرست.");
    $("deploy").disabled = left.length === 0;
  } catch (e) { $("deploy").disabled = true; say(explain(e)); }
};
$("deploy").onclick = async () => {
  $("deploy").disabled = $("estimate").disabled = $("reporter").disabled = true;
  say("");
  try {
    await useBase(me.provider);
    for (const n of NAMES) {
      if (state.at[n]) continue;
      steps(n);
      if (!state.tx[n]) {
        state.tx[n] = await me.provider.request({ method: "eth_sendTransaction", params: [{ from: me.account, data: initcode(n, state.at) }] });
        keep();
      }
      const r = await client.waitForTransactionReceipt({ hash: state.tx[n], timeout: 300000 });
      if (r.status !== "success" || !r.contractAddress) { delete state.tx[n]; keep(); throw new Error(`ساخت ${n} ناموفق بود. دوباره امتحان کن.`); }
      state.at[n] = getAddress(r.contractAddress);
      keep();
      steps();
    }
    const get = (n, f) => client.readContract({ address: state.at[n], abi: ABI[n], functionName: f });
    const [g, r, a, sl, sa] = await Promise.all([get("TelluricLedger", "guardian"), get("TelluricLedger", "reporter"), get("ForecastArena", "ledger"), get("DaySpirit", "ledger"), get("DaySpirit", "arena")]);
    if (g !== state.guardian || r !== state.reporter || a !== state.at.TelluricLedger || sl !== a || sa !== state.at.ForecastArena) throw new Error("قراردادها ساخته شدند ولی تنظیماتشان با هم نمی‌خواند. قبل از استفاده، به Claude بگو.");
    say("تمام شد. هر چهار قرارداد ساخته و بررسی شدند.");
    finish();
  } catch (e) {
    say(explain(e));
    $("deploy").disabled = $("estimate").disabled = false;
  }
};
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("json").textContent); $("copy").textContent = "کپی شد"; }
  catch { getSelection().selectAllChildren($("json")); }
};
