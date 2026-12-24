import { $, el, load, fail } from "./lib.js";
import { client, connect, write, explain, suffixOf } from "./chain.js";
import { getAddress, isAddress, parseAbi } from "./viem.js";
const abi = parseAbi(["function setReporter(address)", "function reporter() view returns (address)", "function guardian() view returns (address)", "error Unauthorized()"]);
const say = (t) => { $("message").textContent = t; $("message").hidden = !t; };
try {
  const { contracts, builderCode } = await load();
  const address = contracts.addresses.TelluricLedger;
  const read = (functionName) => client.readContract({ address, abi, functionName });
  const show = async () => { $("now").textContent = await read("reporter"); };
  let me;
  await show();
  $("connect").onclick = async () => {
    try {
      say("");
      me = await connect($("wallets"));
      $("who").replaceChildren("وصل شد: ", el("code", { dir: "ltr" }, me.account));
      const guardian = await read("guardian");
      $("change").disabled = guardian !== me.account;
      if (guardian !== me.account) say(`این حساب مدیر نیست. در کیف‌پول به ${guardian} برو و دوباره وصل شو.`);
    } catch (e) { say(explain(e)); }
  };
  $("change").onclick = async () => {
    try {
      say("");
      const raw = $("next").value.trim();
      if (!isAddress(raw)) throw new Error("آدرس درست نیست. باید با 0x شروع شود و ۴۲ حرف باشد.");
      const next = getAddress(raw);
      if (BigInt(next) === 0n) throw new Error("این آدرس خالی است.");
      if (next === me.account) throw new Error("ربات و مدیر باید دو کیف‌پول جدا باشند.");
      if (next === await read("reporter")) throw new Error("این آدرس همین حالا ربات است.");
      $("change").disabled = true;
      await write(me, { address, abi, functionName: "setReporter", args: [next], suffix: suffixOf(builderCode) });
      await show();
      say("انجام شد. ربات عوض شد. حالا آدرس جدید را برای Claude بفرست.");
    } catch (e) { say(explain(e)); }
    $("change").disabled = false;
  };
} catch (e) { fail(e); }
