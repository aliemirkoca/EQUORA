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
