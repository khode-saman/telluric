// Platforms people meet most on Base. Each contract name was checked against its verified source.
export const PLATFORMS = Object.fromEntries(Object.entries({
  Uniswap: ["0x6fF5693b99212Da76ad316178A184AB56D299b43", "0x2626664c2603336E57B271c5C0b26F421741e481", "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD"],
  Aerodrome: ["0xcF77a3Ba9A5CA399B7c97c74d54e5b1Beb874E43", "0xBE6D8f0d05cC4be24d5167a3eF062215bE6D18a5"],
  "LI.FI": ["0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE"],
  KyberSwap: ["0x6131B5fae19EA4f9D964eAc0408E4408b66337b5"],
  "1inch": ["0x111111125421cA6dc452d289314280a0f8842A65"],
  Aave: ["0xA238Dd80C259a72e81d7e4664a9801593F98d1c5"],
  Morpho: ["0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb"],
  "MetaMask smart account": ["0xdb9B1e94B5b69Df7e401DDbedE43491141047dB3"],
  Seaport: ["0x0000000000000068F116a894984e2DB1123eB395"],
  "USDC transfers": ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"],
  "Wrapped Ether": ["0x4200000000000000000000000000000000000006"],
  Telluric: ["0xb9d12842354995a8acC91E256336c4C679cc26A3", "0x6a1bECdA447A73F90644db514FF5b79171534EE8", "0x2C154913ea8D736Af7305CA9C1643F8FBa9AFCa0", "0x2275654Cd6c57F439701385B2Ac83d88Cc68A254"],
}).flatMap(([name, list]) => list.map((a) => [a.toLowerCase(), name])));

/** The verified contract's own name, or null when nobody has published its source. */
export async function contractName(address) {
  try {
    const r = await fetch(`https://sourcify.dev/server/v2/contract/8453/${address}?fields=compilation.name,proxyResolution`, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const j = await r.json();
    return j.proxyResolution?.implementations?.[0]?.name || j.compilation?.name || null;
  } catch { return null; }
}
export const NETWORKS = { Base: "base-rpc", Ethereum: "ethereum-rpc", Optimism: "optimism-rpc", Arbitrum: "arbitrum-one-rpc", Polygon: "polygon-bor-rpc", "BNB Chain": "bsc-rpc", Avalanche: "avalanche-c-chain-rpc", Linea: "linea-rpc", Scroll: "scroll-rpc", Unichain: "unichain-rpc" };
