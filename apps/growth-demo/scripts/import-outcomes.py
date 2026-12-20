"""Extract traceable activity rows, not approved assessments. Python standard library only."""
import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

source = Path(sys.argv[1])
ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
activities = []
with zipfile.ZipFile(source) as archive:
    strings = ["".join(x.itertext()) for x in ET.fromstring(archive.read("xl/sharedStrings.xml")).findall("s:si", ns)]
    for sheet_no, level, start, stage_column, topic_column in [(2, "M0", 2, "I", "P"), (5, "M1", 3, "G", "N")]:
        unit, day = "", ""
        for row in ET.fromstring(archive.read(f"xl/worksheets/sheet{sheet_no}.xml")).findall(".//s:row", ns):
            if int(row.get("r")) < start:
                continue
            cells = {}
            for cell in row.findall("s:c", ns):
                value = cell.find("s:v", ns)
                if value is not None:
                    cells[re.sub(r"\d", "", cell.get("r"))] = strings[int(value.text)] if cell.get("t") == "s" else value.text
            unit, day = cells.get("B") or unit, cells.get("C") or day
            if cells.get("F", "").strip():
                activities.append({"id": f"{level}-r{row.get('r')}", "level": level, "unit": unit.replace(".0", ""), "day": day.replace(".0", ""), "content": cells["F"].strip(), "kind": cells.get("E", ""), "stage": cells.get(stage_column, ""), "topic": cells.get(topic_column, ""), "source": f"{level}!F{row.get('r')}"})
result = {"file": source.name, "sha256": hashlib.sha256(source.read_bytes()).hexdigest(), "note": "Activity rows from M0 and M1 only; repeated activities preserved; not a deduplicated outcome catalog. Other workbook sheets inform proposed instruments.", "activities": activities}
Path(__file__).resolve().parents[1].joinpath("lib/workbook.json").write_text(json.dumps(result, ensure_ascii=False, indent=2))
print(f"Extracted {len(activities)} activity rows")
