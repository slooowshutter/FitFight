# Writes docs/app-store/custom-product-pages/index.html: everything proposed for the App Store in one page
# (App Store simulator, A/B test, the four custom pages, keywords, research, timeline). Run by make.sh.
import json, pathlib

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DOCS = ROOT / "docs/app-store/custom-product-pages"
PAGES = json.loads((HERE / "pages.json").read_text())


def plain(title):
    return title.replace("[", "").replace("]", "").replace("|", " ")


def shots(page):
    return {lang: [{"src": f"{page}/{lang}/1320/{i:02d}-{s['screen']}.jpg", "title": plain(s[lang]["title"]), "eyebrow": s[lang]["eyebrow"]}
                   for i, s in enumerate(PAGES[page]["shots"], 1)] for lang in ("en", "fr")}


CONTROL_NAMES = ["01-fights", "02-fight", "03-new", "04-invitation", "05-you", "06-feed"]
CONTROL_TITLES = {
    "en": ["Fights list", "Eat it, a live 1v1", "New: create, join or post", "An invitation from Sam", "Profile", "Feed"],
    "fr": ["Liste des défis", "Prends ça, un duel en direct", "Nouveau : créer, rejoindre ou publier", "Une invitation de Sam", "Profil", "Fil"],
}
control = {lang: [{"src": f"../2026-10-16/{folder}/{n}.jpg", "title": CONTROL_TITLES[lang][i], "eyebrow": ""}
                  for i, n in enumerate(CONTROL_NAMES)] for lang, folder in (("en", "en-US"), ("fr", "fr-FR"))}

MAIN_PROMO = {
    "en": "Join or start a step challenge with friends, let Apple Health keep score, and find out who really walks the most. Free, with no ads or tracking.",
    "fr": "Rejoignez ou lancez un défi de pas entre amis, laissez Santé d’Apple compter les pas et découvrez qui marche vraiment le plus. Gratuit, sans pub ni suivi.",
}
DESCRIPTION = {
    "en": "STEP CHALLENGES WITH FRIENDS\n\nLet friendly competition move you.\n\nFitFight is a step challenge between you and your friends. Decide on challenge length, agree on what the winner gets or the loser does, then get some steps.\n\nHOW IT WORKS\n\nThree steps to start. One winner to finish.",
    "fr": "DÉFIS DE PAS ENTRE AMIS\n\nBougez plus grâce aux défis entre amis.\n\nFitFight est un défi de pas entre vous et vos amis. Choisissez la durée du défi, mettez-vous d’accord sur ce que gagne le vainqueur ou sur le gage du perdant, puis cumulez les pas.\n\nCOMMENT ÇA MARCHE\n\nTrois étapes pour se lancer. Un seul gagnant à l’arrivée.",
}

variants = [
    {"id": "mainA", "label": "Main page A", "sub": "Today’s style, the 1.2.0 set", "kind": "search",
     "search": {"en": "step challenge", "fr": "défi de pas"}, "promo": MAIN_PROMO, "shots": control},
    {"id": "mainB", "label": "Main page B", "sub": "New style, tested against A", "kind": "search",
     "search": {"en": "step challenge", "fr": "défi de pas"}, "promo": MAIN_PROMO, "shots": shots("default")},
    {"id": "invite", "label": "Invited", "sub": "Only from invite links", "kind": "invite",
     "promo": PAGES["invite"]["promo"], "shots": shots("invite")},
    {"id": "pet", "label": "Step pet", "sub": "Search “step pet”", "kind": "search",
     "search": {"en": "step pet", "fr": "animal virtuel"}, "promo": PAGES["pet"]["promo"], "shots": shots("pet")},
    {"id": "walking", "label": "Walking challenge", "sub": "Search “walking challenge”", "kind": "search",
     "search": {"en": "walking challenge", "fr": "challenge marche"}, "promo": PAGES["walking"]["promo"], "shots": shots("walking")},
    {"id": "team", "label": "Group step challenge", "sub": "Search “team step challenge”", "kind": "search",
     "search": {"en": "team step challenge", "fr": "défi en équipe"}, "promo": PAGES["team"]["promo"], "shots": shots("team")},
]
pages = [{"id": k, "name": PAGES[k]["name"], "keywords": PAGES[k].get("keywords"), "promo": PAGES[k]["promo"], "shots": shots(k)}
         for k in ("invite", "pet", "walking", "team")]
data = {"variants": variants, "pages": pages, "description": DESCRIPTION}

html = (HERE / "gallery-template.html").read_text().replace("__DATA__", json.dumps(data, ensure_ascii=False))
(DOCS / "index.html").write_text(html)
print("wrote", DOCS / "index.html")
