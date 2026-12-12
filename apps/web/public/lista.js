(function () {
  'use strict';
  var ROT = { entrada: 'Entrada', admitida: 'Admitida', em_comissao: 'Em comissão', debate: 'Em debate', votada_generalidade: 'Aprovada na generalidade, ainda em processo', votada_final: 'Votada', publicada: 'Publicada', encerrada: 'Encerrada' };
  var DEC = { aprovada: 'Aprovada', rejeitada: 'Rejeitada', retirada: 'Retirada', prejudicada: 'Prejudicada' };
  var POS = { favor: 'a favor', contra: 'contra', abstencao: 'abstenção' };
  var DT = { u: 'Última fase', e: 'Entrada', v: 'Votação' };
  var OUTROS = 'Outros (PAR, regiões, comissões, cidadãos)';
  // filtros de seleção múltipla: dentro de cada um as opções somam-se (OU); entre filtros diferentes, todos têm de se verificar (E)
  var FAC = [
    { k: 'autor', rot: 'Proponente', todos: 'Todos' },
    { k: 'tipo', rot: 'Tipo', todos: 'Todos' },
    { k: 'comissao', rot: 'Comissão', todos: 'Todas' },
    { k: 'partido', rot: 'Partidos na votação', todos: 'Todos' },
    { k: 'fase', rot: 'Fase', todos: 'Todas' }
  ];
  var ISO = /^\d{4}-\d{2}-\d{2}$/;
  var el = function (id) { return document.getElementById(id); };
  var fmt = function (n) { return n.toLocaleString('pt-PT'); };
  var norm = function (s) { return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var data = function (s) { return s ? s.split('-').reverse().join('/') : ''; };
  var atrasar = function (f, ms) { var t; return function () { clearTimeout(t); t = setTimeout(f, ms); }; };
  var dados = [], pagina = 1, partidos = [], ref = '', multis = {};
  var S = { estado: [], autor: [], tipo: [], comissao: [], partido: [], fase: [] };
  var chipsDef = []; try { chipsDef = JSON.parse(el('chips').getAttribute('data-estados') || '[]'); } catch (e) { chipsDef = []; }
  var estado = function (r) { return r.d ? (r.d === 'aprovada' && r.m === 'publicada' ? 'Aprovada e publicada' : DEC[r.d]) : (ROT[r.m] || 'Em curso'); };
  var unicos = function (campo) { var m = {}; dados.forEach(function (r) { if (r[campo]) m[r[campo]] = 1; }); return Object.keys(m).sort(function (a, b) { return a.localeCompare(b, 'pt'); }); };
  var tem = function (a, v) { return a.indexOf(v) >= 0; };

  // ---------- estado atual lido dos controlos
  function lerControlos() {
    S.q = el('f-q').value; S.posicao = el('f-vposicao').value; S.dt = el('f-dtipo').value;
    S.de = el('f-de').value; S.ate = el('f-ate').value; S.ordem = el('f-ordem').value; S.pp = el('f-pp').value;
  }

  // ---------- estado <-> endereço (?autor=PS&autor=PSD&de=2026-01-01&pag=2): sobrevive ao "voltar" e pode ser partilhado
  function escreverEndereco() {
    var p = [], add = function (k, v) { p.push(encodeURIComponent(k) + '=' + encodeURIComponent(v)); };
    if (S.q) add('q', S.q);
    ['estado', 'autor', 'tipo', 'comissao', 'partido', 'fase'].forEach(function (k) { S[k].forEach(function (v) { add(k, v); }); });
    if (S.partido.length && S.posicao !== 'favor') add('posicao', S.posicao);
    if (S.de || S.ate) { if (S.dt !== 'u') add('dt', S.dt); if (S.de) add('de', S.de); if (S.ate) add('ate', S.ate); }
    if (S.ordem !== 'u') add('ordem', S.ordem);
    if (S.pp !== '10') add('pp', S.pp);
    if (pagina > 1) add('pag', String(pagina));
    try { history.replaceState(null, '', location.pathname + (p.length ? '?' + p.join('&') : '') + location.hash); } catch (e) { /* ignorar */ }
  }
  function opcaoValida(c, v) { return Array.prototype.some.call(c.options, function (o) { return o.value === v; }); }
  function lerEndereco() {
    var p = new URLSearchParams(location.search), v;
    if ((v = p.get('q')) !== null) el('f-q').value = v.slice(0, 200);
    FAC.forEach(function (f) {
      var validos = multis[f.k].valores;
      S[f.k] = p.getAll(f.k).filter(function (x, i, a) { return tem(validos, x) && a.indexOf(x) === i; });
    });
    S.estado = p.getAll('estado').filter(function (x, i, a) { return chipsDef.some(function (c) { return c[0] === x; }) && a.indexOf(x) === i; });
    [['posicao', 'f-vposicao'], ['dt', 'f-dtipo'], ['ordem', 'f-ordem'], ['pp', 'f-pp']].forEach(function (c) {
      var x = p.get(c[0]); if (x !== null && opcaoValida(el(c[1]), x)) el(c[1]).value = x;
    });
    ['de', 'ate'].forEach(function (k) { var x = p.get(k); if (x && ISO.test(x) && !isNaN(Date.parse(x))) el('f-' + k).value = x; });
    var n = parseInt(p.get('pag'), 10); pagina = n > 0 ? n : 1;
  }

  // ---------- filtragem (ign = filtro a ignorar, para contar as opções desse filtro com os restantes aplicados)
  function autorCasa(r, sel) {
    return sel.some(function (v) {
      if (v === 'outros') return !r.a.some(function (x) { return tem(partidos, x); }) && !tem(r.a, 'Governo');
      return tem(r.a, v);
    });
  }
  function posicaoCasa(r, p) { return !!(r.p[p] && tem(r.p[p], S.posicao)); }
  function passa(r, ign, q) {
    if (q.length) { var t = norm(r.ti + ' ' + r.t + ' ' + (r.n || '') + ' ' + (r.c || '')); for (var i = 0; i < q.length; i++) if (t.indexOf(q[i]) < 0) return false; }
    if (ign !== 'estado' && S.estado.length && !tem(S.estado, r.d || 'em_curso')) return false;
    if (ign !== 'tipo' && S.tipo.length && !tem(S.tipo, r.t)) return false;
    if (ign !== 'autor' && S.autor.length && !autorCasa(r, S.autor)) return false;
    if (ign !== 'fase' && S.fase.length && !tem(S.fase, r.m)) return false;
    if (ign !== 'comissao' && S.comissao.length && !tem(S.comissao, r.c)) return false;
    if (ign !== 'partido' && S.partido.length && !S.partido.some(function (p) { return posicaoCasa(r, p); })) return false;
    if (S.de || S.ate) { var d = r[S.dt]; if (!d || (S.de && d < S.de) || (S.ate && d > S.ate)) return false; }
    return true;
  }
  var consulta = function (ign, q) { return dados.filter(function (r) { return passa(r, ign, q); }); };
  var casa = {
    autor: function (r, v) { return autorCasa(r, [v]); }, tipo: function (r, v) { return r.t === v; },
    comissao: function (r, v) { return r.c === v; }, partido: function (r, v) { return posicaoCasa(r, v); }, fase: function (r, v) { return r.m === v; }
  };

  // ---------- componente de seleção múltipla (botão + painel de caixas de seleção; teclado: Tab/Espaço, Esc fecha)
  function fecharTodos(exceto) {
    Object.keys(multis).forEach(function (k) { var m = multis[k]; if (m !== exceto && !m.painel.hidden) { m.painel.hidden = true; m.botao.setAttribute('aria-expanded', 'false'); } });
  }
  function criarMulti(f, valores, rotulos) {
    var raiz = el('m-' + f.k), m = { f: f, valores: valores, ops: {}, raiz: raiz };
    var b = document.createElement('button'); b.type = 'button'; b.id = 'mb-' + f.k; b.className = 'multi-btn';
    b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'mp-' + f.k); b.setAttribute('aria-labelledby', 'l-' + f.k + ' mv-' + f.k);
    var val = document.createElement('span'); val.className = 'val'; val.id = 'mv-' + f.k; b.appendChild(val);
    var pn = document.createElement('div'); pn.className = 'multi-painel'; pn.id = 'mp-' + f.k; pn.hidden = true; pn.setAttribute('role', 'group'); pn.setAttribute('aria-labelledby', 'l-' + f.k);
    valores.forEach(function (v) {
      var l = document.createElement('label'), c = document.createElement('input'), t = document.createElement('span'), n = document.createElement('span');
      l.className = 'op'; c.type = 'checkbox'; c.value = v; t.textContent = (rotulos && rotulos[v]) || v; n.className = 'n';
      c.addEventListener('change', function () {
        S[f.k] = valores.filter(function (x) { return m.ops[x].c.checked; }); pagina = 1; mostrar();
      });
      l.appendChild(c); l.appendChild(t); l.appendChild(n); pn.appendChild(l); m.ops[v] = { c: c, n: n, l: l };
    });
    b.addEventListener('click', function () {
      var abrir = pn.hidden; fecharTodos(abrir ? m : null); pn.hidden = !abrir; b.setAttribute('aria-expanded', abrir ? 'true' : 'false');
    });
    raiz.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !pn.hidden) { pn.hidden = true; b.setAttribute('aria-expanded', 'false'); b.focus(); e.stopPropagation(); } });
    raiz.addEventListener('focusout', function (e) { if (!pn.hidden && e.relatedTarget && !raiz.contains(e.relatedTarget)) { pn.hidden = true; b.setAttribute('aria-expanded', 'false'); } });
    raiz.appendChild(b); raiz.appendChild(pn); m.botao = b; m.painel = pn; m.val = val; multis[f.k] = m;
  }
  function atualizarMulti(m, q) {
    var f = m.f, base = consulta(f.k, q), sel = S[f.k];
    m.valores.forEach(function (v) {
      var o = m.ops[v], n = base.filter(function (r) { return casa[f.k](r, v); }).length, on = tem(sel, v);
      o.c.checked = on; o.n.textContent = fmt(n); o.c.disabled = n === 0 && !on; o.l.classList.toggle('zero', n === 0);
    });
    m.val.textContent = sel.length === 0 ? f.todos : (sel.length === 1 ? rotuloValor(f.k, sel[0]) : fmt(sel.length) + ' selecionados');
  }
  var rotuloValor = function (k, v) { return k === 'autor' && v === 'outros' ? OUTROS : k === 'fase' ? (ROT[v] || v) : v; };

  // ---------- filtros ativos (um botão por seleção, com remoção individual)
  function ativos() {
    var l = [];
    FAC.forEach(function (f) {
      S[f.k].forEach(function (v) {
        var t = f.k === 'partido' ? v + ' ' + POS[S.posicao] : f.rot + ': ' + rotuloValor(f.k, v);
        l.push({ t: t, r: function () { S[f.k] = S[f.k].filter(function (x) { return x !== v; }); } });
      });
    });
    if (S.de || S.ate) {
      var t = DT[S.dt] + ': ' + (S.de && S.ate ? 'de ' + data(S.de) + ' a ' + data(S.ate) : S.de ? 'desde ' + data(S.de) : 'até ' + data(S.ate));
      l.push({ t: t, r: function () { el('f-de').value = ''; el('f-ate').value = ''; } });
    }
    var ul = el('ativos'); ul.innerHTML = ''; ul.hidden = !l.length;
    l.forEach(function (a) {
      var li = document.createElement('li'), b = document.createElement('button'), x = document.createElement('span');
      b.type = 'button'; b.setAttribute('aria-label', 'Remover filtro: ' + a.t); b.appendChild(document.createTextNode(a.t)); x.setAttribute('aria-hidden', 'true'); x.textContent = '✕'; b.appendChild(x);
      b.addEventListener('click', function () { a.r(); pagina = 1; mostrar(); el('resumo').focus({ preventScroll: true }); });
      li.appendChild(b); ul.appendChild(li);
    });
    return l.length;
  }

  function chips(base) {
    var c = el('chips'); c.innerHTML = '';
    [['', 'Todas']].concat(chipsDef).forEach(function (d) {
      var n = d[0] ? base.filter(function (r) { return (r.d || 'em_curso') === d[0]; }).length : base.length;
      var on = d[0] ? tem(S.estado, d[0]) : S.estado.length === 0;
      var li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button'; b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.appendChild(document.createTextNode(d[1] + ' ')); var s = document.createElement('b'); s.textContent = fmt(n); b.appendChild(s);
      b.addEventListener('click', function () {
        if (!d[0]) S.estado = []; else S.estado = on ? S.estado.filter(function (x) { return x !== d[0]; }) : S.estado.concat(d[0]);
        pagina = 1; mostrar();
      });
      li.appendChild(b); c.appendChild(li);
    });
  }

  function botao(txt, alvo, desativado, rotulo, nav) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.disabled = desativado; b.setAttribute('aria-label', rotulo);
    b.addEventListener('click', function () { pagina = alvo; mostrar(true); }); nav.appendChild(b);
  }

  // Etapas do percurso (mesma divisão da página da proposta): bolinhas nos cartões, com etiqueta de etapa e data
  var AGENDA = null;
  var ETAPAS = ['Entrada', 'Comissão', 'Debate', 'Votação', 'Fim do processo'];
  var ETAPA_DO_MARCO = { entrada: 0, admitida: 0, em_comissao: 1, debate: 2, votada_generalidade: 3, votada_final: 3, publicada: 4, encerrada: 4 };
  function etapas(r) {
    var atual = ETAPA_DO_MARCO[r.m]; if (atual === undefined) return null;
    var ol = document.createElement('div'); ol.className = 'et'; ol.setAttribute('aria-hidden', 'true');
    ETAPAS.forEach(function (nome, i) {
      var li = document.createElement('span'), d = r.et && r.et[i];
      li.className = i < atual ? 'feita' : i === atual ? 'atual' : '';
      li.setAttribute('data-tip', nome + ' · ' + (d ? data(d) : i > atual ? 'sem registo oficial' : 'sem registo'));
      if (i === 4 && (r.d === 'aprovada' || r.d === 'rejeitada')) { li.className += ' fim'; li.textContent = r.d === 'aprovada' ? '✓' : '✕'; }
      ol.appendChild(li);
    });
    var rot = document.createElement('span'); rot.className = 'et-rot'; ol.appendChild(rot);
    var mostra = function (e) { var t = e.target.closest ? e.target.closest('[data-tip]') : null; rot.textContent = t ? t.getAttribute('data-tip') : ''; };
    ol.addEventListener('mouseover', mostra); ol.addEventListener('click', mostra); ol.addEventListener('mouseleave', function () { rot.textContent = ''; });
    return ol;
  }

  function mostrar(deslocar) {
    lerControlos();
    var q = norm(S.q).split(/\s+/).filter(Boolean), pp = parseInt(S.pp, 10) || 10, ord = S.ordem;
    var invertido = S.de && S.ate && S.de > S.ate;
    var porEstado = invertido ? [] : consulta('estado', q), L = invertido ? [] : consulta(null, q).sort(function (a, b) { return (b[ord] || '').localeCompare(a[ord] || ''); });
    var paginas = Math.max(1, Math.ceil(L.length / pp)); if (pagina > paginas) pagina = paginas;
    var ini = (pagina - 1) * pp, fim = Math.min(ini + pp, L.length), ul = el('lista'), frag = document.createDocumentFragment();
    chips(porEstado);
    FAC.forEach(function (f) { atualizarMulti(multis[f.k], q); });
    L.slice(ini, fim).forEach(function (r) {
      var li = document.createElement('li'), sc = r.d || 'em_curso';
      li.innerHTML = '<div class="li-data"><span class="rot">Última fase</span><time></time></div><div class="li-topo"><span class="selo ' + sc + '"></span><span class="tipo"></span></div><h3><a></a></h3><p class="meta"><span class="m-prop"></span><span class="m-ent"></span><span class="m-fase"></span><span class="m-com"></span></p><p class="meta m-seg"><span class="m-etapa"></span><span class="m-prox"></span></p>';
      li.querySelector('.selo').textContent = estado(r); li.querySelector('.tipo').textContent = r.t + ' ' + (r.n || '');
      var a = li.querySelector('a'); a.href = '/p/' + r.id + '/'; a.textContent = r.ti.replace(/\s+/g, ' ').trim();
      li.querySelector('.m-prop').textContent = 'Proponentes: ' + (r.a.length ? r.a.join(', ') : 'não indicado');
      li.querySelector('.m-ent').textContent = 'Entrada: ' + data(r.e); li.querySelector('.li-data time').textContent = data(r.u); li.querySelector('.m-fase').textContent = 'Última fase: ' + data(r.u);
      var c = li.querySelector('.m-com'); if (r.c) c.textContent = r.c; else c.remove();
      var ea = ETAPA_DO_MARCO[r.m], se = li.querySelector('.m-etapa'), sp = li.querySelector('.m-prox');
      if (ea === undefined) se.remove(); else se.textContent = 'Etapa atual: ' + ETAPAS[ea];
      if (r.d) sp.textContent = 'Próximo evento: processo concluído';
      else if (AGENDA === null) sp.remove();
      else { var ag = AGENDA[r.id]; sp.textContent = 'Próximo evento: ' + (ag ? 'Plenário a ' + data(ag.split('|')[0]) + (ag.indexOf('|v') > 0 ? ' (dia com votações)' : '') : 'sem data na agenda oficial'); }
      var et = etapas(r); if (et) li.querySelector('h3').insertAdjacentElement('afterend', et);
      frag.appendChild(li);
    });
    if (!L.length && !invertido) {
      var vz = document.createElement('li'); vz.className = 'vazio';
      vz.innerHTML = '<p><strong>Sem resultados.</strong></p><p class="mut">Experimente «Limpar filtros», escolher «Todas» nos estados ou procurar por outra palavra.</p>'; frag.appendChild(vz);
    }
    ul.innerHTML = ''; ul.appendChild(frag); ul.removeAttribute('data-inicial');
    var filtrado = L.length !== dados.length;
    el('resumo').textContent = invertido ? 'A data inicial é posterior à data final.'
      : L.length ? 'A mostrar ' + fmt(ini + 1) + '–' + fmt(fim) + ' de ' + fmt(L.length) + (filtrado ? ' filtradas · ' + fmt(dados.length) + ' no total' : ' propostas')
      : 'Nenhuma proposta com estes filtros · ' + fmt(dados.length) + ' no total';
    var nav = el('pag'); nav.innerHTML = ''; nav.hidden = paginas < 2;
    if (paginas > 1) {
      botao('«', 1, pagina === 1, 'Primeira página', nav); botao('‹ Anterior', pagina - 1, pagina === 1, 'Página anterior', nav);
      var s = document.createElement('span'); s.className = 'atual'; s.textContent = 'Página ' + fmt(pagina) + ' de ' + fmt(paginas); nav.appendChild(s);
      botao('Seguinte ›', pagina + 1, pagina === paginas, 'Página seguinte', nav); botao('»', paginas, pagina === paginas, 'Última página', nav);
    }
    var nAtivos = ativos();
    el('f-limpar').hidden = !(nAtivos || S.estado.length || S.q);
    var semPartido = !S.partido.length; el('f-vposicao').disabled = semPartido;
    el('f-ate').min = S.de || ''; el('f-de').max = S.ate || '';
    escreverEndereco();
    if (deslocar) { var r = el('resumo'); r.scrollIntoView({ block: 'center' }); r.focus({ preventScroll: true }); }
  }

  function limpar() {
    FAC.forEach(function (f) { S[f.k] = []; }); S.estado = [];
    el('f-q').value = ''; el('f-de').value = ''; el('f-ate').value = ''; el('f-vposicao').value = 'favor'; el('f-dtipo').value = 'u';
    pagina = 1; mostrar();
  }

  // atalhos relativos ao último dia com dados (não à data de hoje, para nunca darem uma lista vazia por atraso da fonte)
  function atalho(a) {
    var fim = ref || new Date().toISOString().slice(0, 10), d = new Date(fim + 'T00:00:00Z'), ini;
    if (a === 'ano') ini = fim.slice(0, 4) + '-01-01';
    else { d.setUTCDate(d.getUTCDate() - (parseInt(a, 10) - 1)); ini = d.toISOString().slice(0, 10); }
    el('f-de').value = ini; el('f-ate').value = fim; pagina = 1; mostrar();
  }

  function iniciar(d) {
    dados = d;
    try { partidos = JSON.parse(el('filtros').getAttribute('data-partidos') || '[]'); } catch (e) { partidos = []; }
    ref = el('filtros').getAttribute('data-ref') || '';
    try { AGENDA = el('filtros').hasAttribute('data-agenda') ? JSON.parse(el('filtros').getAttribute('data-agenda')) : null; } catch (e) { AGENDA = null; }
    var vp = partidos.filter(function (p) { return dados.some(function (r) { return r.p[p]; }); });
    criarMulti(FAC[0], partidos.concat(['Governo', 'outros']), { outros: OUTROS });
    criarMulti(FAC[1], unicos('t')); criarMulti(FAC[2], unicos('c')); criarMulti(FAC[3], vp.length ? vp : partidos);
    criarMulti(FAC[4], ['entrada', 'admitida', 'em_comissao', 'debate', 'votada_generalidade', 'votada_final', 'publicada', 'encerrada'].filter(function (m) { return dados.some(function (r) { return r.m === m; }); }), ROT);
    lerEndereco();
    var reiniciar = function () { pagina = 1; mostrar(); };
    el('f-q').addEventListener('input', atrasar(reiniciar, 220));
    ['f-vposicao', 'f-dtipo', 'f-de', 'f-ate', 'f-ordem', 'f-pp'].forEach(function (id) { el(id).addEventListener('change', reiniciar); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-atalho]'), function (b) { b.addEventListener('click', function () { atalho(b.getAttribute('data-atalho')); }); });
    el('f-limpar').addEventListener('click', limpar);
    document.addEventListener('click', function (e) { if (!e.target.closest || !e.target.closest('.multi')) fecharTodos(null); });
    if (S.comissao.length || S.partido.length || el('f-de').value || el('f-ate').value) el('mais-filtros').open = true;
    mostrar();
  }
  fetch('/indice.json').then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(iniciar, function () { el('resumo').textContent = 'Não foi possível carregar as propostas. Tente novamente mais tarde.'; });
})();
