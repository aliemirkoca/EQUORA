<div align="center">

<img src="docs/assets/equora-banner.svg" alt="EQUORA — Akıllı Gıda Kurtarma, Dinamik Fiyatlama ve Market İkizi" width="100%" />

<br /><br />

![Python](https://img.shields.io/badge/Python-3.13-1F4D36?style=for-the-badge&logo=python&logoColor=8FD3A8)
![Polars](https://img.shields.io/badge/Polars-LazyFrame-2F7D4F?style=for-the-badge&logo=polars&logoColor=white)
![LightGBM](https://img.shields.io/badge/LightGBM-Hurdle_ML_%2B_TreeSHAP-1F4D36?style=for-the-badge)
![MaskablePPO](https://img.shields.io/badge/SB3_Contrib-MaskablePPO_RL-F08A3C?style=for-the-badge&logoColor=1A1208)
![FastAPI](https://img.shields.io/badge/FastAPI-REST_API-2F7D4F?style=for-the-badge&logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React_%2B_TypeScript-Vite_%2B_Tailwind-1F4D36?style=for-the-badge&logo=react&logoColor=8FD3A8)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-equora__db-2F7D4F?style=for-the-badge&logo=postgresql&logoColor=white)
![Tests](https://img.shields.io/badge/pytest-16%2F16_Passing-2F7D4F?style=for-the-badge&logo=pytest&logoColor=white)

<br />

**[Neden EQUORA?](#1-neden-equora--problem-ve-çözüm-hikâyesi)** ·
**[Modeller Ne Yapar?](#2-yapay-zekâ-ve-optimizasyon-modelleri-ne-yapar)** ·
**[Sistem Mimarisi](#3-sistem-mimarisi--katman-katman-işleyiş)** ·
**[Ekran Ekran Tur](#4-ekran-ekran-uygulama-turu)** ·
**[Deney Sonuçları](#5-doğrulanmış-deney-sonuçları-jüri-özeti)** ·
**[Hızlı Başlangıç](#6-3-adımda-hızlı-başlangıç)** ·
**[Faz 2B Vizyonu](#8-sıradaki-büyük-final--faz-2b-yol-haritası)**

</div>

---

### Tek Bakışta EQUORA

| 60 Günlük Kapalı Döngü Fire Azalımı | Önlenen Karbon Ayak İzi (60G) | 48 Saat Erken TL Yakalama | Retrain Sonrası Kalibrasyon İyileşmesi |
| :---: | :---: | :---: | :---: |
| **-%51.15** | **75.2 ton CO₂e** | **%97.56** | **-%68.38 ECE** |
| `30.403 → 14.853 adet` (`EQUORA_FULL`) | `+₺758.431` sosyal-ekonomik katkı | Hurdle `PR-AUC 0.9061` · `0` sızıntı | Brier `-%27.51` · WAPE `-52.65 puan` |

> **EQUORA** (*Equity & Resource Allocation*), bozulabilir perakende gıda tedarik zincirinde **son tüketim tarihi (SKT)** yaklaşan ürünleri çöpe gitmeden 48–96 saat önce yakalayan, **pekiştirmeli öğrenme (RL)** ile dinamik fiyatlayarak kârını kurtaran, **Perishable Newsvendor** ile fazla siparişi kaynağında önleyen ve indirim sonrası elde kalacak artık stoğu sosyal yardım havuzuna yönlendiren uçtan uca bir **B2B Market AI + MLOps** platformudur.

---

## 1. Neden EQUORA? — Problem ve Çözüm Hikâyesi

Perakende gıda zincirlerinde taze et, süt, şarküteri, fırın ve manav reyonları her gün üç yapısal kör noktayla boğuşur:

1. **Geç Fark Etme (Reaktif Operasyon):** SKT'si yaklaşan bir parti çoğu zaman rafta son 24 saatte fark edilir; o noktada ne indirimle eritilebilir ne de lojistik olarak güvenle bağışlanabilir.
2. **Rastgele İndirimle Kâr Yakma:** Önündeki **FEFO (First Expired, First Out)** kuyruğunu ve talep hızını bilmeden sabit `%30–%50` etiket basmak, zaten tam fiyattan satılacak ürünlerin marjını gereksiz yere eritir.
3. **Rebound (Geri Tepme) Etkisi:** Yalnızca indirim yapmak tek başına yetmez — indirimle raf daha hızlı boşaldığında market aynı eski yüksek miktarla yeniden sipariş verirse israf döngüsü beslenmeye devam eder.

### Bir Ürün Partisinin EQUORA'daki 5 Günlük Yolculuğu

Somut bir **Dana Kuşbaşı** partisinin Şube 1 (Merkez · Kadıköy) rafındaki yolculuğu, EQUORA'nın tüm katmanlarını tek akışta özetler:

```text
[Gün 0 · Mal Kabul & FEFO]
  45 adetlik parti (raf ömrü: 4 gün) rafa girer; önünde daha eski SKT'li 12 adetlik bir kuyruk vardır.
  └─▶ Polars pipeline kuyruk dahil efektif stoğu (57 adet) ve 7 günlük satış hızını anlık izler.

[DTE 4 → 2 · Erken Uyarı & Dinamik İndirim]
  Parti 2. gününde hâlâ yavaş eriyordur (Boyutsuz Risk İndeksi > 1.8).
  ├─▶ Faz 1 Hurdle ML: %89 elde kalma olasılığı ve 18 adet beklenen fire uyarısı üretir.
  ├─▶ TreeSHAP XAI: Şube müdürüne "Mevcut satış hızı SKT'ye yetişmiyor; önde eski kuyruk var" gerekçesini sunar.
  └─▶ Faz 2A.2 MaskablePPO RL: %0'dan %20'ye monoton indirim önerir; ekstra satışla hem kârı hem 18+ kg CO₂e'yi kurtarır.

[DTE 1 → 0 · Sosyal Yardım Köprüsü (Faz 2B Hazır)]
  İndirim penceresi sonunda satılamadan kalacağı öngörülen artık adet (expected_residual_qty)
  otomatik olarak +4°C soğuk zincir etiketiyle canlı Bağış Havuzuna aktarılır.

[Sonraki Sipariş · Kaynakta Önleme & Kapalı Döngü MLOps]
  ├─▶ SmartReorderOptimizer (Newsvendor): Bu şubedeki geçmiş fire + RL kurtarma oranına bakarak
  │   bir sonraki siparişi 57.7 adetten 45 adede (-%22.0) indirir.
  └─▶ DriftMonitor + ClosedLoopRetrainer: Yeni düşük-fire rejimine göre modeli periyodik adapte eder.
```

---

## 2. Yapay Zekâ ve Optimizasyon Modelleri Ne Yapar?

EQUORA, tek bir kara-kutu tahmin modeli yerine birbiriyle konuşan **5 bilimsel yapay zekâ ve optimizasyon katmanı** üzerine kuruludur:

### 2.1. Faz 1 & 1.5 — İki Aşamalı Hurdle ML (`EquoraHurdleModel`) vs. Tweedie (`p* = 1.4`)
- **Ne Sorar?** *"Bu ürün partisi SKT günü geldiğinde çöpe kalacak mı ($\hat{p}$), kalırsa kaç adet kalacak ($\hat{q}$)?"*
- **Nasıl Çalışır?** Kapanmış partilerin yarısı `0` fire verirken diğer yarısı sağa çarpık pozitif tam sayılar üretir (*zero-inflated* dağılım). EQUORA, tekil regresyon yanlılığını önlemek için **Aşama 1 (`LGBMClassifier`)** + **Aşama 2 (`log1p_l2` koşullu `LGBMRegressor` + Duan Smearing)** kullanır; karar eşiğini ($\theta^* = 0.54$, parti bazlı $\theta^*_{\text{batch}} = 0.69$) asimetrik finansal maliyetle optimize eder.
- **Kanıtlanan Etki:** Out-of-Time testte `ROC-AUC 0.8496`, `PR-AUC 0.9061`, birleşik `WAPE %57.64` (Tweedie `p*=1.4`: `0.8590 PR-AUC`, `%57.89 WAPE`), **48 saat kala %97.56 TL erken yakalama** ve **53.4 ton önlenebilir CO₂e**.

### 2.2. Açıklanabilir Yapay Zekâ (`TreeSHAP + Karşı-Olgusal Gerekçe`)
- **Ne Sorar?** *"Model bu ürüne neden yüksek risk dedi ve %20 indirim yapmazsak ne kaybederiz?"*
- **Nasıl Çalışır?** Ekstra bağımlılık gerektirmeden LightGBM'in yerel C++ `pred_contrib=True` motoruyla 27 özelliğin kesin Shapley katkısını milisaniyeler içinde hesaplar ve her parti için `%0 İndirim (Bekleme)` vs. `Önerilen İndirim (d*)` karşı-olgusal (counterfactual) satış/fire/TL/CO₂ farkını Türkçe gerekçeye çevirir.
- **Kanıtlanan Etki:** 50 rastgele satırda TreeSHAP toplamsallık aksiyomu ($\phi_0 + \sum \phi_j = \text{raw\_score}$) `< 1e-4` hata sınırıyla otomatik `pytest` altında doğrulanır.

### 2.3. Faz 2A.2 — Dinamik Fiyatlama RL Ajanı (`MaskablePPO`)
- **Ne Sorar?** *"Riskli bir partide DTE 4→2 penceresinde her gün hangi indirim kademesini (`%0..%50`) seçmeliyim?"*
- **Nasıl Çalışır?** `21` boyutlu normalize durum vektörü (FEFO kuyruğu, Faz 1 $\hat{p}/\hat{q}$, satış hızı, elastikiyet, karbon gölge fiyatı) üzerinde aksiyon maskeli **MaskablePPO** eğitilir. Monoton indirim maskesi ($d_t \ge d_{t-1}$) fiyat itibarını korur; çıkar çatışmasız ödül fonksiyonu market kârı, `%8` EQUORA komisyonu ve `2.50 TL/kg` karbon değerini dengeler.
- **Kanıtlanan Etki:** 1.805 Out-of-Time test bölümünde **₺3.524.760** sosyal-ekonomik değer (`p < 0.001`), **-%16.9** fire azalımı (`p = 2.9e-81`), **22.9 ton CO₂e** tasarrufu ve temel + stres testlerinde (`DTE=0`, `%15` yamyamlaşma) **0 monotonluk ihlali**.

### 2.4. Akıllı Yeniden Sipariş (`Perishable Newsvendor`)
- **Ne Sorar?** *"Hangi şubede hangi üründen kaç koli sipariş verirsek hem çöpü kaynağında keseriz hem yok satmayız?"*
- **Nasıl Çalışır?** Faz 2A.2'den ölçülen kategori bazlı RL kurtarma oranlarını ($\gamma_{\text{RL}}$) aşırı sipariş maliyetine geri besleyen **Perishable Newsvendor** kritik fraktil modeli her şube-ürün için optimum sipariş ($Q^*$) ve yeniden sipariş noktasını (`ROP`) ilgili kategorinin koli katına (`case_pack`) ve `[0.65x, 1.20x]` bandına sığdırarak hesaplar.
- **Kanıtlanan Etki:** 252 SKU-şube çiftinde ortalama **-%8.47** sipariş kalibrasyonu ile aylık **4.409 adet** önlenen fire, **₺491.536** tasarruf ve **23.6 ton CO₂e** azaltımı.

### 2.5. 60 Günlük Digital Twin & Kapalı Döngü Retrain (`Performative Shift`)
- **Ne Sorar?** *"Fiyatlama + Akıllı Sipariş birlikte 60 gün gerçek markette çalışırsa stockout ne olur ve model kendi başarısından dolayı drift yaşar mı?"*
- **Nasıl Çalışır?** Ortak Rastgele Sayılar (**CRN**) altında `BASELINE_NO_ACTION`, `EQUORA_PRICING_ONLY` ve `EQUORA_FULL` paralel yarıştırılır. `EQUORA_FULL` fire oranını `%61 → %35.9`'a çektiğinde statik `hurdle_v1` modelinde **Performative Shift** oluşur; `DriftMonitor` bunu haftalık PSI/PR-AUC ile yakalar ve `ClosedLoopRetrainer`, Gün `1..30` yeni rejim verisini (`ağırlık=1.00`) tarihsel eğitimle (`ağırlık=0.30`) harmanlayarak `models/hurdle_v2_adapted/` modelini eğitir.
- **Kanıtlanan Etki:** 60 günde **-%51.15 fire**, **75.2 ton CO₂e**, **+₺758.431** sosyal-ekonomik artış (`%2.67` stockout, `0` negatif stok); Gün `31..60` Out-of-Time penceresinde Retrain sonrası **Brier -%27.51**, **ECE -%68.38** ve **WAPE -52.65 puan** toparlanma.

---

## 3. Sistem Mimarisi — Katman Katman İşleyiş

```mermaid
flowchart TB
    DB["PostgreSQL equora_db (products & stock_movements)"] --> DP["Veri Katmani: Polars LazyFrame + FEFO Kuyrugu"]
    DP --> ML["Faz 1 & 1.5: EquoraHurdleModel + TreeSHAP"]
    ML --> RL["Faz 2A.2: MaskablePPO Dinamik Fiyatlama (21-dim)"]
    RL --> SR["Faz 2: Perishable Newsvendor Akilli Siparis"]
    ML --> DT["Faz 2: 60G CRN Digital Twin + DriftMonitor"]
    RL --> DT
    SR --> DT
    DT --> MLOps["Faz 3B: ClosedLoopRetrainer (hurdle_v2_adapted)"]
    ML --> API["Faz 3A: FastAPI REST API (PG-First + Parquet Fallback)"]
    RL --> API
    SR --> API
    DT --> API
    MLOps --> API
    API --> UI["Faz 3A/3B: React + TypeScript + Recharts B2B Panel"]
```

### Katman Sorumlulukları

| Modül / Klasör | Ana Sınıf / Dosya | Sorumluluk |
| :--- | :--- | :--- |
| `src/data_pipeline/` | `FefoInventorySimulator`, `db_loader.py` | 3 şube × 84 SKU gerçekçi FEFO stok hareketleri ve PostgreSQL yükleme |
| `src/ml_pipeline/` | `EquoraHurdleModel`, `TweedieWasteBenchmark`, `CO2ImpactCalculator` | Sızıntısız 27-özellik Polars pipeline, Hurdle vs Tweedie, ekonomik eşik ve LCA CO₂ |
| `src/explainability/` | `EquoraShapExplainer`, `DiscountDecisionExplainer` | LightGBM C++ TreeSHAP ve karşı-olgusal Türkçe karar gerekçesi üretimi |
| `src/rl_pricing/` | `EquoraDiscountEnv`, `MaskablePPO`, `RLPolicyEvaluator` | 21-boyutlu Gymnasium ortamı, monoton maskeli RL eğitimi ve 6'lı politika yarışı |
| `src/inventory_opt/` | `SmartReorderOptimizer` | RL kurtarma oranlı Perishable Newsvendor sipariş ve ROP optimizasyonu |
| `src/digital_twin/` | `EquoraDigitalTwin`, `DriftMonitor`, `ClosedLoopRetrainer` | 60G CRN kapalı döngü ikiz, haftalık PSI/PR-AUC drift ve adaptif retrain |
| `src/api/` | `EquoraDataRepository`, `LiveTwinSessionManager`, `main.py` | Saf Polars 12 REST endpoint, kalıcı `manager_action_logs` ve canlı Twin oturumu |
| `frontend/` | `AppHeader`, 4 Ana Ekran + `DonationPoolPreviewPage` | Sıcak eco-retail tasarım sistemi (`#FBF6EC`, `#1F4D36`), 3 demo rolü ve etkileşimli grafikler |

> **Dayanıklılık (PostgreSQL-First + Otomatik Parquet Fallback):** Backend öncelikle yerel PostgreSQL `equora_db` veritabanına bağlanır ve yönetici onaylarını `manager_action_logs` tablosuna yazar. PostgreSQL kapalıysa sunucu çökmeden otomatik olarak `data/` altındaki Parquet dosyalarına ve yerel JSON aksiyon günlüğüne geçerek aktif veri kaynağını üst barda şeffafça gösterir.

---

## 4. Ekran Ekran Uygulama Turu

### Ekran 1 — Risk Tahmini & RL Dinamik İndirim Masası
Mağaza yöneticisinin sabah açtığı ana karar ekranıdır. `GET /api/dashboard/risk-recommendations` üzerinden 276 aktif partiyi risk olasılığına göre sıralar; her satırda Faz 1 risk çubuğu, Faz 2A.2 `MaskablePPO` indirim rozeti ve sağ koyu yeşil kartta **Faz 2B Bağış Havuzu** canlı özetini sunar.

![Ekran 1 — Risk Tahmini ve RL Dinamik İndirim Masası](docs/screenshots/01_risk_pricing.png)

- **Tek Tıkla Human-in-the-Loop Onay:** `İndirimi uygula`, `Bağışa ayır`, `Özel %` oran belirleme ve `Geri al` aksiyonları PostgreSQL `manager_action_logs` tablosuna kalıcı olarak kaydedilir.
- **Çok Boyutlu Filtreleme:** Üst bardan şube seçimi, kategori hapları, aksiyon filtreleri (`RL İndirim Önerili`, `Bağış / Acil`, `İzleme`, `Onaylananlar`) ve anlık metin araması birlikte çalışır.
- **Toplu Onay Köprüsü:** Sağ koyu yeşil karttan bekleyen tüm RL indirim önerileri tek butonla (`POST /api/dashboard/actions/bulk-approve`) onaylanabilir.

---

### Açıklanabilir AI — `Neden? (AI)` TreeSHAP & Karşı-Olgusal Çekmece
Hiçbir şube müdürü gerekçesini görmediği bir yapay zekâ kararına körü körüne güvenmez. Herhangi bir üründe **`Neden? (AI)`** tıklandığında o partiye özel TreeSHAP faktörleri ve `%0` vs. önerilen indirim karşılaştırması satır içinde açılır.

![Ekran 1b — Açık TreeSHAP ve Karşı-Olgusal Gerekçe Çekmecesi](docs/screenshots/01b_xai_shap_drawer.png)

- **En Etkili 3 Risk Faktörü (TreeSHAP):** Örneğin `HAVUC` partisinde `Boyutsuz Risk İndeksi (+2.21)`, `Kalan Hafta Sonu Günü (+0.33)` ve `Kalan Stok Oranı (+0.30)` net Türkçe açıklamayla gösterilir.
- **Karşı-Olgusal Etki (`%0` vs. `%20`):** İndirim yapılmazsa `7,8 adet` satış / `47,2 adet` fire; `%20` indirimle `10,0 adet` satış / `45,0 adet` artık (`+2,2 adet` ek satış, `+₺47,5` net değer ve `1,99 kg CO₂e` tasarrufu) yan yana sunulur.

---

### Ekran 2 — Akıllı Yeniden Sipariş (Perishable Newsvendor)
İsrafı rafta değil **sipariş masasında** kesen ekrandır (`GET /api/smart-reorder` ve `POST /api/smart-reorder/approve`). 6 kategori genelinde mevcut sipariş alışkanlığı ile optimum Newsvendor ($Q^*$) karşılaştırmasını ve 252 SKU-şube planını sunar.

![Ekran 2 — Akıllı Yeniden Sipariş (Perishable Newsvendor)](docs/screenshots/02_smart_reorder.png)

- **Kategori Karşılaştırma Grafiği & Tasarruf Dağılımı:** Özellikle yüksek karbon ve maliyetli *Et & Tavuk* (`-13,0%`, `₺314.440/ay`) ve *Süt & Süt Ürünleri* (`-8,3%`, `₺62.925/ay`) fırsatlarını anında öne çıkarır.
- **Koli Kısıtlı & Şeffaf Plan:** Her satırda mevcut ortalama, önerilen $Q^*$, `ROP`, geçmiş fire yüzdesi ve bilgi (`i`) ikonuyla Newsvendor kritik fraktil gerekçesi yer alır.
- **Tekil veya Toplu Onay:** Filtrelenen tüm şube/kategori planı tek tıkla onaylanabilir.

---

### Ekran 3 — 60 Günlük Kapalı Döngü Digital Twin, Drift & Retrain Kanıtı
Yönetim ve jüri için tüm sistemin 60 gün boyunca gerçek stok ve talep şokları altında nasıl davrandığını kanıtlayan canlı laboratuvar ekranıdır (`GET /api/twin/state`, `POST /api/twin/next-day`, `GET /api/twin/retrain-report`, `POST /api/twin/retrain`).

![Ekran 3 — 60 Günlük Digital Twin, Performative Drift ve Retrain Kanıtı](docs/screenshots/03_digital_twin.png)

- **Hazır 60G Koşu + Canlı Adım-Adım Mod:** İlk açılışta sıfır bekleme ile 60 günlük CRN sonuçları yüklenir; **Canlı Adım-Adım Mod**'a geçip `+1 Gün İlerlet` / `+7 Gün İlerlet` ile gerçek `MaskablePPO` motoru gün gün koşturulabilir (`0 negatif stok`).
- **4 Zaman Serisi Grafiği:** Kümülatif fire adedi, sosyal-ekonomik değer (`₺`), önlenen karbon salımı (`ton CO₂e`) ve günlük stockout (`%`) 3 senaryo için yan yana izlenir.
- **Performative Drift & Kapalı Döngü Retrain Kartı:** Haftalık PSI/PR-AUC tablosunun üzerinde statik `hurdle_v1` → adaptif `hurdle_v2_adapted` geçişinin Brier (`-%27.5`), WAPE (`-52.65 puan`) ve kalibrasyon sapması (`%28.6 → %6.7`) toparlanması canlı olarak sergilenir ve tek tıkla yeniden tetiklenebilir.

---

### Ekran 4 — Bilimsel Kanıtlar & ESG Karbon Etki Paneli
Tüm bilimsel ablasyonların, istatistiksel anlamlılık testlerinin ve yaşam döngüsü karbon (LCA) eşdeğerliklerinin tek sayfada toplandığı jüri rapor ekranıdır (`GET /api/reports/overview`).

![Ekran 4 — Bilimsel Kanıtlar ve ESG Karbon Etki Paneli](docs/screenshots/04_reports_esg.png)

- **Hurdle vs. Tweedie & Global TreeSHAP Top-10:** İki aşamalı Hurdle modelinin tek aşamalı Tweedie benchmark'ına üstünlüğü ve 5.000 test gözlemi üzerindeki global özellik katkıları yan yana gösterilir.
- **6 Politikalı RL Yarışı & Stres Sekmeleri:** `Temel (DTE 4→2)`, `Stres: DTE=0 Tam Pencere` ve `Stres: Yamyamlaşma %15` sekmeleri arasında geçiş yapılabilir; eşleştirilmiş t-testi p-değerleri ve `0 monotonluk ihlali` rozeti vurgulanır.
- **ESG Karbon Eşdeğerliği (Poore & Nemecek / FAO / US EPA):** `53,4 ton` önlenebilir CO₂e'nin `314.289 km` binek araç sürüşüne ve `2.454 yetişkin ağaç/yıl` emilimine karşılık geldiği 6 kategorilik dağılımla görselleştirilir.

---

### Demo Rol Modu — `Kurum Önizleme` (Faz 2B Bağış Havuzu)
Üst bardaki **Rol Değiştirici** (`Yönetim & Jüri` | `Market Yöneticisi` | `Kurum Önizleme`) ile aynı veri tabanına farklı kullanıcı gözlerinden bakılabilir. `Kurum Önizleme` seçildiğinde, mevcut canlı `expected_residual_qty` ve bağış onaylı partiler bir aşevi veya gıda bankası gözünden sunulur.

![Rol Modu — Kurum Önizleme ve Faz 2B Bağış Havuzu](docs/screenshots/05_partner_donation_preview.png)

- **%100 Canlı Veri (Sıfır Mock):** `2.472` teslim alınabilir paket, `~3.363` tahmini öğün eşdeğeri (`0,45 kg/öğün`), `1.559` soğuk zincir gerektiren paket ve `3.951,5 kg` önlenecek CO₂e canlı veriden hesaplanır.
- **Şube Bazlı Havuz & Lojistik Filtreleri:** `Bugün Acil (DTE 0)`, `Yarın Teslim (DTE 1)` ve `Yalnızca Soğuk Zincir (+4°C)` filtreleriyle teslimat planı sadeleştirilir; sağ kartta Faz 2B anonim QR ve adil dağıtım sözleşmesi özetlenir.

---

## 5. Doğrulanmış Deney Sonuçları (Jüri Özeti)

<details open>
<summary><strong>1) Faz 1 & 1.5 — Hurdle (log1p_l2 + Duan) vs. Tweedie (p* = 1.4)</strong></summary>

| Metrik (Out-of-Time Test) | EQUORA Hurdle (`log1p_l2`) | Tweedie Benchmark (`p* = 1.4`) |
| :--- | ---: | ---: |
| **ROC-AUC** | **0.8496** | 0.8033 |
| **PR-AUC** | **0.9061** | 0.8590 |
| **Birleşik WAPE (%)** ↓ | **%57.64** | %57.89 |
| **Koşullu Fire WAPE (`q_hat`)** ↓ | **%36.94** | — |
| **48 Saat Erken Yakalama (TL / Adet / Parti)** | **%97.56** / %95.19 / %89.55 | — |
| **Finansal Kayıp Azalımı (`θ* = 0.54`)** | **-%66.46** (`₺1.060.122` net kazanç) | — |
| **Önlenebilir CO₂e (Test 48s)** | **53.4 ton** (`314.289 km` / `2.454 ağaç`) | — |

</details>

<details>
<summary><strong>2) Faz 2A.2 — 6 Politikalı RL Yarışı (1.805 Out-of-Time Test Bölümü)</strong></summary>

| Politika | Sosyal-Ekonomik Değer (₺) | Fire Azalımı | Önlenen CO₂e | Ort. İndirim | Monotonluk İhlali |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `NoDiscountPolicy` (Baseline) | ₺3.243.340 | %0.0 | 0.0 t | %0.0 | 0 |
| `StaticRulePolicy` | ₺3.374.802 | -%8.4 | 9.9 t | %5.3 | 0 |
| `Phase1MLFixedDiscountPolicy` | ₺3.601.796 | -%18.7 | 29.2 t | %12.1 | 0 |
| `MyopicExpectedValuePolicy` | ₺3.119.681 | -%32.9 | 49.5 t | %26.4 | 0 |
| `DQN_Benchmark` | ₺3.496.588 | -%20.0 | 27.1 t | %12.9 | 0 |
| **`MaskablePPO` (EQUORA RL)** | **₺3.524.760** (`p < 0.001`) | **-%16.9** (`p = 2.9e-81`) | **22.9 t** (`p = 7.1e-17`) | **%11.2** | **0** |

</details>

<details>
<summary><strong>3) Faz 2 — 60 Günlük CRN Digital Twin (3 Senaryo, 0 Negatif Stok)</strong></summary>

| Senaryo (60 Gün, 3 Şube × 84 SKU) | Toplam Fire | Fire Azalımı | Önlenen CO₂e | Sosyal-Ekonomik Değer | Ort. Stockout |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `BASELINE_NO_ACTION` | 30.403 adet | Referans | 0.0 ton | ₺2.998.740 | %1.15 |
| `EQUORA_PRICING_ONLY` | 22.910 adet | -%24.65 | 31.3 ton | ₺2.561.201 | %1.59 |
| **`EQUORA_FULL` (RL + Akıllı Sipariş)** | **14.853 adet** | **-%51.15** | **75.2 ton** | **₺3.757.170 (`+₺758.431`)** | **%2.67** |

</details>

<details>
<summary><strong>4) Faz 3B — Kapalı Döngü Retrain (Gün 31..60, DTE 2..4 — 3.702 OOT Satır, 0 Parti Kesişimi)</strong></summary>

| Metrik | Statik `hurdle_v1` | Adaptif `hurdle_v2_adapted` | Değişim / İyileşme |
| :--- | ---: | ---: | ---: |
| **Brier Score** ↓ | 0.2888 | **0.2094** | **-%27.51** |
| **ECE (10-Bin Kalibrasyon Hatası)** ↓ | 0.2863 | **0.0905** | **-%68.38** |
| **Olasılık Kalibrasyon Sapması** ↓ | %28.63 | **%6.65** | -21.98 puan |
| **Birleşik WAPE (%)** ↓ | %175.99 | **%123.34** | **-52.65 puan** |
| **Koşullu Fire WAPE (`q_hat`)** ↓ | %62.93 | **%53.96** | -8.97 puan |
| **MAE (Adet)** ↓ | 6.66 | **4.67** | **-%29.92** |

</details>

---

## 6. 3 Adımda Hızlı Başlangıç

### Ön Koşullar
- **Python 3.11+** (önerilen: `3.13`) ve **Node.js LTS**
- *(Opsiyonel)* Yerel PostgreSQL `equora_db` — kurulu değilse sistem otomatik yerel Parquet fallback ile çalışır.

### Adım 1 — Bağımlılıkları Kurun
```powershell
pip install -r requirements.txt
cd frontend
npm.cmd install
cd ..
```

### Adım 2 — *(Opsiyonel)* Veritabanını Başlatın
`.env` dosyasında yerel PostgreSQL bilgilerini tanımlayıp şemayı oluşturabilirsiniz:
```powershell
python db/init_db.py
```

### Adım 3 — Tek Komutla Başlatın (`start_equora.ps1`)
```powershell
.\start_equora.ps1 -OpenBrowser
```
- **Web Paneli:** `http://localhost:5173`
- **FastAPI OpenAPI (`/docs`):** `http://127.0.0.1:8000/docs`

### Kalite Testleri & MLOps Komutları
```powershell
# 16/16 otomatik kalite testi (API, sızıntı, TreeSHAP aksiyomu, RL maske, Smart Reorder, Digital Twin)
python -m pytest tests/ -v

# Kapalı döngü Performative Shift yeniden eğitim deneyini çalıştırmak için (~20 sn)
python -m src.digital_twin.retrain_closed_loop --days 60 --split-day 30
```

---

## 7. Proje Dizin Haritası & Teknik Raporlar

```text
EQUORA/
├── docs/
│   ├── assets/equora-banner.svg        # Özel marka kapak görseli
│   └── screenshots/                    # 6 adet gerçek canlı uygulama ekran görüntüsü
├── db/                                 # PostgreSQL şeması (schema.sql) ve init_db.py
├── data/                               # İşlenmiş Parquet ara çıktıları (ml, rl, inventory, digital_twin)
├── models/                             # hurdle_v1/, hurdle_v2_adapted/, rl_pricing_v1/
├── reports/                            # Tüm fazların doğrulanmış JSON & Markdown raporları
├── src/                                # data_pipeline, ml_pipeline, explainability, rl_pricing, inventory_opt, digital_twin, api
├── frontend/                           # React + Vite + TypeScript + Tailwind + Recharts B2B Paneli
├── scripts/capture_screenshots.py      # Tekrar üretilebilir ekran görüntüsü yakalama aracı
├── tests/                              # test_api.py, test_ml_pipeline.py, test_rl_and_twin.py
├── start_equora.ps1                    # Windows PowerShell tek komut başlatıcı
├── EQUORA_mimari.md                    # Matematiksel & sistem mimarisi teknik dokümantasyonu (Bölüm 1–12)
└── README.md                           # Proje vitrini (bu dosya)
```

### Doğrulanmış Raporlara Doğrudan Bağlantılar
- **Teknik Mimari (Bölüm 1–12):** [EQUORA_mimari.md](EQUORA_mimari.md)
- **Faz 1 & 1.5 ML + Tweedie + ESG Raporu:** [reports/phase1_eval/summary.md](reports/phase1_eval/summary.md) · [evaluation_report.json](reports/phase1_eval/evaluation_report.json) · [shap_global_summary.json](reports/phase1_eval/shap_global_summary.json)
- **Faz 2A.2 RL Yarışı & Stres Testleri:** [reports/phase2a_rl_eval/summary.md](reports/phase2a_rl_eval/summary.md) · [rl_evaluation_report.json](reports/phase2a_rl_eval/rl_evaluation_report.json)
- **Faz 2 Akıllı Sipariş (Newsvendor):** [reports/phase2_smart_reorder/summary.md](reports/phase2_smart_reorder/summary.md) · [smart_reorder_report.json](reports/phase2_smart_reorder/smart_reorder_report.json)
- **Faz 2 60G Digital Twin & Drift + Faz 3B Retrain:** [reports/phase2_digital_twin/summary.md](reports/phase2_digital_twin/summary.md) · [retrain_summary.md](reports/phase2_digital_twin/retrain_summary.md) · [retrain_report.json](reports/phase2_digital_twin/retrain_report.json)

---

## 8. Sıradaki Büyük Final — Faz 2B Yol Haritası

Faz 1, 2A.2, Smart Reorder, Digital Twin ve Faz 3A/3B ile B2B ticari kurtarma + MLOps döngüsü tamamlanmıştır. Canlı `expected_residual_qty` bağış havuzu hazır sözleşme olarak beklemektedir; sıradaki **Faz 2B** katmanı üç sosyal etki bileşenini ekleyecektir:

1. **Adil İhtiyaç Sahibi / Kurum Eşleştirme (Gini Kısıtlı Optimizasyon):** Aşevleri, gıda bankaları ve öğrenci yurtları arasında ihtiyaç skoru, kapasite ve adalet kısıtıyla (Gini katsayısı) otomatik dağıtım.
2. **Soğuk Zincir & Mesafe Optimizasyonu:** `+4°C` frigorifik taşıma gerektiren Et/Süt/Şarküteri partilerinin en yakın ve uygun donanımlı kurumlara öncelikli atanması.
3. **KVKK Uyumlu Anonim QR Teslimat Protokolü:** Kişisel kimlik ifşası olmadan şifreli tek kullanımlık QR kodla mağaza teslimatı ve kurumsal ESG bağış makbuzu üretimi.
