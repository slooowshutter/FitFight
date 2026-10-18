(() => {
    const D = window.__FR;
    const NB = " ";
    const pats = D.pats.map(([src, out]) => [new RegExp("^" + src + "$"), out]);
    const frNum = (s) => s
        .replace(/^(-|−)?([\d,]+)\.(\d)K$/i, (_, sg, a, b) => (sg || "") + a.replace(/,/g, NB) + "," + b + NB + "k")
        .replace(/^(-|−)?([\d,]+)K$/i, (_, sg, a) => (sg || "") + a.replace(/,/g, NB) + NB + "k")
        .replace(/(\d),(?=\d{3})/g, "$1" + NB);
    const missing = new Set();
    const MON = { Jan: "janv.", Feb: "févr.", Mar: "mars", Apr: "avr.", May: "mai", Jun: "juin", Jul: "juil.", Aug: "août", Sep: "sept.", Oct: "oct.", Nov: "nov.", Dec: "déc." };
    const DAY = { Mon: "lun.", Tue: "mar.", Wed: "mer.", Thu: "jeu.", Fri: "ven.", Sat: "sam.", Sun: "dim." };
    const rx = D.rx.map(([src, rep]) => [new RegExp(src), rep]);
    function applyRx(k) {
        for (const [re, rep] of rx) {
            if (!re.test(k)) continue;
            let out = k.replace(re, rep.replace(/^@(date|d):/, "").replace(/@h:/, ""));
            if (rep.startsWith("@d:")) out = out.replace(/^(\d+) et (\d+)$/, (_, d, h) => `${d} jour${d === "1" ? "" : "s"} et ${h} heure${h === "1" ? "" : "s"}`);
            if (rep.startsWith("@date:")) {
                out = out.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, (m) => MON[m]).replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/g, (m) => DAY[m]);
                out = out.replace(/(\d+):(\d+) (AM|PM)/, (_, h, mi, ap) => `${String((+h % 12) + (ap === "PM" ? 12 : 0)).padStart(2, "0")}:${mi}`).replace(/ (AM|PM)$/, "");
            }
            return out;
        }
        return null;
    }
    function tr(k) {
        if (D.exact[k] != null) return D.exact[k];
        const r = applyRx(k);
        if (r != null) return r;
        for (const [re, out] of pats) {
            const m = k.match(re);
            if (!m) continue;
            return out.map(([t, v, isNum]) => t === "t" ? v : (isNum ? frNum(m[v + 1]) : (tr(m[v + 1]) ?? m[v + 1]))).join("");
        }
        if (/^[+−\-]?[\d,.]+K?$/i.test(k) && /[,.K]/i.test(k)) return frNum(k);
        if (/[A-Za-z]{2}/.test(k)) missing.add(k);
        return null;
    }
    function fix(node) {
        if (node.nodeType === 3) {
            const raw = node.nodeValue, k = raw.trim();
            if (!k || node.__fr === raw) return;
            const t = tr(k);
            if (t != null) node.nodeValue = raw.replace(k, t);
            node.__fr = node.nodeValue;
            return;
        }
        if (node.nodeType !== 1 || node.tagName === "SCRIPT" || node.tagName === "STYLE") return;
        for (const a of ["placeholder", "aria-label", "title", "value"]) {
            const v = node.getAttribute && node.getAttribute(a);
            if (v && a !== "value" || (a === "value" && node.tagName === "INPUT" && v)) { const t = tr(v.trim()); if (t != null) node.setAttribute(a, t); }
        }
        node.childNodes.forEach(fix);
    }
    let busy = false;
    const obs = new MutationObserver((ms) => {
        if (busy) return;
        busy = true;
        for (const m of ms) { m.addedNodes.forEach(fix); if (m.type === "characterData") fix(m.target); }
        obs.takeRecords();
        busy = false;
    });
    obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    window.__frMissing = () => [...missing];
    const run = () => { busy = true; fix(document.body); obs.takeRecords(); busy = false; };
    document.addEventListener("DOMContentLoaded", run);
    setTimeout(() => { run(); busy = true; document.title = "FRMISSING" + JSON.stringify([...missing]); obs.takeRecords(); busy = false; }, 2500);
    document.documentElement.lang = "fr";
    run();
})();
