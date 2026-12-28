"""Génère js/core/demo-data.js à partir des exports PLOC d'exemple (ploc/*.csv).

Usage : python3 miniapp/tools/build-demo.py [dossier_csv]
"""
import csv, json, re, sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
src = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "ploc"
out = root / "miniapp" / "js" / "core" / "demo-data.js"

def rows(name):
    with open(src / name, encoding="cp1252", newline="") as f:
        return list(csv.DictReader(f, delimiter=";"))

def num(s):
    s = (s or "").strip().replace(" ", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None

def int_or_none(s):
    v = num(s)
    return None if v is None else round(v)

def day(s):
    m = re.match(r"^\s*(\d{1,2})/(\d{1,2})/(\d{4})\s*$", s or "")
    return f"{int(m[3]):04d}-{int(m[2]):02d}-{int(m[1]):02d}" if m else None

wines = []
for r in rows("Vins.csv"):
    if not r.get("IdVin"):
        continue
    w = {
        "id": r["IdVin"], "name": r["Nom du vin"], "vintage": int_or_none(r["Millésime"]),
        "color": r["Couleur"], "stock": int_or_none(r["Stock"]) or 0, "producer": r["Producteur"],
        "country": r["Pays"], "region": r["Région"], "appellation": r["Appellation"],
        "grapes": r["Cépages"], "format": r["Format de bouteille"], "alcohol": num(r["Degré d'alcool"]),
        "apogee": r["Apogée"], "cuvee": r["Cuvée"], "classification": r["Classement"],
        "comments": r["Commentaires"],
    }
    wines.append({k: v for k, v in w.items() if v not in (None, "")} | {"id": w["id"], "name": w["name"]})

movements = []
for r in rows("Achats-Consos.csv"):
    d = day(r["Date"])
    if not d or not r.get("IdVin"):
        continue
    m = {"wineId": r["IdVin"], "date": d, "qtyIn": int_or_none(r["Achat"]) or 0,
         "qtyOut": int_or_none(r["Consommation"]) or 0, "unitPrice": num(r["Prix unitaire"]),
         "salePrice": num(r["Prix de vente"]), "currency": r["Devise"], "occasion": r["Occasion"],
         "supplier": r["Fournisseur"], "comment": r["Commentaires"]}
    movements.append({k: v for k, v in m.items() if v not in (None, "")})

slots = []
for r in rows("Caves.csv"):
    row, col = int_or_none(r["Ligne"]), int_or_none(r["Colonne"])
    if row is None or col is None:
        continue
    slots.append({"cellarName": r["Nom"].strip(), "row": row, "col": col, "wineId": r["IdVin"] or None})

data = {"wines": wines, "movements": movements, "slots": slots}
out.write_text(
    "// Généré par tools/build-demo.py à partir des exports PLOC d'exemple. Ne pas modifier.\n"
    "// Jeu de démonstration affiché hors de PLOC (navigateur).\n"
    "export const DEMO = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n",
    encoding="utf-8",
)
print(f"{out}: {len(wines)} vins, {len(movements)} mouvements, {len(slots)} emplacements, {out.stat().st_size} octets")
