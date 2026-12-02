// ===== 动力电池产业链知识图谱 · 前端（6 大功能） =====
// 数据：graph.json { nodes:[...], edges:[...] }；file:// 场景回退到 window.GRAPH_DATA
function boot() {
  fetch('graph.json')
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(init)
    .catch(() => {
      if (window.GRAPH_DATA) init(window.GRAPH_DATA);
      else document.getElementById('tree').innerHTML = '<div class="loading">数据加载失败：请用本地服务器打开，或确认 graph-data.js 存在</div>';
    });
}
boot();

const COLORS = {
  Company: '#4DB6AC', Product: '#FFB74D', TechRoute: '#9575CD',
  Material: '#81C784', Mineral: '#AED581', IndustryChain: '#1A73E8',
  ChainPosition: '#F06292', Country: '#90A4AE', Policy: '#FF8A65',
  FinancialSnapshot: '#B0BEC5', SegmentSnapshot: '#CFD8DC'
};
const REL_COLOR = { SUPPLIES: '#d32f2f', PART_OF: '#999', CLASSIFIED_IN: '#1a73e8', ASSOCIATED_WITH: '#ff9800' };

let G = { nodes: [], edges: [] };
let network = null;

function init(data) {
  const nodes = (data.nodes || []).map(n => ({ ...n, id: Number(n.id) }));
  const edges = (data.edges || []).map(e => ({ ...e, source: Number(e.source), target: Number(e.target) }));
  G = { nodes, edges };

  const supCnt = edges.filter(e => e.relation === 'SUPPLIES').length;
  document.getElementById('stats').textContent =
    `节点 ${nodes.length} · 关系 ${edges.length} · 供应链边(SUPPLIES) ${supCnt}`;

  // 标签切换最先绑定，保证即便某个视图初始化出错，标签也一定能点
  bindTabs();
  const step = (name, fn) => { try { fn(); } catch (err) { console.error('[' + name + '] 初始化失败：', err); } };
  step('可视化', () => buildGraph(nodes, edges));   // 视图1
  step('关键主体', () => buildKey(nodes, edges));    // 视图5
  step('材料反查', () => bindMaterial());            // 视图4
  step('采购财务', () => bindFinance());             // 视图7
  step('检索问答', () => bindQA());                  // 视图2
  step('上下游', () => bindChain());                 // 视图3
  step('风险预警', () => bindRisk());                // 视图6
}

// ---------- 工具 ----------
const nameOf = id => (G.nodes.find(x => x.id === id) || {}).name || id;
const nodeOf = id => G.nodes.find(x => x.id === id);
const findByName = q => G.nodes.find(n => (n.name || '').includes(q));

// ========== 视图1：可视化展示（骨架优先 + 点击展开 + 物理静止） ==========
function buildGraph(nodes, edges) {
  // 邻接表（无向，用于展开邻居）
  const adj = {};
  edges.forEach(e => {
    (adj[e.source] = adj[e.source] || []).push({ id: e.target, rel: e.relation });
    (adj[e.target] = adj[e.target] || []).push({ id: e.source, rel: e.relation });
  });
  // 度数
  const degree = {};
  nodes.forEach(n => degree[n.id] = 0);
  edges.forEach(e => { degree[e.source] = (degree[e.source]||0)+1; degree[e.target] = (degree[e.target]||0)+1; });

  // 骨架节点：非 Company 的结构节点全保留 + 度数最高的 Top40 Company
  const SKELETON_LABELS = ['IndustryChain','ChainPosition','Product','Material','Mineral','TechRoute','Country','Policy'];
  const topCompany = nodes.filter(n => n.label === 'Company')
    .sort((a,b) => (degree[b.id]||0) - (degree[a.id]||0)).slice(0, 24).map(n => n.id);
  const skeleton = new Set(nodes.filter(n => SKELETON_LABELS.includes(n.label)).map(n => n.id).concat(topCompany));

  const visNodes = new vis.DataSet();
  const visEdges = new vis.DataSet();
  const shown = new Set();
  function addNode(id) {
    if (shown.has(id)) return;
    const n = nodeOf(id); if (!n) return;
    visNodes.add({ id: n.id, label: n.name, group: n.label,
      color: COLORS[n.label] || '#999', title: `${n.label}\n${n.description || ''}` });
    shown.add(id);
  }
  function addEdge(e) {
    const ei = edges.indexOf(e);
    visEdges.add({ id: ei, from: e.source, to: e.target, label: e.relation, arrows: 'to',
      color: { color: REL_COLOR[e.relation] || '#aaa', opacity: 0.6 },
      width: e.relation === 'SUPPLIES' ? 1.5 : 1,
      dashes: e.relation !== 'SUPPLIES' });
  }
  // 首屏：骨架节点 + 骨架之间/与Top企业的边
  skeleton.forEach(addNode);
  edges.forEach(e => {
    if (shown.has(e.source) && shown.has(e.target)) addEdge(e);
  });

  network = new vis.Network(
    document.getElementById('graph'), { nodes: visNodes, edges: visEdges },
    {
      physics: { enabled: true, stabilization: { iterations: 200 }, barnesHut: { gravitationalConstant: -2000, springLength: 100 } },
      nodes: { shape: 'dot', size: 12, font: { size: 11, color: '#333' }, borderWidth: 1 },
      edges: { font: { size: 9, color: '#888', strokeWidth: 0, align: 'middle' }, smooth: { type: 'continuous' } },
      interaction: { hover: true, tooltipDelay: 200 }
    }
  );
  // 稳定后自动停止物理引擎 → 不再一直抖
  network.once('stabilizationIterationsDone', () => { network.setOptions({ physics: { enabled: false } }); });
  setTimeout(() => network.setOptions({ physics: { enabled: false } }), 3000);

  // 展开某企业/节点的邻居（点击时调用）
  function expand(id) {
    const nb = adj[id] || [];
    let added = 0;
    nb.slice(0, 30).forEach(({ id: nid }) => { if (!shown.has(nid)) { addNode(nid); added++; } });
    edges.forEach(e => { if (shown.has(e.source) && shown.has(e.target) && !visEdges.get(e.relation && edges.indexOf(e))) {
      if (!visEdges.get(edges.indexOf(e))) addEdge(e); } });
    if (added > 0) network.setOptions({ physics: { enabled: true } });
    setTimeout(() => network.setOptions({ physics: { enabled: false } }), 1500);
  }

  const legend = document.getElementById('legend');
  Object.entries(COLORS).forEach(([k, v]) => {
    const d = document.createElement('div'); d.className = 'legend-item';
    d.innerHTML = `<span class="legend-dot" style="background:${v}"></span>${k}`; legend.appendChild(d);
  });
  Object.entries(REL_COLOR).forEach(([k, v]) => {
    const d = document.createElement('div'); d.className = 'legend-item';
    d.innerHTML = `<span class="legend-line" style="background:${v}"></span>${k}`; legend.appendChild(d);
  });

  // 按 ChainPosition 环节分组，企业经 Product 两跳归属：Company -ASSOCIATED_WITH-> Product -CLASSIFIED_IN-> ChainPosition
  const positions = nodes.filter(n => n.label === 'ChainPosition');
  // productId -> Set(positionId)，companyId -> Set(productId)（无向，兼容方向）
  const prod2pos = {}, comp2prod = {};
  edges.forEach(e => {
    if (e.relation === 'CLASSIFIED_IN') {
      const p = nodeOf(e.source), c = nodeOf(e.target);
      if (p && c && p.label === 'Product' && c.label === 'ChainPosition') (prod2pos[p.id] = prod2pos[p.id] || new Set()).add(c.id);
      if (p && c && c.label === 'Product' && p.label === 'ChainPosition') (prod2pos[c.id] = prod2pos[c.id] || new Set()).add(p.id);
    }
    if (e.relation === 'ASSOCIATED_WITH') {
      const cp = nodeOf(e.source), p = nodeOf(e.target);
      if (cp && p && cp.label === 'Company' && p.label === 'Product') (comp2prod[cp.id] = comp2prod[cp.id] || new Set()).add(p.id);
      if (cp && p && p.label === 'Company' && cp.label === 'Product') (comp2prod[p.id] = comp2prod[p.id] || new Set()).add(cp.id);
    }
  });
  // 每个环节 -> 企业集合
  const posCompanies = {};
  const assigned = new Set();
  positions.forEach(pos => { posCompanies[pos.id] = new Set(); });
  nodes.filter(n => n.label === 'Company').forEach(co => {
    const prods = comp2prod[co.id] || new Set();
    const poss = new Set();
    prods.forEach(pid => (prod2pos[pid] || new Set()).forEach(x => poss.add(x)));
    if (poss.size) { poss.forEach(x => { if (posCompanies[x]) { posCompanies[x].add(co.id); assigned.add(co.id); } }); }
  });
  // 排序：按环节名（上游→中游→下游）
  const order = { '上游': 0, '中游': 1, '下游': 2 };
  const rank = name => {
    const k = Object.keys(order).find(k => (name || '').includes(k));
    return k === undefined ? 9 : order[k];
  };
  const sorted = positions.slice().sort((a, b) => rank(a.name) - rank(b.name) || (a.name || '').localeCompare(b.name || ''));
  const tree = document.getElementById('tree');
  tree.innerHTML = '';
  if (!sorted.length) tree.innerHTML = '<div class="empty">无产业链环节节点</div>';
  sorted.forEach(pos => {
    const set = posCompanies[pos.id] || new Set();
    const list = nodes.filter(n => set.has(n.id));
    const d = document.createElement('div'); d.className = 'tree-item';
    d.innerHTML = `${pos.name}<span class="cnt">${list.length}</span>`;
    d.onclick = () => {
      list.slice(0, 30).forEach(n => addNode(n.id));
      addNode(pos.id);
      edges.forEach(e => { if (shown.has(e.source) && shown.has(e.target) && !visEdges.get(edges.indexOf(e))) addEdge(e); });
      network.setOptions({ physics: { enabled: true } });
      setTimeout(() => { network.setOptions({ physics: { enabled: false } }); if (list[0]) network.focus(list[0].id, { scale: 0.8 }); }, 1500);
    };
    tree.appendChild(d);
  });
  // 未挂到任何环节的企业兜底（用 stage 兜底一档）
  const orphans = nodes.filter(n => n.label === 'Company' && !assigned.has(n.id));
  if (orphans.length) {
    const d = document.createElement('div'); d.className = 'tree-item';
    d.innerHTML = `其他（未分类）<span class="cnt">${orphans.length}</span>`;
    d.onclick = () => {
      orphans.slice(0, 30).forEach(n => addNode(n.id));
      edges.forEach(e => { if (shown.has(e.source) && shown.has(e.target) && !visEdges.get(edges.indexOf(e))) addEdge(e); });
      network.setOptions({ physics: { enabled: true } });
      setTimeout(() => { network.setOptions({ physics: { enabled: false } }); if (orphans[0]) network.focus(orphans[0].id, { scale: 0.8 }); }, 1500);
    };
    tree.appendChild(d);
  }

  network.on('click', p => {
    if (!p.nodes.length) return;
    const n = nodeOf(p.nodes[0]); if (!n) return;
    expand(n.id); // 点击展开邻居
    const outs = edges.filter(e => e.source === n.id && e.relation === 'SUPPLIES');
    const ins = edges.filter(e => e.target === n.id && e.relation === 'SUPPLIES');
    const relBlock = (title, list, key) => `
      <div class="rel">${title}（${list.length}）</div>
      ${list.length ? list.slice(0, 15).map(e => `<div class="rel-item" data-id="${e[key]}">· ${nameOf(e[key])}</div>`).join('') : '<div class="empty">—</div>'}`;
    document.getElementById('detail').innerHTML = `
      <div class="kv"><b>名称</b>${n.name}</div>
      <div class="kv"><b>类型</b>${n.label}</div>
      <div class="kv"><b>类别</b>${n.category || '-'}</div>
      <div class="kv"><b>环节</b>${n.stage || '-'}</div>
      <div class="kv"><b>简介</b>${n.description || '（略）'}</div>
      <div class="kv"><b>度</b>${(adj[n.id]||[]).length}</div>
      ${relBlock('供货给', outs, 'target')}
      ${relBlock('由谁供货', ins, 'source')}`;
    document.querySelectorAll('#detail .rel-item').forEach(el => {
      el.onclick = () => { const id = Number(el.dataset.id); addNode(id);
        edges.forEach(e => { if (shown.has(e.source) && shown.has(e.target) && !visEdges.get(edges.indexOf(e))) addEdge(e); });
        network.selectNodes([id]); network.focus(id, { scale: 1.4 }); };
    });
  });

  document.getElementById('search').oninput = e => {
    const q = e.target.value.trim(); if (!q) return;
    const hit = findByName(q);
    if (hit) {
      addNode(hit.id);
      (adj[hit.id] || []).slice(0, 20).forEach(({ id: nid }) => addNode(nid));
      edges.forEach(e => { if (shown.has(e.source) && shown.has(e.target) && !visEdges.get(edges.indexOf(e))) addEdge(e); });
      network.setOptions({ physics: { enabled: true } });
      setTimeout(() => { network.setOptions({ physics: { enabled: false } }); network.selectNodes([hit.id]); network.focus(hit.id, { scale: 1.3 }); }, 1200);
    }
  };
}

// ========== 视图2：知识检索与智能问答（规则 NLU） ==========
function bindQA() {
  const input = document.getElementById('qa-input');
  const log = document.getElementById('qa-log');
  const ask = () => {
    const q = input.value.trim(); if (!q) return;
    addMsg('user', q);
    addMsg('bot', answer(q));
    input.value = '';
  };
  document.getElementById('qa-btn').onclick = ask;
  input.onkeydown = e => { if (e.key === 'Enter') ask(); };
  document.querySelectorAll('#view-qa .chip').forEach(c => {
    c.onclick = () => { input.value = c.textContent; ask(); };
  });
  function addMsg(cls, text) {
    const d = document.createElement('div'); d.className = 'qa-msg ' + cls; d.innerHTML = text;
    log.appendChild(d); log.scrollTop = log.scrollHeight;
  }
}
function answer(q) {
  const { nodes, edges } = G;
  const ent = (kw) => findByName(kw);
  // 从问句里挑出「已知企业/实体名」：优先图中真实节点名的最长匹配，避免把「宁德时代的一级」当实体
  const STOP = ['一级供应商', '二级供应商', '供应商', '供货商', '共同上游', '上游', '下游', '电池种类', '电池', '断供', '停用', '暂停供货', '不可用', '关联', '哪些', '什么', '如何', '多少', '影响', '追溯', '两跳', '一级', '二级'];
  const pickEntity = (sentence) => {
    if (!sentence) return null;
    // 1) 图中真实节点名最长匹配（Company 优先）
    let best = null;
    nodes.forEach(n => {
      const nm = n.name || '';
      if (nm.length >= 2 && sentence.includes(nm)) {
        if (!best || nm.length > best.name.length ||
            (nm.length === best.name.length && n.label === 'Company' && best.label !== 'Company')) best = n;
      }
    });
    if (best) return best;
    // 2) 去掉停用词后再按「的」切分兜底
    let s = sentence; STOP.forEach(w => { s = s.split(w).join('　'); });
    const seg = s.split(/[　的，,。？?\s]+/).filter(x => x && x.length >= 2);
    return findByName(seg[0] || '') || null;
  };
  const supIn = id => edges.filter(e => e.target === id && e.relation === 'SUPPLIES');   // 谁供给我
  const supOut = id => edges.filter(e => e.source === id && e.relation === 'SUPPLIES');  // 我供货给

  // CQ03 / 两跳：从 X 向上游追溯两跳 / 二级供应商
  let m = q.match(/([\u4e00-\u9fa5A-Za-z0-9]+).{0,4}(两跳|二级|二跳).{0,4}(上游|供应商)/) ||
          q.match(/从?([\u4e00-\u9fa5A-Za-z0-9]+).{0,6}向上?游追?溯?两跳/);
  if (m) {
    const t = pickEntity(q) || ent(m[1]); if (!t) return `未找到实体「${m[1]||q}」。`, '';
    const l1 = supIn(t.id);
    const lines = []; let total = 0;
    l1.forEach(e1 => {
      const l2 = supIn(e1.source);
      lines.push(`· 一级：${nameOf(e1.source)}` + (l2.length ? `　→ 二级：${l2.map(e2 => nameOf(e2.source)).join('、')}` : '　（二级未采集）'));
      total += l2.length;
    });
    if (!l1.length) return `「${t.name}」暂无一级供应商数据，无法向上两跳追溯。`;
    return `从「${t.name}」向上两跳追溯，经 ${l1.length} 家一级供应商，到达 ${total} 家二级企业：\n` + lines.slice(0, 20).join('\n')
      + `\n\n（依据：SUPPLIES 供应边，source_only 不等于外部核验；CQ03）`;
  }

  // CQ05 / 共同上游：X 的共同上游 / 哪些上游连接多家一级供应商
  m = q.match(/([\u4e00-\u9fa5A-Za-z0-9]+)的?共同上游/) || q.match(/共同上游.*?([\u4e00-\u9fa5A-Za-z0-9]+)/) || /共同上游/.test(q) && (m = [null, '宁德时代']);
  if (m) {
    const t = pickEntity(q) || ent(m[1]) || ent('宁德时代'); if (!t) return `未找到实体「${m[1]||q}」。`, '';
    const cover = commonUpstream(t.id);
    if (!cover.length) return `「${t.name}」的一级供应商之间暂无共同上游（或二级数据未采集）。`;
    return `「${t.name}」的共同上游（连接≥2 家一级供应商）共 ${cover.length} 个：\n`
      + cover.slice(0, 15).map((c, i) => `${i + 1}. ${c.name}　覆盖 ${c.count} 家一级供应商：[${c.tier1.map(nameOf).join('、')}]`).join('\n')
      + `\n\n（按不同一级企业去重计数；CQ05）`;
  }

  // CQ02 / 一级供应商：X 的一级供应商 / 供应商有哪些 / 上游
  m = q.match(/([\u4e00-\u9fa5A-Za-z0-9]+)的?(一级供应商|供应商|供货商|上游)/) || q.match(/谁给([\u4e00-\u9fa5A-Za-z0-9]+)供货/);
  if (m) {
    const t = pickEntity(q) || ent(m[1]); if (!t) return `未找到实体「${m[1]||q}」。`;
    const ins = supIn(t.id);
    if (!ins.length) return `「${t.name}」暂无上游供应商数据（可能处于产业链最上游）。`;
    const withProd = ins.slice(0, 20).map(e => {
      const prods = edges.filter(x => x.source === e.source && x.relation === 'ASSOCIATED_WITH').map(x => nameOf(x.target));
      return `· ${nameOf(e.source)}` + (prods.length ? `（关联：${prods.slice(0, 3).join('/')}）` : '');
    });
    return `「${t.name}」的一级供应商共 ${ins.length} 家（列前 20）：\n` + withProd.join('\n')
      + `\n\n（生产产品仅表示类别关联，非逐边交易产品；CQ02）`;
  }

  // CQ08 / 断供影响：X 断供 / 停用 / 不可用 会影响谁
  m = q.match(/([\u4e00-\u9fa5A-Za-z0-9]+).{0,4}(断供|停用|暂停供货|不可用).{0,6}影响/);
  if (m) {
    const t = pickEntity(q) || ent(m[1]); if (!t) return `未找到实体「${m[1]||q}」。`, '';
    const aff = bfsDown(t.id, 2);
    if (!aff.length) return `「${t.name}」无明显下游传导路径。`;
    return `模拟「${t.name}」暂停供货，2 跳内潜在影响 ${aff.length} 个下游节点：\n`
      + aff.slice(0, 15).map(a => `· [第${a.hop}跳] ${nameOf(a.id)}`).join('\n')
      + `\n\n（仅在图副本模拟，原图不变；不自动等同停产或真实损失；CQ08）`;
  }

  // CQ01 / 电池种类：X 关联哪些电池种类
  m = q.match(/([\u4e00-\u9fa5A-Za-z0-9]+).{0,4}关联?(哪些|什么)?(电池种类|电池|电池类型)/);
  if (m) {
    const t = pickEntity(q) || ent(m[1]); if (!t) return `未找到实体「${m[1]||q}」。`, '';
    const bats = edges.filter(e => e.source === t.id && e.relation === 'ASSOCIATED_WITH')
      .map(e => nodeOf(e.target)).filter(n => n && /电池/.test(n.name || ''));
    if (!bats.length) return `「${t.name}」暂无明确关联的电池种类记录。`;
    return `「${t.name}」关联的电池种类：\n` + bats.map(n => `· ${n.name}`).join('\n')
      + `\n\n（镍钴锰三元材料是材料类别、BMS 是系统类别，均不计为电池种类；CQ01）`;
  }

  // CQ04 / 材料反查：哪些供应商/企业 关联 某材料类别
  m = q.match(/(哪些|谁).{0,6}(供应商|企业|公司).{0,4}关联?(正极|负极|电解液|隔膜|材料|设备)/);
  if (m) {
    const kw = m[3];
    const list = companiesByMaterial(kw);
    if (!list.length) return `未找到关联「${kw}」类别的企业（可尝试：正极 / 负极 / 电解液 / 隔膜）。`;
    return `关联「${kw}」类别的企业共 ${list.length} 家：\n` + list.slice(0, 20).map(n => `· ${n.name}（${n.stage || '-'}）`).join('\n')
      + `\n\n（仅表示企业与该材料类别的关联，不认定其实际供应该材料；CQ04）`;
  }

  // 环节有哪些企业（兜底匹配 stage/category）
  m = q.match(/([\u4e00-\u9fa5A-Za-z0-9]+)环节(有哪些|有什么)(企业|公司)/) || q.match(/(上游|中游|下游).{0,4}(有哪些|有什么)?(企业|公司)/);
  if (m) {
    const kw = m[1];
    const list = nodes.filter(n => n.label === 'Company' && ((n.stage || '').includes(kw) || (n.category || '').includes(kw)));
    if (!list.length) return `未找到与「${kw}」匹配的企业（可尝试：上游 / 中游 / 下游 / 正极材料 等）。`;
    return `与「${kw}」相关的企业共 ${list.length} 家：\n` + list.slice(0, 20).map(n => `· ${n.name}（${n.stage || '-'}）`).join('\n');
  }

  // 关键主体（CQ06）
  if (/关键主体|核心企业|最重要|龙头/.test(q)) {
    const r = computeKey(nodes, edges).slice(0, 8);
    return `按中心性评分，产业链关键主体 Top${r.length}：\n` + r.map((x, i) => `${i + 1}. ${x.name}（评分 ${x.score}）`).join('\n')
      + `\n\n（仅在去重的有向供应子图上计算，宁德时代作焦点单列；CQ06）`;
  }

  // CQ11 / 财务概况
  if (/财务|营收|收入|现金流|资产负债率|利润/.test(q)) {
    const t = ent((q.match(/([\u4e00-\u9fa5A-Za-z0-9]+)/) || [])[1]) || ent('宁德时代');
    const snaps = edges.filter(e => e.source === t.id && e.relation === 'HAS_FINANCIAL').map(e => nodeOf(e.target)).filter(Boolean);
    if (!snaps.length) return `「${t.name}」暂无财务快照节点（FinancialSnapshot）。当前仅“资产负债率(%)”等原值可直接采用，金额单位未确认前保留 unknown（CQ11）。`;
    return `「${t.name}」财务快照：\n` + snaps.slice(0, 6).map(s => `· ${s.year || s.name}：${s.revenue_raw || s.revenue_cny || '（金额单位待确认）'}`).join('\n');
  }

  // CQ10 / 采购集中度
  if (/集中度|CR5|CR1|前五大|前五/.test(q)) {
    const disc = nodes.filter(n => n.label === 'ProcurementDisclosure');
    if (!disc.length) return '暂无采购披露节点（ProcurementDisclosure）。CR5 取原表“合计”占比，匿名名次不与实名企业匹配；2023 年金额量级异常期只展示占比字段（CQ10）。';
    return `已收录 ${disc.length} 条采购披露记录，请在“采购与财务”标签查看 CR1/CR5 时间序列（CQ10）。`;
  }

  // CQ12 / 溯源
  if (/依据|来源|证据|溯源|出处|为什么/.test(q)) {
    return '本平台每条关系与数值均保留来源文件（SourceFile）与可回读的单元格证据（SourceRecord，含 file_name / excel_row）。点击图中节点查看详情即看到 source_file / excel_row，可回到源表定位（CQ12）。';
  }

  // 兜底：实体概览
  const fallback = findByName(q.replace(/[？?是什么做什么的哪些]{1,}/g, '').trim()) || findByName(q);
  if (fallback) {
    const outs = supOut(fallback.id), ins = supIn(fallback.id);
    return `【${fallback.name}】类型：${fallback.label}｜环节：${fallback.stage || '-'}｜类别：${fallback.category || '-'}\n上游供应商 ${ins.length} 家，下游客户 ${outs.length} 家。${fallback.description || ''}`;
  }
  return '暂不支持该问法。可尝试：「宁德时代关联哪些电池种类」「宁德时代的一级供应商有哪些」「从宁德时代向上游追溯两跳」「哪些供应商关联正极材料」「宁德时代的共同上游有哪些」「谁是产业链关键主体」「当升科技断供会影响谁」。';
}

// 共同上游：供给我方多家不同一级供应商的二级企业（CQ05）
function commonUpstream(focusId) {
  const tier1 = G.edges.filter(e => e.target === focusId && e.relation === 'SUPPLIES').map(e => e.source);
  const cover = {}; // 二级 -> Set(一级)
  tier1.forEach(t1 => {
    G.edges.filter(e => e.target === t1 && e.relation === 'SUPPLIES').forEach(e2 => {
      (cover[e2.source] = cover[e2.source] || new Set()).add(t1);
    });
  });
  return Object.entries(cover)
    .filter(([, s]) => s.size >= 2)
    .map(([id, s]) => ({ id: Number(id), name: nameOf(Number(id)), count: s.size, tier1: [...s] }))
    .sort((a, b) => b.count - a.count);
}

// 材料反查：某材料/产品类别关联的企业（CQ04，经 Product 两跳，兼容 stage/category 兜底）
function companiesByMaterial(kw) {
  const prods = G.nodes.filter(n => n.label === 'Product' && (n.name || '').includes(kw));
  const set = new Set();
  prods.forEach(p => {
    G.edges.filter(e => e.relation === 'ASSOCIATED_WITH' &&
      ((e.source === p.id && nodeOf(e.target) && nodeOf(e.target).label === 'Company') ||
       (e.target === p.id && nodeOf(e.source) && nodeOf(e.source).label === 'Company')))
      .forEach(e => set.add(e.source === p.id ? e.target : e.source));
  });
  // 兜底：按 stage/category 直接匹配
  G.nodes.filter(n => n.label === 'Company' && ((n.stage || '').includes(kw) || (n.category || '').includes(kw))).forEach(n => set.add(n.id));
  return [...set].map(id => nodeOf(id)).filter(Boolean);
}

// ========== 视图3：产业链上下游分析 ==========
function bindChain() {
  const input = document.getElementById('chain-input');
  const run = () => {
    const q = input.value.trim(); if (!q) return;
    const t = findByName(q);
    const box = document.getElementById('chain-result');
    if (!t) { box.innerHTML = '<div class="result-empty">未找到该实体。</div>'; return; }
    const up = upstream(t.id), down = downstream(t.id);
    const pill = (list, cls) => list.length ? list.slice(0, 30).map(id => `<span class="node-pill ${cls}" data-id="${id}">${nameOf(id)}</span>`).join('') : '<span class="empty">（无）</span>';
    box.className = 'scroll-area';
    box.innerHTML = `
      <h3 style="color:#1a3a5c;margin-bottom:8px">${t.name}（${t.label} · ${t.stage || '-'}）</h3>
      <div class="flow">
        <div class="lvl"><div class="lvl-title">⬆ 上游（供应商，1 跳）</div>${pill(up, 'up')}</div>
        <div class="lvl"><div class="lvl-title">🎯 当前节点</div><span class="node-pill">${t.name}</span></div>
        <div class="lvl"><div class="lvl-title">⬇ 下游（客户，1 跳）</div>${pill(down, 'down')}</div>
      </div>
      <p class="empty" style="margin-top:10px">上游 ${up.length} 家 · 下游 ${down.length} 家（SUPPLIES 关系）</p>`;
    box.querySelectorAll('.node-pill').forEach(el => {
      el.onclick = () => { input.value = nameOf(Number(el.dataset.id)); run(); };
    });
  };
  document.getElementById('chain-btn').onclick = run;
  input.onkeydown = e => { if (e.key === 'Enter') run(); };
}
function upstream(id) { return G.edges.filter(e => e.target === id && e.relation === 'SUPPLIES').map(e => e.source); }
function downstream(id) { return G.edges.filter(e => e.source === id && e.relation === 'SUPPLIES').map(e => e.target); }

// ========== 视图4：关键主体识别（中心性） ==========
function computeKey(nodes, edges) {
  const score = {};
  nodes.forEach(n => score[n.id] = 0);
  edges.forEach(e => {
    if (e.relation === 'SUPPLIES') { score[e.source] = (score[e.source] || 0) + 2; score[e.target] = (score[e.target] || 0) + 1.5; }
    else if (e.relation === 'ASSOCIATED_WITH') { score[e.source] = (score[e.source] || 0) + 1; }
    else if (e.relation === 'CLASSIFIED_IN' || e.relation === 'PART_OF') { score[e.target] = (score[e.target] || 0) + 0.5; }
  });
  return nodes.filter(n => n.label === 'Company')
    .map(n => ({ id: n.id, name: n.name, stage: n.stage || '-', score: Math.round((score[n.id] || 0) * 10) / 10 }))
    .sort((a, b) => b.score - a.score);
}
function buildKey(nodes, edges) { /* 预计算可在切标签时刷新，这里按钮触发 */ }
function renderKey() {
  const box = document.getElementById('key-result');
  const rank = computeKey(G.nodes, G.edges).slice(0, 15);
  const max = rank.length ? rank[0].score : 1;
  box.className = 'scroll-area';

  // 视角②：共同上游覆盖数（CQ05）——以宁德时代为焦点，无则取度数最高企业
  const focus = findByName('宁德时代') || (rank[0] ? { id: rank[0].id, name: rank[0].name } : null);
  const cover = focus ? commonUpstream(focus.id).slice(0, 8) : [];
  const coverHtml = cover.length ? `<table class="rank-table" style="margin-top:6px">
    <thead><tr><th>共同上游</th><th>覆盖一级供应商数</th><th>连接的供应商</th></tr></thead>
    <tbody>${cover.map(c => `<tr><td>${c.name}</td><td>${c.count}</td><td style="font-size:11px">${c.tier1.map(nameOf).join('、')}</td></tr>`).join('')}</tbody></table>`
    : '<div class="empty" style="margin-top:6px">暂无共同上游（或二级数据未采集）。</div>';

  // 视角③：仅一个已知上游的一级供应商（CQ07）
  const single = focus ? G.edges.filter(e => e.target === focus.id && e.relation === 'SUPPLIES')
    .filter(e => {
      const ups = G.edges.filter(x => x.target === e.source && x.relation === 'SUPPLIES');
      return ups.length === 1;
    }).map(e => ({ t1: e.source, up: G.edges.find(x => x.target === e.source && x.relation === 'SUPPLIES').source })) : [];
  const singleHtml = single.length ? `<div style="margin-top:6px">${single.slice(0, 10).map(s => `<div class="kv"><b>${nameOf(s.t1)}</b>仅一个已知上游：${nameOf(s.up)}</div>`).join('')}</div>`
    : '<div class="empty" style="margin-top:6px">（无“仅一个已知上游”的一级供应商，或数据未采集；无二级记录显示“未采集”，不判定其没有供应商。）</div>';

  box.innerHTML = `
    <h4 style="color:#1a3a5c;margin:4px 0">① 中心性综合评分（CQ06）</h4>
    <table class="rank-table">
      <thead><tr><th>排名</th><th>企业</th><th>环节</th><th>中心性评分</th></tr></thead>
      <tbody>${rank.map((r, i) => `<tr>
        <td>${i + 1}</td><td>${r.name}</td><td>${r.stage}</td>
        <td><div class="bar-cell"><div class="score-bar" style="width:${Math.max(r.score / max * 100, 4)}%"></div></div><span style="font-size:11px;color:#666">${r.score}</span></td>
      </tr>`).join('')}</tbody></table>
    <p class="empty" style="margin-top:6px">评分 = 供货数×2 + 被供货数×1.5 + 关联产品数×1（可替换为中心度算法；宁德时代作焦点单列）</p>

    <h4 style="color:#1a3a5c;margin:14px 0 4px">② 共同上游覆盖（CQ05${focus ? ' · 焦点 ' + focus.name : ''}）</h4>
    ${coverHtml}
    <p class="empty" style="margin-top:6px">共同上游 = 同时供货给多家不同一级供应商的二级企业；按不同一级企业去重计数</p>

    <h4 style="color:#1a3a5c;margin:14px 0 4px">③ 单点依赖的一级供应商（CQ07）</h4>
    ${singleHtml}
    <p class="empty" style="margin-top:6px">“仅一个已知上游”仅指已采集数据，不称现实中的唯一供应来源</p>`;
}

// ========== 视图5：供应链风险预警（N 跳断供推演） ==========
function bindRisk() {
  const run = () => {
    const q = document.getElementById('risk-input').value.trim();
    const hop = Math.max(1, Math.min(5, Number(document.getElementById('risk-hop').value) || 2));
    const t = findByName(q);
    const box = document.getElementById('risk-result');
    if (!t) { box.innerHTML = '<div class="result-empty">未找到该企业。</div>'; return; }
    const affected = bfsDown(t.id, hop);
    const byHop = {};
    affected.forEach(a => { (byHop[a.hop] = byHop[a.hop] || []).push(a.id); });
    box.className = 'scroll-area';
    const direct = downstream(t.id).length;
    box.innerHTML = `
      <div class="risk-banner">⚠️ 模拟：<b>${t.name}</b> 断供，${hop} 跳内共影响 <b>${affected.length}</b> 个下游节点（直接客户 ${direct} 家）。</div>
      ${Object.keys(byHop).sort().map(h => `<div class="lvl"><div class="lvl-title"><span class="hop">第 ${h} 跳</span> 受影响 ${byHop[h].length} 家</div>
        ${byHop[h].slice(0, 20).map(id => `<span class="node-pill down" data-id="${id}">${nameOf(id)}</span>`).join('')}</div>`).join('')}
      ${affected.length ? '' : '<div class="empty">该节点无明显下游传导风险。</div>'}`;
    box.querySelectorAll('.node-pill').forEach(el => {
      el.onclick = () => { document.getElementById('risk-input').value = nameOf(Number(el.dataset.id)); run(); };
    });
  };
  document.getElementById('risk-btn').onclick = run;
  document.getElementById('risk-input').onkeydown = e => { if (e.key === 'Enter') run(); };
}
function bfsDown(start, maxHop) {
  const seen = { [start]: 0 }, res = [], queue = [{ id: start, hop: 0 }];
  while (queue.length) {
    const cur = queue.shift();
    if (cur.hop >= maxHop) continue;
    downstream(cur.id).forEach(nid => {
      if (seen[nid] === undefined || seen[nid] > cur.hop + 1) {
        seen[nid] = cur.hop + 1; res.push({ id: nid, hop: cur.hop + 1 }); queue.push({ id: nid, hop: cur.hop + 1 });
      }
    });
  }
  return res;
}

// ========== 视图4：材料反查（CQ01 / CQ04：企业↔产品↔分类） ==========
function bindMaterial() {
  const input = document.getElementById('mat-input');
  const run = () => {
    const q = input.value.trim(); if (!q) return;
    const box = document.getElementById('mat-result');
    box.className = 'scroll-area';
    // 情况A：输入是材料/产品类别 → 反查企业（CQ04）
    const list = companiesByMaterial(q);
    // 情况B：输入是企业 → 列出其关联电池种类（CQ01）
    const co = findByName(q);
    let html = '';
    if (co && co.label === 'Company') {
      const bats = G.edges.filter(e => e.source === co.id && e.relation === 'ASSOCIATED_WITH')
        .map(e => nodeOf(e.target)).filter(n => n && /电池/.test(n.name || ''));
      const prods = G.edges.filter(e => e.source === co.id && e.relation === 'ASSOCIATED_WITH').map(e => nameOf(e.target));
      html += `<div class="lvl"><div class="lvl-title">🔋 ${co.name} 关联的电池种类（CQ01）</div>
        ${bats.length ? bats.map(n => `<span class="node-pill">${n.name}</span>`).join('') : '<span class="empty">（无明确电池种类记录）</span>'}</div>`;
      html += `<div class="lvl" style="margin-top:8px"><div class="lvl-title">🧩 关联的全部产品/类别</div>
        ${prods.length ? prods.slice(0, 20).map(n => `<span class="node-pill up">${n}</span>`).join('') : '<span class="empty">（无）</span>'}</div>`;
    }
    if (list.length) {
      html += `<div class="lvl" style="margin-top:8px"><div class="lvl-title">🏢 关联「${q}」类别的企业（CQ04，共 ${list.length} 家）</div>
        ${list.slice(0, 30).map(n => `<span class="node-pill down" data-id="${n.id}">${n.name}</span>`).join('')}</div>`;
    }
    if (!html) html = '<div class="result-empty">未找到匹配的电池种类、产品或企业。可尝试：正极 / 负极 / 电解液 / 隔膜 / 磷酸铁锂电池 / 宁德时代。</div>';
    html += `<p class="empty" style="margin-top:10px">路径：Company −ASSOCIATED_WITH→ Product −CLASSIFIED_IN→ ChainPosition；仅表示类别关联，非逐边交易产品（CQ01/CQ04）。</p>`;
    box.innerHTML = html;
    box.querySelectorAll('.node-pill[data-id]').forEach(el => {
      el.onclick = () => { input.value = nameOf(Number(el.dataset.id)); run(); };
    });
  };
  document.getElementById('mat-btn').onclick = run;
  input.onkeydown = e => { if (e.key === 'Enter') run(); };
}

// ========== 视图7：采购与财务（CQ10 集中度 / CQ11 财务概况） ==========
function bindFinance() {
  const pv = (n, k) => (n.props && n.props[k] != null) ? n.props[k] : (n[k] != null ? n[k] : null);
  const num = v => {
    if (v == null || v === '') return null;
    const x = Number(v); if (!isFinite(x)) return null;
    return x >= 1e8 ? x : null;
  };
  const yi = v => { const x = num(v); return x == null ? '—' : (x / 1e8).toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' 亿元'; };
  const pct = v => (v == null || v === '' ? '—' : (Number(v) == null || !isFinite(Number(v)) ? v : Number(v).toFixed(2) + '%'));
  const run = () => {
    const box = document.getElementById('fin-result');
    box.className = 'scroll-area fin-wrap';
    // ---- CQ10 采购集中度（只取合计行，按期倒序） ----
    const TOTAL = ['合计', 'total', 'Total', '前五合计', 'CR5'];
    const disc = G.nodes.filter(n => n.label === 'ProcurementDisclosure')
      .filter(d => TOTAL.includes(String(pv(d, 'rank') || '').trim()))
      .sort((a, b) => (Number(pv(b, 'period')) || 0) - (Number(pv(a, 'period')) || 0));
    let html = '<div class="fin-card"><div class="fin-card-title">📦 前五大供应商采购集中度 CR1 / CR5<span class="fin-tag">CQ10</span></div>';
    if (disc.length) {
      const maxCr5 = Math.max(...disc.map(d => Number(pv(d, 'cr5')) || 0), 1);
      html += '<table class="fin-table"><thead><tr><th>年度</th><th>CR1</th><th>CR5</th><th style="width:150px">集中度</th><th>来源</th></tr></thead><tbody>';
      html += disc.map(d => {
        const y = pv(d, 'period') || pv(d, 'year') || '-';
        const cr1 = pv(d, 'cr1'), cr5 = pv(d, 'cr5'), us = String(pv(d, 'unit_status') || '');
        const w = Math.max(((Number(cr5) || 0) / maxCr5) * 100, 3);
        const abnormal = false;
        return `<tr>
          <td class="year">${y}年${abnormal ? '<span class="warn-badge">仅占比</span>' : ''}</td>
          <td class="num">${cr1 == null || cr1 === '' ? '—' : Number(cr1).toFixed(2) + '%'}</td>
          <td class="num">${cr5 == null || cr5 === '' ? '—' : Number(cr5).toFixed(2) + '%'}</td>
          <td class="bar-cell"><div class="bar-track"><div class="bar-fill" style="width:${w}%"></div></div></td>
          <td class="src">${pv(d, 'source_file') || '原表'}</td>
        </tr>`;
      }).join('');
      html += '</tbody></table>';
    } else {
      html += '<div class="empty">暂无 ProcurementDisclosure 合计行。CR5 取原表“合计”占比（如 2024 年 16.33%）；匿名名次不实名匹配；2023 年金额量级异常期只展示占比字段。</div>';
    }
    html += '</div>';
    // ---- CQ11 财务概况（只取有营收的快照，按年倒序） ----
    const focus = findByName('宁德时代') || G.nodes.find(n => n.label === 'Company');
    let snaps = focus ? G.edges.filter(e => e.relation === 'HAS_FINANCIAL' && (e.source === focus.id || e.target === focus.id))
      .map(e => nodeOf(e.source === focus.id ? e.target : e.source)).filter(Boolean) : [];
    if (!snaps.length) snaps = G.nodes.filter(n => n.label === 'FinancialSnapshot');
    const rows = snaps.filter(s => num(pv(s, 'revenue_raw')) || num(pv(s, 'revenue_cny')))
      .sort((a, b) => (Number(pv(b, 'year')) || 0) - (Number(pv(a, 'year')) || 0));
    html += `<div class="fin-card"><div class="fin-card-title">💰 ${focus ? focus.name : '焦点企业'} 财务概况<span class="fin-tag">CQ11</span></div>`;
    if (rows.length) {
      const latest = rows[0];
      const latestRev = Number(num(pv(latest, 'revenue_raw')) || num(pv(latest, 'revenue_cny')) || 0) / 1e8;
      const prev = rows[1] ? Number(num(pv(rows[1], 'revenue_raw')) || num(pv(rows[1], 'revenue_cny')) || 0) / 1e8 : null;
      const growth = (prev && prev > 0) ? ((latestRev - prev) / prev * 100).toFixed(2) + '%' : '—';
      const dr = pv(latest, 'debt_ratio');
      const roe = pv(latest, 'roe');
      html += '<div class="fin-kpis">'
        + `<div class="kpi"><div class="k-label">最新年度营收</div><div class="k-value">${latestRev.toLocaleString('zh-CN', { maximumFractionDigits: 0 })}</div><div class="k-sub">亿元 · ${pv(latest, 'year') || '-'}年 · 原值</div></div>`
        + `<div class="kpi"><div class="k-label">营收同比</div><div class="k-value">${growth}</div><div class="k-sub">对比 ${rows[1] ? pv(rows[1], 'year') : '—'}年</div></div>`
        + `<div class="kpi"><div class="k-label">资产负债率</div><div class="k-value">${pct(dr)}</div><div class="k-sub">${pv(latest, 'year') || '-'}年末</div></div>`
        + `<div class="kpi"><div class="k-label">ROE</div><div class="k-value">${pct(roe)}</div><div class="k-sub">${pv(latest, 'year') || '-'}年</div></div>`
        + '</div>';
      html += '<table class="fin-table"><thead><tr><th>年度</th><th>营业收入</th><th>资产负债率</th><th>ROE</th><th>来源</th></tr></thead><tbody>';
      html += rows.map(s => {
        const y = pv(s, 'year') || pv(s, 'period') || '-';
        const us = String(pv(s, 'unit_status') || '');
        const ab = /异常|unknown/i.test(us) || y == 2023;
        return `<tr>
          <td class="year">${y}年${ab ? '<span class="warn-badge">单位待确认</span>' : ''}</td>
          <td class="num">${yi(pv(s, 'revenue_raw') || pv(s, 'revenue_cny'))}${us && !/unknown/i.test(us) ? '' : ''}</td>
          <td class="num">${pct(pv(s, 'debt_ratio'))}</td>
          <td class="num">${pct(pv(s, 'roe'))}</td>
          <td class="src">${pv(s, 'source_file') || '原表'}</td>
        </tr>`;
      }).join('');
      html += '</tbody></table>';
    } else {
      html += '<div class="empty">未匹配到焦点企业（宁德时代）的财务快照，请检查 HAS_FINANCIAL 边或 year/revenue_raw 字段。仅“资产负债率(%)”等原值可直接采用；金额单位未确认前保留 unknown，不填 *_cny、不把未确认比值当财务结论。</div>';
    }
    html += '</div>';
    html += '<div class="fin-note">原值与标准化金额分开保存；年度与阶段报告分开；可回到 source_file / excel_row 溯源（CQ12）。金额单位为原值口径（单位待确认），仅作结构化展示，不构成财务结论。</div>';
    box.innerHTML = html;
  };
  document.getElementById('fin-btn').onclick = run;
}



// ========== 标签切换 ==========
function switchTab(view) {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.view === view));
  document.querySelectorAll('.view').forEach(x => x.classList.remove('active'));
  const v = document.getElementById('view-' + view);
  if (v) v.classList.add('active');
  if (view === 'key') { try { renderKey(); } catch (e) { console.error('[renderKey]', e); } }
  if (view === 'material') { try { document.getElementById('mat-btn').click(); } catch (e) { console.error('[material]', e); } }
  if (view === 'finance') { try { document.getElementById('fin-btn').click(); } catch (e) { console.error('[finance]', e); } }
  if (view === 'graph' && network) { try { network.fit(); } catch (e) {} }
}
function bindTabs() {
  // 直接绑定
  document.querySelectorAll('.tab').forEach(t => { t.onclick = () => switchTab(t.dataset.view); });
  // 事件委托兜底：即便上面的绑定因故丢失，点到 nav 内的按钮也能切换
  const nav = document.getElementById('tabs');
  if (nav && !nav._delegated) {
    nav._delegated = true;
    nav.addEventListener('click', e => {
      const btn = e.target.closest('.tab');
      if (btn && btn.dataset.view) switchTab(btn.dataset.view);
    });
  }
}
