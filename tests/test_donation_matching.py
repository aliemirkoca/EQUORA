"""Faz 2B — Coğrafi & Adil Bağış Eşleştirme Test Paketi (`tests/test_donation_matching.py`).

Girdi:
    - `haversine_km`, `FairDonationMatcher` ve FastAPI `/api/donations/*` endpoint'leri.

Çıktı:
    - İstanbul Haversine mesafe doğrulaması, 0 soğuk zincir/kapasite/mesafe ihlali,
      Naive vs EQUORA adalet/kapasite iyileştirmesi ve API onay kalıcılığı testleri.

Rol:
    - Faz 2B coğrafi optimizasyon ve teslimat onay akışının tüm sert kısıtlarını
      otomatik olarak doğrular ve test sonunda onay durumunu temizler.
"""

from __future__ import annotations

import json

import polars as pl
from fastapi.testclient import TestClient

from src.api.main import app
from src.donation_matching.catalog import STORE_LOCATIONS, haversine_km
from src.donation_matching.config import DonationMatchingConfig
from src.donation_matching.matcher import FairDonationMatcher


client = TestClient(app)


def test_haversine_istanbul_sanity() -> None:
    kadikoy = next(s for s in STORE_LOCATIONS if s["store_id"] == 1)
    besiktas = next(s for s in STORE_LOCATIONS if s["store_id"] == 2)
    dist = haversine_km(kadikoy["lat"], kadikoy["lon"], besiktas["lat"], besiktas["lon"])
    assert 4.0 <= dist <= 8.0, f"Kadıköy–Beşiktaş mesafesi beklenmedik: {dist:.2f} km"
    assert haversine_km(kadikoy["lat"], kadikoy["lon"], kadikoy["lat"], kadikoy["lon"]) == 0.0


def test_matcher_hard_constraints_zero_violations() -> None:
    cfg = DonationMatchingConfig(USE_POSTGRES=False)
    rep = FairDonationMatcher(cfg).run(preserve_confirmations=True)

    eq = rep["equora_metrics"]
    assert eq["cold_chain_violations"] == 0
    assert eq["capacity_violations"] == 0
    assert eq["distance_violations"] == 0
    assert eq["matched_units"] > 0
    assert eq["matched_orgs"] >= 6

    assert cfg.orgs_parquet_path.exists()
    assert cfg.allocations_parquet_path.exists()
    assert cfg.report_json_path.exists()
    assert cfg.summary_md_path.exists()

    df = pl.read_parquet(cfg.allocations_parquet_path)
    assert df.height == rep["pool_summary"]["matched_batches"]
    assert (df["allocated_qty"] > 0).all()
    assert all(str(c).startswith("EQ-S") for c in df["pickup_code"].to_list())


def test_equora_improves_or_matches_naive_fairness() -> None:
    cfg = DonationMatchingConfig(USE_POSTGRES=False)
    rep = json.loads(cfg.report_json_path.read_text(encoding="utf-8"))
    eq = rep["equora_metrics"]
    nv = rep["naive_baseline"]

    assert eq["capacity_violations"] == 0
    assert eq["matched_units"] > 0
    assert eq["gini_daily"] <= nv["gini_daily"]
    assert eq["gini_cumulative_7d"] <= nv["gini_cumulative_7d"]
    assert eq["matched_orgs"] >= nv["matched_orgs"]


def test_donations_api_endpoints() -> None:
    # 1) GET /api/donations/overview
    r_ov = client.get("/api/donations/overview")
    assert r_ov.status_code == 200
    ov = r_ov.json()
    assert len(ov["stores"]) == 3
    assert len(ov["organizations"]) == 14
    assert ov["kpis"]["matched_units"] > 0
    assert ov["kpis"]["capacity_violations"] == 0
    assert ov["kpis"]["cold_chain_violations"] == 0

    # 2) Ekran 1 donation_preview_summary kontrolü
    r_risk = client.get("/api/dashboard/risk-recommendations")
    assert r_risk.status_code == 200
    summary = r_risk.json()["donation_preview_summary"]
    assert summary is not None
    assert summary["matched_org_count"] >= 1
    assert summary["top_org_name"] is not None

    # 3) POST /api/donations/run-matching
    r_run = client.post(
        "/api/donations/run-matching",
        json={"w_distance": 0.45, "w_equity": 0.35, "w_urgency": 0.20, "preserve_confirmations": True},
    )
    assert r_run.status_code == 200
    assert r_run.json()["kpis"]["matched_units"] > 0

    # 4) POST /api/donations/confirm (tek kurum onayla -> kontrol et -> geri al)
    target_org = next(o for o in ov["organizations"] if o["allocated_units"] > 0)["org_id"]
    try:
        r_conf = client.post("/api/donations/confirm", json={"org_id": target_org, "reset": False})
        assert r_conf.status_code == 200
        assert r_conf.json()["status"] == "CONFIRMED"
        assert target_org in r_conf.json()["affected_orgs"]

        ov2 = client.get("/api/donations/overview").json()
        org2 = next(o for o in ov2["organizations"] if o["org_id"] == target_org)
        assert org2["status"] == "CONFIRMED"
    finally:
        r_res = client.post("/api/donations/confirm", json={"org_id": target_org, "reset": True})
        assert r_res.status_code == 200
        assert r_res.json()["status"] == "PROPOSED"
