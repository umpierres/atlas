(() => {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const finState = {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    summary: null,
    categories: [],
    transactions: [],
    goals: [],
    editTxId: null,
    editAccId: null,
    editCatId: null,
    editGoalId: null,
  };

  const $ = (id) => document.getElementById(id);
  const on = (id, ev, fn) => $(id)?.addEventListener(ev, fn);
  const setText = (id, txt) => { const el = $(id); if (el) el.textContent = txt; };
  const setVal = (id, v) => { const el = $(id); if (el) el.value = v; };
  const getVal = (id) => $(id)?.value ?? "";
  const setChecked = (id, b) => { const el = $(id); if (el) el.checked = Boolean(b); };
  const getChecked = (id, fallback = false) => { const el = $(id); return el ? Boolean(el.checked) : fallback; };
  const toggleHide = (id, cond) => $(id)?.classList.toggle("hidden", cond);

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

  function toast(msg, type = "info") {
    if (window.atlasUI?.toast) {
      window.atlasUI.toast(msg, { type });
    } else if (type === "danger" || type === "warning") {
      alert(msg);
    }
  }

  function notifyGlobal() {
    window.dispatchEvent(new CustomEvent("atlas:data-changed"));
  }

  // ==================== MONTA OS 7 MODAIS DIRETO NO BODY ====================

  function mountFinanceModals() {
    const ids = [
      "fin-tx-modal",
      "fin-move-modal",
      "fin-goal-modal",
      "fin-acc-modal",
      "fin-reconcile-modal",
      "fin-cat-modal",
      "fin-bill-modal",
    ];
    ids.forEach((id) => {
      document.querySelectorAll(`[id="${id}"]`).forEach((el) => el.remove());
    });

    $("fin-modal-fallback-style")?.remove();
    const style = document.createElement("style");
    style.id = "fin-modal-fallback-style";
    style.textContent = `
      .fin-modal-overlay.hidden { display: none !important; }
      .fin-modal-overlay { z-index: 9990; }
      #atlas-modal-root, .atlas-modal-backdrop { z-index: 10050 !important; }
      #atlas-toast-stack { z-index: 10060 !important; }
    `;
    document.head.appendChild(style);

    const wrap = document.createElement("div");
    wrap.id = "fin-modals-root";
    wrap.innerHTML = `
      <!-- Modal: Novo / Editar Lançamento -->
      <div id="fin-tx-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box">
          <div class="fin-modal-header">
            <h2 id="fin-tx-modal-title">Novo Lançamento</h2>
            <button type="button" class="modal-close-x" data-close-modal="fin-tx-modal">&times;</button>
          </div>
          <form id="fin-tx-form" class="form-grid" novalidate>
            <input type="hidden" id="fin-tx-type" value="expense" />
            <div class="segmented" id="fin-type-segmented">
              <button type="button" class="seg-btn active" data-type="expense">Despesa</button>
              <button type="button" class="seg-btn" data-type="income">Receita</button>
              <button type="button" class="seg-btn" data-type="savings">Guardar</button>
              <button type="button" class="seg-btn" data-type="transfer">Transferência</button>
            </div>
            <div class="row-2">
              <div>
                <label for="fin-tx-amount">Valor</label>
                <input type="text" inputmode="numeric" id="fin-tx-amount" class="money-input" placeholder="R$ 0,00" />
              </div>
              <div>
                <label for="fin-tx-date">Data</label>
                <input type="date" id="fin-tx-date" />
              </div>
            </div>
            <div>
              <label for="fin-tx-desc">Descrição</label>
              <input type="text" id="fin-tx-desc" placeholder="Ex: Mercado, Salário, Freela, Reserva..." />
            </div>
            <div class="row-2">
              <div>
                <label for="fin-tx-account" id="fin-tx-account-lbl">Conta / Cartão</label>
                <select id="fin-tx-account"></select>
              </div>
              <div id="fin-cat-wrap">
                <label for="fin-tx-category">Categoria</label>
                <select id="fin-tx-category"></select>
              </div>
              <div id="fin-dest-wrap" class="hidden">
                <label for="fin-tx-dest" id="fin-tx-dest-lbl">Conta de Destino</label>
                <select id="fin-tx-dest"></select>
              </div>
            </div>
            <div id="fin-goal-wrap" class="hidden">
              <label for="fin-tx-goal">Vincular a uma Caixinha / Meta (opcional)</label>
              <select id="fin-tx-goal"></select>
            </div>
            <div class="row-2">
              <div id="fin-method-wrap">
                <label for="fin-tx-method">Forma de Pagamento</label>
                <select id="fin-tx-method">
                  <option value="pix">Pix</option>
                  <option value="debit">Débito</option>
                  <option value="credit">Crédito</option>
                  <option value="cash">Dinheiro</option>
                  <option value="boleto">Boleto</option>
                </select>
              </div>
              <div>
                <label for="fin-tx-status">Status</label>
                <select id="fin-tx-status">
                  <option value="paid">Pago / Recebido</option>
                  <option value="pending">Pendente / Agendado</option>
                </select>
              </div>
            </div>
            <div id="fin-extra-row" class="row-2">
              <div id="fin-installment-count-wrap">
                <label for="fin-tx-installments">Parcelas (despesa ou receita)</label>
                <input type="number" min="1" max="48" value="1" id="fin-tx-installments" />
              </div>
              <div style="display:flex; align-items:flex-end;">
                <label class="toggle-box" style="width:100%;">
                  <input type="checkbox" id="fin-tx-fixed" />
                  <span>Repetir todo mês (fixa)</span>
                </label>
              </div>
            </div>
            <div id="fin-value-mode-wrap" class="hidden">
              <label for="fin-tx-value-mode">O valor digitado acima é:</label>
              <select id="fin-tx-value-mode">
                <option value="total">Valor total (dividir entre as parcelas)</option>
                <option value="per_installment">Valor de cada parcela</option>
              </select>
            </div>
            <div id="fin-affects-wrap">
              <label class="toggle-box">
                <input type="checkbox" id="fin-tx-affects" checked />
                <span>Impactar saldo da conta (desmarque para retroativo/histórico)</span>
              </label>
              <div id="fin-retro-hint" class="muted small hidden" style="margin-top:4px;"></div>
            </div>
            <div>
              <label for="fin-tx-notes">Observações (opcional)</label>
              <input type="text" id="fin-tx-notes" placeholder="Detalhes extras..." />
            </div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="fin-tx-modal">Cancelar</button>
              <button type="submit" class="btn-primary" id="fin-tx-submit-btn">Salvar Lançamento</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Movimentar Caixinha -->
      <div id="fin-move-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:440px;">
          <div class="fin-modal-header">
            <h2 id="fin-move-title">Guardar na Caixinha</h2>
            <button type="button" class="modal-close-x" data-close-modal="fin-move-modal">&times;</button>
          </div>
          <form id="fin-move-form" class="form-grid" novalidate>
            <input type="hidden" id="fin-move-goal-id" />
            <input type="hidden" id="fin-move-action" value="contribute" />
            <div class="row-2">
              <div>
                <label for="fin-move-amount">Valor</label>
                <input type="text" inputmode="numeric" id="fin-move-amount" class="money-input" placeholder="R$ 0,00" />
              </div>
              <div><label for="fin-move-date">Data</label><input type="date" id="fin-move-date" /></div>
            </div>
            <div>
              <label for="fin-move-account" id="fin-move-acc-lbl">Sair de qual conta? (opcional)</label>
              <select id="fin-move-account"></select>
            </div>
            <div>
              <label for="fin-move-notes">Observação (opcional)</label>
              <input type="text" id="fin-move-notes" placeholder="Ex: Sobra do salário..." />
            </div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="fin-move-modal">Cancelar</button>
              <button type="submit" class="btn-primary" id="fin-move-submit">Confirmar</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Nova / Editar Caixinha -->
      <div id="fin-goal-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:440px;">
          <div class="fin-modal-header">
            <h2 id="fin-goal-modal-title">Nova Caixinha / Meta</h2>
            <button type="button" class="modal-close-x" data-close-modal="fin-goal-modal">&times;</button>
          </div>
          <form id="fin-goal-form" class="form-grid" novalidate>
            <div><label for="fin-goal-name">Nome da Caixinha</label><input type="text" id="fin-goal-name" placeholder="Ex: Reserva de Emergência, Viagem..." /></div>
            <div class="row-2">
              <div><label for="fin-goal-target">Meta</label><input type="text" inputmode="numeric" id="fin-goal-target" class="money-input" placeholder="R$ 5.000,00" /></div>
              <div><label for="fin-goal-current">Já guardado</label><input type="text" inputmode="numeric" id="fin-goal-current" class="money-input" placeholder="R$ 0,00" /></div>
            </div>
            <div><label for="fin-goal-date">Data alvo (opcional)</label><input type="date" id="fin-goal-date" /></div>
            <div><label for="fin-goal-notes">Observação (opcional)</label><input type="text" id="fin-goal-notes" placeholder="Ex: CDB liquidez diária..." /></div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="fin-goal-modal">Cancelar</button>
              <button type="submit" class="btn-primary" id="fin-goal-submit-btn">Criar Caixinha</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Nova / Editar Conta ou Cartão -->
      <div id="fin-acc-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:480px;">
          <div class="fin-modal-header">
            <h2 id="fin-acc-modal-title">Nova Conta ou Cartão</h2>
            <button type="button" class="modal-close-x" data-close-modal="fin-acc-modal">&times;</button>
          </div>
          <form id="fin-account-form" class="form-grid" novalidate>
            <div><label for="fin-acc-name">Nome</label><input type="text" id="fin-acc-name" placeholder="Ex: Sicredi, Nubank, Carteira..." /></div>
            <div class="row-2">
              <div>
                <label for="fin-acc-type">Tipo</label>
                <select id="fin-acc-type">
                  <option value="checking">Conta Corrente</option>
                  <option value="wallet">Carteira / Dinheiro</option>
                  <option value="savings">Poupança / Reserva</option>
                  <option value="credit_card">Cartão de Crédito</option>
                </select>
              </div>
              <div id="fin-acc-initial-wrap">
                <label for="fin-acc-initial" id="fin-acc-bal-label">Saldo inicial</label>
                <input type="text" inputmode="numeric" id="fin-acc-initial" class="money-input" data-allow-negative="1" placeholder="R$ 0,00" />
              </div>
            </div>
            <div id="fin-acc-ref-wrap">
              <label for="fin-acc-ref-date">Data de referência do saldo (opcional)</label>
              <input type="date" id="fin-acc-ref-date" />
              <div class="muted small" style="margin-top:4px;">Lançamentos anteriores a esta data entram nos gráficos sem alterar o saldo da conta.</div>
            </div>
            <div id="fin-acc-cc-fields" class="row-3 hidden">
              <div><label for="fin-acc-limit">Limite</label><input type="text" inputmode="numeric" id="fin-acc-limit" class="money-input" placeholder="R$ 3.000,00" /></div>
              <div><label for="fin-acc-closing">Dia fecha</label><input type="number" min="1" max="31" id="fin-acc-closing" placeholder="10" /></div>
              <div><label for="fin-acc-due">Dia vence</label><input type="number" min="1" max="31" id="fin-acc-due" placeholder="17" /></div>
            </div>
            <label class="toggle-box">
              <input type="checkbox" id="fin-acc-default" />
              <span>Definir como conta padrão ★</span>
            </label>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="fin-acc-modal">Cancelar</button>
              <button type="submit" class="btn-primary" id="fin-acc-submit-btn">Salvar Conta</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Ajustar Saldo Real -->
      <div id="fin-reconcile-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:430px;">
          <div class="fin-modal-header">
            <h2 id="fin-reconcile-title">Ajustar Saldo Real</h2>
            <button type="button" class="modal-close-x" data-close-modal="fin-reconcile-modal">&times;</button>
          </div>
          <form id="fin-reconcile-form" class="form-grid" novalidate>
            <input type="hidden" id="fin-reconcile-acc-id" value="" />
            <p class="small muted" id="fin-reconcile-current-info"></p>
            <div>
              <label for="fin-reconcile-val">Quanto você tem nessa conta AGORA?</label>
              <input type="text" inputmode="numeric" id="fin-reconcile-val" class="money-input" data-allow-negative="1" placeholder="R$ 0,00" />
            </div>
            <p class="small muted">Recalibra o saldo real sem apagar nenhum lançamento do mês.</p>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="fin-reconcile-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Atualizar Saldo</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Nova / Editar Categoria -->
      <div id="fin-cat-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:440px;">
          <div class="fin-modal-header">
            <h2 id="fin-cat-modal-title">Nova Categoria</h2>
            <button type="button" class="modal-close-x" data-close-modal="fin-cat-modal">&times;</button>
          </div>
          <form id="fin-cat-form" class="form-grid" novalidate>
            <div><label for="fin-cat-name">Nome da Categoria</label><input type="text" id="fin-cat-name" placeholder="Ex: Mãe, Pets, Skincare..." /></div>
            <div class="row-2">
              <div>
                <label for="fin-cat-type">Tipo</label>
                <select id="fin-cat-type"><option value="expense">Despesa</option><option value="income">Receita</option></select>
              </div>
              <div>
                <label for="fin-cat-color">Cor</label>
                <select id="fin-cat-color">
                  <option value="violet">Lilás</option>
                  <option value="sage">Verde</option>
                  <option value="rose">Rosé</option>
                  <option value="coral">Coral</option>
                  <option value="amber">Âmbar</option>
                  <option value="neutral">Neutro</option>
                </select>
              </div>
            </div>
            <div><label for="fin-cat-budget">Teto mensal (opcional)</label><input type="text" inputmode="numeric" id="fin-cat-budget" class="money-input" placeholder="R$ 500,00" /></div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="fin-cat-modal">Cancelar</button>
              <button type="submit" class="btn-primary" id="fin-cat-submit-btn">Criar Categoria</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Pagar Fatura -->
      <div id="fin-bill-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:420px;">
          <div class="fin-modal-header">
            <h2 id="fin-bill-title">Pagar Fatura</h2>
            <button type="button" class="modal-close-x" data-close-modal="fin-bill-modal">&times;</button>
          </div>
          <form id="fin-bill-form" class="form-grid" novalidate>
            <input type="hidden" id="fin-bill-card-id" />
            <p class="small muted" id="fin-bill-info"></p>
            <div><label for="fin-bill-source">Pagar usando qual conta?</label><select id="fin-bill-source"></select></div>
            <div><label for="fin-bill-date">Data do pagamento</label><input type="date" id="fin-bill-date" /></div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="fin-bill-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Confirmar Pagamento</button>
            </div>
          </form>
        </div>
      </div>
    `;

    $("fin-modals-root")?.remove();
    document.body.appendChild(wrap);
  }

  // ==================== MÁSCARA DE MOEDA ====================

  function formatMoneyValue(num) {
    if (num === null || num === undefined || num === "" || Number.isNaN(Number(num))) return "";
    const n = Number(num);
    const neg = n < 0;
    const formatted = Math.abs(n).toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${neg ? "-" : ""}R$ ${formatted}`;
  }

  function parseMoneyValue(str) {
    const raw = String(str ?? "").trim();
    if (!raw) return null;
    const isNeg = raw.includes("-");
    const clean = raw.replace(/[^\d.,]/g, "");
    if (!clean) return null;
    let normalized;
    if (clean.includes(",")) {
      normalized = clean.replace(/\./g, "").replace(",", ".");
    } else if (/^\d{1,3}(\.\d{3})+$/.test(clean)) {
      normalized = clean.replace(/\./g, "");
    } else {
      normalized = clean;
    }
    const n = Number(normalized);
    if (Number.isNaN(n)) return null;
    return isNeg ? -Math.abs(n) : n;
  }

  function setMoneyInput(id, num) {
    const el = $(id);
    if (!el) return;
    el.value = num === null || num === undefined || num === "" ? "" : formatMoneyValue(num);
  }

  function maskMoneyInput(input) {
    const allowNeg = input.dataset.allowNegative === "1";
    const isNeg = allowNeg && input.value.includes("-");
    const digits = input.value.replace(/\D/g, "");
    if (!digits) {
      input.value = isNeg ? "-" : "";
      return;
    }
    const num = (isNeg ? -1 : 1) * (parseInt(digits, 10) / 100);
    input.value = formatMoneyValue(num);
  }

  document.addEventListener("input", (e) => {
    if (e.target.classList?.contains("money-input")) {
      maskMoneyInput(e.target);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (!e.target.classList?.contains("money-input")) return;
    if (e.key === "-" && e.target.dataset.allowNegative === "1") {
      e.preventDefault();
      e.target.value = e.target.value.startsWith("-") ? e.target.value.slice(1) : "-" + e.target.value;
      maskMoneyInput(e.target);
    }
  });

  // ==================== API & MODAIS ====================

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

  const openModal = (id) => $(id)?.classList.remove("hidden");
  const closeModal = (id) => $(id)?.classList.add("hidden");

  document.addEventListener("click", (e) => {
    const closeBtn = e.target.closest("[data-close-modal]");
    if (closeBtn) {
      closeModal(closeBtn.dataset.closeModal);
      return;
    }
    if (e.target.classList.contains("fin-modal-overlay")) {
      e.target.classList.add("hidden");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (document.querySelector(".atlas-modal-backdrop")) return;
      document.querySelectorAll(".fin-modal-overlay:not(.hidden)").forEach((m) => m.classList.add("hidden"));
    }
  });

  function getDefaultAccountId(nonCreditOnly = false) {
    const accounts = finState.summary?.accounts || [];
    const pool = nonCreditOnly ? accounts.filter((a) => a.account_type !== "credit_card") : accounts;
    const def = pool.find((a) => a.is_default) || pool[0];
    return def ? String(def.id) : "";
  }

  // ==================== CARREGAMENTO ====================

  async function loadFinance() {
    const params = new URLSearchParams({
      year: String(finState.year),
      month: String(finState.month),
    });

    const fType = getVal("fin-filter-type");
    const fStatus = getVal("fin-filter-status");
    const fAcc = getVal("fin-filter-account");
    const fSearch = getVal("fin-search").trim();

    if (fType) params.set("tx_type", fType);
    if (fStatus) params.set("status_filter", fStatus);
    if (fAcc) params.set("account_id", fAcc);
    if (fSearch) params.set("search", fSearch);

    try {
      const [summary, categories, transactions, goals] = await Promise.all([
        req(`/api/finance/summary?year=${finState.year}&month=${finState.month}`),
        req("/api/finance/categories"),
        req(`/api/finance/transactions?${params.toString()}`),
        req("/api/finance/goals"),
      ]);

      finState.summary = summary;
      finState.categories = categories;
      finState.transactions = transactions;
      finState.goals = goals;

      renderFinance();
    } catch (err) {
      toast(`Financeiro: ${err.message}`, "danger");
      const txEl = $("fin-tx-list");
      if (txEl) txEl.innerHTML = `<p class="val-neg small">Erro ao carregar financeiro: ${esc(err.message)}</p>`;
    }
  }

  // ==================== RENDERIZAÇÃO ====================

  function renderFinance() {
    const label = new Date(finState.year, finState.month - 1, 1).toLocaleDateString("pt-BR", {
      month: "long",
      year: "numeric",
    });
    setText("fin-month-label", label);

    const s = finState.summary;
    if (!s) return;

    setText("fin-kpi-liquid", fmtMoney(s.total_liquid_balance));
    setText("fin-kpi-cc", `Fatura cartões: ${fmtMoney(s.total_credit_month_bill)}`);
    setText("fin-kpi-saved", fmtMoney(s.total_saved_month));
    setText("fin-kpi-saved-sub", `Taxa economia: ${s.savings_rate_percent}% da receita`);
    setText("fin-kpi-income", fmtMoney(s.total_income));
    setText("fin-kpi-income-sub", `Recebido: ${fmtMoney(s.total_income_paid)}`);
    setText("fin-kpi-expense", fmtMoney(s.total_expense));
    setText("fin-kpi-expense-sub", `Pendentes: ${fmtMoney(s.total_expense_pending)}`);

    const balEl = $("fin-kpi-balance");
    if (balEl) {
      balEl.textContent = fmtMoney(s.month_balance_realized);
      balEl.className = `kpi-value ${s.month_balance_realized >= 0 ? "val-pos" : "val-neg"}`;
    }
    setText("fin-kpi-balance-sub", `Previsto: ${fmtMoney(s.month_balance_projected)}`);

    setText("fin-sav-total-goals", fmtMoney(s.total_goals_saved));
    setText("fin-sav-total-acc", fmtMoney(s.total_savings_accounts));
    setText("fin-sav-month-val", fmtMoney(s.total_saved_month));
    setText("fin-sav-month-rate", `${s.savings_rate_percent}% da receita guardada`);

    renderSelects();
    renderChart6m(s.monthly_history || []);
    renderBreakdown(s);
    renderPending(s);
    renderTransactions();
    renderSavingsHistory();
    renderAccounts(s.accounts || []);
    renderManageCategories();
    renderGoals();
  }

  function renderSelects() {
    const accounts = finState.summary?.accounts || [];
    const nonCredit = accounts.filter((a) => a.account_type !== "credit_card");

    const accOpts = accounts
      .map((a) => `<option value="${a.id}">${esc(a.name)}${a.is_default ? " ★" : ""}</option>`)
      .join("");
    const nonCreditOpts = nonCredit
      .map((a) => `<option value="${a.id}">${esc(a.name)}${a.is_default ? " ★" : ""}</option>`)
      .join("");

    const filterAcc = $("fin-filter-account");
    if (filterAcc) {
      const prevFilter = filterAcc.value;
      filterAcc.innerHTML = `<option value="">Todas contas</option>` + accOpts;
      filterAcc.value = prevFilter;
    }

    if ($("fin-tx-account")) $("fin-tx-account").innerHTML = accOpts;
    if ($("fin-tx-dest")) $("fin-tx-dest").innerHTML = `<option value="">Nenhuma (só registrar guardado)</option>` + accOpts;
    if ($("fin-move-account")) $("fin-move-account").innerHTML = `<option value="">Não mexer nas contas (só ajustar caixinha)</option>` + nonCreditOpts;
    if ($("fin-bill-source")) $("fin-bill-source").innerHTML = nonCreditOpts;

    const goalOpts = finState.goals
      .map((g) => `<option value="${g.id}">${esc(g.name)} (${fmtMoney(g.current_amount)})</option>`)
      .join("");
    if ($("fin-tx-goal")) $("fin-tx-goal").innerHTML = `<option value="">Nenhuma caixinha específica</option>` + goalOpts;

    renderCategoryOptions();
  }

  function renderCategoryOptions() {
    const catSelect = $("fin-tx-category");
    if (!catSelect) return;
    const txType = getVal("fin-tx-type") || "expense";
    const prevVal = catSelect.value;
    const filtered = finState.categories.filter((c) => c.category_type === txType);
    catSelect.innerHTML =
      `<option value="">Sem categoria</option>` +
      filtered.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
    if (prevVal && filtered.some((c) => String(c.id) === prevVal)) {
      catSelect.value = prevVal;
    }
  }

  function renderChart6m(history) {
    const el = $("fin-chart-6m");
    if (!el) return;
    if (!history.length) {
      el.innerHTML = `<p class="muted small">Sem histórico ainda.</p>`;
      return;
    }
    const maxVal = Math.max(1, ...history.flatMap((h) => [h.income, h.expense, h.saved]));
    el.innerHTML = history
      .map((h) => {
        const hInc = Math.round((h.income / maxVal) * 100);
        const hExp = Math.round((h.expense / maxVal) * 100);
        const hSav = Math.round((h.saved / maxVal) * 100);
        return `
          <div class="chart-col" title="${h.label} · Receita: ${fmtMoney(h.income)} | Despesa: ${fmtMoney(h.expense)} | Guardado: ${fmtMoney(h.saved)}">
            <div class="chart-bars">
              <div class="chart-bar bar-inc" style="height:${hInc}%"></div>
              <div class="chart-bar bar-exp" style="height:${hExp}%"></div>
              <div class="chart-bar bar-sav" style="height:${hSav}%"></div>
            </div>
            <span class="chart-lbl">${esc(h.label)}</span>
          </div>
        `;
      })
      .join("");
  }

  function renderBreakdown(s) {
    const el = $("fin-categories-breakdown");
    if (!el) return;
    if (!s.by_category?.length) {
      el.innerHTML = `<p class="muted small">Nenhuma despesa registrada neste mês.</p>`;
      return;
    }
    el.innerHTML = s.by_category
      .map((c) => {
        const hasBudget = c.budget !== null && c.budget > 0;
        const barPct = hasBudget ? Math.min(100, c.percent_of_budget) : c.percent_of_total;
        let barCls = "violet";
        if (hasBudget) barCls = c.percent_of_budget >= 100 ? "over" : c.percent_of_budget >= 80 ? "warn" : "";
        return `
          <div class="item-card column">
            <div class="item-top">
              <div>
                <span class="pill pill-${esc(c.color)}">${esc(c.category_name)}</span>
                <span class="muted small" style="margin-left:6px;">${c.percent_of_total}%</span>
              </div>
              <div class="small">
                <strong>${fmtMoney(c.spent)}</strong>
                ${hasBudget ? `<span class="muted"> / ${fmtMoney(c.budget)} (${c.percent_of_budget}%)</span>` : ""}
              </div>
            </div>
            <div class="progress-track"><div class="progress-fill ${barCls}" style="width:${barPct}%"></div></div>
          </div>
        `;
      })
      .join("");
  }

  function renderPending(s) {
    const el = $("fin-pending-list");
    if (!el) return;
    if (!s.upcoming_pending?.length) {
      el.innerHTML = `<p class="muted small">Tudo em dia! Nenhum lançamento pendente no mês.</p>`;
      return;
    }
    el.innerHTML = s.upcoming_pending
      .slice(0, 6)
      .map((t) => {
        const valCls = t.tx_type === "income" ? "val-pos" : t.tx_type === "savings" ? "val-sav" : "val-neg";
        const sign = t.tx_type === "income" ? "+" : "";
        const btnLbl = t.tx_type === "income" ? "Receber" : "Efetivar";
        return `
          <div class="item-card">
            <div>
              <strong>${esc(t.description)}</strong>
              ${t.tx_type === "income" ? `<span class="pill pill-sage" style="margin-left:4px;">Receita</span>` : ""}
              ${t.installment_total ? `<span class="pill pill-neutral" style="margin-left:4px;">${t.installment_number}/${t.installment_total}</span>` : ""}
              <div class="muted small">${fmtDateBR(t.tx_date)} · ${esc(t.account_name)}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <strong class="${valCls}">${sign}${fmtMoney(t.amount)}</strong>
              <button type="button" class="btn-chip" data-fin-toggle-status="${t.id}" data-next-status="paid">${btnLbl}</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderTransactions() {
    const el = $("fin-tx-list");
    if (!el) return;
    if (!finState.transactions.length) {
      el.innerHTML = `<p class="muted small">Nenhum lançamento encontrado neste mês.</p>`;
      return;
    }

    const accMap = Object.fromEntries((finState.summary?.accounts || []).map((a) => [a.id, a]));
    const methodLabels = { pix: "Pix", debit: "Débito", credit: "Crédito", cash: "Dinheiro", boleto: "Boleto", transfer: "Transf." };

    el.innerHTML = finState.transactions
      .map((t) => {
        const meta = {
          income:   { sign: "+", cls: "val-pos", badge: "" },
          expense:  { sign: "-", cls: "val-neg", badge: "" },
          savings:  { sign: "★", cls: "val-sav", badge: `<span class="pill pill-sky">Guardado</span>` },
          withdraw: { sign: "↩", cls: "val-pos", badge: `<span class="pill pill-amber">Resgate</span>` },
          transfer: { sign: "⇄", cls: "",        badge: `<span class="pill pill-neutral">Transferência</span>` },
        }[t.tx_type] || { sign: "", cls: "", badge: "" };

        const nextStatus = t.status === "paid" ? "pending" : "paid";
        const acc = accMap[t.account_id];
        const isRetro = t.affects_balance === false || (acc?.balance_reference_date && t.tx_date < acc.balance_reference_date);
        const accLabel = t.destination_account_name
          ? `${t.account_name} → ${t.destination_account_name}`
          : t.account_name;

        return `
          <div class="item-card">
            <div style="min-width:0;">
              <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
                <strong>${esc(t.description)}</strong>
                ${meta.badge}
                ${t.category_name ? `<span class="pill pill-${esc(t.category_color)}">${esc(t.category_name)}</span>` : ""}
                ${t.goal_name ? `<span class="pill pill-violet">Caixinha: ${esc(t.goal_name)}</span>` : ""}
                ${t.is_fixed ? `<span class="pill pill-neutral">Fixa</span>` : ""}
                ${t.installment_total ? `<span class="pill pill-neutral">${t.installment_number}/${t.installment_total}</span>` : ""}
                ${isRetro ? `<span class="pill pill-neutral">Só histórico</span>` : ""}
              </div>
              <div class="muted small" style="margin-top:2px;">
                ${fmtDateBR(t.tx_date)} · ${esc(accLabel)} · ${methodLabels[t.payment_method] || t.payment_method}
                ${t.notes ? ` · ${esc(t.notes)}` : ""}
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
              <strong class="${meta.cls}">${meta.sign} ${fmtMoney(t.amount)}</strong>
              <button type="button" class="pill clickable-status ${t.status === "paid" ? "pill-sage" : "pill-amber"}" data-fin-toggle-status="${t.id}" data-next-status="${nextStatus}">
                ${t.status === "paid" ? "Pago" : "Pendente"}
              </button>
              <button type="button" class="btn-chip" data-fin-edit-tx="${t.id}">Editar</button>
              <button type="button" class="btn-delete" data-fin-del-tx="${t.id}" data-has-group="${t.installment_group ? "1" : ""}" data-is-fixed="${t.is_fixed ? "1" : ""}">Excluir</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderSavingsHistory() {
    const el = $("fin-savings-history");
    if (!el) return;
    const list = finState.transactions.filter((t) => t.tx_type === "savings" || t.tx_type === "withdraw");
    if (!list.length) {
      el.innerHTML = `<p class="muted small">Nenhum dinheiro guardado ou resgatado neste mês ainda.</p>`;
      return;
    }
    el.innerHTML = list
      .map((t) => {
        const isSav = t.tx_type === "savings";
        return `
          <div class="item-card">
            <div>
              <strong>${esc(t.description)}</strong>
              ${t.goal_name ? `<span class="pill pill-sky" style="margin-left:5px;">${esc(t.goal_name)}</span>` : ""}
              <div class="muted small">${fmtDateBR(t.tx_date)} · ${esc(t.account_name)}${t.destination_account_name ? ` → ${esc(t.destination_account_name)}` : ""}</div>
            </div>
            <strong class="${isSav ? "val-sav" : "val-neg"}">${isSav ? "+" : "-"} ${fmtMoney(t.amount)}</strong>
          </div>
        `;
      })
      .join("");
  }

  function renderGoals() {
    const el = $("fin-goals-list");
    if (!el) return;
    if (!finState.goals.length) {
      el.innerHTML = `<p class="muted small">Crie sua primeira caixinha (ex: Reserva de Emergência, Viagem, Moto).</p>`;
      return;
    }

    el.innerHTML = finState.goals
      .map((g) => {
        const pct = Math.min(100, Math.round((g.current_amount / g.target_amount) * 100));
        const missing = Math.max(0, g.target_amount - g.current_amount);

        let monthlyHint = "";
        if (g.target_date && missing > 0) {
          const [ty, tm] = g.target_date.split("-").map(Number);
          const monthsLeft = Math.max(1, (ty - now.getFullYear()) * 12 + (tm - (now.getMonth() + 1)));
          monthlyHint = ` · Sugestão: ${fmtMoney(missing / monthsLeft)}/mês`;
        }

        return `
          <div class="item-card column">
            <div class="item-top">
              <div>
                <strong>${esc(g.name)}</strong>
                ${g.target_date ? `<span class="muted small" style="margin-left:6px;">Prazo: ${fmtDateBR(g.target_date)}</span>` : ""}
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button type="button" class="btn-chip" data-fin-move="contribute" data-goal-id="${g.id}" data-goal-name="${esc(g.name)}">+ Guardar</button>
                <button type="button" class="btn-chip" data-fin-move="withdraw" data-goal-id="${g.id}" data-goal-name="${esc(g.name)}">Resgatar</button>
                <button type="button" class="btn-chip" data-fin-edit-goal="${g.id}">Editar</button>
                <button type="button" class="btn-delete" data-fin-del-goal="${g.id}">Excluir</button>
              </div>
            </div>
            <div class="item-top small">
              <span><strong class="val-sav">${fmtMoney(g.current_amount)}</strong> <span class="muted">de ${fmtMoney(g.target_amount)} (${pct}%)</span></span>
              <span class="muted">${missing > 0 ? `Falta ${fmtMoney(missing)}${monthlyHint}` : "Meta batida!"}</span>
            </div>
            <div class="progress-track"><div class="progress-fill sky" style="width:${pct}%"></div></div>
            ${g.notes ? `<div class="muted small">${esc(g.notes)}</div>` : ""}
          </div>
        `;
      })
      .join("");
  }

  function renderAccounts(accounts) {
    const el = $("fin-accounts-list");
    if (!el) return;
    const typeLbl = { checking: "Conta", wallet: "Carteira", savings: "Reserva", credit_card: "Cartão" };

    el.innerHTML = accounts
      .map((a) => {
        const isCC = a.account_type === "credit_card";
        const usedLimit = isCC && a.credit_limit ? Math.max(0, a.credit_limit - (a.available_limit ?? a.credit_limit)) : 0;
        const limitPct = isCC && a.credit_limit > 0 ? Math.min(100, Math.round((usedLimit / a.credit_limit) * 100)) : 0;

        return `
          <div class="item-card column">
            <div class="item-top">
              <div>
                <strong>${esc(a.name)}</strong>
                ${a.is_default ? `<span class="pill pill-amber" style="margin-left:5px;">★ Padrão</span>` : ""}
                <span class="pill ${a.account_type === "savings" ? "pill-sky" : "pill-neutral"}" style="margin-left:5px;">${typeLbl[a.account_type] || a.account_type}</span>
                ${isCC && a.due_day ? `<span class="muted small" style="margin-left:6px;">Fecha ${a.closing_day || "—"} · Vence ${a.due_day}</span>` : ""}
                ${!isCC && a.balance_reference_date ? `<span class="muted small" style="margin-left:6px;">Ref: ${fmtDateBR(a.balance_reference_date)}</span>` : ""}
              </div>
              <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                ${!a.is_default ? `<button type="button" class="btn-chip" data-fin-set-default="${a.id}">Padrão</button>` : ""}
                ${!isCC ? `<button type="button" class="btn-chip" data-fin-reconcile="${a.id}">Ajustar Saldo</button>` : ""}
                ${isCC && a.month_bill_pending > 0 ? `<button type="button" class="btn-chip" data-fin-pay-bill="${a.id}" data-card-name="${esc(a.name)}" data-bill-amount="${a.month_bill_pending}">Pagar Fatura</button>` : ""}
                <button type="button" class="btn-chip" data-fin-edit-acc="${a.id}">Editar</button>
                <button type="button" class="btn-delete" data-fin-del-acc="${a.id}">Excluir</button>
              </div>
            </div>
            <div class="item-top small">
              ${
                isCC
                  ? `<span class="muted">Fatura mês: <strong class="val-neg">${fmtMoney(a.month_bill)}</strong> ${a.month_bill_pending > 0 ? `(${fmtMoney(a.month_bill_pending)} aberto)` : "(paga)"}</span>
                     <span class="muted">${a.available_limit !== null ? `Disp: ${fmtMoney(a.available_limit)}` : ""}</span>`
                  : `<span class="muted">Saldo atual</span>
                     <strong class="${a.current_balance >= 0 ? "val-pos" : "val-neg"}">${fmtMoney(a.current_balance)}</strong>`
              }
            </div>
            ${isCC && a.credit_limit ? `<div class="progress-track"><div class="progress-fill ${limitPct >= 85 ? "over" : limitPct >= 60 ? "warn" : "violet"}" style="width:${limitPct}%"></div></div>` : ""}
          </div>
        `;
      })
      .join("");
  }

  function renderManageCategories() {
    const el = $("fin-manage-cats");
    if (!el) return;
    el.innerHTML = finState.categories
      .map(
        (c) => `
        <div class="item-card">
          <div>
            <span class="pill pill-${esc(c.color)}">${esc(c.name)}</span>
            <span class="muted small" style="margin-left:6px;">${c.category_type === "income" ? "Receita" : "Despesa"}</span>
            ${c.monthly_budget ? `<div class="muted small">Teto mensal: ${fmtMoney(c.monthly_budget)}</div>` : ""}
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <button type="button" class="btn-chip" data-fin-edit-cat="${c.id}">Editar</button>
            <button type="button" class="btn-delete" data-fin-del-cat="${c.id}">Excluir</button>
          </div>
        </div>
      `
      )
      .join("");
  }

  // ==================== ABRIR MODAIS ====================

  function checkRetroactiveHint() {
    const hintEl = $("fin-retro-hint");
    if (!hintEl) return;
    const accId = getVal("fin-tx-account");
    const txDate = getVal("fin-tx-date");
    const acc = (finState.summary?.accounts || []).find((a) => String(a.id) === String(accId));

    if (acc && acc.balance_reference_date && txDate && txDate < acc.balance_reference_date) {
      hintEl.textContent = `Data anterior à referência desta conta (${fmtDateBR(acc.balance_reference_date)}): não alterará seu saldo atual.`;
      hintEl.classList.remove("hidden");
    } else {
      hintEl.textContent = "";
      hintEl.classList.add("hidden");
    }
  }

  function setTxModalType(type) {
    setVal("fin-tx-type", type);
    document.querySelectorAll("#fin-type-segmented .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.type === type);
    });

    const isEditing = Boolean(finState.editTxId);
    const isExp = type === "expense";
    const isInc = type === "income";
    const isSav = type === "savings";
    const isTrf = type === "transfer";
    const canInstallment = (isExp || isInc) && !isEditing;

    setText(
      "fin-tx-account-lbl",
      isInc ? "Conta onde entrou" : isSav || isTrf ? "Sair de qual conta" : "Conta / Cartão"
    );
    setText("fin-tx-dest-lbl", isSav ? "Conta Reserva (opcional)" : "Conta de Destino");

    toggleHide("fin-cat-wrap", isTrf || isSav);
    toggleHide("fin-dest-wrap", !(isTrf || isSav));
    toggleHide("fin-goal-wrap", !isSav);
    toggleHide("fin-method-wrap", isTrf || isSav);
    toggleHide("fin-installment-count-wrap", !canInstallment);
    toggleHide("fin-extra-row", isTrf);

    const nInst = Number(getVal("fin-tx-installments")) || 1;
    toggleHide("fin-value-mode-wrap", !canInstallment || nInst <= 1);

    renderCategoryOptions();
  }

  function openNewTxModal(defaultType = "expense") {
    renderSelects();
    finState.editTxId = null;
    $("fin-tx-form")?.reset();
    setText("fin-tx-modal-title", defaultType === "savings" ? "Guardar Dinheiro" : "Novo Lançamento");
    setText("fin-tx-submit-btn", defaultType === "savings" ? "Guardar Dinheiro" : "Salvar Lançamento");
    setVal("fin-tx-date", todayStr);
    setVal("fin-tx-installments", "1");
    setChecked("fin-tx-affects", true);
    toggleHide("fin-type-segmented", false);

    const defAcc = getDefaultAccountId(false);
    if (defAcc) setVal("fin-tx-account", defAcc);

    setTxModalType(defaultType);
    checkRetroactiveHint();
    openModal("fin-tx-modal");
    setTimeout(() => $("fin-tx-amount")?.focus(), 40);
  }

  function openEditTxModal(tx) {
    renderSelects();
    finState.editTxId = tx.id;
    $("fin-tx-form")?.reset();
    setText("fin-tx-modal-title", "Editar Lançamento");
    setText("fin-tx-submit-btn", "Salvar Alterações");
    toggleHide("fin-type-segmented", tx.tx_type === "withdraw");

    setTxModalType(tx.tx_type === "withdraw" ? "savings" : tx.tx_type);
    setVal("fin-tx-type", tx.tx_type);
    setMoneyInput("fin-tx-amount", tx.amount);
    setVal("fin-tx-date", tx.tx_date);
    setVal("fin-tx-desc", tx.description);
    setVal("fin-tx-account", String(tx.account_id));
    setVal("fin-tx-dest", tx.destination_account_id ? String(tx.destination_account_id) : "");
    renderCategoryOptions();
    setVal("fin-tx-category", tx.category_id ? String(tx.category_id) : "");
    setVal("fin-tx-goal", tx.goal_id ? String(tx.goal_id) : "");
    setVal("fin-tx-method", tx.payment_method === "transfer" ? "pix" : tx.payment_method);
    setVal("fin-tx-status", tx.status);
    setChecked("fin-tx-fixed", Boolean(tx.is_fixed));
    setChecked("fin-tx-affects", tx.affects_balance !== false);
    setVal("fin-tx-notes", tx.notes || "");

    checkRetroactiveHint();
    openModal("fin-tx-modal");
  }

  function toggleAccountTypeFields() {
    const isCC = getVal("fin-acc-type") === "credit_card";
    toggleHide("fin-acc-cc-fields", !isCC);
    toggleHide("fin-acc-initial-wrap", isCC);
    toggleHide("fin-acc-ref-wrap", isCC);
  }

  function openAccountModal(existing = null) {
    finState.editAccId = existing ? existing.id : null;
    $("fin-account-form")?.reset();
    setText("fin-acc-modal-title", existing ? `Editar · ${existing.name}` : "Nova Conta ou Cartão");
    setText("fin-acc-submit-btn", existing ? "Salvar Alterações" : "Salvar Conta");
    setText("fin-acc-bal-label", existing ? "Saldo atual" : "Saldo inicial");

    if (existing) {
      setVal("fin-acc-name", existing.name);
      setVal("fin-acc-type", existing.account_type);
      setMoneyInput("fin-acc-initial", existing.current_balance);
      setVal("fin-acc-ref-date", existing.balance_reference_date || "");
      setMoneyInput("fin-acc-limit", existing.credit_limit);
      setVal("fin-acc-closing", existing.closing_day || "");
      setVal("fin-acc-due", existing.due_day || "");
      setChecked("fin-acc-default", Boolean(existing.is_default));
    } else {
      setMoneyInput("fin-acc-initial", 0);
      setVal("fin-acc-ref-date", todayStr);
      setChecked("fin-acc-default", false);
    }

    toggleAccountTypeFields();
    openModal("fin-acc-modal");
    setTimeout(() => $("fin-acc-name")?.focus(), 40);
  }

  function openCategoryModal(existing = null) {
    finState.editCatId = existing ? existing.id : null;
    $("fin-cat-form")?.reset();
    setText("fin-cat-modal-title", existing ? `Editar · ${existing.name}` : "Nova Categoria");
    setText("fin-cat-submit-btn", existing ? "Salvar Alterações" : "Criar Categoria");

    if (existing) {
      setVal("fin-cat-name", existing.name);
      setVal("fin-cat-type", existing.category_type);
      setVal("fin-cat-color", existing.color);
      setMoneyInput("fin-cat-budget", existing.monthly_budget);
    }

    openModal("fin-cat-modal");
    setTimeout(() => $("fin-cat-name")?.focus(), 40);
  }

  function openGoalModal(existing = null) {
    finState.editGoalId = existing ? existing.id : null;
    $("fin-goal-form")?.reset();
    setText("fin-goal-modal-title", existing ? `Editar · ${existing.name}` : "Nova Caixinha / Meta");
    setText("fin-goal-submit-btn", existing ? "Salvar Alterações" : "Criar Caixinha");

    if (existing) {
      setVal("fin-goal-name", existing.name);
      setMoneyInput("fin-goal-target", existing.target_amount);
      setMoneyInput("fin-goal-current", existing.current_amount);
      setVal("fin-goal-date", existing.target_date || "");
      setVal("fin-goal-notes", existing.notes || "");
    } else {
      setMoneyInput("fin-goal-current", 0);
    }

    openModal("fin-goal-modal");
    setTimeout(() => $("fin-goal-name")?.focus(), 40);
  }

  // ==================== INICIALIZAÇÃO & EVENTOS ====================

  function bindAllEvents() {
    document.querySelectorAll("[data-fin-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-fin-tab]").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll("#finance-view .subtab-panel").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        $(btn.dataset.finTab)?.classList.add("active");
      });
    });

    on("fin-open-tx-modal", "click", () => openNewTxModal("expense"));
    on("fin-open-save-modal", "click", () => openNewTxModal("savings"));
    on("fin-open-goal-modal", "click", () => openGoalModal());
    on("fin-open-acc-modal", "click", () => openAccountModal());
    on("fin-open-cat-modal", "click", () => openCategoryModal());

    document.querySelectorAll("#fin-type-segmented .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => setTxModalType(btn.dataset.type));
    });

    on("fin-tx-installments", "input", (e) => {
      const n = Number(e.target.value) || 1;
      const txType = getVal("fin-tx-type");
      toggleHide("fin-value-mode-wrap", !(!finState.editTxId && (txType === "expense" || txType === "income") && n > 1));
    });

    on("fin-tx-account", "change", checkRetroactiveHint);
    on("fin-tx-date", "change", checkRetroactiveHint);
    on("fin-acc-type", "change", toggleAccountTypeFields);

    on("fin-prev-month", "click", () => {
      finState.month -= 1;
      if (finState.month < 1) { finState.month = 12; finState.year -= 1; }
      loadFinance();
    });

    on("fin-next-month", "click", () => {
      finState.month += 1;
      if (finState.month > 12) { finState.month = 1; finState.year += 1; }
      loadFinance();
    });

    on("fin-apply-fixed-btn", "click", async () => {
      try {
        const created = await req("/api/finance/transactions/apply-fixed", {
          method: "POST",
          body: { year: finState.year, month: finState.month },
        });
        await loadFinance();
        notifyGlobal();
        toast(created.length ? `${created.length} conta(s) fixa(s) lançada(s)!` : "Nenhuma conta fixa pendente para lançar.", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    on("fin-export-btn", "click", () => {
      window.location.href = `/api/finance/export.csv?year=${finState.year}&month=${finState.month}`;
    });

    ["fin-filter-type", "fin-filter-status", "fin-filter-account"].forEach((id) => on(id, "change", loadFinance));
    let searchTimer = null;
    on("fin-search", "input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadFinance, 250);
    });

    // Submit: Lançamento
    on("fin-tx-form", "submit", async (e) => {
      e.preventDefault();
      const tx_type = getVal("fin-tx-type") || "expense";
      const desc = getVal("fin-tx-desc").trim();
      const amount = parseMoneyValue(getVal("fin-tx-amount"));
      const txDate = getVal("fin-tx-date");
      const accId = Number(getVal("fin-tx-account"));

      if (!amount || amount <= 0) { toast("Digite um valor maior que zero.", "warning"); $("fin-tx-amount")?.focus(); return; }
      if (!desc) { toast("Informe uma descrição.", "warning"); $("fin-tx-desc")?.focus(); return; }
      if (!txDate) { toast("Selecione a data.", "warning"); return; }
      if (!accId) { toast("Selecione a conta.", "warning"); return; }

      const catVal = getVal("fin-tx-category");
      const destVal = getVal("fin-tx-dest");
      const goalVal = getVal("fin-tx-goal");
      const isMove = ["transfer", "savings", "withdraw"].includes(tx_type);

      if (tx_type === "transfer" && (!destVal || Number(destVal) === accId)) {
        toast("Selecione uma conta de destino diferente da origem.", "warning");
        return;
      }

      const payload = {
        description: desc,
        tx_type,
        amount,
        tx_date: txDate,
        payment_method: isMove ? "transfer" : (getVal("fin-tx-method") || "pix"),
        status: getVal("fin-tx-status") || "paid",
        is_fixed: getChecked("fin-tx-fixed", false),
        affects_balance: getChecked("fin-tx-affects", true),
        account_id: accId,
        destination_account_id: isMove && destVal ? Number(destVal) : null,
        category_id: !isMove && catVal ? Number(catVal) : null,
        goal_id: (tx_type === "savings" || tx_type === "withdraw") && goalVal ? Number(goalVal) : null,
        notes: getVal("fin-tx-notes").trim() || null,
      };

      try {
        if (finState.editTxId) {
          const origTx = finState.transactions.find((t) => String(t.id) === String(finState.editTxId));
          let scope = "single";

          if (origTx && (origTx.installment_group || origTx.is_fixed)) {
            const isInst = Boolean(origTx.installment_group);
            const choice = await window.atlasUI.confirm({
              title: isInst ? "Atualizar parcelamento" : "Atualizar lançamento fixo",
              message: isInst
                ? "Este lançamento faz parte de um parcelamento. Onde deseja aplicar as alterações?"
                : "Este é um lançamento fixo recorrente. Onde deseja aplicar as alterações?",
              buttons: [
                { label: "Cancelar", value: null, variant: "secondary" },
                { label: isInst ? "Só esta parcela" : "Só este mês", value: "single", variant: "secondary" },
                { label: "Este e próximos", value: "future", variant: "primary" },
                { label: "Todos", value: "all", variant: "primary" },
              ],
            });
            if (!choice) return;
            scope = choice;
          }

          await req(`/api/finance/transactions/${finState.editTxId}?scope=${scope}`, {
            method: "PATCH",
            body: payload,
          });
          toast(
            scope === "all"
              ? "Todos os lançamentos atualizados!"
              : scope === "future"
              ? "Este e os próximos atualizados!"
              : "Lançamento atualizado!",
            "success"
          );
        } else {
          const allowInst = tx_type === "expense" || tx_type === "income";
          await req("/api/finance/transactions", {
            method: "POST",
            body: {
              ...payload,
              installments: allowInst ? Number(getVal("fin-tx-installments")) || 1 : 1,
              value_mode: getVal("fin-tx-value-mode") || "total",
            },
          });
          toast(tx_type === "savings" ? "Dinheiro guardado registrado!" : "Lançamento salvo!", "success");
        }
        finState.editTxId = null;
        closeModal("fin-tx-modal");
        await loadFinance();
        notifyGlobal();
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submit: Movimentar caixinha
    on("fin-move-form", "submit", async (e) => {
      e.preventDefault();
      const amount = parseMoneyValue(getVal("fin-move-amount"));
      if (!amount || amount <= 0) { toast("Digite um valor positivo.", "warning"); return; }
      const goalId = getVal("fin-move-goal-id");
      const action = getVal("fin-move-action");
      const accVal = getVal("fin-move-account");
      try {
        await req(`/api/finance/goals/${goalId}/${action}`, {
          method: "POST",
          body: {
            amount,
            tx_date: getVal("fin-move-date") || todayStr,
            account_id: accVal ? Number(accVal) : null,
            notes: getVal("fin-move-notes").trim() || null,
          },
        });
        closeModal("fin-move-modal");
        await loadFinance();
        notifyGlobal();
        toast(action === "contribute" ? "Valor guardado na caixinha!" : "Resgate concluído!", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submit: Caixinha
    on("fin-goal-form", "submit", async (e) => {
      e.preventDefault();
      const name = getVal("fin-goal-name").trim();
      const target = parseMoneyValue(getVal("fin-goal-target"));
      const current = parseMoneyValue(getVal("fin-goal-current")) ?? 0;
      if (!name) { toast("Informe o nome da caixinha.", "warning"); return; }
      if (!target || target <= 0) { toast("Informe uma meta maior que zero.", "warning"); return; }
      const payload = {
        name,
        target_amount: target,
        current_amount: Math.max(0, current),
        target_date: getVal("fin-goal-date") || null,
        notes: getVal("fin-goal-notes").trim() || null,
      };
      try {
        if (finState.editGoalId) {
          await req(`/api/finance/goals/${finState.editGoalId}`, { method: "PATCH", body: payload });
          toast("Caixinha atualizada!", "success");
        } else {
          await req("/api/finance/goals", { method: "POST", body: payload });
          toast("Caixinha criada!", "success");
        }
        finState.editGoalId = null;
        closeModal("fin-goal-modal");
        await loadFinance();
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submit: Conta ou Cartão
    on("fin-account-form", "submit", async (e) => {
      e.preventDefault();
      const name = getVal("fin-acc-name").trim();
      if (!name) { toast("Informe o nome da conta.", "warning"); $("fin-acc-name")?.focus(); return; }

      const accType = getVal("fin-acc-type") || "checking";
      const balVal = parseMoneyValue(getVal("fin-acc-initial"));
      const limVal = parseMoneyValue(getVal("fin-acc-limit"));
      const clo = getVal("fin-acc-closing");
      const due = getVal("fin-acc-due");

      const basePayload = {
        name,
        account_type: accType,
        balance_reference_date: accType === "credit_card" ? null : getVal("fin-acc-ref-date") || null,
        is_default: getChecked("fin-acc-default", false),
        credit_limit: accType === "credit_card" && limVal !== null ? limVal : null,
        closing_day: accType === "credit_card" && clo ? Number(clo) : null,
        due_day: accType === "credit_card" && due ? Number(due) : null,
      };

      try {
        if (finState.editAccId) {
          const editId = finState.editAccId;
          await req(`/api/finance/accounts/${editId}`, { method: "PATCH", body: basePayload });
          if (accType !== "credit_card" && balVal !== null) {
            await req(`/api/finance/accounts/${editId}/reconcile`, {
              method: "POST",
              body: { real_balance: balVal },
            });
          }
          toast("Conta atualizada!", "success");
        } else {
          await req("/api/finance/accounts", {
            method: "POST",
            body: { ...basePayload, initial_balance: accType === "credit_card" ? 0 : (balVal ?? 0) },
          });
          toast("Conta cadastrada!", "success");
        }
        finState.editAccId = null;
        closeModal("fin-acc-modal");
        await loadFinance();
        notifyGlobal();
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submit: Ajustar Saldo Real
    on("fin-reconcile-form", "submit", async (e) => {
      e.preventDefault();
      const accId = getVal("fin-reconcile-acc-id");
      const realBal = parseMoneyValue(getVal("fin-reconcile-val"));
      if (realBal === null) { toast("Informe o valor atual da conta.", "warning"); return; }
      try {
        await req(`/api/finance/accounts/${accId}/reconcile`, {
          method: "POST",
          body: { real_balance: realBal },
        });
        closeModal("fin-reconcile-modal");
        await loadFinance();
        notifyGlobal();
        toast("Saldo real calibrado!", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submit: Categoria
    on("fin-cat-form", "submit", async (e) => {
      e.preventDefault();
      const name = getVal("fin-cat-name").trim();
      if (!name) { toast("Informe o nome da categoria.", "warning"); return; }
      const budgetVal = parseMoneyValue(getVal("fin-cat-budget"));
      const payload = {
        name,
        category_type: getVal("fin-cat-type") || "expense",
        monthly_budget: budgetVal !== null && budgetVal > 0 ? budgetVal : null,
        color: getVal("fin-cat-color") || "violet",
      };
      try {
        if (finState.editCatId) {
          await req(`/api/finance/categories/${finState.editCatId}`, { method: "PATCH", body: payload });
          toast("Categoria atualizada!", "success");
        } else {
          await req("/api/finance/categories", { method: "POST", body: payload });
          toast("Categoria criada!", "success");
        }
        finState.editCatId = null;
        closeModal("fin-cat-modal");
        await loadFinance();
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submit: Pagar Fatura
    on("fin-bill-form", "submit", async (e) => {
      e.preventDefault();
      const cardId = getVal("fin-bill-card-id");
      const sourceId = Number(getVal("fin-bill-source"));
      if (!sourceId) { toast("Selecione a conta que vai pagar a fatura.", "warning"); return; }
      try {
        await req(`/api/finance/accounts/${cardId}/pay-bill`, {
          method: "POST",
          body: {
            year: finState.year,
            month: finState.month,
            pay_from_account_id: sourceId,
            pay_date: getVal("fin-bill-date") || todayStr,
          },
        });
        closeModal("fin-bill-modal");
        await loadFinance();
        notifyGlobal();
        toast("Fatura paga e limite liberado!", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Cliques delegados nos cards do Financeiro
    on("finance-view", "click", async (e) => {
      const toggle = e.target.closest("[data-fin-toggle-status]");
      if (toggle) {
        try {
          await req(`/api/finance/transactions/${toggle.dataset.finToggleStatus}`, {
            method: "PATCH",
            body: { status: toggle.dataset.nextStatus },
          });
          await loadFinance();
          notifyGlobal();
          toast("Status atualizado!", "success");
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }

      const editTxBtn = e.target.closest("[data-fin-edit-tx]");
      if (editTxBtn) {
        const tx = finState.transactions.find((t) => String(t.id) === editTxBtn.dataset.finEditTx);
        if (tx) openEditTxModal(tx);
        return;
      }

      const delTx = e.target.closest("[data-fin-del-tx]");
      if (delTx) {
        const txId = delTx.dataset.finDelTx;
        const cardEl = delTx.closest(".item-card");
        const tx = finState.transactions.find((t) => String(t.id) === String(txId));
        let scope = "single";

        if (tx && (tx.installment_group || tx.is_fixed)) {
          const isInst = Boolean(tx.installment_group);
          const choice = await window.atlasUI.confirm({
            title: isInst ? "Excluir parcelamento" : "Excluir lançamento fixo",
            message: isInst
              ? "Este lançamento faz parte de um parcelamento. O que deseja excluir?"
              : "Este é um lançamento fixo recorrente. O que deseja excluir?",
            buttons: [
              { label: "Cancelar", value: null, variant: "secondary" },
              { label: isInst ? "Só esta parcela" : "Só este mês", value: "single", variant: "warning" },
              { label: "Este e próximos", value: "future", variant: "danger" },
              { label: "Todos", value: "all", variant: "danger" },
            ],
          });
          if (!choice) return;
          scope = choice;
        }

        const undoLabel =
          scope === "all"
            ? "Excluindo todos os lançamentos..."
            : scope === "future"
            ? "Excluindo este e os próximos..."
            : "Excluindo lançamento...";

        window.atlasUI.deleteWithUndo({
          label: undoLabel,
          cardEl,
          onCommit: async () => {
            await req(`/api/finance/transactions/${txId}?scope=${scope}`, { method: "DELETE" });
            await loadFinance();
            notifyGlobal();
          },
        });
        return;
      }

      const setDefBtn = e.target.closest("[data-fin-set-default]");
      if (setDefBtn) {
        try {
          await req(`/api/finance/accounts/${setDefBtn.dataset.finSetDefault}`, {
            method: "PATCH",
            body: { is_default: true },
          });
          await loadFinance();
          toast("Conta padrão atualizada!", "success");
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }

      const recBtn = e.target.closest("[data-fin-reconcile]");
      if (recBtn) {
        const acc = (finState.summary?.accounts || []).find((a) => String(a.id) === recBtn.dataset.finReconcile);
        if (!acc) return;
        setVal("fin-reconcile-acc-id", String(acc.id));
        setText("fin-reconcile-title", `Ajustar Saldo · ${acc.name}`);
        setText("fin-reconcile-current-info", `Saldo calculado atualmente no Atlas: ${fmtMoney(acc.current_balance)}`);
        setMoneyInput("fin-reconcile-val", acc.current_balance);
        openModal("fin-reconcile-modal");
        setTimeout(() => {
          const inp = $("fin-reconcile-val");
          inp?.focus();
          inp?.select();
        }, 40);
        return;
      }

      const editAccBtn = e.target.closest("[data-fin-edit-acc]");
      if (editAccBtn) {
        const acc = (finState.summary?.accounts || []).find((a) => String(a.id) === editAccBtn.dataset.finEditAcc);
        if (acc) openAccountModal(acc);
        return;
      }

      const editCatBtn = e.target.closest("[data-fin-edit-cat]");
      if (editCatBtn) {
        const cat = finState.categories.find((c) => String(c.id) === editCatBtn.dataset.finEditCat);
        if (cat) openCategoryModal(cat);
        return;
      }

      const editGoalBtn = e.target.closest("[data-fin-edit-goal]");
      if (editGoalBtn) {
        const goal = finState.goals.find((g) => String(g.id) === editGoalBtn.dataset.finEditGoal);
        if (goal) openGoalModal(goal);
        return;
      }

      const moveBtn = e.target.closest("[data-fin-move]");
      if (moveBtn) {
        renderSelects();
        const isContrib = moveBtn.dataset.finMove === "contribute";
        $("fin-move-form")?.reset();
        setVal("fin-move-goal-id", moveBtn.dataset.goalId);
        setVal("fin-move-action", moveBtn.dataset.finMove);
        setVal("fin-move-date", todayStr);
        setText("fin-move-title", isContrib ? `Guardar em: ${moveBtn.dataset.goalName}` : `Resgatar de: ${moveBtn.dataset.goalName}`);
        setText("fin-move-acc-lbl", isContrib ? "Sair de qual conta? (opcional)" : "Devolver para qual conta? (opcional)");
        setText("fin-move-submit", isContrib ? "Guardar Valor" : "Confirmar Resgate");
        openModal("fin-move-modal");
        setTimeout(() => $("fin-move-amount")?.focus(), 40);
        return;
      }

      const payBillBtn = e.target.closest("[data-fin-pay-bill]");
      if (payBillBtn) {
        renderSelects();
        setVal("fin-bill-card-id", payBillBtn.dataset.finPayBill);
        setText("fin-bill-title", `Pagar fatura · ${payBillBtn.dataset.cardName}`);
        setText("fin-bill-info", `Valor pendente no mês: ${fmtMoney(payBillBtn.dataset.billAmount)}`);
        setVal("fin-bill-date", todayStr);
        const defNonCC = getDefaultAccountId(true);
        if (defNonCC) setVal("fin-bill-source", defNonCC);
        openModal("fin-bill-modal");
        return;
      }

      const delAcc = e.target.closest("[data-fin-del-acc]");
      if (delAcc) {
        const accId = delAcc.dataset.finDelAcc;
        const cardEl = delAcc.closest(".item-card");
        const ok = await window.atlasUI.confirm({
          title: "Excluir conta?",
          message: "A conta só pode ser excluída se não houver lançamentos vinculados a ela.",
        });
        if (!ok) return;
        window.atlasUI.deleteWithUndo({
          label: "Excluindo conta...",
          cardEl,
          onCommit: async () => {
            await req(`/api/finance/accounts/${accId}`, { method: "DELETE" });
            await loadFinance();
            notifyGlobal();
          },
        });
        return;
      }

      const delCat = e.target.closest("[data-fin-del-cat]");
      if (delCat) {
        const catId = delCat.dataset.finDelCat;
        const cardEl = delCat.closest(".item-card");
        window.atlasUI.deleteWithUndo({
          label: "Excluindo categoria...",
          cardEl,
          onCommit: async () => {
            await req(`/api/finance/categories/${catId}`, { method: "DELETE" });
            await loadFinance();
          },
        });
        return;
      }

      const delGoal = e.target.closest("[data-fin-del-goal]");
      if (delGoal) {
        const goalId = delGoal.dataset.finDelGoal;
        const cardEl = delGoal.closest(".item-card");
        window.atlasUI.deleteWithUndo({
          label: "Excluindo caixinha...",
          cardEl,
          onCommit: async () => {
            await req(`/api/finance/goals/${goalId}`, { method: "DELETE" });
            await loadFinance();
          },
        });
      }
    });
  }

  function init() {
    mountFinanceModals();
    bindAllEvents();
    loadFinance();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();