"""Bileşen 3 — Akıllı Yeniden Sipariş (Smart Reorder) Yapılandırması (SmartReorderConfig).

Girdi:
    - Proje kök dizini ve Faz 2A RL metadata yolu (`models/rl_pricing_v1/rl_metadata.json`).

Çıktı:
    - `SmartReorderOptimizer` için Perishable Newsvendor maliyet katsayıları,
      servis seviyesi sınırları, yumuşak geçiş (damping) ve çıktı yolları.

Rol:
    - Aşırı siparişi kaynakta azaltırken raf boşluğu (stockout) riskini
      kontrol altında tutan tüm ekonomik ve operasyonel sınırları yönetir.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent


@dataclass
class SmartReorderConfig:
    """EQUORA Bileşen 3 — Perishable Newsvendor Smart Reorder yapılandırması."""

    LOOKBACK_DAYS: int = 60
    UNIT_COST_RATIO: float = 0.65            # COGS / unit_price
    DISPOSAL_COST_RATIO: float = 0.05        # İmha & operasyon / unit_price
    DEFAULT_RL_SALVAGE_RATIO: float = 0.25   # rl_metadata.json'dan kategori bazlı güncellenir

    # Raf boşluğu (stockout) koruma sınırları
    MIN_SERVICE_LEVEL: float = 0.72
    MAX_SERVICE_LEVEL: float = 0.92

    # Operasyonel şok koruması: tek seferde en fazla -%35 azaltma / +%20 artırma
    MIN_ORDER_CHANGE_MULT: float = 0.65
    MAX_ORDER_CHANGE_MULT: float = 1.20
    DAMPING_FACTOR: float = 0.70             # Mevcut siparişten hedefe yumuşak geçiş

    # Dosya ve veritabanı yolları
    PROJECT_ROOT: Path = PROJECT_ROOT
    ENV_PATH: Path = PROJECT_ROOT / ".env"
    PROCESSED_DIR: Path = PROJECT_ROOT / "data" / "processed"
    RL_METADATA_PATH: Path = PROJECT_ROOT / "models" / "rl_pricing_v1" / "rl_metadata.json"
    OUTPUT_DIR: Path = PROJECT_ROOT / "data" / "inventory"
    REPORT_DIR: Path = PROJECT_ROOT / "reports" / "phase2_smart_reorder"
    USE_POSTGRES: bool = True
    TIMEZONE: str = "Europe/Istanbul"

    def ensure_directories(self) -> None:
        for d in (self.OUTPUT_DIR, self.REPORT_DIR):
            d.mkdir(parents=True, exist_ok=True)

    @property
    def recommendations_parquet_path(self) -> Path:
        return self.OUTPUT_DIR / "smart_reorder_recommendations.parquet"

    @property
    def report_json_path(self) -> Path:
        return self.REPORT_DIR / "smart_reorder_report.json"

    @property
    def summary_md_path(self) -> Path:
        return self.REPORT_DIR / "summary.md"
