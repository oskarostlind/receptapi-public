"""Små textverktyg: slugify, ISO8601-duration, portioner."""
from __future__ import annotations

import re
import unicodedata

_ASCII_MAP = {
    "å": "a", "ä": "a", "ö": "o", "é": "e", "è": "e", "ê": "e", "ü": "u", "ø": "o", "æ": "ae",
    "ñ": "n", "ç": "c", "à": "a", "á": "a", "â": "a", "í": "i", "ó": "o", "ô": "o", "ú": "u",
    "ß": "ss", "ł": "l",
}


def ascii_fold(s: str) -> str:
    s = s.lower()
    out = []
    for ch in s:
        if ch in _ASCII_MAP:
            out.append(_ASCII_MAP[ch])
        else:
            d = unicodedata.normalize("NFKD", ch)
            out.append("".join(c for c in d if not unicodedata.combining(c)))
    return "".join(out)


def slugify(s: str) -> str:
    s = ascii_fold(s)
    s = re.sub(r"[^a-z0-9]+", "-", s)
    s = re.sub(r"-{2,}", "-", s).strip("-")
    return s or "x"


_DUR_RE = re.compile(
    r"^P(?:(?P<d>[\d.,]+)D)?(?:T(?:(?P<h>[\d.,]+)H)?(?:(?P<m>[\d.,]+)M)?(?:(?P<s>[\d.,]+)S)?)?$",
    re.I,
)


def iso_duration_to_minutes(s) -> int | None:
    if not s or not isinstance(s, str):
        return None
    m = _DUR_RE.match(s.strip())
    if not m:
        return None
    total = 0.0
    for key, mult in (("d", 1440), ("h", 60), ("m", 1), ("s", 1 / 60)):
        v = m.group(key)
        if v:
            total += float(v.replace(",", ".")) * mult
    if total <= 0:
        return None
    return int(round(total))


_VOLUME_UNITS = {"dl", "l", "g", "kg", "ml", "cl", "liter", "gram"}


def parse_servings(y) -> int | None:
    """'4' -> 4, '4 portioner' -> 4, '4-6 portioner' -> 4, '10 bufféportioner' -> 10,
    '3 dl' -> None (volym, inte portioner)."""
    if y is None:
        return None
    if isinstance(y, list):
        y = y[0] if y else None
        if y is None:
            return None
    if isinstance(y, (int, float)):
        return int(y) or None
    s = str(y).strip().lower()
    m = re.match(r"^(\d+)(?:\s*-\s*\d+)?\s*([a-zåäö]*)", s)
    if not m:
        return None
    n = int(m.group(1))
    word = m.group(2)
    if word in _VOLUME_UNITS:
        return None
    return n or None


def as_list(v) -> list[str]:
    """Normalisera str | list | None till en lista av strängar (komma-splittar strängar)."""
    if v is None:
        return []
    if isinstance(v, str):
        return [p.strip() for p in v.split(",") if p.strip()]
    if isinstance(v, list):
        out: list[str] = []
        for x in v:
            out.extend(as_list(x))
        return out
    return [str(v)]


def num_from(s) -> float | None:
    """'550 calories' -> 550.0, '12.5 grams' -> 12.5, '' -> None."""
    if s is None:
        return None
    if isinstance(s, (int, float)):
        return float(s)
    m = re.search(r"(\d+(?:[.,]\d+)?)", str(s))
    if not m:
        return None
    return float(m.group(1).replace(",", "."))
