"""EQUORA Faz 3A — FastAPI Backend Paketi (`src/api/`).

PostgreSQL-First + otomatik Parquet fallback veri erişim katmanı,
Human-in-the-Loop yönetici aksiyon kaydı (`manager_action_logs`), etkileşimli
canlı Digital Twin oturum yöneticisi ve 4 ekranlı B2B Market Operasyon Paneli
için REST API sunar.
"""

from src.api.main import app

__all__ = ["app"]
