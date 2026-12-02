# 动力电池产业链知识图谱 · 静态演示站

Neo4j 数据 → 静态网页 → Render 免费托管。无需后端、无需数据库、无需登录。

## 目录结构
```
mineral-kg-demo/
├── index.html      主页面（三栏布局：产业链树 / 图谱 / 详情）
├── style.css       样式
├── app.js          vis.js 渲染逻辑
├── build_graph.py  Neo4j 导出的 CSV → graph.json
└── README.md
```

## 一、从 Neo4j 导出数据（Neo4j Browser 里跑）

节点：
```cypher
MATCH (n)
WHERE (n:Company OR n:Product OR n:TechRoute OR n:Material OR n:Mineral
       OR n:IndustryChain OR n:ChainPosition OR n:Country OR n:Policy)
RETURN id(n) AS id, labels(n)[0] AS label,
       coalesce(n.name, n.category, n.stage, '未命名') AS name,
       coalesce(n.category, '') AS category,
       coalesce(n.stage, '') AS stage,
       coalesce(n.description, '') AS description
```
点结果区右上角导出 CSV，保存为 `nodes.csv`。

关系：
```cypher
MATCH (h)-[r]->(t)
WHERE (h:Company OR h:Product OR h:TechRoute OR h:Material OR h:Mineral
       OR h:IndustryChain OR h:ChainPosition)
  AND (t:Company OR t:Product OR t:TechRoute OR t:Material OR t:Mineral
       OR t:IndustryChain OR t:ChainPosition)
  AND type(r) IN ['SUPPLIES','PART_OF','CLASSIFIED_IN','ASSOCIATED_WITH']
RETURN id(h) AS source, id(t) AS target, type(r) AS relation
```
导出 CSV，保存为 `edges.csv`。

## 二、生成 graph.json
把 `nodes.csv` 和 `edges.csv` 放到本目录，运行：
```bash
python build_graph.py
```
会生成前端需要的 `graph.json`。

## 三、本地预览
```bash
python -m http.server 8000
```
浏览器打开 http://localhost:8000 验证。

## 四、部署到 Render（免费）
1. GitHub 新建仓库（Public），把本目录所有文件（含 graph.json）push 到 main。
2. render.com 用 GitHub 登录 → New → Static Site。
3. 选仓库，Branch = main，**Build Command 留空**，**Publish Directory = `.`**（根目录）。
4. Create Static Site → 1~2 分钟得到 `https://xxx.onrender.com`。

## 五、演示要点
- 左侧按 stage 分组点环节 → 图中聚拢该环节企业
- 点企业节点 → 右侧显示“供货给 / 由谁供货”（SUPPLIES 红边）
- 顶部搜索框搜企业名快速定位
- 底部显示节点/关系/SUPPLIES 统计

## 备注
- vis.js 通过 CDN 引入，首次打开需联网。
- 中文不乱码：CSV 建议 UTF-8；build_graph.py 已用 utf-8-sig 兼容。
- 数据量大时可在 Cypher 里加 LIMIT 或在导出前过滤，保证 graph.json < 10MB 加载更流畅。
