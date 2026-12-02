# build_graph.py
# 把 Neo4j Browser 导出的 nodes.csv / edges.csv 合成 graph.json + graph-data.js
# 用法: python3 build_graph.py
# 依赖: 仅标准库。
# 说明: 除 id/label/name/category/stage/description 外的所有列，都会原样塞进节点 props，
#       因此财务(FinancialSnapshot)、采购披露(ProcurementDisclosure)、分部(SegmentSnapshot)
#       的 year / cr1 / cr5 / share_pct / revenue_raw / debt_ratio / unit_status 等属性会自动带入前端。
import csv, json, os

NODES_CSV = "nodes.csv"
EDGES_CSV = "edges.csv"
OUT_JSON  = "graph.json"
OUT_JS    = "graph-data.js"

# 已知的核心列，其余列统一进 props
CORE_NODE_KEYS = {"id", "label", "name", "category", "stage", "description"}

def to_int(v, default=None):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return default

def to_num(v):
    """能转数字就转数字（int/float），否则原样返回字符串。空串返回 None。"""
    if v is None:
        return None
    s = str(v).strip()
    if s == "" or s.lower() == "null" or s == "nan":
        return None
    try:
        f = float(s)
        return int(f) if f.is_integer() else f
    except (TypeError, ValueError):
        return s

nodes, edges = [], []

if os.path.exists(NODES_CSV):
    with open(NODES_CSV, encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            nid = to_int(r.get("id"))
            if nid is None:
                continue
            node = {
                "id": nid,
                "label": (r.get("label") or "").strip(),
                "name": (r.get("name") or r.get("category") or r.get("stage") or "未命名").strip(),
                "category": (r.get("category") or "").strip(),
                "stage": (r.get("stage") or "").strip(),
                "description": (r.get("description") or "").strip(),
            }
            # 透传所有额外列为 props（财务/采购/分部的数值都在这里）
            props = {}
            for k, v in r.items():
                if k is None or k.strip() in CORE_NODE_KEYS:
                    continue
                val = to_num(v)
                if val is not None:
                    props[k.strip()] = val
            if props:
                node["props"] = props
            nodes.append(node)
else:
    print(f"[warn] 未找到 {NODES_CSV}，将生成空 nodes")

if os.path.exists(EDGES_CSV):
    with open(EDGES_CSV, encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            s = to_int(r.get("source")); t = to_int(r.get("target"))
            if s is None or t is None:
                continue
            edges.append({
                "source": s,
                "target": t,
                "relation": (r.get("relation") or "").strip(),
            })
else:
    print(f"[warn] 未找到 {EDGES_CSV}，将生成空 edges")

data = {"nodes": nodes, "edges": edges}
json.dump(data, open(OUT_JSON, "w", encoding="utf-8"),
          ensure_ascii=False, indent=1)
# 一步同步生成 graph-data.js（双击 file:// 打开时用，避免 fetch 本地文件被 CORS 拦）
with open(OUT_JS, "w", encoding="utf-8") as f:
    f.write("window.GRAPH_DATA=")
    json.dump(data, f, ensure_ascii=False)
    f.write(";")

# 统计一下财务/采购节点，方便确认有没有导进来
fin = sum(1 for n in nodes if n["label"] == "FinancialSnapshot")
disc = sum(1 for n in nodes if n["label"] == "ProcurementDisclosure")
seg  = sum(1 for n in nodes if n["label"] == "SegmentSnapshot")
print(f"OK: {len(nodes)} nodes, {len(edges)} edges -> {OUT_JSON} + {OUT_JS}")
print(f"    其中 FinancialSnapshot={fin}  ProcurementDisclosure={disc}  SegmentSnapshot={seg}")
