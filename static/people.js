(() => {
  const SUBCATEGORY_PRESETS = {
    "Comidas": ["Doces", "Salgados", "Bebidas", "Lanches / Fast Food", "Restaurantes", "Frutas / Ingredientes"],
    "Música": ["Músicas", "Artistas / Bandas", "Gêneros", "Álbuns", "Playlists / Shows"],
    "Livros": ["Títulos", "Autores", "Gêneros", "Mangás / HQs"],
    "Filmes & Séries": ["Filmes", "Séries", "Animes / Doramas", "Gêneros", "Atores / Diretores"],
    "Jogos": ["Jogos", "Gêneros", "Plataformas"],
    "Estilo & Beleza": ["Perfumes", "Roupas / Estilo", "Marcas", "Acessórios", "Cabelo / Skincare"],
    "Lugares & Rolês": ["Lugares favoritos", "Rolês / Programas", "Viagens dos sonhos", "Cafés / Bares"],
    "Hobbies & Assuntos": ["Hobbies", "Esportes / Times", "Assuntos favoritos", "Pets / Animais"],
    "Outro": ["Geral"],
  };

  const SENTIMENT_META = {
    love:     { label: "Ama",          cls: "pill-rose",   group: "pos", order: 0 },
    like:     { label: "Gosta",        cls: "pill-sage",   group: "pos", order: 1 },
    wishlist: { label: "Quer conhecer", cls: "pill-sky",   group: "wish", order: 2 },
    dislike:  { label: "Não gosta",    cls: "pill-amber",  group: "neg", order: 3 },
    hate:     { label: "Odeia",        cls: "pill-danger", group: "neg", order: 4 },
  };

  const pplState = {
    summary: null,
    selectedId: null,
    prefCatFilter: "",
    prefSentFilter: "",
  };

  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const fmtMoney = (v) => brl.format(Number(v || 0));

  function fmtDateBR(iso) {
    if (!iso) return "—";
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  }

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function initials(name) {
    return (name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || "")
      .join("");
  }

  function cleanPhone(phone) {
    const digits = String(phone || "").replace(/\D/g, "");
    if (!digits) return "";
    return digits.length <= 11 ? `55${digits}` : digits;
  }

  function toast(msg, type = "info") {
    window.atlasUI.toast(msg, { type });
  }

  const openModal = (id) => document.getElementById(id)?.classList.remove("hidden");
  const closeModal = (id) => document.getElementById(id)?.classList.add("hidden");

  function notifyGlobal() {
    window.dispatchEvent(new CustomEvent("atlas:data-changed"));
  }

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
        detail = err.detail || detail;
      } catch (_) {}
      throw new Error(detail);
    }
    if (res.status === 204) return null;
    return res.json();
  }

  function getSelectedPerson() {
    return pplState.summary?.people?.find((p) => p.id === pplState.selectedId) || null;
  }

  // ==================== CARREGAMENTO ====================

  async function loadPeople() {
    const params = new URLSearchParams();
    const q = document.getElementById("ppl-search")?.value?.trim();
    const rel = document.getElementById("ppl-filter-rel")?.value;
    const fav = document.getElementById("ppl-filter-fav")?.checked;

    if (q) params.set("search", q);
    if (rel) params.set("relationship_type", rel);
    if (fav) params.set("favorites_only", "true");

    try {
      const summary = await req(`/api/people/summary?${params.toString()}`);
      pplState.summary = summary;

      if (!pplState.selectedId || !summary.people.some((p) => p.id === pplState.selectedId)) {
        pplState.selectedId = summary.people[0]?.id || null;
        pplState.prefCatFilter = "";
        pplState.prefSentFilter = "";
      }

      renderPeople();
    } catch (err) {
      toast(`Pessoas: ${err.message}`, "danger");
    }
  }

  // ==================== RENDERIZAÇÃO ====================

  function renderPeople() {
    const s = pplState.summary;
    if (!s) return;

    document.getElementById("ppl-kpi-total").textContent = String(s.total_people);
    document.getElementById("ppl-kpi-favs").textContent = `${s.favorites_count} favorito(s)`;

    const nextEv = s.upcoming_events[0];
    if (nextEv) {
      document.getElementById("ppl-kpi-next").textContent =
        nextEv.days_until === 0 ? "Hoje!" : `Em ${nextEv.days_until} dia(s)`;
      document.getElementById("ppl-kpi-next-sub").textContent =
        `${nextEv.title} (${fmtDateBR(nextEv.next_date)})`;
    } else {
      document.getElementById("ppl-kpi-next").textContent = "—";
      document.getElementById("ppl-kpi-next-sub").textContent = "Cadastre aniversários nas fichas";
    }

    const totalIdeas = s.people.reduce(
      (acc, p) => acc + (p.gift_ideas || []).filter((g) => g.status === "idea").length,
      0
    );
    document.getElementById("ppl-kpi-gifts").textContent = String(totalIdeas);
    document.getElementById("ppl-kpi-gifts-sub").textContent =
      totalIdeas ? "Ideias pendentes de compra" : "Nenhuma ideia cadastrada";

    renderList(s.people);
    renderDetail(getSelectedPerson());
  }

  function renderList(people) {
    const el = document.getElementById("ppl-list");
    if (!people.length) {
      el.innerHTML = `<p class="muted small">Nenhuma pessoa encontrada.</p>`;
      return;
    }

    el.innerHTML = people
      .map((p) => {
        const bdayBadge =
          p.days_until_birthday !== null && p.days_until_birthday <= 30
            ? `<span class="pill pill-rose">${p.days_until_birthday === 0 ? "Hoje!" : `${p.days_until_birthday}d`}</span>`
            : "";

        return `
          <div class="person-row ${p.id === pplState.selectedId ? "selected" : ""}" data-select-person="${p.id}">
            <div style="display:flex; align-items:center; gap:10px; min-width:0;">
              <div class="person-avatar">${esc(initials(p.name))}</div>
              <div style="min-width:0;">
                <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                  <strong>${esc(p.nickname || p.name)}</strong>
                  ${bdayBadge}
                </div>
                <div class="muted small">${esc(p.relationship_type)}${p.nickname ? ` · ${esc(p.name)}` : ""}</div>
              </div>
            </div>
            <button type="button" class="star-btn ${p.is_favorite ? "is-fav" : ""}" data-toggle-fav="${p.id}" data-current-fav="${p.is_favorite ? "1" : "0"}" title="Favoritar">
              ${p.is_favorite ? "★" : "☆"}
            </button>
          </div>
        `;
      })
      .join("");
  }

  function renderMeasurementGroup(label, pairs) {
    const filled = pairs.filter(([, val]) => val && String(val).trim() !== "");
    if (!filled.length) return "";
    return `
      <div>
        <div class="measure-group-label">${esc(label)}</div>
        <div class="sizes-grid">
          ${filled
            .map(([k, v]) => `<div class="size-tile"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`)
            .join("")}
        </div>
      </div>
    `;
  }

  function renderPreferencesSection(p) {
    const allPrefs = p.preferences || [];
    const usedCategories = Array.from(new Set(allPrefs.map((x) => x.category)));

    const filtered = allPrefs.filter((item) => {
      if (pplState.prefCatFilter && item.category !== pplState.prefCatFilter) return false;
      if (pplState.prefSentFilter) {
        const meta = SENTIMENT_META[item.sentiment];
        if (!meta || meta.group !== pplState.prefSentFilter) return false;
      }
      return true;
    });

    const grouped = {};
    filtered.forEach((item) => {
      if (!grouped[item.category]) grouped[item.category] = {};
      if (!grouped[item.category][item.subcategory]) grouped[item.category][item.subcategory] = [];
      grouped[item.category][item.subcategory].push(item);
    });

    const catFilterBtns = usedCategories.length
      ? [
          `<button type="button" class="select-chip ${pplState.prefCatFilter === "" ? "selected" : ""}" data-pref-cat-filter="">Todas (${allPrefs.length})</button>`,
          ...usedCategories.map((cat) => {
            const count = allPrefs.filter((x) => x.category === cat).length;
            return `<button type="button" class="select-chip ${pplState.prefCatFilter === cat ? "selected" : ""}" data-pref-cat-filter="${esc(cat)}">${esc(cat)} (${count})</button>`;
          }),
        ].join("")
      : "";

    const sentFilterHtml = allPrefs.length
      ? `
        <select id="ppl-pref-sent-filter" style="width:auto; padding:5px 9px; font-size:0.78rem;">
          <option value="" ${pplState.prefSentFilter === "" ? "selected" : ""}>Todos sentimentos</option>
          <option value="pos" ${pplState.prefSentFilter === "pos" ? "selected" : ""}>Ama / Gosta</option>
          <option value="wish" ${pplState.prefSentFilter === "wish" ? "selected" : ""}>Quer conhecer</option>
          <option value="neg" ${pplState.prefSentFilter === "neg" ? "selected" : ""}>Não gosta / Odeia</option>
        </select>
      `
      : "";

    const catKeys = Object.keys(grouped);
    const bodyHtml = catKeys.length
      ? catKeys
          .map((cat) => {
            const subMap = grouped[cat];
            const subsHtml = Object.keys(subMap)
              .map((sub) => {
                const items = subMap[sub].sort(
                  (a, b) => (SENTIMENT_META[a.sentiment]?.order ?? 9) - (SENTIMENT_META[b.sentiment]?.order ?? 9)
                );
                return `
                  <div class="pref-sub-block">
                    <div class="pref-sub-title">${esc(sub)}</div>
                    <div class="pref-chips-list">
                      ${items
                        .map((item) => {
                          const sm = SENTIMENT_META[item.sentiment] || { label: item.sentiment, cls: "pill-neutral" };
                          return `
                            <div class="pref-item">
                              <div style="min-width:0;">
                                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                  <span class="pill ${sm.cls}">${sm.label}</span>
                                  <strong class="small">${esc(item.title)}</strong>
                                </div>
                                ${item.notes ? `<div class="muted small" style="margin-top:2px;">${esc(item.notes)}</div>` : ""}
                              </div>
                              <div style="display:flex; gap:4px; align-items:center; flex-shrink:0;">
                                <button class="btn-chip" data-edit-pref="${item.id}" title="Editar">Editar</button>
                                <button class="btn-delete" data-del-pref="${item.id}" title="Excluir">Excluir</button>
                              </div>
                            </div>
                          `;
                        })
                        .join("")}
                    </div>
                  </div>
                `;
              })
              .join("");

            return `
              <div class="pref-cat-card">
                <div class="pref-cat-head">
                  <strong>${esc(cat)}</strong>
                  <button type="button" class="btn-chip" data-quick-add-pref="${esc(cat)}">+ em ${esc(cat)}</button>
                </div>
                ${subsHtml}
              </div>
            `;
          })
          .join("")
      : `<p class="muted small">${
          allPrefs.length
            ? "Nenhum item encontrado para esse filtro."
            : "Clique em <strong>+ Gosto / Comida</strong> para adicionar doces, salgados, músicas, livros, filmes e o que ela ama ou odeia."
        }</p>`;

    return `
      <div class="dossier-section">
        <div class="pref-toolbar">
          <h3 style="margin:0;">Comidas &amp; Gostos (por Categoria)</h3>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            ${sentFilterHtml}
            <button class="btn-primary" id="ppl-open-pref-btn" type="button" style="padding:6px 12px; font-size:0.8rem;">+ Gosto / Comida</button>
          </div>
        </div>
        ${catFilterBtns ? `<div class="pref-filters">${catFilterBtns}</div>` : ""}
        <div class="stack">${bodyHtml}</div>
      </div>
    `;
  }

  function renderDetail(p) {
    const panel = document.getElementById("ppl-detail-panel");
    if (!p) {
      panel.innerHTML = `<p class="muted small">Selecione uma pessoa à esquerda ou clique em <strong>+ Nova Pessoa</strong> para cadastrar a primeira ficha.</p>`;
      return;
    }

    // Contatos
    const contactItems = [];
    if (p.phone) {
      contactItems.push(`<a class="contact-pill" href="https://wa.me/${cleanPhone(p.phone)}" target="_blank" rel="noopener">WhatsApp · ${esc(p.phone)}</a>`);
    }
    if (p.instagram) {
      const handle = p.instagram.replace(/^@/, "");
      contactItems.push(`<a class="contact-pill" href="https://instagram.com/${encodeURIComponent(handle)}" target="_blank" rel="noopener">Instagram · @${esc(handle)}</a>`);
    }
    if (p.email) {
      contactItems.push(`<a class="contact-pill" href="mailto:${encodeURIComponent(p.email)}">E-mail · ${esc(p.email)}</a>`);
    }
    if (p.pix_key) {
      contactItems.push(`<span class="contact-pill">Pix · ${esc(p.pix_key)}</span>`);
    }
    if (p.other_contact) {
      contactItems.push(`<span class="contact-pill">${esc(p.other_contact)}</span>`);
    }

    // Medidas em 3 blocos específicos
    const measureBlocks = [
      renderMeasurementGroup("Calçados & Acessórios", [
        ["Pé (Nº)", p.shoe_size],
        ["Pé (cm)", p.foot_cm],
        ["Pé Esq.", p.foot_left_cm],
        ["Pé Dir.", p.foot_right_cm],
        ["EU / US / Forma", p.shoe_eu_us],
        ["Anel / Aliança", p.ring_size],
        ["Pulso", p.wrist_size],
        ["Colar / Pescoço", p.neck_size],
        ["Capacete", p.head_size],
      ]),
      renderMeasurementGroup("Roupas", [
        ["Blusa", p.shirt_size],
        ["Calça / Short", p.pants_size],
        ["Vestido / Saia", p.dress_size],
        ["Casaco", p.jacket_size],
        ["Íntima / Sutiã", p.underwear_size],
      ]),
      renderMeasurementGroup("Corporais", [
        ["Altura", p.height],
        ["Peso", p.weight],
        ["Busto Total", p.bust_cm],
        ["Busto Superior", p.bust_upper_cm],
        ["Busto Inferior", p.bust_under_cm],
        ["Cintura", p.waist_cm],
        ["Quadril", p.hip_cm],
        ["Quadril (Máx.)", p.hips_max_cm],
        ["Coxa (Geral)", p.thigh_cm],
        ["Coxa Esq.", p.thigh_left_cm],
        ["Coxa Dir.", p.thigh_right_cm],
        ["Coxas Juntas", p.thighs_together_cm],
        ["Panturrilha", p.calf_cm],
        ["Ombro", p.shoulder_cm],
        ["Braço / Bíceps", p.bicep_cm],
        ["Antebraço", p.forearm_cm],
        ["Braço / Manga", p.arm_cm],
        ["Tronco", p.torso_length_cm],
        ["Perna / Cavalo", p.inseam_cm],
      ]),
    ].filter(Boolean);

    const extraMeasures = [
      p.ring_details ? `<div><strong>Detalhes dos dedos:</strong> ${esc(p.ring_details)}</div>` : "",
      p.other_sizes ? `<div><strong>Outras medidas:</strong> ${esc(p.other_sizes)}</div>` : "",
    ].filter(Boolean).join("");

    const measuresHtml = measureBlocks.length || extraMeasures
      ? `<div class="measure-groups">${measureBlocks.join("")}${extraMeasures ? `<div class="muted small" style="display:flex; flex-direction:column; gap:3px;">${extraMeasures}</div>` : ""}</div>`
      : `<p class="muted small">Nenhuma medida cadastrada ainda. Clique em <strong>Editar Ficha</strong> para preencher pé, dedos, roupas e medidas corporais.</p>`;

    // Links & Coisas Salvas
    const linksHtml = p.links?.length
      ? p.links
          .map(
            (l) => `
            <div class="item-card">
              <div>
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <span class="pill pill-violet">${esc(l.category)}</span>
                  <strong>${esc(l.title)}</strong>
                  ${l.url ? `<a href="${esc(l.url)}" target="_blank" rel="noopener" class="btn-ghost">Abrir link ↗</a>` : ""}
                </div>
                ${l.notes ? `<div class="muted small" style="margin-top:2px;">${esc(l.notes)}</div>` : ""}
              </div>
              <button class="btn-delete" data-del-link="${l.id}">Excluir</button>
            </div>
          `
          )
          .join("")
      : `<p class="muted small">Nenhum link ou referência salva (wishlists, playlists, redes, inspirações...).</p>`;

    // Horários
    const schedulesHtml = p.schedules?.length
      ? p.schedules
          .map((s) => {
            const timeRange = [s.start_time, s.end_time].filter(Boolean).join(" – ");
            return `
              <div class="item-card">
                <div>
                  <span class="pill pill-sky">${esc(s.day_label)}</span>
                  ${timeRange ? `<span class="pill pill-neutral" style="margin-left:5px;">${esc(timeRange)}</span>` : ""}
                  <strong class="small" style="margin-left:6px;">${esc(s.activity)}</strong>
                  ${s.notes ? `<div class="muted small">${esc(s.notes)}</div>` : ""}
                </div>
                <button class="btn-delete" data-del-schedule="${s.id}">Excluir</button>
              </div>
            `;
          })
          .join("")
      : `<p class="muted small">Nenhum horário cadastrado (trabalho, faculdade, folga, academia...).</p>`;

    // Presentes
    const giftLabels = {
      idea: ["Ideia", "pill-violet"],
      bought: ["Comprado", "pill-amber"],
      given: ["Entregue", "pill-sage"],
    };
    const giftsHtml = p.gift_ideas?.length
      ? p.gift_ideas
          .map((g) => {
            const [lbl, cls] = giftLabels[g.status] || [g.status, "pill-neutral"];
            return `
              <div class="item-card">
                <div>
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <strong>${esc(g.title)}</strong>
                    ${g.estimated_price ? `<span class="muted small">${fmtMoney(g.estimated_price)}</span>` : ""}
                    ${g.occasion ? `<span class="pill pill-neutral">${esc(g.occasion)}</span>` : ""}
                    ${g.link ? `<a href="${esc(g.link)}" target="_blank" rel="noopener" class="btn-ghost">Abrir link ↗</a>` : ""}
                  </div>
                  ${g.notes ? `<div class="muted small">${esc(g.notes)}</div>` : ""}
                </div>
                <div style="display:flex; align-items:center; gap:6px;">
                  <button class="pill clickable-status ${cls}" data-cycle-gift="${g.id}" data-current="${g.status}" title="Clique para mudar status">${lbl}</button>
                  <button class="btn-delete" data-del-gift="${g.id}">Excluir</button>
                </div>
              </div>
            `;
          })
          .join("")
      : `<p class="muted small">Nenhuma ideia de presente anotada ainda.</p>`;

    // Datas importantes
    const datesHtml = p.important_dates?.length
      ? p.important_dates
          .map(
            (d) => `
            <div class="item-card">
              <div>
                <strong>${esc(d.title)}</strong>
                <span class="pill pill-rose" style="margin-left:6px;">${fmtDateBR(d.event_date)}</span>
                ${d.recurring_yearly ? `<span class="muted small" style="margin-left:6px;">Todo ano</span>` : ""}
                ${d.notes ? `<div class="muted small">${esc(d.notes)}</div>` : ""}
              </div>
              <button class="btn-delete" data-del-pdate="${d.id}">Excluir</button>
            </div>
          `
          )
          .join("")
      : `<p class="muted small">Nenhuma data extra cadastrada além do aniversário.</p>`;

    const quickFacts = [
      p.favorite_color ? `<div class="small"><strong>Cor favorita:</strong> <span class="muted">${esc(p.favorite_color)}</span></div>` : "",
      p.zodiac_sign ? `<div class="small"><strong>Signo:</strong> <span class="muted">${esc(p.zodiac_sign)}</span></div>` : "",
      p.blood_type ? `<div class="small"><strong>Tipo sanguíneo:</strong> <span class="muted">${esc(p.blood_type)}</span></div>` : "",
      p.clothing_style ? `<div class="small"><strong>Estilo / Estética:</strong> <span class="muted">${esc(p.clothing_style)}</span></div>` : "",
      p.perfume_preference ? `<div class="small"><strong>Perfumes / Cheiros:</strong> <span class="muted">${esc(p.perfume_preference)}</span></div>` : "",
      p.allergies ? `<div class="small"><strong>Alergias / Restrições:</strong> <span class="val-neg">${esc(p.allergies)}</span></div>` : "",
      p.important_details ? `<div class="small"><strong>Detalhes específicos:</strong> <span class="muted">${esc(p.important_details)}</span></div>` : "",
      p.notes ? `<div class="small"><strong>Obs:</strong> <span class="muted">${esc(p.notes)}</span></div>` : "",
    ].filter(Boolean);

    const quickFactsHtml = quickFacts.length
      ? `<div class="dossier-box" style="margin-bottom:14px; display:flex; flex-direction:column; gap:4px;">${quickFacts.join("")}</div>`
      : "";

    panel.innerHTML = `
      <div class="panel-header" style="margin-bottom:14px;">
        <div style="display:flex; align-items:center; gap:12px;">
          <div class="person-avatar" style="width:44px; height:44px; font-size:1rem;">${esc(initials(p.name))}</div>
          <div>
            <h2 style="margin:0;">${esc(p.name)} ${p.nickname ? `<span class="muted small">(${esc(p.nickname)})</span>` : ""}</h2>
            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px;">
              <span class="pill pill-violet">${esc(p.relationship_type)}</span>
              ${
                p.birthday
                  ? `<span class="pill pill-rose">Aniversário: ${fmtDateBR(p.birthday)}${p.age !== null ? ` · ${p.age} anos` : ""}</span>`
                  : ""
              }
            </div>
          </div>
        </div>
        <div style="display:flex; gap:8px;">
          <button class="btn-secondary" data-edit-person="${p.id}">Editar Ficha</button>
          <button class="btn-delete" data-del-person="${p.id}">Excluir</button>
        </div>
      </div>

      ${
        contactItems.length || p.address
          ? `<div class="dossier-section" style="margin-bottom:14px;">
              <div class="contact-links">${contactItems.join("")}</div>
              ${p.address ? `<div class="muted small"><strong>Endereço:</strong> ${esc(p.address)}</div>` : ""}
            </div>`
          : ""
      }

      ${quickFactsHtml}

      <!-- Comidas & Gostos Estruturados -->
      ${renderPreferencesSection(p)}

      <hr class="sep" />

      <!-- Links & Coisas Salvas -->
      <div class="dossier-section">
        <div class="panel-header" style="margin-bottom:4px;">
          <h3>Links &amp; Coisas Salvas</h3>
          <button class="btn-chip" id="ppl-open-link-btn" type="button">+ Link / Item</button>
        </div>
        <div class="stack">${linksHtml}</div>
      </div>

      <hr class="sep" />

      <!-- Medidas Específicas -->
      <div class="dossier-section">
        <div class="panel-header" style="margin-bottom:4px;">
          <h3>Medidas</h3>
          <button class="btn-chip" data-edit-person="${p.id}" type="button">Editar medidas</button>
        </div>
        ${measuresHtml}
      </div>

      <hr class="sep" />

      <!-- Horários -->
      <div class="dossier-section">
        <div class="panel-header" style="margin-bottom:4px;">
          <h3>Horários &amp; Rotina</h3>
          <button class="btn-chip" id="ppl-open-schedule-btn" type="button">+ Horário</button>
        </div>
        <div class="stack">${schedulesHtml}</div>
      </div>

      <hr class="sep" />

      <!-- Presentes & Datas -->
      <div class="grid-two" style="gap:14px;">
        <div class="dossier-section">
          <div class="panel-header" style="margin-bottom:4px;">
            <h3>Ideias de Presentes</h3>
            <button class="btn-chip" id="ppl-open-gift-btn" type="button">+ Presente</button>
          </div>
          <div class="stack">${giftsHtml}</div>
        </div>

        <div class="dossier-section">
          <div class="panel-header" style="margin-bottom:4px;">
            <h3>Datas Importantes</h3>
            <button class="btn-chip" id="ppl-open-date-btn" type="button">+ Data</button>
          </div>
          <div class="stack">${datesHtml}</div>
        </div>
      </div>
    `;
  }

  // ==================== MODAIS: PESSOA & GOSTOS ====================

  function populateSubcatPresets(category, keepValue = false) {
    const presets = SUBCATEGORY_PRESETS[category] || ["Geral"];
    document.getElementById("pp-subcat-list").innerHTML = presets
      .map((s) => `<option value="${esc(s)}"></option>`)
      .join("");

    document.getElementById("pp-subcat-chips").innerHTML = presets
      .map((s) => `<button type="button" class="chip" data-pick-subcat="${esc(s)}">${esc(s)}</button>`)
      .join("");

    const input = document.getElementById("pp-subcategory");
    if (!keepValue) {
      input.value = presets[0] || "";
    }
  }

  function setPrefSentiment(sent) {
    document.getElementById("pp-sentiment").value = sent;
    document.querySelectorAll("#pp-sentiment-seg .sent-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.sent === sent);
    });
  }

  function openNewPrefModal(defaultCategory = "Comidas") {
    document.getElementById("ppl-pref-form").reset();
    document.getElementById("pp-edit-id").value = "";
    document.getElementById("pp-modal-title").textContent = "Adicionar Gosto / Comida";
    document.getElementById("pp-submit-btn").textContent = "Salvar Item";

    const catSelect = document.getElementById("pp-category");
    const hasOption = Array.from(catSelect.options).some((o) => o.value === defaultCategory);
    catSelect.value = hasOption ? defaultCategory : "Comidas";

    populateSubcatPresets(catSelect.value, false);
    setPrefSentiment("love");
    openModal("ppl-pref-modal");
    setTimeout(() => document.getElementById("pp-title").focus(), 40);
  }

  function openEditPrefModal(pref) {
    document.getElementById("pp-edit-id").value = String(pref.id);
    document.getElementById("pp-modal-title").textContent = "Editar Gosto / Comida";
    document.getElementById("pp-submit-btn").textContent = "Salvar Alterações";

    const catSelect = document.getElementById("pp-category");
    if (!Array.from(catSelect.options).some((o) => o.value === pref.category)) {
      const opt = document.createElement("option");
      opt.value = pref.category;
      opt.textContent = pref.category;
      catSelect.appendChild(opt);
    }
    catSelect.value = pref.category;
    populateSubcatPresets(pref.category, true);

    document.getElementById("pp-subcategory").value = pref.subcategory;
    document.getElementById("pp-title").value = pref.title;
    document.getElementById("pp-notes").value = pref.notes || "";
    setPrefSentiment(pref.sentiment || "love");
    openModal("ppl-pref-modal");
  }

  function openNewPersonModal() {
    document.getElementById("ppl-person-form").reset();
    document.getElementById("ppl-edit-id").value = "";
    document.getElementById("ppl-modal-title").textContent = "Nova Pessoa";
    openModal("ppl-person-modal");
    setTimeout(() => document.getElementById("ppl-name").focus(), 40);
  }

  function setVal(id, v) {
    const el = document.getElementById(id);
    if (el) el.value = v || "";
  }

  function openEditPersonModal(p) {
    setVal("ppl-edit-id", String(p.id));
    document.getElementById("ppl-modal-title").textContent = `Editar · ${p.name}`;
    setVal("ppl-name", p.name);
    setVal("ppl-nickname", p.nickname);
    setVal("ppl-rel", p.relationship_type || "Amigo(a)");
    setVal("ppl-birthday", p.birthday);
    document.getElementById("ppl-fav").checked = Boolean(p.is_favorite);

    setVal("ppl-phone", p.phone);
    setVal("ppl-insta", p.instagram);
    setVal("ppl-email", p.email);
    setVal("ppl-address", p.address);
    setVal("ppl-other-contact", p.other_contact);

    setVal("ppl-shoe", p.shoe_size);
    setVal("ppl-foot-cm", p.foot_cm);
    setVal("ppl-shoe-eu-us", p.shoe_eu_us);
    setVal("ppl-ring", p.ring_size);
    setVal("ppl-ring-details", p.ring_details);
    setVal("ppl-wrist", p.wrist_size);
    setVal("ppl-neck", p.neck_size);
    setVal("ppl-head", p.head_size);
    setVal("ppl-foot-left", p.foot_left_cm);
    setVal("ppl-foot-right", p.foot_right_cm);
    setVal("ppl-bust-upper", p.bust_upper_cm);
    setVal("ppl-bust-under", p.bust_under_cm);
    setVal("ppl-hips-max", p.hips_max_cm);
    setVal("ppl-thigh-left", p.thigh_left_cm);
    setVal("ppl-thigh-right", p.thigh_right_cm);
    setVal("ppl-thighs-together", p.thighs_together_cm);
    setVal("ppl-bicep", p.bicep_cm);
    setVal("ppl-forearm", p.forearm_cm);
    setVal("ppl-calf", p.calf_cm);
    setVal("ppl-torso-length", p.torso_length_cm);

    setVal("ppl-shirt", p.shirt_size);
    setVal("ppl-pants", p.pants_size);
    setVal("ppl-dress", p.dress_size);
    setVal("ppl-jacket", p.jacket_size);
    setVal("ppl-underwear", p.underwear_size);

    setVal("ppl-height", p.height);
    setVal("ppl-weight", p.weight);
    setVal("ppl-bust", p.bust_cm);
    setVal("ppl-waist", p.waist_cm);
    setVal("ppl-hip", p.hip_cm);
    setVal("ppl-shoulder", p.shoulder_cm);
    setVal("ppl-arm", p.arm_cm);
    setVal("ppl-thigh", p.thigh_cm);
    setVal("ppl-inseam", p.inseam_cm);
    setVal("ppl-other-sizes", p.other_sizes);

    setVal("ppl-color", p.favorite_color);
    setVal("ppl-pix", p.pix_key);
    setVal("ppl-zodiac", p.zodiac_sign);
    setVal("ppl-blood", p.blood_type);
    setVal("ppl-style", p.clothing_style);
    setVal("ppl-perfume", p.perfume_preference);
    setVal("ppl-allergies", p.allergies);
    setVal("ppl-important-details", p.important_details);
    setVal("ppl-notes", p.notes);

    openModal("ppl-person-modal");
  }

  // ==================== EVENTOS ====================

  document.getElementById("ppl-open-new-modal").addEventListener("click", openNewPersonModal);

  let searchTimer = null;
  document.getElementById("ppl-search").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadPeople, 220);
  });
  document.getElementById("ppl-filter-rel").addEventListener("change", loadPeople);
  document.getElementById("ppl-filter-fav").addEventListener("change", loadPeople);

  document.getElementById("pp-category").addEventListener("change", (e) => {
    populateSubcatPresets(e.target.value, false);
  });

  document.getElementById("pp-subcat-chips").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-pick-subcat]");
    if (chip) {
      document.getElementById("pp-subcategory").value = chip.dataset.pickSubcat;
      document.getElementById("pp-title").focus();
    }
  });

  document.querySelectorAll("#pp-sentiment-seg .sent-btn").forEach((btn) => {
    btn.addEventListener("click", () => setPrefSentiment(btn.dataset.sent));
  });

  // Salvar gosto/comida
  document.getElementById("ppl-pref-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!pplState.selectedId) return;
    const editId = document.getElementById("pp-edit-id").value;
    const payload = {
      category: document.getElementById("pp-category").value,
      subcategory: document.getElementById("pp-subcategory").value.trim(),
      sentiment: document.getElementById("pp-sentiment").value,
      title: document.getElementById("pp-title").value.trim(),
      notes: document.getElementById("pp-notes").value.trim() || null,
    };

    try {
      if (editId) {
        await req(`/api/people/preferences/${editId}`, { method: "PATCH", body: payload });
        toast("Item atualizado!", "success");
      } else {
        await req(`/api/people/${pplState.selectedId}/preferences`, { method: "POST", body: payload });
        toast("Gosto adicionado à ficha!", "success");
      }
      closeModal("ppl-pref-modal");
      await loadPeople();
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  // Salvar pessoa
  document.getElementById("ppl-person-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("ppl-edit-id").value;
    const val = (id) => document.getElementById(id)?.value.trim() || null;

    const payload = {
      name: document.getElementById("ppl-name").value.trim(),
      nickname: val("ppl-nickname"),
      relationship_type: document.getElementById("ppl-rel").value,
      birthday: document.getElementById("ppl-birthday").value || null,
      is_favorite: document.getElementById("ppl-fav").checked,
      phone: val("ppl-phone"),
      instagram: val("ppl-insta"),
      email: val("ppl-email"),
      address: val("ppl-address"),
      other_contact: val("ppl-other-contact"),
      shoe_size: val("ppl-shoe"),
      foot_cm: val("ppl-foot-cm"),
      shoe_eu_us: val("ppl-shoe-eu-us"),
      ring_size: val("ppl-ring"),
      ring_details: val("ppl-ring-details"),
      wrist_size: val("ppl-wrist"),
      neck_size: val("ppl-neck"),
      head_size: val("ppl-head"),
      shirt_size: val("ppl-shirt"),
      pants_size: val("ppl-pants"),
      dress_size: val("ppl-dress"),
      jacket_size: val("ppl-jacket"),
      underwear_size: val("ppl-underwear"),
      height: val("ppl-height"),
      weight: val("ppl-weight"),
      bust_cm: val("ppl-bust"),
      waist_cm: val("ppl-waist"),
      hip_cm: val("ppl-hip"),
      foot_left_cm: val("ppl-foot-left"),
      foot_right_cm: val("ppl-foot-right"),
      bust_upper_cm: val("ppl-bust-upper"),
      bust_under_cm: val("ppl-bust-under"),
      hips_max_cm: val("ppl-hips-max"),
      thigh_left_cm: val("ppl-thigh-left"),
      thigh_right_cm: val("ppl-thigh-right"),
      thighs_together_cm: val("ppl-thighs-together"),
      bicep_cm: val("ppl-bicep"),
      forearm_cm: val("ppl-forearm"),
      calf_cm: val("ppl-calf"),
      torso_length_cm: val("ppl-torso-length"),
      shoulder_cm: val("ppl-shoulder"),
      arm_cm: val("ppl-arm"),
      thigh_cm: val("ppl-thigh"),
      inseam_cm: val("ppl-inseam"),
      other_sizes: val("ppl-other-sizes"),
      favorite_color: val("ppl-color"),
      pix_key: val("ppl-pix"),
      zodiac_sign: val("ppl-zodiac"),
      blood_type: val("ppl-blood"),
      clothing_style: val("ppl-style"),
      perfume_preference: val("ppl-perfume"),
      allergies: val("ppl-allergies"),
      important_details: val("ppl-important-details"),
      notes: val("ppl-notes"),
    };

    try {
      if (editId) {
        await req(`/api/people/${editId}`, { method: "PATCH", body: payload });
        toast("Ficha atualizada!", "success");
      } else {
        const created = await req("/api/people", { method: "POST", body: payload });
        pplState.selectedId = created.id;
        toast("Pessoa cadastrada!", "success");
      }
      closeModal("ppl-person-modal");
      await loadPeople();
      notifyGlobal();
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  // Salvar link / item salvo
  document.getElementById("ppl-link-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!pplState.selectedId) return;
    try {
      await req(`/api/people/${pplState.selectedId}/links`, {
        method: "POST",
        body: {
          category: document.getElementById("pl-category").value,
          title: document.getElementById("pl-title").value.trim(),
          url: document.getElementById("pl-url").value.trim() || null,
          notes: document.getElementById("pl-notes").value.trim() || null,
        },
      });
      closeModal("ppl-link-modal");
      e.target.reset();
      await loadPeople();
      toast("Link/item salvo na ficha!", "success");
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  // Salvar horário
  document.getElementById("ppl-schedule-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!pplState.selectedId) return;
    try {
      await req(`/api/people/${pplState.selectedId}/schedules`, {
        method: "POST",
        body: {
          day_label: document.getElementById("ps-day").value.trim(),
          activity: document.getElementById("ps-activity").value.trim(),
          start_time: document.getElementById("ps-start").value || null,
          end_time: document.getElementById("ps-end").value || null,
          notes: document.getElementById("ps-notes").value.trim() || null,
        },
      });
      closeModal("ppl-schedule-modal");
      e.target.reset();
      await loadPeople();
      toast("Horário adicionado!", "success");
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  // Salvar presente
  document.getElementById("ppl-gift-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!pplState.selectedId) return;
    const priceVal = document.getElementById("pg-price").value;
    try {
      await req(`/api/people/${pplState.selectedId}/gifts`, {
        method: "POST",
        body: {
          title: document.getElementById("pg-title").value.trim(),
          estimated_price: priceVal ? Number(priceVal) : null,
          occasion: document.getElementById("pg-occasion").value.trim() || null,
          link: document.getElementById("pg-link").value.trim() || null,
          notes: document.getElementById("pg-notes").value.trim() || null,
        },
      });
      closeModal("ppl-gift-modal");
      e.target.reset();
      await loadPeople();
      toast("Ideia de presente salva!", "success");
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  // Salvar data importante
  document.getElementById("ppl-date-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!pplState.selectedId) return;
    try {
      await req(`/api/people/${pplState.selectedId}/dates`, {
        method: "POST",
        body: {
          title: document.getElementById("pd-title").value.trim(),
          event_date: document.getElementById("pd-date").value,
          recurring_yearly: document.getElementById("pd-recurring").checked,
          notes: document.getElementById("pd-notes").value.trim() || null,
        },
      });
      closeModal("ppl-date-modal");
      e.target.reset();
      document.getElementById("pd-recurring").checked = true;
      await loadPeople();
      notifyGlobal();
      toast("Data adicionada!", "success");
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  // Mudança do filtro de sentimento dentro da ficha
  document.getElementById("people-view").addEventListener("change", (e) => {
    if (e.target.id === "ppl-pref-sent-filter") {
      pplState.prefSentFilter = e.target.value;
      renderDetail(getSelectedPerson());
    }
  });

  // Cliques delegados dentro de #people-view
  document.getElementById("people-view").addEventListener("click", async (e) => {
    const catChip = e.target.closest("[data-pref-cat-filter]");
    if (catChip) {
      pplState.prefCatFilter = catChip.dataset.prefCatFilter;
      renderDetail(getSelectedPerson());
      return;
    }

    if (e.target.id === "ppl-open-pref-btn") {
      openNewPrefModal(pplState.prefCatFilter || "Comidas");
      return;
    }
    const quickAddPref = e.target.closest("[data-quick-add-pref]");
    if (quickAddPref) {
      openNewPrefModal(quickAddPref.dataset.quickAddPref);
      return;
    }

    const editPrefBtn = e.target.closest("[data-edit-pref]");
    if (editPrefBtn) {
      const p = getSelectedPerson();
      const pref = p?.preferences?.find((x) => String(x.id) === editPrefBtn.dataset.editPref);
      if (pref) openEditPrefModal(pref);
      return;
    }

    const delPrefBtn = e.target.closest("[data-del-pref]");
    if (delPrefBtn) {
      const id = delPrefBtn.dataset.delPref;
      const cardEl = delPrefBtn.closest(".pref-item");
      window.atlasUI.deleteWithUndo({
        label: "Excluindo item...",
        cardEl,
        onCommit: async () => {
          await req(`/api/people/preferences/${id}`, { method: "DELETE" });
          await loadPeople();
        },
      });
      return;
    }

    const favBtn = e.target.closest("[data-toggle-fav]");
    if (favBtn) {
      e.stopPropagation();
      const id = favBtn.dataset.toggleFav;
      const nextFav = favBtn.dataset.currentFav !== "1";
      try {
        await req(`/api/people/${id}`, { method: "PATCH", body: { is_favorite: nextFav } });
        await loadPeople();
      } catch (err) {
        toast(err.message, "danger");
      }
      return;
    }

    const row = e.target.closest("[data-select-person]");
    if (row) {
      pplState.selectedId = Number(row.dataset.selectPerson);
      pplState.prefCatFilter = "";
      pplState.prefSentFilter = "";
      renderPeople();
      return;
    }

    if (e.target.id === "ppl-open-link-btn") {
      document.getElementById("ppl-link-form")?.reset();
      openModal("ppl-link-modal");
      return;
    }
    if (e.target.id === "ppl-open-schedule-btn") {
      document.getElementById("ppl-schedule-form").reset();
      openModal("ppl-schedule-modal");
      return;
    }
    if (e.target.id === "ppl-open-gift-btn") {
      document.getElementById("ppl-gift-form").reset();
      openModal("ppl-gift-modal");
      return;
    }
    if (e.target.id === "ppl-open-date-btn") {
      document.getElementById("ppl-date-form").reset();
      document.getElementById("pd-recurring").checked = true;
      openModal("ppl-date-modal");
      return;
    }

    const editBtn = e.target.closest("[data-edit-person]");
    if (editBtn) {
      const p = pplState.summary?.people?.find((x) => String(x.id) === editBtn.dataset.editPerson);
      if (p) openEditPersonModal(p);
      return;
    }

    const delPerson = e.target.closest("[data-del-person]");
    if (delPerson) {
      const id = delPerson.dataset.delPerson;
      const ok = await window.atlasUI.confirm({
        title: "Excluir ficha?",
        message: "Todos os gostos, links, medidas, horários, presentes e datas desta pessoa serão removidos.",
      });
      if (!ok) return;
      window.atlasUI.deleteWithUndo({
        label: "Excluindo ficha...",
        onCommit: async () => {
          await req(`/api/people/${id}`, { method: "DELETE" });
          if (String(pplState.selectedId) === id) pplState.selectedId = null;
          await loadPeople();
          notifyGlobal();
        },
      });
      return;
    }

    const giftBtn = e.target.closest("[data-cycle-gift]");
    if (giftBtn) {
      const order = ["idea", "bought", "given"];
      const next = order[(order.indexOf(giftBtn.dataset.current) + 1) % order.length];
      try {
        await req(`/api/people/gifts/${giftBtn.dataset.cycleGift}`, {
          method: "PATCH",
          body: { status: next },
        });
        await loadPeople();
      } catch (err) {
        toast(err.message, "danger");
      }
      return;
    }

    const subDeletes = [
      ["delLink", "/api/people/links/", "Excluindo link/item..."],
      ["delSchedule", "/api/people/schedules/", "Excluindo horário..."],
      ["delGift", "/api/people/gifts/", "Excluindo ideia de presente..."],
      ["delPdate", "/api/people/dates/", "Excluindo data importante..."],
    ];
    for (const [key, url, label] of subDeletes) {
      if (e.target.dataset[key]) {
        const id = e.target.dataset[key];
        const cardEl = e.target.closest(".item-card");
        window.atlasUI.deleteWithUndo({
          label,
          cardEl,
          onCommit: async () => {
            await req(`${url}${id}`, { method: "DELETE" });
            await loadPeople();
            notifyGlobal();
          },
        });
        return;
      }
    }
  });

  loadPeople();
})();