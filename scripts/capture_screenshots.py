"""EQUORA — Canlı Uygulama Ekran Görüntüsü Yakalama Aracı (`scripts/capture_screenshots.py`).

Girdi:
    - Canlı çalışan EQUORA arayüzü (`http://localhost:5173`) ve FastAPI (`http://127.0.0.1:8000`).

Çıktı:
    - `docs/screenshots/` altına 8 adet yüksek çözünürlüklü (1440px) PNG görsel:
      00_landing_home.png, 01_risk_pricing.png, 01b_xai_shap_drawer.png,
      02_smart_reorder.png, 03_digital_twin.png, 04_reports_esg.png,
      05_partner_donation_preview.png, 06_customer_qr_portal.png.

Rol:
    - README.md ve jüri sunumu için 3 yüzlü EQUORA ekosisteminin (`/`, `/musteri`,
      `/market`) gerçek PostgreSQL/Parquet verileriyle render edilmiş görsellerini üretir.
"""

from __future__ import annotations

import base64
import time
import urllib.request
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select, WebDriverWait


PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_ROOT / "docs" / "screenshots"
BASE_URL = "http://localhost:5173"


def _cdp_screenshot(
    driver: webdriver.Chrome,
    out_path: Path,
    clip_height: int | None = None,
    clip_y: int = 0,
    full_page: bool = False,
) -> None:
    """Chrome DevTools Protocol ile yüksek DPI ve kesintisiz PNG ekran görüntüsü alır."""
    time.sleep(0.8)
    if full_page:
        metrics = driver.execute_cdp_cmd("Page.getLayoutMetrics", {})
        content_h = min(int(metrics["contentSize"]["height"]) + 24, 3400)
        driver.execute_cdp_cmd(
            "Emulation.setDeviceMetricsOverride",
            {
                "width": 1440,
                "height": content_h,
                "deviceScaleFactor": 1.25,
                "mobile": False,
            },
        )
        driver.execute_script("window.scrollTo(0, 0);")
        time.sleep(0.9)
        res = driver.execute_cdp_cmd("Page.captureScreenshot", {"format": "png"})
        driver.execute_cdp_cmd(
            "Emulation.setDeviceMetricsOverride",
            {
                "width": 1440,
                "height": 1080,
                "deviceScaleFactor": 1.25,
                "mobile": False,
            },
        )
    elif clip_height is not None:
        target_h = clip_y + clip_height
        driver.execute_cdp_cmd(
            "Emulation.setDeviceMetricsOverride",
            {
                "width": 1440,
                "height": max(1080, target_h),
                "deviceScaleFactor": 1.25,
                "mobile": False,
            },
        )
        time.sleep(0.5)
        params = {
            "format": "png",
            "captureBeyondViewport": True,
            "clip": {
                "x": 0,
                "y": clip_y,
                "width": 1440,
                "height": clip_height,
                "scale": 1.25,
            },
        }
        res = driver.execute_cdp_cmd("Page.captureScreenshot", params)
        driver.execute_cdp_cmd(
            "Emulation.setDeviceMetricsOverride",
            {
                "width": 1440,
                "height": 1080,
                "deviceScaleFactor": 1.25,
                "mobile": False,
            },
        )
    else:
        res = driver.execute_cdp_cmd("Page.captureScreenshot", {"format": "png"})

    out_path.write_bytes(base64.b64decode(res["data"]))
    size_kb = out_path.stat().st_size / 1024.0
    print(f"  [OK] {out_path.name} ({size_kb:.1f} KB)")


def _click_nav_button(driver: webdriver.Chrome, label_substr: str) -> None:
    btn = WebDriverWait(driver, 15).until(
        EC.element_to_be_clickable(
            (By.XPATH, f"//nav//button[contains(., '{label_substr}')]")
        )
    )
    btn.click()
    time.sleep(1.8)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    opts = Options()
    opts.add_argument("--headless=new")
    opts.add_argument("--window-size=1440,1080")
    opts.add_argument("--disable-gpu")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--hide-scrollbars")
    opts.add_argument("--lang=tr-TR")

    driver = webdriver.Chrome(options=opts)
    try:
        driver.execute_cdp_cmd(
            "Emulation.setDeviceMetricsOverride",
            {
                "width": 1440,
                "height": 1080,
                "deviceScaleFactor": 1.25,
                "mobile": False,
            },
        )

        # 0) "/" — EQUORA Anasayfa & Canlı Paket Vitrini
        driver.get(f"{BASE_URL}/")
        WebDriverWait(driver, 25).until(
            EC.presence_of_element_located(
                (By.XPATH, "//*[contains(text(), 'Bugünün Sürpriz Kurtarma Paketleri')]")
            )
        )
        time.sleep(2.2)
        driver.execute_script("window.scrollTo(0, 0);")
        _cdp_screenshot(driver, OUT_DIR / "00_landing_home.png", clip_height=1480)

        # 6) "/musteri" — Müşteri & QR Kurtarma Ekranı (örnek QR biletiyle!)
        driver.get(f"{BASE_URL}/musteri")
        WebDriverWait(driver, 20).until(
            EC.presence_of_element_located(
                (By.XPATH, "//*[contains(text(), 'Sürpriz Kurtarma Paketleri')]")
            )
        )
        time.sleep(1.5)
        # Canlı bir paketi ayırıp gerçek SVG QR modalını yakala, sonra iptal/temizle
        reserve_btn = WebDriverWait(driver, 15).until(
            EC.element_to_be_clickable(
                (By.XPATH, "(//button[contains(., 'Paketi Ayır & QR Oluştur')])[1]")
            )
        )
        reserve_btn.click()
        WebDriverWait(driver, 15).until(
            EC.presence_of_element_located(
                (By.XPATH, "//*[contains(text(), 'Rezervasyon Onaylandı')]")
            )
        )
        time.sleep(1.2)
        # Modalı kapatıp QR Kodlarım sekmesinde gerçek SVG QR bileti ile çek
        go_tickets = WebDriverWait(driver, 10).until(
            EC.element_to_be_clickable(
                (By.XPATH, "//button[contains(., 'QR Kodlarıma Git')]")
            )
        )
        go_tickets.click()
        time.sleep(1.5)
        _cdp_screenshot(driver, OUT_DIR / "06_customer_qr_portal.png", clip_height=1050)

        # Oluşturulan geçici demo biletini temizle (canlı DB temiz kalsın)
        code_el = driver.find_elements(By.XPATH, "//button[contains(., 'EQ-RES-')]")
        if code_el:
            demo_code = code_el[0].text.strip()
            try:
                req = urllib.request.Request(
                    f"http://127.0.0.1:8000/api/customer/reservations/{demo_code}/cancel",
                    method="POST",
                )
                urllib.request.urlopen(req, timeout=5)
            except Exception:
                pass

        # 1) "/market" — Ekran 1: Risk & RL İndirim Masası + QR Doğrula butonu
        driver.get(f"{BASE_URL}/market")
        WebDriverWait(driver, 25).until(
            EC.presence_of_element_located((By.XPATH, "//article"))
        )
        time.sleep(2.2)
        driver.execute_script("window.scrollTo(0, 0);")
        _cdp_screenshot(driver, OUT_DIR / "01_risk_pricing.png", clip_height=1340)

        # 2) Ekran 1b — Açık TreeSHAP + Counterfactual XAI Çekmecesi
        rl_filter_btn = WebDriverWait(driver, 10).until(
            EC.element_to_be_clickable(
                (By.XPATH, "//button[contains(., 'RL İndirim Önerili')]")
            )
        )
        rl_filter_btn.click()
        time.sleep(1.5)

        why_btn = WebDriverWait(driver, 15).until(
            EC.element_to_be_clickable(
                (By.XPATH, "(//article//button[contains(., 'Neden? (AI)')])[1]")
            )
        )
        why_btn.click()
        time.sleep(1.2)
        _cdp_screenshot(driver, OUT_DIR / "01b_xai_shap_drawer.png", clip_y=360, clip_height=920)

        # 3) Ekran 2 — Akıllı Yeniden Sipariş
        driver.execute_script("window.scrollTo(0, 0);")
        _click_nav_button(driver, "Akıllı Sipariş")
        WebDriverWait(driver, 20).until(
            EC.presence_of_element_located((By.XPATH, "//table//tbody//tr"))
        )
        time.sleep(2.0)
        _cdp_screenshot(driver, OUT_DIR / "02_smart_reorder.png", clip_height=1380)

        # 4) Ekran 3 — Digital Twin, Drift & Retrain
        driver.execute_script("window.scrollTo(0, 0);")
        _click_nav_button(driver, "Digital Twin")
        WebDriverWait(driver, 20).until(
            EC.presence_of_element_located(
                (By.XPATH, "//*[contains(text(), 'Kapalı Döngü Yeniden Eğitim')]")
            )
        )
        time.sleep(2.2)
        _cdp_screenshot(driver, OUT_DIR / "03_digital_twin.png", full_page=True)

        # 5) Ekran 4 — AI & ESG Raporları
        driver.execute_script("window.scrollTo(0, 0);")
        _click_nav_button(driver, "AI & ESG Raporları")
        WebDriverWait(driver, 20).until(
            EC.presence_of_element_located(
                (By.XPATH, "//*[contains(text(), 'Yetişkin Ağaç Eşdeğeri')]")
            )
        )
        time.sleep(2.2)
        _cdp_screenshot(driver, OUT_DIR / "04_reports_esg.png", full_page=True)

        # 6) Faz 2B — Canlı İstanbul Haritası & Kurum Eşleştirme
        driver.execute_script("window.scrollTo(0, 0);")
        role_select_el = WebDriverWait(driver, 15).until(
            EC.presence_of_element_located(
                (By.XPATH, "//select[@aria-label='Görünüm rolü seçimi']")
            )
        )
        Select(role_select_el).select_by_value("partner_preview")
        WebDriverWait(driver, 20).until(
            EC.presence_of_element_located(
                (By.XPATH, "//*[contains(text(), 'Kurum Bazlı Teslimat Kartları')]")
            )
        )
        time.sleep(3.5)
        _cdp_screenshot(
            driver, OUT_DIR / "05_partner_donation_preview.png", clip_height=1680
        )

    finally:
        driver.quit()


if __name__ == "__main__":
    main()
