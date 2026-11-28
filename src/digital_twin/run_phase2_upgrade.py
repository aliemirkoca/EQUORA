"""Faz 2 İleri Seviye Güçlendirme — Uçtan Uca Orkestratör (run_phase2_upgrade.py).

Girdi:
    - Faz 1 çıktıları (`models/hurdle_v1/*`, `data/ml/*`, `data/processed/*`).

Çıktı:
    - (Opsiyonel) Faz 2A.2 RL v2 eğitimi + TreeSHAP/Karşı-olgusal canlı öneriler
      (`rl_discount_recommendations`),
    - Bileşen 3 Smart Reorder (`data/inventory/smart_reorder_recommendations.parquet`,
      PostgreSQL `smart_reorder_recommendations`, `reports/phase2_smart_reorder/*`),
    - Bileşen 4 Kapalı Döngü 60 Günlük Digital Twin & Drift Raporu
      (`data/digital_twin/daily_kpis.parquet`, PostgreSQL `digital_twin_daily_kpis`,
      `reports/phase2_digital_twin/*`).

Çalıştırma:
    python -m src.digital_twin.run_phase2_upgrade --days 60
    python -m src.digital_twin.run_phase2_upgrade --skip-rl-train --days 60
    python -m src.digital_twin.run_phase2_upgrade --days 30 --skip-db-write
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import polars as pl
import psycopg2
from psycopg2.extras import execute_values

from src.data_pipeline.db_loader import PostgresConnectionConfig
from src.digital_twin.config import DigitalTwinConfig
from src.digital_twin.twin_engine import EquoraDigitalTwin
from src.inventory_opt.config import SmartReorderConfig
from src.inventory_opt.smart_reorder import SmartReorderOptimizer
from src.ml_pipeline.config import MLConfig
from src.rl_pricing.config import RLPricingConfig
from src.rl_pricing.run_rl_pipeline import EquoraRLPipeline


CREATE_TWIN_KPIS_TABLE_SQL = """
CREATE TABLE IF NOT EXISTS digital_twin_daily_kpis (
    kpi_id                      BIGSERIAL PRIMARY KEY,
    run_tag                     VARCHAR(48) NOT NULL,
    scenario                    VARCHAR(32) NOT NULL,
    day_idx                     INT NOT NULL,
    sim_date                    DATE NOT NULL,
    gross_revenue_tl            NUMERIC(14, 2) NOT NULL,
    market_net_revenue_tl       NUMERIC(14, 2) NOT NULL,
    equora_commission_tl        NUMERIC(14, 2) NOT NULL,
    cogs_tl                     NUMERIC(14, 2) NOT NULL,
    waste_units                 INT NOT NULL,
    waste_tl                    NUMERIC(14, 2) NOT NULL,
    waste_co2_kg                NUMERIC(12, 3) NOT NULL,
    sold_units                  INT NOT NULL,
    lost_sales_units            INT NOT NULL,
    lost_sales_tl               NUMERIC(14, 2) NOT NULL,
    stockout_sku_count          INT NOT NULL,
    total_sku_stores            INT NOT NULL,
    stockout_rate               NUMERIC(6, 4) NOT NULL,
    discounted_batches          INT NOT NULL,
    avg_discount_pct            NUMERIC(6, 2) NOT NULL,
    social_aid_ready_pool_units INT NOT NULL,
    net_profit_tl               NUMERIC(14, 2) NOT NULL,
    social_economic_value_tl    NUMERIC(14, 2) NOT NULL,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_twin_kpis_run_scen_day
    ON digital_twin_daily_kpis (run_tag, scenario, day_idx);
"""


def _write_twin_kpis_to_postgres(
    kpis_df: pl.DataFrame,
    run_tag: str,
    env_path: Path,
) -> int:
    """Digital Twin günlük KPI serisini PostgreSQL `digital_twin_daily_kpis` tablosuna yazar."""
    if kpis_df.height == 0:
        return 0
    db_cfg = PostgresConnectionConfig.from_env(env_path)
    conn = psycopg2.connect(**db_cfg.as_kwargs())
    now_utc = datetime.now(timezone.utc)
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(CREATE_TWIN_KPIS_TABLE_SQL)
                cur.execute("DELETE FROM digital_twin_daily_kpis WHERE run_tag = %s;", (run_tag,))
                rows = [
                    (
                        run_tag,
                        str(r["scenario"]),
                        int(r["day_idx"]),
                        r["sim_date"],
                        round(float(r["gross_revenue_tl"]), 2),
                        round(float(r["market_net_revenue_tl"]), 2),
                        round(float(r["equora_commission_tl"]), 2),
                        round(float(r["cogs_tl"]), 2),
                        int(r["waste_units"]),
                        round(float(r["waste_tl"]), 2),
                        round(float(r["waste_co2_kg"]), 3),
                        int(r["sold_units"]),
                        int(r["lost_sales_units"]),
                        round(float(r["lost_sales_tl"]), 2),
                        int(r["stockout_sku_count"]),
                        int(r["total_sku_stores"]),
                        round(float(r["stockout_rate"]), 4),
                        int(r["discounted_batches"]),
                        round(float(r["avg_discount_pct"]), 2),
                        int(r["social_aid_ready_pool_units"]),
                        round(float(r["net_profit_tl"]), 2),
                        round(float(r["social_economic_value_tl"]), 2),
                        now_utc,
                    )
                    for r in kpis_df.iter_rows(named=True)
                ]
                execute_values(
                    cur,
                    """
                    INSERT INTO digital_twin_daily_kpis (
                        run_tag,
                        scenario,
                        day_idx,
                        sim_date,
                        gross_revenue_tl,
                        market_net_revenue_tl,
                        equora_commission_tl,
                        cogs_tl,
                        waste_units,
                        waste_tl,
                        waste_co2_kg,
                        sold_units,
                        lost_sales_units,
                        lost_sales_tl,
                        stockout_sku_count,
                        total_sku_stores,
                        stockout_rate,
                        discounted_batches,
                        avg_discount_pct,
                        social_aid_ready_pool_units,
                        net_profit_tl,
                        social_economic_value_tl,
                        created_at
                    )
                    VALUES %s;
                    """,
                    rows,
                )
        return len(rows)
    finally:
        conn.close()


def _render_twin_summary_md(report: dict[str, Any]) -> str:
    """Digital Twin + Haftalık PSI/PR-AUC/WAPE Drift Markdown raporunu üretir."""
    lines: list[str] = [
        "# EQUORA Bileşen 4 — Kapalı Döngü Digital Twin & Drift Raporu",
        "",
        "## 1. Simülasyon Kurulumu",
        f"- **Simülasyon Süresi:** `{report['sim_days']} gün` (`{report['sim_start_date']}` .. `{report['sim_end_date']}`, 3 şube × 84 ürün = 252 raf noktası)",
        f"- **Ortak Rastgele Sayılar (CRN):** Tüm 3 senaryo birebir aynı başlangıç stoğu, hava şokları ve temel talep çekimleriyle koşmuştur.",
        f"- **Negatif Stok Kontrolü:** Toplam ihlal = **`{report['total_negative_stock_count']}`** (`0` ihlal doğrulandı)",
        "",
        "## 2. 60 Günlük 3 Senaryo Karşılaştırması",
        "| Senaryo | Brüt Gelir (TL) | Market Net (TL) | Komisyon (TL) | Net Kâr (TL) | **Sosyal-Eko. (TL)** | Fire (Adet) | Fire Azalışı | Fire CO2 (kg) | Stoksuzluk Oranı | Kayıp Satış |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
    ]
    for s in report["scenario_summaries"]:
        b = "**" if s["scenario"] == "EQUORA_FULL" else ""
        lines.append(
            f"| {b}{s['scenario']}{b} "
            f"| {s['total_gross_revenue_tl']:,.2f} "
            f"| {s['total_market_net_revenue_tl']:,.2f} "
            f"| {s['total_equora_commission_tl']:,.2f} "
            f"| {s['total_net_profit_tl']:,.2f} "
            f"| {b}{s['total_social_economic_value_tl']:,.2f}{b} "
            f"| {s['total_waste_units']:,} "
            f"| {s['waste_reduction_vs_baseline_pct']:+.2f}% "
            f"| {s['total_waste_co2_kg']:,.1f} "
            f"| %{s['avg_stockout_rate_pct']:.2f} "
            f"| {s['total_lost_sales_units']:,} |"
        )

    lines.extend(["", "## 3. Kapalı Döngü Feedback-Loop & Concept Drift Analizi (Haftalık PSI / PR-AUC / WAPE)"])
    for scen, drep in report["drift_reports"].items():
        flag = "EVET (Yeniden Eğitim Önerilir)" if drep["retrain_recommended"] else "HAYIR (Model Kararlı)"
        lines.extend(
            [
                "",
                f"### Senaryo: `{scen}`",
                f"- **Referans Faz 1 PR-AUC (`DTE 2..4`):** `{drep['reference_pr_auc']:.4f}` | "
                f"**Max Haftalık PSI:** `{drep['max_weekly_psi']:.4f}` | "
                f"**Min Haftalık PR-AUC:** `{drep['min_weekly_pr_auc']:.4f}` | "
                f"**Ort. WAPE:** `%{drep['avg_weekly_wape_pct']:.2f}` | "
                f"**Retrain Uyarısı:** **`{flag}`**",
                "",
                "| Hafta | Gün Aralığı | Gözlem | Gerçek Fire % | PSI (`risk_index`) | PSI (`vel_7d`) | PR-AUC | Brier | WAPE (%) | Retrain? |",
                "| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
            ]
        )
        for wk in drep["weekly_metrics"]:
            lines.append(
                f"| H{wk['week']} | {wk['day_range']} | {wk['evaluated_obs']:,} | "
                f"%{wk['actual_waste_rate_pct']:.1f} | {wk['psi_risk_index']:.4f} | "
                f"{wk['psi_vel_7d']:.4f} | {wk['pr_auc']:.4f} | {wk['brier_score']:.4f} | "
                f"%{wk['wape_pct']:.1f} | {'UYARI' if wk['retrain_recommended'] else 'OK'} |"
            )

    lines.append("")
    return "\n".join(lines)


def run_upgrade(
    days: int = 60,
    skip_rl_train: bool = False,
    skip_db_write: bool = False,
    rl_timesteps: int = 350_000,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    write_db = not skip_db_write
    ml_cfg = MLConfig(USE_POSTGRES=write_db)
    rl_cfg = RLPricingConfig(TOTAL_TIMESTEPS=rl_timesteps, USE_POSTGRES=write_db)
    sr_cfg = SmartReorderConfig(USE_POSTGRES=write_db)
    dt_cfg = DigitalTwinConfig(SIM_DAYS=days, USE_POSTGRES=write_db)
    dt_cfg.ensure_directories()

    print("=" * 98)
    print("EQUORA FAZ 2 İLERİ SEVİYE GÜÇLENDİRME — SMART REORDER + 60G DIGITAL TWIN + DRIFT")
    print("=" * 98)

    # 1) Opsiyonel Faz 2A.2 RL v2 + TreeSHAP Canlı Öneri
    rl_out = None
    if not skip_rl_train:
        print("\n[BÖLÜM 1/3] Faz 2A.2 RL Dinamik İndirim + TreeSHAP Canlı Öneri çalıştırılıyor...")
        rl_out = EquoraRLPipeline(
            rl_config=rl_cfg,
            ml_config=ml_cfg,
            train_dqn=True,
            write_to_db=write_db,
        ).run()
    else:
        print("\n[BÖLÜM 1/3] RL eğitimi atlandı (--skip-rl-train); mevcut maskable_ppo.zip kullanılacak.")

    # 2) Bileşen 3 — Akıllı Yeniden Sipariş (Perishable Newsvendor)
    print("\n[BÖLÜM 2/3] Bileşen 3 — Akıllı Yeniden Sipariş (SmartReorderOptimizer) çalışıyor...")
    sr_opt = SmartReorderOptimizer(sr_cfg)
    sr_res = sr_opt.optimize(write_to_postgres=write_db)
    print(
        f"  [OK] {sr_res.total_pairs} (şube×ürün) optimize edildi | Ort. sipariş değişimi: "
        f"{sr_res.avg_qty_change_pct:+.2f}% | Aylık tahmini tasarruf: "
        f"{sr_res.total_expected_monthly_waste_saved:,.1f} adet / "
        f"{sr_res.total_expected_monthly_savings_tl:,.2f} TL / "
        f"{sr_res.total_expected_monthly_co2_saved_kg:,.1f} kg CO2e | "
        f"PG satır: {sr_res.postgres_rows_written}"
    )

    # 3) Bileşen 4 — Kapalı Döngü Digital Twin (3 Senaryo × N Gün) & Drift İzleyici
    print(f"\n[BÖLÜM 3/3] Bileşen 4 — {days} Günlük Kapalı Döngü Digital Twin (3 Senaryo, CRN) çalışıyor...")
    suite, drift_monitor, sim_start = EquoraDigitalTwin.build_scenario_suite(
        twin_config=dt_cfg,
        rl_config=rl_cfg,
        ml_config=ml_cfg,
        smart_reorder_df=sr_res.recommendations_df,
    )

    all_daily_rows: list[dict[str, Any]] = []
    for scen_name in dt_cfg.SCENARIOS:
        t_s = time.perf_counter()
        snaps = suite[scen_name].run_days(days)
        for sp in snaps:
            all_daily_rows.append(sp.to_dict())
        print(f"  [OK] Senaryo tamamlandı: {scen_name:<20} ({days} gün, {time.perf_counter() - t_s:.2f}s)")

    kpis_df = pl.DataFrame(all_daily_rows)
    total_neg = int(kpis_df["negative_stock_count"].sum() or 0)
    assert total_neg == 0, f"Digital Twin negatif stok tespit edildi: {total_neg}"

    kpis_df.write_parquet(dt_cfg.daily_kpis_parquet_path, compression="zstd")
    run_tag = f"twin_{days}d_seed{dt_cfg.SEED}"
    pg_twin_rows = (
        _write_twin_kpis_to_postgres(kpis_df, run_tag=run_tag, env_path=dt_cfg.ENV_PATH)
        if write_db
        else 0
    )

    # 3 Senaryo Toplam Özet & Baseline'a Göre Kıyaslama
    scen_agg = (
        kpis_df.group_by("scenario", maintain_order=True)
        .agg(
            pl.col("gross_revenue_tl").sum().round(2).alias("total_gross_revenue_tl"),
            pl.col("market_net_revenue_tl").sum().round(2).alias("total_market_net_revenue_tl"),
            pl.col("equora_commission_tl").sum().round(2).alias("total_equora_commission_tl"),
            pl.col("cogs_tl").sum().round(2).alias("total_cogs_tl"),
            pl.col("waste_units").sum().alias("total_waste_units"),
            pl.col("waste_tl").sum().round(2).alias("total_waste_tl"),
            pl.col("waste_co2_kg").sum().round(2).alias("total_waste_co2_kg"),
            pl.col("sold_units").sum().alias("total_sold_units"),
            pl.col("lost_sales_units").sum().alias("total_lost_sales_units"),
            pl.col("lost_sales_tl").sum().round(2).alias("total_lost_sales_tl"),
            (pl.col("stockout_rate").mean() * 100.0).round(2).alias("avg_stockout_rate_pct"),
            pl.col("social_aid_ready_pool_units").sum().alias("total_social_aid_pool_units"),
            pl.col("net_profit_tl").sum().round(2).alias("total_net_profit_tl"),
            pl.col("social_economic_value_tl").sum().round(2).alias("total_social_economic_value_tl"),
        )
        .to_dicts()
    )
    base_s = next(x for x in scen_agg if x["scenario"] == "BASELINE_NO_ACTION")
    for s in scen_agg:
        s["waste_reduction_vs_baseline_pct"] = round(
            100.0 * (base_s["total_waste_units"] - s["total_waste_units"])
            / max(base_s["total_waste_units"], 1),
            2,
        )
        s["co2_saved_vs_baseline_kg"] = round(
            base_s["total_waste_co2_kg"] - s["total_waste_co2_kg"], 2
        )
        s["net_profit_lift_vs_baseline_tl"] = round(
            s["total_net_profit_tl"] - base_s["total_net_profit_tl"], 2
        )
        s["social_econ_lift_vs_baseline_tl"] = round(
            s["total_social_economic_value_tl"] - base_s["total_social_economic_value_tl"], 2
        )

    drift_reports = {
        scen: drift_monitor.summarize_scenario(scen, sim_days=days)
        for scen in dt_cfg.SCENARIOS
    }

    sim_end = kpis_df["sim_date"].max()
    report_payload: dict[str, Any] = {
        "run_tag": run_tag,
        "sim_days": days,
        "sim_start_date": str(sim_start),
        "sim_end_date": str(sim_end),
        "total_negative_stock_count": total_neg,
        "postgres_kpi_rows_written": pg_twin_rows,
        "scenario_summaries": scen_agg,
        "drift_reports": drift_reports,
    }
    dt_cfg.report_json_path.write_text(
        json.dumps(report_payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    dt_cfg.summary_md_path.write_text(_render_twin_summary_md(report_payload), encoding="utf-8")

    # Terminal Yönetici Özeti
    print("\n" + "=" * 98)
    print(f"EQUORA {days} GÜNLÜK KAPALI DÖNGÜ DIGITAL TWIN & DRIFT ÖZETİ")
    print("=" * 98)
    hdr = (
        f"    {'Senaryo':<22} | {'Net Kâr (TL)':>12} | {'Sosyal-Eko.':>12} | "
        f"{'Komisyon':>10} | {'Fire':>7} | {'Azalış':>7} | {'CO2(kg)':>9} | {'Stoksuz%':>8}"
    )
    print(hdr)
    print("    " + "-" * (len(hdr) - 4))
    for s in scen_agg:
        print(
            f"    {s['scenario']:<22} | {s['total_net_profit_tl']:>12,.2f} | "
            f"{s['total_social_economic_value_tl']:>12,.2f} | "
            f"{s['total_equora_commission_tl']:>10,.2f} | "
            f"{s['total_waste_units']:>7,} | {s['waste_reduction_vs_baseline_pct']:>+6.2f}% | "
            f"{s['total_waste_co2_kg']:>9,.1f} | {s['avg_stockout_rate_pct']:>7.2f}%"
        )

    print("\n    Haftalık Drift Özeti:")
    for scen, drep in drift_reports.items():
        print(
            f"      - {scen:<22}: max_PSI={drep['max_weekly_psi']:.4f} | "
            f"min_PR-AUC={drep['min_weekly_pr_auc']:.4f} (ref={drep['reference_pr_auc']:.4f}) | "
            f"ort_WAPE=%{drep['avg_weekly_wape_pct']:.1f} | "
            f"retrain_recommended={drep['retrain_recommended']}"
        )

    elapsed = time.perf_counter() - t0
    print(
        f"\n[TAMAMLANDI] Smart Reorder + {days}G Digital Twin ({pg_twin_rows} PG KPI satırı) "
        f"{elapsed:.2f} saniyede tamamlandı."
    )
    return {
        "rl_out": rl_out,
        "smart_reorder": sr_res,
        "digital_twin_report": report_payload,
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="EQUORA Faz 2 Güçlendirme Orkestratörü (RL v2 + SHAP + Smart Reorder + Digital Twin)"
    )
    parser.add_argument("--days", type=int, default=60, help="Digital Twin simülasyon gün sayısı")
    parser.add_argument("--timesteps", type=int, default=350_000, help="RL MaskablePPO eğitim adımı")
    parser.add_argument(
        "--skip-rl-train",
        action="store_true",
        help="RL v2 eğitimini atla, mevcut models/rl_pricing_v1/maskable_ppo.zip ile devam et",
    )
    parser.add_argument(
        "--skip-db-write",
        action="store_true",
        help="PostgreSQL tablolarına yazma",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    run_upgrade(
        days=args.days,
        skip_rl_train=args.skip_rl_train,
        skip_db_write=args.skip_db_write,
        rl_timesteps=args.timesteps,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
