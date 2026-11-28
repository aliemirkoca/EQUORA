# EQUORA Faz 2A.2 — RL Dinamik İndirim Motoru Değerlendirme Raporu

## 1. Eğitim, Gözlem Uzayı ve Çıkar Çatışmasız Amaç Özeti
- **Politika Versiyonu:** `maskable_ppo_v2` (`21` boyutlu durum uzayı, ayrık `pi=[128,128]` / `vf=[128,128]`)
- **Birincil Ajan:** `MaskablePPO` (`350,000` adım, `1213.0 sn`, en iyi Val Checkpoint: adım `300,000` -> `2,452,952.98 TL`)
- **Kıyaslama Ajanı:** `DQN` (`120,000` adım, `364.1 sn`)
- **3'lü Kronolojik Bölme:** Train `5,866` (`2026-05-29..2026-09-18`) | Val `1,354` (`2026-09-18..2026-10-14`) | Test `1,805` (`2026-10-14..2026-11-21`) | Kesişim: **`0`**
- **Kısıtlar:** `DTE 4 -> 2` | Monotonluk: `True` (İhlal: **`0`**) | Churn Cezası: `0.003` | Faz 1 Kapısı: `theta* = 0.54`
- **Çıkar Çatışmasız Komisyon Modeli:** Müşteri ödemesi (`gross_revenue_tl`) içinden `%8` EQUORA komisyonu ayrılır; birincil amaç fonksiyonu: `Sosyal-Ekonomik Değer = Gross Gelir - Artık Fire * 0.35 - Artık CO2 * 2.50 TL/kg`.

## 2. Out-of-Time Test Politika Yarışı (Ortak Rastgele Sayılar — CRN)
| Politika | Brüt Gelir (TL) | Market Net (TL) | Komisyon (TL) | Net Eko. (TL) | **Sosyal-Eko. (TL)** | Artık Fire | Fire Azalışı | Önlenen CO2 (kg) | Ort. İnd. |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| NoDiscountPolicy | 5,093,960.10 | 5,093,960.10 | 0.00 | 3,600,234.93 | 3,243,340.43 | 30,822 | +0.00% | 0.0 | %0.0 |
| StaticRulePolicy | 5,089,952.06 | 4,987,486.01 | 102,466.05 | 3,706,896.40 | 3,374,802.43 | 28,240 | +8.38% | 9,920.2 | %5.3 |
| Phase1MLFixedDiscountPolicy | 5,072,872.63 | 4,777,460.67 | 295,411.96 | 3,885,601.41 | 3,601,796.07 | 25,065 | +18.68% | 29,235.7 | %12.1 |
| MyopicExpectedValuePolicy | 4,322,156.25 | 4,086,981.60 | 235,174.65 | 3,352,785.08 | 3,119,681.04 | 20,679 | +32.91% | 49,516.2 | %26.4 |
| **MaskablePPO** | 5,073,111.10 | 4,777,680.13 | 295,430.97 | 3,824,393.98 | **3,524,759.69** | 25,618 | +16.88% | 22,904.1 | %11.2 |
| DQN_Benchmark | 4,987,873.30 | 4,764,829.39 | 223,043.91 | 3,785,676.47 | 3,496,587.57 | 24,659 | +20.00% | 27,122.2 | %12.9 |

## 3A. İstatistiksel Anlamlılık: MaskablePPO vs. NoDiscountPolicy (Eşleştirilmiş t-Test)
| Metrik (Epizot Başına Fark) | Ortalama Fark | %95 Güven Aralığı | t-İstatistiği | p-Değeri | Anlamlı (p<0.05) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `social_economic_tl` | +155.9109 | [+67.1355, +244.6864] | 3.44 | `5.901e-04` | EVET |
| `net_economic_tl` | +124.1878 | [+42.1007, +206.2749] | 2.97 | `3.064e-03` | EVET |
| `gross_revenue_tl` | -11.5507 | [-70.6583, +47.5569] | -0.38 | `7.018e-01` | HAYIR |
| `waste_units_reduced` | +2.8831 | [+2.6020, +3.1642] | 20.10 | `2.928e-81` | EVET |
| `co2_kg_prevented` | +12.6892 | [+9.7384, +15.6401] | 8.43 | `7.060e-17` | EVET |

## 3B. İstatistiksel Anlamlılık: MaskablePPO vs. Phase1MLFixedDiscountPolicy (Eşleştirilmiş t-Test)
| Metrik (Epizot Başına Fark) | Ortalama Fark | %95 Güven Aralığı | t-İstatistiği | p-Değeri | Anlamlı (p<0.05) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `social_economic_tl` | -42.6794 | [-122.7925, +37.4336] | -1.04 | `2.965e-01` | HAYIR |
| `net_economic_tl` | -33.9099 | [-107.0657, +39.2458] | -0.91 | `3.637e-01` | HAYIR |
| `gross_revenue_tl` | +0.1321 | [-49.7853, +50.0495] | 0.01 | `9.959e-01` | HAYIR |
| `waste_units_reduced` | -0.3064 | [-0.5165, -0.0963] | -2.86 | `4.311e-03` | EVET |
| `co2_kg_prevented` | -3.5078 | [-6.4337, -0.5819] | -2.35 | `1.889e-02` | EVET |

## 4. Kategori Bazlı RL Kurtarma Oranları (Smart Reorder Girdisi)
| Kategori | RL Salvage Ratio |
| :--- | :---: |
| Et & Tavuk | `%14.04` |
| Fırın & Unlu Mamul | `%13.87` |
| Hazır Gıda | `%18.45` |
| Meyve & Sebze | `%19.20` |
| Süt & Süt Ürünleri | `%14.57` |
| Şarküteri | `%10.96` |

## 5. Hassasiyet ve Stres Testleri (Out-of-Time Test)

### SKT Gün Sonuna Kadar İndirim (DISCOUNT_STOP_DTE=0)
| Politika | Brüt Gelir (TL) | Komisyon (TL) | Net Eko. (TL) | **Sosyal-Eko. (TL)** | Artık Fire | Fire Azalışı | Önlenen CO2 (kg) | Ort. İnd. |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| NoDiscountPolicy | 7,803,794.00 | 0.00 | 7,258,510.70 | 7,123,055.63 | 9,903 | +0.00% | 0.0 | %0.0 |
| StaticRulePolicy | 7,037,211.31 | 245,765.94 | 6,721,983.11 | 6,640,994.39 | 5,208 | +47.41% | 21,786.5 | %13.9 |
| Phase1MLFixedDiscountPolicy | 7,077,971.14 | 439,360.82 | 6,815,139.66 | 6,746,547.97 | 4,615 | +53.40% | 26,745.4 | %14.4 |
| MyopicExpectedValuePolicy | 6,783,401.57 | 409,901.30 | 6,566,083.35 | 6,512,275.92 | 4,008 | +59.53% | 32,659.1 | %16.2 |
| **MaskablePPO** | 7,318,392.94 | 458,594.88 | 6,983,262.87 | **6,896,344.25** | 5,625 | +43.20% | 19,414.6 | %11.7 |

### Stratejik Tüketici Yamyamlaşma Stresi (CANNIBALIZATION=0.15)
| Politika | Brüt Gelir (TL) | Komisyon (TL) | Net Eko. (TL) | **Sosyal-Eko. (TL)** | Artık Fire | Fire Azalışı | Önlenen CO2 (kg) | Ort. İnd. |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| NoDiscountPolicy | 5,045,595.30 | 0.00 | 3,534,942.45 | 3,174,417.32 | 30,876 | +0.00% | 0.0 | %0.0 |
| StaticRulePolicy | 5,027,923.28 | 99,167.23 | 3,619,549.35 | 3,281,846.03 | 28,411 | +7.98% | 9,128.7 | %5.2 |
| Phase1MLFixedDiscountPolicy | 5,007,546.24 | 282,534.92 | 3,778,464.40 | 3,480,247.32 | 25,434 | +17.63% | 24,923.2 | %12.1 |
| MyopicExpectedValuePolicy | 4,264,541.53 | 222,974.61 | 3,233,089.64 | 2,986,683.60 | 21,682 | +29.78% | 45,647.6 | %26.3 |
| **MaskablePPO** | 5,067,529.49 | 287,333.62 | 3,806,833.09 | **3,503,100.63** | 25,763 | +16.56% | 22,717.1 | %11.1 |
