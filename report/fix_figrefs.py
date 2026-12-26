"""Convert static figure numbers in the chapter sources to cross-reference tokens.

The build script assigns numbers by order of appearance, so the text must not
hard-code them.
"""
import re
from pathlib import Path

CONTENT = Path(__file__).resolve().parent / "content"

MAP = {
    "1": "fig_system_arch",
    "3": "fig_state_machine",
    "4": "fig_front",
    "5": "fig_side",
    "6": "fig_dashboard",
    "7": "fig_overall_flow",
    "8": "fig_homing_flow",
    "9": "fig_routing_flow",
    "10": "fig_vision_flow",
    "11": "fig_dfd0",
    "12": "fig_dfd1",
    "13": "fig_wiring",
    "14": "fig_power",
    "15": "fig_sequence",
    "16": "fig_yolo_results",
    "17": "fig_confusion",
    "18": "fig_pr_curve",
    "19": "fig_val_pred",
    "20": "fig_side2",
}

for path in sorted(CONTENT.glob("*.md")):
    text = path.read_text(encoding="utf-8")
    original = text
    # range first
    text = text.replace("Fig. 16 to Fig. 18",
                        "Fig. [[FIGREF:fig_yolo_results]] to Fig. [[FIGREF:fig_pr_curve]]")
    def repl(m):
        num = m.group(1)
        key = MAP.get(num)
        return f"Fig. [[FIGREF:{key}]]" if key else m.group(0)
    text = re.sub(r"Fig\. (\d+)(?![\d\]])", repl, text)
    if text != original:
        path.write_text(text, encoding="utf-8")
        print("updated", path.name)

# report any remaining bare numbers
for path in sorted(CONTENT.glob("*.md")):
    for m in re.finditer(r"Fig\. (\d+)", path.read_text(encoding="utf-8")):
        print("REMAINING", path.name, m.group(0))
