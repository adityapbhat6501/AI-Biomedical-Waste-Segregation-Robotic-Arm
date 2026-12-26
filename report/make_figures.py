"""Generate code-accurate diagrams for the project report.

Only diagrams are drawn here. Photographs and experimental plots are copied
from the workspace without modification (aspect ratio preserved).
"""
import json
import shutil
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch, Rectangle, Circle
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(__file__).resolve().parent / "images"
OUT.mkdir(parents=True, exist_ok=True)

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 8,
    "axes.linewidth": 0.6,
})

BLUE = "#dbe8f5"
GREEN = "#dcefdc"
ORANGE = "#fbe6cf"
GREY = "#ececec"
PINK = "#f6dde3"
EDGE = "#333333"


def box(ax, x, y, w, h, text, fc=BLUE, fs=8, bold=False, rounded=0.02):
    p = FancyBboxPatch((x, y), w, h, boxstyle=f"round,pad=0.004,rounding_size={rounded}",
                       linewidth=0.8, edgecolor=EDGE, facecolor=fc)
    ax.add_patch(p)
    ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", fontsize=fs,
            fontweight="bold" if bold else "normal", wrap=True, linespacing=1.25)


def arrow(ax, x1, y1, x2, y2, text="", fs=7, style="-|>", ls="-", rad=0.0):
    p = FancyArrowPatch((x1, y1), (x2, y2), arrowstyle=style, mutation_scale=9,
                        linewidth=0.8, color=EDGE, linestyle=ls,
                        connectionstyle=f"arc3,rad={rad}")
    ax.add_patch(p)
    if text:
        ax.text((x1 + x2) / 2, (y1 + y2) / 2 + 0.015, text, ha="center", va="bottom",
                fontsize=fs, bbox=dict(fc="white", ec="none", pad=0.5))


def canvas(w=10, h=6.2):
    fig, ax = plt.subplots(figsize=(w, h))
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    return fig, ax


def save(fig, name):
    fig.savefig(OUT / name, dpi=220, bbox_inches="tight", facecolor="white")
    plt.close(fig)


# ---------------------------------------------------------------- Fig 1
fig, ax = canvas(10, 6.6)
box(ax, 0.02, 0.79, 0.22, 0.13, "Operator\n(web browser)", GREY, 8, True)
box(ax, 0.02, 0.58, 0.22, 0.13, "ESP32-C3 Mini\nremote (2 joysticks)", GREY, 8, True)
box(ax, 0.32, 0.68, 0.24, 0.16, "Node.js server\nExpress + ws + serialport\n(HTTP + WebSocket, port 3000)", ORANGE, 8, True)
box(ax, 0.32, 0.30, 0.24, 0.16, "Main ESP32 DevKit V1\nBluetooth SPP, ESP-NOW\ncommand router / bridge", GREEN, 8, True)
box(ax, 0.66, 0.30, 0.30, 0.16, "Stepper ESP32\nDRV8825 x2, NEMA17 x2\nshared limit switch GPIO 25", BLUE, 8, True)
box(ax, 0.66, 0.08, 0.30, 0.14, "PCA9685 (0x40, 50 Hz)\nElbow ch2, Wrist ch3,\nGripper ch4", PINK, 8, True)
box(ax, 0.02, 0.08, 0.22, 0.14, "Host vision process\nHSV tracker / YOLO\n(JSON over stdout)", GREY, 8, True)
arrow(ax, 0.24, 0.855, 0.32, 0.79, "HTTP / WebSocket")
arrow(ax, 0.24, 0.645, 0.34, 0.46, "ESP-NOW ch 1\nbroadcast")
arrow(ax, 0.56, 0.76, 0.56, 0.46, "USB serial 115200\n(newline commands)")
arrow(ax, 0.56, 0.38, 0.66, 0.38, "UART2 115200\nRX2 16 / TX2 17")
arrow(ax, 0.81, 0.30, 0.81, 0.22, "I2C\nSDA 22 / SCL 21")
arrow(ax, 0.24, 0.15, 0.32, 0.33, "vision JSON")
arrow(ax, 0.44, 0.68, 0.44, 0.46, "serial port", rad=0.0)
ax.text(0.5, 0.965, "System architecture of the implemented prototype", ha="center", fontsize=10, fontweight="bold")
save(fig, "fig_system_arch.png")

# ---------------------------------------------------------------- Fig 2
fig, ax = canvas(9, 6.2)
ax.set_xlim(-1.2, 1.2)
ax.set_ylim(-0.35, 1.05)
ax.set_aspect("equal")
ax.axis("off")
# base
ax.add_patch(Rectangle((-0.30, -0.10), 0.60, 0.10, fc=GREY, ec=EDGE, lw=0.8))
ax.add_patch(Circle((0, 0.0), 0.05, fc=BLUE, ec=EDGE, lw=0.8))
ax.annotate("", xy=(0.45, 0.0), xytext=(0.0, 0.0), arrowprops=dict(arrowstyle="-|>", lw=1.0))
ax.text(0.47, 0.0, r"$\theta_1$ (base yaw)", va="center", fontsize=8)
# shoulder at (0,0.18), upper arm to elbow
sh = (0.0, 0.18)
el = (0.42, 0.52)
wr = (0.78, 0.40)
ax.plot([sh[0], el[0]], [sh[1], el[1]], lw=8, color="#9fb7cc", solid_capstyle="round")
ax.plot([el[0], wr[0]], [el[1], wr[1]], lw=7, color="#b9c9a8", solid_capstyle="round")
ax.plot([wr[0], wr[0] + 0.14], [wr[1], wr[1] - 0.02], lw=4, color="#555555")
ax.add_patch(Circle(sh, 0.035, fc="white", ec=EDGE, lw=0.9))
ax.add_patch(Circle(el, 0.035, fc="white", ec=EDGE, lw=0.9))
ax.add_patch(Circle(wr, 0.030, fc="white", ec=EDGE, lw=0.9))
# horizontal reference
ax.plot([0, 0.62], [0.18, 0.18], ls="--", lw=0.7, color="#777777")
ax.plot([0.42, 0.42 + 0.30], [0.52, 0.52], ls="--", lw=0.7, color="#777777")
ax.annotate(r"$\theta_2$", xy=(0.13, 0.19), xytext=(0.14, 0.30), arrowprops=dict(arrowstyle="-", lw=0.7), fontsize=9)
ax.annotate(r"$\theta_3$ (servo angle; $90^\circ$ = straight)", xy=(0.50, 0.53), xytext=(0.42, 0.72), arrowprops=dict(arrowstyle="-", lw=0.7), fontsize=8)
ax.annotate(r"$L_1=150$ mm", xy=(0.21, 0.36), xytext=(0.08, 0.62), fontsize=8, arrowprops=dict(arrowstyle="-", lw=0.6))
ax.annotate(r"$L_2=140$ mm", xy=(0.60, 0.47), xytext=(0.60, 0.70), fontsize=8, arrowprops=dict(arrowstyle="-", lw=0.6))
ax.text(0.0, 0.10, "shoulder", fontsize=7, ha="center")
ax.text(0.42, 0.44, "elbow", fontsize=7, ha="center")
ax.text(0.80, 0.32, "wrist / tool", fontsize=7, ha="center")
ax.text(0.0, -0.32, "Planar convention used by the dashboard forward-kinematics model: base yaw $\\theta_1$, shoulder pitch $\\theta_2$, elbow deflection $\\theta_3-90^\\circ$.",
        ha="center", fontsize=7.5)
ax.text(0.0, 1.00, "Link geometry and joint-angle convention", ha="center", fontsize=10, fontweight="bold")
save(fig, "fig_arm_geometry.png")

# ---------------------------------------------------------------- Fig 3
fig, ax = canvas(9.4, 5.8)
states = {
    "UNHOMED": (0.03, 0.62),
    "HOMING": (0.30, 0.62),
    "READY": (0.57, 0.62),
    "MOVING": (0.57, 0.25),
    "STOPPED": (0.30, 0.25),
    "FAULT": (0.03, 0.25),
}
for name, (x, y) in states.items():
    box(ax, x, y, 0.22, 0.13, name, GREEN if name in ("READY", "MOVING") else (ORANGE if name == "HOMING" else GREY), 9, True)
arrow(ax, 0.14, 0.62, 0.30, 0.62, "HOME")
arrow(ax, 0.41, 0.62, 0.57, 0.62, "EVT,HOMED")
arrow(ax, 0.68, 0.62, 0.68, 0.38, "M / B / S / STEPS")
arrow(ax, 0.57, 0.31, 0.41, 0.31, "STOP")
arrow(ax, 0.30, 0.31, 0.14, 0.31, "CLEAR", ls="--")
arrow(ax, 0.25, 0.25, 0.20, 0.25, "")
arrow(ax, 0.68, 0.25, 0.68, 0.18, "")
ax.annotate("STOP during homing\n-> UNHOMED", xy=(0.30, 0.62), xytext=(0.13, 0.80),
            fontsize=7, arrowprops=dict(arrowstyle="-|>", lw=0.7))
ax.annotate("timeout -> FAULT\n(HOME_TIMEOUT_CW/CCW)", xy=(0.25, 0.62), xytext=(0.02, 0.88),
            fontsize=7, arrowprops=dict(arrowstyle="-|>", lw=0.7, ls="--"))
ax.annotate("link lost\n-> FAULT\nLINK_LOST", xy=(0.57, 0.25), xytext=(0.80, 0.10),
            fontsize=7, arrowprops=dict(arrowstyle="-|>", lw=0.7, ls="--"))
ax.annotate("arrival\nEVT,ARRIVED", xy=(0.68, 0.38), xytext=(0.80, 0.52),
            fontsize=7, arrowprops=dict(arrowstyle="-|>", lw=0.7))
ax.text(0.5, 0.96, "Stepper controller state machine (firmware v2.2.0)", ha="center", fontsize=10, fontweight="bold")
save(fig, "fig_state_machine.png")

# ---------------------------------------------------------------- Fig 4 overall flow
fig, ax = canvas(8.6, 7.2)
steps = [
    (0.30, 0.86, "Power on Main ESP32 and Stepper ESP32"),
    (0.30, 0.74, "Main ESP32: Bluetooth SPP, ESP-NOW ch 1,\nI2C probe at 0x40, UART2 link"),
    (0.30, 0.62, "Stepper ESP32 boots to UNHOMED\n(EVT,BOOT)"),
    (0.30, 0.50, "Operator opens dashboard and connects\n(USB serial or Bluetooth SPP)"),
    (0.30, 0.38, "Operator selects Home; both motors seek\nthe shared switch, pause 3 s, back off"),
    (0.30, 0.26, "EVT,HOMED -> READY; stepper sliders unlock"),
    (0.30, 0.14, "MANUAL / REMOTE / AUTONOMOUS operation\nSTOP freezes both controllers; RESUME/CLEAR"),
]
for i, (x, y, t) in enumerate(steps):
    box(ax, x, y, 0.40, 0.085, t, BLUE if i < 3 else (GREEN if i < 6 else ORANGE), 7.6)
    if i < len(steps) - 1:
        arrow(ax, x + 0.20, y, x + 0.20, y - 0.035)
ax.text(0.5, 0.975, "Overall system algorithm from power-up to motion", ha="center", fontsize=10, fontweight="bold")
save(fig, "fig_overall_flow.png")

# ---------------------------------------------------------------- Fig 5 homing
fig, ax = canvas(8.4, 7.4)
box(ax, 0.28, 0.88, 0.44, 0.06, "HOME / HOME,CW / HOME,CCW received", BLUE, 8)
box(ax, 0.28, 0.78, 0.44, 0.06, "State = HOMING; drivers enabled", BLUE, 8)
box(ax, 0.28, 0.68, 0.44, 0.06, "Is shared switch already pressed?", ORANGE, 8)
box(ax, 0.28, 0.56, 0.44, 0.06, "Pulse STEP on both motors toward switch", BLUE, 8)
box(ax, 0.28, 0.46, 0.44, 0.06, "STOP received during homing?", ORANGE, 8)
box(ax, 0.28, 0.36, 0.44, 0.06, "Switch pressed? (max 3200 steps)", ORANGE, 8)
box(ax, 0.28, 0.26, 0.44, 0.06, "Pause 3 s, then back off until released\n(max 2000 steps)", BLUE, 8)
box(ax, 0.28, 0.15, 0.44, 0.06, "Zero both counters; READY; EVT,HOMED,90.00,90.00", GREEN, 8)
for y in (0.88, 0.78, 0.68, 0.56, 0.46, 0.36, 0.26):
    arrow(ax, 0.50, y, 0.50, y - 0.04)
arrow(ax, 0.28, 0.49, 0.12, 0.49, "yes")
arrow(ax, 0.12, 0.49, 0.12, 0.18, "")
arrow(ax, 0.12, 0.18, 0.28, 0.18, "abort to UNHOMED")
arrow(ax, 0.72, 0.39, 0.86, 0.39, "no")
arrow(ax, 0.86, 0.39, 0.86, 0.59, "")
arrow(ax, 0.86, 0.59, 0.72, 0.59, "repeat")
arrow(ax, 0.28, 0.71, 0.12, 0.71, "yes")
arrow(ax, 0.12, 0.71, 0.12, 0.29, "")
arrow(ax, 0.12, 0.29, 0.28, 0.29, "skip search")
arrow(ax, 0.72, 0.39, 0.86, 0.39, "")
ax.text(0.86, 0.25, "timeout ->\nFAULT", fontsize=7, ha="center", color="#8b1a1a")
ax.text(0.5, 0.965, "Homing flowchart: one shared switch homes both joints", ha="center", fontsize=10, fontweight="bold")
save(fig, "fig_homing_flow.png")

# ---------------------------------------------------------------- Fig 6 routing
fig, ax = canvas(9.6, 6.2)
box(ax, 0.02, 0.78, 0.24, 0.10, "Line from Bluetooth SPP\nor USB serial", GREY, 8)
box(ax, 0.33, 0.78, 0.26, 0.10, "handleCommand()\ntrim + uppercase", ORANGE, 8)
arrow(ax, 0.26, 0.83, 0.33, 0.83)
box(ax, 0.02, 0.56, 0.24, 0.09, "PING / STATUS\nMODE / STOP / RESUME", BLUE, 7.5)
box(ax, 0.02, 0.40, 0.24, 0.09, "STP,<sub>\nforward verbatim", BLUE, 7.5)
box(ax, 0.02, 0.24, 0.24, 0.09, "SET / SETIMM / SETBLK\nchannel 0 or 1", BLUE, 7.5)
box(ax, 0.02, 0.08, 0.24, 0.09, "SET / SETIMM / SETBLK\nchannel 2, 3 or 4", BLUE, 7.5)
box(ax, 0.36, 0.56, 0.26, 0.09, "Reply to host\n(PONG, STATUS, MODE...)", GREEN, 7.5)
box(ax, 0.36, 0.40, 0.26, 0.09, "UART2 -> Stepper ESP\n(no state gate)", GREEN, 7.5)
box(ax, 0.36, 0.24, 0.26, 0.09, "Gate: OFFLINE / UNHOMED /\nBUSY / STOPPED / FAULT", PINK, 7.5)
box(ax, 0.36, 0.08, 0.26, 0.09, "PCA9685 PWM\nchannels 2-4", PINK, 7.5)
box(ax, 0.70, 0.24, 0.27, 0.09, "UART2: B,<angle> for base\nS,<angle> for shoulder", BLUE, 7.5)
box(ax, 0.70, 0.08, 0.27, 0.09, "Servo pulse 500-2500 us\n(600-2400 us gripper)", BLUE, 7.5)
for y in (0.605, 0.445, 0.285, 0.125):
    arrow(ax, 0.26, y, 0.36, y)
arrow(ax, 0.62, 0.445, 0.70, 0.285)
arrow(ax, 0.62, 0.125, 0.70, 0.125)
ax.text(0.5, 0.955, "Main ESP32 command routing and gating", ha="center", fontsize=10, fontweight="bold")
save(fig, "fig_routing_flow.png")

# ---------------------------------------------------------------- Fig 7 vision flow
fig, ax = canvas(9.2, 6.6)
box(ax, 0.03, 0.84, 0.28, 0.08, "Camera frame (480x360)", GREY, 8)
box(ax, 0.03, 0.71, 0.28, 0.08, "BGR -> HSV; two red ranges", ORANGE, 8)
box(ax, 0.03, 0.58, 0.28, 0.08, "Morphology; largest contour\n(area >= 400 px)", ORANGE, 8)
box(ax, 0.03, 0.45, 0.28, 0.08, "Centroid (cx, cy) and arm base\n(240, 330)", BLUE, 8)
box(ax, 0.03, 0.32, 0.28, 0.08, "atan2(dx, max(1,dy))\ntargetBase = 90 - angle", BLUE, 8)
box(ax, 0.03, 0.19, 0.28, 0.08, "Clamp 10..170 deg; aligned if |angle|<=3", BLUE, 8)
box(ax, 0.42, 0.55, 0.26, 0.10, "JSON line to Node.js\n(targetBase, dist, aligned)", GREEN, 8)
box(ax, 0.42, 0.36, 0.26, 0.10, "AUTONOMOUS mode:\nSET,0 and SET,1 servoing", GREEN, 8)
box(ax, 0.42, 0.17, 0.26, 0.10, "autoPick and aligned:\nPICK sequence", GREEN, 8)
box(ax, 0.74, 0.36, 0.23, 0.10, "Main ESP32\nroutes channels", ORANGE, 8)
box(ax, 0.74, 0.17, 0.23, 0.10, "Gripper closes,\narm lifts, drop zone", PINK, 8)
arrow(ax, 0.31, 0.88, 0.31, 0.79)
arrow(ax, 0.31, 0.75, 0.31, 0.66)
arrow(ax, 0.31, 0.62, 0.31, 0.53)
arrow(ax, 0.31, 0.49, 0.31, 0.40)
arrow(ax, 0.31, 0.36, 0.31, 0.27)
arrow(ax, 0.31, 0.23, 0.42, 0.60, "per frame")
arrow(ax, 0.68, 0.60, 0.68, 0.46)
arrow(ax, 0.68, 0.41, 0.68, 0.27)
arrow(ax, 0.68, 0.22, 0.74, 0.22)
arrow(ax, 0.55, 0.36, 0.74, 0.38)
ax.text(0.5, 0.96, "Vision servoing and pick sequence", ha="center", fontsize=10, fontweight="bold")
save(fig, "fig_vision_flow.png")

# ---------------------------------------------------------------- Fig 8 DFD 0
fig, ax = canvas(8.6, 5.0)
ax.add_patch(Circle((0.5, 0.48), 0.13, fc=BLUE, ec=EDGE, lw=0.9))
ax.text(0.5, 0.48, "0\nRobotic arm\ncontrol system", ha="center", va="center", fontsize=8)
box(ax, 0.02, 0.62, 0.18, 0.10, "Operator", GREY, 8)
box(ax, 0.02, 0.20, 0.18, 0.10, "Camera / scene", GREY, 8)
box(ax, 0.80, 0.62, 0.18, 0.10, "Arm and gripper", GREY, 8)
box(ax, 0.80, 0.20, 0.18, 0.10, "Waste bins", GREY, 8)
arrow(ax, 0.20, 0.67, 0.39, 0.55, "joint / mode commands")
arrow(ax, 0.39, 0.40, 0.20, 0.28, "status and logs")
arrow(ax, 0.20, 0.25, 0.40, 0.42, "images")
arrow(ax, 0.61, 0.55, 0.80, 0.67, "PWM and step pulses")
arrow(ax, 0.61, 0.42, 0.80, 0.25, "placed object")
ax.text(0.5, 0.92, "DFD level 0 (context diagram)", ha="center", fontsize=10, fontweight="bold")
save(fig, "fig_dfd0.png")

# ---------------------------------------------------------------- Fig 9 DFD 1
fig, ax = canvas(9.8, 6.4)
box(ax, 0.02, 0.70, 0.20, 0.12, "Operator", GREY, 8)
box(ax, 0.02, 0.24, 0.20, 0.12, "Camera", GREY, 8)
box(ax, 0.30, 0.70, 0.22, 0.12, "1.0\nCommand and\nmode service", BLUE, 8)
box(ax, 0.30, 0.46, 0.22, 0.12, "2.0\nMotion routing\nand gating", BLUE, 8)
box(ax, 0.30, 0.22, 0.22, 0.12, "3.0\nVision tracking\nand servoing", BLUE, 8)
box(ax, 0.62, 0.70, 0.22, 0.12, "4.0\nStepper control\n(homing + steps)", GREEN, 8)
box(ax, 0.62, 0.46, 0.22, 0.12, "5.0\nServo PWM\n(PCA9685)", GREEN, 8)
box(ax, 0.62, 0.22, 0.22, 0.12, "6.0\nPick and drop\nsequence", GREEN, 8)
box(ax, 0.87, 0.70, 0.11, 0.12, "D1\nstepper\nstate", ORANGE, 7)
box(ax, 0.87, 0.46, 0.11, 0.12, "D2\nconfig", ORANGE, 7)
box(ax, 0.87, 0.22, 0.11, 0.12, "D3\nsaved\npositions", ORANGE, 7)
arrow(ax, 0.22, 0.77, 0.30, 0.77, "commands")
arrow(ax, 0.52, 0.72, 0.62, 0.72, "ch 0/1")
arrow(ax, 0.52, 0.50, 0.62, 0.50, "ch 2-4")
arrow(ax, 0.41, 0.70, 0.41, 0.58, "validated command")
arrow(ax, 0.22, 0.30, 0.30, 0.30, "frames")
arrow(ax, 0.52, 0.30, 0.62, 0.30, "target angles")
arrow(ax, 0.52, 0.26, 0.62, 0.28, "")
arrow(ax, 0.84, 0.72, 0.87, 0.72, "")
arrow(ax, 0.84, 0.48, 0.87, 0.48, "")
arrow(ax, 0.41, 0.46, 0.41, 0.34, "SET,0 / SET,1")
ax.text(0.5, 0.94, "DFD level 1: decomposition of the control system", ha="center", fontsize=10, fontweight="bold")
save(fig, "fig_dfd1.png")

# ---------------------------------------------------------------- Fig 10 wiring
fig, ax = canvas(10, 6.6)
box(ax, 0.03, 0.66, 0.26, 0.20, "Main ESP32 DevKit V1\nGPIO 17 = TX2\nGPIO 16 = RX2\nGPIO 22 = SDA\nGPIO 21 = SCL", GREEN, 8, True)
box(ax, 0.40, 0.66, 0.26, 0.20, "Stepper ESP32\nGPIO 16 = RX2\nGPIO 17 = TX2\nGPIO 21/18 = base STEP/DIR\nGPIO 26/27 = shoulder STEP/DIR\nGPIO 23 = shared EN", BLUE, 7.4, True)
box(ax, 0.40, 0.34, 0.26, 0.18, "2 x DRV8825\nVMOT = 12 V\n100 uF at each VMOT\n1/16 microstep", ORANGE, 7.6, True)
box(ax, 0.40, 0.06, 0.26, 0.16, "2 x NEMA17\nBase and shoulder\n200 full steps/rev", GREY, 7.6, True)
box(ax, 0.75, 0.66, 0.22, 0.20, "PCA9685\nVCC = 5 V logic\nV+ = servo rail\nSDA/SCL at 0x40", PINK, 7.6, True)
box(ax, 0.75, 0.34, 0.22, 0.18, "Elbow ch2, Wrist ch3,\nGripper ch4\nMG996R, MG996R, MG90S", PINK, 7.4, True)
box(ax, 0.03, 0.34, 0.26, 0.14, "Shared limit switch\nGPIO 25, INPUT_PULLUP\npressed = LOW", ORANGE, 7.4, True)
box(ax, 0.03, 0.06, 0.26, 0.14, "12 V motor supply\n+ 100 uF per driver\ncommon ground", GREY, 7.4, True)
box(ax, 0.75, 0.06, 0.22, 0.14, "5 V servo supply\n(separate rail)\ncommon ground", GREY, 7.4, True)
arrow(ax, 0.29, 0.80, 0.40, 0.80, "TX2 17 -> RX2 16")
arrow(ax, 0.40, 0.72, 0.29, 0.72, "TX2 17 -> RX2 16")
arrow(ax, 0.53, 0.66, 0.53, 0.52, "STEP/DIR/EN")
arrow(ax, 0.53, 0.34, 0.53, 0.22, "coils")
arrow(ax, 0.29, 0.70, 0.75, 0.70, "SDA 22 / SCL 21")
arrow(ax, 0.86, 0.66, 0.86, 0.52, "PWM")
arrow(ax, 0.29, 0.41, 0.40, 0.43, "signal")
arrow(ax, 0.29, 0.13, 0.40, 0.36, "VMOT")
arrow(ax, 0.75, 0.13, 0.66, 0.36, "")
ax.text(0.5, 0.955, "Circuit and wiring diagram (signal and power)", ha="center", fontsize=10, fontweight="bold")
save(fig, "fig_wiring.png")

# ---------------------------------------------------------------- Fig 11 power tree
fig, ax = canvas(8.6, 5.0)
box(ax, 0.06, 0.66, 0.22, 0.14, "12 V motor supply", GREY, 8, True)
box(ax, 0.06, 0.30, 0.22, 0.14, "5 V servo supply", GREY, 8, True)
box(ax, 0.06, 0.06, 0.22, 0.12, "USB power bank /\nlaptop USB", GREY, 8, True)
box(ax, 0.42, 0.66, 0.24, 0.14, "DRV8825 VMOT\n+ 100 uF each", ORANGE, 8)
box(ax, 0.42, 0.30, 0.24, 0.14, "PCA9685 V+ and VCC\n(servo rail)", PINK, 8)
box(ax, 0.42, 0.06, 0.24, 0.12, "Main ESP32 and\nStepper ESP32", GREEN, 8)
box(ax, 0.76, 0.66, 0.20, 0.14, "NEMA17 x2", BLUE, 8)
box(ax, 0.76, 0.30, 0.20, 0.14, "Servos ch2-4", BLUE, 8)
arrow(ax, 0.28, 0.73, 0.42, 0.73)
arrow(ax, 0.28, 0.37, 0.42, 0.37)
arrow(ax, 0.28, 0.12, 0.42, 0.12)
arrow(ax, 0.66, 0.73, 0.76, 0.73)
arrow(ax, 0.66, 0.37, 0.76, 0.37)
ax.plot([0.16, 0.16, 0.88], [0.30, 0.02, 0.02], ls="--", lw=0.8, color="#8b1a1a")
ax.text(0.52, 0.005, "all grounds tied to one common point", fontsize=7, color="#8b1a1a", ha="center", va="bottom")
ax.text(0.5, 0.93, "Power distribution and isolation", ha="center", fontsize=10, fontweight="bold")
save(fig, "fig_power.png")

# ---------------------------------------------------------------- Fig 12 sequence
fig, ax = canvas(9.8, 5.6)
actors = [("Browser", 0.08), ("Node.js server", 0.32), ("Main ESP32", 0.56), ("Stepper ESP32", 0.82)]
for name, x in actors:
    box(ax, x - 0.075, 0.86, 0.15, 0.07, name, GREY, 8, True)
    ax.plot([x, x], [0.10, 0.86], lw=0.7, color="#555555")
msgs = [
    (0.08, 0.32, 0.78, "POST /api/stepper/home"),
    (0.32, 0.56, 0.72, "STP,HOME,CW"),
    (0.56, 0.82, 0.66, "HOME,CW"),
    (0.82, 0.56, 0.58, "OK; EVT,HOMING,CW"),
    (0.82, 0.56, 0.50, "EVT,HOMED,90.00,90.00"),
    (0.56, 0.32, 0.42, "STP,EVT,HOMED,90.00,90.00"),
    (0.32, 0.08, 0.34, "stepper_state: READY"),
    (0.08, 0.32, 0.26, "POST /api/stepper/move {base, shoulder}"),
    (0.32, 0.56, 0.20, "STP,M,<b>,<s>"),
    (0.56, 0.82, 0.14, "M,<b>,<s>"),
]
for x1, x2, y, label in msgs:
    arrow(ax, x1, y, x2, y, label, fs=7)
ax.text(0.5, 0.965, "Message sequence for homing followed by a stepper move", ha="center", fontsize=10, fontweight="bold")
save(fig, "fig_sequence.png")

# ---------------------------------------------------------------- copy real assets
copies = [
    (ROOT / "images" / "robot_front", "fig_front.jpg"),
    (ROOT / "images" / "robot_side", "fig_side.jpg"),
    (ROOT / "images" / "robot_side2", "fig_side2.jpg"),
    (ROOT / "images" / "robot_software", "fig_dashboard.jpg"),
    (ROOT / "yolo" / "runs" / "cap_detector" / "results.png", "fig_yolo_results.png"),
    (ROOT / "yolo" / "runs" / "cap_detector" / "confusion_matrix_normalized.png", "fig_confusion.png"),
    (ROOT / "yolo" / "runs" / "cap_detector" / "BoxPR_curve.png", "fig_pr_curve.png"),
    (ROOT / "yolo" / "runs" / "cap_detector" / "val_batch0_pred.jpg", "fig_val_pred.jpg"),
]
for src, dst in copies:
    if src.exists():
        shutil.copy2(src, OUT / dst)

# report pixel sizes for the manifest/QA
info = {}
for p in sorted(OUT.iterdir()):
    if p.suffix.lower() in (".png", ".jpg", ".jpeg"):
        with Image.open(p) as im:
            info[p.name] = im.size
(Path(__file__).resolve().parent / "image_sizes.json").write_text(json.dumps(info, indent=2))
print(json.dumps(info, indent=2))
