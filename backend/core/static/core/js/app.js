/* =====================================================================
   PapelLog — comportamento da interface
   Sem dependências. Cada módulo só age se encontrar seus elementos.
   Nenhum contrato de formulário é alterado: os campos enviados ao
   servidor são exatamente os mesmos da versão anterior.
   ===================================================================== */
(function () {
  'use strict';

  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  var storage = {
    get: function (k) { try { return window.sessionStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.sessionStorage.setItem(k, v); } catch (e) { /* indisponível */ } }
  };

  var brl = (function () {
    try {
      var f = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
      return function (n) { return f.format(n); };
    } catch (e) {
      return function (n) { return 'R$ ' + n.toFixed(2).replace('.', ','); };
    }
  })();

  /* ---------------------------------------------------------------
     Menu lateral (gaveta em telas menores)
     --------------------------------------------------------------- */
  function initSidebar() {
    var sidebar = $('#sidebar');
    var scrim = $('#scrim');
    var toggle = $('[data-menu-toggle]');
    if (!sidebar || !toggle) return;
    var mq = window.matchMedia('(max-width: 1024px)');

    function setOpen(open) {
      sidebar.classList.toggle('is-open', open);
      if (scrim) scrim.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      document.body.style.overflow = open ? 'hidden' : '';
      if (open) {
        var first = $('.nav-link', sidebar);
        if (first) first.focus();
      }
    }
    toggle.addEventListener('click', function () { setOpen(!sidebar.classList.contains('is-open')); });
    if (scrim) scrim.addEventListener('click', function () { setOpen(false); toggle.focus(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && sidebar.classList.contains('is-open')) { setOpen(false); toggle.focus(); }
    });
    mq.addEventListener && mq.addEventListener('change', function () { if (!mq.matches) setOpen(false); });
  }

  /* Borda da topbar ao rolar */
  function initTopbar() {
    var bar = $('.topbar');
    if (!bar) return;
    var onScroll = function () { bar.classList.toggle('is-scrolled', window.scrollY > 4); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ---------------------------------------------------------------
     Mensagens (toasts)
     --------------------------------------------------------------- */
  function dismissToast(t) {
    if (!t || t.classList.contains('is-leaving')) return;
    t.classList.add('is-leaving');
    setTimeout(function () { t.remove(); }, 220);
  }
  function initToasts() {
    $$('.toast').forEach(function (t) {
      var close = $('.toast-close', t);
      if (close) close.addEventListener('click', function () { dismissToast(t); });
      // Sucesso some sozinho; erro fica até ser fechado.
      if (t.classList.contains('toast-success')) {
        var timer = setTimeout(function () { dismissToast(t); }, 6000);
        t.addEventListener('mouseenter', function () { clearTimeout(timer); });
      }
    });
  }

  /* ---------------------------------------------------------------
     Progresso de navegação e estado de envio
     --------------------------------------------------------------- */
  var progress;
  function startProgress() {
    if (!progress) return;
    progress.classList.remove('is-active');
    void progress.offsetWidth;
    progress.classList.add('is-active');
  }
  function setLoading(form, submitter) {
    var btn = submitter || $('button[type="submit"], button:not([type])', form);
    if (!btn) return;
    btn.classList.add('is-loading');
    btn.setAttribute('aria-busy', 'true');
    // Desabilita após o envio começar, para não perder o clique.
    setTimeout(function () { btn.disabled = true; }, 0);
  }
  function initNavigationFeedback() {
    progress = $('.nav-progress');
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (a.target && a.target !== '_self') return;
      var href = a.getAttribute('href');
      if (!href || href.charAt(0) === '#' || a.hasAttribute('download')) return;
      if (a.origin && a.origin !== window.location.origin) return;
      startProgress();
    });
    document.addEventListener('submit', function (e) {
      if (e.defaultPrevented) return;
      var form = e.target;
      if (form.hasAttribute('data-confirm') || form.hasAttribute('data-cancel-venda')) return;
      startProgress();
      if ((form.method || '').toLowerCase() === 'post') setLoading(form, e.submitter);
    });
    // Ao voltar pelo histórico (bfcache), restaura os botões.
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      if (progress) progress.classList.remove('is-active');
      $$('.btn.is-loading').forEach(function (b) {
        b.classList.remove('is-loading'); b.disabled = false; b.removeAttribute('aria-busy');
      });
    });
  }

  /* ---------------------------------------------------------------
     Diálogo genérico de confirmação (substitui window.confirm)
     Uso: <form data-confirm="Texto" data-confirm-title="Título"
                data-confirm-action="Excluir">
     --------------------------------------------------------------- */
  function openDialog(dlg) {
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }
  function closeDialog(dlg) {
    if (typeof dlg.close === 'function') dlg.close();
    else dlg.removeAttribute('open');
  }

  function initConfirm() {
    var dlg = $('#dlg-confirm');
    if (!dlg) return;
    var pending = null;
    var title = $('[data-slot="title"]', dlg);
    var text = $('[data-slot="text"]', dlg);
    var ok = $('[data-slot="ok"]', dlg);
    var okLabel = $('[data-slot="ok-label"]', dlg);

    document.addEventListener('submit', function (e) {
      var form = e.target;
      if (!form.hasAttribute('data-confirm')) return;
      if (form.__confirmed) { form.__confirmed = false; return; }
      e.preventDefault();
      pending = form;
      title.textContent = form.getAttribute('data-confirm-title') || 'Confirmar ação';
      text.textContent = form.getAttribute('data-confirm');
      okLabel.textContent = form.getAttribute('data-confirm-action') || 'Confirmar';
      openDialog(dlg);
      $('[data-slot="cancel"]', dlg).focus();
    }, true);

    $('[data-slot="cancel"]', dlg).addEventListener('click', function () { pending = null; closeDialog(dlg); });
    ok.addEventListener('click', function () {
      if (!pending) return;
      var form = pending;
      pending = null;
      ok.classList.add('is-loading');
      startProgress();
      form.submit();
    });
    dlg.addEventListener('close', function () { pending = null; });
  }

  /* ---------------------------------------------------------------
     Cancelamento de venda (substitui window.prompt)
     Preenche os mesmos campos ocultos: motivo e
     senha_operacional_gerente (só quando exigida).
     --------------------------------------------------------------- */
  function initCancelVenda() {
    var dlg = $('#dlg-cancelar');
    if (!dlg) return;
    var pending = null;
    var motivo = $('#cancel-motivo', dlg);
    var senha = $('#cancel-senha', dlg);
    var senhaField = $('[data-slot="senha-field"]', dlg);
    var ref = $('[data-slot="ref"]', dlg);
    var err = $('[data-slot="error"]', dlg);
    var ok = $('[data-slot="ok"]', dlg);

    function showError(msg, field) {
      err.querySelector('span').textContent = msg;
      err.hidden = false;
      if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
    }

    document.addEventListener('submit', function (e) {
      var form = e.target;
      if (!form.hasAttribute('data-cancel-venda')) return;
      if (form.__confirmed) { form.__confirmed = false; return; }
      e.preventDefault();
      pending = form;
      var exige = form.getAttribute('data-exigir-senha') === 'true';
      ref.textContent = form.getAttribute('data-venda-ref') || '';
      motivo.value = '';
      senha.value = '';
      motivo.removeAttribute('aria-invalid');
      senha.removeAttribute('aria-invalid');
      err.hidden = true;
      senhaField.hidden = !exige;
      senha.required = exige;
      openDialog(dlg);
      motivo.focus();
    }, true);

    $('[data-slot="cancel"]', dlg).addEventListener('click', function () { pending = null; closeDialog(dlg); });
    $('form', dlg).addEventListener('submit', function (e) {
      e.preventDefault();
      if (!pending) return;
      var m = motivo.value;
      if (!m.trim()) { showError('O motivo não pode ser vazio.', motivo); return; }
      var exige = pending.getAttribute('data-exigir-senha') === 'true';
      if (exige && !senha.value.trim()) { showError('A senha gerencial é obrigatória.', senha); return; }
      $('.motivo-input', pending).value = m;
      if (exige) $('.senha-gerente-input', pending).value = senha.value;
      var form = pending;
      pending = null;
      ok.classList.add('is-loading');
      startProgress();
      form.submit();
    });
    dlg.addEventListener('close', function () { pending = null; senha.value = ''; });
  }

  /* ---------------------------------------------------------------
     Mostrar/ocultar senha
     --------------------------------------------------------------- */
  function initPasswordToggles() {
    $$('[data-toggle-password]').forEach(function (btn) {
      var input = document.getElementById(btn.getAttribute('data-toggle-password'));
      if (!input) return;
      btn.addEventListener('click', function () {
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.setAttribute('aria-pressed', show ? 'true' : 'false');
        btn.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
        var use = btn.querySelector('use');
        if (use) use.setAttribute('href', use.getAttribute('href').replace(/#.*$/, show ? '#eye-off' : '#eye'));
      });
    });
  }

  /* ---------------------------------------------------------------
     Abas acessíveis (padrão WAI-ARIA)
     --------------------------------------------------------------- */
  function initTabs() {
    $$('[role="tablist"]').forEach(function (list) {
      var tabs = $$('[role="tab"]', list);
      var key = list.getAttribute('data-remember');
      function select(tab, focus) {
        tabs.forEach(function (t) {
          var on = t === tab;
          t.setAttribute('aria-selected', on ? 'true' : 'false');
          t.tabIndex = on ? 0 : -1;
          var panel = document.getElementById(t.getAttribute('aria-controls'));
          if (panel) panel.hidden = !on;
        });
        if (focus) tab.focus();
        if (key) storage.set(key, tab.id);
      }
      tabs.forEach(function (t, i) {
        t.addEventListener('click', function () { select(t); });
        t.addEventListener('keydown', function (e) {
          var n = null;
          if (e.key === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
          if (e.key === 'ArrowLeft') n = tabs[(i - 1 + tabs.length) % tabs.length];
          if (e.key === 'Home') n = tabs[0];
          if (e.key === 'End') n = tabs[tabs.length - 1];
          if (n) { e.preventDefault(); select(n, true); }
        });
      });
      var saved = key && storage.get(key);
      var initial = (saved && document.getElementById(saved)) || tabs[0];
      if (initial) select(initial);
    });
  }

  /* ---------------------------------------------------------------
     Montagem de venda
     Envia produto_ids[] e quantidades[] como hidden inputs no
     #formVenda — mesmo contrato da versão anterior. Itens repetidos
     continuam como linhas separadas.
     --------------------------------------------------------------- */
  function initVenda() {
    var form = $('#formVenda');
    var sel = $('#prod_sel');
    var qtd = $('#qtd_in');
    if (!form || !sel || !qtd) return;
    var list = $('#cart-list');
    var empty = $('#cart-empty');
    var totalEl = $('#cart-total');
    var countEl = $('#cart-count');
    var addErr = $('#add-error');
    var formErr = $('#venda-error');
    var counter = 0;
    var items = {};

    function showErr(el, msg) { el.querySelector('span').textContent = msg; el.hidden = false; }

    function refresh() {
      var ids = Object.keys(items);
      var total = 0, units = 0;
      ids.forEach(function (id) { total += items[id].preco * items[id].qtd; units += items[id].qtd; });
      empty.hidden = ids.length > 0;
      totalEl.textContent = brl(total);
      countEl.textContent = units === 1 ? '1 unidade' : units + ' unidades';
      if (ids.length) formErr.hidden = true;
    }

    $$('[data-step]', qtd.parentNode).forEach(function (b) {
      b.addEventListener('click', function () {
        var v = parseInt(qtd.value, 10);
        if (isNaN(v)) v = 1;
        v = Math.max(1, v + parseInt(b.getAttribute('data-step'), 10));
        qtd.value = v;
      });
    });

    sel.addEventListener('change', function () { addErr.hidden = true; sel.removeAttribute('aria-invalid'); });
    qtd.addEventListener('input', function () { addErr.hidden = true; qtd.removeAttribute('aria-invalid'); });
    qtd.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } });

    function add() {
      var opt = sel.options[sel.selectedIndex];
      var prodId = sel.value;
      var q = parseInt(qtd.value, 10);
      if (!prodId) { showErr(addErr, 'Selecione um produto.'); sel.setAttribute('aria-invalid', 'true'); sel.focus(); return; }
      if (isNaN(q) || q <= 0) { showErr(addErr, 'Informe uma quantidade válida.'); qtd.setAttribute('aria-invalid', 'true'); qtd.focus(); return; }
      addErr.hidden = true;

      counter++;
      var id = counter;
      var nome = opt.getAttribute('data-nome') || opt.text;
      var preco = parseFloat(opt.getAttribute('data-preco')) || 0;
      var estoque = parseInt(opt.getAttribute('data-estoque'), 10);
      items[id] = { preco: preco, qtd: q };

      var li = document.createElement('li');
      li.className = 'cart-item';
      li.id = 'linha_' + id;
      var warn = (!isNaN(estoque) && q > estoque)
        ? '<span class="cart-warn">Acima do estoque disponível (' + estoque + ')</span>' : '';
      li.innerHTML =
        '<div class="cart-name"></div>' +
        '<div class="cart-qty">' + q + ' × ' + brl(preco) + '</div>' +
        '<div class="cart-sub">' + brl(preco * q) + '</div>' +
        '<button type="button" class="btn btn-quiet btn-sm btn-icon" aria-label="Remover item">' +
        '<svg class="icon" aria-hidden="true"><use href="' + form.getAttribute('data-sprite') + '#trash-2"></use></svg></button>';
      var nameEl = li.querySelector('.cart-name');
      nameEl.textContent = nome;
      if (warn) nameEl.insertAdjacentHTML('beforeend', warn);
      li.querySelector('button').addEventListener('click', function () { remove(id); });
      list.appendChild(li);

      var hP = document.createElement('input'); hP.type = 'hidden'; hP.name = 'produto_ids'; hP.value = prodId; hP.id = 'h_prod_' + id; form.appendChild(hP);
      var hQ = document.createElement('input'); hQ.type = 'hidden'; hQ.name = 'quantidades'; hQ.value = q; hQ.id = 'h_qtd_' + id; form.appendChild(hQ);

      sel.selectedIndex = 0;
      qtd.value = 1;
      sel.focus();
      refresh();
    }

    function remove(id) {
      ['linha_', 'h_prod_', 'h_qtd_'].forEach(function (p) { var el = document.getElementById(p + id); if (el) el.remove(); });
      delete items[id];
      refresh();
      sel.focus();
    }

    $('#btn-add-item').addEventListener('click', add);

    // Mesma mensagem que o servidor retornaria, sem ida e volta.
    form.addEventListener('submit', function (e) {
      if (!Object.keys(items).length) {
        e.preventDefault();
        e.stopImmediatePropagation();
        showErr(formErr, 'A venda deve ter pelo menos um item.');
        sel.focus();
      }
    }, true);

    refresh();
  }

  function initPrint() {
    $$('[data-print]').forEach(function (b) { b.addEventListener('click', function () { window.print(); }); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initPrint();
    initSidebar();
    initTopbar();
    initToasts();
    initNavigationFeedback();
    initConfirm();
    initCancelVenda();
    initPasswordToggles();
    initTabs();
    initVenda();
  });
})();
