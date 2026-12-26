#!/usr/bin/env python3
"""
tracker.py — Red-Object Detection and Tracking via OpenCV
Captures video from the local camera, performs HSV-based red-color detection
with dual hue ranges, applies noise reduction and contour filtering, computes
bounding box, center point, and coordinates, and outputs structured JSON frames
to stdout for consumption by the Node.js backend.
"""

import sys
import os
import json
import time
import argparse
import base64
import threading
import math
import cv2
import numpy as np

# Ensure stdout is in utf-8 mode
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


def parse_args():
    parser = argparse.ArgumentParser(description="Live Red Object Tracker")
    parser.add_argument("--config", type=str, default="", help="Path to vision-config.json")
    parser.add_argument("--camera", type=int, default=None, help="Camera device index (default: 0)")
    parser.add_argument("--source", type=str, default=None, help="Camera source: index int OR URL (e.g. http://192.168.29.88:8080/video)")
    parser.add_argument("--width", type=int, default=None, help="Frame width (default: 480)")
    parser.add_argument("--height", type=int, default=None, help="Frame height (default: 360)")
    parser.add_argument("--fps", type=int, default=None, help="Target frames per second (default: 20)")
    parser.add_argument("--quality", type=int, default=None, help="JPEG compression quality 1-100 (default: 55)")
    parser.add_argument("--min-area", type=int, default=None, help="Minimum contour area for detection (default: 400)")

    parser.add_argument("--arm-x", type=int, default=None, help="Arm Base X reference in pixels")
    parser.add_argument("--arm-y", type=int, default=None, help="Arm Base Y reference in pixels")
    parser.add_argument("--base-invert", action="store_true", default=None, help="Invert base servo yaw direction")

    # HSV thresholds (Dual hue range for Red)
    parser.add_argument("--h-lower1", type=int, default=None, help="Lower Hue range 1 min (default: 0)")
    parser.add_argument("--h-upper1", type=int, default=None, help="Lower Hue range 1 max (default: 10)")
    parser.add_argument("--h-lower2", type=int, default=None, help="Upper Hue range 2 min (default: 170)")
    parser.add_argument("--h-upper2", type=int, default=None, help="Upper Hue range 2 max (default: 180)")
    parser.add_argument("--s-min", type=int, default=None, help="Saturation min (default: 100)")
    parser.add_argument("--s-max", type=int, default=None, help="Saturation max (default: 255)")
    parser.add_argument("--v-min", type=int, default=None, help="Value min (default: 70)")
    parser.add_argument("--v-max", type=int, default=None, help="Value max (default: 255)")
    args = parser.parse_args()

    # Load defaults from config file if provided or if default config exists
    cfg = {}
    config_path = args.config
    if not config_path:
        default_cfg_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "config", "vision-config.json")
        if os.path.exists(default_cfg_path):
            config_path = default_cfg_path

    if config_path and os.path.exists(config_path):
        try:
            with open(config_path, "r", encoding="utf-8") as f:
                cfg = json.load(f)
        except Exception:
            pass

    hsv_cfg = cfg.get("hsv", {})
    arm_cfg = cfg.get("armBase", {})

    # Apply configuration with CLI overrides
    args.camera   = args.camera if args.camera is not None else cfg.get("camera", 0)
    args.width    = args.width if args.width is not None else cfg.get("width", 480)
    args.height   = args.height if args.height is not None else cfg.get("height", 360)
    args.fps      = args.fps if args.fps is not None else cfg.get("fps", 20)
    args.quality  = args.quality if args.quality is not None else cfg.get("quality", 55)
    args.min_area = args.min_area if args.min_area is not None else cfg.get("minArea", 400)

    # Arm Base reference coordinates (defaults to bottom-center of frame)
    args.arm_x = args.arm_x if args.arm_x is not None else arm_cfg.get("x", args.width // 2)
    args.arm_y = args.arm_y if args.arm_y is not None else arm_cfg.get("y", int(args.height * 0.92))

    if args.base_invert is None:
        args.base_invert = bool(cfg.get("baseInvert", False))

    # --source overrides --camera; if not given, check config "source" key then fall back
    if args.source is None:
        cfg_source = cfg.get("source", None)
        if cfg_source is not None:
            args.source = str(cfg_source)

    args.h_lower1 = args.h_lower1 if args.h_lower1 is not None else hsv_cfg.get("hLower1", 0)
    args.h_upper1 = args.h_upper1 if args.h_upper1 is not None else hsv_cfg.get("hUpper1", 10)
    args.h_lower2 = args.h_lower2 if args.h_lower2 is not None else hsv_cfg.get("hLower2", 170)
    args.h_upper2 = args.h_upper2 if args.h_upper2 is not None else hsv_cfg.get("hUpper2", 180)
    args.s_min    = args.s_min if args.s_min is not None else hsv_cfg.get("sMin", 100)
    args.s_max    = args.s_max if args.s_max is not None else hsv_cfg.get("sMax", 255)
    args.v_min    = args.v_min if args.v_min is not None else hsv_cfg.get("vMin", 70)
    args.v_max    = args.v_max if args.v_max is not None else hsv_cfg.get("vMax", 255)

    return args


# Global flags and arm coordinates
running = True
arm_ref_x = 240
arm_ref_y = 330
base_invert_flag = False


def listen_stdin():
    """Listen for stop/quit or dynamic coordinate calibration via stdin."""
    global running, arm_ref_x, arm_ref_y, base_invert_flag
    try:
        for line in sys.stdin:
            line_str = line.strip()
            if not line_str:
                continue
            cmd = line_str.upper()
            if cmd in ("QUIT", "STOP", "EXIT"):
                running = False
                break
            elif line_str.startswith("ARM,"):
                parts = line_str.split(",")
                if len(parts) >= 3:
                    try:
                        arm_ref_x = int(float(parts[1]))
                        arm_ref_y = int(float(parts[2]))
                    except ValueError:
                        pass
            elif line_str.startswith("INVERT,"):
                parts = line_str.split(",")
                if len(parts) >= 2:
                    base_invert_flag = (parts[1].lower() in ("true", "1", "yes"))
    except Exception:
        running = False


def main():
    global running, arm_ref_x, arm_ref_y, base_invert_flag
    args = parse_args()
    arm_ref_x = args.arm_x
    arm_ref_y = args.arm_y
    base_invert_flag = args.base_invert

    # Start stdin listener thread for clean shutdown
    stdin_thread = threading.Thread(target=listen_stdin, daemon=True)
    stdin_thread.start()

    # Open Camera — supports both integer index and URL (IP Webcam stream)
    # Determine actual source: --source wins, otherwise use --camera index
    if args.source is not None and str(args.source).strip() != "":
        # Try parsing as int first (e.g. "0"), otherwise treat as URL string
        try:
            cam_source = int(args.source)
        except ValueError:
            cam_source = str(args.source).strip()
            if not (cam_source.startswith("http://") or cam_source.startswith("https://") or cam_source.startswith("rtsp://")):
                cam_source = "http://" + cam_source
            if not (cam_source.endswith("/video") or cam_source.endswith("/shot.jpg") or cam_source.endswith(".mjpg")):
                if not cam_source.endswith("/"):
                    cam_source += "/video"
                else:
                    cam_source += "video"
    else:
        cam_source = args.camera

    # For URL sources skip CAP_DSHOW (Windows-only, not needed for network streams)
    is_url = isinstance(cam_source, str)
    if is_url:
        cap = cv2.VideoCapture(cam_source)
    elif os.name == "nt":
        cap = cv2.VideoCapture(cam_source, cv2.CAP_DSHOW)
        if not cap.isOpened():
            cap = cv2.VideoCapture(cam_source)
    else:
        cap = cv2.VideoCapture(cam_source)

    if not cap.isOpened():
        error_msg = {"error": f"Cannot open camera source: {cam_source}", "running": False}
        sys.stdout.write(json.dumps(error_msg) + "\n")
        sys.stdout.flush()
        sys.exit(1)

    # Initial camera properties (only set for local cameras, not URL streams)
    if not is_url:
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, args.width)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, args.height)

    # Pre-build HSV threshold arrays
    lower_red1 = np.array([args.h_lower1, args.s_min, args.v_min], dtype=np.uint8)
    upper_red1 = np.array([args.h_upper1, args.s_max, args.v_max], dtype=np.uint8)
    lower_red2 = np.array([args.h_lower2, args.s_min, args.v_min], dtype=np.uint8)
    upper_red2 = np.array([args.h_upper2, args.s_max, args.v_max], dtype=np.uint8)

    morph_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5))
    target_dt = 1.0 / max(1, args.fps)

    # Notify ready
    ready_msg = {
        "event": "ready",
        "running": True,
        "camera": str(cam_source),
        "width": args.width,
        "height": args.height
    }
    sys.stdout.write(json.dumps(ready_msg) + "\n")
    sys.stdout.flush()

    encode_params = [cv2.IMWRITE_JPEG_QUALITY, args.quality]

    try:
        while running:
            t_start = time.time()

            ret, frame = cap.read()
            if not ret or frame is None:
                # Retry momentarily
                time.sleep(0.05)
                continue

            # Ensure desired output size
            h, w = frame.shape[:2]
            if w != args.width or h != args.height:
                frame = cv2.resize(frame, (args.width, args.height), interpolation=cv2.INTER_LINEAR)
                h, w = args.height, args.width

            # Convert to HSV color space
            hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)

            # Create dual-range red mask
            mask1 = cv2.inRange(hsv, lower_red1, upper_red1)
            mask2 = cv2.inRange(hsv, lower_red2, upper_red2)
            mask = cv2.bitwise_or(mask1, mask2)

            # Noise reduction: Opening (remove specks) followed by Closing (fill holes)
            mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, morph_kernel, iterations=1)
            mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, morph_kernel, iterations=1)

            # Find contours
            contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

            detected = False
            cx, cy, cw, ch = None, None, None, None
            obj_area = 0.0

            if contours:
                # Find the largest contour
                largest = max(contours, key=cv2.contourArea)
                area = cv2.contourArea(largest)

                if area >= args.min_area:
                    detected = True
                    obj_area = float(area)
                    bx, by, bw, bh = cv2.boundingRect(largest)
                    cw, ch = bw, bh

                    # Compute center using moments or bounding box center
                    M = cv2.moments(largest)
                    if M["m00"] != 0:
                        cx = int(M["m10"] / M["m00"])
                        cy = int(M["m01"] / M["m00"])
                    else:
                        cx = bx + bw // 2
                        cy = by + bh // 2

                    # 1. Bounding box (neon cyan/green border for high contrast)
                    cv2.rectangle(frame, (bx, by), (bx + bw, by + bh), (0, 255, 128), 2)

                    # 2. Center crosshair & marker
                    cv2.drawMarker(frame, (cx, cy), (0, 180, 255), cv2.MARKER_CROSS, 14, 2)
                    cv2.circle(frame, (cx, cy), 4, (0, 255, 255), -1)

                    # 3. Visible label reading "RED OBJECT"
                    label = "RED OBJECT"
                    font = cv2.FONT_HERSHEY_SIMPLEX
                    font_scale = 0.5
                    font_thickness = 1
                    (tw, th), baseline = cv2.getTextSize(label, font, font_scale, font_thickness)

                    label_y = max(th + 6, by - 6)
                    # Pill background
                    cv2.rectangle(
                        frame,
                        (bx, label_y - th - 4),
                        (bx + tw + 8, label_y + baseline + 2),
                        (20, 20, 220),
                        cv2.FILLED
                    )
                    cv2.putText(
                        frame,
                        label,
                        (bx + 4, label_y - 2),
                        font,
                        font_scale,
                        (255, 255, 255),
                        font_thickness,
                        cv2.LINE_AA
                    )

                    # 4. Center coordinates tag
                    coord_str = f"({cx}, {cy})"
                    cv2.putText(
                        frame,
                        coord_str,
                        (bx, min(h - 8, by + bh + 16)),
                        font,
                        0.42,
                        (0, 255, 128),
                        1,
                        cv2.LINE_AA
                    )

            # Always draw Arm Base reference marker
            ax, ay = int(arm_ref_x), int(arm_ref_y)
            cv2.circle(frame, (ax, ay), 10, (255, 180, 0), 2)   # Outer cyan-blue ring
            cv2.circle(frame, (ax, ay), 3, (255, 255, 0), -1)    # Center dot
            cv2.drawMarker(frame, (ax, ay), (255, 180, 0), cv2.MARKER_CROSS, 22, 2)
            cv2.putText(
                frame,
                f"ARM BASE ({ax},{ay})",
                (max(10, ax - 65), min(h - 8, ay + 22)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.42,
                (255, 210, 80),
                1,
                cv2.LINE_AA
            )

            # Compute vector from Arm Base to Red Object if detected
            if detected and cx is not None and cy is not None:
                dx = cx - ax
                dy = ay - cy  # positive when object is in front of arm (upward in frame)
                dist = round(float(np.hypot(dx, dy)), 1)
                angle_rad = math.atan2(dx, max(1, dy))
                angle_deg = round(float(math.degrees(angle_rad)), 1)

                if base_invert_flag:
                    target_base = int(round(90 + angle_deg))
                else:
                    target_base = int(round(90 - angle_deg))
                target_base = max(10, min(170, target_base))

                is_aligned = abs(angle_deg) <= 3.0
                line_color = (0, 255, 0) if is_aligned else (0, 215, 255)

                # Draw vector line between Arm Base and Red Object
                cv2.line(frame, (ax, ay), (cx, cy), line_color, 2, cv2.LINE_AA)

                # Info banner at midpoint
                mx, my = (ax + cx) // 2, (ay + cy) // 2
                info_text = f"D:{int(dist)}px Ang:{angle_deg:+.1f}deg -> Base:{target_base}deg"
                (itw, ith), _ = cv2.getTextSize(info_text, cv2.FONT_HERSHEY_SIMPLEX, 0.4, 1)
                cv2.rectangle(frame, (mx - itw // 2 - 4, my - ith - 6), (mx + itw // 2 + 4, my + 4), (10, 10, 25), cv2.FILLED)
                cv2.putText(frame, info_text, (mx - itw // 2, my - 2),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.4, line_color, 1, cv2.LINE_AA)
            else:
                dx, dy, dist, angle_deg, target_base = 0, 0, 0.0, 0.0, 90
                is_aligned = False

            # Encode frame to JPEG
            ok, buf = cv2.imencode(".jpg", frame, encode_params)
            if not ok:
                continue

            b64_frame = base64.b64encode(buf).decode("ascii")

            payload = {
                "detected": detected,
                "status": "RED OBJECT DETECTED" if detected else "NO RED OBJECT",
                "x": cx,
                "y": cy,
                "armX": ax,
                "armY": ay,
                "dx": dx,
                "dy": dy,
                "dist": dist,
                "angleDeg": angle_deg,
                "targetBase": target_base,
                "aligned": is_aligned,
                "w": cw,
                "h": ch,
                "fw": w,
                "fh": h,
                "area": round(obj_area, 1),
                "frame": "data:image/jpeg;base64," + b64_frame
            }

            sys.stdout.write(json.dumps(payload) + "\n")
            sys.stdout.flush()

            # Frame rate pacing
            elapsed = time.time() - t_start
            sleep_time = target_dt - elapsed
            if sleep_time > 0:
                time.sleep(sleep_time)

    except (KeyboardInterrupt, SystemExit):
        pass
    except Exception as exc:
        err_payload = {"error": str(exc), "running": False}
        sys.stdout.write(json.dumps(err_payload) + "\n")
        sys.stdout.flush()
    finally:
        cap.release()
        cv2.destroyAllWindows()
        stop_payload = {"event": "stopped", "running": False}
        sys.stdout.write(json.dumps(stop_payload) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
