# EQUORA — Kapalı Döngü Adaptif Yeniden Eğitim (Performative Shift Çözümü)

- **Senaryo:** `EQUORA_FULL` (60 gün, Seed `101`)
- **Adaptasyon Penceresi:** Gün `1..30` (Yeni rejim train: `5310`, val: `1652`, tarihsel harman: `34360` satır @ ağırlık `0.3`)
- **Out-of-Time Değerlendirme Penceresi:** Gün `31..60`, `DTE = 2..4` (`3702` satır, `1578` benzersiz parti, `0` parti kesişimi)
- **Adaptif Model:** `models/hurdle_v2_adapted/` (`log1p_l2`, kalibratör aktif: `True`) — orijinal `models/hurdle_v1/` korunmuştur.

## Retrain Öncesi (`hurdle_v1`) vs. Retrain Sonrası (`hurdle_v2_adapted`)

| Metrik (Gün 31..60, DTE 2..4) | Statik `hurdle_v1` | Adaptif `hurdle_v2_adapted` | Değişim / İyileşme |
|---|---:|---:|---:|
| Gerçek Fire Oranı (%) | %35.9 | %35.9 | Referans yeni rejim |
| Tahmin Ort. Olasılık (%) | %64.53 | %42.55 | Kalibrasyon farkı: %28.63 → %6.65 |
| **PR-AUC** | **0.6163** | **0.5681** | **-0.0482** |
| **ROC-AUC** | **0.7265** | **0.704** | **-0.0225** |
| **Brier Score** ↓ | **0.28882** | **0.20936** | **-%27.51** |
| **ECE (10-Bin)** ↓ | **0.28629** | **0.09053** | **-%68.38** |
| **Birleşik WAPE (%)** ↓ | **%175.99** | **%123.34** | **-52.65 puan** |
| **MAE (Adet)** ↓ | **6.6623** | **4.6691** | **-%29.92** |
| **Drift Alarm Durumu** | `RETRAIN_RECOMMENDED` | `RESOLVED (Yeni Rejime Adapte Edildi)` | — |
