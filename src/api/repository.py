"""Faz 3A — PostgreSQL-First + Parquet Fallback Veri Deposu (`src/api/repository.py`).

Girdi:
    - Yerel PostgreSQL `equora_db` (`.env` bağlantısı) veya otomatik yedek olarak
      `data/ml/`, `data/rl/`, `data/inventory/`, `data/digital_twin/`, `reports/`
      Parquet & JSON çıktıları.

Çıktı:
    - FastAPI endpoint'leri için filtrelenmiş risk & RL önerileri, Smart Reorder
      tablosu, kalıcı Human-in-the-Loop yönetici aksiyon kayıtları
      (`manager_action_logs`), Digital Twin ön-hesaplanmış KPI serisi ve tüm
      bilimsel rapor JSON paketi.

Rol:
    - PostgreSQL erişilemezse sunucu çökmeden otomatik olarak yerel Parquet +
      `data/ui/manager_action_logs.json` moduna geçer ve aktif kaynağı
      (`postgres` / `parquet`) şeffafça bildirir. Sıfır Pandas (saf Polars).
"""

from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import polars as pl
import psycopg2
from psycopg2.extras import RealDictCursor, execute_values

from src.api.schemas import (
    BulkApproveRequest,
    ManagerActionRequest,
    SmartReorderApproveRequest,
    StoreInfo,
    STORE_LABELS,
    get_store_label,
)
from src.data_pipeline.db_loader import PostgresConnectionConfig


PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent

CREATE_MANAGER_ACTION_LOGS_SQL = """
CREATE TABLE IF NOT EXISTS manager_action_logs (
    action_log_id           BIGSERIAL PRIMARY KEY,
    entity_type             VARCHAR(24) NOT NULL,
    entity_key              VARCHAR(128) NOT NULL,
    action_type             VARCHAR(32) NOT NULL,
    applied_discount_rate   NUMERIC(5, 4),
    note                    TEXT,
    acted_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_manager_action_entity
    ON manager_action_logs (entity_type, entity_key, acted_at DESC);
"""


class EquoraDataRepository:
    """PostgreSQL-First + otomatik Parquet fallback veri erişim sınıfı."""

    def __init__(self, project_root: Path = PROJECT_ROOT) -> None:
        self.root = Path(project_root)
        self.env_path = self.root / ".env"
        self.ui_dir = self.root / "data" / "ui"
        self.ui_dir.mkdir(parents=True, exist_ok=True)
        self.local_actions_path = self.ui_dir / "manager_action_logs.json"

        self._lock = threading.Lock()
        self._db_cfg = PostgresConnectionConfig.from_env(self.env_path)
        self.data_source: str = "parquet"
        self._probe_postgres()

    # -------------------------------------------------------------------------
    # PostgreSQL Bağlantı Kontrolü ve Otomatik Tablo Hazırlığı
    # -------------------------------------------------------------------------
    def _connect(self) -> psycopg2.extensions.connection:
        return psycopg2.connect(connect_timeout=2, **self._db_cfg.as_kwargs())

    def _probe_postgres(self) -> bool:
        """PostgreSQL erişilebilir mi dener; erişilebilirse manager_action_logs tablosunu kurar."""
        try:
            conn = self._connect()
            try:
                with conn:
                    with conn.cursor() as cur:
                        cur.execute("SELECT 1;")
                        cur.execute(CREATE_MANAGER_ACTION_LOGS_SQL)
                self.data_source = "postgres"
                return True
            finally:
                conn.close()
        except Exception:
            self.data_source = "parquet"
            return False

    # -------------------------------------------------------------------------
    # Yardımcı: Human-in-the-Loop Aksiyon Geçmişi Okuma / Yazma
    # -------------------------------------------------------------------------
    def _load_latest_actions(self, entity_type: str) -> dict[str, dict[str, Any]]:
        """Her entity_key için en son yönetici aksiyonunu döndürür (PG veya yerel JSON)."""
        if self.data_source == "postgres":
            try:
                conn = self._connect()
                try:
                    with conn.cursor(cursor_factory=RealDictCursor) as cur:
                        cur.execute(
                            """
                            SELECT DISTINCT ON (entity_key)
                                entity_key, action_type, applied_discount_rate, note, acted_at
                            FROM manager_action_logs
                            WHERE entity_type = %s
                            ORDER BY entity_key, acted_at DESC, action_log_id DESC;
                            """,
                            (entity_type,),
                        )
                        rows = cur.fetchall()
                    return {
                        str(r["entity_key"]): {
                            "action_type": str(r["action_type"]),
                            "applied_discount_rate": (
                                float(r["applied_discount_rate"])
                                if r["applied_discount_rate"] is not None
                                else None
                            ),
                            "note": r["note"],
                            "acted_at": r["acted_at"].isoformat() if r["acted_at"] else None,
                        }
                        for r in rows
                    }
                finally:
                    conn.close()
            except Exception:
                self.data_source = "parquet"

        # Yerel JSON fallback
        with self._lock:
            if not self.local_actions_path.exists():
                return {}
            try:
                raw = json.loads(self.local_actions_path.read_text(encoding="utf-8"))
            except Exception:
                return {}
            latest: dict[str, dict[str, Any]] = {}
            for entry in raw:
                if entry.get("entity_type") == entity_type:
                    latest[str(entry["entity_key"])] = {
                        "action_type": str(entry["action_type"]),
                        "applied_discount_rate": entry.get("applied_discount_rate"),
                        "note": entry.get("note"),
                        "acted_at": entry.get("acted_at"),
                    }
            return latest

    def _append_actions(self, entries: list[dict[str, Any]]) -> None:
        """Yönetici aksiyonlarını kalıcı olarak PostgreSQL'e (veya yerel JSON'a) yazar."""
        if not entries:
            return
        if self.data_source == "postgres":
            try:
                conn = self._connect()
                try:
                    with conn:
                        with conn.cursor() as cur:
                            cur.execute(CREATE_MANAGER_ACTION_LOGS_SQL)
                            tuples = [
                                (
                                    e["entity_type"],
                                    e["entity_key"],
                                    e["action_type"],
                                    e["applied_discount_rate"],
                                    e.get("note"),
                                    e["acted_at"],
                                )
                                for e in entries
                            ]
                            execute_values(
                                cur,
                                """
                                INSERT INTO manager_action_logs (
                                    entity_type, entity_key, action_type,
                                    applied_discount_rate, note, acted_at
                                )
                                VALUES %s;
                                """,
                                tuples,
                            )
                    return
                finally:
                    conn.close()
            except Exception:
                self.data_source = "parquet"

        with self._lock:
            existing: list[dict[str, Any]] = []
            if self.local_actions_path.exists():
                try:
                    existing = json.loads(self.local_actions_path.read_text(encoding="utf-8"))
                except Exception:
                    existing = []
            existing.extend(entries)
            self.local_actions_path.write_text(
                json.dumps(existing, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )

    @staticmethod
    def _parse_json_field(val: Any, default: Any) -> Any:
        if val is None:
            return default
        if isinstance(val, (dict, list)):
            return val
        if isinstance(val, str):
            try:
                return json.loads(val)
            except Exception:
                return default
        return default

    @staticmethod
    def _map_batch_status(action_type: str | None) -> str:
        if action_type == "APPLY_DISCOUNT":
            return "APPROVED"
        if action_type == "SEND_TO_DONATION":
            return "DONATED"
        if action_type == "OVERRIDE_DISCOUNT":
            return "OVERRIDDEN"
        return "PENDING"

    # -------------------------------------------------------------------------
    # 1) Risk & RL Dinamik İndirim Önerileri (Ekran 1)
    # -------------------------------------------------------------------------
    def _fetch_raw_risk_rows(self) -> list[dict[str, Any]]:
        if self.data_source == "postgres":
            try:
                conn = self._connect()
                try:
                    with conn.cursor(cursor_factory=RealDictCursor) as cur:
                        cur.execute(
                            """
                            SELECT
                                r.batch_id,
                                r.store_id,
                                r.product_id,
                                COALESCE(NULLIF(r.product_name, ''), p.product_name) AS product_name,
                                COALESCE(NULLIF(r.category, ''), p.category) AS category,
                                r.snapshot_date,
                                r.expiry_date,
                                r.days_to_expiry,
                                r.remaining_qty,
                                r.unit_price::DOUBLE PRECISION AS unit_price,
                                r.waste_probability::DOUBLE PRECISION AS waste_probability,
                                COALESCE(m.expected_waste_qty::DOUBLE PRECISION, 0.0) AS expected_waste_qty,
                                COALESCE(m.estimated_co2_kg::DOUBLE PRECISION, 0.0) AS estimated_co2_kg,
                                r.recommended_action,
                                r.recommended_discount_rate::DOUBLE PRECISION AS recommended_discount_rate,
                                r.expected_demand_lift::DOUBLE PRECISION AS expected_demand_lift,
                                r.expected_sales_qty::DOUBLE PRECISION AS expected_sales_qty,
                                r.expected_residual_qty::DOUBLE PRECISION AS expected_residual_qty,
                                r.expected_revenue_tl::DOUBLE PRECISION AS expected_revenue_tl,
                                r.expected_commission_tl::DOUBLE PRECISION AS expected_commission_tl,
                                r.expected_prevented_co2_kg::DOUBLE PRECISION AS expected_prevented_co2_kg,
                                COALESCE(r.handoff_channel, 'NONE') AS handoff_channel,
                                r.shap_top_reasons_json,
                                r.counterfactual_summary_json,
                                COALESCE(r.decision_explanation_tr, '') AS decision_explanation_tr
                            FROM rl_discount_recommendations r
                            JOIN products p ON p.product_id = r.product_id
                            LEFT JOIN ml_waste_predictions m
                                ON m.batch_id = r.batch_id AND m.snapshot_date = r.snapshot_date
                            WHERE r.snapshot_date = (SELECT MAX(snapshot_date) FROM rl_discount_recommendations)
                            ORDER BY r.waste_probability DESC, r.days_to_expiry ASC;
                            """
                        )
                        return [dict(r) for r in cur.fetchall()]
                finally:
                    conn.close()
            except Exception:
                self.data_source = "parquet"

        # Parquet fallback (saf Polars)
        rl_df = pl.read_parquet(self.root / "data" / "rl" / "live_discount_recommendations.parquet")
        ml_df = pl.read_parquet(self.root / "data" / "ml" / "live_predictions.parquet").select(
            ["batch_id", "expected_waste_qty", "estimated_co2_kg"]
        )
        merged = (
            rl_df.join(ml_df, on="batch_id", how="left")
            .with_columns(
                pl.col("expected_waste_qty").fill_null(0.0),
                pl.col("estimated_co2_kg").fill_null(0.0),
            )
            .sort(["waste_probability", "days_to_expiry"], descending=[True, False])
        )
        return merged.to_dicts()

    def get_risk_recommendations(
        self,
        store_id: int | None = None,
        category: str | None = None,
        action: str | None = None,
        min_risk: float = 0.0,
        search: str | None = None,
    ) -> dict[str, Any]:
        raw_rows = self._fetch_raw_risk_rows()
        latest_actions = self._load_latest_actions("DISCOUNT_BATCH")

        all_categories = sorted({str(r["category"]) for r in raw_rows})
        snapshot_date = str(raw_rows[0]["snapshot_date"]) if raw_rows else None

        # Önce mağaza filtresi KPI'lar için uygulanır (üst header'daki şube seçimine duyarlı)
        scoped_rows = [
            r for r in raw_rows if (store_id is None or int(r["store_id"]) == int(store_id))
        ]

        enriched: list[dict[str, Any]] = []
        for r in scoped_rows:
            bid = str(r["batch_id"])
            act_log = latest_actions.get(bid)
            status = self._map_batch_status(act_log["action_type"] if act_log else None)
            applied_disc = act_log["applied_discount_rate"] if act_log else None
            if status == "APPROVED" and applied_disc is None:
                applied_disc = float(r["recommended_discount_rate"])

            item = {
                "batch_id": bid,
                "store_id": int(r["store_id"]),
                "store_label": get_store_label(int(r["store_id"])),
                "product_id": int(r["product_id"]),
                "product_name": str(r["product_name"]),
                "category": str(r["category"]),
                "snapshot_date": str(r["snapshot_date"]),
                "expiry_date": str(r["expiry_date"]),
                "days_to_expiry": int(r["days_to_expiry"]),
                "remaining_qty": int(r["remaining_qty"]),
                "unit_price": round(float(r["unit_price"]), 2),
                "waste_probability": round(float(r["waste_probability"]), 4),
                "expected_waste_qty": round(float(r["expected_waste_qty"]), 2),
                "estimated_co2_kg": round(float(r["estimated_co2_kg"]), 3),
                "recommended_action": str(r["recommended_action"]),
                "recommended_discount_rate": round(float(r["recommended_discount_rate"]), 4),
                "expected_demand_lift": round(float(r["expected_demand_lift"]), 4),
                "expected_sales_qty": round(float(r["expected_sales_qty"]), 2),
                "expected_residual_qty": round(float(r["expected_residual_qty"]), 2),
                "expected_revenue_tl": round(float(r["expected_revenue_tl"]), 2),
                "expected_commission_tl": round(float(r["expected_commission_tl"]), 2),
                "expected_prevented_co2_kg": round(float(r["expected_prevented_co2_kg"]), 3),
                "handoff_channel": str(r["handoff_channel"]),
                "shap_top_reasons": self._parse_json_field(r.get("shap_top_reasons_json"), []),
                "counterfactual_summary": self._parse_json_field(
                    r.get("counterfactual_summary_json"), {}
                ),
                "decision_explanation_tr": str(r.get("decision_explanation_tr") or ""),
                "manager_status": status,
                "applied_discount_rate": applied_disc,
                "manager_note": act_log["note"] if act_log else None,
                "acted_at": act_log["acted_at"] if act_log else None,
            }
            enriched.append(item)

        # Şube kapsamındaki KPI özetleri
        at_risk = [x for x in enriched if x["recommended_action"] != "HOLD"]
        disc_cands = [x for x in enriched if x["recommended_discount_rate"] > 0]
        donation_ready = [
            x
            for x in enriched
            if x["handoff_channel"] in ("SOCIAL_AID", "URGENT_BULK")
            or x["manager_status"] == "DONATED"
        ]
        kpis = {
            "total_active_batches": len(enriched),
            "at_risk_count": len(at_risk),
            "discount_candidate_count": len(disc_cands),
            "rescueable_value_tl": round(
                sum(x["expected_waste_qty"] * x["unit_price"] for x in at_risk), 2
            ),
            "preventable_co2_kg": round(
                sum(x["estimated_co2_kg"] for x in at_risk), 2
            ),
            "donation_ready_units": round(
                sum(x["expected_residual_qty"] for x in donation_ready), 1
            ),
            "donation_ready_batches": len(donation_ready),
            "expected_commission_tl": round(
                sum(x["expected_commission_tl"] for x in disc_cands), 2
            ),
            "approved_count": sum(1 for x in enriched if x["manager_status"] != "PENDING"),
        }

        # Liste filtreleri (kategori, aksiyon, min_risk, arama)
        filtered = enriched
        if category and category != "ALL":
            filtered = [x for x in filtered if x["category"] == category]
        if action and action != "ALL":
            if action == "DISCOUNT_ACTIVE":
                filtered = [x for x in filtered if x["recommended_discount_rate"] > 0]
            else:
                filtered = [x for x in filtered if x["recommended_action"] == action]
        if min_risk > 0:
            filtered = [x for x in filtered if x["waste_probability"] >= min_risk]
        if search and search.strip():
            q = search.strip().lower()
            filtered = [
                x
                for x in filtered
                if q in x["product_name"].lower()
                or q in x["category"].lower()
                or q in x["batch_id"].lower()
            ]

        return {
            "data_source": self.data_source,
            "snapshot_date": snapshot_date,
            "kpis": kpis,
            "categories": all_categories,
            "items": filtered,
            "donation_preview_summary": self.get_donation_preview_summary(store_id=store_id),
        }

    def record_batch_action(self, req: ManagerActionRequest) -> dict[str, Any]:
        """Tekil parti üzerinde yönetici kararını kalıcı kaydeder."""
        now_iso = datetime.now(timezone.utc).isoformat()
        applied_rate: float | None = None

        if req.action_type == "APPLY_DISCOUNT":
            # Mevcut RL önerilen oranını bul
            rows = self._fetch_raw_risk_rows()
            match = next((r for r in rows if str(r["batch_id"]) == req.batch_id), None)
            applied_rate = (
                float(match["recommended_discount_rate"])
                if match is not None and float(match["recommended_discount_rate"]) > 0
                else 0.20
            )
        elif req.action_type == "OVERRIDE_DISCOUNT":
            applied_rate = float(req.override_discount_rate or 0.10)
        elif req.action_type == "SEND_TO_DONATION":
            applied_rate = 0.0
        else:
            applied_rate = None

        self._append_actions(
            [
                {
                    "entity_type": "DISCOUNT_BATCH",
                    "entity_key": req.batch_id,
                    "action_type": req.action_type,
                    "applied_discount_rate": applied_rate,
                    "note": req.note,
                    "acted_at": now_iso,
                }
            ]
        )
        return {
            "ok": True,
            "batch_id": req.batch_id,
            "manager_status": self._map_batch_status(req.action_type),
            "applied_discount_rate": applied_rate,
            "acted_at": now_iso,
            "data_source": self.data_source,
        }

    def bulk_approve_discounts(self, req: BulkApproveRequest) -> dict[str, Any]:
        """Bekleyen RL indirim önerilerini toplu onaylar."""
        data = self.get_risk_recommendations(
            store_id=req.store_id,
            category=req.category,
        )
        items = data["items"]
        target_ids = set(req.batch_ids) if req.batch_ids else None
        now_iso = datetime.now(timezone.utc).isoformat()

        entries: list[dict[str, Any]] = []
        approved_ids: list[str] = []
        for item in items:
            if target_ids is not None and item["batch_id"] not in target_ids:
                continue
            if item["recommended_discount_rate"] > 0 and item["manager_status"] == "PENDING":
                approved_ids.append(item["batch_id"])
                entries.append(
                    {
                        "entity_type": "DISCOUNT_BATCH",
                        "entity_key": item["batch_id"],
                        "action_type": "APPLY_DISCOUNT",
                        "applied_discount_rate": item["recommended_discount_rate"],
                        "note": req.note,
                        "acted_at": now_iso,
                    }
                )

        self._append_actions(entries)
        return {
            "ok": True,
            "approved_count": len(approved_ids),
            "batch_ids": approved_ids,
            "data_source": self.data_source,
        }

    # -------------------------------------------------------------------------
    # 2) Akıllı Yeniden Sipariş (Ekran 2)
    # -------------------------------------------------------------------------
    def _fetch_raw_smart_reorder_rows(self) -> list[dict[str, Any]]:
        if self.data_source == "postgres":
            try:
                conn = self._connect()
                try:
                    with conn.cursor(cursor_factory=RealDictCursor) as cur:
                        cur.execute(
                            """
                            SELECT
                                s.as_of_date,
                                s.store_id,
                                s.product_id,
                                p.product_name,
                                s.category,
                                p.unit_price::DOUBLE PRECISION AS unit_price,
                                p.shelf_life_days,
                                s.current_avg_order_qty::DOUBLE PRECISION AS current_avg_order_qty,
                                s.recommended_order_qty,
                                s.recommended_reorder_point,
                                s.qty_change_pct::DOUBLE PRECISION AS qty_change_pct,
                                s.historical_waste_rate::DOUBLE PRECISION AS historical_waste_rate,
                                s.stockout_day_rate::DOUBLE PRECISION AS stockout_day_rate,
                                s.critical_fractile::DOUBLE PRECISION AS critical_fractile,
                                s.expected_monthly_waste_saved::DOUBLE PRECISION AS expected_monthly_waste_saved,
                                s.expected_monthly_savings_tl::DOUBLE PRECISION AS expected_monthly_savings_tl,
                                s.expected_monthly_co2_saved_kg::DOUBLE PRECISION AS expected_monthly_co2_saved_kg,
                                s.recommendation_reason_tr
                            FROM smart_reorder_recommendations s
                            JOIN products p ON p.product_id = s.product_id
                            WHERE s.as_of_date = (SELECT MAX(as_of_date) FROM smart_reorder_recommendations)
                            ORDER BY s.expected_monthly_savings_tl DESC, s.store_id, s.product_id;
                            """
                        )
                        return [dict(r) for r in cur.fetchall()]
                finally:
                    conn.close()
            except Exception:
                self.data_source = "parquet"

        sr_df = pl.read_parquet(
            self.root / "data" / "inventory" / "smart_reorder_recommendations.parquet"
        )
        prod_df = pl.read_parquet(self.root / "data" / "processed" / "products.parquet").select(
            ["product_id", "unit_price", "shelf_life_days"]
        )
        merged = sr_df.join(prod_df, on="product_id", how="left").sort(
            ["expected_monthly_savings_tl", "store_id", "product_id"],
            descending=[True, False, False],
        )
        return merged.to_dicts()

    def get_smart_reorder(
        self,
        store_id: int | None = None,
        category: str | None = None,
        search: str | None = None,
    ) -> dict[str, Any]:
        raw_rows = self._fetch_raw_smart_reorder_rows()
        latest_actions = self._load_latest_actions("SMART_REORDER")
        all_categories = sorted({str(r["category"]) for r in raw_rows})
        as_of = str(raw_rows[0]["as_of_date"]) if raw_rows else None

        scoped = [
            r for r in raw_rows if (store_id is None or int(r["store_id"]) == int(store_id))
        ]

        items: list[dict[str, Any]] = []
        for r in scoped:
            ekey = f"{int(r['store_id'])}:{int(r['product_id'])}"
            act = latest_actions.get(ekey)
            status = "APPROVED" if (act and act["action_type"] == "APPROVE_REORDER") else "PENDING"
            items.append(
                {
                    "entity_key": ekey,
                    "as_of_date": str(r["as_of_date"]),
                    "store_id": int(r["store_id"]),
                    "store_label": get_store_label(int(r["store_id"])),
                    "product_id": int(r["product_id"]),
                    "product_name": str(r["product_name"]),
                    "category": str(r["category"]),
                    "unit_price": round(float(r["unit_price"]), 2),
                    "shelf_life_days": int(r["shelf_life_days"]),
                    "current_avg_order_qty": round(float(r["current_avg_order_qty"]), 2),
                    "recommended_order_qty": int(r["recommended_order_qty"]),
                    "recommended_reorder_point": int(r["recommended_reorder_point"]),
                    "qty_change_pct": round(float(r["qty_change_pct"]), 2),
                    "historical_waste_rate": round(float(r["historical_waste_rate"]), 4),
                    "stockout_day_rate": round(float(r["stockout_day_rate"]), 4),
                    "critical_fractile": round(float(r["critical_fractile"]), 4),
                    "expected_monthly_waste_saved": round(float(r["expected_monthly_waste_saved"]), 2),
                    "expected_monthly_savings_tl": round(float(r["expected_monthly_savings_tl"]), 2),
                    "expected_monthly_co2_saved_kg": round(float(r["expected_monthly_co2_saved_kg"]), 3),
                    "recommendation_reason_tr": str(r["recommendation_reason_tr"]),
                    "manager_status": status,
                    "acted_at": act["acted_at"] if (act and status == "APPROVED") else None,
                }
            )

        # Kategori grafiği özeti (şube kapsamında)
        cat_buckets: dict[str, list[dict[str, Any]]] = {}
        for x in items:
            cat_buckets.setdefault(x["category"], []).append(x)
        cat_summary = sorted(
            [
                {
                    "category": cat,
                    "sku_store_pairs": len(grp),
                    "avg_current_order": round(
                        sum(g["current_avg_order_qty"] for g in grp) / len(grp), 2
                    ),
                    "avg_recommended_order": round(
                        sum(g["recommended_order_qty"] for g in grp) / len(grp), 2
                    ),
                    "avg_qty_change_pct": round(
                        sum(g["qty_change_pct"] for g in grp) / len(grp), 2
                    ),
                    "monthly_waste_saved": round(
                        sum(g["expected_monthly_waste_saved"] for g in grp), 1
                    ),
                    "monthly_savings_tl": round(
                        sum(g["expected_monthly_savings_tl"] for g in grp), 2
                    ),
                    "monthly_co2_saved_kg": round(
                        sum(g["expected_monthly_co2_saved_kg"] for g in grp), 2
                    ),
                }
                for cat, grp in cat_buckets.items()
            ],
            key=lambda c: c["monthly_savings_tl"],
            reverse=True,
        )

        kpis = {
            "total_pairs": len(items),
            "avg_qty_change_pct": round(
                sum(x["qty_change_pct"] for x in items) / max(len(items), 1), 2
            ),
            "total_monthly_waste_saved": round(
                sum(x["expected_monthly_waste_saved"] for x in items), 1
            ),
            "total_monthly_savings_tl": round(
                sum(x["expected_monthly_savings_tl"] for x in items), 2
            ),
            "total_monthly_co2_saved_kg": round(
                sum(x["expected_monthly_co2_saved_kg"] for x in items), 2
            ),
            "approved_count": sum(1 for x in items if x["manager_status"] == "APPROVED"),
        }

        filtered = items
        if category and category != "ALL":
            filtered = [x for x in filtered if x["category"] == category]
        if search and search.strip():
            q = search.strip().lower()
            filtered = [
                x
                for x in filtered
                if q in x["product_name"].lower() or q in x["category"].lower()
            ]

        return {
            "data_source": self.data_source,
            "as_of_date": as_of,
            "kpis": kpis,
            "categories": all_categories,
            "category_summary": cat_summary,
            "items": filtered,
        }

    def approve_smart_reorder(self, req: SmartReorderApproveRequest) -> dict[str, Any]:
        """Tekil, kategorik veya toplu sipariş planını onaylar / geri alır."""
        now_iso = datetime.now(timezone.utc).isoformat()
        action_type = "RESET" if req.reset else "APPROVE_REORDER"

        if req.entity_keys:
            keys = list(req.entity_keys)
        else:
            data = self.get_smart_reorder(store_id=req.store_id, category=req.category)
            keys = [x["entity_key"] for x in data["items"]]

        entries = [
            {
                "entity_type": "SMART_REORDER",
                "entity_key": k,
                "action_type": action_type,
                "applied_discount_rate": None,
                "note": req.note,
                "acted_at": now_iso,
            }
            for k in keys
        ]
        self._append_actions(entries)
        return {
            "ok": True,
            "affected_count": len(keys),
            "status": "PENDING" if req.reset else "APPROVED",
            "data_source": self.data_source,
        }

    # -------------------------------------------------------------------------
    # 3) Ön-Hesaplanmış 60 Günlük Digital Twin KPI & Raporları (Ekran 3)
    # -------------------------------------------------------------------------
    def get_precomputed_twin_kpis(self) -> dict[str, Any]:
        report_path = self.root / "reports" / "phase2_digital_twin" / "digital_twin_report.json"
        report = json.loads(report_path.read_text(encoding="utf-8"))

        daily_rows: list[dict[str, Any]] = []
        if self.data_source == "postgres":
            try:
                conn = self._connect()
                try:
                    with conn.cursor(cursor_factory=RealDictCursor) as cur:
                        cur.execute(
                            """
                            SELECT
                                scenario, day_idx, sim_date,
                                gross_revenue_tl::DOUBLE PRECISION AS gross_revenue_tl,
                                market_net_revenue_tl::DOUBLE PRECISION AS market_net_revenue_tl,
                                equora_commission_tl::DOUBLE PRECISION AS equora_commission_tl,
                                cogs_tl::DOUBLE PRECISION AS cogs_tl,
                                waste_units,
                                waste_tl::DOUBLE PRECISION AS waste_tl,
                                waste_co2_kg::DOUBLE PRECISION AS waste_co2_kg,
                                sold_units, lost_sales_units,
                                lost_sales_tl::DOUBLE PRECISION AS lost_sales_tl,
                                stockout_sku_count, total_sku_stores,
                                stockout_rate::DOUBLE PRECISION AS stockout_rate,
                                discounted_batches,
                                avg_discount_pct::DOUBLE PRECISION AS avg_discount_pct,
                                social_aid_ready_pool_units,
                                net_profit_tl::DOUBLE PRECISION AS net_profit_tl,
                                social_economic_value_tl::DOUBLE PRECISION AS social_economic_value_tl
                            FROM digital_twin_daily_kpis
                            WHERE run_tag = %s
                            ORDER BY day_idx ASC, scenario ASC;
                            """,
                            (report.get("run_tag", "twin_60d_seed101"),),
                        )
                        daily_rows = [
                            {**dict(r), "sim_date": str(r["sim_date"])}
                            for r in cur.fetchall()
                        ]
                finally:
                    conn.close()
            except Exception:
                self.data_source = "parquet"

        if not daily_rows:
            kpis_df = pl.read_parquet(
                self.root / "data" / "digital_twin" / "daily_kpis.parquet"
            ).sort(["day_idx", "scenario"])
            daily_rows = [
                {**r, "sim_date": str(r["sim_date"])}
                for r in kpis_df.iter_rows(named=True)
            ]

        return {
            "data_source": self.data_source,
            "report": report,
            "daily_rows": daily_rows,
        }

    # -------------------------------------------------------------------------
    # 4) Bilimsel & ESG Rapor Paketi (Ekran 4)
    # -------------------------------------------------------------------------
    def _read_json(self, rel_path: str) -> dict[str, Any]:
        path = self.root / rel_path
        if not path.exists():
            return {}
        return json.loads(path.read_text(encoding="utf-8"))

    def get_scientific_reports(self) -> dict[str, Any]:
        return {
            "data_source": self.data_source,
            "phase1_eval": self._read_json("reports/phase1_eval/evaluation_report.json"),
            "shap_global_summary": self._read_json("reports/phase1_eval/shap_global_summary.json"),
            "phase2a_rl_eval": self._read_json("reports/phase2a_rl_eval/rl_evaluation_report.json"),
            "smart_reorder_report": self._read_json(
                "reports/phase2_smart_reorder/smart_reorder_report.json"
            ),
            "digital_twin_report": self._read_json(
                "reports/phase2_digital_twin/digital_twin_report.json"
            ),
        }

    # -------------------------------------------------------------------------
    # 5) Sağlık & Genel Özet (/api/health)
    # -------------------------------------------------------------------------
    def get_health_snapshot(self, twin_mode: str) -> dict[str, Any]:
        risk_rows = self._fetch_raw_risk_rows()
        sr_rows = self._fetch_raw_smart_reorder_rows()
        snapshot_date = str(risk_rows[0]["snapshot_date"]) if risk_rows else None
        stores = [
            StoreInfo(store_id=sid, label=label).model_dump()
            for sid, label in sorted(STORE_LABELS.items())
        ]
        return {
            "status": "ok",
            "data_source": self.data_source,
            "snapshot_date": snapshot_date,
            "stores": stores,
            "active_batches": len(risk_rows),
            "smart_reorder_pairs": len(sr_rows),
            "twin_mode": twin_mode,
        }

    # -------------------------------------------------------------------------
    # 6) Faz 2B: Coğrafi Yardım Kuruluşu & Gıda Bankası Eşleştirme
    # -------------------------------------------------------------------------
    def _load_donation_allocations(self) -> list[dict[str, Any]]:
        """Aktif bağış eşleştirmelerini PostgreSQL'den (veya Parquet yedeğinden) okur."""
        if self.data_source == "postgres":
            try:
                conn = self._connect()
                try:
                    with conn.cursor(cursor_factory=RealDictCursor) as cur:
                        cur.execute(
                            """
                            SELECT
                                snapshot_date::TEXT AS snapshot_date,
                                batch_id, store_id, store_name,
                                product_id, product_name, category,
                                days_to_expiry, allocated_qty,
                                estimated_kg::DOUBLE PRECISION AS estimated_kg,
                                estimated_meals::DOUBLE PRECISION AS estimated_meals,
                                prevented_co2_kg::DOUBLE PRECISION AS prevented_co2_kg,
                                requires_cold_chain,
                                org_id, org_name, org_type, org_district,
                                distance_km::DOUBLE PRECISION AS distance_km,
                                eta_minutes, pickup_window,
                                match_score::DOUBLE PRECISION AS match_score,
                                match_reason_tr, pickup_code, status,
                                confirmed_at
                            FROM donation_allocations
                            ORDER BY days_to_expiry ASC, allocated_qty DESC;
                            """
                        )
                        rows = cur.fetchall()
                    if rows:
                        return [
                            {
                                **dict(r),
                                "confirmed_at": (
                                    r["confirmed_at"].isoformat() if r["confirmed_at"] else None
                                ),
                            }
                            for r in rows
                        ]
                finally:
                    conn.close()
            except Exception:
                pass

        parquet_path = self.root / "data" / "donations" / "allocations.parquet"
        if not parquet_path.exists():
            from src.donation_matching.config import DonationMatchingConfig
            from src.donation_matching.matcher import FairDonationMatcher

            cfg = DonationMatchingConfig(USE_POSTGRES=self.data_source == "postgres")
            FairDonationMatcher(cfg).run()

        if not parquet_path.exists():
            return []

        df = pl.read_parquet(parquet_path)
        return [
            {
                **r,
                "snapshot_date": str(r["snapshot_date"]),
                "confirmed_at": str(r["confirmed_at"]) if r.get("confirmed_at") else None,
            }
            for r in df.iter_rows(named=True)
        ]

    def get_donation_preview_summary(self, store_id: int | None = None) -> dict[str, Any]:
        """Ekran 1 sağ koyu yeşil kart için en yüksek hacimli eşleşen kurum özetini döndürür."""
        allocs = self._load_donation_allocations()
        if store_id is not None:
            allocs = [a for a in allocs if int(a["store_id"]) == int(store_id)]

        if not allocs:
            return {
                "matched_org_count": 0,
                "confirmed_org_count": 0,
                "top_org_name": None,
                "top_org_district": None,
                "top_org_distance_km": None,
                "top_org_pickup_window": None,
                "total_matched_units": 0,
            }

        by_org: dict[str, dict[str, Any]] = {}
        for a in allocs:
            oid = str(a["org_id"])
            entry = by_org.setdefault(
                oid,
                {
                    "org_name": str(a["org_name"]),
                    "district": str(a["org_district"]),
                    "pickup_window": str(a["pickup_window"]),
                    "units": 0,
                    "dists": [],
                    "confirmed": True,
                },
            )
            entry["units"] += int(a["allocated_qty"])
            entry["dists"].append(float(a["distance_km"]))
            if str(a["status"]) != "CONFIRMED":
                entry["confirmed"] = False

        ranked = sorted(by_org.values(), key=lambda x: (-x["units"], sum(x["dists"]) / len(x["dists"])))
        top = ranked[0]
        return {
            "matched_org_count": len(by_org),
            "confirmed_org_count": sum(1 for v in by_org.values() if v["confirmed"]),
            "top_org_name": top["org_name"],
            "top_org_district": top["district"],
            "top_org_distance_km": round(sum(top["dists"]) / len(top["dists"]), 2),
            "top_org_pickup_window": top["pickup_window"],
            "total_matched_units": sum(int(a["allocated_qty"]) for a in allocs),
        }

    def get_donations_overview(
        self,
        store_id: int | None = None,
        org_type: str | None = None,
    ) -> dict[str, Any]:
        """Faz 2B harita, kurum kartları, teslimat listesi ve Naive vs EQUORA özetini döndürür."""
        from src.donation_matching.catalog import DonationCatalogManager
        from src.donation_matching.config import DonationMatchingConfig

        cfg = DonationMatchingConfig(USE_POSTGRES=self.data_source == "postgres")
        catalog_mgr = DonationCatalogManager(cfg)
        stores_raw, orgs_raw = catalog_mgr.load_catalog()
        all_allocs = self._load_donation_allocations()
        report = self._read_json("reports/phase2b_matching/matching_report.json")

        filtered_allocs = all_allocs
        if store_id is not None:
            filtered_allocs = [a for a in filtered_allocs if int(a["store_id"]) == int(store_id)]
        if org_type and org_type != "ALL":
            filtered_allocs = [a for a in filtered_allocs if str(a["org_type"]) == org_type]

        # Mağaza özetleri
        store_units: dict[int, int] = {}
        store_batches: dict[int, int] = {}
        for a in filtered_allocs:
            sid = int(a["store_id"])
            store_units[sid] = store_units.get(sid, 0) + int(a["allocated_qty"])
            store_batches[sid] = store_batches.get(sid, 0) + 1

        stores_out = [
            {
                "store_id": int(s["store_id"]),
                "store_name": str(s["store_name"]),
                "district": str(s["district"]),
                "lat": float(s["lat"]),
                "lon": float(s["lon"]),
                "allocated_units": store_units.get(int(s["store_id"]), 0),
                "allocated_batches": store_batches.get(int(s["store_id"]), 0),
            }
            for s in stores_raw
        ]

        # Kurum bazlı birleştirme
        by_org: dict[str, list[dict[str, Any]]] = {}
        for a in filtered_allocs:
            by_org.setdefault(str(a["org_id"]), []).append(a)

        orgs_out: list[dict[str, Any]] = []
        for o in orgs_raw:
            if org_type and org_type != "ALL" and str(o["org_type"]) != org_type:
                continue
            oid = str(o["org_id"])
            items = by_org.get(oid, [])
            alloc_u = sum(int(x["allocated_qty"]) for x in items)
            cap = int(o["daily_capacity_units"])
            avg_d = round(sum(float(x["distance_km"]) for x in items) / len(items), 2) if items else None
            avg_eta = int(round(sum(int(x["eta_minutes"]) for x in items) / len(items))) if items else None
            meals = round(sum(float(x["estimated_meals"]) for x in items), 1)
            co2 = round(sum(float(x["prevented_co2_kg"]) for x in items), 2)
            if not items:
                status = "UNMATCHED"
            elif all(str(x["status"]) == "CONFIRMED" for x in items):
                status = "CONFIRMED"
            else:
                status = "PROPOSED"

            orgs_out.append(
                {
                    "org_id": oid,
                    "org_name": str(o["org_name"]),
                    "org_type": str(o["org_type"]),
                    "district": str(o["district"]),
                    "lat": float(o["lat"]),
                    "lon": float(o["lon"]),
                    "has_cold_chain": bool(o["has_cold_chain"]),
                    "daily_capacity_units": cap,
                    "accepted_categories": list(o["accepted_categories"]),
                    "received_units_7d": int(o["received_units_7d"]),
                    "pickup_window": str(o["pickup_window"]),
                    "contact_label": str(o["contact_label"]),
                    "allocated_units": alloc_u,
                    "allocated_batches": len(items),
                    "utilization_pct": round(100.0 * alloc_u / max(cap, 1), 1),
                    "avg_distance_km": avg_d,
                    "avg_eta_minutes": avg_eta,
                    "estimated_meals": meals,
                    "prevented_co2_kg": co2,
                    "status": status,
                    "primary_pickup_code": str(items[0]["pickup_code"]) if items else None,
                }
            )

        # Eşleşenler üstte, hacme göre azalan sırala
        orgs_out.sort(key=lambda x: (-x["allocated_units"], x["org_name"]))

        eq_m = report.get("equora_metrics", {})
        nv_m = report.get("naive_baseline", {})

        matched_orgs = sum(1 for o in orgs_out if o["allocated_units"] > 0)
        confirmed_orgs = sum(1 for o in orgs_out if o["status"] == "CONFIRMED")
        avg_dist_filtered = (
            round(
                sum(float(a["distance_km"]) for a in filtered_allocs) / len(filtered_allocs), 2
            )
            if filtered_allocs
            else 0.0
        )

        kpis = {
            "matched_batches": len(filtered_allocs),
            "matched_units": sum(int(a["allocated_qty"]) for a in filtered_allocs),
            "estimated_meals": round(sum(float(a["estimated_meals"]) for a in filtered_allocs), 1),
            "avg_distance_km": avg_dist_filtered,
            "prevented_co2_kg": round(sum(float(a["prevented_co2_kg"]) for a in filtered_allocs), 2),
            "matched_orgs": matched_orgs,
            "confirmed_orgs": confirmed_orgs,
            "gini_equora": float(eq_m.get("gini_daily", 0.0)),
            "gini_naive": float(nv_m.get("gini_daily", 0.0)),
            "capacity_violations": int(eq_m.get("capacity_violations", 0)),
            "cold_chain_violations": int(eq_m.get("cold_chain_violations", 0)),
        }

        comparison = {
            "naive_matched_orgs": int(nv_m.get("matched_orgs", 0)),
            "equora_matched_orgs": int(eq_m.get("matched_orgs", matched_orgs)),
            "total_orgs": int(eq_m.get("total_orgs", len(orgs_raw))),
            "naive_gini_daily": float(nv_m.get("gini_daily", 0.0)),
            "equora_gini_daily": float(eq_m.get("gini_daily", 0.0)),
            "naive_gini_cum7d": float(nv_m.get("gini_cumulative_7d", 0.0)),
            "equora_gini_cum7d": float(eq_m.get("gini_cumulative_7d", 0.0)),
            "naive_capacity_violations": int(nv_m.get("capacity_violations", 0)),
            "naive_capacity_excess_units": int(nv_m.get("capacity_excess_units", 0)),
            "equora_capacity_violations": int(eq_m.get("capacity_violations", 0)),
            "equora_cold_chain_violations": int(eq_m.get("cold_chain_violations", 0)),
            "equora_distance_violations": int(eq_m.get("distance_violations", 0)),
            "naive_avg_distance_km": float(nv_m.get("avg_distance_km", 0.0)),
            "equora_avg_distance_km": float(eq_m.get("avg_distance_km", avg_dist_filtered)),
        }

        snap_date = (
            str(filtered_allocs[0]["snapshot_date"])
            if filtered_allocs
            else report.get("snapshot_date")
        )
        return {
            "data_source": self.data_source,
            "snapshot_date": snap_date,
            "weights": report.get(
                "weights", {"w_distance": 0.45, "w_equity": 0.35, "w_urgency": 0.20}
            ),
            "kpis": kpis,
            "comparison": comparison,
            "stores": stores_out,
            "organizations": orgs_out,
            "allocations": filtered_allocs,
        }

    def run_donation_matching(
        self,
        w_distance: float = 0.45,
        w_equity: float = 0.35,
        w_urgency: float = 0.20,
        preserve_confirmations: bool = True,
    ) -> dict[str, Any]:
        """FairDonationMatcher'ı güncel havuz ve ağırlıklarla yeniden çalıştırır."""
        from src.donation_matching.config import DonationMatchingConfig
        from src.donation_matching.matcher import FairDonationMatcher

        cfg = DonationMatchingConfig(USE_POSTGRES=self.data_source == "postgres")
        FairDonationMatcher(cfg).run(
            w_distance=w_distance,
            w_equity=w_equity,
            w_urgency=w_urgency,
            preserve_confirmations=preserve_confirmations,
        )
        return self.get_donations_overview()

    def confirm_donations(
        self,
        org_id: str | None = None,
        reset: bool = False,
    ) -> dict[str, Any]:
        """Tekil kurumun veya tüm eşleşmelerin teslimat durumunu CONFIRMED/PROPOSED kaydeder."""
        new_status = "PROPOSED" if reset else "CONFIRMED"
        now_iso = None if reset else datetime.now(timezone.utc).isoformat()
        affected_batches = 0
        affected_orgs: set[str] = set()

        # 1) PostgreSQL güncelle
        if self.data_source == "postgres":
            try:
                conn = self._connect()
                try:
                    with conn:
                        with conn.cursor() as cur:
                            if org_id:
                                cur.execute(
                                    """
                                    UPDATE donation_allocations
                                    SET status = %s, confirmed_at = %s
                                    WHERE org_id = %s
                                    RETURNING org_id;
                                    """,
                                    (new_status, now_iso, org_id),
                                )
                            else:
                                cur.execute(
                                    """
                                    UPDATE donation_allocations
                                    SET status = %s, confirmed_at = %s
                                    RETURNING org_id;
                                    """,
                                    (new_status, now_iso),
                                )
                            rows = cur.fetchall()
                            affected_batches = len(rows)
                            affected_orgs = {str(r[0]) for r in rows}
                finally:
                    conn.close()
            except Exception:
                self.data_source = "parquet"

        # 2) Yerel Parquet yedeğini de senkronize et
        parquet_path = self.root / "data" / "donations" / "allocations.parquet"
        if parquet_path.exists():
            with self._lock:
                df = pl.read_parquet(parquet_path)
                if org_id:
                    cond = pl.col("org_id") == org_id
                    if affected_batches == 0:
                        sub = df.filter(cond)
                        affected_batches = sub.height
                        affected_orgs = set(sub["org_id"].unique().to_list())
                    df = df.with_columns(
                        pl.when(cond).then(pl.lit(new_status)).otherwise(pl.col("status")).alias("status"),
                        pl.when(cond)
                        .then(pl.lit(now_iso, dtype=pl.String))
                        .otherwise(pl.col("confirmed_at").cast(pl.String))
                        .alias("confirmed_at"),
                    )
                else:
                    if affected_batches == 0:
                        affected_batches = df.height
                        affected_orgs = set(df["org_id"].unique().to_list())
                    df = df.with_columns(
                        pl.lit(new_status).alias("status"),
                        pl.lit(now_iso, dtype=pl.String).alias("confirmed_at"),
                    )
                df.write_parquet(parquet_path)

        return {
            "ok": True,
            "affected_batches": int(affected_batches),
            "affected_orgs": sorted(affected_orgs),
            "status": new_status,
            "confirmed_at": now_iso,
            "data_source": self.data_source,
        }
