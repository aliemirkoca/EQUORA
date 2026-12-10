"""Faz 3D — dMRV Karbon Tasarruf Sertifikası & Çifte Sayım Kilidi Testleri (`tests/test_carbon_certificates.py`).

Girdi:
    - FastAPI `/api/certificates/eligible`, `/api/certificates/issue`,
      `/api/certificates`, `/api/certificates/{cert_no}`,
      `/api/certificates/verify/{cert_no}`, `/api/certificates/{cert_no}/export`.

Çıktı:
    - Net CO2e = Brüt LCA - Lojistik Taşıma muhasebesi doğrulaması,
    - Çifte sayım kilidi (Double-Counting Lock -> ikinci basımda 400),
    - Canlı SHA-256 bütünlük doğrulaması + 404 geçersiz seri no kontrolü,
    - Denetçi JSON ve CSV dışa aktarım format kontrolü.

Rol:
    - Tüm geçici test kayıtlarını (sertifika, QR bileti, geçici bağış onayı)
      `finally` bloğunda temizleyerek canlı veritabanını kirletmeden dMRV motorunu doğrular.
"""

from __future__ import annotations

import csv
import io
import json

from fastapi.testclient import TestClient

from src.api.main import app, cert_service, qr_service


client = TestClient(app)


def _create_picked_up_qr_ticket(store_id: int = 1) -> str:
    """Test için tekil bir sürpriz paketi rezerve edip kasada teslim alınmış (PICKED_UP) yapar."""
    cat = client.get(f"/api/customer/catalog?store_id={store_id}").json()
    bundle = next(
        b for b in cat["bundles"] if not b.get("is_free") and b["available_boxes"] >= 1
    )
    r_create = client.post(
        "/api/customer/reservations",
        json={
            "reservation_type": "SURPRISE_BUNDLE",
            "item_ref_id": bundle["bundle_id"],
            "quantity": 1,
        },
    )
    assert r_create.status_code == 200
    code = r_create.json()["qr_code"]

    r_red = client.post("/api/qr/redeem", json={"qr_code": code})
    assert r_red.status_code == 200
    assert r_red.json()["status"] == "PICKED_UP"
    return code


def test_issue_certificate_net_co2_and_double_counting_lock() -> None:
    target_store_id: int | None = None
    confirmed_org_id: str | None = None
    temp_qr_code: str | None = None
    issued_cert_no: str | None = None

    # Canlı DB'de başka şubede zaten onaylı olan bir kurumu yanlışlıkla sıfırlamamak için
    # tüm şubeler genelinde henüz hiç onaylanmamış kurumları tespit et.
    global_don_ov = client.get("/api/donations/overview").json()
    fully_unconfirmed_org_ids = {
        o["org_id"]
        for o in global_don_ov["organizations"]
        if o["allocated_units"] > 0 and o["status"] != "CONFIRMED"
    }

    try:
        # 1) Önce Şube 1'de, yoksa sırayla 2 ve 3'te kilitlenmemiş veya onaylanmamış kurum bağışı bul
        for sid in (1, 2, 3):
            elig_check = client.get(f"/api/certificates/eligible?store_id={sid}").json()
            if elig_check["eligible_donations_cnt"] >= 1:
                target_store_id = sid
                break

            don_ov = client.get(f"/api/donations/overview?store_id={sid}").json()
            candidates = [
                o
                for o in don_ov["organizations"]
                if o["allocated_units"] > 0
                and o["status"] != "CONFIRMED"
                and o["org_id"] in fully_unconfirmed_org_ids
            ]
            for cand in candidates:
                r_conf = client.post(
                    "/api/donations/confirm",
                    json={"org_id": cand["org_id"], "reset": False},
                )
                assert r_conf.status_code == 200
                elig_after = client.get(
                    f"/api/certificates/eligible?store_id={sid}"
                ).json()
                if elig_after["eligible_donations_cnt"] >= 1:
                    confirmed_org_id = cand["org_id"]
                    target_store_id = sid
                    break
                # Kurumun partileri zaten önceki bir sertifikada kilitliyse geçici onayı geri al
                client.post(
                    "/api/donations/confirm",
                    json={"org_id": cand["org_id"], "reset": True},
                )
            if target_store_id is not None:
                break

        has_unlocked_donation = target_store_id is not None
        if target_store_id is None:
            # Tüm şubelerdeki tüm kurum bağışları mevcut sertifikalarda kilitliyse
            # Şube 1 üzerinde geçici QR teslimatıyla net CO2 ve çifte sayım kilidini doğrula
            target_store_id = 1

        temp_qr_code = _create_picked_up_qr_ticket(store_id=target_store_id)

        # Uygun havuz özetini kontrol et
        elig = client.get(
            f"/api/certificates/eligible?store_id={target_store_id}"
        ).json()
        assert elig["eligible_qr_pickups_cnt"] >= 1
        assert elig["net_avoided_co2_kg"] > 0
        if has_unlocked_donation:
            assert elig["eligible_items_count"] >= 2
            assert elig["eligible_donations_cnt"] >= 1
        else:
            assert elig["eligible_items_count"] >= 1

        # Sertifika üret
        r_issue = client.post(
            "/api/certificates/issue",
            json={
                "store_id": target_store_id,
                "include_donations": True,
                "include_customer_qr": True,
                "vcm_price_eur_ton": 20.0,
            },
        )
        assert r_issue.status_code == 200
        cert = r_issue.json()
        issued_cert_no = cert["cert_no"]

        assert issued_cert_no.startswith("EQ-CO2-")
        assert len(cert["sha256_hash"]) == 64
        assert cert["included_qr_pickups_cnt"] >= 1
        if has_unlocked_donation:
            assert cert["included_donations_cnt"] >= 1
            assert cert["transport_emissions_kg"] > 0.0
        assert round(
            cert["gross_avoided_co2_kg"] - cert["transport_emissions_kg"], 3
        ) == round(cert["net_avoided_co2_kg"], 3)
        assert cert["net_avoided_co2_kg"] > 0.0
        assert len(cert["items"]) == (
            cert["included_donations_cnt"] + cert["included_qr_pickups_cnt"]
        )

        # ÇİFTE SAYIM KİLİDİ: Aynı şube için hemen tekrar basım 400 dönmeli
        r_second = client.post(
            "/api/certificates/issue",
            json={
                "store_id": target_store_id,
                "include_donations": True,
                "include_customer_qr": True,
                "vcm_price_eur_ton": 20.0,
            },
        )
        assert r_second.status_code == 400
    finally:
        if issued_cert_no:
            cert_service.delete_certificate(issued_cert_no)
        if temp_qr_code:
            qr_service.delete_reservation(temp_qr_code)
        if confirmed_org_id:
            client.post(
                "/api/donations/confirm",
                json={"org_id": confirmed_org_id, "reset": True},
            )


def test_verify_certificate_sha256_integrity() -> None:
    temp_qr_code: str | None = None
    issued_cert_no: str | None = None
    try:
        temp_qr_code = _create_picked_up_qr_ticket(store_id=2)
        r_issue = client.post(
            "/api/certificates/issue",
            json={
                "store_id": 2,
                "include_donations": False,
                "include_customer_qr": True,
                "vcm_price_eur_ton": 20.0,
            },
        )
        assert r_issue.status_code == 200
        issued_cert_no = r_issue.json()["cert_no"]

        r_ver = client.get(f"/api/certificates/verify/{issued_cert_no}")
        assert r_ver.status_code == 200
        ver = r_ver.json()
        assert ver["found"] is True
        assert ver["integrity_verified"] is True
        assert len(ver["stored_sha256"]) == 64
        assert ver["recomputed_sha256"] == ver["stored_sha256"]
        assert ver["locked_items_count"] >= 1

        # Olmayan seri no -> 404
        r_missing = client.get("/api/certificates/verify/EQ-CO2-9999-S9-9999")
        assert r_missing.status_code == 404
    finally:
        if issued_cert_no:
            cert_service.delete_certificate(issued_cert_no)
        if temp_qr_code:
            qr_service.delete_reservation(temp_qr_code)


def test_export_audit_json_and_csv() -> None:
    temp_qr_code: str | None = None
    issued_cert_no: str | None = None
    try:
        temp_qr_code = _create_picked_up_qr_ticket(store_id=3)
        r_issue = client.post(
            "/api/certificates/issue",
            json={
                "store_id": 3,
                "include_donations": False,
                "include_customer_qr": True,
                "vcm_price_eur_ton": 25.0,
            },
        )
        assert r_issue.status_code == 200
        cert = r_issue.json()
        issued_cert_no = cert["cert_no"]
        expected_items = len(cert["items"])

        # JSON denetim paketi
        r_json = client.get(f"/api/certificates/{issued_cert_no}/export?format=json")
        assert r_json.status_code == 200
        assert "attachment" in r_json.headers.get("content-disposition", "").lower()
        parsed = json.loads(r_json.text)
        assert parsed["integrity_verified"] is True
        assert len(parsed["certificate"]["items"]) == expected_items

        # CSV denetim paketi
        r_csv = client.get(f"/api/certificates/{issued_cert_no}/export?format=csv")
        assert r_csv.status_code == 200
        assert "attachment" in r_csv.headers.get("content-disposition", "").lower()
        text = r_csv.text.lstrip("\ufeff")
        rows = list(csv.DictReader(io.StringIO(text)))
        assert len(rows) == expected_items
        assert rows[0]["cert_no"] == issued_cert_no
        assert rows[0]["sha256_hash"] == cert["sha256_hash"]
    finally:
        if issued_cert_no:
            cert_service.delete_certificate(issued_cert_no)
        if temp_qr_code:
            qr_service.delete_reservation(temp_qr_code)
