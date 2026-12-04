(function () {
    // Figtree: SAC'ye web font olarak eklenmemişse buradan yüklenir
    if (!document.getElementById("sac-figtree")) {
        const l = document.createElement("link");
        l.id = "sac-figtree";
        l.rel = "stylesheet";
        l.href = "https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&display=swap";
        document.head.appendChild(l);
    }
    const TABULATOR_JS = "https://unpkg.com/tabulator-tables@6.3.1/dist/js/tabulator.min.js";
    const FFLATE_JS = "https://unpkg.com/fflate@0.8.2/esm/browser.js";
    const MAX_HITS = 200;
    const SEL_ROWS_MAX = 50;
    const NO_MASTER = new Set(["Date", "Version"]);
    const DIM_LABEL = { Date: "Dönem", Version: "Versiyon" };
    // ayar boyutundaki nitelik adları
    const ATTR = { story: "Description", page: "T01", model: "T02", rows: "T03", cols: "T04", filters: "T05", mode: "T06", measures: "T07", measureSel: "T08", zero: "T09", inputControl: "T10", freeze: "T11", selection: "T12", title: "T13" };
    const SEP = "\u0001";
    const ROW_MAX = 20000;
    const SEL_N = 20;
    const SEL_KEYS = Array.from({ length: SEL_N }, (_, i) => "seldim" + (i + 1));
    const BUILD = "047";
    const SRC = (document.currentScript || {}).src || "";
    const BASE = (SRC || "https://bizimniyan.github.io/sac-widgets/").replace(/[^/]*$/, "");
    // tarayıcı bu dosyayı 10 dk önbellekte tutar: yayındaki sürüm okunur, önbellek tazelenir, fark varsa ekranda uyarı çıkar
    const newer = !SRC ? Promise.resolve("") : fetch(SRC, { cache: "reload" }).then(r => r.text()).then(t => { const m = t.match(/const BUILD = "(\d+)"/); return m && m[1] !== BUILD ? m[1] : ""; }).catch(() => "");
    let girisP = null;
    const loadGiris = () => girisP || (girisP = new Promise((resolve, reject) => {
        if (customElements.get("custom-sac-ayar-giris")) return resolve();
        const script = document.createElement("script");
        // dakikada bir değişen adres: giriş dosyası önbellekten eski gelmez
        script.src = BASE + "sac_ayar_giris.js?t=" + Math.floor(Date.now() / 60000);
        script.onload = resolve;
        script.onerror = () => { girisP = null; reject(new Error("Giriş bileşeni yüklenemedi")); };
        document.head.appendChild(script);
    }));
    const BLOCK = 200;
    const ROW_H = 26;
    const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    const loadScript = (src) => new Promise((resolve, reject) => {
        if (window.Tabulator) return resolve();
        const script = document.createElement("script");
        script.src = src;
        script.onload = resolve;
        script.onerror = () => reject(new Error("Tabulator yüklenemedi"));
        document.head.appendChild(script);
    });

    const SS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const PR = "http://schemas.openxmlformats.org/package/2006/relationships";
    const OR = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const XLSX_STATIC = {
        "[Content_Types].xml": XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
            '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
        "_rels/.rels": XML + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${OR}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        "xl/workbook.xml": XML + `<workbook xmlns="${SS}" xmlns:r="${OR}"><sheets><sheet name="Veri" sheetId="1" r:id="rId1"/></sheets></workbook>`,
        "xl/_rels/workbook.xml.rels": XML + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${OR}/worksheet" Target="worksheets/sheet1.xml"/>` +
            `<Relationship Id="rId2" Type="${OR}/styles" Target="styles.xml"/></Relationships>`,
        "xl/styles.xml": XML + `<styleSheet xmlns="${SS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
            '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
            '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
            '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
            '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
            '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
    };
    const xmlEsc = (s) => String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "").replace(/[&<>]/g, c => c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;");
    const colName = (i) => {
        let s = "";
        for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
        return s;
    };
    const xlsxFile = (fflate, cols) => {
        const out = [];
        const zip = new fflate.Zip((err, data) => { if (err) throw err; out.push(data); });
        Object.keys(XLSX_STATIC).forEach(name => {
            const f = new fflate.ZipDeflate(name, { level: 1 });
            zip.add(f);
            f.push(fflate.strToU8(XLSX_STATIC[name]), true);
        });
        const sheet = new fflate.ZipDeflate("xl/worksheets/sheet1.xml", { level: 1 });
        zip.add(sheet);
        let n = 0;
        let buf = [XML + `<worksheet xmlns="${SS}"><sheetData>`];
        const flush = (final) => { sheet.push(fflate.strToU8(buf.join("")), final); buf = []; };
        const row = (cells, style) => {
            n++;
            let s = `<row r="${n}">`;
            cells.forEach((v, i) => {
                if (v === null || v === undefined || v === "") return;
                s += typeof v === "number"
                    ? `<c r="${cols[i]}${n}"${style}><v>${v}</v></c>`
                    : `<c r="${cols[i]}${n}" t="inlineStr"${style}><is><t>${xmlEsc(v)}</t></is></c>`;
            });
            buf.push(s + "</row>");
            if (buf.length >= 2000) flush(false);
        };
        return {
            head: (cells) => row(cells, ' s="1"'),
            add: (cells) => row(cells, ""),
            finish: () => { buf.push("</sheetData></worksheet>"); flush(true); zip.end(); return out; }
        };
    };
    const download = (blob, name) => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    };
    const tick = () => new Promise(r => setTimeout(r, 0));

    const q = (v) => String(v).replace(/'/g, "''");
    const orEq = (field, ids) => "(" + ids.map(id => `${field} eq '${q(id)}'`).join(" or ") + ")";
    const chunks = (arr, n) => {
        const out = [];
        for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
        return out;
    };
    const and = (a, b) => a && b ? `${a} and ${b}` : a || b;
    const nzF = (ms) => "(" + ms.map(m => `${m} gt 0 or ${m} lt 0`).join(" or ") + ")";
    const splitList = (text) => String(text || "").split(/[;,\n]/).map(s => s.trim()).filter(Boolean);
    const memberId = (v) => {
        const m = String(v || "").trim().match(/&\[([^\]]*)\]$/);
        return m ? m[1] : String(v || "").trim();
    };
    const parseItems = (text) => splitList(text).map(s => {
        const i = s.indexOf(":");
        const id = (i > 0 ? s.slice(0, i) : s).trim();
        const dot = id.indexOf(".");
        const base = dot > 0 ? id.slice(0, dot) : id;
        const attr = dot > 0 ? id.slice(dot + 1) : "";
        return { id, base, attr, label: i > 0 ? s.slice(i + 1).trim() || id : DIM_LABEL[id] || attr || id };
    });
    const parseSel = (text) => splitList(text).map(s => {
        const m = s.match(/^([^=:]+)(?:=([^:]*))?(?::(.*))?$/) || [s, s];
        const id = m[1].trim();
        return { id, def: (m[2] || "").trim(), label: (m[3] || "").trim() || DIM_LABEL[id] || id };
    });
    const normVal = (dim, v) => {
        const x = memberId(v);
        return dim === "Version" && x && x.indexOf(".") < 0 ? "public." + x : x;
    };
    const parseFilters = (text) => {
        const out = new Map();
        let dim = "";
        String(text || "").split(/[;\n]/).forEach(part => {
            const i = part.indexOf("=");
            if (i > 0) dim = part.slice(0, i).trim();
            if (!dim) return;
            const vals = part.slice(i + 1).split(",").map(v => normVal(dim, v)).filter(Boolean);
            if (vals.length) out.set(dim, (out.get(dim) || []).concat(vals));
        });
        return out;
    };
    const nf = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 3 });
    const nfCopy = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 6, useGrouping: false });
    const numCopy = (v) => v === undefined || v === null ? "" : nfCopy.format(v);
    const textCopy = (v) => v === undefined || v === null ? "" : v;
    const numFormatter = (cell) => {
        const v = cell.getValue();
        const empty = v === undefined || v === null;
        const el = cell.getElement();
        if (el.classList.contains("dash") !== empty) el.classList.toggle("dash", empty);
        if (!empty) return nf.format(v);
        const d = cell.getData();
        return d._total || d._wait ? "" : "–";
    };
    const nonZero = (v) => v !== null && v !== undefined && Math.abs(v) >= 1e-9;
    const errText = (e) => e && e.message ? e.message : String(e);

    const cmpCode = (a, b) => {
        if (/^\d+$/.test(a) && /^\d+$/.test(b) && a.length !== b.length) return a.length - b.length;
        return a < b ? -1 : a > b ? 1 : 0;
    };
    const BLANK = "(boş)";
    const quoteId = (id) => id === "" ? BLANK : /[*?;,!"]/.test(id) ? `"${id}"` : id;
    const parseToken = (tok) => {
        if (/^!?"/.test(tok)) return { low: tok, high: "" };
        const m = tok.indexOf("*") < 0 ? tok.match(/^(.+?)\s*-\s*(.+)$/) : null;
        return m ? { low: m[1].trim(), high: m[2].trim() } : { low: tok, high: "" };
    };
    const tokenText = (s) => s.high ? `${s.low}-${s.high}` : s.low;
    // ";" ile token: kod, 11*, alt-üst, "tırnaklı tam değer", (boş); başında ! = hariç
    const matcher = (text) => {
        const sets = { p: new Set(), n: new Set() };
        const fns = { p: [], n: [] };
        splitList(text).forEach(tok => {
            const k = tok[0] === "!" ? "n" : "p";
            const raw = k === "n" ? tok.slice(1).trim() : tok;
            const q = raw.match(/^"(.*)"$/);
            if (q) { sets[k].add(q[1]); return; }
            const s = parseToken(raw);
            if (!s.low) return;
            if (s.high) fns[k].push(id => id === raw || (cmpCode(id, s.low) >= 0 && cmpCode(id, s.high) <= 0));
            else if (/[*?]/.test(s.low)) {
                const re = new RegExp("^" + s.low.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i");
                fns[k].push(id => re.test(id));
            } else sets[k].add(s.low === BLANK ? "" : s.low);
        });
        const hasP = sets.p.size > 0 || fns.p.length > 0;
        const hasN = sets.n.size > 0 || fns.n.length > 0;
        if (!hasP && !hasN) return null;
        const hit = (k, id) => sets[k].has(id) || fns[k].some(f => f(id));
        return id => (!hasP || hit("p", id)) && !(hasN && hit("n", id));
    };
    const stopEvents = (el) => ["mousedown", "mouseup", "click", "dblclick", "keydown", "keyup", "keypress", "contextmenu"]
        .forEach(ev => el.addEventListener(ev, e => e.stopPropagation()));

    let template = document.createElement("template");
    template.innerHTML = `
        <link href="https://unpkg.com/tabulator-tables@6.3.1/dist/css/tabulator.min.css" rel="stylesheet">
        <style>
            :host { display: block; width: 100%; height: 100%; background-color: #fff; }
            .wrap { position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; font-family: Figtree, Lato, "72", Arial, sans-serif; }
            #title { flex: 0 0 auto; padding: 6px 6px 4px; font-size: 13px; font-weight: 700; color: #111111; }
            #title[hidden] { display: none; }
            #rfr { margin-right: 6px; }
            .wrap.input #rfr { display: none; }
            #ver { flex: 0 0 auto; margin-left: auto; padding: 0 6px; font-size: 9px; color: #c4c4c4; white-space: nowrap; }
            #ver.old { font-size: 11px; color: #bb0000; }
            .bar { flex: 0 0 auto; display: flex; align-items: center; }
            #status { flex: 1 1 auto; font-size: 11px; color: #9a9a9a; padding: 4px 6px; }
            #status.busy::before { content: ""; display: inline-block; width: 10px; height: 10px; margin-right: 6px; vertical-align: -2px; box-sizing: border-box; border: 2px solid #EAEAEA; border-top-color: #0B00DC; border-radius: 50%; animation: spin .8s linear infinite; }
            @keyframes spin { to { transform: rotate(360deg); } }
            #mSel { flex: 0 0 auto; margin: 2px 0 2px 6px; font: 11px Figtree, Lato, "72", Arial, sans-serif; padding: 1px 2px; border: 1px solid #EAEAEA; background: #fff; border-radius: 3px; color: #444; }
            #mSel[hidden] { display: none; }
            #mSel:focus { outline: 1px solid #0B00DC; outline-offset: 0; border-color: #0B00DC; }
            .wrap.input #xls, .wrap.input #colSels, .wrap.input #status, .wrap.input #table { display: none; }
            #giris { flex: 1 1 auto; min-height: 0; height: auto; }
            #xls { flex: 0 0 auto; margin: 2px 6px; padding: 1px 8px; font: 11px Figtree, Lato, "72", Arial, sans-serif; cursor: pointer; border: 1px solid #EAEAEA; background: #fff; border-radius: 3px; color: #444; }
            #xls:hover:not(:disabled) { background: #F1F0FE; }
            #xls:disabled { color: #999; cursor: default; }
            #colSels, #fSels { flex: 0 0 auto; display: flex; gap: 4px; }
            #fSels { margin-left: 6px; }
            .cbtn { margin: 2px 0; padding: 1px 8px; font: 11px Figtree, Lato, "72", Arial, sans-serif; cursor: pointer; border: 1px solid #EAEAEA; background: #fff; border-radius: 3px; color: #444; white-space: nowrap; }
            .cbtn:hover { background: #F1F0FE; }
            .cbtn.on { border-color: #0B00DC; background: #F1F0FE; }
            #status.error { color: #bb0000; white-space: pre-wrap; }
            #table { flex: 1 1 auto; min-height: 0; font-size: 12px; }
            .tabulator { border: 0 !important; background: #fff !important; font-variant-numeric: tabular-nums; font-size: 12px; color: #373D3F; }
            .tabulator .tabulator-header { background: #fff !important; border-bottom: 0 !important; color: #111111; font-weight: 600; }
            .tabulator .tabulator-header .tabulator-col { background: #fff !important; border-right: 0 !important; }
            .tabulator .tabulator-header .tabulator-col .tabulator-col-content { padding: 6px 8px 6px; }
            .tabulator .tabulator-header .tabulator-col .tabulator-col-content .tabulator-col-title { white-space: normal !important; line-height: 1.25; }
            .tabulator-row .tabulator-cell.soft { font-weight: 400; color: #616161; }
            .tabulator-row.row-total, .tabulator-row.row-total .tabulator-cell, .tabulator-row.row-total:hover .tabulator-cell.tabulator-frozen { background-color: #F9F9F9 !important; }
            .tabulator-row.row-total { font-weight: 700; color: #1f1f1f; }
            .tabulator-row.row-total .tabulator-cell { background-image: linear-gradient(#bdbdbd, #bdbdbd); }
            .tabulator-row.row-total .tabulator-cell.soft { font-weight: 400; color: #8a8a8a; }
            .tabulator-row .tabulator-cell.pstart, .tabulator .tabulator-header .tabulator-col.pgroup { box-shadow: inset 1px 0 0 #c6c6c6; }
            .tabulator .tabulator-header .tabulator-col:not(.tabulator-col-group)::after { content: ""; position: absolute; left: 3px; right: 3px; bottom: 0; border-bottom: 1px solid #0B00DC; pointer-events: none; }
            .tabulator .tabulator-header .tabulator-col.tabulator-col-group > .tabulator-col-content { color: #7a7a7a; font-weight: 400; }
            .tabulator .tabulator-header .tabulator-col.tabulator-col-group .tabulator-col-group-cols { border-top: 0 !important; }
            .tabulator .tabulator-header .tabulator-frozen.tabulator-frozen-left, .tabulator-row .tabulator-cell.tabulator-frozen.tabulator-frozen-left { border-right: 1px solid #efefef !important; }
            .tabulator .tabulator-tableholder, .tabulator .tabulator-tableholder .tabulator-table { background: #fff !important; color: #373D3F; }
            .tabulator-row, .tabulator-row.tabulator-row-even, .tabulator-row.tabulator-row-odd { background: #fff !important; border-bottom: 0 !important; }
            .tabulator-row .tabulator-cell { border-right: 0 !important; padding: 4px 8px; }
            .tabulator-row .tabulator-cell { background-image: linear-gradient(#EAEAEA, #EAEAEA); background-repeat: no-repeat; background-size: calc(100% - 6px) 1px; background-position: center bottom; }
            .tabulator-row:hover, .tabulator-row:hover .tabulator-cell.tabulator-frozen { background-color: #fafafa !important; }
            .tabulator-row { color: #373D3F; }
            .tabulator .tabulator-tableholder .tabulator-range-overlay .tabulator-range,
            .tabulator .tabulator-tableholder .tabulator-range-overlay .tabulator-range-cell-active { border-color: #0B00DC !important; }
            .tabulator .tabulator-tableholder .tabulator-range-overlay .tabulator-range.tabulator-range-active::after { background-color: #0B00DC !important; }
            .pop input[type=checkbox] { accent-color: #0B00DC; }
            .kod-f input:focus, .pop input[type=text]:focus { outline: 1px solid #0B00DC; outline-offset: 0; border-color: #0B00DC; }
            .tabulator-row .tabulator-cell.tabulator-range-selected:not(.tabulator-range-only-cell-selected) { background-color: #E4E2FD !important; }
            /* sabit kolon seçim çerçevesini örtüyor; çerçeve hücrenin kendisine çizilir */
            .tabulator-row .tabulator-cell.tabulator-frozen.tabulator-range-only-cell-selected { box-shadow: inset 0 0 0 2px #0B00DC; }
            .tabulator-row.row-total .tabulator-cell.tot-sel { background-color: #E4E2FD !important; box-shadow: inset 0 0 0 1px #0B00DC; }
            .tabulator .tabulator-header .tabulator-col.tabulator-range-highlight, .tabulator .tabulator-header .tabulator-col.tabulator-range-selected { background: #F1F0FE !important; color: inherit !important; }
            .tabulator-row .tabulator-cell.dash { color: #cfcfcf; font-weight: 400; }
            .tabulator-row .tabulator-cell.tot { font-weight: 600; color: #111111; }
            .kod-f { display: flex; gap: 3px; margin-top: 6px; }
            .kod-f input { flex: 1 1 auto; min-width: 0; font: 11px Figtree, Lato, "72", Arial, sans-serif; padding: 2px 4px; border: 1px solid #EAEAEA; border-radius: 3px; color: #373D3F; }
            .kod-f input.on { border-color: #0B00DC; background: #F1F0FE; }
            .kod-f button, .pop button { font: 11px Figtree, Lato, "72", Arial, sans-serif; cursor: pointer; border: 1px solid #EAEAEA; background: #fff; border-radius: 3px; color: #444; }
            .kod-f button { flex: 0 0 22px; padding: 0; line-height: 18px; }
            .kod-f button:hover, .pop button:hover { background: #F1F0FE; }
            .pop { position: absolute; top: 28px; left: 8px; z-index: 20; width: 460px; max-width: calc(100% - 16px); max-height: calc(100% - 36px);
                   display: flex; flex-direction: column; background: #fff; border: 1px solid #bbb; border-radius: 4px; box-shadow: 0 4px 16px rgba(0,0,0,.18); font: 12px Figtree, Lato, "72", Arial, sans-serif; color: #222; }
            .pop[hidden] { display: none; }
            .pop-h { display: flex; justify-content: space-between; align-items: center; padding: 6px 10px; font-weight: bold; border-bottom: 1px solid #eee; }
            .pop-h .x { border: 0; font-size: 16px; line-height: 16px; }
            .pop-b { padding: 6px 10px; overflow: auto; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
            .pop-b > * { flex-shrink: 0; }
            .pop-sec { font-weight: bold; margin: 6px 0 4px; color: #444; }
            .pop-sec small { font-weight: normal; color: #888; }
            .sel-row { display: flex; gap: 4px; align-items: center; margin-bottom: 3px; }
            .sel-row input { width: 140px; font: 12px Figtree, Lato, "72", Arial, sans-serif; padding: 2px 4px; border: 1px solid #c4c4c4; border-radius: 3px; }
            .sel-row button { padding: 0 6px; }
            .sel-rows { max-height: 120px; overflow: auto; }
            .link { align-self: flex-start; margin-top: 2px; padding: 1px 8px; }
            #search { font: 12px Figtree, Lato, "72", Arial, sans-serif; padding: 3px 5px; border: 1px solid #c4c4c4; border-radius: 3px; }
            .pop-b > .hits { margin-top: 4px; border: 1px solid #eee; overflow: auto; flex: 1 1 auto; min-height: 90px; }
            .hits label { display: flex; gap: 6px; align-items: center; padding: 2px 6px; cursor: pointer; white-space: nowrap; }
            .hits label:nth-child(even) { background: #fafafa; }
            .hits label:hover { background: #F1F0FE; }
            .hits b { flex: 0 0 90px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
            .hits span { overflow: hidden; text-overflow: ellipsis; color: #444; }
            .hit-info { color: #888; margin-top: 3px; min-height: 14px; }
            .hit-act { display: flex; gap: 4px; margin-top: 4px; }
            .hit-act button { padding: 1px 8px; }
            .sel-more { color: #666; padding: 2px 0; }
            .pop-f { display: flex; gap: 6px; padding: 6px 10px; border-top: 1px solid #eee; }
            .pop-f .sp { flex: 1; }
            .pop-f button { padding: 3px 12px; }
            .pop-f .primary { background: #0B00DC; border-color: #0B00DC; color: #fff; }
            .pop-f .primary:hover { background: #0900B0; }
        </style>
        <div class="wrap">
            <div id="title" hidden></div>
            <div class="bar"><select id="mSel" title="Ölçü" hidden></select><span id="fSels"></span><button id="xls">Excel'e aktar</button><button id="rfr" class="cbtn" title="Ayarı ve veriyi yeniden oku">Yenile</button><span id="colSels"></span><div id="status">Yükleniyor…</div><span id="ver"></span></div>
            <div id="table"></div>
            <div id="pop" class="pop" hidden>
                <div class="pop-h"><span id="popTitle"></span><button class="x" id="popClose" title="Kapat">×</button></div>
                <div class="pop-b">
                    <div class="pop-sec">Seçimler <small>(tek kod, 11* veya alt – üst aralık)</small></div>
                    <div id="selRows" class="sel-rows"></div>
                    <button id="addRow" class="link">+ satır</button>
                    <div class="pop-sec"><span id="popSearchLbl"></span> <small>(kod veya tanım; tik kaldır = hariç tut)</small></div>
                    <input id="search" type="text" placeholder="kod veya tanım">
                    <div class="hit-act"><button id="hitAll">Tümünü seç</button><button id="hitNone">Tümünü kaldır</button></div>
                    <div id="hits" class="hits"></div>
                    <div id="hitInfo" class="hit-info"></div>
                </div>
                <div class="pop-f">
                    <button id="popClear">Temizle</button><span class="sp"></span>
                    <button id="popCancel">İptal</button><button id="popOk" class="primary">Uygula</button>
                </div>
            </div>
        </div>
    `;

    class SacAyarPivot extends HTMLElement {
        constructor() {
            super();
            let shadowRoot = this.attachShadow({ mode: "open" });
            shadowRoot.appendChild(template.content.cloneNode(true));
            this._root = shadowRoot;
            this._statusEl = shadowRoot.getElementById("status");
            this._wrapEl = shadowRoot.querySelector(".wrap");
            this._tableEl = shadowRoot.getElementById("table");
            // Tabulator 6.3.1: Enter editörsüz hücrede düzenleme açmaya çalışıp çöküyor
            this._tableEl.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.target.closest("input,textarea,select")) e.stopPropagation(); }, true);
            this._initTotSel();
            shadowRoot.getElementById("rfr").addEventListener("click", () => this._userRefresh());
            const ver = shadowRoot.getElementById("ver");
            ver.textContent = "v" + BUILD;
            newer.then(n => { if (n) { ver.textContent = `v${BUILD} eski · v${n} yayında: sayfayı yenileyin`; ver.classList.add("old"); } });
            this._xlsBtn = shadowRoot.getElementById("xls");
            this._xlsBtn.addEventListener("click", () => this.exportExcel());
            this._mSel = shadowRoot.getElementById("mSel");
            this._mSel.addEventListener("change", () => this.setMeasureSelection(this._mSel.value));
            this._mPick = "";
            this._colSelsEl = shadowRoot.getElementById("colSels");
            this._colSel = new Map();
            this._fSelsEl = shadowRoot.getElementById("fSels");
            this._fSel = new Map();
            this._fIds = new Map();
            this._fInit = new Set();
            this._colIds = new Map();
            this._colAll = new Map();
            this._table = null;
            this._token = 0;
            this._sel = new Map();
            this._match = new Map();
            this._override = new Map();
            this._inputs = new Map();
            this._desc = new Map();
            this._rowDims = [];
            this._rows = [];
            this._shown = [];
            this._leaves = [];
            this._initPopup();
        }

        onCustomWidgetAfterUpdate(changedProperties) {
            if (["ayarModel", "ayarBoyut", "storyAdi", "sayfa"].concat(SEL_KEYS).some(k => k in changedProperties)) this._scheduleReload();
        }

        onCustomWidgetResize() {
            if (this._table) this._table.redraw();
        }

        setKonum(story, sayfa) {
            this.storyAdi = String(story || "").trim();
            this.sayfa = String(sayfa || "").trim();
            this._scheduleReload();
        }

        setSelDim(no, values) {
            const n = parseInt(no, 10);
            if (!(n >= 1 && n <= SEL_N)) return;
            this["seldim" + n] = String(values || "");
            this._scheduleReload();
        }

        setFilter(dimension, values) {
            const dim = String(dimension || "").trim();
            if (!dim) return;
            this._override.set(dim, String(values || "").split(/[,;]/).map(v => normVal(dim, v)).filter(Boolean));
            this._scheduleReload();
        }

        setMeasureSelection(measure) {
            this._mPick = String(measure || "").trim();
            this._scheduleReload();
        }

        getMeasureSelection() {
            return this._mPick;
        }

        getInputControls() {
            return ((this._cfg || {}).inputControl || []).join(",");
        }

        getFilter(dimension) {
            return (this._loadParams().filters.get(String(dimension || "").trim()) || []).join(",");
        }

        setSelection(dimension, values) {
            this._setSel(String(dimension || "").trim(), values);
        }

        getSelection(dimension) {
            return this._sel.get(String(dimension || "").trim()) || "";
        }

        refresh() {
            return this._reload(true);
        }

        _setSel(dim, text) {
            if (!dim) return;
            const v = splitList(text).join("; ");
            if (v === (this._sel.get(dim) || "")) return;
            if (v) this._sel.set(dim, v);
            else this._sel.delete(dim);
            const m = matcher(v);
            if (m) this._match.set(dim, m);
            else this._match.delete(dim);
            const input = this._inputs.get(dim);
            if (input) input.value = v;
            this._applyFilter();
        }

        _scheduleReload() {
            clearTimeout(this._refreshTimer);
            this._refreshTimer = setTimeout(() => this._reload(false), 150);
        }

        async _loadCfg(force) {
            const pid = (this.ayarModel || "").trim();
            const dim = (this.ayarBoyut || "").trim();
            const key = [this.storyAdi, this.sayfa].map(v => String(v || "").trim().toLocaleLowerCase("tr-TR"));
            if (!pid || !dim) return "Builder panelinden ayar modeli ve ayar boyutu girin.";
            if (!key[0] || !key[1]) return "Script ile verilmesi bekleniyor: setKonum(story, sayfa)";
            const src = pid + SEP + dim;
            const val = (r, a) => String(r[a] === undefined || r[a] === null ? "" : r[a]).trim();
            if (force || !this._cfgRows || this._cfgSrc !== src) {
                // ayar tarayıcıda saklanır: açılışta saklanan kullanılır, arkada tazelenir; değiştiyse yeniden yüklenir
                const lsKey = "sacayarpivot:cfg:" + src;
                const fresh = this._get(`${dim}Master`, {}, pid).then(rows => {
                    const slim = rows.filter(r => val(r, ATTR.story));
                    try { window.localStorage.setItem(lsKey, JSON.stringify(slim)); } catch (e) { /* kota */ }
                    return slim;
                });
                let stored = null;
                if (!force) { try { stored = JSON.parse(window.localStorage.getItem(lsKey)); } catch (e) { stored = null; } }
                if (Array.isArray(stored)) {
                    this._cfgRows = stored;
                    fresh.then(rows => {
                        if (this._cfgSrc !== src || JSON.stringify(rows) === JSON.stringify(stored)) return;
                        this._cfgRows = rows;
                        this._scheduleReload();
                    }).catch(() => {});
                } else this._cfgRows = await fresh;
                this._cfgSrc = src;
            }
            const eq = (r, a, v) => val(r, a).toLocaleLowerCase("tr-TR") === v;
            const hits = this._cfgRows.filter(r => eq(r, ATTR.story, key[0]) && eq(r, ATTR.page, key[1])).sort((a, b) => cmpCode(String(a.ID), String(b.ID)));
            if (!hits.length) return `Ayar bulunamadı: ${dim} boyutunda story "${this.storyAdi}", sayfa "${this.sayfa}"`;
            // aynı story/sayfa için birden çok üye varsa değerler ID sırasıyla birleştirilir
            const all = (a, sep) => hits.map(r => val(r, a)).filter(Boolean).join(sep);
            const first = (a) => (hits.map(r => val(r, a)).find(Boolean) || "");
            const model = first(ATTR.model);
            if (!model) return `Ayarda model boş (${ATTR.model}).`;
            this._cfg = { model: await this._providerId(model), rows: all(ATTR.rows, ","), cols: all(ATTR.cols, ","), filters: all(ATTR.filters, ";"), measures: all(ATTR.measures, ","), measureSel: all(ATTR.measureSel, ","), mode: first(ATTR.mode).toUpperCase(), zero: !!first(ATTR.zero), freeze: parseInt(first(ATTR.freeze), 10) || 0, selection: all(ATTR.selection, ","), title: first(ATTR.title), inputControl: splitList(all(ATTR.inputControl, ",")) };
            return "";
        }

        // model adı verilmişse ProviderID'ye çevirir
        async _providerId(model) {
            // model adı → ProviderID eşlemesi tarayıcıda saklanır
            const lsKey = "sacayarpivot:prov:" + model;
            let known = "";
            try { known = window.localStorage.getItem(lsKey) || ""; } catch (e) { known = ""; }
            if (known) return known;
            const id = await this._providerFetch(model);
            try { window.localStorage.setItem(lsKey, id); } catch (e) { /* kota */ }
            return id;
        }

        async _providerFetch(model) {
            if (!this._providers) {
                this._providers = fetch(`${window.location.origin}/api/v1/dataexport/administration/Namespaces(NamespaceID='sac')/Providers`, { credentials: "include", headers: { Accept: "application/json" } })
                    .then(r => r.ok ? r.json() : { value: [] }).then(d => d.value || []).catch(() => []);
            }
            const list = await this._providers;
            const hit = list.find(x => x.ProviderID === model) || list.find(x => x.ProviderName === model);
            return hit ? hit.ProviderID : model;
        }

        _loadParams() {
            const c = this._cfg || {};
            const pid = c.model || "";
            const rows = parseItems(c.rows);
            const cols = parseItems(c.cols);
            const measures = parseItems(c.measures);
            const picks = parseItems(c.measureSel);
            const mk = picks.map(m => m.id + ":" + m.label).join(",");
            if (mk !== this._mSelKey) {
                this._mSelKey = mk;
                this._mSel.innerHTML = "";
                picks.forEach(m => this._mSel.add(new Option(m.label, m.id)));
            }
            this._mSel.hidden = !picks.length;
            if (picks.length) {
                const pick = picks.find(m => m.id === this._mPick) || picks[0];
                this._mPick = this._mSel.value = pick.id;
                if (!measures.some(m => m.id === pick.id)) measures.push(pick);
            }
            const filters = parseFilters(c.filters);
            this._override.forEach((vals, dim) => { if (vals.length) filters.set(dim, vals); else filters.delete(dim); });
            // InputControl'deki n. boyutun filtresi seldim<n> alanından gelir; boş alan = script filtresi yok
            (c.inputControl || []).slice(0, SEL_N).forEach((dim, i) => {
                const vals = String(this[SEL_KEYS[i]] || "").split(/[,;]/).map(v => normVal(dim, v)).filter(Boolean);
                if (vals.length) filters.set(dim, vals);
            });
            // Selection (T12): sütundaki ya da satır/sütunda olmayan boyutlarda kullanıcının seçtiği filtre
            const fDims = this._fDims();
            Array.from(this._fSel.keys()).forEach(k => { if (!fDims.some(d => d.id === k)) this._fSel.delete(k); });
            this._fSel.forEach((s, dim) => filters.set(dim, s.vals));
            this._renderFBtns(fDims, c.mode === "INPUT");
            const fl = Array.from(filters.entries()).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
            const sig = JSON.stringify([pid, rows, cols, measures, fl, !!c.zero, c.freeze || 0, Array.from(this._colSel.entries()).map(([k, c]) => [k, c.clause]).sort()]);
            return { pid, rows, cols, measures, filters, sig, zero: !!c.zero };
        }

        // Yenile düğmesi: uyarı hemen yazılır, sonra ayar + anaveri + veri yeniden okunur
        _userRefresh() {
            if (this.hasChanges() && !window.confirm("Kaydedilmemiş değişiklikler silinecek. Devam edilsin mi?")) return;
            const msg = "Veriler yeniden okunuyor…";
            this._setStatus(msg);
            if (this._giris) {
                if (this._giris._mem) this._giris._mem.clear();
                this._giris._setStatus(msg);
            }
            this._fIds.clear();
            this.refresh();
        }

        _fDims() {
            const c = this._cfg || {};
            const rows = new Set(parseItems(c.rows).map(d => d.id));
            return parseSel(c.selection).filter(d => d.id.indexOf(".") < 0 && !rows.has(d.id));
        }

        // açılışta varsayılan: T12 de Boyut=değer; yoksa Version = Actual, giriş modunda satır/sütunda olmayan boyutun ilk üyesi
        async _fDefaults() {
            const c = this._cfg;
            const cols = new Set(parseItems(c.cols).map(d => d.id));
            for (const d of this._fDims()) {
                const key = c.model + SEP + d.id;
                if (this._fInit.has(key)) continue;
                this._fInit.add(key);
                let v = d.def ? normVal(d.id, d.def) : "";
                const auto = c.mode === "INPUT" && !cols.has(d.id);
                // Version her zaman Actual ile açılır (üye okunmadan)
                if (!v && d.id === "Version") v = "public.Actual";
                if (!v && auto) {
                    try { v = (await this._fMembers(d)).ids.find(id => id !== "#") || ""; } catch (e) { v = ""; }
                }
                if (v) this._fSel.set(d.id, { text: quoteId(v), vals: [v], all: 0, first: v });
            }
        }

        async _reload(force) {
            const seq = this._cfgSeq = (this._cfgSeq || 0) + 1;
            let msg, isErr = false;
            try { msg = await this._loadCfg(force); } catch (e) { msg = "Ayar okunamadı: " + errText(e); isErr = true; }
            if (seq !== this._cfgSeq) return false;
            if (msg) {
                this._token++;
                this._loadSig = null;
                this._destroyTable();
                this._setStatus(msg, isErr);
                return false;
            }
            const titleEl = this._root.getElementById("title");
            titleEl.textContent = this._cfg.title || "";
            titleEl.hidden = !this._cfg.title;
            await this._fDefaults();
            if (seq !== this._cfgSeq) return false;
            const p = this._loadParams();
            const input = this._cfg.mode === "INPUT";
            this._wrapEl.classList.toggle("input", input);
            if (this._giris) this._giris.style.display = input ? "" : "none";
            if (input) return this._showInput(p, force, seq);
            if (!force && p.sig === this._loadSig) return false;
            this._loadSig = p.sig;
            this._doReload(p);
            return true;
        }

        // Input-Report = INPUT: veri giriş bileşeni aynı ayarla açılır
        async _showInput(p, force, seq) {
            this._token++;
            if (this._abort) this._abort.abort();
            // giriş modunda da üstteki seçim düğmeleri üye okur
            this._abort = null;
            this._pid = p.pid;
            this._loadSig = null;
            this._destroyTable();
            try { await loadGiris(); } catch (e) {
                this._wrapEl.classList.remove("input");
                this._setStatus(errText(e), true);
                return false;
            }
            if (seq !== this._cfgSeq) return false;
            if (!this._giris) {
                this._giris = document.createElement("custom-sac-ayar-giris");
                this._giris.id = "giris";
                this._giris.addEventListener("onSaved", () => this.dispatchEvent(new CustomEvent("onSaved")));
                this._giris.addEventListener("refreshRequest", () => this._userRefresh());
                this._wrapEl.appendChild(this._giris);
            }
            const g = this._giris;
            g.providerId = p.pid;
            g.rowDims = this._cfg.rows;
            g.colDims = this._cfg.cols;
            g.filters = Array.from(p.filters.entries()).map(([d, v]) => `${d}=${v.join(",")}`).join(";");
            g.measures = p.measures.map(m => `${m.id}:${m.label}`).join(",");
            g.zeroSuppress = p.zero;
            g.freezeCols = this._cfg.freeze || 0;
            return g._reload(!!force);
        }

        save() {
            return this._giris && this._cfg && this._cfg.mode === "INPUT" ? this._giris.save() : undefined;
        }

        hasChanges() {
            return !!(this._giris && this._cfg && this._cfg.mode === "INPUT" && this._giris.hasChanges());
        }

        async _doReload(p) {
            if (this._abort) this._abort.abort();
            this._abort = new AbortController();
            const token = ++this._token;
            this._pid = p.pid;
            this._pop.hidden = true;
            this._full = false;
            this._bulkPromise = null;
            this._blocks = new Map();
            this._r0State = new Map();
            if (!p.pid || !p.rows.length || !p.measures.length) {
                this._destroyTable();
                this._setStatus(`Ayar boyutunda ${ATTR.rows} ve ${ATTR.measures} dolu olmalı.`);
                return;
            }
            const mIds = p.measures.map(m => m.id);
            let filter = and(Array.from(p.filters.entries()).filter(([d]) => d.indexOf(".") < 0).map(([d, vals]) => orEq(d, vals)).join(" and "), p.zero ? nzF(Array.from(new Set(mIds))) : "");
            this._baseFilter = filter;
            this._mIds = Array.from(new Set(mIds));
            // sütun seçimi artık Selection (T12) düğmeleriyle yapılır
            const colDims = [];
            Array.from(this._colSel.keys()).forEach(k => { if (!colDims.some(d => d.id === k)) this._colSel.delete(k); });
            this._renderColBtns(colDims);
            filter = and(filter, Array.from(this._colSel.values()).map(c => c.clause).join(" and "));
            const attrFilters = parseItems(Array.from(p.filters.keys()).filter(d => d.indexOf(".") > 0).join(","));
            const items = p.rows.concat(p.cols, attrFilters);
            const dims = Array.from(new Set(items.map(d => d.base)));
            const attrs = new Map();
            items.forEach(d => {
                if (!d.attr) return;
                if (!attrs.has(d.base)) attrs.set(d.base, new Set());
                attrs.get(d.base).add(d.attr);
            });
            const afBases = attrFilters.map(d => d.base);
            const rowSel = Array.from(new Set(p.rows.map(d => d.base).concat(afBases))).concat(mIds).join(",");
            const colSel = Array.from(new Set(p.cols.map(d => d.base).concat(afBases))).concat(mIds).join(",");
            const sel = dims.concat(mIds).join(",");
            const d0 = p.rows[0];
            this._p = p;
            this._af = attrFilters;
            this._filter = filter;
            this._qSel = sel;
            const t0 = Date.now();
            this._setStatus("Satırlar yükleniyor…");

            try {
                const hasDate = dims.indexOf("Date") >= 0;
                const fixedDates = hasDate && p.filters.has("Date") ? p.filters.get("Date") : null;
                const masterDims = dims.filter(d => !NO_MASTER.has(d) || attrs.has(d));
                const [, masters, rowRecs, colRecs, freshDates] = await Promise.all([
                    loadScript(TABULATOR_JS),
                    Promise.all(masterDims.map(d => this._get(`${d}Master`, { $select: (d === "Date" ? ["DATE"] : ["ID", "Description"]).concat(Array.from(attrs.get(d) || [])).join(",") })
                        .then(rows => d === "Date" ? rows.filter(r => r.DATE).map(r => Object.assign({ ID: r.DATE }, r)) : rows)
                        .catch(e => { if (attrs.has(d)) throw new Error(`${d} özellikleri okunamadı (${Array.from(attrs.get(d)).join(", ")}): ${errText(e)}`); return NO_MASTER.has(d) ? [] : this._get("FactDataAggregation", { $select: d }).then(rows => rows.map(r => r[d]).filter(v => v !== undefined && v !== null && v !== "").map(v => ({ ID: String(v) }))).catch(() => []); }))),
                    this._get("FactDataAggregation", { $select: rowSel, $filter: filter }),
                    this._get("FactDataAggregation", { $select: colSel, $filter: filter }),
                    hasDate && !fixedDates ? this._get("FactDataAggregation", { $select: "Date," + mIds.join(","), $filter: filter })
                        .then(rows => Array.from(new Set(rows.map(r => r.Date).filter(Boolean))).sort()) : null
                ]);
                if (token !== this._token) return;
                this._desc = new Map();
                this._attrs = new Map();
                this._ids = new Map();
                masterDims.forEach((d, i) => {
                    if (masters[i].length) this._ids.set(d, masters[i].map(r => r.ID));
                    const m = new Map();
                    masters[i].forEach(r => { if (r.Description) m.set(r.ID, r.Description); });
                    if (m.size && !NO_MASTER.has(d)) this._desc.set(d, m);
                    if (attrs.has(d)) this._attrs.set(d, new Map(masters[i].map(r => [r.ID, r])));
                });
                colDims.forEach(d => { if (!this._colSel.has(d.id)) this._colAll.set(d.id, Array.from(new Set(colRecs.map(r => r[d.id]).filter(v => v !== undefined && v !== null))).sort(cmpCode)); });
                this._buildData(Object.assign({}, p, { rows: [] }), [colRecs], attrFilters);
                const colState = { cols: this._cols, totCols: this._totCols, vUsed: this._vUsed };
                this._buildData(Object.assign({}, p, { cols: [] }), [rowRecs], attrFilters);
                if (!p.zero) this._addEmptyRows(p, attrFilters);
                Object.assign(this, { _cols: colState.cols, _totCols: colState.totCols, _vUsed: colState.vUsed });
                this._colIndex = new Map(this._cols.map(c => [c.vals.join(SEP), c.ci]));
                this._byRow = new Map();
                this._rows.forEach(row => {
                    for (const k in row) if (/^v\d+_\d+$/.test(k)) delete row[k];
                    row._wait = true;
                    this._byRow.set(row.key, row);
                });
                if (!this._rows.length) {
                    this._destroyTable();
                    this._setStatus("Bu filtrelerle veri yok.");
                    return;
                }
                this._blockOn = !d0.attr && this._rows.every(r => r.r0 !== "");
                this._preWild = this._blockOn ? this._get("FactDataAggregation", { $select: sel, $filter: and(filter, `${d0.id} eq '#'`) }) : null;
                if (this._preWild) this._preWild.catch(() => {});
                this._buildTable(p);
                this._loadMs = Date.now() - t0;
                this._updateStatus();
                this._bulkPromise = this._loadBulk(this._fetchBulk(!hasDate ? [null] : fixedDates || freshDates), token, t0);
                this._bulkPromise.catch(() => {});
            } catch (e) {
                if (token !== this._token || (e && e.name === "AbortError")) return;
                this._loadSig = null;
                this._setStatus("Yüklenemedi: " + errText(e), true);
            }
        }

        // ZeroSuppression boş: verisi olmayan satırlar da filtre değerlerinden / anaveriden açılır
        _addEmptyRows(p, attrFilters) {
            const bases = Array.from(new Set(p.rows.map(d => d.base)));
            const lists = bases.map(b => p.filters.get(b) || (this._ids.get(b) || []).filter(v => v !== "#"));
            if (!lists.every(l => l.length) || lists.reduce((n, l) => n * l.length, 1) > ROW_MAX) return;
            const af = attrFilters.filter(d => bases.indexOf(d.base) >= 0).map(d => [d, new Set(p.filters.get(d.id))]);
            const have = new Set(this._rows.map(r => r.key));
            let combos = [[]];
            lists.forEach(l => { combos = [].concat(...combos.map(c => l.map(v => c.concat([v])))); });
            combos.forEach(c => {
                const rec = {};
                bases.forEach((b, i) => { rec[b] = c[i]; });
                if (af.some(([d, set]) => !set.has(this._valueOf(d, rec)))) return;
                const rvals = p.rows.map(d => this._valueOf(d, rec));
                const rk = rvals.join(SEP);
                if (have.has(rk)) return;
                have.add(rk);
                const row = { key: rk };
                rvals.forEach((v, i) => {
                    row["r" + i] = v;
                    const d = this._desc.get(p.rows[i].id);
                    if (d) row[`r${i}d`] = d.get(v) || "";
                });
                this._rows.push(row);
            });
            this._rows.sort((a, b) => {
                for (let i = 0; i < p.rows.length; i++) {
                    const x = cmpCode(a["r" + i], b["r" + i]);
                    if (x) return x;
                }
                return 0;
            });
        }

        _fetchBulk(dates) {
            return Promise.all(dates.map(d => this._get("FactDataAggregation", {
                $select: this._qSel,
                $filter: d === null ? this._filter : and(this._filter, `Date eq '${q(d)}'`)
            }))).then(sets => [].concat(...sets));
        }

        _fixed(only) {
            return { colIndex: this._colIndex, cols: this._cols, byRow: this._byRow, only };
        }

        _clearVals(rows) {
            const fields = this._leaves.map(c => c.field);
            rows.forEach(row => {
                for (let i = 0; i < fields.length; i++) row[fields[i]] = null;
                row._wait = false;
            });
        }

        async _loadBulk(bulk, token, t0) {
            const recs = await bulk;
            if (token !== this._token) return;
            this._clearVals(this._rows);
            this._buildData(this._p, [recs], this._af, this._fixed(null));
            this._full = true;
            this._loadMs = Date.now() - t0;
            if (this._p.zero && !this._dropZeros()) {
                this._destroyTable();
                this._setStatus("Bu filtrelerle sıfırdan farklı veri yok.");
                return;
            }
            this._applyFilter();
        }

        _dropZeros() {
            const fields = this._leaves.map(c => c.field);
            const live = new Set();
            this._rows = this._rows.filter(r => {
                let any = false;
                for (let i = 0; i < fields.length; i++) if (nonZero(r[fields[i]])) { live.add(fields[i]); any = true; }
                return any;
            });
            if (!this._rows.length) return false;
            if (live.size < fields.length) {
                this._vUsed = new Set(Array.from(this._vUsed).filter(f => live.has(f)));
                this._totCols = this._totCols.filter(t => live.has(t.field));
                if (this._table) this._table.setColumns(this._columns(this._p));
            }
            return true;
        }

        _loadVisible() {
            if (!this._table || this._full || !this._blockOn) return;
            const holder = this._tableEl.querySelector(".tabulator-tableholder");
            const shown = this._shown;
            if (!holder || !shown.length) return;
            const from = Math.max(0, Math.floor(holder.scrollTop / ROW_H) - 1);
            const to = Math.min(shown.length - 1, Math.ceil((holder.scrollTop + holder.clientHeight) / ROW_H));
            for (let b = Math.max(0, Math.floor(from / BLOCK) - 1); b <= Math.floor(to / BLOCK) + 1; b++) this._loadBlock(b);
        }

        async _loadBlock(b) {
            const shown = this._shown;
            const start = b * BLOCK;
            if (start >= shown.length || this._blocks.get(b) === shown) return;
            this._blocks.set(b, shown);
            const vals = Array.from(new Set(shown.slice(start, start + BLOCK).map(r => r.r0))).filter(v => !this._r0State.has(v)).sort(cmpCode);
            if (!vals.length) return;
            vals.forEach(v => this._r0State.set(v, "busy"));
            const token = this._token;
            const d0 = this._p.rows[0].id;
            const real = vals.filter(v => v !== "#");
            const same = real.length && real.every(v => /^\d+$/.test(v) && v.length === real[0].length);
            try {
                const parts = !real.length ? [] : same ? [`${d0} ge '${q(real[0])}' and ${d0} le '${q(real[real.length - 1])}'`]
                    : chunks(real, 40).map(c => orEq(d0, c));
                const [pre, ...sets] = await Promise.all([this._preWild].concat(parts.map(f => this._get("FactDataAggregation", { $select: this._qSel, $filter: and(this._filter, f) }))));
                if (token !== this._token || this._full) return;
                const set = new Set(vals);
                const rows = this._rows.filter(r => set.has(r.r0));
                this._clearVals(rows);
                this._buildData(this._p, [[].concat(...sets).filter(r => r[d0] !== "#"), pre], this._af, this._fixed(new Set(rows.map(r => r.key))));
                vals.forEach(v => this._r0State.set(v, "done"));
                const fields = this._leaves.map(c => c.field);
                const upd = rows.filter(r => this._table.getRow(r.key)).map(r => {
                    const u = { key: r.key, _wait: false };
                    fields.forEach(f => { u[f] = r[f] === undefined ? null : r[f]; });
                    return u;
                });
                if (upd.length) await this._table.updateData(upd);
            } catch (e) {
                vals.forEach(v => { if (this._r0State.get(v) === "busy") this._r0State.delete(v); });
                this._blocks.delete(b);
                if (token === this._token && !(e && e.name === "AbortError")) this._setStatus("Değerler alınamadı: " + errText(e), true);
            }
        }

        _label(dim, v) {
            const d = this._desc.get(dim);
            const desc = d && d.get(v);
            if (!v) return desc || "(boş)";
            if (dim === "Version") return v.replace(/^public[.]/, "");
            return desc ? `${v} - ${desc}` : v;
        }

        _twoCols(dim) {
            return this._desc.has(dim);
        }

        _valueOf(d, r) {
            if (!d.attr) return String(r[d.id] === undefined || r[d.id] === null ? "" : r[d.id]);
            const m = this._attrs.get(d.base);
            const rec = m && m.get(r[d.base]);
            const v = rec && rec[d.attr];
            return v === undefined || v === null ? "" : String(v);
        }

        _buildData(p, valueSets, attrFilters, fixed) {
            const rowIds = p.rows.map(d => d.id);
            const mIds = p.measures.map(m => m.id);
            const af = attrFilters.map(d => [d, new Set(p.filters.get(d.id))]);
            const withTotal = p.cols.length > 0;
            const byRow = fixed ? fixed.byRow : new Map();
            const colIndex = fixed ? fixed.colIndex : new Map();
            const cols = fixed ? fixed.cols : [];
            const only = fixed && fixed.only;
            const vUsed = new Set();
            if (!fixed) this._vUsed = vUsed;
            valueSets.forEach(recs => recs.forEach(r => {
                const nums = mIds.map(m => {
                    const x = r[m];
                    return x === null || x === undefined || x === "" ? null : Number(x);
                });
                if (nums.every(x => x === null)) return;
                for (let k = 0; k < af.length; k++) if (!af[k][1].has(this._valueOf(af[k][0], r))) return;
                const cvals = p.cols.map(d => this._valueOf(d, r));
                const ck = cvals.join(SEP);
                let ci = colIndex.get(ck);
                if (ci === undefined) {
                    if (fixed) return;
                    colIndex.set(ck, ci = cols.length);
                    cols.push({ ci, vals: cvals });
                }
                const rvals = p.rows.map(d => this._valueOf(d, r));
                const rk = rvals.join(SEP);
                let row = byRow.get(rk);
                if (!row) {
                    if (fixed) return;
                    row = { key: rk };
                    rvals.forEach((v, i) => {
                        row["r" + i] = v;
                        const d = this._desc.get(rowIds[i]);
                        if (d) row[`r${i}d`] = d.get(v) || "";
                    });
                    byRow.set(rk, row);
                }
                if (only && !only.has(rk)) return;
                nums.forEach((x, mi) => {
                    if (x === null) return;
                    const f = `v${ci}_${mi}`;
                    row[f] = (row[f] || 0) + x;
                    vUsed.add(f);
                    if (withTotal) row["t_" + mi] = (row["t_" + mi] || 0) + x;
                });
            }));
            if (fixed) return;
            const orders = p.cols.map(d => {
                const fx = p.filters.get(d.id);
                const pos = fx ? new Map(fx.map((v, i) => [v, i])) : null;
                return (a, b) => {
                    if (pos) {
                        const pa = pos.has(a) ? pos.get(a) : 1e9, pb = pos.has(b) ? pos.get(b) : 1e9;
                        if (pa !== pb) return pa - pb;
                    }
                    return cmpCode(a, b);
                };
            });
            cols.sort((a, b) => {
                for (let i = 0; i < orders.length; i++) {
                    const c = orders[i](a.vals[i], b.vals[i]);
                    if (c) return c;
                }
                return 0;
            });
            this._totCols = withTotal ? mIds.map((m, mi) => ({ field: "t_" + mi, mi })) : [];
            const rows = Array.from(byRow.values());
            rows.sort((a, b) => {
                for (let i = 0; i < rowIds.length; i++) {
                    const c = cmpCode(a["r" + i], b["r" + i]);
                    if (c) return c;
                }
                return 0;
            });
            this._rows = rows;
            this._cols = cols;
            this._rowDims = p.rows;
            this._dimIds = new Map();
        }

        _columnDefs(p) {
            const colIds = p.cols.map(d => d.id);
            const ms = p.measures;
            const nc = colIds.length;
            this._leaves = [];
            const grp = () => "pgroup";
            const leaf = (c, mi, title) => {
                const path = c.vals.map((v, i) => this._label(colIds[i], v));
                if (ms.length > 1 || !nc) path.push(ms[mi].label);
                const field = `v${c.ci}_${mi}`;
                this._leaves.push({ field, title: path.join(" / ") });
                return {
                    title, field, headerTooltip: c.vals.concat(ms.length > 1 || !nc ? [ms[mi].id] : []).join(" / "), headerWordWrap: true,
                    width: 105, hozAlign: "right", formatter: numFormatter, accessorClipboard: numCopy
                };
            };
            const used = this._vUsed;
            const slots = colIds.map((_, i) => i);
            if (ms.length > 1) slots.splice(colIds.indexOf("Date") >= 0 ? colIds.indexOf("Date") : nc, 0, "M");
            const build = (list, si, mi) => {
                const slot = slots[si];
                const last = si === slots.length - 1;
                if (slot === "M") {
                    return ms.map((m, k) => {
                        const sub = list.filter(c => used.has(`v${c.ci}_${k}`));
                        if (!sub.length) return null;
                        return last ? leaf(sub[0], k, m.label) : { title: m.label, headerTooltip: m.id, cssClass: grp(sub), columns: build(sub, si + 1, k) };
                    }).filter(Boolean);
                }
                const groups = [];
                list.forEach(c => {
                    const g = groups[groups.length - 1];
                    if (g && g.v === c.vals[slot]) g.list.push(c);
                    else groups.push({ v: c.vals[slot], list: [c] });
                });
                return groups.map(g => {
                    const title = this._label(colIds[slot], g.v);
                    if (last) {
                        const k = mi === undefined ? 0 : mi;
                        return used.has(`v${g.list[0].ci}_${k}`) ? leaf(g.list[0], k, title) : null;
                    }
                    const kids = build(g.list, si + 1, mi);
                    return kids.length ? { title, headerTooltip: g.v, cssClass: grp(g.list), columns: kids } : null;
                }).filter(Boolean);
            };
            const defs = !this._cols.length ? [] : slots.length ? build(this._cols, 0)
                : used.has(`v${this._cols[0].ci}_0`) ? [leaf(this._cols[0], 0, ms[0].label)] : [];
            if (nc && defs.length && this._totCols.length) {
                const tot = this._totCols.map(t => ({ title: ms.length > 1 ? ms[t.mi].label : "Toplam", field: t.field, headerTooltip: "Satır toplamı", headerWordWrap: true, width: 115, hozAlign: "right", formatter: numFormatter, accessorClipboard: numCopy, cssClass: "tot" }));
                this._leaves.unshift(...this._totCols.map(t => ({ field: t.field, title: ms.length > 1 ? "Toplam / " + ms[t.mi].label : "Toplam" })));
                defs.unshift(tot.length > 1 ? { title: "Toplam", cssClass: "pgroup", columns: tot } : tot[0]);
            }
            const firstLeaf = (c) => c.columns ? firstLeaf(c.columns[0]) : c;
            defs.forEach(c => { const l = firstLeaf(c); l.cssClass = l.cssClass ? l.cssClass + " pstart" : "pstart"; });
            return defs;
        }

        _filtered() {
            const tests = [];
            this._rowDims.forEach((d, i) => {
                const m = this._match.get(d.id);
                if (m) tests.push([`r${i}`, m]);
            });
            if (!tests.length) return this._rows;
            return this._rows.filter(r => tests.every(([f, m]) => m(r[f])));
        }

        // Toplam satırı sabit olduğu için tablo seçimine girmez; kendi seçimi ve kopyası (tıkla, sürükle, Shift+tık, Ctrl+C)
        _initTotSel() {
            const cells = () => { const r = this._table && this._table.getRow("TOTAL"); return r ? r.getCells() : []; };
            const indexOf = (e) => {
                const el = e.target.closest && e.target.closest(".tabulator-cell");
                return el && el.closest(".row-total") ? cells().findIndex(c => c.getElement() === el) : -1;
            };
            const paint = () => {
                const s = this._totSel;
                cells().forEach((c, i) => c.getElement().classList.toggle("tot-sel", !!s && i >= Math.min(s[0], s[1]) && i <= Math.max(s[0], s[1])));
            };
            this._tableEl.addEventListener("mousedown", (e) => {
                const i = indexOf(e);
                if (i < 0) {
                    if (this._totSel) { this._totSel = null; paint(); }
                    return;
                }
                e.preventDefault();
                e.stopPropagation();
                this._totSel = e.shiftKey && this._totSel ? [this._totSel[0], i] : [i, i];
                this._totDrag = true;
                paint();
                const h = this._tableEl.querySelector(".tabulator-tableholder");
                if (h) h.focus();
            }, true);
            this._tableEl.addEventListener("mouseover", (e) => {
                if (!this._totDrag || !this._totSel) return;
                const i = indexOf(e);
                if (i < 0) return;
                this._totSel = [this._totSel[0], i];
                paint();
            }, true);
            window.addEventListener("mouseup", () => { this._totDrag = false; });
            this._tableEl.addEventListener("keydown", (e) => {
                if (!this._totSel || e.target.closest("input,textarea,select")) return;
                if (e.key === "Escape") { this._totSel = null; paint(); return; }
                if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "c") return;
                e.preventDefault();
                e.stopPropagation();
                const s = this._totSel;
                const text = cells().slice(Math.min(s[0], s[1]), Math.max(s[0], s[1]) + 1).map(c => { const v = c.getValue(); return typeof v === "number" ? numCopy(v) : textCopy(v); }).join("	");
                const old = () => {
                    const t = document.createElement("textarea");
                    t.value = text;
                    t.style.cssText = "position:fixed;left:-9999px;top:0";
                    document.body.appendChild(t);
                    t.select();
                    document.execCommand("copy");
                    t.remove();
                };
                if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(old);
                else old();
            }, true);
        }

        _totalRow() {
            const shown = this._shown;
            const row = { key: "TOTAL", _total: true };
            this._rowDims.forEach((d, i) => {
                row["r" + i] = "";
                if (this._twoCols(d.id)) row[`r${i}d`] = "";
            });
            row.r0 = "Toplam";
            if (this._twoCols(this._rowDims[0].id)) row.r0d = this._full ? `${nf.format(shown.length)} satır` : "hesaplanıyor…";
            const fields = this._leaves.map(c => c.field);
            fields.forEach(f => { row[f] = null; });
            if (!this._full) return row;
            shown.forEach(r => {
                for (let i = 0; i < fields.length; i++) {
                    const v = r[fields[i]];
                    if (v !== undefined) row[fields[i]] = (row[fields[i]] || 0) + v;
                }
            });
            return row;
        }

        _applyFilter() {
            this._inputs.forEach((input, dim) => input.classList.toggle("on", this._sel.has(dim)));
            if (!this._table) return;
            this._shown = this._filtered();
            this._table.replaceData([this._totalRow()].concat(this._shown)).then(() => this._loadVisible());
            this._updateStatus();
        }

        _columns(p) {
            this._inputs = new Map();
            const columns = [];
            p.rows.forEach((d, i) => {
                columns.push({ title: d.label, field: "r" + i, width: 150, titleFormatter: () => this._buildHeader(i, d) });
                if (this._twoCols(d.id)) columns.push({ title: d.label + " Tanımı", field: `r${i}d`, width: 230, cssClass: "soft" });
            });
            const first = this._twoCols(p.rows[0].id) ? 2 : 1;
            const fz = (this._cfg || {}).freeze || 0;
            columns.forEach((c, k) => { c.frozen = k < (fz > 0 ? fz : first); });
            return columns.concat(this._columnDefs(p));
        }

        _buildTable(p) {
            this._destroyTable();
            const columns = this._columns(p);
            this._shown = this._filtered();
            this._table = new window.Tabulator(this._tableEl, {
                index: "key",
                data: [this._totalRow()].concat(this._shown),
                frozenRows: 1,
                height: "100%",
                rowHeight: 26,
                layout: "fitData",
                columns,
                columnDefaults: { headerSort: false, resizable: "header", accessorClipboard: textCopy },
                selectableRange: 1,
                selectableRangeColumns: true,
                clipboard: "copy",
                clipboardCopyRowRange: "range",
                clipboardCopyStyled: false,
                // Excel HTML sürümünü alıp NaN yapıştırıyordu; sadece düz metin kopyalanır
                clipboardCopyFormatter: (type, out) => type === "html" ? "" : out,
                clipboardCopyConfig: { columnHeaders: false, columnGroups: false, rowHeaders: false, columnCalcs: false },
                placeholder: "Seçime uyan satır yok",
                rowFormatter: (row) => { if (row.getData()._total) row.getElement().classList.add("row-total"); }
            });
            this._table.on("tableBuilt", () => this._loadVisible());
            // hücreye tıklayınca tablo odak alırken sayfa kaymasın
            this._table.on("tableBuilt", () => {
                const h = this._tableEl.querySelector(".tabulator-tableholder");
                if (!h) return;
                const f = h.focus.bind(h);
                h.focus = (o) => f(Object.assign({ preventScroll: true }, o));
            });
            this._table.on("scrollVertical", () => {
                if (this._scrollTimer) return;
                this._scrollTimer = setTimeout(() => { this._scrollTimer = null; this._loadVisible(); }, 100);
            });
        }

        _buildHeader(i, d) {
            const el = document.createElement("div");
            el.innerHTML = `<div></div><div class="kod-f"><input type="text" placeholder="kod, 11*, alt-üst"><button title="Çoklu seçim">⋯</button></div>`;
            el.firstChild.textContent = d.label;
            const box = el.querySelector(".kod-f");
            const input = box.querySelector("input");
            const btn = box.querySelector("button");
            input.value = this._sel.get(d.id) || "";
            input.classList.toggle("on", this._sel.has(d.id));
            this._inputs.set(d.id, input);
            stopEvents(box);
            input.addEventListener("keydown", e => {
                if (e.key === "Enter") this._setSel(d.id, input.value);
                if (e.key === "Escape") { input.value = this._sel.get(d.id) || ""; input.blur(); }
            });
            input.addEventListener("change", () => this._setSel(d.id, input.value));
            btn.addEventListener("click", () => this._openPopup(i, btn));
            return el;
        }

        async exportExcel() {
            if (this._giris && this._cfg && this._cfg.mode === "INPUT") return this._giris.exportExcel();
            if (this._exporting) return;
            if (!this._table || !this._shown.length) {
                this._setStatus("Aktarılacak veri yok.");
                return;
            }
            this._exporting = true;
            const btn = this._xlsBtn;
            btn.disabled = true;
            btn.textContent = "Excel: veri yükleniyor…";
            try {
                const fflate = await import(FFLATE_JS);
                if (!this._full && this._bulkPromise) await this._bulkPromise;
                if (!this._full) throw new Error("değerler henüz yüklenmedi");
                btn.textContent = "Excel hazırlanıyor…";
                await tick();
                const dims = this._rowDims;
                const head = [];
                dims.forEach(d => {
                    head.push(d.label);
                    if (this._twoCols(d.id)) head.push(d.label + " Tanımı");
                });
                const leaves = this._leaves;
                leaves.forEach(c => head.push(c.title));
                const file = xlsxFile(fflate, head.map((_, i) => colName(i)));
                file.head(head);
                const rows = this._shown;
                for (let n = 0; n < rows.length; n++) {
                    const r = rows[n];
                    const cells = [];
                    dims.forEach((d, i) => {
                        cells.push(r["r" + i]);
                        if (this._twoCols(d.id)) cells.push(r[`r${i}d`]);
                    });
                    for (let k = 0; k < leaves.length; k++) {
                        const v = r[leaves[k].field];
                        cells.push(v !== undefined && v !== null ? Math.round(v * 1e6) / 1e6 : null);
                    }
                    file.add(cells);
                }
                const name = `Veri_${new Date().toISOString().slice(0, 10).replace(/-/g, "")}.xlsx`;
                download(new Blob(file.finish(), { type: XLSX_MIME }), name);
                this._setStatus(`Excel: ${nf.format(rows.length)} satır indirildi.`);
            } catch (e) {
                this._setStatus("Excel aktarılamadı: " + errText(e), true);
            } finally {
                this._exporting = false;
                btn.disabled = false;
                btn.textContent = "Excel'e aktar";
            }
        }

        _setStatus(text, isError) {
            this._statusEl.textContent = text;
            this._statusEl.className = isError ? "error" : /…$/.test(text) ? "busy" : "";
        }

        _updateStatus() {
            const n = this._shown.length;
            const all = this._rows.length;
            const secs = this._loadMs ? ` · ${(this._loadMs / 1000).toFixed(1)} sn` : "";
            this._setStatus(`${n === all ? nf.format(all) : `${nf.format(n)} / ${nf.format(all)}`} satır${this._full ? secs : " · değerler yükleniyor…"}`);
        }

        _destroyTable() {
            if (this._table) {
                this._table.destroy();
                this._table = null;
            }
            this._tableEl.innerHTML = "";
        }

        async _get(path, params, pid) {
            const qs = Object.keys(params).filter(k => params[k]).map(k => `${k}=${encodeURIComponent(params[k])}`).join("&");
            let url = `${window.location.origin}/api/v1/dataexport/providers/sac/${encodeURIComponent(pid || this._pid)}/${path}${qs ? "?" + qs : ""}`;
            const out = [];
            let retries = 2;
            while (url) {
                const resp = await fetch(url, { method: "GET", credentials: "include", headers: { Accept: "application/json" }, signal: this._abort && this._abort.signal });
                if (resp.status >= 500 && retries-- > 0) {
                    await new Promise(r => setTimeout(r, 500));
                    continue;
                }
                if (!resp.ok) {
                    const body = await resp.text();
                    throw new Error(`HTTP ${resp.status} ${body.slice(0, 300)}`);
                }
                const data = await resp.json();
                const rows = Array.isArray(data) ? data : (data.value || []);
                for (let i = 0; i < rows.length; i++) out.push(rows[i]);
                url = Array.isArray(data) ? null : (data["@odata.nextLink"] || null);
            }
            return out;
        }

        _initPopup() {
            const $ = (id) => this._root.getElementById(id);
            this._pop = $("pop");
            this._selRowsEl = $("selRows");
            this._searchEl = $("search");
            this._hitsEl = $("hits");
            this._hitInfoEl = $("hitInfo");
            stopEvents(this._pop);
            $("popClose").addEventListener("click", () => this._closePopup());
            $("popCancel").addEventListener("click", () => this._closePopup());
            $("popClear").addEventListener("click", () => { this._selEdit = [{ low: "", high: "" }]; this._rowsChanged(true); });
            $("popOk").addEventListener("click", () => {
                if (this._genTokens && !this._checked.size) {
                    this._hitInfoEl.textContent = "En az bir değer seçin.";
                    return;
                }
                if (!this._genTokens) this._readSelRows();
                const text = this._genTokens ? this._genTokens.join("; ") : this._selEdit.filter(s => s.low).map(tokenText).join("; ");
                this._closePopup();
                this._popCtx.apply(text);
            });
            $("hitAll").addEventListener("click", () => this._checkMatches(true));
            $("hitNone").addEventListener("click", () => this._checkMatches(false));
            this._selRowsEl.addEventListener("input", () => {
                clearTimeout(this._rowsTimer);
                this._rowsTimer = setTimeout(() => this._rowsChanged(false), 200);
            });
            $("addRow").addEventListener("click", () => {
                this._readSelRows();
                this._genTokens = null;
                this._selEdit.push({ low: "", high: "" });
                this._renderSelRows();
                const inputs = this._selRowsEl.querySelectorAll("input");
                if (inputs.length) inputs[inputs.length - 2].focus();
            });
            this._searchEl.addEventListener("input", () => {
                clearTimeout(this._searchTimer);
                this._searchTimer = setTimeout(() => this._search(), 200);
            });
            this._hitsEl.addEventListener("change", (e) => {
                if (e.target.checked) this._checked.add(e.target.value);
                else this._checked.delete(e.target.value);
                this._checksChanged();
            });
            this._pop.addEventListener("keydown", (e) => { if (e.key === "Escape") this._closePopup(); });
        }

        _openPopup(i, btn) {
            const d = this._rowDims[i];
            if (!this._dimIds.has(i)) this._dimIds.set(i, Array.from(new Set(this._rows.map(r => r["r" + i]))).sort(cmpCode));
            const input = this._inputs.get(d.id);
            if (input) input.value = this._sel.get(d.id) || "";
            this._showPopup({ label: d.label, ids: this._dimIds.get(i), text: this._sel.get(d.id) || "", desc: this._desc.get(d.id), apply: (text) => this._setSel(d.id, text) }, btn);
        }

        _renderFBtns(dims, input) {
            const key = JSON.stringify([dims, input, Array.from(this._fSel.entries()).map(([k, s]) => [k, s.text])]);
            if (key === this._fKey) return;
            this._fKey = key;
            this._fSelsEl.innerHTML = "";
            dims.forEach(d => {
                const b = document.createElement("button");
                b.className = "cbtn";
                const s = this._fSel.get(d.id);
                b.textContent = `${d.label}: ${!s ? (input ? "Seçiniz" : "Tümü") : s.vals.length === 1 ? s.first : `${s.vals.length} / ${s.all} seçili`} ▾`;
                b.title = s ? s.text : "";
                b.classList.toggle("on", !!s);
                b.addEventListener("click", () => this._openFPopup(d, b));
                this._fSelsEl.appendChild(b);
            });
        }

        // üyeler anaveriden, anaveri yoksa veriden; ayardaki filtreler listeyi daraltır
        async _fMembers(d) {
            const pid = (this._cfg || {}).model || "";
            const cf = parseFilters((this._cfg || {}).filters);
            const af = Array.from(cf.entries()).filter(([k]) => k.indexOf(d.id + ".") === 0).map(([k, vals]) => orEq(k.slice(d.id.length + 1), vals)).join(" and ");
            const own = cf.get(d.id);
            const key = [pid, d.id, af, (own || []).join(",")].join(SEP);
            if (!this._fIds.has(key)) {
                const rows = d.id === "Date"
                    ? (await this._get("DateMaster", af ? { $select: "DATE", $filter: af } : { $select: "DATE" }, pid)).filter(r => r.DATE).map(r => ({ ID: r.DATE }))
                    : await this._get(`${d.id}Master`, af ? { $select: "ID,Description", $filter: af } : { $select: "ID,Description" }, pid).catch(() => this._get("FactDataAggregation", { $select: d.id }, pid).then(rs => rs.map(r => ({ ID: r[d.id] }))));
                const ids = Array.from(new Set(rows.map(r => r.ID).filter(v => v !== undefined && v !== null && v !== "").map(String))).filter(v => !own || own.indexOf(v) >= 0).sort(cmpCode);
                this._fIds.set(key, { ids, desc: new Map(rows.filter(r => r.Description).map(r => [String(r.ID), r.Description])) });
            }
            return this._fIds.get(key);
        }

        async _openFPopup(d, btn) {
            const text = btn.textContent;
            btn.textContent = `${d.label}: yükleniyor…`;
            let m;
            try {
                m = await this._fMembers(d);
            } catch (e) {
                this._setStatus(`${d.label} değerleri okunamadı: ${errText(e)}`, true);
                btn.title = errText(e);
                return;
            } finally {
                btn.textContent = text;
            }
            const s = this._fSel.get(d.id);
            this._showPopup({ label: d.label, ids: m.ids, text: s ? s.text : "", desc: m.desc, apply: (text) => this._setFSel(d, m.ids, text) }, btn);
        }

        _setFSel(d, ids, text) {
            const v = splitList(text).join("; ");
            const m = matcher(v);
            const on = m ? ids.filter(m) : ids;
            if (m && on.length > 150) { this._setStatus(`${d.label}: en fazla 150 değer seçilebilir (${on.length} seçildi).`, true); return; }
            if (!m || on.length === ids.length) this._fSel.delete(d.id);
            else this._fSel.set(d.id, { text: v, vals: on.length ? on : ["#yok#"], all: ids.length, first: on[0] || "yok" });
            this._scheduleReload();
        }

        _renderColBtns(dims) {
            this._colSelsEl.innerHTML = "";
            dims.forEach(d => {
                const b = document.createElement("button");
                b.className = "cbtn";
                const c = this._colSel.get(d.id);
                b.textContent = `${d.label}: ${!c ? "Tümü" : c.on === 1 ? c.first : `${c.on} / ${c.all} seçili`} ▾`;
                b.title = c ? c.text : "";
                b.classList.toggle("on", !!c);
                b.addEventListener("click", () => this._openColPopup(d, b));
                this._colSelsEl.appendChild(b);
            });
        }

        async _openColPopup(d, btn) {
            const other = Array.from(this._colSel.entries()).filter(([k]) => k !== d.id).map(([, c]) => c.clause).join(" and ");
            const filter = and(this._baseFilter, other);
            const key = d.id + "|" + filter;
            if (this._colAll.has(d.id)) this._colIds.set(key, this._colAll.get(d.id));
            if (!this._colIds.has(key)) {
                const text = btn.textContent;
                btn.textContent = `${d.label}: yükleniyor…`;
                try {
                    const rows = await this._get("FactDataAggregation", { $select: [d.id].concat(this._mIds).join(","), $filter: filter });
                    this._colIds.set(key, Array.from(new Set(rows.map(r => r[d.id]).filter(v => v !== undefined && v !== null))).sort(cmpCode));
                } catch (e) {
                    this._setStatus(`${d.label} değerleri okunamadı: ${errText(e)}`, true);
                    return;
                } finally {
                    btn.textContent = text;
                }
            }
            const ids = this._colIds.get(key);
            const c = this._colSel.get(d.id);
            this._showPopup({ label: d.label, ids, text: c ? c.text : "", desc: this._desc.get(d.base), apply: (text) => this._setColSel(d.id, ids, text) }, btn);
        }

        _setColSel(dim, ids, text) {
            const v = splitList(text).join("; ");
            const m = matcher(v);
            const on = m ? ids.filter(m) : ids;
            if (!m || on.length === ids.length) this._colSel.delete(dim);
            else {
                const off = ids.filter(id => !m(id));
                const clause = !on.length ? `${dim} eq '#yok#'` : on.length <= off.length ? orEq(dim, on) : "(" + off.map(id => `${dim} ne '${q(id)}'`).join(" and ") + ")";
                this._colSel.set(dim, { text: v, clause, on: on.length, all: ids.length, first: on[0] });
            }
            this._scheduleReload();
        }

        _showPopup(ctx, btn) {
            this._popCtx = ctx;
            this._root.getElementById("popTitle").textContent = `${ctx.label} seçimi`;
            this._root.getElementById("popSearchLbl").textContent = `${ctx.label} ara`;
            const wrap = this._root.querySelector(".wrap").getBoundingClientRect();
            this._pop.style.left = Math.max(8, Math.min(btn.getBoundingClientRect().left - wrap.left - 200, wrap.width - 468)) + "px";
            this._selEdit = splitList(ctx.text).map(parseToken);
            if (!this._selEdit.length) this._selEdit.push({ low: "", high: "" });
            this._genTokens = null;
            const m = matcher(ctx.text);
            this._checked = new Set(ctx.ids.filter(id => !m || m(id)));
            this._renderSelRows();
            this._searchEl.value = "";
            this._pop.hidden = false;
            this._search();
            this._searchEl.focus();
        }

        _closePopup() {
            this._pop.hidden = true;
        }

        _rowsChanged(render) {
            if (!render) this._readSelRows();
            this._genTokens = null;
            const m = matcher(this._selEdit.filter(s => s.low).map(tokenText).join("; "));
            this._checked = new Set(this._popCtx.ids.filter(id => !m || m(id)));
            if (render) this._renderSelRows();
            this._renderHits();
        }

        _checksChanged() {
            const all = this._popCtx.ids;
            const on = this._checked;
            const pick = on.size <= all.length - on.size;
            this._genTokens = on.size === all.length ? [] : all.filter(id => on.has(id) === pick).map(id => (pick ? "" : "!") + quoteId(id));
            this._selEdit = this._genTokens.length ? this._genTokens.map(t => ({ low: t, high: "" })) : [{ low: "", high: "" }];
            this._renderSelRows();
            this._renderHits();
        }

        _checkMatches(on) {
            (this._matches || []).forEach(id => { if (on) this._checked.add(id); else this._checked.delete(id); });
            this._checksChanged();
        }

        _readSelRows() {
            if (this._genTokens && this._genTokens.length > SEL_ROWS_MAX) {
                this._selEdit = this._genTokens.map(t => ({ low: t, high: "" }));
                return;
            }
            this._selEdit = Array.from(this._selRowsEl.querySelectorAll(".sel-row")).map(r => {
                const [lo, hi] = r.querySelectorAll("input");
                return { low: lo.value.trim(), high: hi.value.trim() };
            });
        }

        _renderSelRows() {
            this._selRowsEl.innerHTML = "";
            if (this._genTokens && this._genTokens.length > SEL_ROWS_MAX) {
                const all = this._popCtx.ids.length;
                const info = document.createElement("div");
                info.className = "sel-more";
                info.textContent = `Listeden ${nf.format(this._checked.size)} / ${nf.format(all)} değer seçili`;
                this._selRowsEl.appendChild(info);
                return;
            }
            this._selEdit.forEach((s, i) => {
                const row = document.createElement("div");
                row.className = "sel-row";
                row.innerHTML = `<input type="text" placeholder="alt / 11*"> – <input type="text" placeholder="üst (ops.)"><button title="Sil">×</button>`;
                const [lo, hi] = row.querySelectorAll("input");
                lo.value = s.low;
                hi.value = s.high;
                row.querySelector("button").addEventListener("click", () => {
                    this._readSelRows();
                    this._selEdit.splice(i, 1);
                    if (!this._selEdit.length) this._selEdit.push({ low: "", high: "" });
                    this._rowsChanged(true);
                });
                this._selRowsEl.appendChild(row);
            });
        }

        _popLabel(id) {
            const desc = this._popCtx.desc;
            return desc ? desc.get(id) || "" : "";
        }

        _search() {
            const term = this._searchEl.value.trim();
            const all = this._popCtx.ids;
            let hits;
            if (!term) {
                hits = all;
            } else {
                const lower = term.toLocaleLowerCase("tr-TR");
                const m = /[*?]/.test(term) ? matcher(term) : null;
                hits = all.filter(id => m ? m(id) : id.indexOf(term) >= 0 || (id === "" ? BLANK : this._popLabel(id)).toLocaleLowerCase("tr-TR").indexOf(lower) >= 0);
            }
            const more = hits.length > MAX_HITS;
            this._matches = hits;
            this._hits = hits.slice(0, MAX_HITS);
            this._renderHits();
            this._hitInfoEl.textContent = hits.length
                ? `${nf.format(hits.length)} değer${term ? ` / ${nf.format(all.length)}` : ""}${more ? ` (ilk ${MAX_HITS} gösteriliyor; Tümünü seç/kaldır hepsine uygulanır)` : ""}`
                : "Eşleşen değer yok.";
        }

        _renderHits() {
            if (!this._hits) return;
            this._hitsEl.innerHTML = "";
            const frag = document.createDocumentFragment();
            this._hits.forEach(id => {
                const label = document.createElement("label");
                label.innerHTML = `<input type="checkbox"><b></b><span></span>`;
                const cb = label.querySelector("input");
                cb.value = id;
                cb.checked = this._checked.has(id);
                label.querySelector("b").textContent = id === "" ? BLANK : id;
                label.querySelector("span").textContent = this._popLabel(id);
                frag.appendChild(label);
            });
            this._hitsEl.appendChild(frag);
        }
    }

    customElements.define("custom-sac-ayar-pivot", SacAyarPivot);
})();
