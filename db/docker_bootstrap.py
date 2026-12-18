"""EQUORA Docker / Production Idempotent PostgreSQL Bootstrap (`db/docker_bootstrap.py`).

Girdi:
    - Ortam değişkenleri (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`),
      `db/schema.sql` ve repodaki hazır Parquet çıktıları (`data/processed/`,
      `data/ml/`, `data/rl/`, `data/inventory/`, `data/donations/`, `data/digital_twin/`).

Çıktı:
    - Boş açılan PostgreSQL 16 veritabanını tüm EQUORA şemaları, hazır veri/ML/RL/
      sipariş/bağış/digital-twin tabloları ve uygulama etkileşim tablolarıyla
      saniyeler içinde eksiksiz doldurur.
    - Veritabanı zaten doluysa (`products` satır sayısı > 0) yalnızca uygulama
      tablolarının varlığını doğrulayıp anında çıkar (%100 idempotent).

Rol:
    - `docker compose up --build` ile sıfırdan kalkan container'ın ilk açılışta
      doğrudan `data_source: "postgres"` olarak tam işlevsel çalışmasını sağlar.
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import polars as pl
import psycopg2

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.api.carbon_certificate_service import CREATE_CARBON_CERTIFICATES_SQL
from src.api.qr_service import CREATE_QR_RESERVATIONS_SQL
from src.api.repository import CREATE_MANAGER_ACTION_LOGS_SQL
from src.data_pipeline.db_loader import PostgresConnectionConfig, PostgresLoader
from src.digital_twin.run_phase2_upgrade import _write_twin_kpis_to_postgres
from src.donation_matching.catalog import DonationCatalogManager
from src.donation_matching.config import DonationMatchingConfig
from src.donation_matching.matcher import FairDonationMatcher
from src.inventory_opt.config import SmartReorderConfig
from src.inventory_opt.smart_reorder import SmartReorderOptimizer
from src.ml_pipeline.config import MLConfig
from src.ml_pipeline.inference import LiveRiskPredictor
from src.rl_pricing.config import RLPricingConfig
from src.rl_pricing.live_recommender import LiveDiscountRecommender


SCHEMA_PATH = PROJECT_ROOT / "db" / "schema.sql"
DEFAULT_TWIN_RUN_TAG = "phase2_twin_60d"


def wait_for_postgres(
    cfg: PostgresConnectionConfig,
    max_wait_sec: float = 25.0,
    interval_sec: float = 1.0,
) -> psycopg2.extensions.connection:
    """PostgreSQL bağlantısı hazır olana kadar kısa retry döngüsüyle bekler."""
    deadline = time.monotonic() + max_wait_sec
    last_err: Exception | None = None
    while time.monotonic() < deadline:
        try:
            conn = psycopg2.connect(connect_timeout=2, **cfg.as_kwargs())
            return conn
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            time.sleep(interval_sec)
    raise RuntimeError(
        f"PostgreSQL {cfg.host}:{cfg.port}/{cfg.dbname} {max_wait_sec:.0f} sn içinde hazır olmadı: {last_err}"
    )


def ensure_core_and_app_tables(conn: psycopg2.extensions.connection) -> None:
    """Temel schema.sql + uygulama etkileşim tablolarını idempotent oluşturur."""
    with conn:
        with conn.cursor() as cur:
            if SCHEMA_PATH.exists():
                cur.execute(SCHEMA_PATH.read_text(encoding="utf-8"))
            cur.execute(CREATE_MANAGER_ACTION_LOGS_SQL)
            cur.execute(CREATE_QR_RESERVATIONS_SQL)
            cur.execute(CREATE_CARBON_CERTIFICATES_SQL)


def bootstrap_database(
    max_wait_sec: float = 25.0,
    strict: bool = False,
) -> int:
    """Boş PostgreSQL veritabanını hazır Parquet çıktılarıyla tek seferde doldurur."""
    t0 = time.monotonic()
    cfg = PostgresConnectionConfig.from_env(PROJECT_ROOT / ".env")
    print(
        f"[BOOTSTRAP] Hedef PostgreSQL: {cfg.user}@{cfg.host}:{cfg.port}/{cfg.dbname}",
        flush=True,
    )

    try:
        conn = wait_for_postgres(cfg, max_wait_sec=max_wait_sec)
    except Exception as exc:  # noqa: BLE001
        print(
            f"[UYARI] PostgreSQL erişilemedi ({exc}). "
            "Uygulama Parquet fallback modunda açılacak.",
            flush=True,
        )
        return 1 if strict else 0

    try:
        ensure_core_and_app_tables(conn)
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) FROM products;")
            product_count = int(cur.fetchone()[0])
    finally:
        conn.close()

    if product_count > 0:
        elapsed = time.monotonic() - t0
        print(
            f"[OK] Veritabani zaten dolu ({product_count} urun), bootstrap atlandi ({elapsed:.2f}s).",
            flush=True,
        )
        return 0

    print("[BOOTSTRAP] Bos veritabani tespit edildi — hazir Parquet katmanlari yukleniyor...", flush=True)

    # 1) products & stock_movements
    products_pq = PROJECT_ROOT / "data" / "processed" / "products.parquet"
    movements_pq = PROJECT_ROOT / "data" / "processed" / "stock_movements.parquet"
    if products_pq.exists() and movements_pq.exists():
        loader = PostgresLoader(env_path=PROJECT_ROOT / ".env")
        res = loader.load_to_postgres(
            pl.read_parquet(products_pq),
            pl.read_parquet(movements_pq),
            truncate=False,
        )
        print(f"  [1/6] products & stock_movements yuklendi: {res}", flush=True)
    else:
        print("  [1/6] ATLANDI: data/processed/*.parquet bulunamadi.", flush=True)

    # 2) ml_waste_predictions
    ml_pq = PROJECT_ROOT / "data" / "ml" / "live_predictions.parquet"
    if ml_pq.exists():
        ml_inf = LiveRiskPredictor(MLConfig(USE_POSTGRES=True))
        n_ml = ml_inf._write_to_postgres(pl.read_parquet(ml_pq))
        print(f"  [2/6] ml_waste_predictions yuklendi: {n_ml} satir", flush=True)

    # 3) rl_discount_recommendations
    rl_pq = PROJECT_ROOT / "data" / "rl" / "live_discount_recommendations.parquet"
    if rl_pq.exists():
        rl_rec = LiveDiscountRecommender(
            RLPricingConfig(USE_POSTGRES=True),
            MLConfig(USE_POSTGRES=True),
        )
        n_rl = rl_rec._write_to_postgres(pl.read_parquet(rl_pq))
        print(f"  [3/6] rl_discount_recommendations yuklendi: {n_rl} satir", flush=True)

    # 4) smart_reorder_recommendations
    sr_pq = PROJECT_ROOT / "data" / "inventory" / "smart_reorder_recommendations.parquet"
    if sr_pq.exists():
        sr_opt = SmartReorderOptimizer(SmartReorderConfig(USE_POSTGRES=True))
        n_sr = sr_opt._write_to_postgres(pl.read_parquet(sr_pq))
        print(f"  [4/6] smart_reorder_recommendations yuklendi: {n_sr} satir", flush=True)

    # 5) stores, aid_organizations & donation_allocations
    don_cfg = DonationMatchingConfig(USE_POSTGRES=True)
    cat_res = DonationCatalogManager(don_cfg).sync_all()
    alloc_pq = PROJECT_ROOT / "data" / "donations" / "allocations.parquet"
    n_alloc = 0
    if alloc_pq.exists():
        matcher = FairDonationMatcher(don_cfg)
        n_alloc = matcher._persist_allocations_postgres(
            pl.read_parquet(alloc_pq).to_dicts()
        )
    print(
        f"  [5/6] donation katalog & allocations yuklendi: "
        f"pg_synced={cat_res.get('pg_synced')}, allocations={n_alloc}",
        flush=True,
    )

    # 6) digital_twin_daily_kpis
    twin_pq = PROJECT_ROOT / "data" / "digital_twin" / "daily_kpis.parquet"
    if twin_pq.exists():
        n_twin = _write_twin_kpis_to_postgres(
            pl.read_parquet(twin_pq),
            run_tag=DEFAULT_TWIN_RUN_TAG,
            env_path=PROJECT_ROOT / ".env",
        )
        print(f"  [6/6] digital_twin_daily_kpis yuklendi: {n_twin} satir", flush=True)

    elapsed = time.monotonic() - t0
    print(f"[OK] EQUORA PostgreSQL bootstrap tamamlandi ({elapsed:.2f}s).", flush=True)
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="EQUORA PostgreSQL idempotent bootstrap")
    parser.add_argument(
        "--wait-seconds",
        type=float,
        default=25.0,
        help="PostgreSQL hazir olana kadar maksimum bekleme suresi (sn).",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="PostgreSQL erisilemezse 0 yerine 1 cikis kodu dondur.",
    )
    args = parser.parse_args()
    try:
        return bootstrap_database(
            max_wait_sec=args.wait_seconds,
            strict=args.strict,
        )
    except Exception as exc:  # noqa: BLE001
        print(f"[UYARI] Bootstrap sirasinda hata olustu ({exc}).", file=sys.stderr, flush=True)
        return 1 if args.strict else 0


if __name__ == "__main__":
    raise SystemExit(main())
