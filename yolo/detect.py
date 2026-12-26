"""
detect.py - Test the trained cap detector on images.
Phase 6: Model Testing

Usage:
    python detect.py                        # test on all 5 training images
    python detect.py --image path/to/img   # test on a specific image
"""

import argparse
import os
import cv2
from ultralytics import YOLO

# ─── Configuration ────────────────────────────────────────────────────────────
LOCAL_MODEL       = os.path.join(os.path.dirname(os.path.abspath(__file__)), "runs", "cap_detector", "weights", "best.pt")
BIONIC_MODEL      = r"C:\Users\adity\OneDrive\Desktop\Bionic_hand_project\runs\detect\runs\cap_detector-2\weights\best.pt"
DEFAULT_MODEL     = LOCAL_MODEL if os.path.exists(LOCAL_MODEL) else (BIONIC_MODEL if os.path.exists(BIONIC_MODEL) else LOCAL_MODEL)
CONFIDENCE_THRESH = 0.40   # detection threshold
IMAGES_DIR        = os.path.join(os.path.dirname(os.path.abspath(__file__)), "images")
OUTPUT_DIR        = os.path.join(os.path.dirname(os.path.abspath(__file__)), "detections")
# ──────────────────────────────────────────────────────────────────────────────


def draw_detection(frame, box, conf, label="cap"):
    """Draw bounding box and label on frame."""
    x1, y1, x2, y2 = map(int, box)
    # Box
    cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 255, 0), 3)
    # Label background
    text = f"{label.upper()}  {conf:.2f}"
    (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.8, 2)
    cv2.rectangle(frame, (x1, y1 - th - 10), (x1 + tw + 8, y1), (0, 255, 0), -1)
    # Label text
    cv2.putText(frame, text, (x1 + 4, y1 - 5),
                cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 0), 2)
    # Center dot
    cx = (x1 + x2) // 2
    cy = (y1 + y2) // 2
    cv2.circle(frame, (cx, cy), 5, (0, 0, 255), -1)
    return cx, cy


def detect_image(model, image_path, conf=CONFIDENCE_THRESH):
    """Run detection on a single image and display result."""
    frame = cv2.imread(image_path)
    if frame is None:
        print(f"[ERROR] Cannot read image: {image_path}")
        return

    results = model(frame, conf=conf, verbose=False)
    detections = results[0].boxes

    print(f"\nImage: {os.path.basename(image_path)}")
    print(f"  Detections found: {len(detections)}")

    if len(detections) == 0:
        print("  No cap detected above threshold.")
        cv2.putText(frame, "NO CAP DETECTED", (30, 60),
                    cv2.FONT_HERSHEY_SIMPLEX, 1.2, (0, 0, 255), 3)
    else:
        for det in detections:
            box  = det.xyxy[0].tolist()
            det_conf = float(det.conf[0])
            cx, cy = draw_detection(frame, box, det_conf)
            x1, y1, x2, y2 = map(int, box)
            print(f"  CAP DETECTED  confidence={det_conf:.2f}")
            print(f"    bbox : ({x1}, {y1}) -> ({x2}, {y2})")
            print(f"    center_x={cx}  center_y={cy}")
            print()
            print("  JSON output:")
            print(f"  {{ \"object\": \"cap\", \"confidence\": {det_conf:.2f}, \"x\": {cx}, \"y\": {cy} }}")

    # Save result
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    out_path = os.path.join(OUTPUT_DIR, os.path.basename(image_path))
    cv2.imwrite(out_path, frame)

    # Show window (press any key to close)
    display = cv2.resize(frame, (800, 600))
    cv2.imshow(f"Cap Detector - {os.path.basename(image_path)}", display)
    cv2.waitKey(0)
    cv2.destroyAllWindows()


def main():
    parser = argparse.ArgumentParser(description="Cap Detector - Image Test")
    parser.add_argument("--model",  default=DEFAULT_MODEL,  help="Path to best.pt")
    parser.add_argument("--image",  default=None,           help="Single image to test")
    parser.add_argument("--conf",   type=float, default=CONFIDENCE_THRESH, help="Confidence threshold")
    args = parser.parse_args()

    model_path = args.model
    if not os.path.exists(model_path):
        for candidate in [LOCAL_MODEL, BIONIC_MODEL, os.path.join("runs", "cap_detector", "weights", "best.pt")]:
            if os.path.exists(candidate):
                model_path = candidate
                break
    if not os.path.exists(model_path):
        print(f"[ERROR] Model not found: {args.model}")
        print("Train the model first:  python train.py")
        return

    print(f"Loading model: {model_path} (conf threshold: {args.conf})")
    model = YOLO(model_path)

    if args.image:
        detect_image(model, args.image, conf=args.conf)
    else:
        # Test on all 5 training images
        images = sorted([
            os.path.join(IMAGES_DIR, f)
            for f in os.listdir(IMAGES_DIR)
            if f.lower().endswith((".jpg", ".jpeg", ".png"))
        ])
        print(f"Testing on {len(images)} images from {IMAGES_DIR}")
        for img_path in images:
            detect_image(model, img_path, conf=args.conf)


if __name__ == "__main__":
    main()
