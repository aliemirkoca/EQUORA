"""Faz 2B — İstanbul Coğrafi Mağaza & Yardım Kuruluşu Kataloğu (`src/donation_matching/catalog.py`).

Girdi:
    - `DonationMatchingConfig` ve `.env` PostgreSQL bağlantı bilgileri.

Çıktı:
    - 3 EQUORA şubesi (`stores`) ve 14 İstanbul yardım kuruluşu (`aid_organizations`)
      PostgreSQL tablolarına idempotent yazılır ve `data/donations/*.parquet`
      olarak yerel yedeklenir.
    - `haversine_km()` jeodezik mesafe hesaplayıcısı.

Rol:
    - İnternet bağlantısı veya harici API anahtarı gerektirmeden gerçek İstanbul
      ilçe koordinatlarıyla (Kadıköy, Beşiktaş, Üsküdar, Ataşehir, Şişli, Beyoğlu,
      Maltepe) güvenli coğrafi eşleştirme altyapısı sağlar. Sıfır Pandas (saf Polars).
"""

from __future__ import annotations

import json
import math
from typing import Any

import polars as pl
import psycopg2
from psycopg2.extras import execute_values

from src.data_pipeline.db_loader import PostgresConnectionConfig
from src.donation_matching.config import DonationMatchingConfig


ALL_CATEGORIES: list[str] = [
    "Et & Tavuk",
    "Süt & Süt Ürünleri",
    "Şarküteri",
    "Hazır Gıda",
    "Fırın & Unlu Mamul",
    "Meyve & Sebze",
]

AMBIENT_CATEGORIES: list[str] = [
    "Fırın & Unlu Mamul",
    "Meyve & Sebze",
]

STORE_LOCATIONS: list[dict[str, Any]] = [
    {
        "store_id": 1,
        "store_name": "Şube 1 · Merkez (Kadıköy)",
        "district": "Kadıköy",
        "lat": 40.9903,
        "lon": 29.0292,
    },
    {
        "store_id": 2,
        "store_name": "Şube 2 · Mahalle (Beşiktaş)",
        "district": "Beşiktaş",
        "lat": 41.0422,
        "lon": 29.0078,
    },
    {
        "store_id": 3,
        "store_name": "Şube 3 · Ekspres (Üsküdar)",
        "district": "Üsküdar",
        "lat": 41.0234,
        "lon": 29.0152,
    },
]

# 14 Gerçekçi İstanbul Yardım Kuruluşu (5 Gıda Bankası, 4 Aşevi, 3 Öğrenci Yurdu, 2 Barınak)
DEFAULT_AID_ORGANIZATIONS: list[dict[str, Any]] = [
    # --- 5 Gıda Bankası (FOOD_BANK) ---
    {
        "org_id": "ORG-FB-01",
        "org_name": "Kadıköy Sosyal Market & Gıda Bankası",
        "org_type": "FOOD_BANK",
        "district": "Kadıköy",
        "lat": 40.9858,
        "lon": 29.0381,
        "has_cold_chain": True,
        "daily_capacity_units": 280,
        "accepted_categories": ALL_CATEGORIES,
        "received_units_7d": 540,
        "pickup_window": "Bugün 18:00–20:30",
        "contact_label": "Kadıköy Sosyal Destek Birimi",
    },
    {
        "org_id": "ORG-FB-02",
        "org_name": "Beşiktaş Dayanışma Gıda Bankası",
        "org_type": "FOOD_BANK",
        "district": "Beşiktaş",
        "lat": 41.0486,
        "lon": 29.0024,
        "has_cold_chain": True,
        "daily_capacity_units": 260,
        "accepted_categories": ALL_CATEGORIES,
        "received_units_7d": 490,
        "pickup_window": "Bugün 18:30–21:00",
        "contact_label": "Beşiktaş Paylaşım Merkezi",
    },
    {
        "org_id": "ORG-FB-03",
        "org_name": "Üsküdar İyilik Gıda Bankası",
        "org_type": "FOOD_BANK",
        "district": "Üsküdar",
        "lat": 41.0191,
        "lon": 29.0268,
        "has_cold_chain": True,
        "daily_capacity_units": 250,
        "accepted_categories": ALL_CATEGORIES,
        "received_units_7d": 430,
        "pickup_window": "Bugün 17:30–20:00",
        "contact_label": "Üsküdar Lojistik Koordinasyon",
    },
    {
        "org_id": "ORG-FB-04",
        "org_name": "Ataşehir Bölge Gıda Bankası",
        "org_type": "FOOD_BANK",
        "district": "Ataşehir",
        "lat": 40.9833,
        "lon": 29.1045,
        "has_cold_chain": True,
        "daily_capacity_units": 310,
        "accepted_categories": ALL_CATEGORIES,
        "received_units_7d": 150,
        "pickup_window": "Yarın 09:00–12:00",
        "contact_label": "Ataşehir Soğuk Zincir Deposu",
    },
    {
        "org_id": "ORG-FB-05",
        "org_name": "Şişli Komşu Gıda Bankası",
        "org_type": "FOOD_BANK",
        "district": "Şişli",
        "lat": 41.0602,
        "lon": 28.9877,
        "has_cold_chain": True,
        "daily_capacity_units": 270,
        "accepted_categories": ALL_CATEGORIES,
        "received_units_7d": 190,
        "pickup_window": "Bugün 19:00–21:30",
        "contact_label": "Şişli Sosyal Yardım Ekibi",
    },
    # --- 4 Belediye / Sosyal Aşevi (SOUP_KITCHEN) ---
    {
        "org_id": "ORG-SK-01",
        "org_name": "Kadıköy Belediye Aşevi",
        "org_type": "SOUP_KITCHEN",
        "district": "Kadıköy",
        "lat": 40.9965,
        "lon": 29.0442,
        "has_cold_chain": True,
        "daily_capacity_units": 240,
        "accepted_categories": ALL_CATEGORIES,
        "received_units_7d": 510,
        "pickup_window": "Bugün 16:30–19:00",
        "contact_label": "Kadıköy Aşevi Mutfağı",
    },
    {
        "org_id": "ORG-SK-02",
        "org_name": "Üsküdar Valide Sultan Aşevi",
        "org_type": "SOUP_KITCHEN",
        "district": "Üsküdar",
        "lat": 41.0289,
        "lon": 29.0235,
        "has_cold_chain": True,
        "daily_capacity_units": 230,
        "accepted_categories": ALL_CATEGORIES,
        "received_units_7d": 380,
        "pickup_window": "Bugün 17:00–19:30",
        "contact_label": "Üsküdar Aşevi Kabul",
    },
    {
        "org_id": "ORG-SK-03",
        "org_name": "Beşiktaş Halk Aşevi",
        "org_type": "SOUP_KITCHEN",
        "district": "Beşiktaş",
        "lat": 41.0378,
        "lon": 28.9985,
        "has_cold_chain": True,
        "daily_capacity_units": 220,
        "accepted_categories": ALL_CATEGORIES,
        "received_units_7d": 260,
        "pickup_window": "Bugün 17:00–20:00",
        "contact_label": "Beşiktaş Sıcak Yemek Merkezi",
    },
    {
        "org_id": "ORG-SK-04",
        "org_name": "Beyoğlu Kasımpaşa Sosyal Aşevi",
        "org_type": "SOUP_KITCHEN",
        "district": "Beyoğlu",
        "lat": 41.0341,
        "lon": 28.9712,
        "has_cold_chain": False,
        "daily_capacity_units": 190,
        "accepted_categories": AMBIENT_CATEGORIES + ["Hazır Gıda"],
        "received_units_7d": 120,
        "pickup_window": "Bugün 16:00–19:00",
        "contact_label": "Beyoğlu Aşevi Koordinasyon",
    },
    # --- 3 Öğrenci Yurdu Mutfağı (DORM_CANTEEN) ---
    {
        "org_id": "ORG-DC-01",
        "org_name": "Göztepe KYK Öğrenci Yurdu Mutfağı",
        "org_type": "DORM_CANTEEN",
        "district": "Kadıköy",
        "lat": 40.9794,
        "lon": 29.0578,
        "has_cold_chain": True,
        "daily_capacity_units": 240,
        "accepted_categories": ALL_CATEGORIES,
        "received_units_7d": 140,
        "pickup_window": "Bugün 18:00–20:00",
        "contact_label": "Göztepe Yurt Yemekhanesi",
    },
    {
        "org_id": "ORG-DC-02",
        "org_name": "Ortaköy Üniversite Yurdu Kantini",
        "org_type": "DORM_CANTEEN",
        "district": "Beşiktaş",
        "lat": 41.0504,
        "lon": 29.0265,
        "has_cold_chain": True,
        "daily_capacity_units": 210,
        "accepted_categories": ALL_CATEGORIES,
        "received_units_7d": 110,
        "pickup_window": "Bugün 18:30–20:30",
        "contact_label": "Ortaköy Öğrenci Mutfağı",
    },
    {
        "org_id": "ORG-DC-03",
        "org_name": "Altunizade Öğrenci Destek Mutfağı",
        "org_type": "DORM_CANTEEN",
        "district": "Üsküdar",
        "lat": 41.0218,
        "lon": 29.0439,
        "has_cold_chain": False,
        "daily_capacity_units": 180,
        "accepted_categories": AMBIENT_CATEGORIES,
        "received_units_7d": 95,
        "pickup_window": "Yarın 08:30–11:30",
        "contact_label": "Altunizade Yurt Yönetimi",
    },
    # --- 2 Barınak & Acil Destek (SHELTER) ---
    {
        "org_id": "ORG-SH-01",
        "org_name": "Maltepe Geçici Barınma & Destek Evi",
        "org_type": "SHELTER",
        "district": "Maltepe",
        "lat": 40.9355,
        "lon": 29.1312,
        "has_cold_chain": False,
        "daily_capacity_units": 170,
        "accepted_categories": AMBIENT_CATEGORIES,
        "received_units_7d": 80,
        "pickup_window": "Bugün 19:00–21:00",
        "contact_label": "Maltepe Acil Destek Birimi",
    },
    {
        "org_id": "ORG-SH-02",
        "org_name": "Kuzguncuk Acil Gıda & Barınma Noktası",
        "org_type": "SHELTER",
        "district": "Üsküdar",
        "lat": 41.0355,
        "lon": 29.0314,
        "has_cold_chain": True,
        "daily_capacity_units": 170,
        "accepted_categories": ALL_CATEGORIES,
        "received_units_7d": 130,
        "pickup_window": "Bugün 17:30–20:30",
        "contact_label": "Kuzguncuk Dayanışma Noktası",
    },
]

CREATE_DONATION_CATALOG_SQL = """
CREATE TABLE IF NOT EXISTS stores (
    store_id        INT PRIMARY KEY,
    store_name      VARCHAR(128) NOT NULL,
    district        VARCHAR(64) NOT NULL,
    lat             DOUBLE PRECISION NOT NULL,
    lon             DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS aid_organizations (
    org_id                  VARCHAR(32) PRIMARY KEY,
    org_name                VARCHAR(160) NOT NULL,
    org_type                VARCHAR(32) NOT NULL,
    district                VARCHAR(64) NOT NULL,
    lat                     DOUBLE PRECISION NOT NULL,
    lon                     DOUBLE PRECISION NOT NULL,
    has_cold_chain          BOOLEAN NOT NULL DEFAULT FALSE,
    daily_capacity_units    INT NOT NULL CHECK (daily_capacity_units > 0),
    accepted_categories_json TEXT NOT NULL,
    received_units_7d       INT NOT NULL DEFAULT 0,
    pickup_window           VARCHAR(64) NOT NULL,
    contact_label           VARCHAR(128) NOT NULL
);
"""


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """İki WGS84 koordinatı arasındaki büyük daire (Haversine) mesafesini km cinsinden döndürür."""
    r_earth = 6371.0088
    phi1 = math.radians(float(lat1))
    phi2 = math.radians(float(lat2))
    dphi = math.radians(float(lat2) - float(lat1))
    dlam = math.radians(float(lon2) - float(lon1))
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return float(r_earth * c)


class DonationCatalogManager:
    """Mağaza ve yardım kuruluşu coğrafi kataloğunu PostgreSQL + Parquet üzerinde yönetir."""

    def __init__(self, config: DonationMatchingConfig | None = None) -> None:
        self.config = config or DonationMatchingConfig()
        self.config.ensure_directories()

    def build_dataframes(self) -> tuple[pl.DataFrame, pl.DataFrame]:
        """Varsayılan 3 şube ve 14 kurum için saf Polars DataFrame çiftini üretir."""
        stores_df = pl.DataFrame(STORE_LOCATIONS)
        orgs_rows = []
        for o in DEFAULT_AID_ORGANIZATIONS:
            orgs_rows.append(
                {
                    "org_id": str(o["org_id"]),
                    "org_name": str(o["org_name"]),
                    "org_type": str(o["org_type"]),
                    "district": str(o["district"]),
                    "lat": float(o["lat"]),
                    "lon": float(o["lon"]),
                    "has_cold_chain": bool(o["has_cold_chain"]),
                    "daily_capacity_units": int(o["daily_capacity_units"]),
                    "accepted_categories_json": json.dumps(
                        list(o["accepted_categories"]), ensure_ascii=False
                    ),
                    "received_units_7d": int(o["received_units_7d"]),
                    "pickup_window": str(o["pickup_window"]),
                    "contact_label": str(o["contact_label"]),
                }
            )
        orgs_df = pl.DataFrame(orgs_rows)
        return stores_df, orgs_df

    def sync_all(self) -> dict[str, Any]:
        """Kataloğu hem Parquet'e hem (erişilebiliyorsa) PostgreSQL'e idempotent yazar."""
        stores_df, orgs_df = self.build_dataframes()
        stores_df.write_parquet(self.config.stores_parquet_path)
        orgs_df.write_parquet(self.config.orgs_parquet_path)

        pg_synced = False
        if self.config.USE_POSTGRES:
            try:
                db_cfg = PostgresConnectionConfig.from_env(self.config.ENV_PATH)
                conn = psycopg2.connect(connect_timeout=2, **db_cfg.as_kwargs())
                try:
                    with conn:
                        with conn.cursor() as cur:
                            cur.execute(CREATE_DONATION_CATALOG_SQL)
                            execute_values(
                                cur,
                                """
                                INSERT INTO stores (store_id, store_name, district, lat, lon)
                                VALUES %s
                                ON CONFLICT (store_id) DO UPDATE SET
                                    store_name = EXCLUDED.store_name,
                                    district = EXCLUDED.district,
                                    lat = EXCLUDED.lat,
                                    lon = EXCLUDED.lon;
                                """,
                                [
                                    (
                                        int(r["store_id"]),
                                        str(r["store_name"]),
                                        str(r["district"]),
                                        float(r["lat"]),
                                        float(r["lon"]),
                                    )
                                    for r in stores_df.iter_rows(named=True)
                                ],
                            )
                            execute_values(
                                cur,
                                """
                                INSERT INTO aid_organizations (
                                    org_id, org_name, org_type, district, lat, lon,
                                    has_cold_chain, daily_capacity_units,
                                    accepted_categories_json, received_units_7d,
                                    pickup_window, contact_label
                                )
                                VALUES %s
                                ON CONFLICT (org_id) DO UPDATE SET
                                    org_name = EXCLUDED.org_name,
                                    org_type = EXCLUDED.org_type,
                                    district = EXCLUDED.district,
                                    lat = EXCLUDED.lat,
                                    lon = EXCLUDED.lon,
                                    has_cold_chain = EXCLUDED.has_cold_chain,
                                    daily_capacity_units = EXCLUDED.daily_capacity_units,
                                    accepted_categories_json = EXCLUDED.accepted_categories_json,
                                    received_units_7d = EXCLUDED.received_units_7d,
                                    pickup_window = EXCLUDED.pickup_window,
                                    contact_label = EXCLUDED.contact_label;
                                """,
                                [
                                    (
                                        str(r["org_id"]),
                                        str(r["org_name"]),
                                        str(r["org_type"]),
                                        str(r["district"]),
                                        float(r["lat"]),
                                        float(r["lon"]),
                                        bool(r["has_cold_chain"]),
                                        int(r["daily_capacity_units"]),
                                        str(r["accepted_categories_json"]),
                                        int(r["received_units_7d"]),
                                        str(r["pickup_window"]),
                                        str(r["contact_label"]),
                                    )
                                    for r in orgs_df.iter_rows(named=True)
                                ],
                            )
                    pg_synced = True
                finally:
                    conn.close()
            except Exception:
                pg_synced = False

        return {
            "stores_count": int(stores_df.height),
            "orgs_count": int(orgs_df.height),
            "postgres_synced": pg_synced,
            "stores_parquet": str(self.config.stores_parquet_path),
            "orgs_parquet": str(self.config.orgs_parquet_path),
        }

    def load_catalog(self) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """Mağazaları ve kurumları (varsa Parquet'ten, yoksa bellekten) yükler."""
        if not self.config.orgs_parquet_path.exists() or not self.config.stores_parquet_path.exists():
            self.sync_all()

        stores = pl.read_parquet(self.config.stores_parquet_path).to_dicts()
        orgs_raw = pl.read_parquet(self.config.orgs_parquet_path).to_dicts()
        orgs: list[dict[str, Any]] = []
        for o in orgs_raw:
            item = dict(o)
            item["accepted_categories"] = json.loads(str(o["accepted_categories_json"]))
            orgs.append(item)
        return stores, orgs
