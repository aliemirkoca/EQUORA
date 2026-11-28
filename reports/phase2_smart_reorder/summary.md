# EQUORA Bileşen 3 — Akıllı Yeniden Sipariş (Perishable Newsvendor) Raporu

## 1. Genel Özet
- **Referans Tarihi:** `2026-11-24` (Son `60` günlük talep & fire verisi)
- **Optimize Edilen (Şube × Ürün) Çifti:** `252` (tümü `case_pack` katı & `[0.65x, 1.20x]` bandında)
- **Ortalama Sipariş Adedi Değişimi:** **`-8.47%`**
- **Beklenen Aylık Fire Azaltımı (Kaynakta):** **`4,409.0` adet**
- **Beklenen Aylık Net Maliyet Tasarrufu:** **`491,535.67 TL`**
- **Beklenen Aylık Önlenen Karbon Salımı:** **`23,611.23 kg CO2e`**

## 2. Kategori Bazlı Özet
| Kategori | Şube×SKU | Mevcut Ort. | Önerilen Ort. | Değişim | Geçmiş Fire | Aylık Tasarruf (Adet) | Aylık Tasarruf (TL) | Aylık CO2 (kg) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Et & Tavuk | 42 | 44.0 | 38.1 | -13.0% | %18.0 | 1,104.6 | 314,440.23 | 17,346.1 |
| Süt & Süt Ürünleri | 42 | 86.1 | 78.6 | -8.3% | %13.8 | 630.2 | 62,925.05 | 3,177.6 |
| Fırın & Unlu Mamul | 42 | 47.6 | 42.6 | -10.7% | %14.6 | 1,344.3 | 34,539.45 | 820.2 |
| Meyve & Sebze | 42 | 65.9 | 62.8 | -4.6% | %12.3 | 672.1 | 27,972.26 | 540.5 |
| Şarküteri | 42 | 65.3 | 62.2 | -4.6% | %15.1 | 198.9 | 27,507.36 | 1,244.1 |
| Hazır Gıda | 42 | 34.1 | 30.7 | -9.6% | %15.4 | 458.9 | 24,151.32 | 482.8 |

## 3. En Yüksek Aylık Tasarruf Potansiyelli Top 10 (Şube × Ürün)
| Şube | Ürün Adı | Kategori | Mevcut | Önerilen (RP) | Değişim | Aylık Tasarruf (TL) |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: |
| S1 | DANA KUSBASI | Et & Tavuk | 57.7 | **45** (15) | -22.0% | 22,428.66 |
| S2 | DANA GULAS | Et & Tavuk | 62.5 | **51** (18) | -18.4% | 20,389.69 |
| S1 | DANA GULAS | Et & Tavuk | 76.4 | **66** (21) | -13.6% | 18,350.72 |
| S2 | DANA ANTRIKOT | Et & Tavuk | 48.0 | **39** (12) | -18.8% | 15,709.44 |
| S1 | SENPILIC IZGARA TAVA | Et & Tavuk | 47.0 | **33** (12) | -29.8% | 15,522.10 |
| S1 | DANA ANTRIKOT | Et & Tavuk | 60.3 | **51** (15) | -15.4% | 14,757.36 |
| S1 | DANA SOTE | Et & Tavuk | 53.5 | **45** (15) | -15.8% | 14,757.36 |
| S1 | ISLENMIS KUZU PIRZOL | Et & Tavuk | 39.8 | **33** (12) | -17.1% | 13,648.29 |
| S3 | DANA GULAS | Et & Tavuk | 45.5 | **39** (12) | -14.2% | 11,418.22 |
| S3 | DANA SOTE | Et & Tavuk | 36.9 | **30** (9) | -18.7% | 10,949.01 |
