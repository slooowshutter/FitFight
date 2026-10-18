# Renders an App Store search result (dark mode, 402x874 @3x) for a query, with the given 3 screenshots.
import sys, pathlib, subprocess, tempfile, html
ROOT = str(pathlib.Path(__file__).resolve().parents[2])
query, out, *shots = sys.argv[1:]
F = f"{ROOT}/FitFight/Fonts"
imgs = "".join(f'<img src="file://{s}">' for s in shots)
doc = f"""<!doctype html><html><head><meta charset="utf-8"><style>
* {{ margin:0; padding:0; box-sizing:border-box; }}
body {{ width:402px; height:874px; background:#000; color:#fff; font-family: -apple-system, "SF Pro Text", "Helvetica Neue", Helvetica, Arial, sans-serif; overflow:hidden; }}
.sb {{ height:54px; display:flex; justify-content:space-between; align-items:center; padding:16px 30px 0 52px; font-weight:600; font-size:17px; font-family: -apple-system, "SF Pro Text", "Helvetica Neue", Helvetica, Arial, sans-serif; }}
.sb i {{ font-style:normal; letter-spacing:1px; font-size:13px; }}
.bar {{ margin:6px 16px 0; height:40px; border-radius:20px; background:#1C1C1E; display:flex; align-items:center; padding:0 14px; gap:8px; font-size:17px; }}
.bar svg {{ flex:none; }} .bar span {{ flex:1; }} .bar b {{ font-weight:400; color:#0A84FF; font-size:17px; }}
.row {{ display:flex; align-items:center; gap:12px; padding:18px 16px 12px; }}
.row img {{ width:64px; height:64px; border-radius:15px; }}
.meta {{ flex:1; min-width:0; }} .meta h3 {{ font-size:17px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }}
.meta p {{ font-size:14px; color:#8E8E93; margin-top:2px; }}
.get {{ background:#2C2C2E; color:#0A84FF; font-weight:700; font-size:15px; border-radius:16px; padding:6px 20px; }}
.shots {{ display:flex; gap:7px; padding:0 16px; }}
.shots img {{ width:118px; border-radius:12px; display:block; }}
.tab {{ position:absolute; bottom:0; left:0; right:0; height:84px; background:rgba(22,22,24,.94); border-top:.5px solid #333; display:flex; justify-content:space-around; padding-top:8px; font-size:10px; color:#8E8E93; }}
.tab div {{ text-align:center; }} .tab .on {{ color:#0A84FF; }}
.tab svg {{ display:block; margin:0 auto 3px; }}
</style></head><body>
<div class="sb"><span>9:41</span><svg width="78" height="13" viewBox="0 0 78 13"><rect x="0" y="8" width="3.2" height="4" rx="1" fill="#fff"/><rect x="4.8" y="5.5" width="3.2" height="6.5" rx="1" fill="#fff"/><rect x="9.6" y="3" width="3.2" height="9" rx="1" fill="#fff"/><rect x="14.4" y="0.5" width="3.2" height="11.5" rx="1" fill="#fff"/><path d="M31 3.2a9.5 9.5 0 0 1 12.6 0M33.2 5.8a6.2 6.2 0 0 1 8.2 0M35.4 8.4a3 3 0 0 1 3.8 0" stroke="#fff" stroke-width="1.7" fill="none" stroke-linecap="round"/><circle cx="37.3" cy="11" r="1.2" fill="#fff"/><rect x="50.5" y="0.8" width="24" height="11.4" rx="3.6" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="1"/><rect x="52.3" y="2.6" width="20.4" height="7.8" rx="2.2" fill="#fff"/><rect x="75.6" y="4.4" width="1.6" height="4.2" rx=".8" fill="rgba(255,255,255,.4)"/></svg></div>
<div class="bar"><svg width="16" height="16" viewBox="0 0 16 16"><circle cx="7" cy="7" r="5.5" stroke="#8E8E93" stroke-width="1.8" fill="none"/><path d="M11 11l3.5 3.5" stroke="#8E8E93" stroke-width="1.8" stroke-linecap="round"/></svg><span>{html.escape(query)}</span><b>Cancel</b></div>
<div class="row"><img src="file://{ROOT}/FitFight/Assets.xcassets/AppIcon.appiconset/AppIcon.png"><div class="meta"><h3>FitFight: Step Challenges</h3><p>Compete on steps with friends</p></div><div class="get">Get</div></div>
<div class="shots">{imgs}</div>
<div class="tab"><div><svg width="22" height="22"><rect x="3" y="3" width="16" height="16" rx="4" fill="none" stroke="#8E8E93" stroke-width="1.6"/></svg>Today</div><div><svg width="22" height="22"><rect x="3" y="5" width="16" height="12" rx="3" fill="none" stroke="#8E8E93" stroke-width="1.6"/></svg>Games</div><div><svg width="22" height="22"><rect x="4" y="4" width="6" height="6" rx="1.5" fill="none" stroke="#8E8E93" stroke-width="1.6"/><rect x="12" y="4" width="6" height="6" rx="1.5" fill="none" stroke="#8E8E93" stroke-width="1.6"/><rect x="4" y="12" width="6" height="6" rx="1.5" fill="none" stroke="#8E8E93" stroke-width="1.6"/><rect x="12" y="12" width="6" height="6" rx="1.5" fill="none" stroke="#8E8E93" stroke-width="1.6"/></svg>Apps</div><div><svg width="22" height="22"><path d="M5 17V9M11 17V5M17 17v-6" stroke="#8E8E93" stroke-width="1.8" stroke-linecap="round"/></svg>Arcade</div><div class="on"><svg width="22" height="22"><circle cx="10" cy="10" r="6" stroke="#0A84FF" stroke-width="1.8" fill="none"/><path d="M14.5 14.5L19 19" stroke="#0A84FF" stroke-width="1.8" stroke-linecap="round"/></svg>Search</div></div>
</body></html>"""
d = tempfile.mkdtemp(); p = pathlib.Path(d) / "s.html"; p.write_text(doc)
CH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
subprocess.run([CH, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files", f"--user-data-dir={d}/prof", "--force-device-scale-factor=3", "--window-size=402,874", "--virtual-time-budget=3000", f"--screenshot={out}", f"file://{p}"], capture_output=True, timeout=90)
print(out)
