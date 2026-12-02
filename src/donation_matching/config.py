"""Faz 2B — Coğrafi & Adil Bağış Eşleştirme Yapılandırması (`src/donation_matching/config.py`).

Girdi:
    - Proje kök dizini ve operasyonel kısıt sabitleri.

Çıktı:
    - `DonationMatchingConfig` dataclass nesnesi: mesafe/soğuk zincir kısıtları,
      çok amaçlı puanlama ağırlıkları ve Parquet/PostgreSQL/rapor yolları.

Rol:
    - `DonationCatalogManager` ve `FairDonationMatcher` için tüm sert kısıtları
      (soğuk zincir <= 8 km, standart <= 15 km) ve adalet ağırlıklarını merkezi
      olarak yönetir.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent


@dataclass
class DonationMatchingConfig:
    """EQUORA Faz 2B — Coğrafi & Adil Bağış Eşleştirme yapılandırması."""

    COLD_CHAIN_MAX_KM: float = 8.0
    AMBIENT_MAX_KM: float = 15.0
    DISTANCE_DECAY_KM: float = 4.0

    # Çok amaçlı eşleştirme ağırlıkları (toplam = 1.0)
    W_DISTANCE: float = 0.45
    W_EQUITY: float = 0.35
    W_URGENCY: float = 0.20

    # FAO öğün dönüşüm standardı (~0.45 kg / öğün)
    MEAL_KG_PER_PORTION: float = 0.45

    # +4°C soğuk zincir zorunlu kategoriler
    COLD_CHAIN_CATEGORIES: tuple[str, ...] = (
        "Et & Tavuk",
        "Süt & Süt Ürünleri",
        "Şarküteri",
        "Hazır Gıda",
    )

    # Dosya yolları & PostgreSQL
    PROJECT_ROOT: Path = PROJECT_ROOT
    ENV_PATH: Path = PROJECT_ROOT / ".env"
    DATA_DIR: Path = PROJECT_ROOT / "data" / "donations"
    REPORT_DIR: Path = PROJECT_ROOT / "reports" / "phase2b_matching"
    RL_RECOMMENDATIONS_PATH: Path = (
        PROJECT_ROOT / "data" / "rl" / "live_discount_recommendations.parquet"
    )
    LOCAL_ACTIONS_PATH: Path = PROJECT_ROOT / "data" / "ui" / "manager_action_logs.json"
    USE_POSTGRES: bool = True

    def ensure_directories(self) -> None:
        self.DATA_DIR.mkdir(parents=True, exist_ok=True)
        self.REPORT_DIR.mkdir(parents=True, exist_ok=True)

    @property
    def stores_parquet_path(self) -> Path:
        return self.DATA_DIR / "stores.parquet"

    @property
    def orgs_parquet_path(self) -> Path:
        return self.DATA_DIR / "aid_organizations.parquet"

    @property
    def allocations_parquet_path(self) -> Path:
        return self.DATA_DIR / "allocations.parquet"

    @property
    def report_json_path(self) -> Path:
        return self.REPORT_DIR / "matching_report.json"

    @property
    def summary_md_path(self) -> Path:
        return self.REPORT_DIR / "summary.md"
