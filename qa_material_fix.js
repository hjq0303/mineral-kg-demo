/* qa_material_fix.js  v7 —— 复用 companiesByMaterial，问答页原地出答案，与材料反查页一致 */
(function () {
  'use strict';

  // 材料同义词：问句里出现即判定为"材料反查意图"
  var MATERIALS = ['正极材料', '负极材料', '电解液', '隔膜', '磷酸铁锂', '三元材料', '正极', '负极'];
  // 归一化到材料反查页常用的检索词
  function detectMaterial(q) {
    for (var i = 0; i < MATERIALS.length; i++) {
      if (q.indexOf(MATERIALS[i]) >= 0) return MATERIALS[i];
    }
    return null;
  }

  // 材料反查意图的问法特征（哪些供应商/哪些企业 关联X材料）
  function isMaterialIntent(q) {
    if (!q) return false;
    var kw = detectMaterial(q);
    if (!kw) return false;
    return /供应商|企业|公司|关联|涉及|哪些|有哪些/.test(q);
  }

  // 取企业名（companiesByMaterial 可能返回节点或字符串）
  function toName(x) {
    if (x == null) return null;
    if (typeof x === 'string') return x;
    return x.name || x.cn || x.label || null;
  }

  // 用材料反查页同一函数取数；失败则回退到图谱边手算（产品名含"正极"）
  function getCompanies(kw) {
    // 优先：直接复用 app.js 的全局函数，保证与材料反查页 15 家完全一致
    try {
      if (typeof window.companiesByMaterial === 'function') {
        var r = window.companiesByMaterial(kw);
        if (r && r.length) return r.map(toName).filter(Boolean);
      }
    } catch (e) {}
    // 回退：Product 名含关键词 + 归到对应 ChainPosition
    try {
      var g = window.GRAPH_DATA; if (!g) return [];
      var posIds = {};
      g.nodes.forEach(function (n) {
        if (n.label === 'ChainPosition' && (n.name || '').indexOf(kw.replace('材料', '')) >= 0) posIds[n.id] = 1;
      });
      var prod2pos = {}, comp2prod = {};
      g.edges.forEach(function (e) {
        if (e.relation === 'CLASSIFIED_IN') {
          var a = nodeOf(g, e.source), b = nodeOf(g, e.target);
          if (a && b && a.label === 'Product' && b.label === 'ChainPosition' && posIds[b.id]) prod2pos[a.id] = 1;
        }
        if (e.relation === 'ASSOCIATED_WITH') {
          var c = nodeOf(g, e.source), p = nodeOf(g, e.target);
          if (c && p && c.label === 'Company' && p.label === 'Product') (comp2prod[c.id] = comp2prod[c.id] || []).push(p.id);
        }
      });
      var out = [];
      Object.keys(comp2prod).forEach(function (cid) {
        var hit = comp2prod[cid].some(function (pid) {
          var pn = (nodeOf(g, pid).name || '');
          return prod2pos[pid] && pn.indexOf(kw.replace('材料', '')) >= 0;
        });
        if (hit) { var n = nodeOf(g, Number(cid)); if (n && n.name) out.push(n.name); }
      });
      return out;
    } catch (e2) { return []; }
  }

  function nodeOf(g, id) { return g.nodes.find(function (n) { return n.id === id; }); }

  function buildAnswer(kw, names) {
    var head = '关联「' + kw.replace('材料', '') + '」材料的供应商共 ' + names.length +
      ' 家（与「材料反查」页 CQ04 同一口径：Company→Product→ChainPosition，产品名直含口径）：\n';
    var body = names.map(function (n, i) { return (i + 1) + '. ' + n; }).join('\n');
    return head + body;
  }

  // 把答案写进问答区最后一条 bot 气泡（原地替换 31 家 / 空态）
  function renderInPlace(text) {
    var log = document.getElementById('qa-log') || document.querySelector('.qa-log') ||
      document.querySelector('#qa-area') || document.querySelector('.chat-area');
    if (!log) return false;
    var bubbles = log.querySelectorAll('.bot, .msg-bot, .answer, .qa-bot, .bubble.bot');
    var target = bubbles.length ? bubbles[bubbles.length - 1] : null;
    if (!target) return false;
    if (target.getAttribute('data-fix') === 'v7') return true;
    target.setAttribute('data-fix', 'v7');
    // 保留气泡样式，只换正文，换行转 <br>
    target.innerHTML = text.replace(/\n/g, '<br>');
    return true;
  }

  // 兜底：新建一个气泡（当找不到原气泡时）
  function appendBubble(text) {
    var log = document.getElementById('qa-log') || document.querySelector('.qa-log') ||
      document.querySelector('#qa-area') || document.querySelector('.chat-area');
    if (!log) return;
    var div = document.createElement('div');
    div.className = 'bot qa-fix-v7';
    div.setAttribute('data-fix', 'v7');
    div.style.cssText = 'background:#eef3fb;padding:10px 14px;border-radius:8px;margin:8px 0;line-height:1.7;';
    div.innerHTML = text.replace(/\n/g, '<br>');
    log.appendChild(div);
  }

  function handle(q) {
    if (!isMaterialIntent(q)) return false;
    var kw = detectMaterial(q);
    var names = getCompanies(kw);
    if (!names.length) return false;
    var text = buildAnswer(kw, names);
    if (!renderInPlace(text)) appendBubble(text);
    return true;
  }

  // 1) 监听问答区变化：原答案(31家/空态)一渲染就原地替换
  function observe() {
    var log = document.getElementById('qa-log') || document.querySelector('.qa-log') ||
      document.querySelector('#qa-area') || document.querySelector('.chat-area');
    if (!log) { setTimeout(observe, 500); return; }
    var lastQ = '';
    var mo = new MutationObserver(function () {
      // 找最近一条用户问题
      var us = log.querySelectorAll('.user, .msg-user, .qa-user, .bubble.user');
      if (us.length) lastQ = us[us.length - 1].textContent || '';
      if (isMaterialIntent(lastQ)) {
        // 等原 answer 渲染完再覆盖
        setTimeout(function () { handle(lastQ); }, 120);
      }
    });
    mo.observe(log, { childList: true, subtree: true, characterData: true });
  }

  // 2) 拦截提问按钮 / 回车，拿到当次问题
  function bindAsk() {
    var btn = document.getElementById('qa-btn') || document.getElementById('ask-btn') ||
      Array.prototype.slice.call(document.querySelectorAll('button')).filter(function (b) { return /提问|搜索|问/.test(b.textContent); })[0];
    var input = document.getElementById('qa-input') || document.getElementById('ask-input') ||
      document.querySelector('input[type=text]');
    if (btn && input) {
      btn.addEventListener('click', function () { setTimeout(function () { handle(input.value || ''); }, 200); }, true);
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') setTimeout(function () { handle(input.value || ''); }, 200); }, true);
    }
  }

  function init() { observe(); bindAsk(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
