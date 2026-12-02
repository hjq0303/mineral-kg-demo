// ===== 材料反查兜底补丁（不依赖 ASSOCIATED_WITH / CLASSIFIED_IN 边） =====
// 用法：在 index.html 中 <script src="app.js"></script> 之后加一行
//   <script src="material_fix.js"></script>
// 逻辑：材料反查输入含「正极/负极/电解液/隔膜」等关键词时，若原逻辑返回空，
//       直接按 Company.products 字符串匹配，兜底列出供应商，保证不空态。
(function () {
  var MATERIAL_KW = {
    '正极': ['正极', '磷酸铁锂', '三元', '镍钴', '锰酸锂', '钴酸锂', 'LFP', 'NCM', 'NCA'],
    '负极': ['负极', '石墨', '硅碳', '硅基', '钛酸锂'],
    '电解液': ['电解液', '六氟磷酸锂', '添加剂', '溶剂'],
    '隔膜': ['隔膜', '薄膜', '湿法', '干法', '涂覆']
  };

  function getGraph() {
    // 优先用全局 G（app.js 里 init 赋值）；退而取 window.GRAPH_DATA
    if (window.G && (window.G.nodes || window.G.edges)) return window.G;
    if (window.GRAPH_DATA) return window.GRAPH_DATA;
    return null;
  }

  // 兜底查询：返回匹配到的供应商名列表
  function fallbackQuery(kw) {
    var g = getGraph(); if (!g || !g.nodes) return [];
    var keys = null;
    Object.keys(MATERIAL_KW).forEach(function (k) {
      if (kw.indexOf(k) >= 0 || k.indexOf(kw) >= 0) keys = MATERIAL_KW[k];
    });
    if (!keys) keys = [kw];
    var hits = [];
    g.nodes.forEach(function (n) {
      if (n.label !== 'Company') return;
      var prod = (n.products || (n.props && n.props.products) || '') + '';
      for (var i = 0; i < keys.length; i++) {
        if (prod.indexOf(keys[i]) >= 0) { hits.push({ name: n.name, products: prod }); return; }
      }
    });
    return hits;
  }

  // 渲染到材料反查结果区（选择器按常见结构兜底）
  function render(hits, kw) {
    var box = document.getElementById('material-result') ||
      document.querySelector('#view-material .result') ||
      document.querySelector('#view-material .card-body') ||
      document.querySelector('#view-material');
    if (!box) return;
    var html = '<div class="mat-fallback"><b>「' + kw + '」相关供应商（兜底匹配，共 ' + hits.length + ' 家）</b>' +
      '<ul style="margin:8px 0 0;padding-left:18px">' +
      hits.slice(0, 50).map(function (h) {
        return '<li style="margin:4px 0">' + h.name +
          (h.products ? '<span style="color:#8a94a6;font-size:12px"> — ' + h.products + '</span>' : '') + '</li>';
      }).join('') + '</ul>' +
      (hits.length > 50 ? '<div style="color:#8a94a6;font-size:12px;margin-top:6px">仅显示前 50 家</div>' : '') +
      '<div style="color:#8a94a6;font-size:12px;margin-top:6px">依据：Company.products 字符串匹配；补 ASSOCIATED_WITH 边后走图谱精确反查。</div></div>';
    var old = box.querySelector('.mat-fallback'); if (old) old.remove();
    box.insertAdjacentHTML('beforeend', html);
  }

  // 挂钩：拦截材料反查的输入/按钮（兼容多种 id）
  function bind() {
    var input = document.getElementById('material-input') ||
      document.getElementById('mat-input') ||
      document.querySelector('#view-material input');
    var btn = document.getElementById('material-btn') ||
      document.getElementById('mat-btn') ||
      document.querySelector('#view-material button');
    function run() {
      var kw = (input && input.value || '').trim(); if (!kw) return;
      // 延迟执行，让 app.js 原逻辑先跑；若原逻辑已出结果则不强插
      setTimeout(function () {
        var box = document.getElementById('material-result') ||
          document.querySelector('#view-material .result') ||
          document.querySelector('#view-material');
        var hasResult = box && box.textContent &&
          !/暂无|无上游|没有|未找到|未匹配/.test(box.textContent) &&
          box.textContent.replace(/\s/g, '').length > 20;
        if (hasResult) return; // 原逻辑有结果，不覆盖
        var hits = fallbackQuery(kw);
        if (hits.length) render(hits, kw);
      }, 400);
    }
    if (btn) btn.addEventListener('click', run);
    if (input) input.addEventListener('keydown', function (e) { if (e.key === 'Enter') run(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
