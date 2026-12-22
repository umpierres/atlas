(() => {
  const medState = {
    items: [],
    genres: [],
    typeFilter: "",
    statusFilter: "",
    genreFilter: "",
    favOnly: false,
    sortBy: "updated", // updated, rating, title, year
    search: "",
    loaded: false,
    templateCache: null,
  };

  const TYPE_META = {
    serie:   { label: "Série",   plural: "Séries",   unit: "ep" },
    filme:   { label: "Filme",   plural: "Filmes",   unit: "min" },
    anime:   { label: "Anime",   plural: "Animes",   unit: "ep" },
    manga:   { label: "Mangá",   plural: "Mangás",   unit: "cap" },
    hq:      { label: "HQ",      plural: "HQs",      unit: "ed" },
    livro:   { label: "Livro",   plural: "Livros",   unit: "pag" },
    album:   { label: "Álbum",   plural: "Álbuns",   unit: "faixa" },
    musica:  { label: "Música",  plural: "Músicas",  unit: "faixa" },
    jogo:    { label: "Jogo",    plural: "Jogos",    unit: "%" },
    podcast: { label: "Podcast", plural: "Podcasts", unit: "ep" },
    outro:   { label: "Outro",   plural: "Outros",   unit: "un" },
  };

  const STATUS_META = {
    quero:     { label: "Quero ver/ler", cls: "pill-violet", color: "#a78bfa" },
    andamento: { label: "Em andamento",  cls: "pill-sky",    color: "#56b4f5" },
    concluido: { label: "Concluído",     cls: "pill-sage",   color: "#52c9a6" },
    pausado:   { label: "Pausado",       cls: "pill-amber",  color: "#e6b45c" },
    dropado:   { label: "Parei",         cls: "pill-danger", color: "#e46c71" },
    revisitar: { label: "Revisitar",     cls: "pill-rose",   color: "#e37ba0" },
  };

  const $ = (id) => document.getElementById(id);
  const esc = (val) =>
    String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const safeUrl = (url) => {
    const s = String(url || "").trim();
    return /^https?:\/\//i.test(s) ? s : "";
  };

  const fmtDateBR = (iso) => {
    if (!iso) return "";
    const [y, m, d] = iso.slice(0, 10).split("-");
    return `${d}/${m}/${y}`;
  };

  const toast = (msg, type = "info") => {
    if (window.atlasUI?.toast) window.atlasUI.toast(msg, { type });
  };

  const openModal = (id) => $(id)?.classList.remove("hidden");
  const closeModal = (id) => $(id)?.classList.add("hidden");

  async function req(url, options = {}) {
    const cfg = { ...options };
    if (cfg.body && typeof cfg.body !== "string") {
      cfg.headers = { "Content-Type": "application/json", ...(cfg.headers || {}) };
      cfg.body = JSON.stringify(cfg.body);
    }
    const res = await fetch(url, cfg);
    if (!res.ok) {
      let detail = `Erro ${res.status}`;
      try {
        const err = await res.json();
        detail = Array.isArray(err.detail)
          ? err.detail.map((x) => x.msg || JSON.stringify(x)).join(" · ")
          : err.detail || detail;
      } catch (_) {}
      throw new Error(detail);
    }
    if (res.status === 204) return null;
    return res.json();
  }

  // ==================== ESTILOS & ESTRUTURA ====================

  function mountShell() {
    $("med-styles")?.remove();
    const style = document.createElement("style");
    style.id = "med-styles";
    style.textContent = `
      .med-type-bar {
        display: flex;
        gap: 6px;
        overflow-x: auto;
        padding-bottom: 4px;
        -webkit-overflow-scrolling: touch;
      }
      .med-type-chip {
        background: var(--surface);
        border: 1px solid var(--border);
        color: var(--text-soft);
        padding: 6px 11px;
        border-radius: 999px;
        font-size: 0.8rem;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
        transition: all 0.14s ease;
      }
      .med-type-chip:hover { border-color: var(--border-strong); color: var(--text); }
      .med-type-chip.active {
        background: var(--violet-soft);
        border-color: var(--violet);
        color: var(--violet);
        font-weight: 600;
      }
      .med-filters {
        display: grid;
        grid-template-columns: minmax(180px, 1.8fr) repeat(3, minmax(130px, 1fr)) auto;
        gap: 8px;
        align-items: center;
      }
      @media (max-width: 960px) {
        .med-filters { grid-template-columns: 1fr 1fr; }
        .med-filters input[type="text"] { grid-column: 1 / -1; }
      }
      .med-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
        gap: 12px;
      }
      @media (max-width: 640px) {
        .med-grid { grid-template-columns: 1fr; }
      }
      .med-card {
        background: var(--surface-2);
        border: 1px solid var(--border);
        border-left: 3px solid var(--violet);
        border-radius: 11px;
        padding: 13px 14px;
        display: flex;
        flex-direction: column;
        gap: 9px;
        min-width: 0;
      }
      .med-card.is-deleting { opacity: 0.35; pointer-events: none; border-style: dashed; border-color: var(--danger); }
      .med-card-top {
        display: flex;
        gap: 11px;
        align-items: flex-start;
      }
      .med-cover {
        width: 48px;
        height: 68px;
        border-radius: 6px;
        object-fit: cover;
        flex-shrink: 0;
        border: 1px solid var(--border);
        background: var(--surface-3);
      }
      .med-cover-album { height: 48px; width: 48px; }
      .med-title-row {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 6px;
      }
      .med-title {
        font-size: 0.96rem;
        font-weight: 600;
        line-height: 1.25;
        word-break: break-word;
      }
      .med-status-select {
        width: auto;
        padding: 3px 8px;
        font-size: 0.72rem;
        font-weight: 600;
        border-radius: 999px;
        border: 1px solid var(--border-strong);
        background: var(--surface-3);
        cursor: pointer;
      }
      .med-prog-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 0.78rem;
      }
      .med-prog-btns { display: flex; gap: 4px; flex-shrink: 0; }
      .med-notes {
        font-size: 0.79rem;
        color: var(--text-soft);
        white-space: pre-wrap;
        word-break: break-word;
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      .med-footer {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        margin-top: auto;
        padding-top: 6px;
        border-top: 1px solid rgba(255,255,255,0.05);
        flex-wrap: wrap;
      }
    `;
    document.head.appendChild(style);

    const view = $("media-view");
    if (!view) return;

    view.innerHTML = `
      <header class="page-header">
        <div>
          <h1>Mídia &amp; Biblioteca</h1>
          <p class="subtitle">Séries, filmes, animes, mangás, HQs, livros, álbuns, músicas, jogos e podcasts.</p>
        </div>
        <div class="date-switcher">
          <button class="btn-secondary" id="med-open-template-btn" type="button">Ver estrutura</button>
          <button class="btn-secondary" id="med-open-import-btn" type="button">Importar JSON</button>
          <button class="btn-secondary" id="med-export-json-btn" type="button">Exportar JSON</button>
          <button class="btn-secondary" id="med-export-md-btn" type="button">MD</button>
          <button class="btn-primary" id="med-open-new-btn" type="button">+ Novo Item</button>
        </div>
      </header>

      <div class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">Total na Biblioteca</span>
          <strong class="kpi-value" id="med-kpi-total">0</strong>
          <span class="kpi-sub" id="med-kpi-total-sub">0 favorito(s)</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Em Andamento</span>
          <strong class="kpi-value" id="med-kpi-active">0</strong>
          <span class="kpi-sub" id="med-kpi-active-sub">0 pausado(s)</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Quero Ver / Ler</span>
          <strong class="kpi-value" id="med-kpi-want">0</strong>
          <span class="kpi-sub" id="med-kpi-want-sub">0 para revisitar</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Concluídos</span>
          <strong class="kpi-value val-pos" id="med-kpi-done">0</strong>
          <span class="kpi-sub" id="med-kpi-done-sub">0 abandonado(s)</span>
        </div>
      </div>

      <div class="med-type-bar" id="med-type-bar"></div>

      <div class="panel" style="display:flex; flex-direction:column; gap:14px;">
        <div class="med-filters">
          <input type="text" id="med-search" placeholder="Buscar título, autor, artista, gênero, plataforma..." />
          <select id="med-filter-status">
            <option value="">Todos os status</option>
            <option value="andamento">Em andamento</option>
            <option value="quero">Quero ver/ler</option>
            <option value="concluido">Concluído</option>
            <option value="pausado">Pausado</option>
            <option value="dropado">Parei / Abandonei</option>
            <option value="revisitar">Revisitar</option>
          </select>
          <select id="med-filter-genre">
            <option value="">Todos os gêneros</option>
          </select>
          <select id="med-sort">
            <option value="updated">Mais recentes</option>
            <option value="rating">Maior nota</option>
            <option value="title">Título (A–Z)</option>
            <option value="year">Ano de lançamento</option>
          </select>
          <label class="toggle-box" style="white-space:nowrap;">
            <input type="checkbox" id="med-filter-fav" />
            <span>Favoritos ★</span>
          </label>
        </div>

        <div id="med-grid" class="med-grid">
          <p class="muted small">Carregando biblioteca...</p>
        </div>
      </div>
    `;
  }

  function mountModals() {
    $("med-modals-root")?.remove();
    const root = document.createElement("div");
    root.id = "med-modals-root";
    root.innerHTML = `
      <!-- Modal: Novo / Editar Item -->
      <div id="med-item-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:580px;">
          <div class="fin-modal-header">
            <h2 id="med-modal-title">Novo Item</h2>
            <button type="button" class="modal-close-x" data-close-modal="med-item-modal">&times;</button>
          </div>
          <form id="med-item-form" class="form-grid">
            <input type="hidden" id="mi-edit-id" value="" />
            <div>
              <label for="mi-title">Título</label>
              <input type="text" id="mi-title" placeholder="Ex: Título da série, mangá, livro ou álbum" required />
            </div>

            <div class="row-2">
              <div>
                <label for="mi-type">Tipo</label>
                <select id="mi-type">
                  <option value="serie">Série</option>
                  <option value="filme">Filme</option>
                  <option value="anime">Anime</option>
                  <option value="manga">Mangá</option>
                  <option value="hq">HQ / Quadrinho</option>
                  <option value="livro">Livro</option>
                  <option value="album">Álbum</option>
                  <option value="musica">Música</option>
                  <option value="jogo">Jogo</option>
                  <option value="podcast">Podcast</option>
                  <option value="outro">Outro</option>
                </select>
              </div>
              <div>
                <label for="mi-status">Status</label>
                <select id="mi-status">
                  <option value="quero">Quero ver / ler / ouvir</option>
                  <option value="andamento">Em andamento</option>
                  <option value="concluido">Concluído</option>
                  <option value="pausado">Pausado</option>
                  <option value="dropado">Parei / Abandonei</option>
                  <option value="revisitar">Revisitar (rever / reler / reouvir)</option>
                </select>
              </div>
            </div>

            <div class="row-3">
              <div>
                <label for="mi-creator">Autor / Artista / Diretor</label>
                <input type="text" id="mi-creator" placeholder="Opcional" />
              </div>
              <div>
                <label for="mi-year">Ano</label>
                <input type="number" id="mi-year" min="1800" max="2100" placeholder="2024" />
              </div>
              <div>
                <label for="mi-rating">Nota (0–10)</label>
                <input type="number" id="mi-rating" min="0" max="10" step="0.1" placeholder="8.5" />
              </div>
            </div>

            <div class="row-2">
              <div>
                <label for="mi-genre">Gênero(s) (vírgula)</label>
                <input type="text" id="mi-genre" placeholder="Ex: Drama, Sci-Fi" />
              </div>
              <div>
                <label for="mi-platform">Onde ver / ler / ouvir</label>
                <input type="text" id="mi-platform" placeholder="Ex: Netflix, Spotify, Kindle, Físico" />
              </div>
            </div>

            <div class="row-3">
              <div>
                <label for="mi-prog-cur">Progresso atual</label>
                <input type="number" id="mi-prog-cur" min="0" value="0" />
              </div>
              <div>
                <label for="mi-prog-total">Total (opcional)</label>
                <input type="number" id="mi-prog-total" min="1" placeholder="Ex: 12" />
              </div>
              <div>
                <label for="mi-prog-unit">Unidade</label>
                <input type="text" id="mi-prog-unit" list="mi-unit-list" value="ep" />
                <datalist id="mi-unit-list">
                  <option value="ep"></option>
                  <option value="temp"></option>
                  <option value="cap"></option>
                  <option value="vol"></option>
                  <option value="pag"></option>
                  <option value="faixa"></option>
                  <option value="ed"></option>
                  <option value="min"></option>
                  <option value="%"></option>
                </datalist>
              </div>
            </div>

            <div class="row-2">
              <div>
                <label for="mi-started">Início (opcional)</label>
                <input type="date" id="mi-started" />
              </div>
              <div>
                <label for="mi-finished">Conclusão (opcional)</label>
                <input type="date" id="mi-finished" />
              </div>
            </div>

            <div class="row-2">
              <div>
                <label for="mi-link">Link (opcional)</label>
                <input type="url" id="mi-link" placeholder="https://..." />
              </div>
              <div>
                <label for="mi-cover">URL da capa (opcional)</label>
                <input type="url" id="mi-cover" placeholder="https://..." />
              </div>
            </div>

            <div>
              <label for="mi-notes" id="mi-notes-label">Notas / Onde parou / Motivo</label>
              <textarea id="mi-notes" rows="3" placeholder="Comentário, episódio/página em que parou, motivo de abandonar, faixas favoritas..."></textarea>
            </div>

            <label class="toggle-box">
              <input type="checkbox" id="mi-fav" />
              <span>Marcar como favorito ★</span>
            </label>

            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="med-item-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Estrutura esperada -->
      <div id="med-template-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:660px;">
          <div class="fin-modal-header">
            <h2>Estrutura JSON Esperada (Mídia)</h2>
            <button type="button" class="modal-close-x" data-close-modal="med-template-modal">&times;</button>
          </div>
          <div class="form-grid">
            <div id="med-template-fields" class="insight-box" style="font-size:0.8rem;"></div>
            <div>
              <div class="item-top" style="margin-bottom:6px;">
                <label style="margin:0;">Modelo pronto</label>
                <div style="display:flex; gap:6px;">
                  <button type="button" class="btn-chip" id="med-copy-tpl-btn">Copiar JSON</button>
                  <button type="button" class="btn-chip" id="med-download-tpl-btn">Baixar .json</button>
                </div>
              </div>
              <pre id="med-template-json" style="background:#0b0d14; border:1px solid rgba(255,255,255,0.08); border-radius:10px; padding:12px; font-size:0.78rem; overflow:auto; max-height:300px; color:#e2e8f0; white-space:pre;"></pre>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="med-template-modal">Fechar</button>
              <button type="button" class="btn-primary" id="med-go-import-btn">Ir para Importar</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Modal: Importar JSON -->
      <div id="med-import-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:600px;">
          <div class="fin-modal-header">
            <h2>Importar Mídia (JSON)</h2>
            <button type="button" class="modal-close-x" data-close-modal="med-import-modal">&times;</button>
          </div>
          <form id="med-import-form" class="form-grid">
            <div>
              <label for="med-import-file">Arquivo .json (opcional)</label>
              <input type="file" id="med-import-file" accept=".json,application/json" />
            </div>
            <div>
              <div class="item-top" style="margin-bottom:6px;">
                <label for="med-import-text" style="margin:0;">Ou cole o JSON aqui</label>
                <button type="button" class="btn-chip" id="med-import-show-tpl">Ver estrutura</button>
              </div>
              <textarea id="med-import-text" rows="11" style="font-family:monospace; font-size:0.8rem;" placeholder='{ "items": [ { "title": "...", "media_type": "manga", "status": "quero" } ] }' required></textarea>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="med-import-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Importar Agora</button>
            </div>
          </form>
        </div>
      </div>
    `;
    document.body.appendChild(root);
  }

  // ==================== DADOS & RENDERIZAÇÃO ====================

  function computeLocalMeta() {
    const genres = new Set();
    medState.items.forEach((i) => {
      if (i.genre) {
        i.genre.split(",").forEach((g) => {
          const t = g.trim();
          if (t) genres.add(t);
        });
      }
    });
    medState.genres = Array.from(genres).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }

  function upsertItemLocal(saved) {
    const idx = medState.items.findIndex((x) => x.id === saved.id);
    if (idx >= 0) medState.items[idx] = saved;
    else medState.items.unshift(saved);
    computeLocalMeta();
    renderAll();
  }

  async function loadMedia() {
    try {
      const summary = await req("/api/media/summary");
      medState.items = summary.items || [];
      medState.genres = summary.genres || [];
      renderAll();
    } catch (err) {
      toast(`Mídia: ${err.message}`, "danger");
      const grid = $("med-grid");
      if (grid) grid.innerHTML = `<p class="muted small">Erro ao carregar biblioteca: ${esc(err.message)}</p>`;
    }
  }

  function renderAll() {
    renderKpis();
    renderTypeBar();
    renderGenreSelect();
    renderGrid();
  }

  function renderKpis() {
    const items = medState.items;
    const byStatus = { quero: 0, andamento: 0, concluido: 0, pausado: 0, dropado: 0, revisitar: 0 };
    let favs = 0;
    const ratings = [];

    items.forEach((i) => {
      byStatus[i.status] = (byStatus[i.status] || 0) + 1;
      if (i.is_favorite) favs += 1;
      if (i.rating !== null && i.rating !== undefined) ratings.push(Number(i.rating));
    });

    const avg = ratings.length ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1) : null;

    $("med-kpi-total").textContent = String(items.length);
    $("med-kpi-total-sub").textContent = `${favs} favorito(s)${avg ? ` · Média: ${avg}/10` : ""}`;

    $("med-kpi-active").textContent = String(byStatus.andamento);
    $("med-kpi-active-sub").textContent = `${byStatus.pausado} pausado(s)`;

    $("med-kpi-want").textContent = String(byStatus.quero);
    $("med-kpi-want-sub").textContent = `${byStatus.revisitar} para revisitar`;

    $("med-kpi-done").textContent = String(byStatus.concluido);
    $("med-kpi-done-sub").textContent = `${byStatus.dropado} abandonado(s)`;
  }

  function renderTypeBar() {
    const bar = $("med-type-bar");
    if (!bar) return;

    const counts = {};
    medState.items.forEach((i) => {
      counts[i.media_type] = (counts[i.media_type] || 0) + 1;
    });

    const chips = [
      `<button type="button" class="med-type-chip ${medState.typeFilter === "" ? "active" : ""}" data-med-type="">Todos (${medState.items.length})</button>`,
    ];

    Object.entries(TYPE_META).forEach(([key, meta]) => {
      const n = counts[key] || 0;
      if (n > 0 || medState.typeFilter === key) {
        chips.push(
          `<button type="button" class="med-type-chip ${medState.typeFilter === key ? "active" : ""}" data-med-type="${key}">${meta.plural} (${n})</button>`
        );
      }
    });

    bar.innerHTML = chips.join("");
  }

  function renderGenreSelect() {
    const sel = $("med-filter-genre");
    if (!sel) return;
    const prev = medState.genreFilter;
    sel.innerHTML =
      `<option value="">Todos os gêneros</option>` +
      medState.genres.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join("");
    sel.value = medState.genres.includes(prev) ? prev : "";
    medState.genreFilter = sel.value;
  }

  function getFilteredItems() {
    const q = medState.search.trim().toLowerCase();
    const list = medState.items.filter((i) => {
      if (medState.typeFilter && i.media_type !== medState.typeFilter) return false;
      if (medState.statusFilter && i.status !== medState.statusFilter) return false;
      if (medState.favOnly && !i.is_favorite) return false;
      if (medState.genreFilter) {
        const gs = (i.genre || "").split(",").map((x) => x.trim().toLowerCase());
        if (!gs.includes(medState.genreFilter.toLowerCase())) return false;
      }
      if (q) {
        const hay = `${i.title} ${i.creator || ""} ${i.genre || ""} ${i.platform || ""} ${i.notes || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (medState.sortBy === "title") {
        return a.title.localeCompare(b.title, "pt-BR");
      }
      if (medState.sortBy === "rating") {
        return (b.rating ?? -1) - (a.rating ?? -1) || a.title.localeCompare(b.title, "pt-BR");
      }
      if (medState.sortBy === "year") {
        return (b.release_year ?? 0) - (a.release_year ?? 0) || a.title.localeCompare(b.title, "pt-BR");
      }
      if (Boolean(b.is_favorite) !== Boolean(a.is_favorite)) {
        return b.is_favorite ? 1 : -1;
      }
      return String(b.updated_at || "").localeCompare(String(a.updated_at || ""));
    });

    return list;
  }

  function renderGrid() {
    const grid = $("med-grid");
    if (!grid) return;

    const list = getFilteredItems();
    if (!list.length) {
      grid.innerHTML = `<p class="muted small">${
        medState.items.length
          ? "Nenhum item encontrado para os filtros aplicados."
          : "Biblioteca vazia. Clique em <strong>+ Novo Item</strong> ou <strong>Importar JSON</strong>."
      }</p>`;
      return;
    }

    grid.innerHTML = list
      .map((i) => {
        const tMeta = TYPE_META[i.media_type] || TYPE_META.outro;
        const sMeta = STATUS_META[i.status] || STATUS_META.quero;
        const cover = safeUrl(i.cover_url);
        const link = safeUrl(i.link);
        const isSquare = i.media_type === "album" || i.media_type === "musica";
        const pct = i.progress_total ? Math.min(100, Math.round(((i.progress_current || 0) / i.progress_total) * 100)) : 0;

        const metaLine = [i.creator, i.release_year, i.platform].filter(Boolean).map(esc).join(" · ");
        const progText = i.progress_total
          ? `${i.progress_current || 0} / ${i.progress_total} ${esc(i.progress_unit)} (${pct}%)`
          : `${i.progress_current || 0} ${esc(i.progress_unit)}`;

        const dateTag = i.finished_date
          ? `Concluído em ${fmtDateBR(i.finished_date)}`
          : i.started_date
          ? `Início: ${fmtDateBR(i.started_date)}`
          : "";

        const statusOpts = Object.entries(STATUS_META)
          .map(([k, m]) => `<option value="${k}" ${i.status === k ? "selected" : ""}>${m.label}</option>`)
          .join("");

        return `
          <div class="med-card" data-med-card="${i.id}" style="border-left-color:${sMeta.color};">
            <div class="med-card-top">
              ${
                cover
                  ? `<img src="${esc(cover)}" alt="" class="med-cover ${isSquare ? "med-cover-album" : ""}" loading="lazy" onerror="this.style.display='none'" />`
                  : ""
              }
              <div style="flex:1; min-width:0;">
                <div class="med-title-row">
                  <span class="med-title">${esc(i.title)}</span>
                  <button type="button" class="star-btn ${i.is_favorite ? "is-fav" : ""}" data-med-fav="${i.id}" data-cur="${i.is_favorite ? "1" : "0"}" title="Favoritar" style="width:26px; height:26px;">
                    ${i.is_favorite ? "★" : "☆"}
                  </button>
                </div>
                ${metaLine ? `<div class="muted small" style="margin-top:2px;">${metaLine}</div>` : ""}
                <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center; margin-top:6px;">
                  <span class="pill pill-neutral">${esc(tMeta.label)}</span>
                  ${i.rating !== null && i.rating !== undefined ? `<span class="pill pill-amber">★ ${Number(i.rating).toFixed(1).replace(/\.0$/, "")}</span>` : ""}
                  <select class="med-status-select" data-med-status="${i.id}" style="color:${sMeta.color}; border-color:${sMeta.color}66;" title="Alterar status">
                    ${statusOpts}
                  </select>
                </div>
              </div>
            </div>

            ${
              i.genre
                ? `<div style="display:flex; gap:4px; flex-wrap:wrap;">${i.genre
                    .split(",")
                    .map((g) => g.trim())
                    .filter(Boolean)
                    .map((g) => `<span class="pill pill-neutral" style="font-size:0.67rem;">${esc(g)}</span>`)
                    .join("")}</div>`
                : ""
            }

            <div>
              <div class="med-prog-row">
                <span class="muted">${progText}</span>
                <div class="med-prog-btns">
                  <button type="button" class="btn-chip" data-med-prog="${i.id}" data-delta="-1" title="Diminuir progresso">-1</button>
                  <button type="button" class="btn-chip" data-med-prog="${i.id}" data-delta="1" title="Avançar progresso">+1</button>
                </div>
              </div>
              ${i.progress_total ? `<div class="progress-track" style="margin-top:4px;"><div class="progress-fill" style="width:${pct}%; background:${sMeta.color};"></div></div>` : ""}
            </div>

            ${i.notes ? `<div class="med-notes">${esc(i.notes)}</div>` : ""}

            <div class="med-footer">
              <span class="muted" style="font-size:0.71rem;">${esc(dateTag)}</span>
              <div style="display:flex; gap:5px; align-items:center;">
                ${link ? `<a href="${esc(link)}" target="_blank" rel="noopener" class="btn-chip" style="text-decoration:none;">Abrir ↗</a>` : ""}
                <button type="button" class="btn-chip" data-med-edit="${i.id}">Editar</button>
                <button type="button" class="btn-delete" data-med-del="${i.id}">Excluir</button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  // ==================== MODAIS ====================

  function updateNotesLabel() {
    const st = $("mi-status")?.value;
    const lbl = $("mi-notes-label");
    if (!lbl) return;
    if (st === "dropado") lbl.textContent = "Motivo de ter parado / onde parou";
    else if (st === "pausado") lbl.textContent = "Onde parou / lembrete para retomar";
    else if (st === "concluido") lbl.textContent = "Opinião / destaques / resenha curta";
    else lbl.textContent = "Notas / indicação / observações";
  }

  function openItemModal(item = null) {
    $("med-item-form")?.reset();
    $("mi-edit-id").value = item ? String(item.id) : "";
    $("med-modal-title").textContent = item ? `Editar · ${item.title}` : "Novo Item na Biblioteca";

    if (item) {
      $("mi-title").value = item.title || "";
      $("mi-type").value = item.media_type || "serie";
      $("mi-status").value = item.status || "quero";
      $("mi-creator").value = item.creator || "";
      $("mi-year").value = item.release_year ?? "";
      $("mi-rating").value = item.rating ?? "";
      $("mi-genre").value = item.genre || "";
      $("mi-platform").value = item.platform || "";
      $("mi-prog-cur").value = item.progress_current ?? 0;
      $("mi-prog-total").value = item.progress_total ?? "";
      $("mi-prog-unit").value = item.progress_unit || TYPE_META[item.media_type]?.unit || "un";
      $("mi-started").value = item.started_date || "";
      $("mi-finished").value = item.finished_date || "";
      $("mi-link").value = item.link || "";
      $("mi-cover").value = item.cover_url || "";
      $("mi-notes").value = item.notes || "";
      $("mi-fav").checked = Boolean(item.is_favorite);
    } else {
      const defType = medState.typeFilter || "serie";
      $("mi-type").value = defType;
      $("mi-status").value = medState.statusFilter || "quero";
      $("mi-prog-cur").value = 0;
      $("mi-prog-unit").value = TYPE_META[defType]?.unit || "ep";
    }

    updateNotesLabel();
    openModal("med-item-modal");
    setTimeout(() => $("mi-title")?.focus(), 40);
  }

  async function openTemplateModal() {
    try {
      if (!medState.templateCache) {
        medState.templateCache = await req("/api/media/template");
      }
      const { fields, example } = medState.templateCache;
      $("med-template-fields").innerHTML = Object.entries(fields)
        .map(([k, v]) => {
          const valStr = Array.isArray(v) ? v.map((x) => `<code>${esc(x)}</code>`).join(" · ") : esc(v);
          return `<div style="margin-bottom:4px;"><strong>${esc(k)}:</strong> ${valStr}</div>`;
        })
        .join("");
      $("med-template-json").textContent = JSON.stringify(example, null, 2);
      openModal("med-template-modal");
    } catch (err) {
      toast(err.message, "danger");
    }
  }

  function openImportModal() {
    $("med-import-form")?.reset();
    openModal("med-import-modal");
    setTimeout(() => $("med-import-text")?.focus(), 40);
  }

  // ==================== EVENTOS ====================

  function bindEvents() {
    $("med-open-new-btn")?.addEventListener("click", () => openItemModal(null));
    $("med-open-template-btn")?.addEventListener("click", openTemplateModal);
    $("med-open-import-btn")?.addEventListener("click", openImportModal);
    $("med-export-json-btn")?.addEventListener("click", () => {
      window.location.href = "/api/media/export?fmt=json";
    });
    $("med-export-md-btn")?.addEventListener("click", () => {
      window.location.href = "/api/media/export?fmt=md";
    });

    $("med-search")?.addEventListener("input", (e) => {
      medState.search = e.target.value;
      renderGrid();
    });
    $("med-filter-status")?.addEventListener("change", (e) => {
      medState.statusFilter = e.target.value;
      renderGrid();
    });
    $("med-filter-genre")?.addEventListener("change", (e) => {
      medState.genreFilter = e.target.value;
      renderGrid();
    });
    $("med-sort")?.addEventListener("change", (e) => {
      medState.sortBy = e.target.value;
      renderGrid();
    });
    $("med-filter-fav")?.addEventListener("change", (e) => {
      medState.favOnly = e.target.checked;
      renderGrid();
    });

    $("mi-type")?.addEventListener("change", (e) => {
      if (!$("mi-edit-id").value) {
        $("mi-prog-unit").value = TYPE_META[e.target.value]?.unit || "un";
      }
    });
    $("mi-status")?.addEventListener("change", updateNotesLabel);

    $("med-copy-tpl-btn")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText($("med-template-json")?.textContent || "");
        toast("Modelo JSON copiado.", "success");
      } catch (_) {
        toast("Selecione e copie o JSON manualmente.", "warning");
      }
    });
    $("med-download-tpl-btn")?.addEventListener("click", () => {
      const blob = new Blob([$("med-template-json")?.textContent || "{}"], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "modelo_midia_atlas.json";
      a.click();
      URL.revokeObjectURL(url);
    });
    $("med-go-import-btn")?.addEventListener("click", () => {
      closeModal("med-template-modal");
      openImportModal();
    });
    $("med-import-show-tpl")?.addEventListener("click", () => {
      closeModal("med-import-modal");
      openTemplateModal();
    });
    $("med-import-file")?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        $("med-import-text").value = String(reader.result || "");
      };
      reader.readAsText(file, "utf-8");
    });

    // Submit: Criar / Editar
    $("med-item-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const editId = $("mi-edit-id").value;
      const yearVal = $("mi-year").value;
      const ratingVal = $("mi-rating").value;
      const progTotalVal = $("mi-prog-total").value;

      const payload = {
        title: $("mi-title").value.trim(),
        media_type: $("mi-type").value,
        status: $("mi-status").value,
        creator: $("mi-creator").value.trim() || null,
        release_year: yearVal ? Number(yearVal) : null,
        rating: ratingVal !== "" ? Number(ratingVal) : null,
        genre: $("mi-genre").value.trim() || null,
        platform: $("mi-platform").value.trim() || null,
        progress_current: Number($("mi-prog-cur").value || 0),
        progress_total: progTotalVal ? Number(progTotalVal) : null,
        progress_unit: $("mi-prog-unit").value.trim() || TYPE_META[$("mi-type").value]?.unit || "un",
        started_date: $("mi-started").value || null,
        finished_date: $("mi-finished").value || null,
        link: $("mi-link").value.trim() || null,
        cover_url: $("mi-cover").value.trim() || null,
        notes: $("mi-notes").value.trim() || null,
        is_favorite: $("mi-fav").checked,
      };

      try {
        const saved = editId
          ? await req(`/api/media/${editId}`, { method: "PATCH", body: payload })
          : await req("/api/media", { method: "POST", body: payload });
        closeModal("med-item-modal");
        upsertItemLocal(saved);
        toast(editId ? "Item atualizado." : "Item adicionado.", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submit: Importar JSON
    $("med-import-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      let parsed;
      try {
        parsed = JSON.parse($("med-import-text").value.trim());
      } catch (err) {
        toast(`JSON inválido: ${err.message}`, "danger");
        return;
      }
      try {
        const res = await req("/api/media/import", {
          method: "POST",
          body: { data: parsed },
        });
        closeModal("med-import-modal");
        await loadMedia();
        toast(`Importação concluída: +${res.added} adicionado(s), ${res.skipped} ignorado(s).`, "success");
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Alteração rápida de status no card
    $("media-view")?.addEventListener("change", async (e) => {
      const sel = e.target.closest("[data-med-status]");
      if (!sel) return;
      const id = sel.dataset.medStatus;
      try {
        const saved = await req(`/api/media/${id}`, {
          method: "PATCH",
          body: { status: sel.value },
        });
        upsertItemLocal(saved);
        toast(`Status: ${STATUS_META[saved.status]?.label || saved.status}.`, "success");
      } catch (err) {
        toast(err.message, "danger");
        renderGrid();
      }
    });

    // Cliques delegados
    $("media-view")?.addEventListener("click", async (e) => {
      const typeChip = e.target.closest("[data-med-type]");
      if (typeChip) {
        medState.typeFilter = typeChip.dataset.medType;
        renderTypeBar();
        renderGrid();
        return;
      }

      const favBtn = e.target.closest("[data-med-fav]");
      if (favBtn) {
        const id = favBtn.dataset.medFav;
        const nextFav = favBtn.dataset.cur !== "1";
        try {
          const saved = await req(`/api/media/${id}`, {
            method: "PATCH",
            body: { is_favorite: nextFav },
          });
          upsertItemLocal(saved);
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }

      const progBtn = e.target.closest("[data-med-prog]");
      if (progBtn) {
        const id = progBtn.dataset.medProg;
        const delta = Number(progBtn.dataset.delta);
        try {
          const saved = await req(`/api/media/${id}/progress`, {
            method: "POST",
            body: { delta },
          });
          upsertItemLocal(saved);
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }

      const editBtn = e.target.closest("[data-med-edit]");
      if (editBtn) {
        const item = medState.items.find((x) => String(x.id) === editBtn.dataset.medEdit);
        if (item) openItemModal(item);
        return;
      }

      const delBtn = e.target.closest("[data-med-del]");
      if (delBtn) {
        const id = Number(delBtn.dataset.medDel);
        const cardEl = delBtn.closest(".med-card");
        window.atlasUI.deleteWithUndo({
          label: "Excluindo item...",
          cardEl,
          onCommit: async () => {
            await req(`/api/media/${id}`, { method: "DELETE" });
            medState.items = medState.items.filter((x) => x.id !== id);
            computeLocalMeta();
            renderAll();
          },
        });
      }
    });
  }

  function init() {
    mountShell();
    mountModals();
    bindEvents();

    const maybeLoad = () => {
      if (!medState.loaded) {
        medState.loaded = true;
        loadMedia();
      }
    };

    window.addEventListener("atlas:view-changed", (e) => {
      if (e.detail?.viewId === "media-view") maybeLoad();
    });

    if ($("media-view")?.classList.contains("active")) maybeLoad();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
