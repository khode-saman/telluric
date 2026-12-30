// Turns what a visitor typed, an address or a Basename, into an address. Nothing is connected or signed.
import { concatHex, getAddress, isAddress, keccak256, toHex } from "./viem.js";
import { client } from "./chain.js";

const REGISTRY = "0xB94704422c2a1E396835A571837Aa5AE53285a95"; // Basenames on Base
const node = (name) => name.split(".").reverse().reduce((h, part) => keccak256(concatHex([h, keccak256(toHex(part))])), `0x${"0".repeat(64)}`);
/** Both calls answer with one address, padded to 32 bytes. */
async function ask(to, selector, hash) {
  const { data } = await client.call({ to, data: concatHex([selector, hash]) });
  return data && BigInt(data) ? getAddress(`0x${data.slice(-40)}`) : null;
}

export async function lookup(typed) {
  const text = typed.trim(), address = text.match(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/)?.[0]; // a pasted explorer link works too
  if (address && isAddress(address.toLowerCase())) return getAddress(address.toLowerCase());
  const name = text.toLowerCase();
  if (!/^[a-z0-9-]+\.base\.eth$/.test(name)) throw new Error("That is not an address. It should start with 0x and have 42 characters, or be a name like alice.base.eth.");
  const hash = node(name), resolver = await ask(REGISTRY, "0x0178b8bf", hash), found = resolver && (await ask(resolver, "0x3b3b57de", hash));
  if (!found) throw new Error(`${name} does not point to an address.`);
  return found;
}
