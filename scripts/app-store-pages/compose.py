# Composes App Store custom product page screenshots from raw app captures.
# python3 compose.py [page ...]  -> .context/app-store-pages/out/<page>/<lang>/<NN>-<screen>.html, rendered by render.sh
import json, pathlib, sys, html

ROOT = pathlib.Path(__file__).resolve().parents[2]
CPP = ROOT / ".context/app-store-pages"
ART = ROOT / "FitFight/Assets.xcassets"
FONTS = ROOT / "FitFight/Fonts"


def art(cid, effort=None):
    name = f"Companion-limited-{cid}" + (f"-effort-{effort}" if effort else "")
    return f"file://{ART}/{name}.imageset/image.png"


# Each shot: screen capture name, eyebrow, headline with [moss] part, optional companion on the phone.
PAGES = json.loads((pathlib.Path(__file__).with_name("pages.json")).read_text())

CSS = f"""
@font-face {{ font-family: N; src: url("file://{FONTS}/Nunito-ExtraBold.ttf"); font-weight: 800; }}
@font-face {{ font-family: N; src: url("file://{FONTS}/Nunito-Bold.ttf"); font-weight: 700; }}
* {{ margin: 0; padding: 0; box-sizing: border-box; }}
html, body {{ width: 100vw; height: 100vh; overflow: hidden; }}
body {{
    --u: calc(100vw / 1320);
    font-family: N, sans-serif; color: #F0EDE1; position: relative;
    background:
        radial-gradient(calc(var(--u) * 1500) calc(var(--u) * 1100) at 86% 4%, rgba(53,128,79,.34), rgba(53,128,79,0) 70%),
        radial-gradient(calc(var(--u) * 1200) calc(var(--u) * 900) at 0% 100%, rgba(53,128,79,.12), rgba(53,128,79,0) 70%),
        linear-gradient(160deg, #0C0D08 0%, #171912 42%, #12140E 100%);
    -webkit-font-smoothing: antialiased;
}}
.copy {{ position: absolute; left: calc(var(--u) * 100); right: calc(var(--u) * 100); top: calc(var(--u) * 150); }}
.eyebrow {{ font-weight: 800; font-size: calc(var(--u) * 44); letter-spacing: .16em; text-transform: uppercase; color: #8FD6A6; margin-bottom: calc(var(--u) * 26); }}
h1 {{ font-weight: 800; font-size: calc(var(--u) * var(--hs, 120)); line-height: .98; letter-spacing: -.045em; }}
h1 em {{ font-style: normal; color: #8FD6A6; }}
.shot {{
    position: absolute; left: 50%; transform: translateX(-50%); overflow: hidden;
    width: calc(var(--u) * var(--pw)); top: calc(var(--u) * var(--pt));
    border-radius: calc(var(--u) * 76); background: #171912;
    box-shadow: 0 0 0 calc(var(--u) * 3) rgba(240,237,225,.13);
}}
.shot img {{ display: block; width: 100%; }}
.shot.fade {{ height: calc(var(--u) * var(--fh)); -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - var(--u) * 150), transparent); border-bottom-left-radius: 0; border-bottom-right-radius: 0; box-shadow: none; }}
.pal {{ position: absolute; height: calc(var(--u) * var(--ch, 400)); }}
.poses {{ position: absolute; left: calc(var(--u) * 36); right: calc(var(--u) * 36); top: calc(var(--u) * 520); display: flex; justify-content: space-between; align-items: flex-start; }}
.poses::before {{ content: ""; position: absolute; left: calc(var(--u) * 90); right: calc(var(--u) * 90); top: calc(var(--u) * 346); height: calc(var(--u) * 10); border-radius: 999px; background: linear-gradient(90deg, #383D2F, #F6C450); }}
.faceoff {{ position: absolute; left: 0; right: 0; bottom: calc(var(--u) * 170); display: flex; justify-content: center; align-items: flex-end; gap: calc(var(--u) * 40); }}
.faceoff figure {{ text-align: center; }}
.faceoff img {{ display: block; height: calc(var(--u) * 500); }}
.faceoff figcaption {{ font-weight: 800; font-size: calc(var(--u) * 44); letter-spacing: -.02em; margin-top: calc(var(--u) * 10); }}
.faceoff .me {{ color: #8FD6A6; }}
.vs {{ align-self: center; width: calc(var(--u) * 150); height: calc(var(--u) * 150); border-radius: 999px; background: #35804F; color: #fff; display: grid; place-items: center; font-weight: 800; font-size: calc(var(--u) * 58); letter-spacing: -.03em; margin-bottom: calc(var(--u) * 60); }}
.pose {{ position: relative; width: calc(var(--u) * 252); text-align: center; display: flex; flex-direction: column; align-items: center; }}
.pose .art {{ height: calc(var(--u) * 360); width: calc(var(--u) * 310); display: flex; align-items: flex-end; justify-content: center; }}
.pose img {{ display: block; height: calc(var(--u) * var(--ph)); }}
.pose b {{ display: block; font-weight: 800; font-size: calc(var(--u) * 32); letter-spacing: -.01em; margin-top: calc(var(--u) * 26); white-space: nowrap; }}
.pose span {{ display: block; font-weight: 700; font-size: calc(var(--u) * 28); color: #9E9C8E; margin-top: calc(var(--u) * 2); }}
"""


def headline(text):
    out = html.escape(text)
    return out.replace("[", "<em>").replace("]", "</em>").replace("|", "<br>")


def shot_html(shot, lang):
    c = shot[lang]
    pw, pt = shot.get("pw", 1000), shot.get("pt", 650)
    body = f'<div class="copy"><div class="eyebrow">{html.escape(c["eyebrow"])}</div><h1 style="--hs:{shot.get("hs", 120)}">{headline(c["title"])}</h1></div>'
    if shot.get("layout") == "poses":
        labels = c["poses"]
        thresholds = ["0", "3,000", "6,000", "10,000", "15,000"] if lang == "en" else ["0", "3 000", "6 000", "10 000", "15 000"]
        unit = "steps" if lang == "en" else "pas"
        poses = "".join(
            f'<div class="pose"><div class="art"><img style="--ph:{[270, 290, 310, 325, 340][i]}" src="{art(shot["companion"], i + 1)}"></div><b>{html.escape(labels[i])}</b><span>{thresholds[i]}{"+" if i else ""} {unit}</span></div>'
            for i in range(5))
        body += f'<div class="poses">{poses}</div>'
    fade = f' fade" style="--pw:{pw};--pt:{pt};--fh:{shot["fade"]}' if shot.get("fade") else f'" style="--pw:{pw};--pt:{pt}'
    body += f'<div class="shot{fade}"><img src="file://{CPP}/raw/{lang}/{shot["screen"]}.png"></div>'
    if shot.get("layout") == "faceoff":
        a, b = shot["faceoff"]
        n = c["names"]
        body += f'<div class="faceoff"><figure><img src="{art(a)}"><figcaption class="me">{html.escape(n[0])}</figcaption></figure><div class="vs">VS</div><figure><img src="{art(b)}"><figcaption>{html.escape(n[1])}</figcaption></figure></div>'
    if shot.get("pal") and shot.get("layout") != "poses":
        p = shot["pal"]
        style = f'--ch:{p.get("h", 400)};left:calc(var(--u)*{p["x"]});top:calc(var(--u)*{p["y"]})'
        if p.get("flip"):
            style += ";transform:scaleX(-1)"
        body += f'<img class="pal" src="{art(p["id"], p.get("effort"))}" style="{style}">'
    return f'<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><style>{CSS}</style></head><body>{body}</body></html>'


def main():
    wanted = sys.argv[1:] or list(PAGES)
    for page in wanted:
        for lang in ("en", "fr"):
            d = CPP / "out" / page / lang
            d.mkdir(parents=True, exist_ok=True)
            for i, shot in enumerate(PAGES[page]["shots"], 1):
                (d / f"{i:02d}-{shot['screen']}.html").write_text(shot_html(shot, lang))
    print("composed", ", ".join(wanted))


main()
