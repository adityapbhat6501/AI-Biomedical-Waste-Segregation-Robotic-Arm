import json
from pathlib import Path

p = Path(__file__).resolve().parent / "figures_manifest.json"
d = json.loads(p.read_text(encoding="utf-8"))
w = {
    "fig_system_arch": 4.6, "fig_arm_geometry": 4.2, "fig_state_machine": 4.4,
    "fig_front": 2.6, "fig_side": 2.1, "fig_dashboard": 3.6,
    "fig_overall_flow": 3.5, "fig_homing_flow": 3.7, "fig_routing_flow": 4.6,
    "fig_vision_flow": 4.2, "fig_dfd0": 4.1, "fig_dfd1": 5.4,
    "fig_wiring": 5.0, "fig_power": 4.1, "fig_sequence": 4.8,
    "fig_yolo_results": 5.2, "fig_confusion": 3.4, "fig_pr_curve": 4.1,
    "fig_val_pred": 3.4, "fig_side2": 2.4,
}
for f in d["figures"]:
    f["width_in"] = w[f["key"]]
p.write_text(json.dumps(d, indent=2), encoding="utf-8")
print("widths updated")
