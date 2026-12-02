/* ============================================================
   财务块强制渲染补丁 (finance_fix.js)
   用法：在 index.html 中，app.js 的 <script> 之后加一行：
        <script src="finance_fix.js"></script>
   作用：不依赖 findByName('宁德时代') 焦点匹配、也不依赖 HAS_FINANCIAL
        边方向，只要 graph.json 里存在 FinancialSnapshot 节点就渲染
        KPI 卡 + 五年明细表。彻底绕开"未匹配到焦点企业"空态。
   ============================================================ */
(function () {
  'use strict';

  function getGraph() {
    if (window.GRAPH_DATA) return window.GRAPH_DATA;
    // 兼容可能的其它挂载名
    if (window.__GRAPH__) return window.__GRAPH__;
    return null;
  }

  function pv(n, key) {
    if (!n) return null;
    if (n[key] !== undefined && n[key] !== null && n[key] !== '') return n[key];
    var p = n.props || n.properties || {};
    if (p[key] !== undefined && p[key] !== null && p[key] !== '') return p[key];
    return null;
  }

  // 金额原值 -> 亿元
  function toYi(raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    var s = String(raw).replace(/,/g, '').replace(/"/g, '').trim();
    var v = parseFloat(s);
    if (isNaN(v)) return null;
    return v / 1e8;
  }

  function fmt(v, digits) {
    if (v === null || v === undefined) return '—';
    return Number(v).toFixed(digits === undefined ? 2 : digits);
  }

  function renderFinance() {
    var G = getGraph();
    if (!G || !G.nodes) return;

    // 1) 抓所有财务快照（不管名字、不管边）
    var snaps = G.nodes.filter(function (n) {
      return (n.label === 'FinancialSnapshot') ||
             (Array.isArray(n.labels) && n.labels.indexOf('FinancialSnapshot') >= 0);
    });
    // 2) 只留有营收的，按年份倒序
    var rows = snaps
      .filter(function (n) { return pv(n, 'revenue_raw') !== null; })
      .map(function (n) {
        return {
          year: pv(n, 'year'),
          revYi: toYi(pv(n, 'revenue_raw')),
          revRaw: pv(n, 'revenue_raw'),
          debt: pv(n, 'debt_ratio'),
          roe: pv(n, 'roe'),
          src: pv(n, 'source_file') || '财务数据.xlsx'
        };
      })
      .filter(function (r) { return r.year; })
      .sort(function (a, b) { return (b.year || 0) - (a.year || 0); });

    // 精确锚定：app.js 里财务卡片是 <div class="fin-card">，标题 .fin-card-title 含"财务概况"
    var host = null;
    var cards = document.querySelectorAll('.fin-card');
    for (var i = 0; i < cards.length; i++) {
      var ttl = cards[i].querySelector('.fin-card-title');
      if (ttl && (ttl.textContent || '').indexOf('财务概况') >= 0) { host = cards[i]; break; }
    }
    // 兜底：任何含"财务概况"文字的元素，向上找 .fin-card
    if (!host) {
      var all = document.querySelectorAll('div');
      for (var j = 0; j < all.length; j++) {
        if ((all[j].textContent || '').indexOf('财务概况') >= 0 &&
            (all[j].textContent || '').length < 60) {
          host = all[j].closest('.fin-card') || all[j];
          break;
        }
      }
    }
    if (!host) return;
    // 绝不碰导航：若定位到的容器在 nav/header 内，放弃
    if (host.closest('nav') || host.closest('header')) return;
    // 已有渲染结果则跳过，避免重复插入
    if (host.querySelector('.fin-kpi-row')) return;

    if (!rows.length) {
      var empty = host.querySelector('.finance-empty') || host;
      if (empty) empty.innerHTML = '<p style="color:#999">财务快照节点存在但无营收字段，请检查 revenue_raw。</p>';
      return;
    }

    // KPI 卡（取最新年 & 上一年算同比）
    var latest = rows[0];
    var prev = rows[1];
    var yoy = (latest.revYi && prev && prev.revYi)
      ? ((latest.revYi - prev.revYi) / prev.revYi * 100) : null;

    var kpi =
      '<div class="fin-kpi-row" style="display:flex;gap:16px;margin:12px 0 18px;flex-wrap:wrap">' +
        kpiCard('最新年度营收', fmt(latest.revYi) + ' 亿元', (latest.year || '') + ' 年') +
        kpiCard('营收同比', yoy === null ? '—' : (fmt(yoy) + ' %'), yoy === null ? '' : (yoy >= 0 ? '↑' : '↓')) +
        kpiCard('资产负债率', latest.debt === null ? '—' : fmt(latest.debt) + ' %', (latest.year || '') + ' 年') +
        kpiCard('ROE', latest.roe === null ? '—' : fmt(latest.roe) + ' %', latest.roe === null ? '原表未提供' : (latest.year || '') + ' 年') +
      '</div>';

    // 明细表
    var tbl =
      '<table class="fin-table" style="width:100%;border-collapse:collapse">' +
      '<thead><tr style="background:#f4f6fa;color:#556">' +
        '<th style="padding:8px;text-align:left">年度</th>' +
        '<th style="padding:8px;text-align:right">营业收入(亿元)</th>' +
        '<th style="padding:8px;text-align:right">资产负债率(%)</th>' +
        '<th style="padding:8px;text-align:right">ROE(%)</th>' +
        '<th style="padding:8px;text-align:left">来源</th>' +
      '</tr></thead><tbody>';
    rows.forEach(function (r, i) {
      var bg = i % 2 ? '#fff' : '#fafbfd';
      tbl += '<tr style="background:' + bg + ';border-top:1px solid #eef1f6">' +
        '<td style="padding:8px">' + r.year + ' 年</td>' +
        '<td style="padding:8px;text-align:right">' + fmt(r.revYi) + '</td>' +
        '<td style="padding:8px;text-align:right">' + (r.debt === null ? '—' : fmt(r.debt)) + '</td>' +
        '<td style="padding:8px;text-align:right">' + (r.roe === null ? '—' : fmt(r.roe)) + '</td>' +
        '<td style="padding:8px;color:#8a94a6">' + r.src + '</td>' +
      '</tr>';
    });
    tbl += '</tbody></table>';

    var note = '<p style="color:#8a94a6;font-size:12px;margin:8px 0 0">' +
      '金额按原值÷1e8 换算为亿元（单位待确认）；ROE 原表未提供时显示 —。可回溯 source_file 溯源。</p>';

    // 保留标题 .fin-card-title，只替换其后的内容；删掉空态提示段落
    var titleEl = host.querySelector('.fin-card-title');
    var emptyP = null;
    var ps = host.querySelectorAll('p, .fin-empty, .empty');
    for (var k = 0; k < ps.length; k++) {
      if ((ps[k].textContent || '').indexOf('未匹配到') >= 0 ||
          (ps[k].textContent || '').indexOf('暂无') >= 0) { emptyP = ps[k]; break; }
    }
    if (emptyP) emptyP.remove();
    var oldKpi = host.querySelector('.fin-kpi-row');
    if (oldKpi) oldKpi.remove();
    var oldTbl = host.querySelector('.fin-table');
    if (oldTbl) oldTbl.remove();

    var box = document.createElement('div');
    box.innerHTML = kpi + tbl + note;
    if (titleEl && titleEl.parentNode === host) {
      titleEl.insertAdjacentElement('afterend', box);
    } else {
      host.insertBefore(box, host.firstChild);
    }
  }

  function kpiCard(label, value, sub) {
    return '<div style="flex:1;min-width:150px;background:#fff;border:1px solid #e6eaf0;border-radius:10px;padding:14px 16px;box-shadow:0 1px 3px rgba(0,0,0,.04)">' +
      '<div style="font-size:12px;color:#8a94a6">' + label + '</div>' +
      '<div style="font-size:22px;font-weight:700;color:#1a3a6b;margin:4px 0 2px">' + value + '</div>' +
      (sub ? '<div style="font-size:11px;color:#aab2c0">' + sub + '</div>' : '') +
    '</div>';
  }

  // 多时机尝试：DOM 就绪后、加载按钮点击后、以及延后兜底
  function boot() {
    renderFinance();
    var btn = document.getElementById('load-btn') ||
              Array.prototype.slice.call(document.querySelectorAll('button'))
                .filter(function (b) { return (b.textContent || '').indexOf('加载') >= 0; })[0];
    if (btn) btn.addEventListener('click', function () { setTimeout(renderFinance, 300); });
    setTimeout(renderFinance, 800);
    setTimeout(renderFinance, 2000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
