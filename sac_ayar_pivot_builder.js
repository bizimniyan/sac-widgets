(function () {
    const FIELDS = [
        { id: "ayarModel", label: "Ayar modeli ProviderID (ayar boyutunun bulunduğu model)", rows: 1 },
        { id: "ayarBoyut", label: "Ayar boyutu ID", hint: "ZSTORYFILTER", rows: 1 },
        { id: "storyAdi", label: "Story adı (boşsa script: setKonum)", rows: 1 },
        { id: "sayfa", label: "Sayfa (boşsa script: setKonum)", hint: "Page_2", rows: 1 }
    ].concat(Array.from({ length: 20 }, (_, i) => ({ id: "seldim" + (i + 1), label: "seldim" + (i + 1) + (i ? "" : " (InputControl'deki 1. boyutun değerleri, virgülle; boş kalabilir; script: setSelDim)"), rows: 1 })));

    const template = document.createElement("template");
    template.innerHTML = `
        <style>
            .form { font: 13px Arial, sans-serif; padding: 8px; }
            .form label { display: block; margin: 8px 0 3px; font-weight: bold; }
            .form textarea { width: 100%; box-sizing: border-box; padding: 5px; font: 12px Arial, sans-serif; resize: vertical; }
            .form button { margin-top: 10px; padding: 6px 14px; }
        </style>
        <div class="form">
            ${FIELDS.map(f => `<label for="${f.id}">${f.label}</label><textarea id="${f.id}" rows="${f.rows}" placeholder="${f.hint || ""}"></textarea>`).join("")}
            <button id="apply">Uygula</button>
        </div>`;

    class SacAyarPivotBuilder extends HTMLElement {
        constructor() {
            super();
            this._shadowRoot = this.attachShadow({ mode: "open" });
            this._shadowRoot.appendChild(template.content.cloneNode(true));
            this._shadowRoot.getElementById("apply").addEventListener("click", () => {
                const properties = {};
                FIELDS.forEach(f => { properties[f.id] = this._shadowRoot.getElementById(f.id).value.trim(); });
                this.dispatchEvent(new CustomEvent("propertiesChanged", { detail: { properties } }));
            });
        }

        onCustomWidgetAfterUpdate(changedProps) {
            FIELDS.forEach(f => {
                if (f.id in changedProps) {
                    this._shadowRoot.getElementById(f.id).value = changedProps[f.id] === undefined ? "" : changedProps[f.id];
                }
            });
        }
    }

    customElements.define("custom-sac-ayar-pivot-builder", SacAyarPivotBuilder);
})();
