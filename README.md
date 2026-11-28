# EQUORA — Akıllı Gıda Kurtarma, Dinamik Fiyatlama & Kapalı Döngü Market AI Platformu

> **EQUORA** (*Equity & Resource Allocation*), bozulabilir perakende gıda tedarik zincirinde **son tüketim tarihi (SKT)** yaklaşan ürünleri çöpe gitmeden 48–96 saat önce yakalayan, **dinamik indirim (RL)** ile ekonomik değerini kurtaran, **Perishable Newsvendor** ile fazla siparişi kaynağında önleyen ve indirim sonrası elde kalacak artık stoğu sosyal yardım havuzuna yönlendiren uçtan uca bir yapay zekâ ve karar destek sistemidir.

---

## Sistem Mimarisi

```mermaid
flowchart TB
    DB[("PostgreSQL (equora_db)<br/>products · stock_movements")] --> FE["Faz 1: Polars LazyFrame Pipeline<br/>FEFO Kuyruğu + 27 Sızıntısız Özellik"]
    FE --> P1["Faz 1 & 1.5: EquoraHurdleModel<br/>LGBMClassifier + log1p_l2 + Duan Smearing<br/>+ TreeSHAP (pred_contrib)"]
    P1 -->|"p_hat, q_hat, theta*=0.54"| RL["Faz 2A.2: MaskablePPO (21-dim MDP)<br/>Monoton İndirim Maskesi · Çıkar Çatışmasız Ödül"]
    RL -->|"Kategori Salvage Oranları"| SR["Faz 2: SmartReorderOptimizer<br/>Perishable Newsvendor + Koli (case_pack) Kısıtı"]
    P1 --> DT["Faz 2: 60 Günlük CRN Digital Twin<br/>3 Paralel Senaryo + Performative Drift İzleyici"]
    RL --> DT
    SR --> DT
    DT -->|"PSI > 0.20 / Retrain Alarmı"| MLOPS["Faz 3B: ClosedLoopRetrainer<br/>Domain Adaptation (hurdle_v2_adapted)"]
    P1 --> API["Faz 3A: FastAPI REST API (Saf Polars)<br/>PG-First + Parquet Fallback + Human-in-the-Loop"]
    RL --> API
    SR --> API
    DT --> API
    MLOPS --> API
    API --> UI["Faz 3A/3B: React + TypeScript + Tailwind + Recharts<br/>4 Ekran · 3 Demo Rolü · Canlı Faz 2B Bağış Havuzu"]
```

---

## Gerçek Deney Sonuçları Özeti

Tüm sonuçlar **sızıntısız grup-zaman (Batch-Level Group-Temporal)** veya **Out-of-Time** bölmeler üzerinde elde edilmiş olup ilgili JSON/Markdown raporlarıyla doğrulanmıştır.

### 1. Faz 1 & 1.5 — Elde Kalacak Ürün Tahmini (`EquoraHurdleModel` vs `Tweedie`)
| Model / Metrik (Out-of-Time Test) | EQUORA Hurdle (`log1p_l2` + Duan) | Tweedie Benchmark (`p* = 1.4`) |
|---|---:|---:|
| **ROC-AUC** | **0.8496** | 0.8033 |
| **PR-AUC** | **0.9061** | 0.8590 |
| **Birleşik WAPE (%)** ↓ | **%57.64** | %57.89 |
| **Koşullu Fire WAPE (`q_hat`)** ↓ | **%36.94** | — |
| **48 Saat Erken Yakalama (TL Bazlı)** | **%97.56** (Parti: %89.55, Adet: %95.19) | — |
| **Ekonomik Eşik (`θ*`) & Kayıp Azalımı** | `θ* = 0.54` (Parti: `0.69`), **-%66.46** finansal kayıp | — |
| **Önlenebilir Karbon (Test 48s LCA)** | **53.4 ton CO₂e** (~314.289 km araç / ~2.454 ağaç) | — |

### 2. Faz 2A.2 — Dinamik Fiyatlama RL Yarışı (1.805 Out-of-Time Test Bölümü)
| Politika | Sosyal-Ekonomik Değer (₺) | Fire Azalımı vs Baseline | Önlenen CO₂e (ton) | Ort. İndirim | Monotonluk İhlali |
|---|---:|---:|---:|---:|---:|
| `NoDiscountPolicy` (Baseline) | ₺3.243.340 | %0.0 | 0.0 t | %0.0 | 0 |
| `StaticRulePolicy` | ₺3.374.802 | -%8.4 | 9.9 t | %5.3 | 0 |
| `Phase1MLFixedDiscountPolicy` | ₺3.601.796 | -%18.7 | 29.2 t | %12.1 | 0 |
| `MyopicExpectedValuePolicy` | ₺3.119.681 | -%32.9 | 49.5 t | %26.4 | 0 |
| `DQN_Benchmark` | ₺3.496.588 | -%20.0 | 27.1 t | %12.9 | 0 |
| **`MaskablePPO` (EQUORA RL)** | **₺3.524.760** (`p < 0.001`) | **-%16.9** (`p = 2.9e-81`) | **22.9 t** (`p = 7.1e-17`) | **%11.2** | **0** |

> *Not:* Stres testlerinde (`DISCOUNT_STOP_DTE=0` ve `%15` yamyamlaşma senaryolarında) ve tüm canlı önerilerde **0 monotonluk ihlali** korunmuştur.

### 3. Faz 2 — Akıllı Yeniden Sipariş (`SmartReorderOptimizer` — Perishable Newsvendor)
- **Kapsam:** 3 Şube × 84 Ürün = **252 SKU-şube çifti** (6 kategori, `case_pack` ve `[0.65x, 1.20x]` bandı).
- **Ortalama Sipariş Değişimi:** **-%8.47**
- **Beklenen Aylık Tasarruf:** **4.409 adet** önlenen fire · **₺491.536** finansal kazanç · **23.6 ton CO₂e** önlenen karbon salımı.

### 4. Faz 2 — 60 Günlük Kapalı Döngü Digital Twin (CRN, 0 Negatif Stok)
| Senaryo (60 Gün, 3 Şube × 84 SKU) | Toplam Fire (Adet) | Fire Azalımı | Önlenen CO₂e | Sosyal-Ekonomik Değer | Ort. Stockout |
|---|---:|---:|---:|---:|---:|
| `BASELINE_NO_ACTION` | 30.403 | Referans | 0.0 ton | ₺2.998.740 | %1.15 |
| `EQUORA_PRICING_ONLY` | 22.910 | -%24.65 | 31.3 ton | ₺2.561.201 | %1.59 |
| **`EQUORA_FULL` (RL + Akıllı Sipariş)** | **14.853** | **-%51.15** | **75.2 ton** | **₺3.757.170 (+₺758.431)** | **%2.67** |

### 5. Faz 3B — Kapalı Döngü Adaptif Yeniden Eğitim (`Performative Shift` Çözümü)
`EQUORA_FULL` müdahalesi yeni rejimde fire oranını `%61 → %35.9`'a düşürdüğünde oluşan **Performative Drift**'i çözmek için Gün `1..30` yeni rejim verisi (`ağırlık=1.00`) ile tarihsel eğitim (`ağırlık=0.30`) harmanlanarak `models/hurdle_v2_adapted/` eğitilmiştir (orijinal `models/hurdle_v1/` korunur).

| Metrik (Gün 31..60, DTE 2..4 — 3.702 OOT Gözlem, 0 Parti Çakışması) | Statik `hurdle_v1` | Adaptif `hurdle_v2_adapted` | İyileşme |
|---|---:|---:|---:|
| **Brier Score** ↓ | 0.2888 | **0.2094** | **-%27.51** |
| **ECE (10-Bin Kalibrasyon Hatası)** ↓ | 0.2863 | **0.0905** | **-%68.38** |
| **Olasılık Kalibrasyon Sapması** ↓ | %28.63 | **%6.65** | -21.98 puan |
| **Birleşik WAPE (%)** ↓ | %175.99 | **%123.34** | **-52.65 puan** |
| **MAE (Adet)** ↓ | 6.66 | **4.67** | **-%29.92** |

---

## B2B Web Paneli — 4 Ekran & 3 Demo Rolü

Sıcak organik eco-retail tasarım dili (`#FBF6EC`, `#1F4D36`, `#2F7D4F`, `#8FD3A8`, `#F08A3C`, `Nunito`):
1. **Risk & İndirim:** 276 aktif parti, risk çubuğu, RL indirim rozetleri, **Neden? (AI)** (TreeSHAP Top-3 + Counterfactual `%0 vs d*`), kalıcı Human-in-the-Loop onay/override/bağış kayıtları (`manager_action_logs`) ve sağ koyu yeşil **Bağış Havuzu (Faz 2B Köprüsü)**.
2. **Akıllı Sipariş:** 6 kategorilik Mevcut vs Önerilen Newsvendor grafiği ve 252 SKU-şube onay tablosu.
3. **Digital Twin & Drift:** `60 Günlük Hazır Koşu` + `Canlı Adım-Adım Mod` (`+1 / +7 Gün`, `Sıfırla`), 4 zaman serisi grafiği, haftalık PSI/PR-AUC Drift izleyici ve **Kapalı Döngü Retrain Kanıtı** kartı.
4. **AI & ESG Raporları:** Hurdle vs Tweedie ablasyonu, Global TreeSHAP Top-10, 6'lı RL yarışı & stres testleri ve LCA karbon ayak izi kartı.
5. **Üst Bar Demo Rol Değiştirici:** `Yönetim & Jüri (Tümü)` | `Market Yöneticisi` | `Kurum Önizleme (Faz 2B — Aşevi / Gıda Bankası)`.

---

## Hızlı Kurulum ve Çalıştırma

### Ön Koşullar
- Python `3.11+` (önerilen: `3.13`)
- Node.js `LTS` (`npm`)
- (Opsiyonel) Yerel PostgreSQL `equora_db` — erişilemezse sistem otomatik olarak `data/` altındaki Parquet çıktılarıyla sorunsuz çalışır.

### 1. Bağımlılıklar
```powershell
pip install -r requirements.txt
cd frontend
npm.cmd install
cd ..
```

### 2. Veritabanı (Opsiyonel)
`.env` dosyasında yerel PostgreSQL bilgilerini ayarlayıp şemayı kurabilirsiniz:
```powershell
python db/init_db.py
```

### 3. Tek Komutla Başlatma (Windows PowerShell)
```powershell
.\start_equora.ps1 -OpenBrowser
```
- **Frontend Paneli:** `http://localhost:5173`
- **FastAPI OpenAPI (`/docs`):** `http://127.0.0.1:8000/docs`

### 4. Test Paketi & Kapalı Döngü Retrain
```powershell
# Tüm otomatik kalite, veri sızıntısı, TreeSHAP, RL, Digital Twin ve API testleri
python -m pytest tests/ -v

# Kapalı döngü Performative Shift yeniden eğitim deneyini tekrar koşmak için
python -m src.digital_twin.retrain_closed_loop --days 60 --split-day 30
```

---

## Proje Dizin Haritası

```text
EQUORA/
├── db/                         # PostgreSQL şeması (schema.sql) ve init_db.py
├── data/                       # İşlenmiş veri & checkpoint Parquet çıktıları (ml, rl, inventory, digital_twin)
├── models/                     # hurdle_v1/, hurdle_v2_adapted/, rl_pricing_v1/
├── reports/                    # phase1_eval/, phase2a_rl_eval/, phase2_smart_reorder/, phase2_digital_twin/
├── src/
│   ├── data_pipeline/          # FEFO market simülatörü ve PostgreSQL yükleyici
│   ├── ml_pipeline/            # Faz 1 & 1.5 Hurdle ML, Tweedie benchmark, CO2 LCA hesaplayıcı
│   ├── explainability/         # LightGBM C++ TreeSHAP ve Türkçe karar açıklayıcısı
│   ├── rl_pricing/             # Faz 2A.2 21-dim Gymnasium ortamı, MaskablePPO, DQN, değerlendirme
│   ├── inventory_opt/          # Perishable Newsvendor SmartReorderOptimizer
│   ├── digital_twin/           # 60G CRN Digital Twin, DriftMonitor, ClosedLoopRetrainer
│   └── api/                    # FastAPI (PostgreSQL-First + Parquet fallback + Live Twin oturumu)
├── frontend/                   # React + Vite + TypeScript + Tailwind + Recharts B2B Paneli
├── tests/                      # test_api.py, test_ml_pipeline.py, test_rl_and_twin.py
├── start_equora.ps1            # Windows PowerShell tek komut başlatıcı
├── EQUORA_mimari.md            # Matematiksel & sistem mimarisi teknik dokümantasyonu (Bölüm 1–12)
└── README.md                   # Proje vitrini ve kurulum rehberi
```

---

## Sonraki Aşama — Faz 2B Yol Haritası
- **Adil Kurum Eşleştirme:** `expected_residual_qty` canlı havuzunun aşevleri, gıda bankaları ve öğrenci yurtlarına Gini katsayısı kısıtlı optimizasyonla atanması.
- **Soğuk Zincir & Rota Optimizasyonu:** Et/Süt/Şarküteri partilerinin `+4°C` frigorifik araçlı ve en yakın alıcı kurumlara önceliklendirilmesi.
- **Anonim QR Teslimat Akışı:** İhtiyaç sahiplerinin mahremiyetini koruyan tek kullanımlık şifreli QR doğrulama ve otomatik ESG bağış belgesi üretimi.
