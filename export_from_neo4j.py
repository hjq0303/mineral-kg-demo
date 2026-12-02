import csv
from collections import Counter
from neo4j import GraphDatabase

URI = "neo4j://localhost:7687"
USER = "neo4j"
PWD = "Hjq20060303@"  # <-- 改成你自己的 Neo4j 密码

driver = GraphDatabase.driver(URI, auth=(USER, PWD))

NODE_Q = """
MATCH (n)
WHERE (n:Company OR n:Product OR n:TechRoute OR n:Material OR n:Mineral
       OR n:IndustryChain OR n:ChainPosition OR n:Country OR n:Policy
       OR n:FinancialSnapshot OR n:SegmentSnapshot OR n:ProcurementDisclosure)
RETURN id(n) AS id, labels(n)[0] AS label,
       coalesce(n.name,'未命名') AS name,
       coalesce(n.category,'') AS category,
       coalesce(n.stage,'') AS stage,
       coalesce(n.description,'') AS description,
       n.year AS year, n.period AS period, n.rank AS rank,
       n.cr1 AS cr1, n.cr5 AS cr5, n.share_pct AS share_pct,
       n.revenue_raw AS revenue_raw, n.revenue_cny AS revenue_cny,
       n.operating_cashflow_raw AS operating_cashflow_raw,
       n.debt_ratio AS debt_ratio, n.current_ratio AS current_ratio,
       n.gross_margin AS gross_margin, n.net_margin AS net_margin,
       n.roe AS roe, n.roa AS roa,
       n.unit_status AS unit_status, n.currency AS currency,
       n.segment AS segment, n.metric AS metric,
       n.value_raw AS value_raw, n.unit AS unit,
       coalesce(n.source_file,'') AS source_file
"""

EDGE_Q = """
MATCH (h)-[r]->(t)
WHERE type(r) IN ['SUPPLIES','PART_OF','CLASSIFIED_IN','ASSOCIATED_WITH',
                  'HAS_FINANCIAL','HAS_SEGMENT','HAS_DISCLOSURE']
RETURN id(h) AS source, id(t) AS target, type(r) AS relation
"""

with driver.session() as s:
    nodes = s.run(NODE_Q).data()
    edges = s.run(EDGE_Q).data()
driver.close()

with open("nodes.csv", "w", newline="", encoding="utf-8") as f:
    cols = list(nodes[0].keys())
    w = csv.DictWriter(f, fieldnames=cols)
    w.writeheader()
    for r in nodes:
        w.writerow({k: ("" if v is None else v) for k, v in r.items()})

with open("edges.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=["source", "target", "relation"])
    w.writeheader()
    for r in edges:
        w.writerow(r)

print("节点:", len(nodes), "关系:", len(edges))
print("标签分布:", dict(Counter(n["label"] for n in nodes)))
print("关系分布:", dict(Counter(e["relation"] for e in edges)))
print("OK: nodes.csv / edges.csv 已生成")
