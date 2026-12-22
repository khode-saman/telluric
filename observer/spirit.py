"""Byte-for-byte mirror of DaySpirit.draw()."""

from .keccak import keccak256


def draw(day: int, metrics: dict) -> str:
    hue = 220 + metrics["KP_MAX"] // 10
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">'
        f'<rect width="400" height="400" fill="hsl({hue},45%,12%)"/>'
    )
    for i in range(min(metrics["QUAKE_COUNT"], 40)):
        h = int.from_bytes(keccak256(day.to_bytes(32, "big") + i.to_bytes(32, "big")), "big")
        svg += (
            f'<ellipse cx="200" cy="200" rx="{60 + h % 120}" ry="{30 + (h >> 32) % 120}"'
            f' transform="rotate({(h >> 64) % 180} 200 200)" fill="none"'
            f' stroke="hsl({(hue + (h >> 96) % 60) % 360},80%,65%)" stroke-opacity=".5"/>'
        )
    sats = min(metrics["BASE_LOAD"] // 500, 20)
    for i in range(sats):
        svg += (
            '<rect x="194" y="8" width="12" height="12" fill="#00f" stroke="#fff"'
            f' transform="rotate({360 * i // sats} 200 200)"/>'
        )
    return svg + (
        f'<circle cx="200" cy="200" r="{10 + metrics["QUAKE_MAX_MAG"] // 20}"'
        f' fill="hsl({(hue + 180) % 360},90%,60%)"/></svg>'
    )
