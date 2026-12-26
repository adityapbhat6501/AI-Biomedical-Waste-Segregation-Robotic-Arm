"""
camera.py - Top-View Cap/Red Object Detection and Accurate Robotic Arm Controller.

Designed for TOP-DOWN camera placement over the workspace.
Features:
  - Top-down visual reference system with on-screen ARM BASE calibration
  - Click anywhere on the camera window to set the physical Arm Base position
  - Real-time relative vector (dx, dy, distance, angle) from Arm Base to Red Item
  - Targeted inverse kinematics: computes exact Base yaw, Shoulder reach,
    Elbow elevation, and Wrist orientation
  - Smooth multi-step pick & drop sequence:
      1. Open Gripper
      2. Align Base precisely towards detected item
      3. Hover & descend onto target coordinates
      4. Clamp gripper firmly
      5. Lift object vertically
      6. Rotate to designated color bin (Red / Yellow / Blue)
      7. Drop item & return smoothly to Home
  - Persistent calibration saved to calibration.json
  - Compatible with both robotic_arm_esp32.ino and firmware/esp32

Controls:
  Left Click   = Place ARM BASE reference at clicked point
  Arrow / WASD = Nudge ARM BASE reference position
  I            = Toggle Base Yaw Invert (reverses left/right)
  C            = Reset ARM BASE to bottom-center
  M            = Manual Trigger (pick currently targeted item NOW)
  H            = Send arm HOME
  P            = Pause / Resume camera stream
  S            = Save snapshot frame to captures/
  Q / ESC      = Quit
"""

import argparse
import os
import time
import json
import math
import threading
import cv2
import numpy as np
from ultralytics import YOLO

# ── Optional serial import (graceful fallback if pyserial not installed) ──────
try:
    import serial
    import serial.tools.list_ports
    SERIAL_AVAILABLE = True
except ImportError:
    SERIAL_AVAILABLE = False
    print("[WARN] pyserial not installed. Run:  pip install pyserial")
    print("[WARN] Running in DEMO mode — commands will be displayed on screen.\n")

# ─── Configuration Paths & Defaults ──────────────────────────────────────────
SCRIPT_DIR         = os.path.dirname(os.path.abspath(__file__))
CALIB_FILE         = os.path.join(SCRIPT_DIR, "calibration.json")
LOCAL_MODEL        = os.path.join(SCRIPT_DIR, "runs", "cap_detector", "weights", "best.pt")
BIONIC_MODEL       = r"C:\Users\adity\OneDrive\Desktop\Bionic_hand_project\runs\detect\runs\cap_detector-2\weights\best.pt"
DEFAULT_MODEL      = LOCAL_MODEL if os.path.exists(LOCAL_MODEL) else \
                     (BIONIC_MODEL if os.path.exists(BIONIC_MODEL) else LOCAL_MODEL)

PHONE_STREAM_URL   = "http://192.168.29.88:8080/video"
CONFIDENCE_THRESH  = 0.40   # YOLO detection confidence threshold
CONFIRM_FRAMES     = 5      # consecutive frames before triggering arm
DISPLAY_WIDTH      = 960
DISPLAY_HEIGHT     = 720
SAVE_DIR           = os.path.join(SCRIPT_DIR, "captures")
UART_BAUD_RATE     = 115200

WINDOW_NAME        = "Top-View Cap Detector + Robotic Arm Controller"

# ─── Global State & Calibration ──────────────────────────────────────────────
calib = {
    "arm_base_x": DISPLAY_WIDTH // 2,
    "arm_base_y": int(DISPLAY_HEIGHT * 0.90),
    "base_invert": False,
    "reach_min_px": 90,
    "reach_max_px": 440,
    "base_center_angle": 90,
    "drop_angles": {
        "red": 45,
        "yellow": 135,
        "blue": 15
    }
}

calib_notice = ""
calib_notice_time = 0.0


def load_calibration():
    """Load calibration from calibration.json if present."""
    global calib
    if os.path.exists(CALIB_FILE):
        try:
            with open(CALIB_FILE, "r", encoding="utf-8") as f:
                saved = json.load(f)
                calib.update(saved)
            print(f"[CALIB] Loaded calibration from {CALIB_FILE}: Base=({calib['arm_base_x']}, {calib['arm_base_y']}), Invert={calib['base_invert']}")
        except Exception as e:
            print(f"[CALIB] Error reading calibration file: {e}")


def save_calibration():
    """Persist current calibration to calibration.json."""
    try:
        with open(CALIB_FILE, "w", encoding="utf-8") as f:
            json.dump(calib, f, indent=2)
        print(f"[CALIB] Saved calibration to {CALIB_FILE}")
    except Exception as e:
        print(f"[CALIB] Error saving calibration: {e}")


def set_notice(msg, duration=2.5):
    """Set temporary notice banner on screen."""
    global calib_notice, calib_notice_time
    calib_notice = msg
    calib_notice_time = time.time() + duration


# ═══════════════════════════════════════════════════════════════════════════════
#  Serial Helpers & Arm Communication
# ═══════════════════════════════════════════════════════════════════════════════

def find_serial_port():
    """Auto-detect the first USB-Serial port that looks like an ESP32."""
    if not SERIAL_AVAILABLE:
        return None
    ports = list(serial.tools.list_ports.comports())
    for p in ports:
        desc = (p.description or "").lower()
        if any(kw in desc for kw in ["cp210", "ch340", "uart", "esp", "usb"]):
            print(f"[serial] Auto-detected port: {p.device}  ({p.description})")
            return p.device
    if ports:
        print(f"[serial] Using first available port: {ports[0].device}")
        return ports[0].device
    return None


def open_serial(port, baud=UART_BAUD_RATE):
    """Open serial connection; return None on failure."""
    if not SERIAL_AVAILABLE or port is None:
        return None
    try:
        ser = serial.Serial(port, baud, timeout=2)
        time.sleep(1.5)       # wait for ESP32 reboot after DTR toggle
        ser.reset_input_buffer()
        print(f"[serial] Connected to {port} @ {baud} baud")
        return ser
    except Exception as e:
        print(f"[serial] Could not open {port}: {e}")
        return None


def send_command(ser, cmd_str, label=""):
    """Send a string command over serial and log response."""
    if not cmd_str.endswith("\n"):
        cmd_str += "\n"
    if ser is None:
        print(f"[DEMO] Would send → {cmd_str.strip()}  ({label})")
        return
    try:
        ser.write(cmd_str.encode("utf-8"))
        ser.flush()
        print(f"[serial] Sent → {cmd_str.strip()}  ({label})")
    except Exception as e:
        print(f"[serial] Send error: {e}")


def wait_for_ready(ser, timeout=4.0):
    """Read incoming serial lines until buffer clears or done response."""
    if ser is None:
        time.sleep(0.3)
        return
    deadline = time.time() + timeout
    while time.time() < deadline:
        if ser.in_waiting:
            line = ser.readline().decode("utf-8", errors="ignore").strip()
            if line:
                print(f"[ESP32] {line}")
                if "DONE" in line or "OK" in line:
                    return
        time.sleep(0.04)


# ═══════════════════════════════════════════════════════════════════════════════
#  Kinematics & Coordinate Mapping
# ═══════════════════════════════════════════════════════════════════════════════

def compute_arm_kinematics(cap_x, cap_y, arm_x, arm_y, invert_base=False):
    """
    Given the top-view pixel coordinates of the Red Cap and the Arm Base:
      - Computes displacement vector (dx, dy)
      - Computes distance in pixels (reach)
      - Computes azimuth angle in degrees relative to arm forward axis
      - Maps to Base servo angle (10° - 170°, 90° = forward)
      - Maps distance to Shoulder, Elbow, and Wrist angles
    """
    dx = cap_x - arm_x
    dy = arm_y - cap_y  # positive when item is forward in front of arm (upward in frame)

    dist = float(math.hypot(dx, dy))
    angle_rad = math.atan2(dx, max(1.0, dy))
    angle_deg = float(math.degrees(angle_rad))

    # Base yaw calculation
    if invert_base:
        target_base = int(round(90.0 + angle_deg))
    else:
        target_base = int(round(90.0 - angle_deg))
    target_base = max(10, min(170, target_base))

    # Reach interpolation
    r_min = float(calib.get("reach_min_px", 90))
    r_max = float(calib.get("reach_max_px", 440))
    reach_norm = max(0.0, min(1.0, (dist - r_min) / max(1.0, r_max - r_min)))

    # Joint angles for descending onto table surface:
    # Close distance: Shoulder ~76°, Elbow ~145°, Wrist ~155°
    # Far distance:   Shoulder ~52°, Elbow ~105°, Wrist ~135° (keeps gripper pointing down)
    target_shoulder = int(round(76.0 - reach_norm * 24.0))
    target_elbow    = int(round(145.0 - reach_norm * 40.0))
    target_wrist    = int(round(155.0 - reach_norm * 20.0))

    target_shoulder = max(20, min(150, target_shoulder))
    target_elbow    = max(10, min(160, target_elbow))
    target_wrist    = max(10, min(170, target_wrist))

    in_reach = (dist >= r_min * 0.7) and (dist <= r_max * 1.2)

    return {
        "dx": dx,
        "dy": dy,
        "dist": round(dist, 1),
        "angle_deg": round(angle_deg, 1),
        "target_base": target_base,
        "target_shoulder": target_shoulder,
        "target_elbow": target_elbow,
        "target_wrist": target_wrist,
        "reach_norm": round(reach_norm, 2),
        "in_reach": in_reach
    }


# ═══════════════════════════════════════════════════════════════════════════════
#  Targeted Pick & Drop Sequence
# ═══════════════════════════════════════════════════════════════════════════════

def run_targeted_pick_and_drop(ser, target_base, target_shoulder, target_elbow, target_wrist,
                               dist, waste_class="red", status_callback=None):
    """
    Executes an accurate, multi-step pick-and-drop sequence directed to the item's position.
    """
    drop_angles = calib.get("drop_angles", {"red": 45, "yellow": 135, "blue": 15})
    drop_base = drop_angles.get(waste_class.lower(), 45)

    def update_status(step_msg):
        print(f"[ARM] {step_msg}")
        if status_callback:
            status_callback(step_msg)

    print("\n" + "═" * 60)
    print("  TARGETED ARM SEQUENCE STARTING")
    print(f"  Target: Base={target_base}°, Shoulder={target_shoulder}°, Elbow={target_elbow}°, Wrist={target_wrist}°")
    print(f"  Reach Distance: {int(dist)}px | Waste Bin: {waste_class.upper()} ({drop_base}°)")
    print("═" * 60)

    try:
        # Step 1: Open Gripper
        update_status("Step 1/8: Opening gripper (wide)")
        send_command(ser, "SETBLK,4,85", "Gripper Open")
        time.sleep(0.4)

        # Step 2: Rotate Base to target angle
        update_status(f"Step 2/8: Aligning Base directly to object at {target_base}°")
        send_command(ser, f"SETBLK,0,{target_base}", f"Base Yaw → {target_base}°")
        time.sleep(0.6)

        # Step 3: Hover above item (pre-approach)
        hover_shoulder = min(150, target_shoulder + 14)
        hover_elbow    = min(160, target_elbow + 12)
        update_status(f"Step 3/8: Hovering above object (Shoulder: {hover_shoulder}°, Elbow: {hover_elbow}°)")
        send_command(ser, f"SETBLK,1,{hover_shoulder}", "Hover Shoulder")
        send_command(ser, f"SETBLK,2,{hover_elbow}", "Hover Elbow")
        send_command(ser, f"SETBLK,3,{target_wrist}", "Wrist Level")
        time.sleep(0.8)

        # Step 4: Descend onto object
        update_status(f"Step 4/8: Descending onto object (Shoulder: {target_shoulder}°, Elbow: {target_elbow}°)")
        send_command(ser, f"SETBLK,1,{target_shoulder}", "Descend Shoulder")
        send_command(ser, f"SETBLK,2,{target_elbow}", "Descend Elbow")
        time.sleep(0.7)

        # Step 5: Clamp Gripper firmly
        update_status("Step 5/8: Clamping gripper onto red object")
        send_command(ser, "SET,4,25", "Gripper Clamp")
        time.sleep(0.6)

        # Step 6: Lift object vertically
        update_status("Step 6/8: Lifting object safely into carry height")
        send_command(ser, "SETBLK,1,90", "Lift Shoulder")
        send_command(ser, "SETBLK,2,150", "Retract Elbow")
        send_command(ser, "SETBLK,3,165", "Wrist Home")
        time.sleep(0.9)

        # Step 7: Swing to Waste Bin
        update_status(f"Step 7/8: Rotating Base to {waste_class.upper()} bin ({drop_base}°)")
        send_command(ser, f"SETBLK,0,{drop_base}", f"Base to Bin → {drop_base}°")
        time.sleep(0.7)

        # Step 8: Release item
        update_status("Step 8/8: Opening gripper — object dropped into bin")
        send_command(ser, "SET,4,85", "Gripper Drop")
        time.sleep(0.5)

        # Step 9: Return to Home
        update_status("Returning arm to HOME position")
        send_command(ser, "SETBLK,0,90", "Base Home")
        send_command(ser, "SETBLK,1,90", "Shoulder Home")
        send_command(ser, "SETBLK,2,155", "Elbow Home")
        send_command(ser, "SETBLK,3,165", "Wrist Home")
        send_command(ser, "SETBLK,4,58", "Gripper Home")
        time.sleep(0.8)

        print("═" * 60)
        print("✓ TARGETED ARM SEQUENCE SUCCESSFULLY COMPLETED!")
        print("═" * 60 + "\n")
        update_status("READY — Object sorted")

    except Exception as e:
        print(f"[ARM ERROR] Sequence interrupted: {e}")
        update_status(f"Error: {e}")


# ═══════════════════════════════════════════════════════════════════════════════
#  Mouse Callback for Interactive Arm Base Calibration
# ═══════════════════════════════════════════════════════════════════════════════

def on_mouse_click(event, x, y, flags, param):
    """Click on camera window to place the ARM BASE reference."""
    if event == cv2.EVENT_LBUTTONDOWN:
        calib["arm_base_x"] = int(x)
        calib["arm_base_y"] = int(y)
        save_calibration()
        set_notice(f"ARM BASE SET TO ({x}, {y})", 3.0)


# ═══════════════════════════════════════════════════════════════════════════════
#  HUD Drawing Functions
# ═══════════════════════════════════════════════════════════════════════════════

def draw_top_view_hud(display, cap_box, cap_conf, cap_x, cap_y, kin,
                      arm_busy, arm_status_text, confirm_count, paused, frame_idx, source_label):
    h, w = display.shape[:2]
    ax = calib.get("arm_base_x", w // 2)
    ay = calib.get("arm_base_y", int(h * 0.90))
    inv = calib.get("base_invert", False)
    r_min = calib.get("reach_min_px", 90)
    r_max = calib.get("reach_max_px", 440)

    # 1. Workspace Reach Circles around Arm Base
    cv2.circle(display, (ax, ay), r_min, (50, 70, 90), 1, cv2.LINE_AA)
    cv2.circle(display, (ax, ay), r_max, (40, 80, 110), 1, cv2.LINE_AA)

    # 2. Vector line between Arm Base and Red Object if detected
    if cap_x is not None and cap_y is not None and kin is not None:
        line_color = (0, 255, 120) if kin["in_reach"] else (0, 165, 255)
        if arm_busy:
            line_color = (0, 140, 255)

        # Draw connecting vector
        cv2.line(display, (ax, ay), (cap_x, cap_y), line_color, 2, cv2.LINE_AA)

        # Midpoint info pill
        mx, my = (ax + cap_x) // 2, (ay + cap_y) // 2
        info_str = f"Dist: {int(kin['dist'])}px  Ang: {kin['angle_deg']:+.1f}deg -> Base: {kin['target_base']}deg"
        (itw, ith), _ = cv2.getTextSize(info_str, cv2.FONT_HERSHEY_SIMPLEX, 0.45, 1)
        cv2.rectangle(display, (mx - itw // 2 - 6, my - ith - 8),
                      (mx + itw // 2 + 6, my + 6), (15, 15, 25), cv2.FILLED)
        cv2.rectangle(display, (mx - itw // 2 - 6, my - ith - 8),
                      (mx + itw // 2 + 6, my + 6), line_color, 1)
        cv2.putText(display, info_str, (mx - itw // 2, my - 1),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1, cv2.LINE_AA)

        # Target bounding box & crosshair on Red Cap
        if cap_box:
            x1, y1, x2, y2 = cap_box
            # Contrast border
            cv2.rectangle(display, (x1, y1), (x2, y2), line_color, 2)
            # Label banner
            cap_lbl = f"RED ITEM  {cap_conf:.2f}"
            (tw, th), _ = cv2.getTextSize(cap_lbl, cv2.FONT_HERSHEY_SIMPLEX, 0.55, 2)
            cv2.rectangle(display, (x1, y1 - th - 8), (x1 + tw + 8, y1), line_color, cv2.FILLED)
            cv2.putText(display, cap_lbl, (x1 + 4, y1 - 4),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.55, (10, 10, 10), 2, cv2.LINE_AA)

        # Center target crosshair
        cv2.circle(display, (cap_x, cap_y), 6, (0, 0, 255), -1)
        cv2.drawMarker(display, (cap_x, cap_y), (0, 255, 255), cv2.MARKER_CROSS, 16, 2)

    # 3. Arm Base Reference Marker (always prominent)
    cv2.circle(display, (ax, ay), 16, (255, 200, 0), 2, cv2.LINE_AA)
    cv2.circle(display, (ax, ay), 4, (0, 255, 255), -1)
    cv2.drawMarker(display, (ax, ay), (255, 180, 0), cv2.MARKER_CROSS, 28, 2)

    base_tag = f"ARM BASE ({ax}, {ay})"
    (btw, bth), _ = cv2.getTextSize(base_tag, cv2.FONT_HERSHEY_SIMPLEX, 0.45, 1)
    tag_y = min(h - 38, ay + 26)
    cv2.rectangle(display, (ax - btw // 2 - 6, tag_y - bth - 4),
                  (ax + btw // 2 + 6, tag_y + 4), (20, 25, 40), cv2.FILLED)
    cv2.rectangle(display, (ax - btw // 2 - 6, tag_y - bth - 4),
                  (ax + btw // 2 + 6, tag_y + 4), (255, 180, 0), 1)
    cv2.putText(display, base_tag, (ax - btw // 2, tag_y - 1),
                cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 220, 100), 1, cv2.LINE_AA)

    # 4. Top Status Header Bar
    cv2.rectangle(display, (0, 0), (w, 52), (18, 20, 28), cv2.FILLED)
    cv2.line(display, (0, 52), (w, 52), (45, 50, 70), 1)

    if arm_busy:
        status_text = f"ARM MOVING: {arm_status_text}"
        status_color = (0, 165, 255)
    elif cap_x is not None:
        if kin and kin["in_reach"]:
            status_text = f"TARGET ACQUIRED [{confirm_count}/{CONFIRM_FRAMES}] -> Base: {kin['target_base']}deg  Reach: {int(kin['dist'])}px"
            status_color = (0, 255, 120)
        else:
            status_text = f"RED ITEM DETECTED (OUT OF REACH) [{confirm_count}/{CONFIRM_FRAMES}]"
            status_color = (0, 215, 255)
    else:
        status_text = "SEARCHING FOR RED OBJECT ON WORKSPACE..."
        status_color = (150, 160, 180)

    if paused:
        status_text = "STREAM PAUSED"
        status_color = (130, 130, 130)

    cv2.putText(display, status_text, (14, 33),
                cv2.FONT_HERSHEY_SIMPLEX, 0.65, status_color, 2, cv2.LINE_AA)

    # Source & Frame Badge in top right
    sub_label = f"{source_label} | #{frame_idx}"
    (slw, _), _ = cv2.getTextSize(sub_label, cv2.FONT_HERSHEY_SIMPLEX, 0.45, 1)
    cv2.putText(display, sub_label, (w - slw - 14, 33),
                cv2.FONT_HERSHEY_SIMPLEX, 0.45, (160, 170, 190), 1, cv2.LINE_AA)

    # 5. Temporary Notification Flash (if active)
    now = time.time()
    if calib_notice and now < calib_notice_time:
        (ntw, nth), _ = cv2.getTextSize(calib_notice, cv2.FONT_HERSHEY_SIMPLEX, 0.7, 2)
        ny = 90
        cv2.rectangle(display, (w // 2 - ntw // 2 - 14, ny - nth - 8),
                      (w // 2 + ntw // 2 + 14, ny + 8), (0, 140, 255), cv2.FILLED)
        cv2.putText(display, calib_notice, (w // 2 - ntw // 2, ny),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2, cv2.LINE_AA)

    # 6. Bottom Controls Helper Bar
    cv2.rectangle(display, (0, h - 30), (w, h), (14, 16, 22), cv2.FILLED)
    inv_str = "ON" if inv else "OFF"
    helper = f"[Click] Set Arm Base  |  [I] Invert Base: {inv_str}  |  [C] Center Base  |  [M] Manual Pick  |  [H] Home  |  [Q] Quit"
    cv2.putText(display, helper, (12, h - 10),
                cv2.FONT_HERSHEY_SIMPLEX, 0.42, (180, 190, 210), 1, cv2.LINE_AA)


# ═══════════════════════════════════════════════════════════════════════════════
#  Main Execution Loop
# ═══════════════════════════════════════════════════════════════════════════════

def main():
    global calib
    parser = argparse.ArgumentParser(description="Top-View Cap Detector + Accurate Arm Controller")
    parser.add_argument("--model",  default=DEFAULT_MODEL,
                        help="Path to best.pt YOLO weights")
    parser.add_argument("--source", default=PHONE_STREAM_URL,
                        help="Camera index (0) or IP Webcam URL")
    parser.add_argument("--conf",   type=float, default=CONFIDENCE_THRESH,
                        help="YOLO confidence threshold (0-1)")
    parser.add_argument("--port",   default=None,
                        help="Serial port (e.g. COM3). Auto-detected if omitted.")
    parser.add_argument("--waste",  default="red",
                        choices=["red", "yellow", "blue"],
                        help="Waste bin to drop in (default: red)")
    parser.add_argument("--arm-x",  type=int, default=None,
                        help="Initial Arm Base X coordinate in pixels")
    parser.add_argument("--arm-y",  type=int, default=None,
                        help="Initial Arm Base Y coordinate in pixels")
    parser.add_argument("--invert", action="store_true", default=None,
                        help="Invert base yaw rotation direction")
    args = parser.parse_args()

    # Load persistent calibration
    load_calibration()

    if args.arm_x is not None:
        calib["arm_base_x"] = args.arm_x
    if args.arm_y is not None:
        calib["arm_base_y"] = args.arm_y
    if args.invert is not None:
        calib["base_invert"] = bool(args.invert)

    # ── Source: int vs string URL ─────────────────────────────────────────────
    source = args.source
    if isinstance(source, str) and source.isdigit():
        source = int(source)

    # ── Resolve model path ───────────────────────────────────────────────────
    model_path = args.model
    if not os.path.exists(model_path):
        for candidate in [LOCAL_MODEL, BIONIC_MODEL,
                          os.path.join(SCRIPT_DIR, "runs", "cap_detector", "weights", "best.pt")]:
            if os.path.exists(candidate):
                model_path = candidate
                break
    if not os.path.exists(model_path):
        print(f"[ERROR] Model not found: {args.model}")
        print("Train the model first:  python train.py")
        return

    print(f"[YOLO]   Loading model  : {model_path}")
    model = YOLO(model_path)
    print(f"[YOLO]   Confidence     : {args.conf}")

    # ── Serial (USB) to ESP32 ────────────────────────────────────────────────
    port = args.port or find_serial_port()
    ser  = open_serial(port)
    if ser is None:
        print("[INFO]  Running in DEMO mode — arm commands printed and rendered on HUD.")

    # ── Open phone camera stream ──────────────────────────────────────────────
    print(f"\n[CAM]   Opening source : {source}")
    cap = cv2.VideoCapture(source)
    if not cap.isOpened():
        print(f"[ERROR] Cannot open source: {source}")
        print("  Make sure:")
        print("    1. IP Webcam app is running on phone (tap 'Start server')")
        print("    2. Phone & laptop are on the same WiFi network")
        print(f"    3. URL is reachable: {source}")
        print("    Or try laptop webcam: python camera.py --source 0")
        return

    print(f"[CAM]   Stream open OK")
    os.makedirs(SAVE_DIR, exist_ok=True)

    cv2.namedWindow(WINDOW_NAME, cv2.WINDOW_NORMAL)
    cv2.resizeWindow(WINDOW_NAME, DISPLAY_WIDTH, DISPLAY_HEIGHT)
    cv2.setMouseCallback(WINDOW_NAME, on_mouse_click)

    # ── State ─────────────────────────────────────────────────────────────────
    confirm_count = 0
    confirmed     = False
    arm_busy      = False
    arm_status_text = "Idle"
    paused        = False
    frame_idx     = 0

    last_kin = None
    last_cap_x = None
    last_cap_y = None

    source_label = "PHONE CAM" if isinstance(source, str) else f"WEBCAM {source}"

    print("\n" + "═" * 60)
    print("  TOP-VIEW ROBOTIC ARM TRACKING READY")
    print(f"  Arm Base Reference: ({calib['arm_base_x']}, {calib['arm_base_y']})")
    print("  TIP: Click anywhere on the video window to reposition Arm Base!")
    print("═" * 60 + "\n")

    while True:
        # ── Read frame ────────────────────────────────────────────────────────
        if not paused:
            ret, frame = cap.read()
            if not ret or frame is None:
                time.sleep(0.05)
                continue
            frame_idx += 1

            # Ensure desired output size
            if frame.shape[1] != DISPLAY_WIDTH or frame.shape[0] != DISPLAY_HEIGHT:
                frame = cv2.resize(frame, (DISPLAY_WIDTH, DISPLAY_HEIGHT))

        display = frame.copy()

        # ── YOLO Inference ────────────────────────────────────────────────────
        results    = model(frame, conf=args.conf, verbose=False)
        detections = results[0].boxes

        cap_found = False
        cap_box   = None
        cap_conf  = 0.0
        cap_x = cap_y = None
        kin = None

        if len(detections) > 0:
            det  = detections[0]
            box  = det.xyxy[0].tolist()
            cap_conf = float(det.conf[0])
            x1, y1, x2, y2 = map(int, box)
            cap_box = (x1, y1, x2, y2)
            cap_x = (x1 + x2) // 2
            cap_y = (y1 + y2) // 2
            cap_found = True

            last_cap_x = cap_x
            last_cap_y = cap_y

            # Compute relative vector and inverse kinematics from Arm Base
            kin = compute_arm_kinematics(
                cap_x, cap_y,
                calib["arm_base_x"], calib["arm_base_y"],
                calib.get("base_invert", False)
            )
            last_kin = kin

        # ── Confirmation Logic ────────────────────────────────────────────────
        if cap_found and kin and kin["in_reach"]:
            confirm_count += 1
        else:
            confirm_count = 0
            confirmed     = False

        # Trigger accurate arm sequence when target confirmed and arm is free
        if confirm_count >= CONFIRM_FRAMES and not confirmed and not arm_busy:
            confirmed = True
            arm_busy  = True

            t_base     = kin["target_base"]
            t_shoulder = kin["target_shoulder"]
            t_elbow    = kin["target_elbow"]
            t_wrist    = kin["target_wrist"]
            t_dist     = kin["dist"]

            print(f"\n{'=' * 60}")
            print("  RED CAP CONFIRMED — EXECUTING TARGETED PICK")
            print(f"  Object Coordinate : ({cap_x}, {cap_y})")
            print(f"  Arm Base Reference: ({calib['arm_base_x']}, {calib['arm_base_y']})")
            print(f"  Relative Vector   : DX={kin['dx']:+d}px, DY={kin['dy']:+d}px, Dist={t_dist}px")
            print(f"  Azimuth Angle     : {kin['angle_deg']:+.1f}°")
            print(f"  Target Servos     : Base={t_base}°, Shoulder={t_shoulder}°, Elbow={t_elbow}°, Wrist={t_wrist}°")
            print(f"  Destination Bin   : {args.waste.upper()}")
            print(f"{'=' * 60}\n")

            def arm_worker():
                nonlocal arm_busy, arm_status_text
                try:
                    def set_st(msg):
                        nonlocal arm_status_text
                        arm_status_text = msg

                    run_targeted_pick_and_drop(
                        ser,
                        target_base=t_base,
                        target_shoulder=t_shoulder,
                        target_elbow=t_elbow,
                        target_wrist=t_wrist,
                        dist=t_dist,
                        waste_class=args.waste,
                        status_callback=set_st
                    )
                finally:
                    arm_busy = False

            threading.Thread(target=arm_worker, daemon=True).start()

        # Reset confirmation when arm completes
        if not arm_busy and confirmed:
            confirmed = False

        # ── Draw Top-View HUD ─────────────────────────────────────────────────
        draw_top_view_hud(
            display,
            cap_box=cap_box,
            cap_conf=cap_conf,
            cap_x=cap_x,
            cap_y=cap_y,
            kin=kin or last_kin,
            arm_busy=arm_busy,
            arm_status_text=arm_status_text,
            confirm_count=confirm_count,
            paused=paused,
            frame_idx=frame_idx,
            source_label=source_label
        )

        cv2.imshow(WINDOW_NAME, display)

        # ── Key Handling ──────────────────────────────────────────────────────
        key = cv2.waitKey(1) & 0xFF
        if key in (ord("q"), 27):  # Q or ESC
            break
        elif key == ord("s"):      # S = Save Snapshot
            fname = os.path.join(SAVE_DIR, f"top_view_{frame_idx:05d}.jpg")
            cv2.imwrite(fname, display)
            set_notice(f"SNAPSHOT SAVED: {os.path.basename(fname)}")
        elif key == ord("p"):      # P = Pause
            paused = not paused
            set_notice("PAUSED" if paused else "RESUMED")
        elif key == ord("i"):      # I = Invert Base Direction
            calib["base_invert"] = not calib.get("base_invert", False)
            save_calibration()
            inv_state = "ON" if calib["base_invert"] else "OFF"
            set_notice(f"BASE INVERT: {inv_state}")
        elif key == ord("c"):      # C = Center Base Reference
            calib["arm_base_x"] = DISPLAY_WIDTH // 2
            calib["arm_base_y"] = int(DISPLAY_HEIGHT * 0.90)
            save_calibration()
            set_notice("ARM BASE RESET TO BOTTOM-CENTER")
        elif key == ord("h"):      # H = Send Arm HOME
            if ser:
                send_command(ser, "HOME\n", "Return Home")
            set_notice("ARM SENT HOME")
        elif key in (ord("w"), 82): # Up arrow or W
            calib["arm_base_y"] = max(10, calib["arm_base_y"] - 5)
            save_calibration()
        elif key in (ord("s"), 84): # Down arrow
            calib["arm_base_y"] = min(DISPLAY_HEIGHT - 10, calib["arm_base_y"] + 5)
            save_calibration()
        elif key in (ord("a"), 81): # Left arrow or A
            calib["arm_base_x"] = max(10, calib["arm_base_x"] - 5)
            save_calibration()
        elif key in (ord("d"), 83): # Right arrow or D
            calib["arm_base_x"] = min(DISPLAY_WIDTH - 10, calib["arm_base_x"] + 5)
            save_calibration()
        elif key == ord("m"):      # M = Force Manual Pick
            if not arm_busy and last_kin is not None:
                print("[MANUAL] Triggering targeted pick manually...")
                arm_busy  = True
                confirmed = True
                t_k = last_kin
                threading.Thread(
                    target=lambda: [
                        run_targeted_pick_and_drop(
                            ser,
                            target_base=t_k["target_base"],
                            target_shoulder=t_k["target_shoulder"],
                            target_elbow=t_k["target_elbow"],
                            target_wrist=t_k["target_wrist"],
                            dist=t_k["dist"],
                            waste_class=args.waste
                        ),
                        globals().update(arm_busy=False)
                    ],
                    daemon=True
                ).start()
            elif arm_busy:
                set_notice("ARM IS CURRENTLY BUSY", 1.5)
            else:
                set_notice("NO TARGET DETECTED TO PICK", 1.5)

    # ── Cleanup ───────────────────────────────────────────────────────────────
    cap.release()
    cv2.destroyAllWindows()
    if ser:
        try:
            send_command(ser, "HOME\n", "Exit Return Home")
            time.sleep(0.8)
            ser.close()
        except Exception:
            pass
    print("Top-view tracker closed. Arm sent HOME.")


if __name__ == "__main__":
    main()
