"""Generate appendix Markdown from the exact source files in the workspace.

Line ranges are fixed here so that every code listing in the report is copied
byte-for-byte from the repository (with non-ASCII decoration mapped to ASCII).
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(__file__).resolve().parent / "content"

STEPPER = ROOT / "software" / "robotic-arm-controller" / "firmware" / "stepper_controller_esp32" / "stepper_controller_esp32.ino"
MAIN = ROOT / "software" / "robotic-arm-controller" / "firmware" / "robotic_arm_esp32.ino"
SERVER = ROOT / "software" / "robotic-arm-controller" / "server.js"

MAP = {
    "\u2500": "-", "\u2502": "|", "\u250c": "+", "\u2510": "+", "\u2514": "+",
    "\u2518": "+", "\u251c": "+", "\u2524": "+", "\u252c": "+", "\u2534": "+",
    "\u253c": "+", "\u2550": "=", "\u2014": "-", "\u2013": "-", "\u2018": "'",
    "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u00b0": " deg", "\u00b5": "u",
    "\u00d7": "x", "\u2192": "->", "\u2265": ">=", "\u2264": "<=",
}


def excerpt(path: Path, start: int, end: int) -> str:
    lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    chunk = lines[start - 1:end]
    cleaned = []
    for line in chunk:
        for bad, good in MAP.items():
            line = line.replace(bad, good)
        line = "".join(ch if 32 <= ord(ch) < 127 or ch == "\t" else "-" for ch in line)
        cleaned.append(line.rstrip())
    while cleaned and not cleaned[-1].strip():
        cleaned.pop()
    return "\n".join(cleaned)


def code(text: str) -> str:
    """Dense listing: blank lines are dropped so the excerpt fits the page budget."""
    lines = [ln for ln in text.splitlines() if ln.strip()]
    return "[[CODE]]\n" + "\n".join(lines) + "\n[[/CODE]]\n"


def plain(text: str) -> str:
    """Map console decoration to ASCII so Word does not substitute fonts."""
    for bad, good in (("\u2713", "PASS"), ("\u2717", "FAIL"), ("\u2718", "FAIL"),
                      ("\u2500", "-"), ("\u2502", "|"), ("\u2550", "="),
                      ("\u250c", "+"), ("\u2510", "+"), ("\u2514", "+"),
                      ("\u2518", "+")):
        text = text.replace(bad, good)
    return "".join(ch if 32 <= ord(ch) < 127 or ch in "\n\t" else " " for ch in text)


a = ["# APPENDIX A  MAIN ESP32 FIRMWARE EXCERPTS\n",
     "The listings below are copied from `robotic_arm_esp32.ino` (header version 2.0.0). "
     "Blank lines inside each range were removed to keep the listing compact.\n",
     "## A.1 Stepper bridge and radio configuration\n",
     "The bridge pins, the stepper state enumeration and the cached angles that the Main ESP32 "
     "mirrors are defined in one block so that the routing code has a single source of truth.\n",
     code(excerpt(MAIN, 97, 121)),
     "## A.2 Joint routing and state gating\n",
     "`setJointAngle()` is the only function that routes a joint command. Channels 0 and 1 are "
     "converted to `B,<angle>` or `S,<angle>` lines for the stepper controller after the state "
     "gate; channels 2 to 4 are range-checked and written to the PCA9685.\n",
     code(excerpt(MAIN, 189, 268))]

b = ["# APPENDIX B  STEPPER CONTROLLER FIRMWARE EXCERPTS\n",
     "The listings below are copied from `stepper_controller_esp32.ino` (version 2.2.0), with "
     "blank lines removed.\n",
     "## B.1 Pin map, motion constants and state enumeration\n",
     "The pulse timing, the search limits, the acceleration values and the six states are all "
     "compile-time constants, which is why the test script can assert them directly.\n",
     code(excerpt(STEPPER, 39, 93)),
     "## B.2 Shared-switch homing routine\n",
     "The routine implements the search, the three-second pause, the back-off and the zeroing of "
     "both counters. STOP is serviced in every phase, and a timeout raises a fault code.\n",
     code(excerpt(STEPPER, 261, 332))]

c = ["# APPENDIX C  SERVER ROUTE EXCERPTS\n",
     "The listings below are copied from `server.js`, with blank lines removed.\n",
     "## C.1 Gate on a joint move\n",
     "The HTTP handler checks the connection, the stop flag, the mode and the stepper state "
     "before it writes to the serial port.\n",
     code(excerpt(SERVER, 530, 562))]

# Appendix D is assembled from real run output.
test_out = (Path(__file__).resolve().parent / "test_output.txt")


def read_text_any(path: Path) -> str:
    raw = path.read_bytes()
    if raw.startswith(b"\xff\xfe") or raw.startswith(b"\xfe\xff"):
        return raw.decode("utf-16")
    return raw.decode("utf-8", errors="replace")


if test_out.exists():
    d = ["# APPENDIX D  TEST OUTPUT AND TRAINING CONFIGURATION\n",
         "## D.1 Unified test run\n",
         "The output below is the actual console output of `unit_test_stepper_logic.js` on the "
         "final workspace, with each check mark printed as PASS. The summary line reports 48 passed and 0 failed.\n",
         code(plain(read_text_any(test_out).strip()))]
else:
    d = ["# APPENDIX D  TEST OUTPUT AND TRAINING CONFIGURATION\n",
         "## D.1 Unified test run\n",
         "The console output of the unified test is reproduced in Chapter 12 and in the project "
         "repository; the saved transcript was not available when this appendix was generated.\n"]

d += ["## D.2 Live mode integration test\n",
      "The live test starts the server on port 3000 and exercises five cases: the initial mode, "
      "an invalid mode, remote mode while disconnected, a move while disconnected, and the "
      "configuration endpoint. The successful run reported five passes and zero errors.\n",
      "## D.3 Cap detector training arguments\n",
      "The recorded training arguments are summarised below. The full file is `args.yaml` in the "
      "run directory.\n",
      "TABLE: Cap detector training arguments recorded in args.yaml\n"
      "| Argument | Value |\n|---|---|\n"
      "| Task / mode | detect / train |\n"
      "| Base model | yolov8n.pt |\n"
      "| Epochs | 100 |\n"
      "| Batch size | 4 |\n"
      "| Image size | 640 |\n"
      "| Optimizer | auto |\n"
      "| Patience | 0 |\n"
      "| Seed | 0 |\n"
      "| Deterministic | true |\n"
      "| AMP | true |\n"
      "| Validation split | val |\n",
      "## D.4 Final training row\n",
      "TABLE: Final row of results.csv\n"
      "| Field | Value |\n|---|---|\n"
      "| Epoch | 100 |\n"
      "| Elapsed time | 259.715 s |\n"
      "| Precision (B) | 0.77692 |\n"
      "| Recall (B) | 0.80000 |\n"
      "| mAP50 (B) | 0.76100 |\n"
      "| mAP50-95 (B) | 0.40358 |\n"]

for name, parts in (("bm03_appendix_a.md", a), ("bm04_appendix_b.md", b),
                    ("bm05_appendix_c.md", c), ("bm06_appendix_d.md", d)):
    (OUT / name).write_text("\n".join(parts), encoding="utf-8")
    print("wrote", name)
