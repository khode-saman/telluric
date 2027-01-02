# Telluric

**[telluric-seven.vercel.app](https://telluric-seven.vercel.app)**

An observatory for two planets, one physical and one digital. It keeps a daily, verifiable diary of **Earth** and of **Base**, and four contracts live off it.

Every day a workflow records the previous UTC day's earthquakes (USGS) and geomagnetic activity (NOAA) together with the pulse of Base mainnet, commits them to a Merkle root, scores yesterday's forecasts, publishes tomorrow's, and draws the day.

## Latest observation

<!-- live:start -->
**2027-01-01** (UTC), day 20819

<img src="docs/latest.svg" width="260" alt="Drawing generated from the latest day's measurements">

| Metric | Value |
|---|---|
| Earthquakes M4.5+ | 12 |
| Strongest magnitude | 5.40 |
| Peak Kp | 4.00 |
| Mean Kp | 2.83 |
| Base transactions (thousands) | 10,150 |
| Base block space used (%) | 11.41 |
| Median Base fee (gwei) | 0.005000 |
| Peak Base fee (gwei) | 0.010023 |

Latest [base/base](https://github.com/base/base) release: [v1.7.0](https://github.com/base/base/releases/tag/v1.7.0)

Merkle root: `0x122b87ecea71ff5c3534f5b088dc28d9203f98b7e7f3b76447e4c6f0f2fe116e`

| Model | Days scored | Accuracy (0–1000) |
|---|---|---|
| climatology | 10 | 789 |
| smoothing | 10 | 783 |
| persistence | 10 | 755 |
<!-- live:end -->

## Contracts

| Contract | Role |
|---|---|
| [`TelluricLedger`](src/TelluricLedger.sol) | **Memory.** One Merkle root per day, open to correction for 24 hours, then immutable. |
| [`ForecastArena`](src/ForecastArena.sol) | **Foresight.** Commit–reveal forecasts for non-transferable points. Unrevealed forecasts count against you. |
| [`DaySpirit`](src/DaySpirit.sol) | **Art.** One soulbound token per day, drawn on-chain from that day's measurements and bought with forecasting points. |
| [`DailyCheckIn`](src/DailyCheckIn.sol) | **Presence.** One signature per address per day, and a streak. |

Live on Base mainnet: [ledger](https://basescan.org/address/0xb9d12842354995a8acC91E256336c4C679cc26A3), [arena](https://basescan.org/address/0x6a1bECdA447A73F90644db514FF5b79171534EE8), [spirits](https://basescan.org/address/0x2C154913ea8D736Af7305CA9C1643F8FBa9AFCa0), [check-in](https://basescan.org/address/0x2275654Cd6c57F439701385B2Ac83d88Cc68A254).

```
USGS + NOAA + Base -> observer -> data/ (git) -> root -> TelluricLedger
                                                   |-> ForecastArena -> points -> DaySpirit
```

The observer is Python with no dependencies. The Solidity tests replay the observer's newest output through the contracts, so a mismatch in hashing, proofs or drawing fails the daily run before anything is committed.

## What is automated

Commits marked `Automated-by: telluric-observer` are made by [`observe.yml`](.github/workflows/observe.yml). Commits without that line are not made by the bot. A day whose source data is incomplete is left as a gap, not filled in.

## Data layout

- `data/days/YYYY/MM/DD.json`: raw events, metrics, root and proofs. See the units below.
- `data/forecasts/`: baseline forecasts, published before the day they describe.
- `data/scoreboard.json`: cumulative model scores.
- `reports/`: weekly summaries.
- `docs/days/`: one drawing per day.
- `api/wallet.js`: reads one address's public Base history through Alchemy. Set `ALCHEMY_API_KEY` in Vercel; without it the wallet page still shows counts and networks.
- `site/assets/omen.js`: asks whether an earthquake of magnitude 6 or more will hit tomorrow. The answer is plain text after the `checkIn()` call, so it is public on Base without another contract. The result comes from USGS.
- `site/assets/whatif.js`: a game that imagines a Base token and shares part of it out by activity. No such token has been announced.
- `site/assets/count.js`: counts visits, checks, posts and signatures with Vercel Web Analytics, without addresses or results.
- `observer/census.py`: estimates once a month how established wallets on Base (5+ transactions, more than a year old) are spread by transactions, fees and age, from random blocks. The wallet page compares against `site/assets/ranks.json`.
- `site/assets/score.js`: the ranks and the magnitude of a wallet. It is a playful score, not a price.
- `api/card.js`, `api/share.js`: the image and the page behind a shared link. The link carries the numbers and only the first and last four characters of the address. It is not signed, so a card is a souvenir, not proof.
- `site/`: the website, static pages built with `node site/build.mjs`.

## Metrics

| Key | Source | Unit |
|---|---|---|
| `QUAKE_COUNT` | USGS | earthquakes of M4.5 or more |
| `QUAKE_MAX_MAG` | USGS | magnitude ×100 |
| `KP_MAX`, `KP_MEAN` | NOAA SWPC | Kp ×100 |
| `BASE_TX` | Base RPC | thousands of transactions, estimated |
| `BASE_LOAD` | Base RPC | gas used / gas limit, % ×100 |
| `BASE_FEE`, `BASE_FEE_PEAK` | Base RPC | median and highest sampled base fee, in thousands of wei |

Base values come from 600 evenly spaced blocks per day. Each day file stores the first and last block, so anyone can repeat the sampling. The day's boundaries are found by timestamp, so changes in block time do not matter.

## Run it

```sh
git clone --depth 1 --branch v1.9.7 https://github.com/foundry-rs/forge-std lib/forge-std
forge test
python3 -m unittest observer.tests.test_observer
python3 -m observer.run
```

Deploy your own copy with a browser wallet at [/deploy](https://telluric-seven.vercel.app/deploy), or from the command line:

```sh
GUARDIAN=0x... REPORTER=0x... forge script script/Deploy.s.sol --rpc-url $RPC_URL --broadcast --account <keystore> --sender 0x...
```

After changing a contract, run `forge build && python3 site/bytecode.py` so the deploy page stays in step.

## Limits

- Unaudited. No contract holds money.
- An independent project, not affiliated with or endorsed by Base.
- Base values are estimates from sampled blocks, not full counts.
- The reporter and guardian are trusted. Anyone can compare a root with the public sources, but the chain cannot.
- USGS revises its catalogue; the diary keeps what was known on the day it was recorded.
- Points resist hiding bad forecasts, not one person using many addresses.

## License

MIT
