// Reads Base through public nodes and sends through the visitor's own wallet. No keys ever pass through here.
import { createPublicClient, fallback, http, encodeFunctionData, concatHex, toHex, getAddress, BaseError, ContractFunctionRevertedError } from "./viem.js";
import { el } from "./lib.js";

export const CHAIN_ID = 8453;
const RPC = ["https://mainnet.base.org", "https://base-rpc.publicnode.com"];
const base = { id: CHAIN_ID, name: "Base", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: RPC } } };
export const client = createPublicClient({ chain: base, transport: fallback(RPC.map((u) => http(u))), pollingInterval: 1000 });

/** ERC-8021 suffix: code, its length, schema 0, marker. */
export const suffixOf = (code) => (code ? concatHex([toHex(code), toHex(code.length, { size: 1 }), "0x00", `0x${"8021".repeat(8)}`]) : "0x");

const wallets = new Map();
addEventListener("eip6963:announceProvider", (e) => wallets.set(e.detail.info.uuid, e.detail));
dispatchEvent(new Event("eip6963:requestProvider"));

// Only which wallet was used is remembered, never the address. The wallet itself decides whether it still shares one.
const LAST = "telluric-wallet", PLAIN = "injected";
const pick = (w) => ({ provider: w.provider, id: w.info.rdns || w.info.name });
const memory = { get: () => { try { return localStorage.getItem(LAST); } catch { return null; } }, set: (v) => { try { v ? localStorage.setItem(LAST, v) : localStorage.removeItem(LAST); } catch { /* storage blocked: connect again next time */ } } };

/** Let the visitor pick a wallet when there are several. Resolves to { provider, id }. */
async function choose(box) {
  await new Promise((r) => setTimeout(r, 150));
  const list = [...wallets.values()];
  if (!list.length && window.ethereum) return { provider: window.ethereum, id: PLAIN };
  if (!list.length) throw new Error("No wallet found. Install one, or open this page in your wallet app's browser.");
  if (list.length === 1) return pick(list[0]);
  return new Promise((done) => box.replaceChildren(...list.map((w) => el("button", { onclick: () => { box.replaceChildren(); done(pick(w)); } }, w.info.name))));
}

export async function connect(box) {
  const { provider, id } = await choose(box);
  const [account] = await provider.request({ method: "eth_requestAccounts" });
  if (!account) throw new Error("The wallet did not share an address.");
  memory.set(id);
  return follow(provider, account);
}
function follow(provider, account) {
  provider.on?.("accountsChanged", (list) => { if (list?.[0]?.toLowerCase() !== account.toLowerCase()) location.reload(); });
  return { provider, account: getAddress(account) };
}

/** Pick up last time's connection without opening the wallet. Null when there is none, or the wallet is locked. */
export async function resume() {
  const id = memory.get();
  if (!id) return null;
  for (let i = 0; i < 12; i++) {
    const provider = [...wallets.values()].map(pick).find((w) => w.id === id)?.provider ?? (id === PLAIN ? window.ethereum : null);
    if (provider) {
      const [account] = await provider.request({ method: "eth_accounts" }).catch(() => []);
      return account ? follow(provider, account) : null;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}
export function forget() { memory.set(null); location.reload(); }

export async function useBase(provider) {
  const chainId = toHex(CHAIN_ID);
  if (Number(await provider.request({ method: "eth_chainId" })) === CHAIN_ID) return;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (e) {
    if (e.code !== 4902 && e.data?.originalError?.code !== 4902) throw e;
    await provider.request({ method: "wallet_addEthereumChain", params: [{ chainId, chainName: "Base", nativeCurrency: base.nativeCurrency, rpcUrls: [RPC[0]], blockExplorerUrls: ["https://basescan.org"] }] });
  }
  if (Number(await provider.request({ method: "eth_chainId" })) !== CHAIN_ID) throw new Error("The wallet is not on Base.");
}

/** Simulate, send, wait. Throws with a readable message if any step fails. */
export async function write({ provider, account }, { address, abi, functionName, args = [], suffix = "0x" }) {
  await client.simulateContract({ account, address, abi, functionName, args });
  await useBase(provider);
  const data = concatHex([encodeFunctionData({ abi, functionName, args }), suffix]);
  const hash = await provider.request({ method: "eth_sendTransaction", params: [{ from: account, to: address, data }] });
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("The transaction was included but failed.");
  return hash;
}

const ERRORS = {
  AlreadyCheckedIn: "You have already signed today. Come back after midnight UTC.",
  AlreadyCommitted: "You already sent a forecast for that day.",
  TooLate: "That day has already begun.",
  BadReveal: "This forecast does not match what you sealed, or it was already opened.",
  WrongValues: "The day is not final on-chain yet. Try again later.",
  AlreadySummoned: "Someone already holds the spirit of that day.",
  NotEnoughPoints: "You do not have enough points yet.",
};
export function explain(e) {
  if (e?.code === 4001) return "You declined the request in your wallet.";
  if (e instanceof BaseError) {
    const name = e.walk((x) => x instanceof ContractFunctionRevertedError)?.data?.errorName;
    return ERRORS[name] ?? e.shortMessage;
  }
  return e?.message ?? String(e);
}
