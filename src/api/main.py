"""Faz 3A — EQUORA FastAPI Uygulaması (`src/api/main.py`).

Çalıştırma:
    uvicorn src.api.main:app --reload --port 8000

Roller ve Endpoint'ler:
    - `GET  /api/health`                         : Sağlık, veri kaynağı ve şubeler
    - `GET  /api/dashboard/risk-recommendations` : Ekran 1 risk & RL indirim + SHAP
    - `POST /api/dashboard/actions`              : Ekran 1 tekil yönetici aksiyonu
    - `POST /api/dashboard/actions/bulk-approve` : Ekran 1 toplu indirim onayı
    - `GET  /api/smart-reorder`                  : Ekran 2 Perishable Newsvendor listesi
    - `POST /api/smart-reorder/approve`          : Ekran 2 sipariş planı onayı
    - `GET  /api/twin/state`                     : Ekran 3 Digital Twin & Drift durumu
    - `POST /api/twin/reset`                     : Ekran 3 canlı simülasyon sıfırlama
    - `POST /api/twin/next-day`                  : Ekran 3 canlı +N gün ilerletme
    - `GET  /api/reports/overview`               : Ekran 4 bilimsel & ESG raporları
"""

from __future__ import annotations

import json
import threading

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

from src.api.repository import EquoraDataRepository
from src.api.schemas import (
    BulkApproveRequest,
    BulkApproveResponse,
    ConfirmDonationRequest,
    ConfirmDonationResponse,
    DonationOverviewResponse,
    HealthResponse,
    ManagerActionRequest,
    ManagerActionResponse,
    ReportsOverviewResponse,
    RiskRecommendationsResponse,
    RunMatchingRequest,
    SmartReorderApproveRequest,
    SmartReorderApproveResponse,
    SmartReorderResponse,
    TwinAdvanceRequest,
    TwinResetRequest,
    TwinRetrainReportResponse,
    TwinRetrainRequest,
    TwinStateResponse,
)
from src.api.twin_session import LiveTwinSessionManager


app = FastAPI(
    title="EQUORA — B2B Market Gıda Kurtarma & AI API",
    description="Faz 1 Hurdle ML, Faz 2A.2 MaskablePPO, TreeSHAP, Smart Reorder ve 60G Digital Twin API",
    version="3.0.0-phase3a",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

repo = EquoraDataRepository()
twin_manager = LiveTwinSessionManager(repo)
_retrain_lock = threading.Lock()
_donation_lock = threading.Lock()


@app.get("/api/health", response_model=HealthResponse, tags=["System"])
def get_health() -> dict:
    return repo.get_health_snapshot(twin_mode=twin_manager.mode)


@app.get(
    "/api/dashboard/risk-recommendations",
    response_model=RiskRecommendationsResponse,
    tags=["Ekran 1 — Risk & RL İndirim"],
)
def get_risk_recommendations(
    store_id: int | None = Query(default=None, ge=1, le=10),
    category: str | None = Query(default=None),
    action: str | None = Query(default=None),
    min_risk: float = Query(default=0.0, ge=0.0, le=1.0),
    search: str | None = Query(default=None),
) -> dict:
    return repo.get_risk_recommendations(
        store_id=store_id,
        category=category,
        action=action,
        min_risk=min_risk,
        search=search,
    )


@app.post(
    "/api/dashboard/actions",
    response_model=ManagerActionResponse,
    tags=["Ekran 1 — Risk & RL İndirim"],
)
def post_manager_action(req: ManagerActionRequest) -> dict:
    return repo.record_batch_action(req)


@app.post(
    "/api/dashboard/actions/bulk-approve",
    response_model=BulkApproveResponse,
    tags=["Ekran 1 — Risk & RL İndirim"],
)
def post_bulk_approve(req: BulkApproveRequest) -> dict:
    return repo.bulk_approve_discounts(req)


@app.get(
    "/api/smart-reorder",
    response_model=SmartReorderResponse,
    tags=["Ekran 2 — Akıllı Sipariş"],
)
def get_smart_reorder(
    store_id: int | None = Query(default=None, ge=1, le=10),
    category: str | None = Query(default=None),
    search: str | None = Query(default=None),
) -> dict:
    return repo.get_smart_reorder(
        store_id=store_id,
        category=category,
        search=search,
    )


@app.post(
    "/api/smart-reorder/approve",
    response_model=SmartReorderApproveResponse,
    tags=["Ekran 2 — Akıllı Sipariş"],
)
def post_smart_reorder_approve(req: SmartReorderApproveRequest) -> dict:
    return repo.approve_smart_reorder(req)


@app.get(
    "/api/twin/state",
    response_model=TwinStateResponse,
    tags=["Ekran 3 — Digital Twin & Drift"],
)
def get_twin_state(precomputed: bool = Query(default=False)) -> dict:
    return twin_manager.get_state(force_precomputed=precomputed)


@app.post(
    "/api/twin/reset",
    response_model=TwinStateResponse,
    tags=["Ekran 3 — Digital Twin & Drift"],
)
def post_twin_reset(req: TwinResetRequest) -> dict:
    return twin_manager.reset(max_days=req.max_days, seed=req.seed)


@app.post(
    "/api/twin/next-day",
    response_model=TwinStateResponse,
    tags=["Ekran 3 — Digital Twin & Drift"],
)
def post_twin_next_day(req: TwinAdvanceRequest) -> dict:
    return twin_manager.advance(days=req.days)


@app.get(
    "/api/twin/retrain-report",
    response_model=TwinRetrainReportResponse,
    tags=["Ekran 3 — Digital Twin & Drift"],
)
def get_twin_retrain_report() -> dict:
    report_path = repo.root / "reports" / "phase2_digital_twin" / "retrain_report.json"
    if not report_path.exists():
        return {"available": False}
    payload = json.loads(report_path.read_text(encoding="utf-8"))
    payload.setdefault("available", True)
    return payload


@app.post(
    "/api/twin/retrain",
    response_model=TwinRetrainReportResponse,
    tags=["Ekran 3 — Digital Twin & Drift"],
)
def post_twin_retrain(req: TwinRetrainRequest) -> dict:
    report_path = repo.root / "reports" / "phase2_digital_twin" / "retrain_report.json"
    with _retrain_lock:
        if not req.force and report_path.exists():
            payload = json.loads(report_path.read_text(encoding="utf-8"))
            payload.setdefault("available", True)
            return payload

        from src.digital_twin.retrain_closed_loop import ClosedLoopRetrainer

        retrainer = ClosedLoopRetrainer(
            sim_days=req.days,
            split_day=min(req.split_day, req.days - 10),
        )
        return retrainer.run()


@app.get(
    "/api/reports/overview",
    response_model=ReportsOverviewResponse,
    tags=["Ekran 4 — AI & ESG Raporları"],
)
def get_reports_overview() -> dict:
    return repo.get_scientific_reports()


# -----------------------------------------------------------------------------
# Faz 2B: Coğrafi Yardım Kuruluşu & Gıda Bankası Eşleştirme
# -----------------------------------------------------------------------------
@app.get(
    "/api/donations/overview",
    response_model=DonationOverviewResponse,
    tags=["Faz 2B — Bağış & Kurum Eşleştirme"],
)
def get_donations_overview(
    store_id: int | None = Query(default=None, ge=1, le=10),
    org_type: str | None = Query(default=None),
) -> dict:
    return repo.get_donations_overview(store_id=store_id, org_type=org_type)


@app.post(
    "/api/donations/run-matching",
    response_model=DonationOverviewResponse,
    tags=["Faz 2B — Bağış & Kurum Eşleştirme"],
)
def post_run_donation_matching(req: RunMatchingRequest) -> dict:
    with _donation_lock:
        return repo.run_donation_matching(
            w_distance=req.w_distance,
            w_equity=req.w_equity,
            w_urgency=req.w_urgency,
            preserve_confirmations=req.preserve_confirmations,
        )


@app.post(
    "/api/donations/confirm",
    response_model=ConfirmDonationResponse,
    tags=["Faz 2B — Bağış & Kurum Eşleştirme"],
)
def post_confirm_donations(req: ConfirmDonationRequest) -> dict:
    with _donation_lock:
        return repo.confirm_donations(org_id=req.org_id, reset=req.reset)
