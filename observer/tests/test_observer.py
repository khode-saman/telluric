import tempfile
import random
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from observer.census import curve
from observer import base, merkle, models, run, sources
from observer.keccak import keccak256

README = "# t\n<!-- live:start -->\nold\n<!-- live:end -->\ntail\n"


def fake_quakes(d):
    return [{"id": "x", "mag": 5.1, "place": "Synthetic", "time": 0, "lat": 0, "lon": 0, "depth_km": 10}] * (d.day % 4)


def fake_pulse(d):
    return {"first_block": 1, "last_block": 2, "sampled_blocks": 2,
            "metrics": {"BASE_TX": 9000 + d.day, "BASE_LOAD": 3500, "BASE_FEE": 5000, "BASE_FEE_PEAK": 9000}}


class FakeChain(base.Rpc):
    """10 s blocks, then 1 s blocks from noon: block time must not matter."""

    def __init__(self, start):
        super().__init__("fake", pause=0)
        self.t = [start - 100 + 10 * i for i in range(10)]
        self.t += [start + 10 * i for i in range(4320)] + [start + 43200 + i for i in range(43200 + 50)]

    def batch(self, calls):
        out = []
        for method, params in calls:
            if method == "eth_chainId":
                out.append(hex(8453))
                continue
            n = len(self.t) - 1 if params[0] == "latest" else int(params[0], 16)
            out.append({"number": hex(n), "timestamp": hex(self.t[n]), "transactions": ["0x"] * 10,
                        "gasUsed": hex(25), "gasLimit": hex(100), "baseFeePerGas": hex(5_000_000 + n % 2)})
        return out


def fake_kp(days, readings=8):
    return lambda: {str(d): {f"{d}T{h * 3:02d}": 2.33 for h in range(readings)} for d in days}


class Observer(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "README.md").write_text(README)
        self.today = date(2030, 1, 10)
        self.span = [self.today - timedelta(days=n) for n in range(10)]

    def observe(self, today, kp=None):
        return run.observe(self.root, today, fake_quakes, kp or fake_kp(self.span + [today - timedelta(days=1)]), fake_pulse)

    def test_keccak_vectors(self):
        self.assertEqual(keccak256(b"").hex(), "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470")
        self.assertEqual(keccak256(b"abc").hex(), "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45")

    def test_proofs_rebuild_root(self):
        m = {"QUAKE_COUNT": 12, "QUAKE_MAX_MAG": 610, "KP_MAX": 367, "KP_MEAN": 200}
        root, proofs = merkle.build(20000, m)
        for k, v in m.items():
            h = merkle.leaf(20000, k, v)
            for p in proofs[k]:
                h = keccak256(b"".join(sorted([h, bytes.fromhex(p[2:])])))
            self.assertEqual("0x" + h.hex(), root)

    def test_first_run_backfills_and_second_is_noop(self):
        self.assertEqual(len(self.observe(self.today)), run.BACKFILL_DAYS)
        self.assertEqual(self.observe(self.today), [])

    def test_incomplete_day_is_not_recorded(self):
        self.assertEqual(self.observe(self.today, fake_kp(self.span, 7)), [])

    def test_forecast_is_made_before_the_day_and_scored_after(self):
        self.observe(self.today)
        target = self.today + timedelta(days=1)
        self.assertTrue((self.root / f"data/forecasts/{target}.json").exists())
        self.observe(target)
        self.assertFalse((self.root / "data/scoreboard.json").exists())
        self.observe(target + timedelta(days=1))
        board = run.read(self.root / "data/scoreboard.json")
        self.assertEqual({r["days"] for r in board.values()}, {1})

    def test_readme_keeps_surroundings(self):
        self.observe(self.today)
        text = (self.root / "README.md").read_text()
        self.assertTrue(text.startswith("# t\n") and text.endswith("\ntail\n"))
        self.assertNotIn("old", text)

    def test_message_is_labelled(self):
        self.assertIn("Automated-by: telluric-observer", run.commit_message(self.observe(self.today)))

    def test_kp_formats(self):
        want = {"2030-01-01": {"2030-01-01 00:00:00": 3.67}}
        self.assertEqual(sources.parse_kp([["time_tag", "Kp"], ["2030-01-01 00:00:00", "3.67"]]), want)
        self.assertEqual(sources.parse_kp([{"time_tag": "2030-01-01 00:00:00", "Kp": 3.67}]), want)

    def test_quakes_of_next_day_excluded(self):
        t = datetime(2030, 1, 1, tzinfo=timezone.utc).timestamp() * 1000
        f = lambda time, mag: {"id": "a", "properties": {"mag": mag, "place": "p", "time": time},
                               "geometry": {"coordinates": [1, 2, 3]}}
        got = sources.parse_quakes({"features": [f(t, 5), f(t + 86_400_000, 6), f(t, None)]}, date(2030, 1, 1))
        self.assertEqual([q["mag"] for q in got], [5])

    def test_base_pulse_finds_day_boundaries(self):
        d = date(2030, 1, 1)
        chain = FakeChain(int(datetime(2030, 1, 1, tzinfo=timezone.utc).timestamp()))
        got = base.measure(chain, d, samples=50)
        self.assertEqual((got["first_block"], got["last_block"]), (10, 10 + 4320 + 43200 - 1))
        self.assertEqual(got["metrics"], {"BASE_TX": 475, "BASE_LOAD": 2500, "BASE_FEE": 5000, "BASE_FEE_PEAK": 5000})
        with self.assertRaises(ValueError):
            base.measure(chain, d + timedelta(days=1), samples=5)

    def test_source_failure_keeps_earlier_days(self):
        def flaky(d):
            if d == self.today - timedelta(days=2):
                raise OSError("down")
            return fake_pulse(d)
        kp = fake_kp(self.span)
        self.assertEqual(len(run.observe(self.root, self.today, fake_quakes, kp, flaky)), 3)
        self.assertEqual(len(run.observe(self.root, self.today, fake_quakes, kp, fake_pulse)), 2)

    def test_overdue_only_when_more_than_a_day_behind(self):
        self.observe(self.today)
        self.assertIsNone(run.overdue(self.root, self.today))
        self.assertIsNone(run.overdue(self.root, self.today + timedelta(days=1)))
        self.assertIn("behind", run.overdue(self.root, self.today + timedelta(days=2)))

    def test_score_bounds(self):
        self.assertEqual(models.score("BASE_FEE", 50, 100), 500)
        self.assertEqual(models.score("BASE_FEE", 0, 0), 1000)
        self.assertEqual(models.score("KP_MAX", 300, 300), 1000)
        self.assertEqual(models.score("KP_MAX", 0, 400), 0)


class CensusTest(unittest.TestCase):
    def test_curve_recovers_a_known_population(self):
        r = random.Random(1)
        everyone = [max(1, int(r.paretovariate(0.9))) for _ in range(100_000)]
        fair = [(1, n) for n in r.sample(everyone, 5000)]
        busy = [(n, n) for n in r.choices(everyone, everyone, k=6000)]
        for x, share in curve(fair, busy, sum(everyone) / len(everyone), [1, 10, 100, 1000]):
            true = sum(n >= x for n in everyone) / len(everyone)
            self.assertAlmostEqual(share / true, 1, delta=0.15)


if __name__ == "__main__":
    unittest.main()
