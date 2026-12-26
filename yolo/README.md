# Cap Detection YOLO Project

Custom YOLO-based detector for a red cap, designed to provide X,Y coordinates to a robotic arm controller.

## Project Structure

```
yolo/
├── images/               ← Training images (5 photos of the cap)
│   ├── cap1.jpeg
│   ├── cap2.jpeg
│   ├── cap3.jpeg
│   ├── cap4.jpeg
│   └── cap5.jpeg
├── labels/               ← YOLO annotations (one .txt per image)
│   ├── cap1.txt
│   ├── cap2.txt
│   ├── cap3.txt
│   ├── cap4.txt
│   └── cap5.txt
├── data.yaml             ← Dataset config (1 class: cap)
├── train.py              ← Phase 5: Train the model
├── detect.py             ← Phase 6: Test on images
├── camera.py             ← Phase 7/8: Live camera detection
├── runs/                 ← Created after training
│   └── cap_detector/
│       └── weights/
│           ├── best.pt   ← Best trained model
│           └── last.pt
└── README.md
```

## Setup

```bash
pip install ultralytics opencv-python
```

## Development Phases

### Phase 1-3: Dataset (DONE)
- 5 cap images annotated with YOLO bounding boxes
- `data.yaml` configured with `nc=1`, class `cap`

### Phase 4: Install Dependencies
```bash
pip install ultralytics opencv-python
```

### Phase 5: Train the Model
```bash
python train.py
```
- Uses YOLOv8 nano (`yolov8n.pt`)
- 100 epochs with heavy data augmentation
- Produces `runs/cap_detector/weights/best.pt`

### Phase 6: Test on Images
```bash
python detect.py
```
- Tests all 5 training images
- Saves annotated results to `detections/`

### Phase 7: Live Top-View Camera Detection & Targeted Arm Control
```bash
python camera.py                                    # default phone stream
python camera.py --source 0                         # laptop webcam
python camera.py --source http://192.168.29.88:8080/video
```

### Top-View Calibration & Reference Controls:
- **Left Click on Camera Window**: Sets the physical **ARM BASE reference** at the clicked point.
- **[I]**: Toggle Base Yaw Invert (swaps Left/Right if the servo rotates opposite).
- **[C]**: Reset Arm Base to frame bottom-center.
- **Arrow Keys / [W][A][S][D]**: Nudge Arm Base by 5 pixels for fine adjustments.
- **[M]**: Manual trigger targeted pick sequence on current item.
- **[H]**: Send arm HOME.
- **[P]**: Pause / Resume stream.
- **[S]**: Save snapshot frame to `captures/`.
- **[Q] / [ESC]**: Quit safely (returns arm HOME).

### Top-Down Kinematics & Relative Vectors:
When the camera is mounted above the workspace:
1. **Vector Calculation**:
   $$\Delta x = x_{\text{item}} - x_{\text{arm\_base}}, \quad \Delta y = y_{\text{arm\_base}} - y_{\text{item}}$$
   $$\text{Distance} = \sqrt{\Delta x^2 + \Delta y^2}$$
   $$\text{Azimuth Angle} = \text{degrees}(\text{atan2}(\Delta x, \Delta y))$$
2. **Target Base Yaw**:
   $$\text{Base} = 90^\circ - \text{Azimuth Angle} \quad (\text{or } 90^\circ + \text{Azimuth Angle if Inverted})$$
3. **Planar Reach (Shoulder, Elbow, Wrist)**:
   Interpolates smooth approach, lowering, grip, and lift heights based on calibrated pixel distance.
4. **Targeted Sequence**:
   - Opens gripper
   - Rotates Base directly towards detected object
   - Approaches & descends onto object
   - Clamps gripper firmly
   - Lifts object into carry pose
   - Swings to designated waste bin (Red / Yellow / Blue)
   - Drops item & returns smoothly to Home.

### Dataset Annotations

| Image | Description | cx | cy | w | h |
|-------|-------------|----|----|---|---|
| cap1.jpeg | Upright, center | 0.524 | 0.420 | 0.232 | 0.340 |
| cap2.jpeg | On side, small | 0.442 | 0.555 | 0.104 | 0.122 |
| cap3.jpeg | Close up, upright | 0.581 | 0.337 | 0.148 | 0.328 |
| cap4.jpeg | Medium distance | 0.540 | 0.462 | 0.071 | 0.273 |
| cap5.jpeg | Rotated sideways | 0.367 | 0.445 | 0.343 | 0.181 |

## Safety & Confirmation

`camera.py` requires **5 consecutive frames** with detection above threshold before triggering motion. This prevents false triggers. Target coordinates and reach envelope (`in_reach`) are continuously verified before moving.
