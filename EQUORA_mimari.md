# EQUORA — Faz 1: Elde Kalacak Ürün Tahmini (ML) Mimarisi

Bu doküman, **EQUORA** projesinin birinci aşaması olan *son tüketim tarihi (SKT) yaklaşan ve satılamayacak ürünlerin önceden tahmin edilmesi* probleminin teorik çerçevesini, veri modelini, matematiksel formülasyonunu ve doğrulama stratejisini tanımlar.

## 1. Problemin Tanımı ve Gözlem Birimi

Klasik perakende modelleri *"Yarın* $X$ *ürününden kaç adet satılır?"* sorusuna odaklanır. EQUORA ise problemi **sonlu ömürlü bir partinin (lot) sağkalım ve kuyruk problemi** olarak ele alır.

Veritabanımızdaki `products` ve `stock_movements` (`IN`, `OUT`, `WASTE`) tablolarından **zamanda geriye dönük sızıntısız kesitler (point-in-time snapshots)** üretilir. Modelin karar birimi tek bir ürün değil, **(Parti, Gün)** ikilisidir:

$$
(b, t)
$$

**Değişkenler:**

* $b$: Belirli bir mağaza (`store_id`), ürün (`product_id`) ve son tüketim tarihine (`expiry_date`) sahip tekil ürün partisi.

* $t$: Tahminin yapıldığı gün (gün sonu değerlendirme anı).

Her $t$ günü akşamında, rafta hâlâ stoğu bulunan her aktif parti $b$ için şu iki temel soruya yanıt aranır:

1. Bu parti son tüketim tarihine kadar tamamen tükenecek mi, yoksa elde fire kalacak mı?

2. Eğer elde kalacaksa, SKT günü geldiğinde tahmini kaç adet ürün çöpe gidecek?

## 2. Anlık Stok ve FEFO Kuyruk Fiziği

### 2.1. Anlık Kalan Stok Hesabı

`stock_movements` tablosundaki hareket kayıtlarından, herhangi bir $t$ gününün sonundaki kalan stok şu şekilde yeniden inşa edilir:

$$
I_{b,t} = \sum_{\tau \le t} Q^{\text{IN}}_{b,\tau} - \sum_{\tau \le t} Q^{\text{OUT}}_{b,\tau}
$$

**Değişkenler:**

* $I_{b,t}$: Parti $b$'nin $t$ günü sonundaki kalan stok adedi (`remaining_qty`).

* $\tau$: $t$ gününe kadar (ve $t$ günü dahil) gerçekleşmiş hareket zamanları.

* $Q^{\text{IN}}_{b,\tau}$: Parti $b$'ye $\tau$ zamanında giren (`IN`) ürün adedi.

* $Q^{\text{OUT}}_{b,\tau}$: Parti $b$'den $\tau$ zamanında satılan (`OUT`) ürün adedi.

### 2.2. Üst Kuyruk (Upstream FEFO Queue) ve Efektif Stok

Market operasyonları **FEFO (First Expired, First Out)** prensibiyle çalıştığı için, aynı ürünün daha yakın SKT'li bir partisi tükenmeden yeni partiden satış gerçekleşmez. Bu nedenle bir partinin gerçek satış baskısını ölçmek için önündeki kuyruk stoğu da hesaba katılır:

$$
I^{\text{eff}}_{b,t} = I_{b,t} + \sum_{k \in \mathcal{U}(b,t)} I_{k,t}
$$

**Değişkenler:**

* $I^{\text{eff}}_{b,t}$: Parti $b$'nin $t$ günündeki efektif (kuyruk dahil) stok adedi.

* $I_{b,t}$: Parti $b$'nin kendi kalan stoğu.

* $\mathcal{U}(b,t)$: Aynı mağaza ve aynı ürüne ait olup, $t$ gününde hâlâ aktif olan ve son tüketim tarihi parti $b$'den daha erken olan ($T_k < T_b$) partiler kümesi.

* $I_{k,t}$: Ön kuyruktaki $k$ partisinin $t$ günündeki kalan stok adedi.

## 3. Model Mimarisi: İki Aşamalı (Hurdle) Yapı

Veritabanımızdaki dağılımda kapanmış partilerin yaklaşık yarısında fire sıfır ($W_b = 0$), diğer yarısında ise pozitif bir tam sayıdır ($W_b > 0$). İstatistikte bu yapıya **sıfır şişkinlikli (zero-inflated)** veri denir.

Tek bir klasik regresyon modeli bu dağılımda sıfır ile pozitif değerler arasında ortalama almaya çalışıp yanlı tahmin üretir. Bu nedenle **İki Aşamalı Hurdle Mimarisi** (LightGBM / XGBoost tabanlı) planlanmıştır:

### Aşama 1: Fire Olasılığı Sınıflandırıcısı (Classification)

Bir partinin SKT günü geldiğinde elde kalma olasılığını tahmin eder:

$$
\hat{p}_{b,t} = P(W_b > 0 \mid \mathbf{x}_{b,t})
$$

**Değişkenler:**

* $`\hat{p}_{b,t}`$: Parti $b$'nin $t$ günü itibarıyla fire verme olasılığı ($`0 \le \hat{p}_{b,t} \le 1`$).

* $W_b$: Parti $b$'nin SKT sonunda gerçekleşen gerçek fire adedi (`WASTE`).

* $\mathbf{x}_{b,t}$: Parti $b$'nin $t$ gününe kadar bilinen tüm durum ve geçmiş özellik vektörü.

### Aşama 2: Koşullu Fire Miktarı Regresörü (Conditional Regression)

Yalnızca gerçekten fire vermiş ($W_b > 0$) partiler üzerinde eğitilir ve *"eğer fire oluşursa kaç adet kalır?"* sorusunu yanıtlar:

$$
\hat{q}_{b,t} = \mathbb{E}[W_b \mid W_b > 0, \mathbf{x}_{b,t}]
$$

**Değişkenler:**

* $\hat{q}_{b,t}$: Fire oluşması koşuluyla parti $b$'den elde kalması beklenen ürün adedi.

* $\mathbb{E}[\cdot]$: Koşullu beklenen değer operatörü.

* $W_b$: Parti $b$'nin gerçek fire adedi.

* $\mathbf{x}_{b,t}$: Parti $b$'nin $t$ günündeki özellik vektörü.

### Birleşik Beklenen Fire Tahmini

İki modelin çıktısı birleştirilerek partinin beklenen fire adedi elde edilir; ayrıca $`\hat{p}_{b,t}`$ ve $`\hat{q}_{b,t}`$ değerleri Faz 2'deki RL ajanına ayrı ayrı sinyal olarak beslenir:

$$
\hat{W}_{b,t} = \hat{p}_{b,t} \times \hat{q}_{b,t}
$$

**Değişkenler:**

* $\hat{W}_{b,t}$: Parti $b$ için $t$ gününde hesaplanan beklenen fire adedi.

* $\hat{p}_{b,t}$: Aşama 1 modelinden gelen fire olasılığı.

* $\hat{q}_{b,t}$: Aşama 2 modelinden gelen koşullu fire miktarı tahmini.

> **Alternatif Kıyaslama (Benchmark):** Hurdle mimarisine ek olarak, sıfır yığılmasını tek dağılımda modelleyebilen **Tweedie Kayıp Fonksiyonlu** ($1 < p < 2$) tekil bir LightGBM modeli de kıyaslama (ablation) amacıyla test edilecektir.

## 4. Alan Bilgisine Dayalı Özellik Mühendisliği (Feature Engineering)

Ağaç tabanlı modeller oranları ve fiziksel envanter ilişkilerini doğrudan ham sütunlardan öğrenmekte zorlanır. Bu nedenle aşağıdaki temel özellikler Polars ile türetilecektir:

### 4.1. SKT'ye Kalan Gün (Days to Expiry)

$$
\text{DTE}_{b,t} = T_b - t
$$

**Değişkenler:**

* $\text{DTE}_{b,t}$: Parti $b$'nin $t$ gününden itibaren son tüketim tarihine kalan gün sayısı.

* $T_b$: Parti $b$'nin son tüketim tarihi (`expiry_date`).

* $t$: Gözlem / tahmin tarihi.

### 4.2. Kalan Stok Oranı (Remaining Ratio)

$$
r_{b,t} = \frac{I_{b,t}}{Q^{\text{IN}}_{b}}
$$

**Değişkenler:**

* $r_{b,t}$: Parti $b$'nin ilk giriş miktarına göre rafta kalan yüzdelik oranı ($0 \le r_{b,t} \le 1$).

* $I_{b,t}$: Parti $b$'nin $t$ günündeki kalan stoğu.

* $Q^{\text{IN}}_{b}$: Parti $b$'nin markete ilk giriş (`IN`) toplam adedi.

### 4.3. Hareketli Satış Hızı (Rolling Sales Velocity)

Ürün ve mağaza bazında son $w$ günlük ortalama satış hızını ($`w \in \{3, 7, 14\}`$ gün) ölçer:

$$
v^{(w)}_{s,u,t} = \frac{1}{w} \sum_{j=0}^{w-1} S_{s,u,t-j}
$$

**Değişkenler:**

* $v^{(w)}_{s,u,t}$: Mağaza $s$'deki $u$ ürününün $t$ günü itibarıyla son $w$ günlük ortalama günlük satış hızı.

* $w$: Hareketli pencere uzunluğu (3, 7 veya 14 gün).

* $S_{s,u,t-j}$: Mağaza $s$'de $u$ ürününün $(t-j)$ günündeki toplam `OUT` satış adedi.

### 4.4. Stok Karşılama Süresi (Days of Cover — DoC)

Mevcut satış hızıyla, kuyruk dahil efektif stoğun kaç günde eriyeceğini gösterir:

$$
\text{DoC}_{b,t} = \frac{I^{\text{eff}}_{b,t}}{v^{(7)}_{s,u,t} + \epsilon}
$$

**Değişkenler:**

* $\text{DoC}_{b,t}$: Parti $b$'nin (ve önündeki FEFO kuyruğunun) mevcut talep hızıyla tükenmesi için gereken tahmini gün sayısı.

* $I^{\text{eff}}_{b,t}$: Parti $b$'nin $t$ günündeki kuyruk dahil efektif stok adedi.

* $v^{(7)}_{s,u,t}$: İlgili mağaza ve ürünün son 7 günlük ortalama günlük satış hızı.

* $\epsilon$: Sıfıra bölme hatasını önleyen çok küçük pozitif sabittir (örneğin $\epsilon = 10^{-5}$).

### 4.5. Boyutsuz Fire Risk İndeksi (Cover-to-Expiry Ratio)

Modelin en güçlü tekil sinyalidir. $\rho_{b,t} > 1$ olması, mevcut satış hızıyla partinin SKT'ye yetişemeyeceğinin matematiksel göstergesidir:

$$
\rho_{b,t} = \frac{\text{DoC}_{b,t}}{\max(\text{DTE}_{b,t}, 1)}
$$

**Değişkenler:**

* $\rho_{b,t}$: Parti $b$'nin $t$ günündeki boyutsuz fire risk indeksi.

* $\text{DoC}_{b,t}$: Efektif stoğun tükenmesi için gereken gün sayısı.

* $\text{DTE}_{b,t}$: SKT'ye kalan gün sayısı (sıfıra bölünmeyi önlemek için alt sınır $1$ alınır).

### 4.6. Talep İvmesi (Demand Momentum)

Ürüne olan talebin son günlerde hızlanıp hızlanmadığını veya şok yaşayıp yaşamadığını yakalar:

$$
m_{s,u,t} = \frac{v^{(3)}_{s,u,t} + \epsilon}{v^{(14)}_{s,u,t} + \epsilon}
$$

**Değişkenler:**

* $m_{s,u,t}$: Mağaza $s$'deki $u$ ürününün $t$ günündeki talep ivme katsayısı ($m < 1$ yavaşlayan talep, $m > 1$ hızlanan talep).

* $v^{(3)}_{s,u,t}$: Son 3 günlük ortalama satış hızı.

* $v^{(14)}_{s,u,t}$: Son 14 günlük ortalama satış hızı.

* $\epsilon$: Sıfıra bölme hatasını önleyen küçük sabittir.

### 4.7. Ek Bağlamsal Özellikler

* **Ürün ve Kategori Bilgileri:** `category`, `shelf_life_days`, `unit_price`, `store_id`.

* **Takvim Sinyalleri:** Haftanın günü (`day_of_week`), hafta sonu bayrağı (`is_weekend`), kalan pencere içinde hafta sonu olup olmadığı (`weekend_days_left`), ayın maaş dönemi bayrağı.

* **Gecikmeli İndirim (Lagged Discount):** Sızıntıyı önlemek için yalnızca $(t-1)$ ve önceki günlerin ortalama `discount_rate` değeri.

## 5. Veri Sızıntısını Önleme ve Doğrulama Stratejisi

Zaman serisi ve envanter verilerinde klasik rastgele bölme (`train_test_split`) yapay olarak yüksek skor üretir. Bunu engellemek için 3 katı kural uygulanır:

1. **Sağdan Sansürleme (Right-Censoring) Filtresi:**
   Veri setindeki son simülasyon tarihi $T_{\max}$ olmak üzere, yalnızca yaşam döngüsü tamamen kapanmış partiler eğitim ve test setine alınır:

   ```math
   T_b < T_{\max}
   ```

   **Değişkenler:**

   * $T_b$: Parti $b$'nin son tüketim tarihi (`expiry_date`).

   * $T_{\max}$: Veritabanındaki en son gözlem/simülasyon günü.

   $T_b \ge T_{\max}$ koşulundaki aktif partiler eğitimden dışlanır ve **canlı risk tahmini (inference)** seti olarak kullanılır.

2. **Parti Bazlı Zamansal Bölme (Group-Temporal Split):**
   Aynı partiye ait farklı gün kesitleri asla hem eğitim hem test setine bölünmez. Kapanmış partiler giriş tarihine göre sıralanır: ilk **%75**'lik dönem eğitim (train), sonraki **%10**'luk dönem doğrulama (validation / eşik optimizasyonu), son **%15**'lik dönem test (out-of-time test) seti olarak ayrılır.

3. **İndirim Sızıntısı (Discount Leakage) Koruması:**
   Tahmin anında ($t$ günü) simülatörün o gün uyguladığı acil indirim oranı özelliğe doğrudan verilmez; yalnızca geçmiş günlerin indirim ortalaması kullanılır.

## 6. Asimetrik Maliyet ve Karar Eşiği Optimizasyonu

Perakende fire tahmininde iki hata türünün finansal ve sosyal maliyeti eşit değildir:

* **False Negative (FN):** Gerçekte çöpe gidecek bir partiyi kaçırmak (ürün maliyeti + imha maliyeti + karbon ayak izi kaybı).

* **False Positive (FP):** Zaten satılacak bir partiye gereksiz erken indirim yapmak (yalnızca kâr marjından sınırlı kayıp).

Bu nedenle sınıflandırma karar eşiği $\theta$ standart $0.50$ yerine beklenen toplam maliyeti minimize edecek şekilde optimize edilir:

$$
\theta^* = \arg\min_{\theta \in (0,1)} \Big( C_{\text{FN}} \cdot \text{FN}(\theta) + C_{\text{FP}} \cdot \text{FP}(\theta) \Big)
$$

**Değişkenler:**

* $\theta^*$: Optimum sınıflandırma karar eşiği (genellikle $0.30 - 0.40$ bandında).

* $\theta$: Aday olasılık eşiği ($\hat{p}_{b,t} \ge \theta$ ise parti "riskli" işaretlenir).

* $C_{\text{FN}}$: Birim fireyi kaçırmanın (False Negative) maliyeti.

* $\text{FN}(\theta)$: Eşik $\theta$ seçildiğinde kaçırılan fire adedi/sayısı.

* $C_{\text{FP}}$: Birim ürüne gereksiz indirim/aksiyon uygulamanın (False Positive) maliyeti.

* $\text{FP}(\theta)$: Eşik $\theta$ seçildiğinde yanlış alarm verilen güvenli parti sayısı.

### EQUORA Aksiyon Fazlarına Yönlendirme (Faz 2 RL Girdisi)

ML modelinin ürettiği $`\hat{p}_{b,t}`$, $`\hat{q}_{b,t}`$ ve $`\text{DTE}_{b,t}`$ çıktıları partiyi aşağıdaki karar fazlarına yönlendirir:

| Koşul | Atanan Faz | Operasyonel Aksiyon |
| ----- | ----- | ----- |
| $`\hat{p}_{b,t} < \theta^*`$ | `HOLD` | Normal raf satışına devam edilir. |
| $`\hat{p}_{b,t} \ge \theta^*`$ ve $`2 \le \text{DTE}_{b,t} \le 4`$ | `DYNAMIC_DISCOUNT` | Dinamik indirim uygulanır (kâr kurtarma + EQUORA komisyonu). |
| $`\hat{p}_{b,t} \ge \theta^*`$ ve $`\text{DTE}_{b,t} = 1`$ | `SOCIAL_AID` | RL ajanı ürünü en yakın ve en uygun ihtiyaç sahibine (anonim QR) atar. |
| $`\hat{p}_{b,t} \ge \theta^*`$ ve $`\text{DTE}_{b,t} = 0`$ | `URGENT_BULK` | Toplu acil kurtarma (aşevi, KYK yurdu veya barınak yönlendirmesi). |

## 7. Değerlendirme Metrikleri

Modelin başarısı hem teknik doğruluk hem de iş/ESG etkisi açısından ölçülür:

* **Teknik Metrikler:**

  * *Aşama 1 (Sınıflandırma):* PR-AUC, ROC-AUC ve özellikle $\text{DTE} = 2$ (48 saat kala) seviyesindeki **Recall** ve **Precision**.

  * *Aşama 2 (Regresyon):* Gerçek fire adedi üzerinden MAE, RMSE ve toplam hacim sapması (WAPE):

    ```math
    \text{WAPE} = \frac{\sum_{i=1}^{N} \left|W_i - \hat{W}_i\right|}{\sum_{i=1}^{N} W_i}
    ```

    **Değişkenler:**

    * $\text{WAPE}$: Ağırlıklı Mutlak Yüzde Hata (Weighted Absolute Percentage Error).

    * $N$: Test setindeki toplam gözlem sayısı.

    * $W_i$: $i$-inci gözlemin gerçekleşen gerçek fire adedi.

    * $\hat{W}_i$: $i$-inci gözlemin model tarafından tahmin edilen fire adedi.

* **İş ve Sosyal Etki (ESG) Metrikleri:**

  * 48 saat önceden yakalanan toplam fire yüzdesi.

  * Kurtarılan ürün adedi ve parasal değer ($\text{TL}$).

  * Önlenen tahmini karbon salımı ($\text{kg } \text{CO}_2$).

---

## 8. Faz 1.5 — Ablation, Kalibrasyon ve Açıklanabilirlik (TreeSHAP)

Faz 1 temel Hurdle mimarisi aşağıdaki bilimsel doğrulama ve iyileştirme katmanlarıyla güçlendirilmiştir:

1. **Koşullu Regresör Hedef/Kayıp Ablasyonu (`log1p_l2` + Duan Smearing):**
   Sağa çarpık pozitif fire dağılımlarında ($W_b > 0$) `raw_l2`, `log1p_l2`, `raw_l1` ve `poisson` adayları Validation WAPE üzerinde yarıştırılmıştır. `log1p_l2` stratejisi en düşük Validation WAPE'yi üretmiştir. Log-uzayından adet uzayına dönüşte Jensen eşitsizliği yanlılığını gidermek için **Duan Smearing** düzeltmesi uygulanır:

   ```math
   \hat{q}_{b,t} = \text{clip}\!\Big(\exp(\hat{z}_{b,t}) \cdot \hat{\phi}_{\text{Duan}} - 1,\; 0,\; I_{b,t}\Big), \quad \hat{\phi}_{\text{Duan}} = \frac{1}{n_+}\sum_{i=1}^{n_+} \exp\!\big(\log(1+W_i) - \hat{z}_i\big)
   ```

2. **Hurdle vs. Tek Aşamalı Tweedie ($`p^* = 1.4`$) Kıyaslaması:**
   `variance_power` $`\in \{1.2, 1.4, 1.6, 1.8\}`$ taramasında en iyi Tweedie modeli $p^* = 1.4$ ile Test WAPE `%57.89` ve PR-AUC `0.8590` verirken, EQUORA İki Aşamalı Hurdle modeli Test WAPE `%57.64` ve PR-AUC `0.9061` ile her iki eksende üstünlük sağlamıştır.
3. **Sızıntısız Olasılık Kalibrasyonu:**
   Validation seti `batch_id` bazında kronolojik iki yarıya (`val_cal`, `val_check`) bölünerek Isotonic/Sigmoid kalibratör yalnızca `val_check` Brier Score'u iyileştirirse aktif edilir.
4. **Yerleşik C++ TreeSHAP (`pred_contrib=True`):**
   Harici bağımlılık olmadan her parti için yerel Shapley katkıları hesaplanır ve toplamsallık (efficiency) aksiyomu ($\phi_0 + \sum_{j=1}^{27}\phi_j = \text{raw score}$, tolerans $< 10^{-4}$) otomatik testlerle doğrulanır.

---

## 9. Faz 2A.2 — RL Dinamik İndirim MDP Formülasyonu

Eşik üstü riskli partiler için indirim zamanlaması ve derinliği ($`d_t \in \{0\%, 10\%, 20\%, 30\%, 40\%, 50\%\}`$), `21` boyutlu normalize durum uzayına sahip bir **Markov Karar Süreci (MDP)** olarak modellenmiştir (`EquoraDiscountEnv`):

* **Durum Vektörü ($\mathbf{s}_t \in [0, 1]^{21}$):** Kalan stok oranı, efektif FEFO stoğu, ön kuyruk payı, kalan gün ($\text{DTE}$), raf ömrü oranı, Faz 1 Hurdle sinyalleri ($\hat{p}, \hat{q}/I, \rho$), satış hızı & ivme, birim fiyat, kategori elastikiyeti, önceki indirim $d_{t-1}$, takvim özellikleri, kalan pencere adımı, stok eritme kapasitesi ve birim $\text{CO}_2$ gölge fiyat oranı.
* **Monoton Aksiyon Maskesi (`MaskablePPO`):** Perakende fiyat itibarını korumak için bir partiye indirim uygulandıktan sonra fiyat geri yükseltilemez ($d_t \ge d_{t-1}$) ve $\hat{p} < \theta^*$ iken indirim kapısı kapalı tutulur; tüm deneylerde **0 monotonluk ihlali** garanti edilir.
* **Çıkar Çatışmasız Ödül Fonksiyonu:** Brüt indirimli satış geliri, `%8` EQUORA komisyonu şeffaf muhasebesi, etiket değişim cezası (`churn_penalty`), terminal artık fire cezası (`0.35 × birim fiyat`) ve `2.50 TL / kg CO2e` karbon gölge fiyatını tek dengeli amaç fonksiyonunda birleştirir.
* **Karşılaştırma & Stres Testleri:** `MaskablePPO`, 1.805 Out-of-Time test bölümünde `NoDiscountPolicy`, `StaticRulePolicy`, `Phase1MLFixedDiscountPolicy`, `MyopicExpectedValuePolicy` ve `DQN_Benchmark` ile yarıştırılmış; eşleştirilmiş t-testlerinde sosyal-ekonomik değer ($p < 0.001$), fire azalımı ($p = 2.9\times 10^{-81}$) ve $\text{CO}_2$ önleme ($p = 7.1\times 10^{-17}$) açısından istatistiksel anlamlılık kanıtlanmıştır.

---

## 10. Faz 2 — Perishable Newsvendor Akıllı Yeniden Sipariş (`SmartReorderOptimizer`)

İsrafı yalnızca rafta değil **sipariş anında (kaynakta)** önlemek için her `(store_id, product_id)` ikilisi (252 çift) için bozulabilir ürün **Newsvendor** optimizasyonu kurulmuştur:

$$
\text{CF}_{s,u} = \frac{c_u}{c_u + c_o^{\text{eff}}}, \qquad c_o^{\text{eff}} = c_{\text{satın alma}} + c_{\text{imha}} - \gamma_{\text{RL}}(\text{kategori}) \cdot p_{\text{birim}}
$$

* **RL Salvage Geri Beslemesi ($\gamma_{\text{RL}}$):** Faz 2A.2'den ölçülen kategori bazlı dinamik indirim kurtarma oranları aşırı sipariş maliyetini ($c_o^{\text{eff}}$) gerçekçi biçimde günceller.
* **Operasyonel Kısıtlar:** Önerilen sipariş miktarı $Q^*$ ilgili kategorinin koli katına (`case_pack`) yuvarlanır ve mevcut ortalama siparişin $[0.65\times, 1.20\times]$ güvenli bandında tutulur.
* **Etki:** Ortalama `-%8.47` sipariş kalibrasyonu ile aylık **4.409 adet** fire, **₺491.536** maliyet ve **23.6 ton $\text{CO}_2\text{e}$** tasarrufu sağlanır.

---

## 11. Kapalı Döngü Digital Twin, Performative Shift & Adaptif Retrain

Fiyatlama ve sipariş kararlarının birbirini beslediği kapalı döngü etkisini ve **yok satma (stockout)** riskini dürüstçe ölçmek için 60 günlük **Ortak Rastgele Sayılar (CRN)** tabanlı `EquoraDigitalTwin` motoru geliştirilmiştir:

1. **3 Paralel CRN Senaryosu:** `BASELINE_NO_ACTION`, `EQUORA_PRICING_ONLY` ve `EQUORA_FULL` birebir aynı hava, talep ve koli şoklarını görür; her adımda `negative_stock_count == 0` doğrulanır. `EQUORA_FULL` 60 günde fireyi **-%51.15**, karbon salımını **75.2 ton $\text{CO}_2\text{e}$** azaltırken sosyal-ekonomik değeri **+₺758.431** artırır ve ortalama stockout oranını `%2.67` bandında tutar.
2. **Performative Drift İzleyici (`DriftMonitor`):** AI kendi müdahalesiyle fire oranını `%61 → %35.9`'a düşürdüğünde özellik dağılımında (`PSI > 0.20`) ve olasılık kalibrasyonunda **Performative Shift** oluşur ve sistem otomatik `RETRAIN_RECOMMENDED` alarmı üretir.
3. **Kapalı Döngü Adaptif Yeniden Eğitim (`ClosedLoopRetrainer`):** Orijinal `models/hurdle_v1/` korunarak Gün `1..30` yeni rejim verisi (`ağırlık=1.00`) ve tarihsel eğitim (`ağırlık=0.30`) harmanıyla `models/hurdle_v2_adapted/` eğitilir. Gün `31..60` (`DTE 2..4`, 0 parti çakışması) Out-of-Time penceresinde Brier Score **-%27.51** (`0.2888 → 0.2094`), ECE **-%68.38** (`0.2863 → 0.0905`), birleşik WAPE **-52.65 puan** (`%175.99 → %123.34`) ve MAE **-%29.92** (`6.66 → 4.67 adet`) iyileşmiştir.

---

## 12. Faz 3A/3B Sistem Mimarisi ve Faz 2B Sosyal Yardım Sözleşmesi

* **Backend (`src/api/`):** Saf Polars tabanlı FastAPI katmanı; PostgreSQL-First (`equora_db`) çalışır, veritabanı erişilemezse otomatik yerel Parquet + `data/ui/manager_action_logs.json` moduna düşer. Yöneticilerin tekil/toplu indirim, özel oran override ve bağışa ayırma kararları kalıcı olarak `manager_action_logs` tablosunda saklanır.
* **Frontend (`frontend/`):** React + TypeScript + Tailwind + Recharts ile 4 ana ekran + `Kurum Önizleme` görünümü ve 3 rollü demo değiştirici (`Yönetim & Jüri`, `Market Yöneticisi`, `Kurum Önizleme`).
* **Faz 2B Entegrasyon Sözleşmesi (`expected_residual_qty`):** Faz 2A.2 dinamik fiyatlama sonrasında satılamadan kalması beklenen her partinin `expected_residual_qty` çıktısı ve yöneticilerin `SEND_TO_DONATION` kararları doğrudan canlı bağış havuzunu besler.

---

## 13. Faz 2B — Coğrafi & Adil Yardım Kuruluşu Eşleştirme (MILP Formülasyonu)

İndirim sonrası elde kalacak artık stoğun (veya yöneticilerce doğrudan bağışa ayrılan partilerin) **3 İstanbul şubesinden** (Kadıköy, Beşiktaş, Üsküdar) çevre ilçelerdeki **14 yardım kuruluşuna** (5 Gıda Bankası, 4 Aşevi, 3 Öğrenci Yurdu, 2 Barınak) atanması, `scipy.optimize.milp` ile kısıtlı bir tamsayılı doğrusal programlama problemi olarak çözülmüştür (`src/donation_matching/matcher.py`):

* **Uygunluk Skoru ($S_{i,j}$):**

  ```math
  S_{i,j} = w_d \cdot e^{-d_{i,j}/4.0} + w_e \cdot \left(1 - \frac{R^{(7)}_j}{\max_k R^{(7)}_k + 1}\right) + w_u \cdot \text{UrgencyFit}_{i,j}
  ```

  Burada $`d_{i,j}`$ iki WGS84 noktası arasındaki Haversine mesafesi (`km`), $`R^{(7)}_j`$ kurumun son 7 gündeki birikimli alımı, $`\text{UrgencyFit}_{i,j}`$ ise $\text{DTE}=0$ acil partilerin aynı gün sıcak tüketim yapan aşevi/barınaklarla uyum katsayısıdır.
* **Sert Operasyonel Kısıtlar:**
  1. **Bölünmezlik:** $`\sum_j y_{i,j} \le 1`$, $`y_{i,j} \in \{0, 1\}`$.
  2. **Soğuk Zincir:** Et, Süt, Şarküteri ve Hazır Gıda partileri yalnızca `+4°C` soğuk zincirine sahip kurumlara atanabilir.
  3. **Mesafe Tavanı:** Soğuk zincir partileri için $d_{i,j} \le 8\text{ km}$, diğerleri için $d_{i,j} \le 15\text{ km}$.
  4. **Günlük Kapasite:** $\sum_i q_i \cdot y_{i,j} \le \text{Cap}_j$ (0 aşım garantisi).
* **Doğrulanmış Sonuç (Naive En Yakına Yığ vs. EQUORA MILP):** 239/239 parti (`2.479` paket, `%100` kapsama, `3.685` öğün, `12.9 ton CO₂e`) `14/14` kuruma ortalama `2.28 km` mesafeyle atanmış; Naive yaklaşımdaki `3` kurumluk (`1.709` fazla paket) kapasite aşımı `0`'a indirilmiş, günlük dağıtım Gini katsayısı `0.8028 → 0.2987` ve 7 günlük kümülatif Gini `0.5295 → 0.2390` seviyesine iyileştirilmiştir. Onaylanan teslimatlar deterministik `EQ-S{store}-{org}-{hash4}` koduyla PostgreSQL `donation_allocations` tablosunda saklanır.

---

## 14. Faz 3C & 3D — İki Taraflı Anonim QR & dMRV Karbon Tasarruf Sertifikası

Perakende gıda kurtarma zincirinin son halkasında **tüketici erişimi** ve **denetlenebilir karbon muhasebesi (dMRV)** birleştirilmiştir:

1. **İki Taraflı KVKK Anonim QR Döngüsü (`src/api/qr_service.py`):**
   * Canlı `rl_discount_recommendations` verisinden şube bazlı **Sürpriz Kurtarma Paketleri**, bağış havuzundan ayrılan günlük limitli **Ücretsiz Dayanışma Kutuları (`₺0`, `EQ-FREE-...`)** ve **Tekil İndirimli Ürünler** sunulur.
   * Rezervasyon anında stok anlık düşülür, iptalde geri açılır; kasiyer tarafında (`/market`) hem müşteri (`EQ-RES-...` / `EQ-FREE-...`) hem Faz 2B kurum (`EQ-S...`) kodları kişisel veri (PII) içermeden doğrulanır ve ikinci okutmada `409 Conflict` ile engellenir.
2. **dMRV Karbon Tasarruf Sertifikası & Çifte Sayım Kilidi (`src/api/carbon_certificate_service.py`):**
   * Yalnızca **gerçekleşmiş teslimatlar** (`donation_allocations` → `CONFIRMED`/`DISPATCHED` ve `qr_reservations` → `PICKED_UP`) sertifika havuzuna alınır; her kalem `carbon_certificate_items` tablosunda `UNIQUE (source_type, source_ref_id)` kısıtıyla kilitlenerek aynı teslimat için ikinci sertifika basılması engellenir.
   * **Net Karbon Muhasebesi (Yeşil Yıkama Koruması):**

     ```math
     \text{Net Önlenen CO}_2\text{e} = \text{Brüt Gıda LCA CO}_2\text{e} - \text{Lojistik Taşıma CO}_2\text{e}
     ```

     Aynı `(store_id, org_id)` rotasındaki kurum teslimatları tek araç seferi olarak değerlendirilir (`0.18 kg CO₂/km` standart, `0.22 kg CO₂/km` `+4°C` frigorifik araç) ve sefer emisyonu kalemlere ağırlık oranında dağıtılır; yerinde müşteri QR teslimatlarında nakliye emisyonu `0.0 kg`'dır.
   * **Kriptografik `SHA-256` Mühür & Herkese Açık Doğrulama (`/dogrula/{cert_no}`):** Sertifika metaverisi ve sıralı kilitli kalemlerin kanonik JSON temsilinden deterministik `SHA-256` üretilir; `/api/certificates/verify/{cert_no}` uç noktası hash'i canlı yeniden hesaplayarak belge bütünlüğünü doğrular.
   * **Denetim & Uyumluluk Çıktıları:** Resmi A4 yazdırılabilir/PDF sertifika görünümü (`@media print`), denetçi (VVB / TSRS / GVK Md. 40/10) `JSON` & `CSV` indirme paketleri ve açık ISO 14064-2 / GHG Scope 3 metodoloji dipnotu.


