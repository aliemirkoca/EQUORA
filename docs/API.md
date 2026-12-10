# EQUORA REST API Dokümantasyonu

Bu belge, EQUORA backend katmanının (`src/api/main.py` ve `src/api/schemas.py`) sunduğu **27 REST uç noktasını** GitHub üzerinden yerel sunucu başlatmaya gerek kalmadan inceleyebilmeniz için özetler.

- **Base URL:** `http://127.0.0.1:8000`
- **Etkileşimli OpenAPI (Swagger UI):** `http://127.0.0.1:8000/docs`
- **Alternatif Referans (ReDoc):** `http://127.0.0.1:8000/redoc`
- **Veri Kaynağı & Dayanıklılık:** API öncelikle yerel **PostgreSQL (`equora_db`)** veritabanıyla çalışır (`data_source: "postgres"`). Veritabanı erişilemezse sunucu kesintisiz biçimde yerel **Parquet + JSON** (`data/` ve `data/ui/`) fallback moduna geçer (`data_source: "parquet"`).
- **CORS İzinli İstemciler:** `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:3000`, `http://127.0.0.1:3000`.

---

## Uç Nokta Özeti (8 Modül · Toplam 27 Endpoint)

### 1. Sistem & Sağlık (1)

| Metot | Yol | Parametre / Gövde | Yanıt Şeması | Açıklama |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | — | `HealthResponse` | Sunucu durumu (`ok`), aktif veri kaynağı (`postgres` \| `parquet`), son `snapshot_date`, şube listesi, aktif parti ve reorder çifti sayısı, Digital Twin modu (`precomputed` \| `live_interactive`). |

---

### 2. Ekran 1 — Risk Tahmini, RL Dinamik Fiyatlama & Yönetici Aksiyonları (3)

| Metot | Yol | Parametre / Gövde | Yanıt Şeması | Açıklama |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/dashboard/risk-recommendations` | Query: `store_id` (`1..10`), `category`, `action`, `min_risk` (`0.0..1.0`, varsayılan `0.0`), `search` | `RiskRecommendationsResponse` | Aktif partiler için Faz 1 Hurdle ML risk skorları, Faz 2A.2 `MaskablePPO` indirim önerileri, TreeSHAP gerekçeleri, karşı-olgusal özet, yönetici onay durumu ve Faz 2B bağış önizleme özeti. |
| `POST` | `/api/dashboard/actions` | Body (`ManagerActionRequest`): `batch_id`, `action_type` (`APPLY_DISCOUNT` \| `SEND_TO_DONATION` \| `OVERRIDE_DISCOUNT` \| `RESET`), `override_discount_rate` (`0.0..0.50`, ops.), `note` (ops., maks. 500) | `ManagerActionResponse` | Tekil parti için Human-in-the-Loop yönetici kararını kalıcı olarak (`manager_action_logs`) kaydeder veya geri alır. |
| `POST` | `/api/dashboard/actions/bulk-approve` | Body (`BulkApproveRequest`): `store_id` (ops.), `category` (ops.), `batch_ids` (ops.), `note` (varsayılan `"Toplu RL indirim onayı"`) | `BulkApproveResponse` | Filtrelenen veya belirtilen partilerdeki bekleyen RL indirim önerilerini tek işlemde toplu onaylar. |

---

### 3. Ekran 2 — Akıllı Yeniden Sipariş / Perishable Newsvendor (2)

| Metot | Yol | Parametre / Gövde | Yanıt Şeması | Açıklama |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/smart-reorder` | Query: `store_id` (`1..10`), `category`, `search` | `SmartReorderResponse` | 252 SKU-şube çifti için Perishable Newsvendor optimum sipariş ($Q^*$), yeniden sipariş noktası (`ROP`), kategori özetleri, aylık fire/TL/CO₂e kazanımları ve Türkçe gerekçeler. |
| `POST` | `/api/smart-reorder/approve` | Body (`SmartReorderApproveRequest`): `entity_keys` (ops.), `store_id` (ops.), `category` (ops.), `reset` (`false`), `note` (varsayılan `"Sipariş planı onaylandı"`) | `SmartReorderApproveResponse` | Seçilen veya filtrelenen SKU-şube sipariş önerilerini onaylar ya da `reset: true` ile `PENDING` durumuna geri alır. |

---

### 4. Ekran 3 — Kapalı Döngü Digital Twin, Drift & Adaptif Retrain (5)

| Metot | Yol | Parametre / Gövde | Yanıt Şeması | Açıklama |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/twin/state` | Query: `precomputed` (`bool`, varsayılan `false`) | `TwinStateResponse` | 60 günlük CRN Digital Twin durumunu (3 senaryo özeti, günlük zaman serileri, negatif stok sayacı ve haftalık PSI/PR-AUC drift raporları) döndürür. |
| `POST` | `/api/twin/reset` | Body (`TwinResetRequest`): `max_days` (`7..90`, varsayılan `60`), `seed` (`1..999999`, varsayılan `101`) | `TwinStateResponse` | Canlı adım-adım Digital Twin oturumunu sıfırlayarak belirtilen gün sayısı ve CRN tohumuyla yeniden başlatır. |
| `POST` | `/api/twin/next-day` | Body (`TwinAdvanceRequest`): `days` (`1..14`, varsayılan `1`) | `TwinStateResponse` | Canlı Digital Twin simülasyonunu gerçek `MaskablePPO` ajanıyla `+N` gün ilerletir. |
| `GET` | `/api/twin/retrain-report` | — | `TwinRetrainReportResponse` | Kayıtlı kapalı döngü Performative Shift yeniden eğitim raporunu (`reports/phase2_digital_twin/retrain_report.json`) döndürür; dosya yoksa `{"available": false}` verir. |
| `POST` | `/api/twin/retrain` | Body (`TwinRetrainRequest`): `force` (`false`), `days` (`30..90`, varsayılan `60`), `split_day` (`14..60`, varsayılan `30`) | `TwinRetrainReportResponse` | Kapalı döngü adaptif yeniden eğitimi (`ClosedLoopRetrainer`) tetikler; `force: false` iken mevcut rapor önbelleğini kullanır. |

---

### 5. Ekran 4 — Bilimsel Kanıtlar & ESG Raporları (1)

| Metot | Yol | Parametre / Gövde | Yanıt Şeması | Açıklama |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/reports/overview` | — | `ReportsOverviewResponse` | Faz 1 Hurdle vs. Tweedie değerlendirmesi, global TreeSHAP özeti, Faz 2A.2 6-politikalı RL yarışı + stres testleri, Smart Reorder ve 60G Digital Twin jüri raporlarını tek yanıtta birleştirir. |

---

### 6. Faz 2B — Coğrafi & Adil Bağış Eşleştirme / MILP (3)

| Metot | Yol | Parametre / Gövde | Yanıt Şeması | Açıklama |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/donations/overview` | Query: `store_id` (`1..10`), `org_type` | `DonationOverviewResponse` | 3 İstanbul şubesi, 14 yardım kuruluşu, MILP parti atamaları, teslimat kodları (`EQ-S...`), KPI'lar ve Naive vs. EQUORA Gini/kısıt kıyaslamasını döndürür. |
| `POST` | `/api/donations/run-matching` | Body (`RunMatchingRequest`): `w_distance` (`0.45`), `w_equity` (`0.35`), `w_urgency` (`0.20`), `preserve_confirmations` (`true`) | `DonationOverviewResponse` | Verilen mesafe/adalet/aciliyet ağırlıklarıyla (`0.0..1.0`) `scipy.optimize.milp` adil eşleştirme motorunu canlı olarak yeniden çözer. |
| `POST` | `/api/donations/confirm` | Body (`ConfirmDonationRequest`): `org_id` (ops., `null` ise tümü), `reset` (`false`) | `ConfirmDonationResponse` | Tek bir kurumun veya tüm kurumların önerilen (`PROPOSED`) bağış atamalarını `CONFIRMED` olarak onaylar (veya `reset: true` ile geri alır). |

---

### 7. Faz 3C — Müşteri Kurtarma Kataloğu & İki Taraflı Anonim QR (6)

| Metot | Yol | Parametre / Gövde | Yanıt Şeması | Açıklama |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/customer/catalog` | Query: `store_id` (`1..10`), `category` | `CustomerCatalogResponse` | Şube bazlı canlı **Sürpriz Kurtarma Paketleri**, günlük limitli **Ücretsiz Dayanışma Kutuları (`is_free: true`, `₺0`)**, tekil RL indirimli ürünler ve vitrin etki sayaçları. |
| `POST` | `/api/customer/reservations` | Body (`CreateReservationRequest`): `reservation_type` (`SURPRISE_BUNDLE` \| `SINGLE_ITEM`), `item_ref_id`, `quantity` (`1..5`, varsayılan `1`) | `QrReservationItem` | Canlı stoktan düşerek KVKK uyumlu anonim QR bileti (`EQ-RES-S...` veya ücretsiz kutuda `EQ-FREE-S...`, maks. 1 adet) oluşturur. |
| `GET` | `/api/customer/reservations` | Query: `store_id` (`1..10`), `status` (`RESERVED` \| `PICKED_UP` \| `CANCELLED`) | `QrReservationListResponse` | Oluşturulmuş anonim QR biletlerini, toplam bütçe tasarrufunu ve önlenen CO₂e özetini listeler. |
| `POST` | `/api/customer/reservations/{qr_code}/cancel` | Path: `qr_code` | `QrReservationItem` | Yalnızca `RESERVED` durumundaki bileti `CANCELLED` yapar ve ayrılan stoğu anında kataloğa geri açar. |
| `POST` | `/api/qr/lookup` | Body (`QrCodeRequest`): `qr_code` (3–64 karakter) | `QrLookupResponse` | Kasiyer sorgulaması: hem müşteri (`EQ-RES-...`, `EQ-FREE-...`) hem Faz 2B kurum (`EQ-S...`) kodlarını kişisel veri (PII) içermeden (`kvkk_anonymous: true`) doğrular. |
| `POST` | `/api/qr/redeem` | Body (`QrCodeRequest`): `qr_code` (3–64 karakter) | `QrLookupResponse` | Teslimi tamamlar (`PICKED_UP` veya `DISPATCHED`); daha önce teslim edilmiş kodlarda `409 Conflict` ile çift okutmayı engeller. |

---

### 8. Faz 3D — dMRV Karbon Sertifikası & Herkese Açık Doğrulama (6)

| Metot | Yol | Parametre / Gövde | Yanıt Şeması | Açıklama |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/certificates/eligible` | Query: `store_id` (`1..10`), `vcm_price_eur_ton` (`1.0..500.0`, varsayılan `20.0`) | `EligibleCarbonSummaryResponse` | Henüz kilitlenmemiş doğrulanmış teslimatların (`CONFIRMED`/`DISPATCHED` bağış + `PICKED_UP` QR) brüt LCA, nakliye düşümü, Net CO₂e ve VCM referans özetini döndürür. |
| `POST` | `/api/certificates/issue` | Body (`IssueCertificateRequest`): `store_id` (ops.), `include_donations` (`true`), `include_customer_qr` (`true`), `vcm_price_eur_ton` (`20.0`) | `CarbonCertificateDetail` | Uygun teslimatları `UNIQUE (source_type, source_ref_id)` çifte sayım kilidine alır, Net CO₂e'yi hesaplar ve `SHA-256` mühürlü resmi `EQ-CO2-...` sertifikası basar. |
| `GET` | `/api/certificates/verify/{cert_no}` | Path: `cert_no` | `CertificateVerifyResponse` | Herkese açık doğrulama: kilitli kalemlerden `SHA-256` özetini canlı yeniden hesaplayıp `stored_sha256` ile karşılaştırır (`integrity_verified`). |
| `GET` | `/api/certificates/{cert_no}/export` | Path: `cert_no` · Query: `format` (`json` \| `csv`, varsayılan `json`) | `Response` (`attachment`) | VVB / TSRS / GVK Md. 40/10 denetimi için kalem bazlı `JSON` veya UTF-8 BOM `CSV` denetim dosyasını indirilebilir yanıt olarak döndürür. |
| `GET` | `/api/certificates/{cert_no}` | Path: `cert_no` | `CarbonCertificateDetail` | Tekil sertifikanın tüm metaverisi, kategori/kurum dökümü ve kilitli teslimat kalemlerini döndürür. |
| `GET` | `/api/certificates` | Query: `store_id` (`1..10`) | `CarbonCertificateListResponse` | Kesilmiş tüm dMRV karbon sertifikalarını, toplam Net CO₂e (ton) ve VCM referans değeri özetleriyle listeler. |

---

## Kritik Uç Nokta JSON Örnekleri

### 1. Yönetici Parti Kararı — `POST /api/dashboard/actions`

**Request**
```json
{
  "batch_id": "S1_P104_20260301",
  "action_type": "APPLY_DISCOUNT",
  "override_discount_rate": null,
  "note": "Sabah kontrolü sonrası RL önerisi onaylandı"
}
```

**Response (`200 OK`)**
```json
{
  "ok": true,
  "batch_id": "S1_P104_20260301",
  "manager_status": "APPROVED",
  "applied_discount_rate": 0.2,
  "acted_at": "2026-03-04T08:15:12+00:00",
  "data_source": "postgres"
}
```

### 2. Anonim QR Rezervasyonu — `POST /api/customer/reservations`

**Request**
```json
{
  "reservation_type": "SURPRISE_BUNDLE",
  "item_ref_id": "FREE-S1-SOLIDARITY",
  "quantity": 1
}
```

**Response (`200 OK`)**
```json
{
  "reservation_id": 14,
  "qr_code": "EQ-FREE-S1-A9C4",
  "reservation_type": "SURPRISE_BUNDLE",
  "store_id": 1,
  "store_label": "Şube 1 · Merkez (Kadıköy)",
  "item_ref_id": "FREE-S1-SOLIDARITY",
  "title": "Kadıköy · Ücretsiz Dayanışma Kutusu",
  "items_summary": ["TAM YAĞLI SÜT 1 LT", "EKŞİ MAYALI EKMEK", "TAZE YOĞURT"],
  "quantity": 1,
  "original_total_tl": 184.5,
  "discounted_total_tl": 0.0,
  "savings_tl": 184.5,
  "co2_saved_kg": 4.82,
  "pickup_window": "Bugün 19:30 – 21:30 (Son Saat)",
  "status": "RESERVED",
  "created_at": "2026-03-04T15:20:05+00:00",
  "redeemed_at": null
}
```

### 3. Kasiyer QR Teslim Onayı — `POST /api/qr/redeem`

**Request**
```json
{
  "qr_code": "EQ-FREE-S1-A9C4"
}
```

**Response (`200 OK`)**
```json
{
  "found": true,
  "kvkk_anonymous": true,
  "source_type": "CUSTOMER_PACKAGE",
  "qr_code": "EQ-FREE-S1-A9C4",
  "store_id": 1,
  "store_label": "Şube 1 · Merkez (Kadıköy)",
  "title": "Kadıköy · Ücretsiz Dayanışma Kutusu",
  "items_summary": ["TAM YAĞLI SÜT 1 LT", "EKŞİ MAYALI EKMEK", "TAZE YOĞURT"],
  "quantity": 1,
  "payable_tl": 0.0,
  "savings_tl": 184.5,
  "co2_saved_kg": 4.82,
  "pickup_window": "Bugün 19:30 – 21:30 (Son Saat)",
  "status": "PICKED_UP",
  "is_redeemable": false,
  "message_tr": "Teslimat başarıyla onaylandı ve stoktan düşüldü.",
  "redeemed_at": "2026-03-04T17:42:10+00:00"
}
```

### 4. dMRV Karbon Sertifikası Canlı Doğrulama — `GET /api/certificates/verify/{cert_no}`

**Request:** `GET /api/certificates/verify/EQ-CO2-2026-S1-0001`

**Response (`200 OK`)**
```json
{
  "found": true,
  "integrity_verified": true,
  "recomputed_sha256": "8f3c1e7a...94b2d016",
  "stored_sha256": "8f3c1e7a...94b2d016",
  "verified_at": "2026-03-04T18:10:00+00:00",
  "locked_items_count": 19,
  "verification_message_tr": "BELGE ORİJİNAL · Kriptografik SHA-256 bütünlüğü ve çifte sayım kilidi canlı olarak doğrulandı.",
  "certificate": {
    "certificate_id": 1,
    "cert_no": "EQ-CO2-2026-S1-0001",
    "store_id": 1,
    "issuer_org_label": "Şube 1 · Merkez (Kadıköy)",
    "period_start": "2026-03-04",
    "period_end": "2026-03-04",
    "included_donations_cnt": 18,
    "included_qr_pickups_cnt": 1,
    "total_units_rescued": 214,
    "total_food_kg": 136.4,
    "total_meals_rescued": 303.1,
    "gross_avoided_co2_kg": 1142.85,
    "transport_emissions_kg": 1.94,
    "net_avoided_co2_kg": 1140.91,
    "net_avoided_co2_tons": 1.14091,
    "vcm_ref_price_eur_ton": 20.0,
    "estimated_vcm_value_eur": 22.82,
    "estimated_vcm_value_tl": 878.57,
    "equivalent_car_km": 6711.2,
    "equivalent_tree_years": 52.4,
    "methodology_version": "EQUORA-dMRV-v1.0 (ISO 14064-2 / GHG Scope 3)",
    "sha256_hash": "8f3c1e7a...94b2d016",
    "status": "ISSUED",
    "issued_at": "2026-03-04T18:05:00+00:00",
    "category_breakdown": [],
    "recipient_orgs": [],
    "items": []
  }
}
```

---

## Temel HTTP Hata Kodları

| HTTP Kodu | Anlamı | EQUORA'daki Tipik Tetikleyiciler |
| :--- | :--- | :--- |
| `400 Bad Request` | İş kuralı ihlali | Yetersiz kutu/ürün stoğu; ücretsiz dayanışma kutusunda `quantity > 1` adil paylaşım sınırı; `RESERVED` olmayan biletin iptal edilmeye çalışılması; sertifika kesilecek yeni doğrulanmış teslimat bulunmaması (çifte sayım kilidi nedeniyle boş uygun havuz) veya tüm teslimat kaynaklarının kapalı bırakılması. |
| `404 Not Found` | Kaynak bulunamadı | Geçersiz `batch_id`, bulunamayan sürpriz paket/ürün kimliği, sistemde olmayan QR kodu (`EQ-RES-...`, `EQ-FREE-...`, `EQ-S...`) veya kayıt defterinde yer almayan `cert_no`. |
| `409 Conflict` | Mükerrer işlem / Kilit çakışması | **Çift QR okutma koruması:** daha önce `PICKED_UP` veya `DISPATCHED` olmuş bir QR kodun `/api/qr/redeem` ile tekrar okutulması; **Çifte sayım kilidi:** daha önce başka bir sertifikada kilitlenmiş (`UNIQUE (source_type, source_ref_id)`) bir teslimatın yeniden sertifikalanmaya çalışılması. |
| `422 Unprocessable Entity` | Şema / doğrulama hatası | Pydantic v2 tip veya aralık kısıtı ihlali (ör. `store_id` `1..10` dışında, `quantity` `1..5` dışında, `override_discount_rate` `0.0..0.50` dışında, `format` parametresinin `json` \| `csv` dışında olması). |
