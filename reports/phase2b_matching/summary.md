# EQUORA Faz 2B — Coğrafi & Adil Yardım Kuruluşu Eşleştirme Raporu

- **Snapshot Tarihi:** `2026-11-24`
- **Ağırlıklar:** Mesafe `0.45` · Adalet `0.35` · Aciliyet `0.2`
- **Eşleşen Hacim:** `239` parti / `2479` paket (**%100.0** kapsama) · `~3685.1` öğün · `12897.45 kg CO₂e`

## En Yakına Yığ (Naive Baseline) vs. EQUORA MILP Adil Eşleştirme

| Metrik | En Yakına Yığ (Naive) | EQUORA Adil MILP | İyileşme |
|---|---:|---:|---:|
| **Eşleşen Kurum Sayısı** | 3 / 14 | **14 / 14** | Geniş erişim |
| **Günlük Dağıtım Gini ↓** | 0.8028 | **0.2987** | **+0.5041** |
| **7 Günlük Kümülatif Gini ↓** | 0.5295 | **0.2390** | **+0.2905** |
| **Kapasite Aşan Kurum ↓** | 3 (1709 fazla paket) | **0 (0)** | **-%100 aşım** |
| **Soğuk Zincir İhlali ↓** | 0 | **0** | Sert kısıt |
| **Mesafe İhlali ↓** | — | **0** | Sert kısıt |
| **Ortalama Teslimat Mesafesi** | 0.89 km | **2.28 km** | Dengeli rota |

## Kurum Bazlı Dağıtım Özeti

| Kurum | İlçe | Tip | Lojistik | Atanan / Kapasite |
|---|---|---|---|---:|
| Kadıköy Sosyal Market & Gıda Bankası | Kadıköy | `FOOD_BANK` | +4°C | 280 / 280 (%100.0) |
| Beşiktaş Dayanışma Gıda Bankası | Beşiktaş | `FOOD_BANK` | +4°C | 1 / 260 (%0.4) |
| Üsküdar İyilik Gıda Bankası | Üsküdar | `FOOD_BANK` | +4°C | 243 / 250 (%97.2) |
| Ataşehir Bölge Gıda Bankası | Ataşehir | `FOOD_BANK` | +4°C | 289 / 310 (%93.2) |
| Şişli Komşu Gıda Bankası | Şişli | `FOOD_BANK` | +4°C | 270 / 270 (%100.0) |
| Kadıköy Belediye Aşevi | Kadıköy | `SOUP_KITCHEN` | +4°C | 37 / 240 (%15.4) |
| Üsküdar Valide Sultan Aşevi | Üsküdar | `SOUP_KITCHEN` | +4°C | 230 / 230 (%100.0) |
| Beşiktaş Halk Aşevi | Beşiktaş | `SOUP_KITCHEN` | +4°C | 220 / 220 (%100.0) |
| Beyoğlu Kasımpaşa Sosyal Aşevi | Beyoğlu | `SOUP_KITCHEN` | Standart | 108 / 190 (%56.8) |
| Göztepe KYK Öğrenci Yurdu Mutfağı | Kadıköy | `DORM_CANTEEN` | +4°C | 240 / 240 (%100.0) |
| Ortaköy Üniversite Yurdu Kantini | Beşiktaş | `DORM_CANTEEN` | +4°C | 210 / 210 (%100.0) |
| Altunizade Öğrenci Destek Mutfağı | Üsküdar | `DORM_CANTEEN` | Standart | 180 / 180 (%100.0) |
| Maltepe Geçici Barınma & Destek Evi | Maltepe | `SHELTER` | Standart | 1 / 170 (%0.6) |
| Kuzguncuk Acil Gıda & Barınma Noktası | Üsküdar | `SHELTER` | +4°C | 170 / 170 (%100.0) |
