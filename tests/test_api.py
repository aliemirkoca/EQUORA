"""Faz 3A — FastAPI Backend Entegrasyon Testleri (`tests/test_api.py`).

Girdi:
    - `src.api.main.app` (FastAPI uygulaması).

Çıktı:
    - 10 REST endpoint'in, Human-in-the-Loop kalıcılığının, canlı Digital Twin
      adım motorunun ve bilimsel rapor sözleşmelerinin doğrulama sonuçları.

Rol:
    - Hem sandbox (Parquet fallback) hem de canlı PostgreSQL (`equora_db`)
      ortamlarında API'nin sıfır hata ile çalıştığını garanti eder ve test
      sonrasında yazılan geçici onay kayıtlarını `RESET` ile temizler.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from src.api.main import app


client = TestClient(app)


def test_health_endpoint() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["data_source"] in ("postgres", "parquet")
    assert len(data["stores"]) == 3
    assert data["active_batches"] == 276
    assert data["smart_reorder_pairs"] == 252
    assert data["twin_mode"] in ("precomputed", "live_interactive")


def test_risk_recommendations_and_filters() -> None:
    resp = client.get("/api/dashboard/risk-recommendations")
    assert resp.status_code == 200
    data = resp.json()
    assert data["data_source"] in ("postgres", "parquet")
    assert len(data["items"]) == 276
    assert data["kpis"]["total_active_batches"] == 276
    assert data["kpis"]["at_risk_count"] > 0
    assert data["kpis"]["rescueable_value_tl"] > 0
    assert data["kpis"]["preventable_co2_kg"] > 0
    assert len(data["categories"]) >= 6

    first = data["items"][0]
    assert len(first["shap_top_reasons"]) >= 1
    assert isinstance(first["decision_explanation_tr"], str)
    assert len(first["decision_explanation_tr"]) > 10

    # Şube filtresi
    r_store = client.get("/api/dashboard/risk-recommendations?store_id=1")
    assert r_store.status_code == 200
    store_items = r_store.json()["items"]
    assert len(store_items) > 0
    assert all(item["store_id"] == 1 for item in store_items)

    # Aksiyon filtresi
    r_act = client.get("/api/dashboard/risk-recommendations?action=DISCOUNT_ACTIVE")
    assert r_act.status_code == 200
    act_items = r_act.json()["items"]
    assert len(act_items) == 62
    assert all(item["recommended_discount_rate"] > 0 for item in act_items)


def test_human_in_the_loop_batch_actions_and_cleanup() -> None:
    data = client.get("/api/dashboard/risk-recommendations?action=DISCOUNT_ACTIVE").json()
    target_batch = data["items"][0]["batch_id"]
    second_batch = data["items"][1]["batch_id"]

    try:
        # 1) Tekil indirim onayı
        r1 = client.post(
            "/api/dashboard/actions",
            json={
                "batch_id": target_batch,
                "action_type": "APPLY_DISCOUNT",
                "note": "pytest tekil onay",
            },
        )
        assert r1.status_code == 200
        assert r1.json()["manager_status"] == "APPROVED"

        check1 = client.get("/api/dashboard/risk-recommendations").json()["items"]
        row1 = next(x for x in check1 if x["batch_id"] == target_batch)
        assert row1["manager_status"] == "APPROVED"

        # 2) Özel indirim oranı override (%15)
        r2 = client.post(
            "/api/dashboard/actions",
            json={
                "batch_id": target_batch,
                "action_type": "OVERRIDE_DISCOUNT",
                "override_discount_rate": 0.15,
                "note": "pytest override",
            },
        )
        assert r2.status_code == 200
        assert r2.json()["manager_status"] == "OVERRIDDEN"
        assert r2.json()["applied_discount_rate"] == 0.15

        # 3) Bağış havuzuna ayırma
        r3 = client.post(
            "/api/dashboard/actions",
            json={
                "batch_id": target_batch,
                "action_type": "SEND_TO_DONATION",
                "note": "pytest bağış",
            },
        )
        assert r3.status_code == 200
        assert r3.json()["manager_status"] == "DONATED"

        # 4) Toplu onay (tek izole batch üzerinde)
        r4 = client.post(
            "/api/dashboard/actions/bulk-approve",
            json={
                "batch_ids": [second_batch],
                "note": "pytest toplu onay",
            },
        )
        assert r4.status_code == 200
        assert r4.json()["approved_count"] == 1
        assert second_batch in r4.json()["batch_ids"]
    finally:
        # Veritabanını/JSON'u temiz başlangıç durumuna döndür
        for bid in (target_batch, second_batch):
            rr = client.post(
                "/api/dashboard/actions",
                json={"batch_id": bid, "action_type": "RESET"},
            )
            assert rr.status_code == 200
            assert rr.json()["manager_status"] == "PENDING"


def test_smart_reorder_get_and_approve_cleanup() -> None:
    resp = client.get("/api/smart-reorder")
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["items"]) == 252
    assert len(data["category_summary"]) == 6
    assert data["kpis"]["total_pairs"] == 252
    assert data["kpis"]["total_monthly_savings_tl"] > 400_000

    ekey = data["items"][0]["entity_key"]
    try:
        r_app = client.post(
            "/api/smart-reorder/approve",
            json={"entity_keys": [ekey], "note": "pytest reorder onayı"},
        )
        assert r_app.status_code == 200
        assert r_app.json()["affected_count"] == 1
        assert r_app.json()["status"] == "APPROVED"

        after = client.get("/api/smart-reorder").json()["items"]
        row = next(x for x in after if x["entity_key"] == ekey)
        assert row["manager_status"] == "APPROVED"
    finally:
        r_res = client.post(
            "/api/smart-reorder/approve",
            json={"entity_keys": [ekey], "reset": True},
        )
        assert r_res.status_code == 200
        assert r_res.json()["status"] == "PENDING"


def test_digital_twin_precomputed_and_live_step() -> None:
    # 1) Ön-hesaplanmış 60 günlük mod
    r_pre = client.get("/api/twin/state?precomputed=true")
    assert r_pre.status_code == 200
    pre = r_pre.json()
    assert pre["mode"] == "precomputed"
    assert pre["current_day"] == 60
    assert len(pre["daily_series"]) == 60
    assert len(pre["scenario_summaries"]) == 3
    assert pre["total_negative_stock_count"] == 0
    assert "EQUORA_FULL" in pre["drift_reports"]

    try:
        # 2) Canlı adım-adım simülasyon: Gün 0 -> +1 gün
        r_reset = client.post("/api/twin/reset", json={"max_days": 14, "seed": 101})
        assert r_reset.status_code == 200
        st0 = r_reset.json()
        assert st0["mode"] == "live_interactive"
        assert st0["current_day"] == 0

        r_step = client.post("/api/twin/next-day", json={"days": 1})
        assert r_step.status_code == 200
        st1 = r_step.json()
        assert st1["mode"] == "live_interactive"
        assert st1["current_day"] == 1
        assert len(st1["daily_series"]) == 1
        assert len(st1["scenario_summaries"]) == 3
        assert st1["total_negative_stock_count"] == 0
    finally:
        # Sunucuyu tekrar hazır 60 günlük görünüme döndür
        r_back = client.get("/api/twin/state?precomputed=true")
        assert r_back.status_code == 200
        assert r_back.json()["mode"] == "precomputed"


def test_reports_overview() -> None:
    resp = client.get("/api/reports/overview")
    assert resp.status_code == 200
    data = resp.json()
    assert "test_classification_all" in data["phase1_eval"]
    assert "hurdle_vs_tweedie_ablation" in data["phase1_eval"]
    assert "esg_co2_impact" in data["phase1_eval"]["business_metrics_test"]
    assert "classifier_global_shap" in data["shap_global_summary"]
    assert "main_benchmark_test" in data["phase2a_rl_eval"]
    assert "category_breakdown" in data["smart_reorder_report"]
    assert "scenario_summaries" in data["digital_twin_report"]


def test_twin_retrain_report_endpoint() -> None:
    resp = client.get("/api/twin/retrain-report")
    assert resp.status_code == 200
    data = resp.json()
    assert data["available"] is True
    assert "before" in data and "after" in data and "improvement" in data
    assert data["before"]["brier_score"] > 0
    assert data["after"]["brier_score"] > 0

    # force=False ile hazır raporu anında döndürmeli
    r_post = client.post("/api/twin/retrain", json={"force": False, "days": 60, "split_day": 30})
    assert r_post.status_code == 200
    assert r_post.json()["available"] is True
