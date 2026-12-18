<div align="center">

<img src="docs/assets/equora-banner.svg" alt="EQUORA — Akıllı Gıda Kurtarma, Dinamik Fiyatlama ve Market İkizi" width="100%" />

<h3>Marketlerde son tüketim tarihi yaklaşan gıdaları çöpe gitmeden 48–96 saat önce yakalayan,<br />dinamik indirim ve adil bağışla kurtaran, etkisini SHA-256 karbon sertifikasıyla kanıtlayan uçtan uca yapay zekâ platformu.</h3>

![Python](https://img.shields.io/badge/Python-3.13-1F4D36?style=for-the-badge&logo=python&logoColor=8FD3A8)
![Polars](https://img.shields.io/badge/Polars-LazyFrame-2F7D4F?style=for-the-badge&logo=polars&logoColor=white)
![LightGBM](https://img.shields.io/badge/LightGBM-Hurdle_ML_%2B_TreeSHAP-1F4D36?style=for-the-badge)
![MaskablePPO](https://img.shields.io/badge/SB3_Contrib-MaskablePPO_RL-F08A3C?style=for-the-badge&logoColor=1A1208)
![FastAPI](https://img.shields.io/badge/FastAPI-REST_API-2F7D4F?style=for-the-badge&logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React_%2B_TypeScript-Vite_%2B_Tailwind-1F4D36?style=for-the-badge&logo=react&logoColor=8FD3A8)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-equora__db-2F7D4F?style=for-the-badge&logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose_Ready-1F4D36?style=for-the-badge&logo=docker&logoColor=8FD3A8)
[![CI](https://img.shields.io/github/actions/workflow/status/aliemirkoca/EQUORA/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI)](https://github.com/aliemirkoca/EQUORA/actions/workflows/ci.yml)
![Tests](https://img.shields.io/badge/pytest-28%2F28_Passing-2F7D4F?style=for-the-badge&logo=pytest&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-1F4D36?style=for-the-badge)](LICENSE)

<br />

**[30 Saniyede EQUORA](#equora-ne-yapar--30-saniyede-özet)** ·
**[Neden Farklı?](#1-neden-equora--problem-çözüm-ve-farkımız)** ·
**[Ekran Ekran Tur (13 Ekran)](#2-ekran-ekran-canlı-uygulama-turu)** ·
**[Yapay Zekâ Motorları](#3-arka-plandaki-7-yapay-zekâ-ve-optimizasyon-katmanı)** ·
**[Deney Sonuçları](#4-doğrulanmış-deney-sonuçları-jüri-özeti)** ·
**[Mimari](#5-sistem-mimarisi--katman-katman-işleyiş)** ·
**[Hızlı Başlangıç](#6-3-adımda-hızlı-başlangıç)**

</div>

---

### Rakamlarla Kanıtlanan Etki

| 60 Günlük Gıda Firesi Azalımı | Önlenen Karbon & Ekonomik Değer | 48 Saat Erken Risk Yakalama | Adil Bağış & Operasyonel Güvenlik |
| :---: | :---: | :---: | :---: |
| **-%51.15** | **75.2 ton CO₂e** | **%97.56 TL** | **14 / 14 Kurum** |
| `30.403 → 14.853 adet` (Digital Twin) | `+₺758.431` sosyal-ekonomik katkı | Hurdle `PR-AUC 0.9061` · `0` sızıntı | `0` soğuk zincir / kapasite aşımı · `Gini 0.299` |

---

## EQUORA Ne Yapar? — 30 Saniyede Özet

> **EQUORA** (*Equity & Resource Allocation*), sadece elde kalmış ürünleri son gün indirimle satmaya çalışan bir pazar yeri değildir. Bir ürün rafa girdiği andan itibaren son tüketim tarihi (**SKT**) riskini öngören, **4 adımda çöpten değer üreten** bütünleşik bir **B2B + B2C Market Yapay Zekâ Ekosistemidir**:

| Adım | Ne Yapar? | Kime Fayda Sağlar? |
| :--- | :--- | :--- |
| **1. Erken Yakala & Açıkla** | Raftaki her partinin **SKT'sine 48–96 saat kala** satılamama ihtimalini (`Hurdle ML`) ve nedenini (`TreeSHAP`) mağaza müdürüne Türkçe açıklar. | Market şube yöneticisi son güne kalmadan aksiyon alır. |
| **2. Akıllı İndirimle Kurtar** | Pekiştirmeli öğrenme (`MaskablePPO`) kârı eritmeden ideal indirim oranını (`%0–%50`) önerir; tüketiciye **%40'a varan indirimli sürpriz paket** ve **ücretsiz (`₺0`) dayanışma kutusu** olarak sunar. | Market kârını korur; tüketici kimlik vermeden (KVKK anonim QR) uygun/ücretsiz taze gıdaya ulaşır. |
| **3. Adil Paylaş & Kaynakta Önle** | İndirim sonrası artan ürünler `+4°C` soğuk zincir ve mesafe kısıtıyla **14 İstanbul yardım kurumuna** adil dağıtılır (`MILP`); fazla sipariş bir sonraki siparişte kaynağında kesilir (`Newsvendor`). | Gıda bankaları, aşevleri ve yurtlar dengeli pay alır; israf döngüsü kaynağında kırılır. |
| **4. Karbonu Kanıtla & Doğrula** | Gerçekleşen her teslimat (nakliye emisyonu düşülerek) çifte sayım kilidi ve **`SHA-256` mühürlü A4 dMRV Karbon Sertifikası**na dönüşür; herkes `/dogrula` adresinden denetleyebilir. | Market zinciri yeşil yıkamasız ESG/TSRS/GVK Md. 40/10 denetim kanıtı elde eder. |

### Tek Platform, 4 Canlı Yüzey

| Yüzey / Adres | Kullanıcı | Ne Yapılır? |
| :--- | :--- | :--- |
| **`/` Anasayfa Vitrini** | Ziyaretçi & Jüri | Canlı stoktan anlık **107 kurtarma kutusu** (`11` ücretsiz dayanışma kutusu dahil), **62 RL indirimli ürün**, **13.036 kg CO₂e** ve portal girişleri |
| **`/musteri` Tüketici & QR** | Müşteri & İhtiyaç Sahibi | KVKK anonim tek tıkla **Ücretsiz (`₺0`) Dayanışma Kutusu** veya **RL İndirimli Paket** ayırma ve canlı **SVG QR bilet** alma |
| **`/market` B2B Yönetim & Kasiyer** | Market Yöneticisi & Kasiyer | 5 AI karar ekranı (Risk & RL, Akıllı Sipariş, 60G Digital Twin, ESG & dMRV Sertifika, Bağış Haritası) + **Kasiyer QR Doğrulama** |
| **`/dogrula/{cert_no}` Denetim** | Bağımsız Denetçi & Paydaş | Giriş gerektirmeden sertifika **`SHA-256`** parmak izini canlı yeniden hesaplama ve kilitli teslimat kalemlerini `JSON`/`CSV` indirme |

### İlk Bakışta EQUORA (4 Öne Çıkan Ekran)

<table>
  <tr>
    <td width="50%">
      <strong>1. Anasayfa & Canlı Kurtarma Vitrini (<code>/</code>)</strong><br />
      <img src="docs/screenshots/00_landing_home.png" alt="EQUORA Anasayfa Vitrini" width="100%" />
    </td>
    <td width="50%">
      <strong>2. B2B Risk Tahmini & RL İndirim Masası (<code>/market</code>)</strong><br />
      <img src="docs/screenshots/01_risk_pricing.png" alt="Risk Tahmini ve RL İndirim Masası" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>3. Faz 2B Adil Bağış & İstanbul Teslimat Haritası</strong><br />
      <img src="docs/screenshots/05_partner_donation_preview.png" alt="İstanbul Bağış Haritası" width="100%" />
    </td>
    <td width="50%">
      <strong>4. SHA-256 Mühürlü Resmi A4 dMRV Karbon Sertifikası</strong><br />
      <img src="docs/screenshots/08b_carbon_certificate_a4.png" alt="Resmi A4 dMRV Karbon Sertifikası" width="100%" />
    </td>
  </tr>
</table>

---

## 1. Neden EQUORA? — Problem, Çözüm ve Farkımız

Perakende gıda zincirlerinde taze et, süt, şarküteri, fırın ve manav reyonları her gün üç yapısal kör noktayla boğuşur:

1. **Geç Fark Etme (Reaktif Operasyon):** SKT'si yaklaşan bir parti çoğu zaman rafta son 24 saatte fark edilir; o noktada ne indirimle eritilebilir ne de lojistik olarak güvenle bağışlanabilir.
2. **Rastgele İndirimle Kâr Yakma:** Önündeki **FEFO (First Expired, First Out)** kuyruğunu ve talep hızını bilmeden sabit `%30–%50` etiket basmak, zaten tam fiyattan satılacak ürünlerin marjını gereksiz yere eritir.
3. **Rebound (Geri Tepme) Etkisi:** Yalnızca indirim yapmak tek başına yetmez — indirimle raf daha hızlı boşaldığında market aynı eski yüksek miktarla yeniden sipariş verirse israf döngüsü beslenmeye devam eder.

### Klasik Gıda Kurtarma Uygulamalarından Farkı Nedir?

| Özellik | Klasik İndirim / Sürpriz Kutu Uygulamaları | **EQUORA Ekosistemi** |
| :--- | :--- | :--- |
| **Müdahale Zamanı** | Reaktif (ürün son güne kalınca manuel kutu) | **Proaktif — 48–96 saat önceden** Hurdle ML + FEFO kuyruk tahmini |
| **Fiyatlama Kararı** | Sabit / sezgisel `%50` indirim | **MaskablePPO RL** ile kâr + karbon dengeli, monoton (`0` ihlal) dinamik indirim |
| **Sipariş Kaynağında Önleme** | Yok (fazla sipariş ertesi hafta tekrar eder) | **Perishable Newsvendor** ile koli kısıtlı optimum sipariş (`-%8.47` fazla alım) |
| **Açıklanabilirlik (XAI)** | Kara kutu veya manuel süreç | **LightGBM C++ TreeSHAP** + `%0` vs. önerilen indirim karşı-olgusal Türkçe gerekçe |
| **Sosyal Erişim & Bağış** | Sadece ücretli satış veya en yakına rastgele bağış | **Ücretsiz (`₺0`) KVKK Anonim Dayanışma Kutuları** + **MILP Adil Bağış** (`Gini 0.80 → 0.30`) |
| **Etki Doğrulama & MLOps** | Beyana dayalı tahmini CO₂ sayısı | **60G Digital Twin + Kapalı Döngü Retrain** + **`SHA-256` Çifte Sayım Kilitli dMRV Sertifika** |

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

[DTE 1 → 0 · Sosyal Yardım, Anonim QR & dMRV Sertifika]
  İndirim penceresi sonunda satılamadan kalacağı öngörülen artık adet (expected_residual_qty):
  ├─▶ Faz 2B FairDonationMatcher (MILP): +4°C soğuk zincir etiketiyle en adil İstanbul yardım kurumuna atanır.
  ├─▶ Faz 3C KVKK Anonim QR: Tüketiciye indirimli/ücretsiz (₺0) QR bileti üretilir, kasada tek tıkla doğrulanır.
  └─▶ Faz 3D dMRV Karbon Sertifikası: Gerçekleşen teslimat nakliye emisyonu düşülerek SHA-256 ile mühürlenir.

[Sonraki Sipariş · Kaynakta Önleme & Kapalı Döngü MLOps]
  ├─▶ SmartReorderOptimizer (Newsvendor): Bu şubedeki geçmiş fire + RL kurtarma oranına bakarak
  │   bir sonraki siparişi 57.7 adetten 45 adede (-%22.0) indirir.
  └─▶ DriftMonitor + ClosedLoopRetrainer: Yeni düşük-fire rejimine göre modeli periyodik adapte eder.
```

---

## 2. Ekran Ekran Canlı Uygulama Turu

Aşağıdaki **13 ekran görüntüsü**, sahte (mock) veri olmadan doğrudan canlı PostgreSQL `equora_db`, eğitilmiş modeller ve FastAPI backend üzerinden yakalanmıştır.

### A. Tüketici & Kasa Deneyimi (B2C + KVKK Anonim QR)

#### 1) Anasayfa Vitrini (`/`) — Canlı Etki ve İki Taraflı Portal Kapısı
Kullanıcının karşılaştığı ana giriş ekranı (`LandingHomePage`), canlı PostgreSQL/RL çıktılarıyla anlık **107 aktif kurtarma kutusunu** (`11` ücretsiz dayanışma kutusu dahil), **62 RL indirimli ürünü**, **13.036 kg önlenebilir CO₂e**'yi ve **14 yardım kurumunu** tek vitrinde sunar; ziyaretçiyi **`Müşteri & QR Ekranı (/musteri)`** veya **`Market Yönetim Paneli (/market)`** yüzeyine yönlendirir.

![EQUORA Anasayfa ve Canlı Sürpriz / Ücretsiz Kurtarma Paketleri](docs/screenshots/00_landing_home.png)

- **Canlı Şube Vitrini:** Kadıköy, Beşiktaş ve Üsküdar şubelerinden bağış havuzuna ayrılan **`ÜCRETSİZ · ₺0`** dayanışma kutuları ve RL motorunun indirim önerdiği sürpriz paketler şube/tür filtreleriyle sergilenir.
- **Sıfır Mock Veri:** Hero sayaçları ve önizleme kartları doğrudan `GET /api/customer/catalog` ve `GET /api/donations/overview` üzerinden beslenir.

---

#### 2) Müşteri Kurtarma Pazarı (`/musteri`) — Ücretsiz Dayanışma Kutuları (`₺0`) & RL Sürpriz Paketler
B2C kurtarma ekranı (`CustomerPortalPage`), tüketicilerin şube ve tür filtresiyle (`Tüm Kutular`, `Ücretsiz Kutular (₺0)`, `RL İndirimli Paketler`) bağış havuzundan ayrılan **Ücretsiz Dayanışma Kutularını (`₺0`, kişi başı adil 1 kutu)**, **%35–%50 indirimli Sürpriz Paketleri** veya **62 Tekil RL İndirimli Ürünü** seçip tek tıkla rezervasyon oluşturmasını sağlar (`GET /api/customer/catalog`, `POST /api/customer/reservations`).

![Müşteri Kurtarma Pazarı — Ücretsiz Dayanışma Kutuları ve İndirimli Sürpriz Paketler](docs/screenshots/06a_customer_catalog_free_boxes.png)

---

#### 3) Müşteri Anonim SVG QR Biletleri (`/musteri` → `QR Kodlarım`)
Rezervasyon tamamlandığında sistem hem indirimli paketler (`EQ-RES-...`) hem ücretsiz dayanışma kutuları (`EQ-FREE-...`) için **gerçek taranabilir SVG QR kod (`qrcode.react`)** üretir; bütçe tasarrufu ve önlenen CO₂e canlı toplanır.

![Müşteri Uygulaması ve Gerçek SVG QR Kurtarma Biletleri](docs/screenshots/06_customer_qr_portal.png)

- **KVKK Uyumlu Anonim Tasarım:** Sistem ad, soyad, telefon veya e-posta talep etmez; yalnızca anonim bilet kodu, teslim alma penceresi (`Bugün 18:00–21:30`) ve kurtarılan CO₂e tutulur.
- **Anlık Stok Senkronu & İptal İadesi:** Rezervasyon anında kalan stok canlı düşer; müşteri biletini iptal ederse (`POST /api/customer/reservations/{qr_code}/cancel`) stok anında havuza iade edilir.

---

#### 4) Kasiyer QR Doğrulama & Teslim Akışı (`/market` → `QR Doğrula`)
Market panelinin üst barındaki turuncu **`QR Doğrula`** butonu (`CashierQrModal`), hem indirimli müşteri biletlerini (`EQ-RES-...`), hem ücretsiz dayanışma kutularını (`EQ-FREE-...`), hem de Faz 2B yardım kurumu teslimat kodlarını (`EQ-S...`) kişisel veri içermeden tek pencerede sorgular ve kasadan teslim eder (`POST /api/qr/lookup`, `POST /api/qr/redeem`).

![Kasiyer QR Doğrulama ve KVKK Anonim Teslim Modalı](docs/screenshots/07_cashier_qr_verification.png)

- **Hızlı Seçim & Çift Okutma Kilidi:** Bekleyen aktif müşteri ve kurum kodları hızlı seçim çipleriyle listelenir; teslim onaylandıktan sonra ikinci taramada `409 Conflict` ile mükerrer kullanım engellenir ve gerçekleşen teslimat otomatik olarak **Faz 3D dMRV Karbon Sertifikası** havuzuna aktarılır.

---

### B. Market Yönetim & Yapay Zekâ Karar Paneli (`/market`)

#### 5) Risk Tahmini & RL Dinamik İndirim Masası
Mağaza yöneticisinin sabah açtığı ana B2B karar ekranıdır. `GET /api/dashboard/risk-recommendations` üzerinden 276 aktif partiyi risk olasılığına göre sıralar; üst barda **`QR Doğrula`** kasiyer tarayıcısı ve **`Anasayfa`** dönüşünü, her satırda Faz 1 risk çubuğu + Faz 2A.2 `MaskablePPO` indirim rozetini ve sağ koyu yeşil kartta **Faz 2B Bağış Havuzu** canlı özetini sunar.

![Risk Tahmini ve RL Dinamik İndirim Masası](docs/screenshots/01_risk_pricing.png)

- **Tek Tıkla Human-in-the-Loop Onay:** `İndirimi uygula`, `Bağışa ayır`, `Özel %` oran belirleme ve `Geri al` aksiyonları PostgreSQL `manager_action_logs` tablosuna kalıcı olarak kaydedilir.
- **Çok Boyutlu Filtreleme & Toplu Onay:** Şube seçimi, kategori hapları, aksiyon filtreleri ve sağ karttan tek tıkla toplu onay (`POST /api/dashboard/actions/bulk-approve`) birlikte çalışır.

---

#### 6) Açıklanabilir AI — `Neden? (AI)` TreeSHAP & Karşı-Olgusal Çekmece
Hiçbir şube müdürü gerekçesini görmediği bir yapay zekâ kararına körü körüne güvenmez. Herhangi bir üründe **`Neden? (AI)`** tıklandığında o partiye özel TreeSHAP faktörleri ve `%0` vs. önerilen indirim karşılaştırması satır içinde açılır.

![Açık TreeSHAP ve Karşı-Olgusal Gerekçe Çekmecesi](docs/screenshots/01b_xai_shap_drawer.png)

- **En Etkili 3 Risk Faktörü (TreeSHAP):** Örneğin `HAVUC` partisinde `Boyutsuz Risk İndeksi (+2.21)`, `Kalan Hafta Sonu Günü (+0.33)` ve `Kalan Stok Oranı (+0.30)` net Türkçe açıklamayla gösterilir.
- **Karşı-Olgusal Etki (`%0` vs. `%20`):** İndirim yapılmazsa `7,8 adet` satış / `47,2 adet` fire; `%20` indirimle `10,0 adet` satış / `45,0 adet` artık (`+2,2 adet` ek satış, `+₺47,5` net değer ve `1,99 kg CO₂e` tasarrufu) yan yana sunulur.

---

#### 7) Akıllı Yeniden Sipariş (Perishable Newsvendor)
İsrafı rafta değil **sipariş masasında** kesen ekrandır (`GET /api/smart-reorder` ve `POST /api/smart-reorder/approve`). 6 kategori genelinde mevcut sipariş alışkanlığı ile optimum Newsvendor ($Q^*$) karşılaştırmasını ve 252 SKU-şube planını sunar.

![Akıllı Yeniden Sipariş (Perishable Newsvendor)](docs/screenshots/02_smart_reorder.png)

- **Kategori Tasarruf Dağılımı:** Yüksek karbon ve maliyetli *Et & Tavuk* (`-13,0%`, `₺314.440/ay`) ve *Süt & Süt Ürünleri* (`-8,3%`, `₺62.925/ay`) fırsatlarını anında öne çıkarır.
- **Koli Kısıtlı & Şeffaf Plan:** Her satırda mevcut ortalama, önerilen $Q^*$, `ROP`, geçmiş fire yüzdesi ve bilgi (`i`) ikonuyla Newsvendor kritik fraktil gerekçesi yer alır.

---

#### 8) 60 Günlük Kapalı Döngü Digital Twin, Drift & Retrain Kanıtı
Yönetim ve jüri için tüm sistemin 60 gün boyunca gerçek stok ve talep şokları altında nasıl davrandığını kanıtlayan canlı laboratuvar ekranıdır (`GET /api/twin/state`, `POST /api/twin/next-day`, `GET /api/twin/retrain-report`, `POST /api/twin/retrain`).

![60 Günlük Digital Twin, Performative Drift ve Retrain Kanıtı](docs/screenshots/03_digital_twin.png)

- **Hazır 60G Koşu + Canlı Adım-Adım Mod:** İlk açılışta sıfır bekleme ile 60 günlük CRN sonuçları yüklenir; **Canlı Adım-Adım Mod**'a geçip `+1 Gün İlerlet` / `+7 Gün İlerlet` ile gerçek `MaskablePPO` motoru gün gün koşturulabilir (`0 negatif stok`).
- **Performative Drift & Kapalı Döngü Retrain Kartı:** Haftalık PSI/PR-AUC tablosunun üzerinde statik `hurdle_v1` → adaptif `hurdle_v2_adapted` geçişinin Brier (`-%27.5`), WAPE (`-52.65 puan`) ve kalibrasyon sapması (`%28.6 → %6.7`) toparlanması canlı olarak sergilenir.

---

#### 9) Bilimsel Kanıtlar & ESG Karbon Etki Paneli
Tüm bilimsel ablasyonların, istatistiksel anlamlılık testlerinin ve yaşam döngüsü karbon (LCA) eşdeğerliklerinin tek sayfada toplandığı jüri rapor ekranıdır (`GET /api/reports/overview`).

![Bilimsel Kanıtlar ve ESG Karbon Etki Paneli](docs/screenshots/04_reports_esg.png)

- **Hurdle vs. Tweedie & Global TreeSHAP Top-10:** İki aşamalı Hurdle modelinin tek aşamalı Tweedie benchmark'ına üstünlüğü ve 5.000 test gözlemi üzerindeki global özellik katkıları yan yana gösterilir.
- **6 Politikalı RL Yarışı & ESG Eşdeğerliği:** `Temel (DTE 4→2)`, `Stres: DTE=0` ve `Stres: Yamyamlaşma %15` sekmeleri ile `53,4 ton` önlenebilir CO₂e'nin `314.289 km` araç sürüşü ve `2.454 ağaç/yıl` karşılığı görselleştirilir.

---

### C. Sosyal Yardım Haritası & dMRV Karbon Sertifikasyonu

#### 10) Faz 2B — Bağış Havuzu & İstanbul Teslimat Haritası
Üst bardaki **Rol Değiştirici** (`Yönetim & Jüri` | `Market Yöneticisi` | `Kurum Önizleme`) veya `Bağış & Harita (Faz 2B)` sekmesiyle açılan canlı eşleştirme ekranıdır (`GET /api/donations/overview`, `POST /api/donations/run-matching`, `POST /api/donations/confirm`).

![Faz 2B İstanbul Teslimat Haritası ve Kurum Kartları](docs/screenshots/05_partner_donation_preview.png)

- **Canlı Leaflet + OpenStreetMap Haritası:** 3 EQUORA şubesi (`M1–M3`), 14 İstanbul yardım kuruluşu (`GB`, `AŞ`, `OY`, `BR`) ve kesikli/düz teslimat akış rotaları tek haritada etkileşimli popup'larla gösterilir.
- **Kurum Bazlı Teslimat Kartları & Onay Kodu:** Her kurumda günlük kapasite doluluk çubuğu, `+4°C Soğuk Zincir` rozeti, atanan ürün listesi ve tek tıkla PostgreSQL'e kaydedilen **`Teslimatı Onayla` → `Onaylandı ✓ · Kod: EQ-...`** akışı yer alır.

---

#### 11) Faz 3D — dMRV Karbon Tasarruf Sertifikası & Denetim Merkezi (`/market`)
`AI & ESG Raporları` sekmesinin alt bölümünde yer alan **dMRV Karbon Sertifikası & Denetim Merkezi** (`CarbonCertificatesSection`), yalnızca gerçekleşmiş teslimatları (`CONFIRMED`/`DISPATCHED` bağışlar ve `PICKED_UP` QR alımları) **Net Karbon Muhasebesi** (`Brüt LCA − Lojistik Emisyon`) ve **Çifte Sayım Kilidi** ile kriptografik sertifikaya dönüştürür (`GET /api/certificates/eligible`, `POST /api/certificates/issue`).

![Faz 3D — dMRV Karbon Sertifikası ve Kesilmiş Sertifikalar Arşivi](docs/screenshots/08_dmrv_carbon_certificates.png)

- **Yeşil Yıkama Koruması & Arşiv:** Henüz onaylanmamış önerilen bağışlar sertifikaya alınmaz; sertifikalanan kalemler `carbon_certificate_items` tablosunda kilitlenir ve **Kesilmiş Sertifikalar Arşivi**nden `Belge / PDF`, `Denetim JSON`, `Denetim CSV` ve canlı `Doğrula` işlemlerine tek tıkla erişilir.

---

#### 12) Resmi A4 Yazdırılabilir / PDF Karbon Tasarruf Sertifikası (`CarbonCertificateModal`)
Arşivden **`Belge / PDF`** açıldığında `@media print` uyumlu resmi A4 sertifika önizlemesi gelir; fayda sahibi birim, net önlenen CO₂e (`1,244 ton`), nakliye emisyon düşümü (`-1,40 kg`), 6 kategorilik LCA dökümü, teslim alan kurum + GVK Md. 40/10 kodları, `SHA-256` mühür ve **canlı doğrulama QR kodu** tek sayfada sunulur.

![Resmi A4 Yazdırılabilir dMRV Karbon Tasarruf Sertifikası](docs/screenshots/08b_carbon_certificate_a4.png)

---

#### 13) Herkese Açık Bağımsız SHA-256 Doğrulama Portalı (`/dogrula/{cert_no}`)
Sertifika üzerindeki QR kod tarandığında veya `/dogrula/EQ-CO2-...` bağlantısı açıldığında bağımsız denetçiler ve paydaşlar giriş yapmadan canlı kriptografik bütünlük kontrolü yapabilir (`GET /api/certificates/verify/{cert_no}`).

![Herkese Açık SHA-256 Karbon Sertifikası Doğrulama Portalı](docs/screenshots/09_public_certificate_verify.png)

- **Canlı Parmak İzi Karşılaştırması:** Kayıtlı `SHA-256` mührü ile kilitli teslimat kalemlerinden anlık yeniden hesaplanan `SHA-256` yan yana karşılaştırılır; `22` kilitli teslimat kaleminin tamamı ürün, kurum, teslimat kodu, brüt LCA, nakliye düşümü ve net CO₂e kırılımıyla denetime açılır.

---

## 3. Arka Plandaki 7 Yapay Zekâ ve Optimizasyon Katmanı

EQUORA, tek bir kara-kutu tahmin modeli yerine birbiriyle konuşan **7 bilimsel yapay zekâ, optimizasyon ve denetlenebilir etki katmanı** üzerine kuruludur:

### 3.1. Faz 1 & 1.5 — İki Aşamalı Hurdle ML (`EquoraHurdleModel`) vs. Tweedie (`p* = 1.4`)
- **Ne Sorar?** *"Bu ürün partisi SKT günü geldiğinde çöpe kalacak mı ($\hat{p}$), kalırsa kaç adet kalacak ($\hat{q}$)?"*
- **Nasıl Çalışır?** Kapanmış partilerin yarısı `0` fire verirken diğer yarısı sağa çarpık pozitif tam sayılar üretir (*zero-inflated* dağılım). EQUORA, tekil regresyon yanlılığını önlemek için **Aşama 1 (`LGBMClassifier`)** + **Aşama 2 (`log1p_l2` koşullu `LGBMRegressor` + Duan Smearing)** kullanır; karar eşiğini ($\theta^* = 0.54$, parti bazlı $\theta^*_{\text{batch}} = 0.69$) asimetrik finansal maliyetle optimize eder.
- **Kanıtlanan Etki:** Out-of-Time testte `ROC-AUC 0.8496`, `PR-AUC 0.9061`, birleşik `WAPE %57.64` (Tweedie `p*=1.4`: `0.8590 PR-AUC`, `%57.89 WAPE`), **48 saat kala %97.56 TL erken yakalama** ve **53.4 ton önlenebilir CO₂e**.

### 3.2. Açıklanabilir Yapay Zekâ (`TreeSHAP + Karşı-Olgusal Gerekçe`)
- **Ne Sorar?** *"Model bu ürüne neden yüksek risk dedi ve %20 indirim yapmazsak ne kaybederiz?"*
- **Nasıl Çalışır?** Ekstra bağımlılık gerektirmeden LightGBM'in yerel C++ `pred_contrib=True` motoruyla 27 özelliğin kesin Shapley katkısını milisaniyeler içinde hesaplar ve her parti için `%0 İndirim (Bekleme)` vs. `Önerilen İndirim (d*)` karşı-olgusal (counterfactual) satış/fire/TL/CO₂ farkını Türkçe gerekçeye çevirir.
- **Kanıtlanan Etki:** 50 rastgele satırda TreeSHAP toplamsallık aksiyomu ($\phi_0 + \sum \phi_j = \text{raw score}$) `< 1e-4` hata sınırıyla otomatik `pytest` altında doğrulanır.

### 3.3. Faz 2A.2 — Dinamik Fiyatlama RL Ajanı (`MaskablePPO`)
- **Ne Sorar?** *"Riskli bir partide DTE 4→2 penceresinde her gün hangi indirim kademesini (`%0..%50`) seçmeliyim?"*
- **Nasıl Çalışır?** `21` boyutlu normalize durum vektörü (FEFO kuyruğu, Faz 1 $\hat{p}/\hat{q}$, satış hızı, elastikiyet, karbon gölge fiyatı) üzerinde aksiyon maskeli **MaskablePPO** eğitilir. Monoton indirim maskesi ($d_t \ge d_{t-1}$) fiyat itibarını korur; çıkar çatışmasız ödül fonksiyonu market kârı, `%8` EQUORA komisyonu ve `2.50 TL/kg` karbon değerini dengeler.
- **Kanıtlanan Etki:** 1.805 Out-of-Time test bölümünde **₺3.524.760** sosyal-ekonomik değer (`p < 0.001`), **-%16.9** fire azalımı (`p = 2.9e-81`), **22.9 ton CO₂e** tasarrufu ve temel + stres testlerinde (`DTE=0`, `%15` yamyamlaşma) **0 monotonluk ihlali**.

### 3.4. Akıllı Yeniden Sipariş (`Perishable Newsvendor`)
- **Ne Sorar?** *"Hangi şubede hangi üründen kaç koli sipariş verirsek hem çöpü kaynağında keseriz hem yok satmayız?"*
- **Nasıl Çalışır?** Faz 2A.2'den ölçülen kategori bazlı RL kurtarma oranlarını ($\gamma_{\text{RL}}$) aşırı sipariş maliyetine geri besleyen **Perishable Newsvendor** kritik fraktil modeli her şube-ürün için optimum sipariş ($Q^*$) ve yeniden sipariş noktasını (`ROP`) ilgili kategorinin koli katına (`case_pack`) ve `[0.65x, 1.20x]` bandına sığdırarak hesaplar.
- **Kanıtlanan Etki:** 252 SKU-şube çiftinde ortalama **-%8.47** sipariş kalibrasyonu ile aylık **4.409 adet** önlenen fire, **₺491.536** tasarruf ve **23.6 ton CO₂e** azaltımı.

### 3.5. 60 Günlük Digital Twin & Kapalı Döngü Retrain (`Performative Shift`)
- **Ne Sorar?** *"Fiyatlama + Akıllı Sipariş birlikte 60 gün gerçek markette çalışırsa stockout ne olur ve model kendi başarısından dolayı drift yaşar mı?"*
- **Nasıl Çalışır?** Ortak Rastgele Sayılar (**CRN**) altında `BASELINE_NO_ACTION`, `EQUORA_PRICING_ONLY` ve `EQUORA_FULL` paralel yarıştırılır. `EQUORA_FULL` fire oranını `%61 → %35.9`'a çektiğinde statik `hurdle_v1` modelinde **Performative Shift** oluşur; `DriftMonitor` bunu haftalık PSI/PR-AUC ile yakalar ve `ClosedLoopRetrainer`, Gün `1..30` yeni rejim verisini (`ağırlık=1.00`) tarihsel eğitimle (`ağırlık=0.30`) harmanlayarak `models/hurdle_v2_adapted/` modelini eğitir.
- **Kanıtlanan Etki:** 60 günde **-%51.15 fire**, **75.2 ton CO₂e**, **+₺758.431** sosyal-ekonomik artış (`%2.67` stockout, `0` negatif stok); Gün `31..60` Out-of-Time penceresinde Retrain sonrası **Brier -%27.51**, **ECE -%68.38** ve **WAPE -52.65 puan** toparlanma.

### 3.6. Faz 2B — Coğrafi & Adil Yardım Kuruluşu Eşleştirme (`FairDonationMatcher` — MILP)
- **Ne Sorar?** *"İndirim penceresi sonunda elde kalacak paketleri hangi gıda bankası, aşevi, öğrenci yurdu ve barınaklara nasıl atarsak hem soğuk zincir/mesafe/kapasite kısıtlarını %100 korur hem adil dağıtırız?"*
- **Nasıl Çalışır?** `scipy.optimize.milp` ile 3 İstanbul şubesi (Kadıköy, Beşiktaş, Üsküdar) ile çevre ilçelerdeki **14 yardım kuruluşu** arasında Haversine mesafesi (`+4°C` soğuk zincir `<= 8 km`, standart `<= 15 km`), günlük kapasite, kategori uyumu, aciliyet (`DTE=0`) ve son 7 günlük alım adaleti (Gini) altında tamsayılı optimizasyon çözer; her atama için `EQ-S...` teslimat kodu üretir.
- **Kanıtlanan Etki:** **239/239 parti (`2.479` paket, `%100` kapsama)**, **3.685 öğün**, **12.9 ton CO₂e**, `14/14` kuruma adil erişim; Naive "En Yakına Yığ" yaklaşımına göre günlük Gini **`0.8028 → 0.2987`**, 7 günlük Gini **`0.5295 → 0.2390`**, kapasite aşımı `3 kurum / 1.709 fazla paket → 0` ve ortalama `2.28 km` teslimat mesafesi.

### 3.7. Faz 3C & 3D — İki Taraflı KVKK Anonim QR & dMRV Karbon Tasarruf Sertifikası (`SHA-256`)
- **Ne Sorar?** *"Tüketiciler kimlik paylaşmadan indirimli veya ücretsiz (`₺0`) son saat kutularını nasıl teslim alır ve gerçekleşen gıda kurtarma etkisi çifte sayım olmadan kriptografik karbon sertifikasına nasıl dönüşür?"*
- **Nasıl Çalışır?** `CustomerQrService`, RL indirimli sürpriz paketler (`EQ-RES-...`) ile bağış havuzundan ayrılan günlük limitli ücretsiz dayanışma kutuları (`EQ-FREE-...`, `₺0`) için anlık stok senkronlu SVG QR biletleri üretir; kasiyer tek ekrandan hem müşteri hem kurum (`EQ-S...`) kodlarını doğrular (`409 Conflict` çift okutma koruması). `CarbonCertificateService` ise yalnızca **gerçekleşmiş teslimatları** (`CONFIRMED`/`DISPATCHED` bağışlar ve `PICKED_UP` QR alımları) **Net Karbon Muhasebesi** (`Brüt LCA − Nakliye Emisyonu`), `UNIQUE (source_type, source_ref_id)` çifte sayım kilidi ve kanonik `SHA-256` mühürle resmi A4 PDF + JSON/CSV denetim paketine dönüştürür.
- **Kanıtlanan Etki:** 0 kişisel veri (PII), çift kullanıma karşı `409 Conflict` kilidi, çifte karbon sayımına karşı veritabanı düzeyinde `UNIQUE` kilidi ve `/dogrula/{cert_no}` adresinden herkese açık canlı `SHA-256` bütünlük doğrulaması (`pytest` altında doğrulanır).

---

## 4. Doğrulanmış Deney Sonuçları (Jüri Özeti)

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

<details>
<summary><strong>5) Faz 2B — Coğrafi & Adil Bağış Eşleştirme (Naive En Yakına Yığ vs. EQUORA MILP)</strong></summary>

| Metrik (3 İstanbul Şubesi × 14 Kurum, 239 Parti / 2.479 Paket) | En Yakına Yığ (Naive) | EQUORA Adil MILP | İyileşme |
| :--- | ---: | ---: | ---: |
| **Eşleşen Yardım Kuruluşu** | 3 / 14 | **14 / 14** | Tam erişim |
| **Günlük Dağıtım Gini ↓** | 0.8028 | **0.2987** | **-0.5041** |
| **7 Günlük Kümülatif Gini ↓** | 0.5295 | **0.2390** | **-0.2905** |
| **Kapasite Aşan Kurum / Fazla Paket ↓** | 3 (1.709 fazla) | **0 (0)** | **-%100 aşım** |
| **Soğuk Zincir / Mesafe İhlali ↓** | 0 / — | **0 / 0** | Sert kısıt |
| **Ortalama Mesafe · Öğün · CO₂e** | 0.89 km | **2.28 km · 3.685 öğün · 12.9 t CO₂e** | Dengeli rota |

</details>

---

## 5. Sistem Mimarisi — Katman Katman İşleyiş

```mermaid
flowchart TB
    DB["PostgreSQL equora_db (products & stock_movements)"] --> DP["Veri Katmani: Polars LazyFrame + FEFO Kuyrugu"]
    DP --> ML["Faz 1 & 1.5: EquoraHurdleModel + TreeSHAP"]
    ML --> RL["Faz 2A.2: MaskablePPO Dinamik Fiyatlama (21-dim)"]
    RL --> SR["Faz 2: Perishable Newsvendor Akilli Siparis"]
    RL --> DM["Faz 2B: FairDonationMatcher MILP (14 Istanbul Kurumu)"]
    ML --> DT["Faz 2: 60G CRN Digital Twin + DriftMonitor"]
    RL --> DT
    SR --> DT
    DT --> MLOps["Faz 3B: ClosedLoopRetrainer (hurdle_v2_adapted)"]
    ML --> API["Faz 3A: FastAPI REST API (PG-First + Parquet Fallback)"]
    RL --> API
    SR --> API
    DM --> API
    DT --> API
    MLOps --> API
    API --> QR["Faz 3C: CustomerQrService (KVKK Anonim QR + Stok Senkronu)"]
    API --> CERT["Faz 3D: CarbonCertificateService (dMRV + SHA-256 + Cifte Sayim Kilidi)"]
    API --> UI_M["/market: B2B Market Paneli + Kasiyer QR + A4 Sertifika"]
    QR --> UI_C["/ ve /musteri: Anasayfa Vitrini + Anonim SVG QR + Ucretsiz Kutu"]
    QR --> UI_M
    CERT --> UI_M
    CERT --> UI_V["/dogrula/EQ-CO2-...: Herkese Acik SHA-256 Dogrulama + JSON/CSV"]
```

### Katman Sorumlulukları

| Modül / Klasör | Ana Sınıf / Dosya | Sorumluluk |
| :--- | :--- | :--- |
| `src/data_pipeline/` | `TurkishCatalogBuilder`, `FefoInventorySimulator`, `db_loader.py` | 4 dış/gerçek perakende veri setiyle ampirik olarak kalibre edilmiş 180 günlük FEFO stok hareketleri (3 şube × 84 SKU) ve PostgreSQL yükleme |
| `src/ml_pipeline/` | `EquoraHurdleModel`, `TweedieWasteBenchmark`, `CO2ImpactCalculator` | Sızıntısız 27-özellik Polars pipeline, Hurdle vs Tweedie, ekonomik eşik ve LCA CO₂ |
| `src/explainability/` | `EquoraShapExplainer`, `DiscountDecisionExplainer` | LightGBM C++ TreeSHAP ve karşı-olgusal Türkçe karar gerekçesi üretimi |
| `src/rl_pricing/` | `EquoraDiscountEnv`, `MaskablePPO`, `RLPolicyEvaluator` | 21-boyutlu Gymnasium ortamı, monoton maskeli RL eğitimi ve 6'lı politika yarışı |
| `src/inventory_opt/` | `SmartReorderOptimizer` | RL kurtarma oranlı Perishable Newsvendor sipariş ve ROP optimizasyonu |
| `src/donation_matching/` | `DonationCatalogManager`, `FairDonationMatcher` | 3 şube × 14 İstanbul kurumu, Haversine + `scipy.optimize.milp` adil eşleştirme |
| `src/digital_twin/` | `EquoraDigitalTwin`, `DriftMonitor`, `ClosedLoopRetrainer` | 60G CRN kapalı döngü ikiz, haftalık PSI/PR-AUC drift ve adaptif retrain |
| `src/api/` | `EquoraDataRepository`, `CustomerQrService`, `CarbonCertificateService`, `main.py` | Saf Polars 27 REST endpoint, `manager_action_logs`, `donation_allocations`, `qr_reservations`, `carbon_certificates` |
| `frontend/` | `LandingHomePage`, `CustomerPortalPage`, `CashierQrModal`, `CarbonCertificateModal`, `CertificateVerifyPage` | 4 yüzeyli web uygulaması (`/`, `/musteri`, `/market`, `/dogrula`), A4 PDF sertifika, `qrcode.react`, Recharts ve Leaflet haritası |

> **Dayanıklılık (PostgreSQL-First + Otomatik Parquet Fallback):** Backend öncelikle yerel PostgreSQL `equora_db` veritabanına bağlanır ve yönetici onaylarını `manager_action_logs` tablosuna yazar. PostgreSQL kapalıysa sunucu çökmeden otomatik olarak `data/` altındaki Parquet dosyalarına ve yerel JSON aksiyon günlüğüne geçerek aktif veri kaynağını üst barda şeffafça gösterir.

### Veri Kaynakları ve Ampirik Kalibrasyon (Hibrit FEFO Veri Hattı)

Perakende zincirlerinin parti ve SKT bazlı (*lot-level*) stok hareket verileri ticari gizlilik nedeniyle kamuya açık değildir. Bu nedenle EQUORA, rastgele sentetik sayı üretmek yerine **4 gerçek ve referans perakende veri setinden** **Polars LazyFrame** ile çıkarılan ampirik profillerle kalibre edilmiş **180 günlük hibrit bir FEFO simülasyon ortamı** (`3 şube × 84 özgün SKU`, `Gamma-Poisson` talep ve günlük `IN`/`OUT`/`WASTE` hareketleri) kullanır:

| Kaynak Veri Seti | Veri Türü | Polars LazyFrame ile Çıkarılan Ampirik Parametreler |
| :--- | :--- | :--- |
| `turkish_market/MarketSales.xlsx` | Gerçek Türkiye market satış verisi | **6** bozulabilir gıda kategorisinde (`14 × 6`) **84 özgün ürün kataloğu**, işlem sıklığından kategori içi popülerlik ağırlığı (`popularity_weight`), `869...` EAN-13 barkod ve güncel TR fiyat ölçeklemesi |
| `fresh_retail/train.parquet` | Gerçek taze gıda perakende verisi (*FreshRetailNet-50K*) | Günlük satış dağılımı (ortalama/CV), sıfır-satış olasılığı (`zero_sale_prob`), hafta içi/hafta sonu ve tatil çarpanı, kötü hava/yağış (`precpt ≥ P90`) talep şoku frekansı ve `08:00–21:59`'a normalize 24 saatlik satış yoğunluğu |
| `grocery_inventory/Grocery_Inventory_and_Sales_Dataset.csv` | Envanter & satış verisi | `Date_Received`–`Expiration_Date` farkından kategori bazlı raf ömrü (`shelf_life_days`) dağılımı (`P10–P90`), stok devir hızı (`Inventory_Turnover_Rate`) ve medyan `Reorder_Level` / `Reorder_Quantity` oranları |
| `retail_markdown/SYNTHETIC Markdown Dataset.csv` | İndirim esnekliği referans verisi | `Markdown_1..4` kademelerinden medyan fiyat esnekliği (`markdown_elasticity`) ve `%0–%50` (`0.00`, `0.15`, `0.30`, `0.50`) indirim kademelerine göre satış artışı (lift) katsayıları |

---

## 6. 3 Adımda Hızlı Başlangıç

### Seçenek A — Tek Komutla Docker Compose (Önerilen · Production Ready)
PostgreSQL 16 veritabanını, otomatik Parquet bootstrap'ini, FastAPI backend'ini (CPU-only PyTorch + `libgomp1`) ve Nginx SPA frontend'ini harici `raw_data/` indirmeye gerek kalmadan (`demand_profile_cache.json` dahil) tek komutla ayağa kaldırır:

```bash
docker compose up --build
```
- **Uygulama (Anasayfa / Müşteri QR / Market Paneli / Doğrulama):** `http://localhost:8080`
  - `/`, `/musteri`, `/market`, `/dogrula`
- **FastAPI OpenAPI (`/docs`):** `http://localhost:8000/docs`
- **Ortam & port özelleştirme:** Tüm değişkenler için [`.env.example`](.env.example) dosyasına bakın; farklı bir portta başlatmak için:
  - **Linux / macOS (Bash):** `EQUORA_PORT=80 docker compose up --build`
  - **Windows (PowerShell):** `$env:EQUORA_PORT=80; docker compose up --build`
- **Temiz kapatma:** `docker compose down` *(PostgreSQL verileri `equora_pgdata` volume'ünde kalıcı korunur; ikinci açılış `< 2 sn` sürer).*

### Seçenek B — Yerel Geliştirme Ortamı (`start_equora.ps1`)
- **Ön Koşullar:** **Python 3.11+** (önerilen: `3.13`), **Node.js LTS** ve *(opsiyonel)* yerel PostgreSQL `equora_db` (kurulu değilse sistem otomatik yerel Parquet fallback ile çalışır).

```powershell
# 1) Bağımlılıkları kurun
pip install -r requirements.txt
cd frontend
npm.cmd install
cd ..

# 2) (Opsiyonel) Yerel PostgreSQL şemasını oluşturun
python db/init_db.py

# 3) Tek komutla başlatın
.\start_equora.ps1 -OpenBrowser
```
- **Anasayfa Vitrini:** `http://localhost:5173/`
- **Müşteri & Anonim QR Uygulaması (İndirimli + Ücretsiz ₺0 Dayanışma Kutusu):** `http://localhost:5173/musteri`
- **B2B Market & Yönetim Paneli (Kasiyer QR + dMRV Sertifika):** `http://localhost:5173/market`
- **Herkese Açık dMRV Sertifika Doğrulama (SHA-256):** `http://localhost:5173/dogrula`
- **FastAPI OpenAPI (`/docs`):** `http://127.0.0.1:8000/docs`

### Kalite Testleri & MLOps Komutları
```powershell
# 28/28 otomatik kalite testi (API, Faz 2B MILP, Faz 3C Müşteri & Kasiyer QR, Faz 3D dMRV Sertifika, sızıntı, TreeSHAP, RL maske, Twin)
python -m pytest tests/ -v

# Faz 2B coğrafi & adil eşleştirme motorunu CLI'dan çalıştırmak için
python -m src.donation_matching.matcher

# Kapalı döngü Performative Shift yeniden eğitim deneyini çalıştırmak için (~20 sn)
python -m src.digital_twin.retrain_closed_loop --days 60 --split-day 30
```

---

## 7. Proje Dizin Haritası & Teknik Raporlar

```text
EQUORA/
├── .github/workflows/ci.yml            # GitHub Actions CI (backend-tests, frontend-build, docker-build)
├── docs/
│   ├── API.md                          # Statik REST API dokümantasyonu (27 uç nokta)
│   ├── assets/equora-banner.svg        # Özel marka kapak görseli
│   └── screenshots/                    # 13 adet gerçek canlı uygulama ekran görüntüsü (4 yüzey + XAI, Kasiyer QR, A4 dMRV)
├── db/                                 # PostgreSQL şeması (schema.sql), init_db.py ve idempotent docker_bootstrap.py
├── data/                               # İşlenmiş Parquet ara çıktıları (ml, rl, inventory, digital_twin, ui)
├── models/                             # hurdle_v1/, hurdle_v2_adapted/, rl_pricing_v1/
├── reports/                            # Tüm fazların doğrulanmış JSON & Markdown raporları
├── src/                                # data_pipeline, ml_pipeline, explainability, rl_pricing, inventory_opt, donation_matching, digital_twin, api
├── frontend/                           # React + Vite + TypeScript + Tailwind + Nginx Dockerfile & reverse proxy
├── scripts/                            # docker_entrypoint.sh ve 13-ekran görüntüsü yakalama aracı
├── tests/                              # test_api.py, test_carbon_certificates.py, test_customer_qr.py, test_donation_matching.py, test_ml_pipeline.py, test_rl_and_twin.py
├── Dockerfile                          # Backend production imajı (Python 3.13-slim + libgomp1 + CPU-only PyTorch)
├── docker-compose.yml                  # 3 servisli production orkestrasyon (db + backend + frontend)
├── .env.example                        # PostgreSQL, port ve CORS ortam değişkeni şablonu
├── start_equora.ps1                    # Windows PowerShell yerel tek komut başlatıcı
├── LICENSE                             # MIT Lisansı
├── EQUORA_mimari.md                    # Matematiksel & sistem mimarisi teknik dokümantasyonu (Bölüm 1–14)
└── README.md                           # Proje vitrini (bu dosya)
```

### Doğrulanmış Raporlara Doğrudan Bağlantılar
- **Teknik Mimari (Bölüm 1–14):** [EQUORA_mimari.md](EQUORA_mimari.md)
- **Statik REST API Dokümantasyonu (27 Uç Nokta):** [docs/API.md](docs/API.md)
- **Faz 1 & 1.5 ML + Tweedie + ESG Raporu:** [reports/phase1_eval/summary.md](reports/phase1_eval/summary.md) · [evaluation_report.json](reports/phase1_eval/evaluation_report.json) · [shap_global_summary.json](reports/phase1_eval/shap_global_summary.json)
- **Faz 2A.2 RL Yarışı & Stres Testleri:** [reports/phase2a_rl_eval/summary.md](reports/phase2a_rl_eval/summary.md) · [rl_evaluation_report.json](reports/phase2a_rl_eval/rl_evaluation_report.json)
- **Faz 2 Akıllı Sipariş (Newsvendor):** [reports/phase2_smart_reorder/summary.md](reports/phase2_smart_reorder/summary.md) · [smart_reorder_report.json](reports/phase2_smart_reorder/smart_reorder_report.json)
- **Faz 2 60G Digital Twin & Drift + Faz 3B Retrain:** [reports/phase2_digital_twin/summary.md](reports/phase2_digital_twin/summary.md) · [retrain_summary.md](reports/phase2_digital_twin/retrain_summary.md) · [retrain_report.json](reports/phase2_digital_twin/retrain_report.json)
- **Faz 2B Coğrafi & Adil Bağış Eşleştirme:** [reports/phase2b_matching/summary.md](reports/phase2b_matching/summary.md) · [matching_report.json](reports/phase2b_matching/matching_report.json)

---

## 8. Gelecek Geliştirme Vizyonu

Faz 1, 1.5, 2A.2, 2B, Smart Reorder, Digital Twin ve Faz 3A/3B/3C/3D (Anasayfa, Anonim Müşteri QR & Ücretsiz Dayanışma Kutuları, Kasiyer Doğrulama ve dMRV Karbon Sertifikası) ile uçtan uca EQUORA çekirdeği tamamlanmıştır. Sonraki üretim adımları:

1. **Çok Mağazalı Rota Optimizasyonu (VRP):** Tek bir frigorifik aracın aynı akşam birden fazla şubeden paket toplayıp birden fazla yardım kurumuna bırakması.
2. **POS & Mobil Kamera Entegrasyonu:** `/market` içindeki Kasiyer QR doğrulama akışının mağaza barkod/kamera okuyucularına ve ERP kasa fişlerine doğrudan bağlanması.
3. **Akredite VVB / Karbon Piyasası API Köprüsü:** EQUORA dMRV JSON/CSV denetim paketlerinin Verra/Gold Standard VVB doğrulayıcı portallarına ve e-Belge / GVK Md. 40/10 muhasebe yazılımlarına otomatik gönderimi.
