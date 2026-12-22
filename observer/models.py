"""Three deliberately simple baselines. Beating them is the point of the arena."""

# Mirrors scaleOf in ForecastArena.sol. RATIO metrics are scored by lo / hi.
RATIO = None
SCALES = {
    "QUAKE_COUNT": 20,
    "QUAKE_MAX_MAG": 200,
    "KP_MAX": 400,
    "KP_MEAN": 300,
    "BASE_TX": RATIO,
    "BASE_LOAD": RATIO,
    "BASE_FEE": RATIO,
    "BASE_FEE_PEAK": RATIO,
}


def persistence(series):
    return series[-1]


def climatology(series):
    window = series[-30:]
    return round(sum(window) / len(window))


def smoothing(series, alpha=0.3):
    level = series[0]
    for v in series[1:]:
        level = alpha * v + (1 - alpha) * level
    return round(level)


MODELS = {"persistence": persistence, "climatology": climatology, "smoothing": smoothing}


def score(key, forecast, actual):
    if forecast == actual:
        return 1000
    scale, err = SCALES[key], abs(forecast - actual)
    if scale is RATIO:
        return 1000 * min(forecast, actual) // max(forecast, actual)
    return 0 if err >= scale else 1000 * (scale - err) // scale
