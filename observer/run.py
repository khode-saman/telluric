"""Daily observation: measure, score, forecast, draw, report.

    python -m observer.run              observe every finished day not yet recorded
    python -m observer.run --message F  also write a commit message to file F

Running it twice in a day is harmless: a recorded day is never touched again.
"""

import argparse
import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from . import base, merkle, models, sources, spirit

ROOT = Path(__file__).resolve().parent.parent
EPOCH = date(1970, 1, 1)
BACKFILL_DAYS = 5  # NOAA's feed only reaches about a week back
KP_READINGS = 8  # one per three hours
LABELS = {
    "QUAKE_COUNT": "Earthquakes M4.5+",
    "QUAKE_MAX_MAG": "Strongest magnitude",
    "KP_MAX": "Peak Kp",
    "KP_MEAN": "Mean Kp",
    "BASE_TX": "Base transactions (thousands)",
    "BASE_LOAD": "Base block space used (%)",
    "BASE_FEE": "Median Base fee (gwei)",
    "BASE_FEE_PEAK": "Peak Base fee (gwei)",
}


def show(key, v):
    if key in ("QUAKE_COUNT", "BASE_TX"):
        return f"{v:,}"
    if key.startswith("BASE_FEE"):
        return f"{v / 1e6:.6f}"
    return f"{v / 100:.2f}"


def read(path, default=None):
    return json.loads(path.read_text()) if path.exists() else default


def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n")


def day_path(root, d):
    return root / "data" / "days" / f"{d:%Y/%m/%d}.json"


def load_days(root):
    return [json.loads(p.read_text()) for p in sorted((root / "data" / "days").glob("*/*/*.json"))]


def measure(d, quakes, kp, pulse):
    mags = [round(q["mag"] * 100) for q in quakes]
    metrics = {
        "QUAKE_COUNT": len(mags),
        "QUAKE_MAX_MAG": max(mags, default=0),
        "KP_MAX": round(max(kp) * 100),
        "KP_MEAN": round(sum(kp) / len(kp) * 100),
        **pulse["metrics"],
    }
    day = (d - EPOCH).days
    root, proofs = merkle.build(day, metrics)
    return {"date": str(d), "day": day, "root": root, "metrics": metrics,
            "proofs": proofs, "quakes": quakes, "kp": kp,
            "base": {k: v for k, v in pulse.items() if k != "metrics"}}


def score_day(root, rec):
    """Score the forecasts that were published before this day began, if any."""
    made = read(root / "data" / "forecasts" / f"{rec['date']}.json")
    if not made:
        return None
    result = {
        m: {k: models.score(k, f[k], rec["metrics"][k]) for k in models.SCALES}
        for m, f in made["models"].items()
    }
    board = read(root / "data" / "scoreboard.json", {})
    for m, s in result.items():
        row = board.setdefault(m, {"days": 0, "points": 0})
        row["days"] += 1
        row["points"] += sum(s.values())
    write(root / "data" / "scoreboard.json", board)
    return result


def make_forecast(root, today, days):
    target = today + timedelta(days=1)
    path = root / "data" / "forecasts" / f"{target}.json"
    if path.exists():
        return
    series = {k: [r["metrics"][k] for r in days] for k in models.SCALES}
    write(path, {
        "for": str(target),
        "made_on": str(today),
        "models": {m: {k: fn(series[k]) for k in models.SCALES} for m, fn in models.MODELS.items()},
    })


def weekly_report(root, days, year, week):
    rows = [r for r in days if date.fromisoformat(r["date"]).isocalendar()[:2] == (year, week)]
    if not rows:
        return
    big = max((q for r in rows for q in r["quakes"]), key=lambda q: q["mag"], default=None)
    storm = max(rows, key=lambda r: r["metrics"]["KP_MAX"])
    lines = [f"# Week {year}-W{week:02d}", "", "| Date | " + " | ".join(LABELS.values()) + " |",
             "|---" * (len(LABELS) + 1) + "|"]
    lines += [f"| {r['date']} | " + " | ".join(show(k, r["metrics"][k]) for k in LABELS) + " |" for r in rows]
    lines.append("")
    if big:
        lines.append(f"Strongest earthquake: **M{big['mag']}**, {big['place']}.")
    lines.append(f"Most disturbed geomagnetic day: **{storm['date']}** (Kp {show('KP_MAX', storm['metrics']['KP_MAX'])}).")
    if len(rows) < 7:
        lines.append(f"Only {len(rows)} of 7 days were recorded.")
    path = root / "reports" / f"{year}-W{week:02d}.md"
    path.parent.mkdir(exist_ok=True)
    path.write_text("\n".join(lines) + "\n")


def update_readme(root, rec):
    path = root / "README.md"
    text = path.read_text()
    a, b = "<!-- live:start -->", "<!-- live:end -->"
    board = read(root / "data" / "scoreboard.json", {})
    out = [f"**{rec['date']}** (UTC), day {rec['day']}", "",
           '<img src="docs/latest.svg" width="260" alt="Drawing generated from the latest day\'s measurements">',
           "", "| Metric | Value |", "|---|---|"]
    out += [f"| {LABELS[k]} | {show(k, rec['metrics'][k])} |" for k in LABELS]
    release = read(root / "data" / "base-release.json")
    if release:
        out += ["", f"Latest [base/base](https://github.com/base/base) release: [{release['tag']}]({release['url']})"]
    out += ["", f"Merkle root: `{rec['root']}`", ""]
    if board:
        out += ["| Model | Days scored | Accuracy (0–1000) |", "|---|---|---|"]
        ranked = sorted(board.items(), key=lambda x: -x[1]["points"] / x[1]["days"])
        out += [f"| {m} | {s['days']} | {s['points'] // (s['days'] * len(models.SCALES))} |" for m, s in ranked]
    else:
        out.append("No forecast has been scored yet.")
    head, rest = text.split(a, 1)
    path.write_text(head + a + "\n" + "\n".join(out) + "\n" + b + rest.split(b, 1)[1])


def observe(root, today, get_quakes, get_kp, get_pulse, release=None):
    """Record every finished day we are missing. Returns the new records.

    If a source fails, the loop stops there so the day is retried on the next run.
    """
    days = load_days(root)
    first = today - timedelta(days=BACKFILL_DAYS)
    if days:
        first = max(first, date.fromisoformat(days[-1]["date"]) + timedelta(days=1))
    if first >= today:
        return []
    kp_all, new = get_kp(), []
    d = first
    while d < today:
        kp = [v for _, v in sorted(kp_all.get(str(d), {}).items())]
        if len(kp) == KP_READINGS:
            try:
                rec = measure(d, get_quakes(d), kp, get_pulse(d))
            except (OSError, ValueError) as e:
                if not new:
                    raise
                print(f"{d}: {e}; will retry on the next run")
                break
            write(day_path(root, d), rec)
            picture = root / "docs" / "days" / f"{d}.svg"
            picture.parent.mkdir(parents=True, exist_ok=True)
            picture.write_text(spirit.draw(rec["day"], rec["metrics"]))
            score_day(root, rec)
            days.append(rec)
            new.append(rec)
        elif d == today - timedelta(days=1):
            print(f"{d}: only {len(kp)} Kp readings so far, will retry on the next run")
        else:
            print(f"{d}: skipped, {len(kp)} of {KP_READINGS} Kp readings; the gap is left visible")
        d += timedelta(days=1)
    if not new:
        return []
    latest = new[-1]
    if release:
        write(root / "data" / "base-release.json", release)
    write(root / "data" / "latest.json", latest | {"svg": spirit.draw(latest["day"], latest["metrics"])})
    (root / "docs" / "latest.svg").write_text(spirit.draw(latest["day"], latest["metrics"]))
    make_forecast(root, today, days)
    for y, w in sorted({date.fromisoformat(r["date"]).isocalendar()[:2] for r in new}):
        weekly_report(root, days, y, w)
    update_readme(root, latest)
    return new


def overdue(root, today):
    """A quiet run is normal; falling more than a day behind is not, so make it fail visibly."""
    days = load_days(root)
    last = date.fromisoformat(days[-1]["date"]) if days else None
    if last is None or (today - last).days > 2:
        return f"The diary is behind: last recorded day is {last}, today is {today}."
    return None


def commit_message(new):
    r = new[-1]
    m = r["metrics"]
    title = f"data: {r['date']}, {m['QUAKE_COUNT']} quakes, max M{m['QUAKE_MAX_MAG'] / 100:.1f}, Kp {m['KP_MAX'] / 100:.1f}, Base {m['BASE_TX'] / 1000:.1f}M tx"
    body = [f"{x['date']} {x['root']}" for x in new]
    return "\n".join([title, "", *body, "", "Automated-by: telluric-observer"]) + "\n"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--message", type=Path)
    args = ap.parse_args()
    today = datetime.now(timezone.utc).date()
    new = observe(ROOT, today, sources.quakes, sources.kp_index, base.pulse, base.latest_release())
    print(f"recorded {len(new)} day(s)")
    if new and args.message:
        args.message.write_text(commit_message(new))
    if not new:
        problem = overdue(ROOT, today)
        if problem:
            raise SystemExit(f"::error::{problem}")


if __name__ == "__main__":
    main()
