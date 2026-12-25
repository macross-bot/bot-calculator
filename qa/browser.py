"""Exercise the distributed HTML files in a clean, offline Chromium profile.

Install Playwright once (`python -m pip install playwright` followed by
`python -m playwright install chromium`), then run `python qa/browser.py`.
Use --chromium /path/to/chrome for an existing browser. No Google account is used.
"""
import argparse
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
VERSION = "1.7.0"
PHASES = ("navigation", "weapon", "hull", "components", "garage", "newLaser", "inlineEdit", "reload", "freshDevice", "migration", "migrationBoot", "gamedata", "swapWeapon", "swapBody", "swapFull", "v13-opt", "v13-body", "v13-radar", "v13-shield", "v13-garage", "mobile360", "mobile390")


def release_phases(version):
    if version=="1.7.0":
        return ("weapon160", "full160", "restore160", "rotor170")
    if version in ("1.6.0","1.6.1"):
        return ("weapon160", "full160", "restore160")
    if version in ("1.4.1","1.5.0"):
        return release_phases("1.4.0") + ("sharedBurst",)
    if version == "1.4.0":
        return release_phases("1.3.8") + ("thumbnails","thumbnailPrefs")
    if version in ("1.3.6","1.3.7","1.3.8"):
        return PHASES + ("deleteComponents","deletedOnReload","syncDeleteStart","syncDeleteFinish") + (("weaponTactics",) if version in ("1.3.7","1.3.8") else ())
    if version in ("1.3.4","1.3.5"):
        return PHASES + ("deleteComponents", "deletedOnReload")
    if version != "1.3.0":
        return PHASES
    return tuple(p for p in PHASES if p not in ("v13-opt", "v13-garage"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", choices=("1.3.0", "1.3.1", "1.3.2", "1.3.3", "1.3.4", "1.3.5", "1.3.6", "1.3.7", "1.3.8","1.4.0","1.4.1","1.5.0","1.6.0","1.6.1","1.7.0"), default=VERSION)
    parser.add_argument("--chromium", default=None, help="Installed Chrome/Chromium executable")
    parser.add_argument("--releases", type=Path, default=ROOT / "build")
    parser.add_argument("--report", type=Path, help="Optional JSON result file")
    args = parser.parse_args()
    from playwright.sync_api import sync_playwright

    tests = (ROOT / "qa" / "browser-cases.js").read_text(encoding="utf-8")
    additions = (ROOT / "qa" / "release-130.js").read_text(encoding="utf-8")
    transport = (ROOT / "qa" / "garage-test-transport.js").read_text(encoding="utf-8")
    current = (ROOT / "qa" / "release-160.js").read_text(encoding="utf-8")
    results = []
    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(executable_path=args.chromium)
        context = browser.new_context(offline=True, viewport={"width": 1280, "height": 860})
        page = context.new_page()
        exceptions = []
        network = []
        page.on("pageerror", lambda exc: exceptions.append(str(exc)))
        page.on("request", lambda req: network.append(req.url) if req.url.startswith(("http://", "https://")) else None)
        page.goto((args.releases / f"{args.version}.html").resolve().as_uri())
        for phase in release_phases(args.version):
            if phase in ("freshDevice","v13-garage","deleteComponents","syncDeleteStart","thumbnails"):
                page.evaluate("localStorage.clear()")
            if phase.startswith("v13-") or phase in ("restore160","thumbnails","thumbnailPrefs","syncDeleteStart","syncDeleteFinish","deleteComponents","deletedOnReload","reload", "freshDevice", "migrationBoot", "swapWeapon", "swapBody", "swapFull", "mobile360", "mobile390"):
                page.reload()
            if phase.startswith("mobile"):
                width = int(phase[len("mobile"):])
                page.set_viewport_size({"width": width, "height": 820})
            if args.version != "1.3.0":
                page.evaluate(transport)
            results.extend(page.evaluate(current if args.version in ("1.6.0","1.6.1","1.7.0") else additions if phase.startswith("v13-") else tests, {"version": args.version, "phase": phase}))
        results.append({"case": "No uncaught exceptions", "ok": not exceptions, "detail": exceptions})
        results.append({"case": "No external requests in offline scenarios", "ok": not network, "detail": network})
        browser.close()
    if args.report:
        args.report.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    for result in results:
        print(("PASS" if result["ok"] else "FAIL"), result["case"], result.get("detail", ""))
    return int(any(not item["ok"] for item in results))


if __name__ == "__main__":
    raise SystemExit(main())
