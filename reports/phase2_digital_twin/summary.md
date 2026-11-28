# EQUORA Bileşen 4 — Kapalı Döngü Digital Twin & Drift Raporu

## 1. Simülasyon Kurulumu
- **Simülasyon Süresi:** `60 gün` (`2026-11-25` .. `2027-01-23`, 3 şube × 84 ürün = 252 raf noktası)
- **Ortak Rastgele Sayılar (CRN):** Tüm 3 senaryo birebir aynı başlangıç stoğu, hava şokları ve temel talep çekimleriyle koşmuştur.
- **Negatif Stok Kontrolü:** Toplam ihlal = **`0`** (`0` ihlal doğrulandı)

## 2. 60 Günlük 3 Senaryo Karşılaştırması
| Senaryo | Brüt Gelir (TL) | Market Net (TL) | Komisyon (TL) | Net Kâr (TL) | **Sosyal-Eko. (TL)** | Fire (Adet) | Fire Azalışı | Fire CO2 (kg) | Stoksuzluk Oranı | Kayıp Satış |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| BASELINE_NO_ACTION | 18,117,052.10 | 18,117,052.10 | 0.00 | 3,352,040.32 | 2,998,739.70 | 30,403 | +0.00% | 141,320.2 | %1.15 | 1,338 |
| EQUORA_PRICING_ONLY | 18,189,200.38 | 17,507,579.37 | 681,621.01 | 2,154,602.01 | 2,561,201.41 | 22,910 | +24.65% | 110,008.7 | %1.59 | 1,848 |
| **EQUORA_FULL** | 18,080,003.75 | 17,515,720.23 | 564,283.52 | 3,358,255.09 | **3,757,170.23** | 14,853 | +51.15% | 66,147.4 | %2.67 | 3,127 |

## 3. Kapalı Döngü Feedback-Loop & Concept Drift Analizi (Haftalık PSI / PR-AUC / WAPE)

### Senaryo: `BASELINE_NO_ACTION`
- **Referans Faz 1 PR-AUC (`DTE 2..4`):** `0.8264` | **Max Haftalık PSI:** `0.5470` | **Min Haftalık PR-AUC:** `0.7868` | **Ort. WAPE:** `%84.88` | **Retrain Uyarısı:** **`EVET (Yeniden Eğitim Önerilir)`**

| Hafta | Gün Aralığı | Gözlem | Gerçek Fire % | PSI (`risk_index`) | PSI (`vel_7d`) | PR-AUC | Brier | WAPE (%) | Retrain? |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| H1 | 1-7 | 922 | %55.0 | 0.1600 | 0.0283 | 0.8150 | 0.2067 | %88.3 | OK |
| H2 | 8-14 | 908 | %70.5 | 0.2890 | 0.0114 | 0.8653 | 0.1737 | %69.2 | UYARI |
| H3 | 15-21 | 864 | %69.2 | 0.5470 | 0.0462 | 0.8891 | 0.1700 | %68.8 | UYARI |
| H4 | 22-28 | 886 | %69.0 | 0.5270 | 0.0418 | 0.8943 | 0.1643 | %64.1 | UYARI |
| H5 | 29-35 | 893 | %61.2 | 0.3449 | 0.0401 | 0.8566 | 0.1963 | %70.6 | UYARI |
| H6 | 36-42 | 898 | %57.4 | 0.2540 | 0.0070 | 0.8262 | 0.2147 | %90.2 | UYARI |
| H7 | 43-49 | 928 | %59.5 | 0.2427 | 0.0077 | 0.7974 | 0.2189 | %77.5 | UYARI |
| H8 | 50-56 | 872 | %61.1 | 0.2037 | 0.0192 | 0.8621 | 0.1864 | %74.5 | UYARI |
| H9 | 57-60 | 110 | %29.1 | 0.1046 | 0.0926 | 0.7868 | 0.2817 | %160.6 | OK |

### Senaryo: `EQUORA_PRICING_ONLY`
- **Referans Faz 1 PR-AUC (`DTE 2..4`):** `0.8264` | **Max Haftalık PSI:** `0.2825` | **Min Haftalık PR-AUC:** `0.6480` | **Ort. WAPE:** `%128.88` | **Retrain Uyarısı:** **`EVET (Yeniden Eğitim Önerilir)`**

| Hafta | Gün Aralığı | Gözlem | Gerçek Fire % | PSI (`risk_index`) | PSI (`vel_7d`) | PR-AUC | Brier | WAPE (%) | Retrain? |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| H1 | 1-7 | 942 | %44.9 | 0.1333 | 0.0421 | 0.6965 | 0.2649 | %138.2 | UYARI |
| H2 | 8-14 | 946 | %55.2 | 0.1420 | 0.0657 | 0.7533 | 0.2399 | %112.7 | UYARI |
| H3 | 15-21 | 899 | %58.8 | 0.2825 | 0.0233 | 0.7995 | 0.2209 | %96.1 | UYARI |
| H4 | 22-28 | 927 | %53.3 | 0.2465 | 0.0257 | 0.7875 | 0.2376 | %95.2 | UYARI |
| H5 | 29-35 | 920 | %48.1 | 0.1766 | 0.0220 | 0.7497 | 0.2657 | %112.1 | UYARI |
| H6 | 36-42 | 958 | %42.3 | 0.0841 | 0.0746 | 0.6480 | 0.2888 | %135.9 | UYARI |
| H7 | 43-49 | 942 | %50.9 | 0.1099 | 0.0687 | 0.7218 | 0.2524 | %125.5 | UYARI |
| H8 | 50-56 | 906 | %49.5 | 0.1276 | 0.0630 | 0.7375 | 0.2638 | %115.6 | UYARI |
| H9 | 57-60 | 122 | %22.1 | 0.1774 | 0.1499 | 0.7354 | 0.3502 | %228.7 | UYARI |

### Senaryo: `EQUORA_FULL`
- **Referans Faz 1 PR-AUC (`DTE 2..4`):** `0.8264` | **Max Haftalık PSI:** `0.1270` | **Min Haftalık PR-AUC:** `0.5787` | **Ort. WAPE:** `%183.62` | **Retrain Uyarısı:** **`EVET (Yeniden Eğitim Önerilir)`**

| Hafta | Gün Aralığı | Gözlem | Gerçek Fire % | PSI (`risk_index`) | PSI (`vel_7d`) | PR-AUC | Brier | WAPE (%) | Retrain? |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| H1 | 1-7 | 920 | %34.1 | 0.0733 | 0.0353 | 0.5947 | 0.2940 | %185.7 | UYARI |
| H2 | 8-14 | 949 | %43.8 | 0.0602 | 0.0430 | 0.6659 | 0.2671 | %152.6 | UYARI |
| H3 | 15-21 | 880 | %47.6 | 0.1270 | 0.0224 | 0.7184 | 0.2620 | %134.0 | UYARI |
| H4 | 22-28 | 939 | %43.6 | 0.1212 | 0.0136 | 0.7186 | 0.2641 | %140.5 | UYARI |
| H5 | 29-35 | 933 | %38.2 | 0.0419 | 0.0162 | 0.6922 | 0.2732 | %170.0 | UYARI |
| H6 | 36-42 | 956 | %33.6 | 0.0920 | 0.0470 | 0.5787 | 0.2990 | %191.7 | UYARI |
| H7 | 43-49 | 974 | %36.0 | 0.0579 | 0.0412 | 0.5874 | 0.2857 | %180.5 | UYARI |
| H8 | 50-56 | 925 | %40.8 | 0.0608 | 0.0559 | 0.6309 | 0.2825 | %151.5 | UYARI |
| H9 | 57-60 | 162 | %16.1 | 0.0670 | 0.1050 | 0.6143 | 0.2954 | %346.3 | UYARI |
