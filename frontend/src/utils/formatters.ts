export function formatTL(value: number, decimals = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `₺${safe.toLocaleString("tr-TR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatNumber(value: number, decimals = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString("tr-TR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatPct(value: number, decimals = 1): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `%${safe.toLocaleString("tr-TR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatSignedPct(value: number, decimals = 1): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe > 0 ? "+" : "";
  return `${sign}${safe.toLocaleString("tr-TR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

export function formatDateTr(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  const parts = isoDate.slice(0, 10).split("-");
  if (parts.length !== 3) return isoDate;
  const months = [
    "Ocak",
    "Şubat",
    "Mart",
    "Nisan",
    "Mayıs",
    "Haziran",
    "Temmuz",
    "Ağustos",
    "Eylül",
    "Ekim",
    "Kasım",
    "Aralık",
  ];
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  return `${d} ${months[m] ?? parts[1]} ${parts[0]}`;
}

const TR_WORD_MAP: Record<string, string> = {
  PINAR: "Pınar",
  EKMEGI: "Ekmeği",
  EKMEK: "Ekmek",
  DILIMLI: "Dilimli",
  YAGLI: "Yağlı",
  YAGSIZ: "Yağsız",
  YARIM: "Yarım",
  AC: "Aç",
  BITIR: "Bitir",
  KUSBASI: "Kuşbaşı",
  SOGAN: "Soğan",
  KOY: "Köy",
  SUZME: "Süzme",
  CILEKLI: "Çilekli",
  CILEK: "Çilek",
  CIKO: "Çiko",
  CIKOLATALI: "Çikolatalı",
  TAVUK: "Tavuk",
  PILIC: "Piliç",
  IZGARA: "Izgara",
  ISLENMIS: "İşlenmiş",
  BUYUK: "Büyük",
  KUCUK: "Küçük",
  YOGURT: "Yoğurt",
  SUT: "Süt",
  SUTU: "Sütü",
  KASAR: "Kaşar",
  PEYNIR: "Peynir",
  PEYNIRI: "Peyniri",
  TEREYAGI: "Tereyağı",
  HAVUC: "Havuç",
  YESIL: "Yeşil",
  KIRMIZI: "Kırmızı",
  PATLICAN: "Patlıcan",
  KIVIRCIK: "Kıvırcık",
  SEFTALI: "Şeftali",
  UZUM: "Üzüm",
  POGACA: "Poğaça",
  COREK: "Çörek",
  BOREK: "Börek",
  SUTLAC: "Sütlaç",
  GOGUS: "Göğüs",
  GOGSU: "Göğsü",
  KIYMA: "Kıyma",
  KOFTE: "Köfte",
  PASTIRMA: "Pastırma",
  FUME: "Füme",
  HINDI: "Hindi",
  BUGDAY: "Buğday",
  CAVDAR: "Çavdar",
  EKSI: "Ekşi",
  SANDVIC: "Sandviç",
  DOGAL: "Doğal",
  GUNLUK: "Günlük",
  PASTORIZE: "Pastörize",
  SEKER: "Şeker",
  SEKERSIZ: "Şekersiz",
  OZEL: "Özel",
  TATLI: "Tatlı",
  ACILI: "Acılı",
  KEMIKSIZ: "Kemiksiz",
  DERISIZ: "Derisiz",
  PARCA: "Parça",
  BUTUN: "Bütün",
  KAHVALTILIK: "Kahvaltılık",
  ICECEK: "İçecek",
  ORGU: "Örgü",
  CEYREK: "Çeyrek",
  CICEK: "Çiçek",
  ISPANAK: "Ispanak",
  SARMISAK: "Sarımsak",
  SARIMSAK: "Sarımsak",
  MISIR: "Mısır",
  FINDIK: "Fındık",
  FISTIK: "Fıstık",
  BADEM: "Badem",
  CAY: "Çay",
  SADE: "Sade",
  TAZE: "Taze",
  KLASIK: "Klasik",
  ORGANIK: "Organik",
  DANA: "Dana",
  KUZU: "Kuzu",
  SUCUK: "Sucuk",
  SALAM: "Salam",
  SOSIS: "Sosis",
  TOST: "Tost",
  BEYAZ: "Beyaz",
  TAM: "Tam",
  KAHVE: "Kahve",
  CIKOLATA: "Çikolata",
  MEYVELI: "Meyveli",
  ORMAN: "Orman",
  KAYMAKLI: "Kaymaklı",
  DOMATES: "Domates",
  SALATALIK: "Salatalık",
  BIBER: "Biber",
  MAYDANOZ: "Maydanoz",
  LIMON: "Limon",
  ELMA: "Elma",
  ARMUT: "Armut",
  PORTAKAL: "Portakal",
  MANDALINA: "Mandalina",
  PATATES: "Patates",
  MUZ: "Muz",
  KARMEZ: "Karmez",
  BESLER: "Besler",
  SUTAS: "Sütaş",
  ICIM: "İçim",
  SEK: "Sek",
  ULKER: "Ülker",
  ETI: "Eti",
  TORKU: "Torku",
  BANVIT: "Banvit",
  ERPILIC: "Erpiliç",
  BEYPILIC: "Beypiliç",
  NAMET: "Namet",
  POLONEZ: "Polonez",
  MARET: "Maret",
  CUMHURIYET: "Cumhuriyet",
  UNLU: "Unlu",
  UNO: "Uno",
  UNTAD: "Untad",
  YORSAN: "Yörsan",
  EKER: "Eker",
  DANONE: "Danone",
  ACTIVIA: "Activia",
  KEFIR: "Kefir",
  AYRAN: "Ayran",
  LABNE: "Labne",
  KREMA: "Krema",
};

function toTitleTr(word: string): string {
  if (!word) return "";
  const upperAscii = word
    .toUpperCase()
    .replace(/İ/g, "I")
    .replace(/Ş/g, "S")
    .replace(/Ğ/g, "G")
    .replace(/Ü/g, "U")
    .replace(/Ö/g, "O")
    .replace(/Ç/g, "C");
  if (TR_WORD_MAP[upperAscii]) {
    return TR_WORD_MAP[upperAscii];
  }
  const lower = word.toLocaleLowerCase("tr-TR");
  return lower.charAt(0).toLocaleUpperCase("tr-TR") + lower.slice(1);
}

/**
 * Ham SQL ALL-CAPS ERP ürün isimlerini temiz Türkçe editoryal formata dönüştürür.
 * Örn: "PINAR AC BITIR SUCUK90 GR." -> "Pınar Aç Bitir Sucuk · 90 g"
 *      "BESLER DILIMLI SUCUK260GR." -> "Besler Dilimli Sucuk · 260 g"
 */
export function formatProductNameTr(raw: string | null | undefined): string {
  if (!raw) return "—";
  let text = raw.trim();
  if (!text) return "—";

  // Örnek: "2x Pınar Sucuk (Şarküteri)" gibi ön-ekli özet metinleri koru
  const qtyPrefixMatch = text.match(/^(\d+x)\s+(.+)$/i);
  const qtyPrefix = qtyPrefixMatch ? `${qtyPrefixMatch[1]} ` : "";
  if (qtyPrefixMatch) {
    text = qtyPrefixMatch[2];
  }

  // Parantez içi etiket varsa (ör. "(Şarküteri)") geçici ayır
  let parenSuffix = "";
  const parenMatch = text.match(/\s*(\([^)]+\))\s*$/);
  if (parenMatch) {
    parenSuffix = ` ${parenMatch[1]}`;
    text = text.slice(0, parenMatch.index).trim();
  }

  // Harf ile rakam arasına boşluk ekle (SUCUK90 -> SUCUK 90, 260GR -> 260 GR)
  text = text
    .replace(/([A-Za-zÇĞİÖŞÜçğıöşü])(\d)/g, "$1 $2")
    .replace(/(\d)(GR|KG|LT|ML|CC|ADET|AD)\b\.?/gi, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();

  // Çarpımlı gramaj (220*3)
  let weightLabel = "";
  const multMatch = text.match(/\b(\d+)\s*\*\s*(\d+)\s*(GR|ML|G)?\.?\b/i);
  if (multMatch) {
    const unit = (multMatch[3] || "g").toLowerCase().replace("gr", "g");
    weightLabel = `${multMatch[2]}×${multMatch[1]} ${unit}`;
    text = text.replace(multMatch[0], " ").trim();
  } else {
    // Tekil gramaj/hacim/kg (90 GR., 1 LT, 500 g, 1/1 LT, KG)
    const unitMatch = text.match(/\b(\d+(?:[.,]\d+)?)\s*(GR|G|KG|LT|L|ML|CC)\.?\b/i);
    if (unitMatch) {
      const val = unitMatch[1].replace(".", ",");
      const rawUnit = unitMatch[2].toUpperCase();
      const unitMap: Record<string, string> = {
        GR: "g",
        G: "g",
        KG: "kg",
        LT: "L",
        L: "L",
        ML: "ml",
        CC: "ml",
      };
      weightLabel = `${val} ${unitMap[rawUnit] ?? rawUnit.toLowerCase()}`;
      text = text.replace(unitMatch[0], " ").trim();
    } else if (/\bKG\.?$/i.test(text)) {
      weightLabel = "kg";
      text = text.replace(/\bKG\.?$/i, "").trim();
    }
  }

  // Artık noktalama ve fazla boşlukları temizle
  text = text.replace(/[.,;]+$/g, "").replace(/\s+/g, " ").trim();

  // Metin zaten ağırlıklı küçük harfliyse (örn. "Kadıköy · Taze Fırın...") dokunma
  const letters = text.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, "");
  const upperLetters = text.replace(/[^A-ZÇĞİÖŞÜ]/g, "");
  const isAllCapsLike = letters.length > 0 && upperLetters.length / letters.length > 0.65;

  const formattedName = isAllCapsLike
    ? text
        .split(/\s+/)
        .map((tok) => {
          if (/^\d+$/.test(tok)) return tok;
          if (tok.includes("-")) {
            return tok.split("-").map(toTitleTr).join("-");
          }
          if (tok.includes("/")) {
            return tok.split("/").map(toTitleTr).join("/");
          }
          return toTitleTr(tok);
        })
        .join(" ")
    : text;

  const base = weightLabel ? `${formattedName} · ${weightLabel}` : formattedName;
  return `${qtyPrefix}${base}${parenSuffix}`.trim();
}

export function formatScenarioNameTr(scenario: string): string {
  switch (scenario) {
    case "BASELINE_NO_ACTION":
      return "Müdahalesiz Mevcut (Baseline)";
    case "EQUORA_PRICING_ONLY":
      return "Yalnızca RL İndirim";
    case "EQUORA_FULL":
      return "EQUORA Tam Döngü (RL + Sipariş)";
    default:
      return scenario;
  }
}

export function formatPolicyNameTr(policy: string): string {
  switch (policy) {
    case "NoDiscountPolicy":
      return "İndirimsiz (Baseline)";
    case "StaticRulePolicy":
      return "Statik SKT Kuralı";
    case "Phase1MLFixedDiscountPolicy":
      return "Faz 1 ML + Sabit %20";
    case "MyopicExpectedValuePolicy":
      return "Miyopik EV Arama";
    case "MaskablePPO":
      return "MaskablePPO (EQUORA RL)";
    case "DQN_Benchmark":
      return "DQN Benchmark";
    default:
      return policy;
  }
}

export function formatFeatureNameTr(feature: string): string {
  const map: Record<string, string> = {
    risk_index: "Boyutsuz Risk İndeksi",
    days_to_expiry: "SKT'ye Kalan Gün (DTE)",
    life_ratio: "Kalan Raf Ömrü Oranı",
    remaining_ratio: "Kalan Stok Oranı",
    weekend_days_left: "Kalan Hafta Sonu Günü",
    category_code: "Ürün Kategorisi",
    days_since_in: "Rafta Geçen Gün",
    unit_price: "Birim Fiyat (₺)",
    vel_7d: "7 Günlük Satış Hızı",
    vel_14d: "14 Günlük Satış Hızı",
    vel_3d: "3 Günlük Satış Hızı",
    vel_std_7d: "7 Günlük Talep Oynaklığı",
    effective_stock_qty: "FEFO Etkin Stok",
    upstream_fefo_qty: "Öndeki FEFO Kuyruğu",
    days_of_cover: "Stok Eritme Süresi (Gün)",
    initial_in_qty: "Parti Giriş Miktarı",
    remaining_qty: "Kalan Stok Adedi",
    shelf_life_days: "Toplam Raf Ömrü",
    store_id: "Şube",
    rolling_3d_avg_discount: "3 Günlük Ort. İndirim",
    lag1_discount_rate: "Dünkü İndirim Oranı",
    daily_out_qty: "Günlük Çıkış Adedi",
    demand_momentum: "Talep İvmesi",
    active_batch_count: "Raftaki Aktif Parti Sayısı",
  };
  return map[feature] ?? feature;
}
