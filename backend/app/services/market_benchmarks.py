"""Configurable Market-Grounded Benchmark Loader and Pricing Resolver.

Keeps regional developer benchmark tables completely separate from project-specific
development hour estimation logic. Ensures:
1. Country (IN, US, GB) + Market Segment (domestic vs. international) determine the
   underlying developer rates in that market's native currency.
2. Billing currency conversion only translates the resolved quote into the client's
   requested currency—never distorting underlying regional developer rates.
3. Both Solo Full-Stack Freelancer and Multi-Role Team modes are supported cleanly.
4. Every rate carries explicit source, publication date, verification date, and
   published vs. derived assumption provenance.
"""

from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, Optional

DEFAULT_BENCHMARKS_FILE = Path(__file__).resolve().parent / "benchmarks.json"

VALID_DEVELOPER_LOCATIONS = ("IN", "US", "GB")
VALID_CLIENT_LOCATIONS = ("IN", "US", "GB", "GLOBAL")
VALID_MARKET_SEGMENTS = ("domestic", "international")
VALID_PRICING_MODES = ("solo_fullstack", "multi_role_team")
BENCHMARK_ROLES = ("frontend", "backend", "full_stack", "ui_ux", "integration", "qa")

# Maps ScopePilot effort lines to benchmark roles under multi-role mode
WORKSTREAM_TO_BENCHMARK_ROLE: Dict[str, str] = {
    "ui_ux": "ui_ux",
    "frontend": "frontend",
    "backend": "backend",
    "integration": "integration",
    "testing_deployment": "qa",
    "revision_contingency": "full_stack",
}


@lru_cache(maxsize=4)
def _load_benchmarks_cached(path_str: str) -> Dict[str, Any]:
    path = Path(path_str)
    with path.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    return data


def get_benchmark_catalog(config_path: Optional[str] = None) -> Dict[str, Any]:
    """Load the configurable benchmark database (supports BENCHMARK_CONFIG_PATH override)."""
    env_path = os.environ.get("BENCHMARK_CONFIG_PATH", "").strip()
    resolved = config_path or env_path or str(DEFAULT_BENCHMARKS_FILE)
    return _load_benchmarks_cached(resolved)


def infer_default_developer_location(currency: str) -> str:
    """Fallback location mapping only for legacy callers that omit developer_location."""
    curr = (currency or "INR").upper().strip()
    if curr == "GBP":
        return "GB"
    if curr == "USD":
        return "US"
    return "IN"


def infer_market_segment(developer_location: str, client_location: str) -> str:
    """Determine domestic vs. international segment cleanly from developer and client locations."""
    if not client_location or client_location == "GLOBAL":
        return "international"
    return "domestic" if developer_location == client_location else "international"


def convert_billing_amount(
    amount: float,
    from_currency: str,
    to_currency: str,
    catalog: Optional[Dict[str, Any]] = None,
) -> tuple[float, float]:
    """Convert an already-resolved regional price into a billing currency without altering regional benchmarks."""
    src = (from_currency or "USD").upper().strip()
    dst = (to_currency or src).upper().strip()
    if src == dst:
        return float(amount), 1.0

    cat = catalog or get_benchmark_catalog()
    fx_from_usd = cat.get("billing_fx_from_usd", {"USD": 1.0, "INR": 84.0, "GBP": 0.79, "EUR": 0.92})
    src_per_usd = float(fx_from_usd.get(src, 1.0))
    dst_per_usd = float(fx_from_usd.get(dst, 1.0))
    fx_rate = dst_per_usd / max(1e-9, src_per_usd)
    return float(amount) * fx_rate, round(fx_rate, 6)


def resolve_market_pricing(
    *,
    developer_location: Optional[str] = None,
    client_location: Optional[str] = None,
    market_segment: Optional[str] = None,
    pricing_mode: Optional[str] = None,
    experience_tier: str = "mid",
    billing_currency: str = "INR",
    custom_hourly_rate: Optional[float] = None,
    config_path: Optional[str] = None,
) -> Dict[str, Any]:
    """Resolve country-specific market rates (low/median/high) and full provenance."""
    catalog = get_benchmark_catalog(config_path)

    dev_loc = (developer_location or "").upper().strip()
    if dev_loc not in VALID_DEVELOPER_LOCATIONS:
        dev_loc = infer_default_developer_location(billing_currency)

    cli_loc = (client_location or "").upper().strip()
    if cli_loc not in VALID_CLIENT_LOCATIONS:
        cli_loc = dev_loc if dev_loc in VALID_CLIENT_LOCATIONS else "GLOBAL"

    seg = (market_segment or "").lower().strip()
    if seg not in VALID_MARKET_SEGMENTS:
        seg = infer_market_segment(dev_loc, cli_loc)

    mode = (pricing_mode or "multi_role_team").lower().strip()
    if mode not in VALID_PRICING_MODES:
        mode = "multi_role_team"

    tier_key = experience_tier if experience_tier in ("junior", "mid", "senior") else "mid"

    market_key = f"{dev_loc}_{seg}"
    markets = catalog["markets"]
    if market_key not in markets:
        market_key = f"{dev_loc}_domestic"
    market = markets[market_key]

    native_currency = market["native_currency"]
    bill_curr = (billing_currency or native_currency).upper().strip()
    if bill_curr not in catalog.get("currencies", {}):
        bill_curr = native_currency

    tier_meta = market["tiers"][tier_key]
    roles_table = market["roles"]

    has_custom = custom_hourly_rate is not None and float(custom_hourly_rate) > 0
    custom_val = float(custom_hourly_rate) if has_custom else None

    _, fx_rate = convert_billing_amount(1.0, native_currency, bill_curr, catalog)
    billing_fx_applied = native_currency != bill_curr and not has_custom

    fx_meta = catalog.get("billing_fx_metadata", {})
    fx_updated = fx_meta.get("last_updated", catalog.get("last_verified_date", "2026-12-19"))
    fx_is_live = bool(fx_meta.get("is_live", False))
    fx_disclaimer = fx_meta.get(
        "disclaimer",
        f"Static reference FX rates updated {fx_updated} (not live exchange rates).",
    )

    resolved_roles: Dict[str, Dict[str, Any]] = {}
    for work_key, default_bench_role in WORKSTREAM_TO_BENCHMARK_ROLE.items():
        bench_role_key = "full_stack" if mode == "solo_fullstack" else default_bench_role
        role_entry = roles_table[bench_role_key]
        band = role_entry[tier_key]

        native_low = float(band["low"])
        native_median = float(band["median"])
        native_high = float(band["high"])

        if has_custom and custom_val is not None:
            bill_low = round(custom_val)
            bill_median = round(custom_val)
            bill_high = round(custom_val)
            src_name = "Custom Hourly Rate Override (User Configured)"
            src_url = ""
            pub_date = catalog.get("last_verified_date", "2026-12-19")
            pub_anchor = "User-configured custom hourly rate."
            data_basis = "custom_override"
            is_derived = False
            meth_note = "Explicit user-configured hourly rate applied uniformly."
        else:
            bill_low = round(native_low * fx_rate) if billing_fx_applied else round(native_low)
            bill_median = round(native_median * fx_rate) if billing_fx_applied else round(native_median)
            bill_high = round(native_high * fx_rate) if billing_fx_applied else round(native_high)
            src_name = role_entry["source_name"]
            src_url = role_entry["source_url"]
            pub_date = role_entry["publication_date"]
            pub_anchor = role_entry.get("published_anchor", "")
            data_basis = role_entry["data_basis"]
            is_derived = bool(role_entry["is_derived"] or billing_fx_applied)
            meth_note = role_entry["methodology_note"]
            if billing_fx_applied:
                meth_note = (
                    f"{meth_note} Converted for billing from {native_currency} to {bill_curr} at static reference FX {fx_rate:.4g} "
                    f"(updated {fx_updated}; NOT live exchange rate) without altering the underlying regional benchmark."
                )

        resolved_roles[work_key] = {
            "workstream": work_key,
            "benchmark_role": bench_role_key,
            "benchmark_role_label": role_entry["label"],
            "low_rate": bill_low,
            "hourly_rate": bill_median,
            "median_rate": bill_median,
            "high_rate": bill_high,
            "native_currency": native_currency,
            "native_low_rate": native_low,
            "native_median_rate": native_median,
            "native_high_rate": native_high,
            "published_anchor": pub_anchor,
            "source_name": src_name,
            "source_url": src_url,
            "publication_date": pub_date,
            "last_verified_date": role_entry.get("last_verified_date", catalog.get("last_verified_date", "2026-12-19")),
            "data_basis": data_basis,
            "is_derived": is_derived,
            "methodology_note": meth_note,
        }

    fs_role = resolved_roles["revision_contingency"]  # Full-Stack baseline reference
    countries_meta = catalog["countries"]
    client_locs_meta = catalog["client_locations"]

    mode_label = (
        "Solo Full-Stack Freelancer"
        if mode == "solo_fullstack"
        else "Multi-Role Development Team"
    )

    return {
        "market_key": market_key,
        "developer_location": dev_loc,
        "developer_location_label": countries_meta[dev_loc]["label"],
        "client_location": cli_loc,
        "client_location_label": client_locs_meta.get(cli_loc, cli_loc),
        "market_segment": seg,
        "market_segment_label": market["segment_label"],
        "pricing_mode": mode,
        "pricing_mode_label": mode_label,
        "native_currency": native_currency,
        "billing_currency": bill_curr,
        "billing_fx_applied": billing_fx_applied,
        "fx_rate": fx_rate,
        "billing_fx_updated_date": fx_updated,
        "billing_fx_is_live": fx_is_live,
        "billing_fx_disclaimer": fx_disclaimer,
        "intentional_parity": bool(market.get("intentional_parity", False)),
        "parity_note": market.get("parity_note", ""),
        "fx_note": (
            f"Underlying benchmark resolved in {native_currency} ({market['country_label']} - {market['segment_label']}), "
            + (
                f"then converted to {bill_curr} using static reference billing FX {fx_rate:.4g} (updated {fx_updated}; NOT a live exchange rate)."
                if billing_fx_applied
                else "matching billing currency with zero FX distortion."
            )
        ),
        "salary_disclaimer": market["salary_disclaimer"],
        "experience_tier": tier_key,
        "tier_label": tier_meta["label"],
        "speed_factor": float(tier_meta["speed_factor"]),
        "default_daily_hours": float(tier_meta["default_daily_hours"]),
        "base_hourly_rate": float(custom_val) if has_custom and custom_val is not None else float(fs_role["hourly_rate"]),
        "base_low_rate": float(custom_val) if has_custom and custom_val is not None else float(fs_role["low_rate"]),
        "base_high_rate": float(custom_val) if has_custom and custom_val is not None else float(fs_role["high_rate"]),
        "primary_source_name": fs_role["source_name"],
        "primary_source_url": fs_role["source_url"],
        "primary_publication_date": fs_role["publication_date"],
        "last_verified_date": catalog.get("last_verified_date", "2026-12-19"),
        "custom_override": has_custom,
        "roles": resolved_roles,
        "raw_roles_catalog": roles_table,
    }


def build_legacy_currency_benchmarks(config_path: Optional[str] = None) -> Dict[str, Any]:
    """Build backwards-compatible currency summary alongside the full country-specific catalog."""
    catalog = get_benchmark_catalog(config_path)
    currencies = catalog["currencies"]
    markets = catalog["markets"]

    out: Dict[str, Any] = {}
    default_market_for_curr = {
        "INR": markets["IN_domestic"],
        "USD": markets["US_domestic"],
        "GBP": markets["GB_domestic"],
        "EUR": markets["US_international"],
    }

    for curr_code, curr_meta in currencies.items():
        mkt = default_market_for_curr[curr_code]
        native = mkt["native_currency"]
        _, fx_rate = convert_billing_amount(1.0, native, curr_code, catalog)
        tiers_summary: Dict[str, Any] = {}
        fs = mkt["roles"]["full_stack"]
        for t_key in ("junior", "mid", "senior"):
            t_meta = mkt["tiers"][t_key]
            med = round(float(fs[t_key]["median"]) * fx_rate) if curr_code != native else int(fs[t_key]["median"])
            tiers_summary[t_key] = {
                "label": t_meta["label"],
                "rate": med,
                "low_rate": round(float(fs[t_key]["low"]) * fx_rate) if curr_code != native else int(fs[t_key]["low"]),
                "high_rate": round(float(fs[t_key]["high"]) * fx_rate) if curr_code != native else int(fs[t_key]["high"]),
                "speed_factor": t_meta["speed_factor"],
                "default_daily_hours": t_meta["default_daily_hours"],
            }

        out[curr_code] = {
            "symbol": curr_meta["symbol"],
            "code": curr_code,
            "region": f"{mkt['country_label']} — {mkt['segment_label']}" if curr_code == native else "Europe Remote Billing (Converted from USD Remote Benchmark)",
            "source": fs["source_name"],
            "source_url": fs["source_url"],
            "publication_date": fs["publication_date"],
            "last_verified_date": catalog["last_verified_date"],
            "benchmark_kind": "published_plus_derived" if curr_code == native else "billing_fx_converted",
            "updated": catalog["last_verified_date"],
            "fx_note": (
                f"{fs['methodology_note']} {mkt['salary_disclaimer']}"
                if curr_code == native
                else f"Billing currency conversion ({fx_rate:.2f} EUR/USD) over Global Remote USD rates; does not alter underlying regional rates."
            ),
            "note": mkt["salary_disclaimer"],
            "tiers": tiers_summary,
        }

    return out
