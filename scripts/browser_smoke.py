"""Optional local browser smoke test; install playwright and Chromium first."""
import os, pathlib, subprocess, time, urllib.request
from playwright.sync_api import sync_playwright
def main():
    root=pathlib.Path(__file__).resolve().parents[1]
    proc=subprocess.Popen(["python","app.py"],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for _ in range(60):
            try:
                with urllib.request.urlopen("http://127.0.0.1:8000/health",timeout=1):break
            except OSError:time.sleep(.2)
        else:raise RuntimeError("Server did not start")
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None,headless=True)
            for w,h in [(1440,900),(390,844)]:
                page=browser.new_page(viewport={"width":w,"height":h})
                errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
                page.goto("http://127.0.0.1:8000/")
                page.wait_for_function("document.querySelector('#total').textContent !== '—'")
                assert int(page.locator("#total").inner_text().replace(",",""))>0
                page.locator("#search").fill("Kepler-186")
                page.locator("#search-form button").click()
                page.get_by_role("button",name="Details for Kepler-186 f").click()
                page.locator("#detail h3").first.wait_for()
                assert "Kepler-186 f" in page.locator("#detail").inner_text()
                page.locator("#earth").click()
                page.get_by_role("button",name="Run screening").click()
                page.get_by_role("heading",name="Meets selected screening criteria").wait_for()
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                assert not errors,errors
                if w==1440:page.screenshot(path="/tmp/exohabit-preview.png",full_page=False)
                page.close()
            browser.close()
        print("Browser smoke passed: desktop and mobile; catalogue/detail/Earth screening, no script errors or horizontal overflow.")
    finally:proc.terminate();proc.wait(timeout=10)
if __name__=="__main__":main()
