"""Bileşen 4 — Digital Twin & Drift İzleyici Yapılandırması (DigitalTwinConfig).

Girdi:
    - Proje kök dizini ve simülasyon ufku parametreleri.

Çıktı:
    - `EquoraDigitalTwin`, `DriftMonitor` ve `run_phase2_upgrade.py` için
      merkezi yapılandırma nesnesi.

Rol:
    - 3 senaryolu CRN ileri simülasyon süresini (`SIM_DAYS = 60`), drift uyarı
      eşiklerini (`PSI > 0.20`, `PR-AUC düşüşü > 0.05`) ve Parquet/PostgreSQL
      çıktı yollarını yönetir.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent


@dataclass
class DigitalTwinConfig:
    """EQUORA Bileşen 4 — Kapalı Döngü Digital Twin yapılandırması."""

    SIM_DAYS: int = 60
    SEED: int = 101
    SCENARIOS: tuple[str, ...] = (
        "BASELINE_NO_ACTION",
        "EQUORA_PRICING_ONLY",
        "EQUORA_FULL",
    )

    # Drift / Performative Prediction uyarı eşikleri
    DRIFT_PSI_WARN_THRESHOLD: float = 0.20
    DRIFT_PRAUC_DROP_WARN: float = 0.05
    DRIFT_WINDOW_DAYS: int = 7

    # Finansal / ESG muhasebe parametreleri (Faz 2A.2 ile ortak)
    UNIT_COST_RATIO: float = 0.65
    DISPOSAL_COST_RATIO: float = 0.05
    EQUORA_COMMISSION_RATE: float = 0.08
    CO2_SHADOW_PRICE_TL_PER_KG: float = 2.50

    # Yollar & Veritabanı
    PROJECT_ROOT: Path = PROJECT_ROOT
    ENV_PATH: Path = PROJECT_ROOT / ".env"
    PROCESSED_DIR: Path = PROJECT_ROOT / "data" / "processed"
    OUTPUT_DIR: Path = PROJECT_ROOT / "data" / "digital_twin"
    REPORT_DIR: Path = PROJECT_ROOT / "reports" / "phase2_digital_twin"
    USE_POSTGRES: bool = True
    TIMEZONE: str = "Europe/Istanbul"

    def ensure_directories(self) -> None:
        for d in (self.OUTPUT_DIR, self.REPORT_DIR):
            d.mkdir(parents=True, exist_ok=True)

    @property
    def daily_kpis_parquet_path(self) -> Path:
        return self.OUTPUT_DIR / "daily_kpis.parquet"

    @property
    def report_json_path(self) -> Path:
        return self.REPORT_DIR / "digital_twin_report.json"

    @property
    def summary_md_path(self) -> Path:
        return self.REPORT_DIR / "summary.md"
