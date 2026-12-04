(function () {
    // Figtree: SAC'ye web font olarak eklenmemişse buradan yüklenir
    if (!document.getElementById("sac-figtree")) {
        const l = document.createElement("link");
        l.id = "sac-figtree";
        l.rel = "stylesheet";
        l.href = "https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&display=swap";
        document.head.appendChild(l);
    }
    const template = document.createElement("template");
    template.innerHTML = `
        <style>
            :host { display: block; width: 100%; height: 100%; }
            .wrap { font-family: Figtree, Lato, "72", Arial, sans-serif; height: 100%; box-sizing: border-box; padding: 12px; overflow: auto; letter-spacing: .2px; }
            .title { font-weight: 700; margin: 0 0 8px 0; padding: 0 6px; }
            .search { width: 100%; box-sizing: border-box; margin: 0 0 10px 0; padding: 6px 8px; border: 1px solid #ccc; border-radius: 4px; font-size: 13px; }
            ul { list-style: none; margin: 0; padding: 0; }
            a { text-decoration: none; cursor: pointer; word-break: break-word; }
            .meta { color: #888; font-size: 11px; margin-top: 2px; }
            .state { color: #888; font-size: 13px; padding: 8px 6px; }
            .error { color: #bb0000; font-size: 13px; padding: 8px 0; white-space: pre-wrap; }
            .cols { display: flex; align-items: stretch; }
            .folders { flex: 0 0 44%; max-width: 320px; background: #FAFAFA; }
            .folders li.f { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 14px 16px; border-bottom: 1px solid #EAEAEA; cursor: pointer; }
            .folders li.f .arr { font-size: 10px; }
            .folders li.s { padding-left: 16px !important; }
            .pane { flex: 1 1 auto; min-width: 0; padding: 6px 18px; }
        </style>
        <div class="wrap" id="wrap">
            <h3 class="title" id="title"></h3>
            <input class="search" id="search" type="text" placeholder="Ara…" style="display:none;" />
            <div id="content"><div class="state">Builder panelinden API URL girin.</div></div>
        </div>
    `;

    class StoryList extends HTMLElement {
        constructor() {
            super();
            const shadowRoot = this.attachShadow({ mode: "open" });
            shadowRoot.appendChild(template.content.cloneNode(true));
            this._wrapEl = shadowRoot.getElementById("wrap");
            this._titleEl = shadowRoot.getElementById("title");
            this._searchEl = shadowRoot.getElementById("search");
            this._contentEl = shadowRoot.getElementById("content");
            this._stories = [];
            this._folders = [];
            this._sub = new Map();
            this._active = "";
            this._origin = "";
            this._searchEl.addEventListener("input", () => this.paint());
        }

        async onCustomWidgetAfterUpdate(changedProps) {
            // veri ile ilgili degisiklik -> yeniden cek
            if ("repositoryUrl" in changedProps) {
                this.render();
                return;
            }
            // sadece format degisikligi -> yeniden cizmek yeter (tekrar fetch yok)
            this.applyStyles();
            this.paint();
        }

        refresh() {
            this.render();
        }

        // --- property okuyucular (guvenli defaultlarla) ---
        get _title() { return this.title != null ? this.title : "Story'ler"; }
        get _fontSize() { return num(this.fontSize, 14); }
        get _textColor() { return str(this.textColor, "#616161"); }
        get _fontWeight() { return str(this.fontWeight, "normal"); }
        get _underline() { return bool(this.underline, false); }
        get _transparentBg() { return bool(this.transparentBg, false); }
        get _bg() { return this._transparentBg ? "transparent" : str(this.backgroundColor, "#ffffff"); }
        get _hoverColor() { return str(this.hoverColor, "#ffffff"); }
        get _showBorders() { return bool(this.showBorders, false); }
        get _rowPadding() { return num(this.rowPadding, 6); }
        get _showMeta() { return bool(this.showMeta, false); }
        get _sortBy() { return str(this.sortBy, "none"); }
        get _openInNewTab() { return bool(this.openInNewTab, true); }
        get _showSearch() { return bool(this.showSearch, false); }
        get _titleColor() { return str(this.titleColor, "#111111"); }
        get _titleSize() { return num(this.titleSize, 16); }

        applyStyles() {
            this._wrapEl.style.backgroundColor = this._bg;
            this.style.backgroundColor = this._bg;
            this._titleEl.style.color = this._titleColor;
            this._titleEl.style.fontSize = this._titleSize + "px";
            this._titleEl.textContent = this._title;
            this._titleEl.style.display = this._title ? "block" : "none";
            this._searchEl.style.display = this._showSearch ? "block" : "none";
        }

        async _children(url) {
            const resp = await fetch(url, { method: "GET", credentials: "include", headers: { Accept: "application/json" } });
            if (!resp.ok) throw new Error("HTTP " + resp.status + " " + resp.statusText);
            const data = await resp.json();
            return Array.isArray(data && data.value) ? data.value : [];
        }

        async render() {
            this.applyStyles();
            const url = (this.repositoryUrl || "").trim();
            if (!url) {
                this._contentEl.innerHTML = '<div class="state">Builder panelinden API URL girin.</div>';
                return;
            }
            this._contentEl.innerHTML = '<div class="state">Yükleniyor…</div>';
            const seq = this._seq = (this._seq || 0) + 1;
            try {
                const items = await this._children(url);
                if (seq !== this._seq) return;
                this._stories = items.filter(it => it && it.resourceType === "STORY");
                this._folders = items.filter(it => it && it.resourceType === "FOLDER");
                this._sub = new Map();
                try { this._origin = new URL(url, window.location.href).origin; }
                catch (e) { this._origin = window.location.origin; }
                this._active = "";
                this.paint();
            } catch (e) {
                this._contentEl.innerHTML =
                    '<div class="error">Yüklenemedi:\n' + String(e && e.message ? e.message : e) + "</div>";
            }
        }

        // alt klasör tıklanınca açılır, tekrar tıklanınca kapanır; story'leri ilk açılışta okunur
        _open(id) {
            if (this._active === id) id = "";
            this._active = id;
            if (!id) {
                this._folderEls.forEach((li) => this._markFolder(li, false));
                this._paintPane();
                return;
            }
            if (!this._sub.has(id)) {
                this._sub.set(id, null);
                const seq = this._seq;
                const url = this._origin + "/api/v1/filerepository/Resources?$filter=" + encodeURIComponent("parentFolderResourceId eq '" + id + "'");
                this._children(url)
                    .then(items => items.filter(it => it && it.resourceType === "STORY"), e => String(e && e.message ? e.message : e))
                    .then(res => {
                        if (seq !== this._seq) return;
                        this._sub.set(id, res);
                        if (this._active === id && this._paneEl) this._paintPane();
                    });
            }
            if (this._paneEl && this._paneEl.isConnected) {
                this._folderEls.forEach((li, fid) => this._markFolder(li, fid === id));
                this._paintPane();
            } else this.paint();
        }

        // arama + sıralama
        _prep(list, isFolder) {
            list = list.slice();
            if (this._showSearch && !isFolder) {
                const q = (this._searchEl.value || "").toLowerCase().trim();
                if (q) list = list.filter(s => (s.name || "").toLowerCase().indexOf(q) !== -1);
            }
            const sortBy = this._sortBy;
            if (sortBy === "name") list.sort((a, b) => (a.name || "").localeCompare(b.name || "", "tr"));
            else if (sortBy === "modified" && !isFolder) list.sort((a, b) => new Date(b.modifiedTime || 0) - new Date(a.modifiedTime || 0));
            return list;
        }

        _storyLi(s) {
            const textColor = this._textColor;
            const titleColor = this._titleColor;
            const hoverColor = this._hoverColor;
            const li = document.createElement("li");
            li.className = "s";
            li.style.padding = this._rowPadding + "px 6px";
            li.style.borderBottom = this._showBorders ? "1px solid #eee" : "none";

            const a = document.createElement("a");
            let href = s.openURL || "";
            if (href && !/^https?:\/\//i.test(href)) {
                href = this._origin + (href.charAt(0) === "/" ? "" : "/") + href;
            }
            a.textContent = s.name || s.objectId || s.resourceId || "(adsız)";
            a.href = href;
            if (this._openInNewTab) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
            a.style.color = textColor;
            a.style.fontSize = this._fontSize + "px";
            a.style.fontWeight = this._fontWeight;
            a.style.textDecoration = this._underline ? "underline" : "none";
            li.appendChild(a);
            li.addEventListener("mouseenter", () => { li.style.background = hoverColor; a.style.color = titleColor; });
            li.addEventListener("mouseleave", () => { li.style.background = ""; a.style.color = textColor; });

            if (this._showMeta && (s.modifiedBy || s.modifiedTime)) {
                const meta = document.createElement("div");
                meta.className = "meta";
                const when = s.modifiedTime ? new Date(s.modifiedTime).toLocaleString() : "";
                meta.textContent = (s.modifiedBy ? s.modifiedBy : "") + (when ? " · " + when : "");
                li.appendChild(meta);
            }
            return li;
        }

        _storyUl(list) {
            const ul = document.createElement("ul");
            list.forEach(s => ul.appendChild(this._storyLi(s)));
            return ul;
        }

        _markFolder(li, on) {
            li.classList.toggle("on", on);
            li.style.background = on ? this._bg : "";
            li.style.color = on ? this._titleColor : this._textColor;
        }

        _paintPane() {
            this._paneEl.innerHTML = "";
            if (!this._active) return;
            const res = this._sub.get(this._active);
            if (res === null || res === undefined) this._paneEl.innerHTML = '<div class="state">Yükleniyor…</div>';
            else if (typeof res === "string") {
                const d = document.createElement("div");
                d.className = "error";
                d.textContent = "Yüklenemedi:\n" + res;
                this._paneEl.appendChild(d);
            } else {
                const list = this._prep(res);
                if (!list.length) this._paneEl.innerHTML = '<div class="state">' + (res.length ? "Eşleşen story yok." : "Bu klasörde story yok.") + "</div>";
                else this._paneEl.appendChild(this._storyUl(list));
            }
        }

        // veriyi tekrar cekmeden mevcut listeyi cizer (format/arama/siralama)
        paint() {
            this._paneEl = null;
            if (!this._stories.length && !this._folders.length) {
                this._contentEl.innerHTML = '<div class="state">Bu klasörde story bulunamadı.</div>';
                return;
            }
            const stories = this._prep(this._stories);
            this._contentEl.innerHTML = "";

            // alt klasör yoksa düz liste
            if (!this._folders.length) {
                if (!stories.length) this._contentEl.innerHTML = '<div class="state">Eşleşen story yok.</div>';
                else this._contentEl.appendChild(this._storyUl(stories));
                return;
            }

            // alt klasör varsa: solda klasörler, sağda seçili klasörün story'leri
            const cols = document.createElement("div");
            cols.className = "cols";
            const left = document.createElement("ul");
            left.className = "folders";
            this._folderEls = new Map();
            this._prep(this._folders, true).forEach(f => {
                const li = document.createElement("li");
                li.className = "f";
                li.style.fontSize = this._fontSize + "px";
                const name = document.createElement("span");
                name.textContent = f.name || "(adsız)";
                const arr = document.createElement("span");
                arr.className = "arr";
                arr.textContent = "▶";
                li.appendChild(name);
                li.appendChild(arr);
                this._markFolder(li, f.resourceId === this._active);
                li.addEventListener("click", () => this._open(f.resourceId));
                // üzerine gelince beyaz + koyu; ayrılınca seçili değilse griye döner
                li.addEventListener("mouseenter", () => { li.style.background = this._bg; li.style.color = this._titleColor; });
                li.addEventListener("mouseleave", () => this._markFolder(li, f.resourceId === this._active));
                this._folderEls.set(f.resourceId, li);
                left.appendChild(li);
            });
            // ana klasördeki story'ler klasörlerin altında
            stories.forEach(s => left.appendChild(this._storyLi(s)));
            this._paneEl = document.createElement("div");
            this._paneEl.className = "pane";
            cols.appendChild(left);
            cols.appendChild(this._paneEl);
            this._contentEl.appendChild(cols);
            this._paintPane();
        }
    }

    function num(v, d) { const n = parseFloat(v); return isNaN(n) ? d : n; }
    function str(v, d) { return (v == null || v === "") ? d : String(v); }
    function bool(v, d) { return (v == null) ? d : (v === true || v === "true"); }

    customElements.define("custom-sac-story-list", StoryList);
})();
