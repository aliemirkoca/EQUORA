"""Faz 3C — Müşteri Kurtarma Kataloğu & İki Taraflı Anonim QR Testleri (`tests/test_customer_qr.py`).

Girdi:
    - FastAPI `/api/customer/catalog`, `/api/customer/reservations`,
      `/api/customer/reservations/{qr_code}/cancel`, `/api/qr/lookup`, `/api/qr/redeem`.

Çıktı:
    - Canlı sürpriz paket/tekil ürün doğrulaması, tam QR yaşam döngüsü
      (rezerve -> stok düşüşü -> KVKK anonim lookup -> teslim -> 409 çift-okutma koruması),
      iptalde stok geri kazanımı ve Faz 2B kurum kodlarının kasiyerde tanınması.

Rol:
    - İki taraflı QR döngüsünü canlı veritabanında doğrular ve test sonunda
      oluşturulan geçici test biletlerini temizler.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from src.api.main import app, qr_service


client = TestClient(app)


def test_customer_catalog_returns_live_bundles_and_items() -> None:
    resp = client.get("/api/customer/catalog")
    assert resp.status_code == 200
    data = resp.json()

    assert len(data["bundles"]) >= 6
    assert len(data["single_items"]) >= 30
    assert data["summary"]["available_surprise_boxes"] > 0
    assert data["summary"]["preventable_co2_kg"] > 0

    for b in data["bundles"]:
        assert b["discounted_price_tl"] < b["original_price_tl"]
        assert b["savings_tl"] > 0
        assert b["co2_saved_kg"] > 0
        assert len(b["items_summary"]) >= 1

    for it in data["single_items"][:10]:
        assert it["discounted_price_tl"] < it["original_price_tl"]
        assert it["discount_pct"] > 0


def test_qr_full_lifecycle_reserve_lookup_redeem_and_block_double() -> None:
    cat_before = client.get("/api/customer/catalog").json()
    bundle = next(
        b for b in cat_before["bundles"] if not b.get("is_free") and b["available_boxes"] >= 2
    )
    bid = bundle["bundle_id"]
    avail_before = bundle["available_boxes"]

    created_code: str | None = None
    try:
        # 1) Rezervasyon oluştur
        r_res = client.post(
            "/api/customer/reservations",
            json={
                "reservation_type": "SURPRISE_BUNDLE",
                "item_ref_id": bid,
                "quantity": 1,
            },
        )
        assert r_res.status_code == 200
        ticket = r_res.json()
        created_code = ticket["qr_code"]
        assert created_code.startswith("EQ-RES-S")
        assert ticket["status"] == "RESERVED"
        assert ticket["discounted_total_tl"] < ticket["original_total_tl"]

        # 2) Katalogdaki available_boxes anlık 1 azalmış olmalı
        cat_after = client.get("/api/customer/catalog").json()
        bundle_after = next(b for b in cat_after["bundles"] if b["bundle_id"] == bid)
        assert bundle_after["available_boxes"] == avail_before - 1

        # 3) Kasiyer /api/qr/lookup — KVKK anonim (isim/telefon/email yok)
        r_look = client.post("/api/qr/lookup", json={"qr_code": created_code})
        assert r_look.status_code == 200
        look = r_look.json()
        assert look["kvkk_anonymous"] is True
        assert look["source_type"] == "CUSTOMER_PACKAGE"
        assert look["is_redeemable"] is True
        for forbidden_pii in ("customer_name", "phone", "email", "tc_no"):
            assert forbidden_pii not in look

        # 4) Kasiyer /api/qr/redeem -> PICKED_UP
        r_red = client.post("/api/qr/redeem", json={"qr_code": created_code})
        assert r_red.status_code == 200
        red = r_red.json()
        assert red["status"] == "PICKED_UP"
        assert red["is_redeemable"] is False
        assert red["redeemed_at"] is not None

        # 5) Çift okutma koruması -> 409 Conflict
        r_dup = client.post("/api/qr/redeem", json={"qr_code": created_code})
        assert r_dup.status_code == 409
    finally:
        if created_code:
            qr_service.delete_reservation(created_code)


def test_qr_cancel_restores_availability() -> None:
    cat0 = client.get("/api/customer/catalog").json()
    single = next(s for s in cat0["single_items"] if s["available_qty"] >= 3)
    ref_id = single["batch_id"]
    qty0 = single["available_qty"]

    created_code: str | None = None
    try:
        r_create = client.post(
            "/api/customer/reservations",
            json={
                "reservation_type": "SINGLE_ITEM",
                "item_ref_id": ref_id,
                "quantity": 2,
            },
        )
        assert r_create.status_code == 200
        created_code = r_create.json()["qr_code"]

        cat1 = client.get("/api/customer/catalog").json()
        s1 = next(s for s in cat1["single_items"] if s["batch_id"] == ref_id)
        assert s1["available_qty"] == qty0 - 2

        # İptal et -> stok anında geri açılmalı
        r_can = client.post(f"/api/customer/reservations/{created_code}/cancel")
        assert r_can.status_code == 200
        assert r_can.json()["status"] == "CANCELLED"

        cat2 = client.get("/api/customer/catalog").json()
        s2 = next(s for s in cat2["single_items"] if s["batch_id"] == ref_id)
        assert s2["available_qty"] == qty0
    finally:
        if created_code:
            qr_service.delete_reservation(created_code)


def test_cashier_lookup_supports_phase2b_institution_code() -> None:
    don_ov = client.get("/api/donations/overview").json()
    inst_code = next(
        o["primary_pickup_code"]
        for o in don_ov["organizations"]
        if o["primary_pickup_code"]
    )
    r_look = client.post("/api/qr/lookup", json={"qr_code": inst_code})
    assert r_look.status_code == 200
    body = r_look.json()
    assert body["kvkk_anonymous"] is True
    assert body["source_type"] == "INSTITUTION_DONATION"
    assert body["payable_tl"] == 0.0
    assert body["quantity"] > 0


def test_free_solidarity_box_fairness_and_qr_flow() -> None:
    cat = client.get("/api/customer/catalog").json()
    assert cat["summary"]["available_free_boxes"] > 0
    free_bundles = [b for b in cat["bundles"] if b.get("is_free")]
    assert len(free_bundles) == 3

    target = next(b for b in free_bundles if b["available_boxes"] >= 1)
    assert target["discounted_price_tl"] == 0.0
    assert target["discount_pct"] == 100
    assert target["savings_tl"] == target["original_price_tl"]

    # Adil paylaşım sınırı: ücretsiz kutudan tek seferde 2 adet istenemez -> 400
    r_over = client.post(
        "/api/customer/reservations",
        json={
            "reservation_type": "SURPRISE_BUNDLE",
            "item_ref_id": target["bundle_id"],
            "quantity": 2,
        },
    )
    assert r_over.status_code == 400

    created_code: str | None = None
    try:
        r_ok = client.post(
            "/api/customer/reservations",
            json={
                "reservation_type": "SURPRISE_BUNDLE",
                "item_ref_id": target["bundle_id"],
                "quantity": 1,
            },
        )
        assert r_ok.status_code == 200
        ticket = r_ok.json()
        created_code = ticket["qr_code"]
        assert created_code.startswith("EQ-FREE-S")
        assert ticket["discounted_total_tl"] == 0.0

        # Kasiyer KVKK anonim sorgu & teslim & çift-okutma koruması
        r_look = client.post("/api/qr/lookup", json={"qr_code": created_code})
        assert r_look.status_code == 200
        look = r_look.json()
        assert look["kvkk_anonymous"] is True
        assert look["payable_tl"] == 0.0
        assert look["is_redeemable"] is True

        r_red = client.post("/api/qr/redeem", json={"qr_code": created_code})
        assert r_red.status_code == 200
        assert r_red.json()["status"] == "PICKED_UP"

        r_dup = client.post("/api/qr/redeem", json={"qr_code": created_code})
        assert r_dup.status_code == 409
    finally:
        if created_code:
            qr_service.delete_reservation(created_code)
