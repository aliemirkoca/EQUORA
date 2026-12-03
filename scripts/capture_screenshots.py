"""EQUORA — Canlı Uygulama Ekran Görüntüsü Yakalama Aracı (`scripts/capture_screenshots.py`).

Girdi:
    - Canlı çalışan EQUORA arayüzü (`http://localhost:5173`) ve FastAPI (`http://127.0.0.1:8000`).

Çıktı:
    - `docs/screenshots/` altına 13 adet yüksek çözünürlüklü (1440px, 1.25x DPI) PNG görsel:
      00_landing_home.png
      01_risk_pricing.png
      01b_xai_shap_drawer.png
      02_smart_reorder.png
      03_digital_twin.png
      04_reports_esg.png
      05_partner_donation_preview.png
      06a_customer_catalog_free_boxes.png
      06_customer_qr_portal.png
      07_cashier_qr_verification.png
      08_dmrv_carbon_certificates.png
      08b_carbon_certificate_a4.png
      09_public_certificate_verify.png

Rol:
    - README.md ve jüri sunumu için 4 yüzlü EQUORA ekosisteminin (`/`, `/musteri`,
      `/market`, `/dogrula/{cert_no}`) ve kritik operasyon modallarının (TreeSHAP XAI,
      Kasiyer QR Doğrulama, A4 dMRV Karbon Sertifikası) gerçek verilerle render edilmiş
      ekran görüntülerini üretir.
"""

from __future__ import annotations

import base64
import json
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
API_BASE = "http://127.0.0.1:8000"


def _api_get_json(path: str) -> dict:
    with urllib.request.urlopen(f"{API_BASE}{path}", timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _api_post_json(path: str, payload: dict | None = None) -> dict:
    data = json.dumps(payload or {}).encode("utf-8") if payload is not None else b""
    headers = {"Content-Type": "application/json"} if payload is not None else {}
    req = urllib.request.Request(f"{API_BASE}{path}", data=data, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=15) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else {}


def _reset_viewport(driver: webdriver.Chrome, height: int = 1080) -> None:
    driver.execute_cdp_cmd(
        "Emulation.setDeviceMetricsOverride",
        {
            "width": 1440,
            "height": height,
            "deviceScaleFactor": 1.25,
            "mobile": False,
        },
    )


def _cdp_screenshot(
    driver: webdriver.Chrome,
    out_path: Path,
    clip_height: int | None = None,
    clip_y: int = 0,
    full_page: bool = False,
    max_full_height: int = 3400,
) -> None:
    """Chrome DevTools Protocol ile yüksek DPI ve kesintisiz PNG ekran görüntüsü alır."""
    time.sleep(0.8)
    if full_page:
        metrics = driver.execute_cdp_cmd("Page.getLayoutMetrics", {})
        content_h = min(int(metrics["contentSize"]["height"]) + 24, max_full_height)
        _reset_viewport(driver, height=content_h)
        driver.execute_script("window.scrollTo(0, 0);")
        time.sleep(0.9)
        res = driver.execute_cdp_cmd("Page.captureScreenshot", {"format": "png"})
        _reset_viewport(driver, height=1080)
    elif clip_height is not None:
        target_h = clip_y + clip_height
        _reset_viewport(driver, height=max(1080, target_h))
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
        _reset_viewport(driver, height=1080)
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


def _ensure_demo_certificate() -> str | None:
    """En az bir kesilmiş dMRV sertifikası olduğundan emin olur ve cert_no döndürür."""
    certs = _api_get_json("/api/certificates")
    items = certs.get("items") or []
    if items:
        return str(items[0]["cert_no"])

    # Henüz sertifika yoksa uygun havuzu kontrol et
    eligible = _api_get_json("/api/certificates/eligible")
    if int(eligible.get("eligible_items_count", 0)) == 0:
        # Onaylanmamış bağış varsa en az 1 kurum teslimatını onayla
        don_ov = _api_get_json("/api/donations/overview")
        orgs = don_ov.get("organizations") or []
        for org in orgs:
            if int(org.get("allocated_units", 0)) > 0:
                _api_post_json(
                    "/api/donations/confirm",
                    {"org_id": org["org_id"], "status": "CONFIRMED"},
                )
                break

    created = _api_post_json(
        "/api/certificates/issue",
        {
            "store_id": None,
            "include_donations": True,
            "include_customer_qr": True,
            "vcm_price_eur_ton": 20.0,
        },
    )
    return str(created.get("cert_no")) if created.get("cert_no") else None


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    demo_qr_codes: list[str] = []

    opts = Options()
    opts.add_argument("--headless=new")
    opts.add_argument("--window-size=1440,1080")
    opts.add_argument("--disable-gpu")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--hide-scrollbars")
    opts.add_argument("--lang=tr-TR")

    driver = webdriver.Chrome(options=opts)
    try:
        _reset_viewport(driver, height=1080)

        # ------------------------------------------------------------------
        # 0) "/" — EQUORA Anasayfa & Canlı Paket Vitrini
        # ------------------------------------------------------------------
        driver.get(f"{BASE_URL}/")
        WebDriverWait(driver, 25).until(
            EC.presence_of_element_located(
                (By.XPATH, "//*[contains(text(), 'Sürpriz') or contains(text(), 'Dayanışma')]")
            )
        )
        time.sleep(2.2)
        driver.execute_script("window.scrollTo(0, 0);")
        _cdp_screenshot(driver, OUT_DIR / "00_landing_home.png", clip_height=1540)

        # ------------------------------------------------------------------
        # 6a) "/musteri" — Sürpriz & Ücretsiz Dayanışma Paketleri (₺0) Kataloğu
        # ------------------------------------------------------------------
        driver.get(f"{BASE_URL}/musteri")
        WebDriverWait(driver, 25).until(
            EC.presence_of_element_located(
                (By.XPATH, "//h1[contains(., 'Dayanışma Paketleri')]")
            )
        )
        time.sleep(1.8)
        driver.execute_script("window.scrollTo(0, 0);")
        _cdp_screenshot(driver, OUT_DIR / "06a_customer_catalog_free_boxes.png", clip_height=1480)

        # ------------------------------------------------------------------
        # 6) "/musteri" — QR Kodlarım (Ücretsiz ₺0 + İndirimli SVG QR Biletleri)
        # ------------------------------------------------------------------
        free_btns = driver.find_elements(
            By.XPATH, "//button[contains(., 'Ücretsiz Ayır & QR Oluştur') and not(@disabled)]"
        )
        if free_btns:
            free_btns[0].click()
            WebDriverWait(driver, 15).until(
                EC.presence_of_element_located(
                    (By.XPATH, "//*[contains(text(), 'Rezervasyon Onaylandı')]")
                )
            )
            time.sleep(0.9)
            code_els = driver.find_elements(By.XPATH, "//button[contains(., 'EQ-FREE-')]")
            if code_els:
                demo_qr_codes.append(code_els[0].text.strip())
            # Modalı kapat (Katalogda kal)
            close_modal = driver.find_elements(
                By.XPATH, "//div[contains(@class, 'fixed')]//button[.//*[local-name()='svg']]"
            )
            if close_modal:
                close_modal[0].click()
                time.sleep(0.8)

        paid_btns = driver.find_elements(
            By.XPATH, "//button[contains(., 'Paketi Ayır & QR Oluştur') and not(@disabled)]"
        )
        if paid_btns:
            paid_btns[0].click()
            WebDriverWait(driver, 15).until(
                EC.presence_of_element_located(
                    (By.XPATH, "//*[contains(text(), 'Rezervasyon Onaylandı')]")
                )
            )
            time.sleep(0.9)
            code_els = driver.find_elements(By.XPATH, "//button[contains(., 'EQ-RES-')]")
            if code_els:
                demo_qr_codes.append(code_els[0].text.strip())

            go_tickets = WebDriverWait(driver, 10).until(
                EC.element_to_be_clickable(
                    (By.XPATH, "//button[contains(., 'QR Kodlarıma Git')]")
                )
            )
            go_tickets.click()
        else:
            tickets_tab = WebDriverWait(driver, 10).until(
                EC.element_to_be_clickable((By.XPATH, "//nav//button[contains(., 'QR Kodlarım')]"))
            )
            tickets_tab.click()

        time.sleep(1.5)
        driver.execute_script("window.scrollTo(0, 0);")
        _cdp_screenshot(driver, OUT_DIR / "06_customer_qr_portal.png", clip_height=1060)

        # ------------------------------------------------------------------
        # 1) "/market" — Ekran 1: Risk & RL İndirim Masası
        # ------------------------------------------------------------------
        driver.get(f"{BASE_URL}/market")
        WebDriverWait(driver, 25).until(
            EC.presence_of_element_located((By.XPATH, "//article"))
        )
        time.sleep(2.2)
        driver.execute_script("window.scrollTo(0, 0);")
        _cdp_screenshot(driver, OUT_DIR / "01_risk_pricing.png", clip_height=1340)

        # ------------------------------------------------------------------
        # 7) "/market" — Kasiyer QR Doğrulama & Teslim Modalı (Canlı Sorgu)
        # ------------------------------------------------------------------
        qr_open_btn = WebDriverWait(driver, 15).until(
            EC.element_to_be_clickable((By.XPATH, "//header//button[contains(., 'QR Doğrula')]"))
        )
        qr_open_btn.click()
        WebDriverWait(driver, 15).until(
            EC.presence_of_element_located(
                (By.XPATH, "//h2[contains(., 'Kasiyer QR Doğrulama')]")
            )
        )
        time.sleep(1.0)
        # Hızlı seç çipine tıkla (veya demo QR kodunu sorgula)
        quick_chips = driver.find_elements(
            By.XPATH, "//div[contains(@class, 'fixed')]//button[contains(., 'EQ-')]"
        )
        if quick_chips:
            quick_chips[0].click()
            WebDriverWait(driver, 15).until(
                EC.presence_of_element_located(
                    (By.XPATH, "//*[contains(text(), 'Anonim Doğrulama')]")
                )
            )
            time.sleep(0.9)
        _cdp_screenshot(driver, OUT_DIR / "07_cashier_qr_verification.png")

        # Kasiyer modalını kapat
        close_qr = WebDriverWait(driver, 10).until(
            EC.element_to_be_clickable(
                (By.XPATH, "//div[contains(@class, 'fixed')]//h2[contains(., 'Kasiyer QR')]/../..//following-sibling::button")
            )
        )
        close_qr.click()
        time.sleep(0.7)

        # Geçici demo QR biletlerini temizle (canlı DB temiz kalsın)
        for code in demo_qr_codes:
            try:
                _api_post_json(f"/api/customer/reservations/{code}/cancel")
            except Exception:
                pass
        demo_qr_codes.clear()

        # ------------------------------------------------------------------
        # 1b) Ekran 1b — Açık TreeSHAP + Counterfactual XAI Çekmecesi
        # ------------------------------------------------------------------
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

        # ------------------------------------------------------------------
        # 2) Ekran 2 — Akıllı Yeniden Sipariş (Newsvendor)
        # ------------------------------------------------------------------
        driver.execute_script("window.scrollTo(0, 0);")
        _click_nav_button(driver, "Akıllı Sipariş")
        WebDriverWait(driver, 20).until(
            EC.presence_of_element_located((By.XPATH, "//table//tbody//tr"))
        )
        time.sleep(2.0)
        _cdp_screenshot(driver, OUT_DIR / "02_smart_reorder.png", clip_height=1380)

        # ------------------------------------------------------------------
        # 3) Ekran 3 — Digital Twin, Drift & Retrain
        # ------------------------------------------------------------------
        driver.execute_script("window.scrollTo(0, 0);")
        _click_nav_button(driver, "Digital Twin")
        WebDriverWait(driver, 20).until(
            EC.presence_of_element_located(
                (By.XPATH, "//*[contains(text(), 'Kapalı Döngü Yeniden Eğitim')]")
            )
        )
        time.sleep(2.2)
        _cdp_screenshot(driver, OUT_DIR / "03_digital_twin.png", full_page=True, max_full_height=3400)

        # ------------------------------------------------------------------
        # 4) Ekran 4 — AI & ESG Raporları + 8) dMRV Karbon Sertifikaları
        # ------------------------------------------------------------------
        cert_no = _ensure_demo_certificate()

        driver.execute_script("window.scrollTo(0, 0);")
        _click_nav_button(driver, "AI & ESG Raporları")
        WebDriverWait(driver, 20).until(
            EC.presence_of_element_located(
                (By.XPATH, "//*[contains(text(), 'Yetişkin Ağaç Eşdeğeri')]")
            )
        )
        WebDriverWait(driver, 20).until(
            EC.presence_of_element_located(
                (By.XPATH, "//*[contains(text(), 'Faz 3D')]")
            )
        )
        time.sleep(2.2)

        # dMRV bölümünün başlangıç Y koordinatını ölçerek 04 ve 08'i temiz ayır
        dmrv_rect = driver.execute_script(
            """
            const spans = Array.from(document.querySelectorAll('span'));
            const badge = spans.find(s => s.textContent && s.textContent.includes('Faz 3D'));
            const sec = badge ? badge.closest('section') : null;
            if (!sec) return null;
            const r = sec.getBoundingClientRect();
            return { y: Math.max(0, Math.floor(r.top + window.scrollY - 24)), h: Math.ceil(r.height + 48) };
            """
        )

        if dmrv_rect and dmrv_rect["y"] > 1200:
            _cdp_screenshot(driver, OUT_DIR / "04_reports_esg.png", clip_y=0, clip_height=dmrv_rect["y"])
            _cdp_screenshot(
                driver,
                OUT_DIR / "08_dmrv_carbon_certificates.png",
                clip_y=dmrv_rect["y"],
                clip_height=min(max(dmrv_rect["h"], 920), 1400),
            )
        else:
            _cdp_screenshot(driver, OUT_DIR / "04_reports_esg.png", full_page=True, max_full_height=3400)
            _cdp_screenshot(driver, OUT_DIR / "08_dmrv_carbon_certificates.png", clip_y=2700, clip_height=1150)

        # ------------------------------------------------------------------
        # 8b) Resmi A4 Yazdırılabilir / PDF Karbon Tasarruf Sertifikası Modalı
        # ------------------------------------------------------------------
        pdf_btn = WebDriverWait(driver, 15).until(
            EC.element_to_be_clickable((By.XPATH, "(//button[contains(., 'Belge / PDF')])[1]"))
        )
        driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", pdf_btn)
        time.sleep(0.4)
        pdf_btn.click()
        WebDriverWait(driver, 15).until(
            EC.presence_of_element_located(
                (By.XPATH, "//*[contains(text(), 'Resmi dMRV Sertifika Önizleme')]")
            )
        )
        time.sleep(1.0)
        # Modal içindeki A4 belgesini tam görmek için viewport yüksekliğini aç
        modal_h = driver.execute_script(
            """
            const shell = document.querySelector('.eq-cert-modal-shell');
            return shell ? Math.min(Math.ceil(shell.scrollHeight + 80), 1850) : 1450;
            """
        )
        _reset_viewport(driver, height=max(1180, int(modal_h)))
        time.sleep(0.6)
        _cdp_screenshot(driver, OUT_DIR / "08b_carbon_certificate_a4.png")
        _reset_viewport(driver, height=1080)

        # Modalı kapat
        close_cert = driver.find_elements(
            By.XPATH, "//div[contains(@class, 'eq-cert-modal-shell')]//button[.//*[local-name()='svg']]"
        )
        if close_cert:
            close_cert[-1].click()
            time.sleep(0.6)

        # ------------------------------------------------------------------
        # 5) Faz 2B — Canlı İstanbul Haritası & Kurum Eşleştirme
        # ------------------------------------------------------------------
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

        # ------------------------------------------------------------------
        # 9) "/dogrula/{cert_no}" — Herkese Açık SHA-256 Sertifika Doğrulama Portalı
        # ------------------------------------------------------------------
        if cert_no:
            driver.get(f"{BASE_URL}/dogrula/{cert_no}")
            WebDriverWait(driver, 20).until(
                EC.presence_of_element_located(
                    (By.XPATH, "//*[contains(text(), 'BELGE ORİJİNAL') or contains(text(), 'BÜTÜNLÜK DOĞRULANDI')]")
                )
            )
            time.sleep(1.8)
            driver.execute_script("window.scrollTo(0, 0);")
            _cdp_screenshot(
                driver,
                OUT_DIR / "09_public_certificate_verify.png",
                full_page=True,
                max_full_height=2200,
            )

    finally:
        # Herhangi bir hata durumunda kalan geçici demo biletlerini temizle
        for code in demo_qr_codes:
            try:
                _api_post_json(f"/api/customer/reservations/{code}/cancel")
            except Exception:
                pass
        driver.quit()


if __name__ == "__main__":
    main()
