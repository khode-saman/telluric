"""Copy the compiled creation code to the site's deploy page.

    forge build && python3 site/bytecode.py          write it
    forge build && python3 site/bytecode.py --check  fail if it is out of date
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NAMES = ["TelluricLedger", "ForecastArena", "DaySpirit", "DailyCheckIn"]
OUT = ROOT / "site" / "assets" / "bytecode.json"

code = {n: json.loads((ROOT / f"out/{n}.sol/{n}.json").read_text())["bytecode"]["object"] for n in NAMES}
text = json.dumps(code, indent=2) + "\n"
if "--check" in sys.argv:
    if OUT.read_text() != text:
        sys.exit("site/assets/bytecode.json does not match src/; run site/bytecode.py")
    print("bytecode is up to date")
else:
    OUT.write_text(text)
