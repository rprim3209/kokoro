#!/usr/bin/env python3
"""KoKoRo Catalog Maintenance, Compliance & Open-Data Prototype CLI.

Pure Python 3 standard library (no external dependencies required).
Default mode runs 100% offline against the local repository.

Examples:
    python3 scripts/maintain_catalog.py
    python3 scripts/maintain_catalog.py --as-of 2026-12-30 --strict-eans --json
    python3 scripts/maintain_catalog.py --scan-inci "Aqua, Parfum, Tetramethyl Acetyloctahydronaphthalenes"
    python3 scripts/maintain_catalog.py --obf-ean 3337875546430        # opt-in live HTTP
    python3 scripts/maintain_catalog.py --open-prices 3337875546430    # opt-in live HTTP
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import re
import sys
import urllib.error
import urllib.request
from collections import Counter
from pathlib import Path
from urllib.parse import quote, urlparse

ROOT = Path(__file__).resolve().parents[1]
USER_AGENT = "KokoroCatalogMaintainer/1.0 (+https://github.com/rprim3209/kokoro)"

# Classic 24 EU fragrance allergens (Reg. EC 1223/2009 Annex III, prior to 2023/1545 expansion)
CLASSIC_EU_ALLERGENS = [
    "Limonene",
    "Linalool",
    "Citronellol",
    "Geraniol",
    "Citral",
    "Coumarin",
    "Eugenol",
    "Isoeugenol",
    "Cinnamal",
    "Cinnamyl Alcohol",
    "Benzyl Alcohol",
    "Benzyl Benzoate",
    "Benzyl Cinnamate",
    "Benzyl Salicylate",
    "Amyl Cinnamal",
    "Amylcinnamyl Alcohol",
    "Anise Alcohol",
    "Farnesol",
    "Hexyl Cinnamal",
    "Hydroxycitronellal",
    "Alpha-Isomethyl Ionone",
    "Methyl 2-Octynoate",
    "Evernia Prunastri Extract",
    "Evernia Furfuracea Extract",
]

# Key newly regulated fragrance allergens under Commission Regulation (EU) 2023/1545
# (Placing-on-market deadline: 31 July 2026; Sell-off / withdrawal deadline: 31 July 2028)
NEW_2026_EU_ALLERGENS = [
    "Tetramethyl Acetyloctahydronaphthalenes",
    "Geranyl Acetate",
    "Linalyl Acetate",
    "Pinene",
    "Camphor",
    "Menthol",
    "Vanillin",
    "Beta-Caryophyllene",
    "Terpineol",
    "Terpinolene",
    "Alpha-Terpinene",
    "Carvone",
    "Dimethyl Phenethyl Acetate",
    "Rose Ketones",
    "Citrus Aurantium Peel Oil",
    "Citrus Limon Peel Oil",
    "Citrus Aurantium Bergamia Peel Oil",
    "Lavandula Oil/Extract",
    "Pogostemon Cablin Oil",
    "Eucalyptus Globulus Oil",
    "Mentha Piperita Oil",
    "Mentha Viridis Leaf Oil",
    "Pelargonium Graveolens Flower Oil",
    "Cananga Odorata Oil/Extract",
    "Cinnamomum Zeylanicum Bark Oil",
    "Trimethylbenzenepropanol",
    "Hexadecanolactone",
    "Santalol",
    "Salicylaldehyde",
    "Benzaldehyde",
    "Methyl Salicylate",
    "Isoeugenyl Acetate",
    "Acetyl Cedrene",
    "Amyl Salicylate",
    "Anethole",
    "Cedrus Atlantica Oil/Extract",
    "Eugenia Caryophyllus Oil",
    "Jasmine Oil/Extract",
    "Juniperus Virginiana Oil",
    "Sclareol",
    "Trimethylcyclopentenyl Methylisopentenol",
    "Turpentine",
]

# EU 2024/996 Retinol/Retinyl Ester limits (0.3% RE face, 0.05% RE body; sell-off 1 May 2027)
EU_2024_996_RETINOIDS = [
    "Retinol",
    "Retinyl Palmitate",
    "Retinyl Acetate",
]

OUTSIDE_2024_996_RETINOIDS = [
    "Retinal",
    "Retinaldehyde",
    "Hydroxypinacolone Retinoate",
]

GENERIC_FRAGRANCE_RE = re.compile(r"\b(parfum|fragrance|aroma)\b", re.IGNORECASE)

NON_COSMETIC_NOISE_RE = re.compile(
    r"\b(doliprane|paracetamol|adoucissant|lessive|waschmittel|weichspüler|weichspueler|"
    r"kraamverband|tampon|windel|pampers|couche|diaper)\b",
    re.IGNORECASE,
)

BABY_HAZARD_RE = re.compile(
    r"\b(baby\s+foot|masque\s+chaussette|foot\s+peel|peeling|salicyl|retinol|aha|bha)\b",
    re.IGNORECASE,
)

HOTLINK_DOMAINS = (
    "products.dm-static.com",
    "static.prod.ecom.mueller.de",
)


def is_valid_gtin(code: str) -> bool:
    """Validate EAN-8, UPC-A (12), EAN-13, or GTIN-14 check digit."""
    digits = re.sub(r"\D", "", str(code or ""))
    if len(digits) not in (8, 12, 13, 14):
        return False
    if len(set(digits)) == 1 and digits[0] == "0":
        return False
    body, check = digits[:-1], int(digits[-1])
    total = 0
    for idx, ch in enumerate(reversed(body)):
        total += int(ch) * (3 if idx % 2 == 0 else 1)
    expected = (10 - (total % 10)) % 10
    return expected == check


def parse_iso_date(value: str) -> dt.date | None:
    raw = str(value or "").strip()[:10]
    if not raw:
        return None
    try:
        return dt.date.fromisoformat(raw)
    except ValueError:
        return None


def _term_pattern(term: str) -> re.Pattern[str]:
    escaped = re.escape(term)
    # Match slash-separated or word-bounded INCI labels cleanly.
    return re.compile(rf"(?<![A-Za-z0-9]){escaped}(?![A-Za-z0-9])", re.IGNORECASE)


def _match_terms(inci_text: str, terms: list[str]) -> list[str]:
    hits: list[str] = []
    for term in terms:
        if _term_pattern(term).search(inci_text):
            hits.append(term)
    return hits


def scan_inci(inci_text: str) -> dict:
    """Scan an INCI string for EU 2023/1545 fragrance allergens and EU 2024/996 retinoids."""
    text = str(inci_text or "").strip()
    generic = sorted(set(m.group(1).capitalize() for m in GENERIC_FRAGRANCE_RE.finditer(text)))
    classic = _match_terms(text, CLASSIC_EU_ALLERGENS)
    new_2026 = _match_terms(text, NEW_2026_EU_ALLERGENS)
    regulated_retinoids = _match_terms(text, EU_2024_996_RETINOIDS)
    excluded_retinoids = _match_terms(text, OUTSIDE_2024_996_RETINOIDS)

    flags: list[str] = []
    if new_2026:
        flags.append("EU_2023_1545_NEW_ALLERGENS")
    if classic:
        flags.append("EU_CLASSIC_ALLERGENS")
    if generic:
        flags.append("FRAGRANCE_DECLARED")
    if regulated_retinoids:
        flags.append("EU_2024_996_RETINOL_CAP")
    if excluded_retinoids and not regulated_retinoids:
        flags.append("RETINOID_OUTSIDE_2024_996_CAP")

    return {
        "generic_fragrance": generic,
        "classic_24_allergens": classic,
        "new_2026_allergens": new_2026,
        "total_allergen_hits": len(classic) + len(new_2026),
        "eu_2024_996_retinoids": regulated_retinoids,
        "retinoids_outside_2024_996": excluded_retinoids,
        "flags": flags,
        "note": (
            "Representative high-frequency screening set for EU 2023/1545 (81/82 Annex III entries; "
            "placing deadline 2026-07-31, sell-off 2028-07-31) and EU 2024/996 (0.3% RE face / "
            "0.05% RE body; sell-off 2027-05-01). Concentrations require brand/formula verification."
        ),
    }


def audit_csv(csv_path: Path, as_of: dt.date, max_age_days: int) -> dict:
    """Audit freshness, GTIN integrity, source hosts, and OBF noise for a catalog CSV."""
    buckets = {
        "<=30d": 0,
        "31-90d": 0,
        "91-180d": 0,
        ">180d": 0,
        "missing": 0,
    }
    dates: list[str] = []
    date_counts: Counter[str] = Counter()
    source_hosts: Counter[str] = Counter()
    invalid_eans: list[dict] = []
    missing_eans = 0
    stale_rows = 0
    obf_noise: list[dict] = []
    baby_hazards: list[dict] = []
    total_rows = 0

    with csv_path.open(encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            total_rows += 1
            ean_raw = (row.get("ean") or "").strip()
            name = (row.get("name") or "").strip()
            katalog = (row.get("katalog") or "").strip()
            age_band = (row.get("age_band") or "").strip()
            flag_under3 = (row.get("flag_under3_intended") or "").strip().lower()
            source_file = (row.get("source_file") or row.get("source") or "").strip()
            checked_raw = (row.get("checked_at") or "").strip()
            url_raw = (row.get("source_url") or row.get("dm_url") or row.get("url") or "").strip()

            if not ean_raw:
                missing_eans += 1
            elif not is_valid_gtin(ean_raw):
                invalid_eans.append({"ean": ean_raw, "name": name})

            parsed_date = parse_iso_date(checked_raw)
            if parsed_date is None:
                buckets["missing"] += 1
                stale_rows += 1
                date_counts["missing"] += 1
            else:
                iso = parsed_date.isoformat()
                dates.append(iso)
                date_counts[iso] += 1
                age = (as_of - parsed_date).days
                if age > max_age_days:
                    stale_rows += 1
                if age <= 30:
                    buckets["<=30d"] += 1
                elif age <= 90:
                    buckets["31-90d"] += 1
                elif age <= 180:
                    buckets["91-180d"] += 1
                else:
                    buckets[">180d"] += 1

            host = urlparse(url_raw).hostname or "missing"
            source_hosts[host] += 1

            digits = re.sub(r"\D", "", ean_raw)
            is_isbn = digits.startswith("978") and len(digits) == 13
            if NON_COSMETIC_NOISE_RE.search(f"{name} {url_raw}") or is_isbn:
                reasons = []
                if NON_COSMETIC_NOISE_RE.search(f"{name} {url_raw}"):
                    reasons.append("non_cosmetic_term")
                if is_isbn:
                    reasons.append("isbn_978_prefix")
                obf_noise.append({
                    "ean": ean_raw,
                    "name": name,
                    "katalog": katalog,
                    "source_file": source_file,
                    "reasons": reasons,
                })

            if (age_band == "baby_0_36m" or flag_under3 == "yes") and BABY_HAZARD_RE.search(name):
                baby_hazards.append({
                    "ean": ean_raw,
                    "name": name,
                    "age_band": age_band,
                    "flag_under3_intended": flag_under3,
                    "source_file": source_file,
                })

    return {
        "file": str(csv_path.relative_to(ROOT)),
        "total_rows": total_rows,
        "missing_eans": missing_eans,
        "invalid_eans_count": len(invalid_eans),
        "invalid_eans": invalid_eans[:25],
        "checked_at_oldest": min(dates) if dates else None,
        "checked_at_newest": max(dates) if dates else None,
        "checked_at_counts": dict(sorted(date_counts.items())),
        "age_buckets": buckets,
        "stale_rows": stale_rows,
        "stale_pct": round((stale_rows / total_rows) * 100, 1) if total_rows else 0.0,
        "max_age_days": max_age_days,
        "source_hosts": dict(source_hosts.most_common()),
        "obf_noise_count": len(obf_noise),
        "obf_noise": obf_noise,
        "baby_safety_misclassifications_count": len(baby_hazards),
        "baby_safety_misclassifications": baby_hazards,
    }


def _extract_js_string(block: str, field: str) -> str:
    """Extract a double- or single-quoted JS string field value, handling escapes."""
    pattern = re.compile(
        rf'\b{re.escape(field)}\s*:\s*(?:"((?:\\.|[^"\\])*)"|\'((?:\\.|[^\'\\])*)\')'
    )
    match = pattern.search(block)
    if not match:
        return ""
    raw = match.group(1) if match.group(1) is not None else match.group(2)
    return raw.replace('\\"', '"').replace("\\'", "'").replace("\\\\", "\\")


def extract_curated_catalog_inci(catalog_js_path: Path) -> list[dict]:
    """Extract curated DB entries that include verifiedAt and/or INCI >= 20 chars."""
    text = catalog_js_path.read_text(encoding="utf-8")
    db_match = re.search(r"\bconst\s+DB\s*=\s*\{", text)
    if not db_match:
        return []

    start = db_match.end() - 1
    depth = 0
    in_str: str | None = None
    escaped = False
    end = len(text)
    for i in range(start, len(text)):
        ch = text[i]
        if in_str:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == in_str:
                in_str = None
            continue
        if ch in ('"', "'", "`"):
            in_str = ch
        elif ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                end = i + 1
                break

    db_body = text[start + 1 : end - 1]
    entries: list[dict] = []
    pos = 0
    key_re = re.compile(r"([A-Za-z0-9_]+)\s*:\s*\{")
    while pos < len(db_body):
        m = key_re.search(db_body, pos)
        if not m:
            break
        key = m.group(1)
        obj_start = m.end() - 1
        d = 0
        s: str | None = None
        esc = False
        obj_end = len(db_body)
        for j in range(obj_start, len(db_body)):
            c = db_body[j]
            if s:
                if esc:
                    esc = False
                elif c == "\\":
                    esc = True
                elif c == s:
                    s = None
                continue
            if c in ('"', "'", "`"):
                s = c
            elif c == "{":
                d += 1
            elif c == "}":
                d -= 1
                if d == 0:
                    obj_end = j + 1
                    break
        block = db_body[obj_start:obj_end]
        pos = obj_end
        verified_at = _extract_js_string(block, "verifiedAt")
        inci = _extract_js_string(block, "inci")
        if verified_at or len(inci) >= 20:
            entries.append({
                "id": key,
                "brand": _extract_js_string(block, "brand"),
                "name": _extract_js_string(block, "name"),
                "verifiedAt": verified_at or None,
                "inci_length": len(inci),
                "inci": inci,
                "scan": scan_inci(inci) if len(inci) >= 20 else None,
            })
    return entries


def audit_codebase_compliance(root: Path) -> dict:
    """Inspect api.py, js/catalog.js, js/live-retail.js, and js/screens/settings.js."""
    api_path = root / "api.py"
    catalog_path = root / "js" / "catalog.js"
    live_retail_path = root / "js" / "live-retail.js"
    settings_path = root / "js" / "screens" / "settings.js"

    api_text = api_path.read_text(encoding="utf-8") if api_path.is_file() else ""
    settings_text = settings_path.read_text(encoding="utf-8") if settings_path.is_file() else ""

    unofficial_dm_endpoint_present = "product-search.services.dmtech.com" in api_text
    unofficial_dm_gated_off_by_default = bool(
        re.search(r"os\.getenv\(\s*['\"]KOKORO_ALLOW_UNOFFICIAL_DM['\"]\s*,\s*['\"]0['\"]\s*\)", api_text)
        and re.search(r"if\s+not\s+ALLOW_UNOFFICIAL_DM\s*:\s*return\s+\[\]", api_text)
    )

    hotlinks_by_file: dict[str, dict[str, int]] = {}
    total_hotlinks = 0
    for target in (api_path, catalog_path, live_retail_path):
        if not target.is_file():
            continue
        content = target.read_text(encoding="utf-8")
        counts: dict[str, int] = {}
        for domain in HOTLINK_DOMAINS:
            c = content.count(domain)
            if c:
                counts[domain] = c
                total_hotlinks += c
        if counts:
            hotlinks_by_file[str(target.relative_to(root))] = counts

    has_obf_attribution = (
        "Open Beauty Facts" in settings_text
        and "ODbL 1.0" in settings_text
        and "CC BY-SA 3.0" in settings_text
    )
    has_cosing_reference = "CosIng" in settings_text

    return {
        "unofficial_dmtech_endpoint_present": unofficial_dm_endpoint_present,
        "unofficial_dmtech_gated_off_by_default": unofficial_dm_gated_off_by_default,
        "retailer_cdn_hotlinks_total": total_hotlinks,
        "retailer_cdn_hotlinks_by_file": hotlinks_by_file,
        "settings_has_odbl_and_cc_by_sa_attribution": has_obf_attribution,
        "settings_mentions_cosing": has_cosing_reference,
    }


def _http_get_json(url: str, timeout: float = 6.0) -> dict:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/json",
        },
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read(2_500_000)
        return json.loads(raw.decode("utf-8", errors="replace"))


def fetch_obf_live(ean: str, as_of: dt.date) -> dict:
    """Opt-in live lookup against Open Beauty Facts API v2."""
    clean_ean = re.sub(r"\D", "", ean)
    if not is_valid_gtin(clean_ean):
        return {"ok": False, "error": "invalid_gtin", "ean": ean}
    endpoint = f"https://world.openbeautyfacts.org/api/v2/product/{quote(clean_ean)}.json"
    try:
        payload = _http_get_json(endpoint)
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ValueError) as exc:
        return {"ok": False, "source": "open_beauty_facts_v2", "ean": clean_ean, "error": str(exc)}

    if payload.get("status") != 1 or not isinstance(payload.get("product"), dict):
        return {"ok": False, "source": "open_beauty_facts_v2", "ean": clean_ean, "error": "product_not_found"}

    prod = payload["product"]
    last_mod_t = prod.get("last_modified_t")
    last_mod_iso = None
    age_days = None
    if isinstance(last_mod_t, (int, float)) and last_mod_t > 0:
        mod_dt = dt.datetime.fromtimestamp(last_mod_t, tz=dt.timezone.utc).date()
        last_mod_iso = mod_dt.isoformat()
        age_days = (as_of - mod_dt).days

    inci = str(prod.get("ingredients_text_de") or prod.get("ingredients_text") or "").strip()
    return {
        "ok": True,
        "source": "open_beauty_facts_v2",
        "endpoint": endpoint,
        "ean": clean_ean,
        "name": prod.get("product_name_de") or prod.get("product_name") or "",
        "brand": prod.get("brands") or "",
        "inci": inci,
        "image_url": prod.get("image_front_url") or "",
        "last_modified_iso": last_mod_iso,
        "age_days": age_days,
        "allergen_scan": scan_inci(inci) if inci else None,
        "license": "ODbL 1.0",
        "image_license": "CC BY-SA 3.0",
        "attribution": "Product data © Open Beauty Facts contributors (ODbL 1.0); images CC BY-SA 3.0",
    }


def fetch_open_prices_live(ean: str) -> dict:
    """Opt-in live lookup against Open Prices API (ODbL 1.0)."""
    clean_ean = re.sub(r"\D", "", ean)
    if not is_valid_gtin(clean_ean):
        return {"ok": False, "error": "invalid_gtin", "ean": ean}
    endpoint = f"https://prices.openfoodfacts.org/api/v1/prices?product_code={quote(clean_ean)}"
    try:
        payload = _http_get_json(endpoint)
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ValueError) as exc:
        return {"ok": False, "source": "open_prices_v1", "ean": clean_ean, "error": str(exc)}

    items = payload.get("items") if isinstance(payload, dict) else []
    normalized = []
    for item in (items or [])[:20]:
        if not isinstance(item, dict):
            continue
        loc = item.get("location") if isinstance(item.get("location"), dict) else {}
        normalized.append({
            "price": item.get("price"),
            "currency": item.get("currency"),
            "date": item.get("date"),
            "store_name": loc.get("osm_name") or "",
            "city": loc.get("osm_address_city") or "",
            "country": loc.get("osm_address_country_code") or "",
        })
    return {
        "ok": True,
        "source": "open_prices_v1",
        "endpoint": endpoint,
        "ean": clean_ean,
        "total_results": payload.get("total", len(normalized)) if isinstance(payload, dict) else len(normalized),
        "prices": normalized,
        "license": "ODbL 1.0",
        "attribution": "Price data © Open Prices / Open Food Facts contributors (ODbL 1.0)",
    }


def build_offline_report(root: Path, as_of: dt.date, max_age_days: int) -> dict:
    katalog_csv = root / "data" / "katalog-produkte.csv"
    dm_pilot_csv = root / "data" / "dm-pilot-produkte.csv"
    catalog_js = root / "js" / "catalog.js"

    csv_reports = [
        audit_csv(katalog_csv, as_of, max_age_days),
        audit_csv(dm_pilot_csv, as_of, max_age_days),
    ]
    curated = extract_curated_catalog_inci(catalog_js)
    curated_summary = [
        {
            "id": item["id"],
            "brand": item["brand"],
            "name": item["name"],
            "verifiedAt": item["verifiedAt"],
            "inci_length": item["inci_length"],
            "flags": item["scan"]["flags"] if item["scan"] else [],
            "classic_24_allergens": item["scan"]["classic_24_allergens"] if item["scan"] else [],
            "new_2026_allergens": item["scan"]["new_2026_allergens"] if item["scan"] else [],
            "eu_2024_996_retinoids": item["scan"]["eu_2024_996_retinoids"] if item["scan"] else [],
            "retinoids_outside_2024_996": item["scan"]["retinoids_outside_2024_996"] if item["scan"] else [],
        }
        for item in curated
    ]

    compliance = audit_codebase_compliance(root)
    total_invalid_eans = sum(r["invalid_eans_count"] for r in csv_reports)
    return {
        "schema_version": "kokoro-maintenance-1.0",
        "mode": "offline",
        "as_of": as_of.isoformat(),
        "max_age_days": max_age_days,
        "summary": {
            "total_invalid_eans": total_invalid_eans,
            "verified_inci_count": sum(1 for item in curated if item["verifiedAt"] and item["inci_length"] >= 20),
            "obf_noise_count": csv_reports[0]["obf_noise_count"],
            "baby_safety_misclassifications_count": csv_reports[0]["baby_safety_misclassifications_count"],
            "retailer_cdn_hotlinks_total": compliance["retailer_cdn_hotlinks_total"],
            "unofficial_dmtech_gated_off_by_default": compliance["unofficial_dmtech_gated_off_by_default"],
            "settings_has_odbl_and_cc_by_sa_attribution": compliance["settings_has_odbl_and_cc_by_sa_attribution"],
        },
        "csvs": csv_reports,
        "curated_verified_inci": curated_summary,
        "compliance": compliance,
    }


def format_human_report(report: dict) -> str:
    lines = [
        f"KoKoRo Catalog Health & Rollout Audit (as of {report['as_of']}, SLA <= {report['max_age_days']}d)",
        "=" * 78,
    ]
    for csv_rep in report["csvs"]:
        lines.append(
            f"\n[{csv_rep['file']}] {csv_rep['total_rows']} rows | "
            f"invalid EANs: {csv_rep['invalid_eans_count']} | "
            f"stale (>{csv_rep['max_age_days']}d): {csv_rep['stale_rows']} ({csv_rep['stale_pct']}%)"
        )
        lines.append(
            f"  checked_at range: {csv_rep['checked_at_oldest']} -> {csv_rep['checked_at_newest']} | "
            f"buckets: {csv_rep['age_buckets']}"
        )
        top_hosts = list(csv_rep["source_hosts"].items())[:5]
        lines.append("  top source hosts: " + ", ".join(f"{h} ({c})" for h, c in top_hosts))
        if csv_rep["obf_noise_count"]:
            lines.append(f"  OBF non-cosmetic noise flagged: {csv_rep['obf_noise_count']}")
        if csv_rep["baby_safety_misclassifications_count"]:
            lines.append(
                f"  SAFETY baby_0_36m misclassifications: {csv_rep['baby_safety_misclassifications_count']}"
            )
            for item in csv_rep["baby_safety_misclassifications"]:
                lines.append(f"    - {item['ean']} | {item['name']}")

    lines.append(f"\n[js/catalog.js] Verified full-INCI staples: {report['summary']['verified_inci_count']}")
    for item in report["curated_verified_inci"]:
        if item["flags"]:
            lines.append(f"  - {item['id']} ({item['brand']} {item['name']}): {', '.join(item['flags'])}")
            if item["new_2026_allergens"]:
                lines.append(f"      EU 2023/1545 (2026): {', '.join(item['new_2026_allergens'])}")

    comp = report["compliance"]
    lines.append("\n[Rollout Compliance]")
    lines.append(
        f"  unofficial dmtech gated off by default: {comp['unofficial_dmtech_gated_off_by_default']}"
    )
    lines.append(
        f"  settings.js ODbL 1.0 + CC BY-SA 3.0 attribution: {comp['settings_has_odbl_and_cc_by_sa_attribution']}"
    )
    lines.append(
        f"  hardcoded retailer CDN image hotlinks: {comp['retailer_cdn_hotlinks_total']} "
        f"{comp['retailer_cdn_hotlinks_by_file']}"
    )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="KoKoRo catalog maintenance & EU compliance CLI")
    parser.add_argument("--as-of", default=dt.datetime.now(dt.timezone.utc).date().isoformat(), help="ISO date YYYY-MM-DD")
    parser.add_argument("--max-age-days", type=int, default=90, help="Freshness SLA threshold in days")
    parser.add_argument("--json", action="store_true", help="Emit structured JSON output")
    parser.add_argument("--strict-eans", action="store_true", help="Exit 1 if any CSV has invalid EANs")
    parser.add_argument("--scan-inci", default=None, help="Scan a single INCI string and exit")
    parser.add_argument("--obf-ean", default=None, help="Opt-in live lookup via Open Beauty Facts API v2")
    parser.add_argument("--open-prices", default=None, help="Opt-in live lookup via Open Prices API v1")
    args = parser.parse_args(argv)

    as_of = parse_iso_date(args.as_of)
    if as_of is None:
        print(json.dumps({"ok": False, "error": f"Invalid --as-of date: {args.as_of}"}), file=sys.stderr)
        return 2

    if args.scan_inci is not None:
        print(json.dumps({"ok": True, "scan": scan_inci(args.scan_inci)}, indent=2, ensure_ascii=False))
        return 0

    if args.obf_ean is not None:
        result = fetch_obf_live(args.obf_ean, as_of)
        print(json.dumps(result, indent=2, ensure_ascii=False))
        return 0 if result.get("ok") else 1

    if args.open_prices is not None:
        result = fetch_open_prices_live(args.open_prices)
        print(json.dumps(result, indent=2, ensure_ascii=False))
        return 0 if result.get("ok") else 1

    report = build_offline_report(ROOT, as_of, args.max_age_days)
    if args.json:
        print(json.dumps(report, indent=2, ensure_ascii=False))
    else:
        print(format_human_report(report))

    if args.strict_eans and report["summary"]["total_invalid_eans"] > 0:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
