"""
train.py - Train YOLO nano model on the cap dataset.
Phase 5: Model Training

Usage:
    python train.py
"""

from ultralytics import YOLO
import os

# ─── Configuration ────────────────────────────────────────────────────────────
DATA_YAML = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data.yaml")
MODEL     = "yolov8n.pt"   # YOLO nano - smallest and fastest
EPOCHS    = 100
IMGSZ     = 640
BATCH     = 4              # small batch for 5-image dataset
PROJECT   = os.path.join(os.path.dirname(os.path.abspath(__file__)), "runs")
NAME      = "cap_detector"
# ──────────────────────────────────────────────────────────────────────────────


def main():
    print("=" * 52)
    print("  CAP DETECTOR  -  YOLO Training")
    print("=" * 52)
    print(f"  Model    : {MODEL}")
    print(f"  Epochs   : {EPOCHS}")
    print(f"  Image sz : {IMGSZ}")
    print(f"  Data     : {DATA_YAML}")
    print(f"  Project  : {PROJECT}")
    print("=" * 52)

    model = YOLO(MODEL)

    model.train(
        data=DATA_YAML,
        epochs=EPOCHS,
        imgsz=IMGSZ,
        batch=BATCH,
        project=PROJECT,
        name=NAME,
        exist_ok=True,
        patience=0,        # disable early stopping, train all epochs
        # ── Augmentations (critical with only 5 images) ──────────────────
        augment=True,
        degrees=15,        # random rotation up to 15 deg
        fliplr=0.5,        # 50% chance horizontal flip
        hsv_h=0.015,       # hue jitter
        hsv_s=0.7,         # saturation jitter
        hsv_v=0.4,         # brightness jitter
        mosaic=0.5,        # mosaic (reduced for tiny dataset)
        scale=0.5,         # random scale 0.5-1.5
        shear=2.0,         # shear up to 2 deg
        # ─────────────────────────────────────────────────────────────────
        verbose=True,
    )

    print()
    print("Training complete!")
    best = os.path.join(PROJECT, NAME, "weights", "best.pt")
    if os.path.exists(best):
        print(f"Best model: {best}")
    else:
        print(f"Check runs/{NAME}/weights/ for best.pt")


if __name__ == "__main__":
    main()
