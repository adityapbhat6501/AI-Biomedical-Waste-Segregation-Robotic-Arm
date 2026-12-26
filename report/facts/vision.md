# Vision / AI subsystem — factual extraction

Read-only extraction. No source files were modified. Temporary upscaled crops used for an OCR attempt were written only under `C:\Users\adity\AppData\Local\Temp\opencode\`.

Files read:
- `software/robotic-arm-controller/vision/tracker.py`
- `software/robotic-arm-controller/config/vision-config.json`
- `yolo/train.py`, `yolo/detect.py`, `yolo/camera.py`, `yolo/data.yaml`, `yolo/calibration.json`, `yolo/README.md`
- `README.md` (repository root)
- `ai/main.py`, `ai/config.py`, `ai/requirements.txt`, `ai/README.md`, `ai/dataset/data.yaml`
- `ai/inference/{__init__,classes,predictor,postprocess}.py`
- `ai/communication/{__init__,protocol,serial_comm}.py`
- `yolo/runs/cap_detector/*` (all numeric/text/image outputs; full listings below)

---

## 1. Datasets and class names (exact)

### 1.1 Dataset actually used by `yolo/train.py` (`yolo/data.yaml`)

```yaml
# YOLO Dataset Configuration
# Cap Detection - Single Class

path: .   # dataset root (relative to data.yaml location)

train: images   # training images folder
val: images     # using same images for validation (small dataset)

# Number of classes
nc: 1

# Class names
names:
  0: cap
```

- Class count: **1**. Class names: **0 = `cap`**.
- Train and validation both point to `yolo/images` — no held-out validation split.
- Image files (5): `yolo/images/cap1.jpeg`, `cap2.jpeg`, `cap3.jpeg`, `cap4.jpeg`, `cap5.jpeg`.
- Label files (5): `yolo/labels/cap1.txt` … `cap5.txt`, each containing exactly one line (class id `0`, normalized `cx cy w h`):

| label file | exact line |
|---|---|
| `cap1.txt` | `0 0.524 0.420 0.232 0.340` |
| `cap2.txt` | `0 0.442 0.555 0.104 0.122` |
| `cap3.txt` | `0 0.581 0.337 0.148 0.328` |
| `cap4.txt` | `0 0.540 0.462 0.071 0.273` |
| `cap5.txt` | `0 0.367 0.445 0.343 0.181` |

- `yolo/README.md` states "5 cap images annotated with YOLO bounding boxes" and gives the same `cx/cy/w/h` table (descriptions: upright center, on side small, close up upright, medium distance, rotated sideways).
- `yolo/labels.cache` exists (binary cache; contents not extracted).
- `yolo/train.py` comment: `BATCH = 4  # small batch for 5-image dataset`.

### 1.2 Separate `ai/dataset/data.yaml` (not used by `yolo/train.py`)

- `nc: 17`, `path: ./dataset`, `train: images/train`, `val: images/val`.
- Exact names (index → label):
  `0 used_glove`, `1 blood_soaked_bandage`, `2 culture_dish`, `3 contaminated_swab`, `4 chemical_container`, `5 pathological_sample`, `6 expired_medicine`, `7 syringe`, `8 needle`, `9 scalpel`, `10 broken_glass`, `11 ampoule`, `12 plastic_wrapper`, `13 sterile_packaging`, `14 iv_bag_empty`, `15 paper_waste`, `16 food_wrapper`.
- `ai/inference/classes.py` `WASTE_CLASS_MAP` contains **18** labels: the 17 above plus `17`-unlisted `general_trash` (CATEGORY_BLACK). Categories defined: RED (`DROP_RED`), YELLOW (`DROP_YELLOW`), BLUE (`DROP_BLUE`), WHITE (`DROP_WHITE`), BLACK (`DROP_BLACK`); BGR colours `(0,0,220)`, `(0,200,255)`, `(220,80,0)`, `(220,220,220)`, `(40,40,40)`.
- `ai/dataset/` contains only `data.yaml` and `README.md`; no `images/` or `labels/` directories are present in the file listing.

---

## 2. Training configuration

### 2.1 `yolo/train.py` (constants)

```python
DATA_YAML = <...>/yolo/data.yaml
MODEL     = "yolov8n.pt"
EPOCHS    = 100
IMGSZ     = 640
BATCH     = 4
PROJECT   = <...>/yolo/runs
NAME      = "cap_detector"
...
model.train(
    data=DATA_YAML, epochs=EPOCHS, imgsz=IMGSZ, batch=BATCH,
    project=PROJECT, name=NAME, exist_ok=True,
    patience=0,        # disable early stopping, train all epochs
    augment=True,
    degrees=15, fliplr=0.5,
    hsv_h=0.015, hsv_s=0.7, hsv_v=0.4,
    mosaic=0.5, scale=0.5, shear=2.0,
    verbose=True,
)
```

### 2.2 `yolo/runs/cap_detector/args.yaml` (full contents)

```yaml
task: detect
mode: train
model: yolov8n.pt
data: C:\Users\adity\OneDrive\Desktop\6-dof\yolo\data.yaml
epochs: 100
time: null
patience: 0
batch: 4
imgsz: 640
save: true
save_period: -1
cache: false
device: ''
workers: 8
project: C:\Users\adity\OneDrive\Desktop\6-dof\yolo\runs
name: cap_detector
exist_ok: true
pretrained: true
cls_remap: true
optimizer: auto
verbose: true
seed: 0
deterministic: true
single_cls: false
rect: false
cos_lr: false
close_mosaic: 10
resume: false
amp: true
fraction: 1.0
profile: false
freeze: null
multi_scale: 0.0
compile: false
channels_last: null
overlap_mask: true
mask_ratio: 4
dropout: 0.0
val: true
split: val
save_json: false
conf: null
iou: 0.7
max_det: 300
quantize: null
dnn: false
plots: true
nms: null
source: null
vid_stride: 1
stream_buffer: false
visualize: false
augment: true
agnostic_nms: false
classes: null
retina_masks: false
embed: null
show: false
save_frames: false
save_txt: false
save_conf: false
save_crop: false
show_labels: true
show_conf: true
show_boxes: true
line_width: null
format: torchscript
keras: false
optimize: false
dynamic: false
simplify: true
opset: null
workspace: null
lr0: 0.01
lrf: 0.01
momentum: 0.937
weight_decay: 0.0005
warmup_epochs: 3.0
warmup_momentum: 0.8
warmup_bias_lr: 0.1
distill_model: null
dis: 6.0
box: 7.5
cls: 0.5
cls_pw: 0.0
dfl: 1.5
pose: 12.0
kobj: 1.0
rle: 1.0
angle: 1.0
dlog: 1.0
dgrad: 0.5
dlam: 1.0
nbs: 64
hsv_h: 0.015
hsv_s: 0.7
hsv_v: 0.4
degrees: 15
translate: 0.1
scale: 0.5
shear: 2.0
perspective: 0.0
flipud: 0.0
fliplr: 0.5
bgr: 0.0
mosaic: 0.5
mixup: 0.0
cutmix: 0.0
copy_paste: 0.0
copy_paste_mode: flip
auto_augment: randaugment
erasing: 0.4
cfg: null
tracker: tracktrack.yaml
save_dir: C:\Users\adity\OneDrive\Desktop\6-dof\yolo\runs\cap_detector
```

Key values: model `yolov8n.pt`, 100 epochs, imgsz 640, batch 4, patience 0, optimizer auto, seed 0, deterministic true, AMP true, iou 0.7, max_det 300, conf null, lr0 0.01, lrf 0.01, momentum 0.937, weight_decay 0.0005, warmup_epochs 3.0, warmup_momentum 0.8, warmup_bias_lr 0.1, box 7.5, cls 0.5, dfl 1.5, nbs 64, close_mosaic 10.

### 2.3 `ai/config.py` training values (separate, configured but not used by `yolo/train.py`)

`TRAIN_EPOCHS=100`, `TRAIN_BATCH_SIZE=16`, `TRAIN_IMAGE_SIZE=640`, `TRAIN_BASE_MODEL="yolov8n.pt"`, `TRAIN_OUTPUT_DIR=<ai>/model/runs`. `MODEL_PATH=<ai>/model/best.pt`, `MODEL_FALLBACK_PATH=<ai>/model/yolov8n.pt` — neither weights file is present in `ai/model/` (only `train.py`, `detect.py`, `export.py`, `README.md`).

---

## 3. `yolo/runs/cap_detector/results.csv`

- 1 header row + 100 epoch rows (epochs 1–100). Elapsed time at epoch 100: `259.715` (seconds, as recorded).
- **Final row, epoch 100:** precision(B) `0.77692`, recall(B) `0.8`, mAP50(B) `0.761`, mAP50-95(B) `0.40358`; train losses box `1.36091`, cls `2.45195`, dfl `1.33963`; val losses box `1.49484`, cls `2.39981`, dfl `1.66908`; lr pg0/pg1/pg2 `3.98e-05` each.
- Highest recorded mAP50(B): `0.995` at epochs 78–84 (with precision `1`, recall `0.99602`, mAP50-95 `0.40914`).
- Highest recorded mAP50-95(B): `0.46118` at epochs 71–77 (precision `0.80023`, recall `1`, mAP50 `0.895`).
- Precision `1` also occurs at epochs 78–84; recall `1` at epochs 1–7, 15–28, 36–42, 71–77.
- Epochs 1–7 share metrics `P=0.00333, R=1, mAP50=0.20491, mAP50-95=0.15088`; epochs 8–14 `P=0.00133, R=0.4, mAP50=0.00059, mAP50-95=0.00024`.

### Full `results.csv` contents

```csv
epoch,time,train/box_loss,train/cls_loss,train/dfl_loss,metrics/precision(B),metrics/recall(B),metrics/mAP50(B),metrics/mAP50-95(B),val/box_loss,val/cls_loss,val/dfl_loss,lr/pg0,lr/pg1,lr/pg2
1,2.11241,1.71818,3.49055,1.32244,0.00333,1,0.20491,0.15088,1.15675,3.62761,1.34377,0.000333333,0.000333333,0.000333333
2,4.34621,2.08813,3.89802,1.55173,0.00333,1,0.20491,0.15088,1.15675,3.62761,1.34377,0.0009901,0.0009901,0.0009901
3,6.60425,1.60995,3.69684,1.46971,0.00333,1,0.20491,0.15088,1.15675,3.62761,1.34377,0.00163367,0.00163367,0.00163367
4,8.60359,2.19361,3.79771,2.45319,0.00333,1,0.20491,0.15088,1.15675,3.62761,1.34377,0.0019406,0.0019406,0.0019406
5,10.637,1.54304,3.33108,1.40868,0.00333,1,0.20491,0.15088,1.15675,3.62761,1.34377,0.0019208,0.0019208,0.0019208
6,12.6812,1.63369,4.54236,1.33841,0.00333,1,0.20491,0.15088,1.15675,3.62761,1.34377,0.001901,0.001901,0.001901
7,14.835,2.08578,3.54777,2.24968,0.00333,1,0.20491,0.15088,1.15675,3.62761,1.34377,0.0018812,0.0018812,0.0018812
8,16.8942,1.59443,3.83852,1.59108,0.00133,0.4,0.00059,0.00024,2.98151,5.64038,2.95042,0.0018614,0.0018614,0.0018614
9,18.9437,2.33623,5.1031,2.25708,0.00133,0.4,0.00059,0.00024,2.98151,5.64038,2.95042,0.0018416,0.0018416,0.0018416
10,20.9386,1.90788,3.09335,1.82589,0.00133,0.4,0.00059,0.00024,2.98151,5.64038,2.95042,0.0018218,0.0018218,0.0018218
11,22.9371,2.09739,3.76564,2.14701,0.00133,0.4,0.00059,0.00024,2.98151,5.64038,2.95042,0.001802,0.001802,0.001802
12,24.965,2.69138,4.12052,2.2801,0.00133,0.4,0.00059,0.00024,2.98151,5.64038,2.95042,0.0017822,0.0017822,0.0017822
13,26.9683,2.72913,5.8909,2.72372,0.00133,0.4,0.00059,0.00024,2.98151,5.64038,2.95042,0.0017624,0.0017624,0.0017624
14,28.9089,2.28931,3.8719,2.1925,0.00133,0.4,0.00059,0.00024,2.98151,5.64038,2.95042,0.0017426,0.0017426,0.0017426
15,31.1215,2.37482,5.99934,2.0525,0.00333,1,0.00887,0.00377,2.16457,4.51491,2.043,0.0017228,0.0017228,0.0017228
16,33.0966,1.82321,2.78206,1.73116,0.00333,1,0.00887,0.00377,2.16457,4.51491,2.043,0.001703,0.001703,0.001703
17,35.0956,2.62848,5.11321,2.2741,0.00333,1,0.00887,0.00377,2.16457,4.51491,2.043,0.0016832,0.0016832,0.0016832
18,37.0412,1.83106,4.31306,1.84066,0.00333,1,0.00887,0.00377,2.16457,4.51491,2.043,0.0016634,0.0016634,0.0016634
19,39.0355,2.19568,5.22411,1.75842,0.00333,1,0.00887,0.00377,2.16457,4.51491,2.043,0.0016436,0.0016436,0.0016436
20,41.0359,2.94987,5.3029,2.65188,0.00333,1,0.00887,0.00377,2.16457,4.51491,2.043,0.0016238,0.0016238,0.0016238
21,43.0725,2.35078,4.42899,2.68548,0.00333,1,0.00887,0.00377,2.16457,4.51491,2.043,0.001604,0.001604,0.001604
22,45.1397,2.61306,4.11345,2.31366,0.00333,1,0.11204,0.03999,2.3088,4.83371,2.32966,0.0015842,0.0015842,0.0015842
23,47.1297,2.00009,4.55689,1.94782,0.00333,1,0.11204,0.03999,2.3088,4.83371,2.32966,0.0015644,0.0015644,0.0015644
24,49.2291,1.85728,3.76055,1.81742,0.00333,1,0.11204,0.03999,2.3088,4.83371,2.32966,0.0015446,0.0015446,0.0015446
25,51.2444,1.84014,4.35157,1.78692,0.00333,1,0.11204,0.03999,2.3088,4.83371,2.32966,0.0015248,0.0015248,0.0015248
26,53.204,1.70289,4.36014,1.69055,0.00333,1,0.11204,0.03999,2.3088,4.83371,2.32966,0.001505,0.001505,0.001505
27,55.2015,2.05826,3.62477,2.20736,0.00333,1,0.11204,0.03999,2.3088,4.83371,2.32966,0.0014852,0.0014852,0.0014852
28,57.337,1.78161,3.20085,1.74079,0.00333,1,0.11204,0.03999,2.3088,4.83371,2.32966,0.0014654,0.0014654,0.0014654
29,59.5058,1.70954,4.16178,1.8756,0.00267,0.8,0.00241,0.0009,1.71171,4.74709,2.06129,0.0014456,0.0014456,0.0014456
30,61.6708,1.68539,3.17536,2.03621,0.00267,0.8,0.00241,0.0009,1.71171,4.74709,2.06129,0.0014258,0.0014258,0.0014258
31,63.8427,0.81658,5.32344,0.85872,0.00267,0.8,0.00241,0.0009,1.71171,4.74709,2.06129,0.001406,0.001406,0.001406
32,65.9237,1.62961,2.57617,1.81904,0.00267,0.8,0.00241,0.0009,1.71171,4.74709,2.06129,0.0013862,0.0013862,0.0013862
33,67.9452,1.93695,3.04166,2.16487,0.00267,0.8,0.00241,0.0009,1.71171,4.74709,2.06129,0.0013664,0.0013664,0.0013664
34,69.9293,1.77455,3.08793,1.849,0.00267,0.8,0.00241,0.0009,1.71171,4.74709,2.06129,0.0013466,0.0013466,0.0013466
35,71.9403,2.55742,4.18395,2.11985,0.00267,0.8,0.00241,0.0009,1.71171,4.74709,2.06129,0.0013268,0.0013268,0.0013268
36,74.0291,2.01243,3.93417,1.73257,0.00333,1,0.02439,0.01088,1.69539,4.1123,2.0461,0.001307,0.001307,0.001307
37,76.1748,1.4813,3.0726,1.51,0.00333,1,0.02439,0.01088,1.69539,4.1123,2.0461,0.0012872,0.0012872,0.0012872
38,78.2938,1.56207,3.00479,1.5145,0.00333,1,0.02439,0.01088,1.69539,4.1123,2.0461,0.0012674,0.0012674,0.0012674
39,80.3432,1.68095,3.6633,1.78129,0.00333,1,0.02439,0.01088,1.69539,4.1123,2.0461,0.0012476,0.0012476,0.0012476
40,82.4084,1.40817,2.83857,1.56537,0.00333,1,0.02439,0.01088,1.69539,4.1123,2.0461,0.0012278,0.0012278,0.0012278
41,84.4244,1.83123,2.99111,1.59853,0.00333,1,0.02439,0.01088,1.69539,4.1123,2.0461,0.001208,0.001208,0.001208
42,86.6031,1.51464,2.75453,1.52515,0.00333,1,0.02439,0.01088,1.69539,4.1123,2.0461,0.0011882,0.0011882,0.0011882
43,88.7614,1.89374,3.2982,1.7471,0.0424,0.6,0.10382,0.03948,1.90136,3.81134,1.84242,0.0011684,0.0011684,0.0011684
44,90.788,1.44527,2.89932,1.49675,0.0424,0.6,0.10382,0.03948,1.90136,3.81134,1.84242,0.0011486,0.0011486,0.0011486
45,92.8847,1.68559,3.27105,1.55664,0.0424,0.6,0.10382,0.03948,1.90136,3.81134,1.84242,0.0011288,0.0011288,0.0011288
46,94.9328,1.63582,2.63505,1.72706,0.0424,0.6,0.10382,0.03948,1.90136,3.81134,1.84242,0.001109,0.001109,0.001109
47,96.9869,1.80509,2.26847,1.6142,0.0424,0.6,0.10382,0.03948,1.90136,3.81134,1.84242,0.0010892,0.0010892,0.0010892
48,99.0118,2.06289,2.79036,1.8472,0.0424,0.6,0.10382,0.03948,1.90136,3.81134,1.84242,0.0010694,0.0010694,0.0010694
49,101.145,1.24522,2.39513,1.39722,0.0424,0.6,0.10382,0.03948,1.90136,3.81134,1.84242,0.0010496,0.0010496,0.0010496
50,103.345,1.28602,3.35104,1.33449,0.6236,0.6,0.67379,0.2113,1.94359,3.42337,2.00777,0.0010298,0.0010298,0.0010298
51,105.368,1.71841,2.6546,1.57165,0.6236,0.6,0.67379,0.2113,1.94359,3.42337,2.00777,0.00101,0.00101,0.00101
52,107.591,1.89268,3.10249,1.73201,0.6236,0.6,0.67379,0.2113,1.94359,3.42337,2.00777,0.0009902,0.0009902,0.0009902
53,109.7,1.3346,2.96419,1.60991,0.6236,0.6,0.67379,0.2113,1.94359,3.42337,2.00777,0.0009704,0.0009704,0.0009704
54,111.972,1.53697,2.75214,1.43285,0.6236,0.6,0.67379,0.2113,1.94359,3.42337,2.00777,0.0009506,0.0009506,0.0009506
55,114.104,1.20386,1.69849,1.26359,0.6236,0.6,0.67379,0.2113,1.94359,3.42337,2.00777,0.0009308,0.0009308,0.0009308
56,116.212,1.82922,3.14938,1.69762,0.6236,0.6,0.67379,0.2113,1.94359,3.42337,2.00777,0.000911,0.000911,0.000911
57,118.688,1.41592,2.91886,1.61093,0.31916,0.2,0.14146,0.0497,1.88188,4.13843,1.90193,0.0008912,0.0008912,0.0008912
58,121.032,1.53014,2.54647,1.47136,0.31916,0.2,0.14146,0.0497,1.88188,4.13843,1.90193,0.0008714,0.0008714,0.0008714
59,123.508,1.47924,2.41124,1.55384,0.31916,0.2,0.14146,0.0497,1.88188,4.13843,1.90193,0.0008516,0.0008516,0.0008516
60,125.708,0.68729,4.63492,0.6948,0.31916,0.2,0.14146,0.0497,1.88188,4.13843,1.90193,0.0008318,0.0008318,0.0008318
61,127.928,1.59156,2.63837,1.56657,0.31916,0.2,0.14146,0.0497,1.88188,4.13843,1.90193,0.000812,0.000812,0.000812
62,130.281,1.92754,2.65518,1.77931,0.31916,0.2,0.14146,0.0497,1.88188,4.13843,1.90193,0.0007922,0.0007922,0.0007922
63,132.624,1.34796,2.38419,1.45058,0.31916,0.2,0.14146,0.0497,1.88188,4.13843,1.90193,0.0007724,0.0007724,0.0007724
64,134.981,1.54198,2.97901,1.3854,0.64902,0.37882,0.4931,0.18995,1.76995,3.5124,1.84377,0.0007526,0.0007526,0.0007526
65,137.407,1.66983,3.14282,1.65176,0.64902,0.37882,0.4931,0.18995,1.76995,3.5124,1.84377,0.0007328,0.0007328,0.0007328
66,139.952,1.77557,2.94935,1.81785,0.64902,0.37882,0.4931,0.18995,1.76995,3.5124,1.84377,0.000713,0.000713,0.000713
67,142.341,1.64981,2.46487,1.5432,0.64902,0.37882,0.4931,0.18995,1.76995,3.5124,1.84377,0.0006932,0.0006932,0.0006932
68,147.641,2.04067,2.53605,1.84735,0.64902,0.37882,0.4931,0.18995,1.76995,3.5124,1.84377,0.0006734,0.0006734,0.0006734
69,152.773,1.3298,2.33093,1.35007,0.64902,0.37882,0.4931,0.18995,1.76995,3.5124,1.84377,0.0006536,0.0006536,0.0006536
70,157.463,1.44049,2.17519,1.89083,0.64902,0.37882,0.4931,0.18995,1.76995,3.5124,1.84377,0.0006338,0.0006338,0.0006338
71,162.062,1.51036,2.98612,1.47332,0.80023,1,0.895,0.46118,1.58081,2.79328,1.78488,0.000614,0.000614,0.000614
72,166.634,1.25114,2.52157,1.2556,0.80023,1,0.895,0.46118,1.58081,2.79328,1.78488,0.0005942,0.0005942,0.0005942
73,171.235,1.51263,2.77344,1.59392,0.80023,1,0.895,0.46118,1.58081,2.79328,1.78488,0.0005744,0.0005744,0.0005744
74,175.77,1.39293,2.17433,1.4458,0.80023,1,0.895,0.46118,1.58081,2.79328,1.78488,0.0005546,0.0005546,0.0005546
75,180.337,1.37348,2.13582,1.49897,0.80023,1,0.895,0.46118,1.58081,2.79328,1.78488,0.0005348,0.0005348,0.0005348
76,184.766,1.56264,3.11178,1.36099,0.80023,1,0.895,0.46118,1.58081,2.79328,1.78488,0.000515,0.000515,0.000515
77,189.218,1.00057,2.50065,1.31526,0.80023,1,0.895,0.46118,1.58081,2.79328,1.78488,0.0004952,0.0004952,0.0004952
78,194.358,1.34625,2.22412,1.55723,1,0.99602,0.995,0.40914,1.64894,2.36958,1.8065,0.0004754,0.0004754,0.0004754
79,199.142,1.88251,2.46496,1.80573,1,0.99602,0.995,0.40914,1.64894,2.36958,1.8065,0.0004556,0.0004556,0.0004556
80,203.785,1.39591,2.07872,1.40366,1,0.99602,0.995,0.40914,1.64894,2.36958,1.8065,0.0004358,0.0004358,0.0004358
81,208.475,1.75852,2.05763,1.68289,1,0.99602,0.995,0.40914,1.64894,2.36958,1.8065,0.000416,0.000416,0.000416
82,213.574,1.30122,2.20594,1.46053,1,0.99602,0.995,0.40914,1.64894,2.36958,1.8065,0.0003962,0.0003962,0.0003962
83,218.734,1.49944,2.99433,1.76617,1,0.99602,0.995,0.40914,1.64894,2.36958,1.8065,0.0003764,0.0003764,0.0003764
84,222.484,1.46034,3.08019,1.53379,1,0.99602,0.995,0.40914,1.64894,2.36958,1.8065,0.0003566,0.0003566,0.0003566
85,224.981,1.45649,2.58971,1.61782,0.78449,0.8,0.77886,0.3983,1.49628,2.40276,1.72151,0.0003368,0.0003368,0.0003368
86,227.184,1.49719,2.0317,1.49388,0.78449,0.8,0.77886,0.3983,1.49628,2.40276,1.72151,0.000317,0.000317,0.000317
87,229.481,1.06221,2.04431,1.26519,0.78449,0.8,0.77886,0.3983,1.49628,2.40276,1.72151,0.0002972,0.0002972,0.0002972
88,231.749,1.5434,2.58222,1.49055,0.78449,0.8,0.77886,0.3983,1.49628,2.40276,1.72151,0.0002774,0.0002774,0.0002774
89,233.945,2.14244,3.13907,2.10813,0.78449,0.8,0.77886,0.3983,1.49628,2.40276,1.72151,0.0002576,0.0002576,0.0002576
90,236.165,1.6831,2.23859,1.3962,0.78449,0.8,0.77886,0.3983,1.49628,2.40276,1.72151,0.0002378,0.0002378,0.0002378
91,238.497,0.93492,2.2357,1.17475,0.78449,0.8,0.77886,0.3983,1.49628,2.40276,1.72151,0.000218,0.000218,0.000218
92,241.182,1.11639,2.47918,1.2233,0.78219,0.8,0.761,0.40986,1.50884,2.41667,1.6891,0.0001982,0.0001982,0.0001982
93,243.84,1.38436,2.24287,1.59139,0.78219,0.8,0.761,0.40986,1.50884,2.41667,1.6891,0.0001784,0.0001784,0.0001784
94,246.216,1.43299,2.71107,1.44648,0.78219,0.8,0.761,0.40986,1.50884,2.41667,1.6891,0.0001586,0.0001586,0.0001586
95,248.497,1.51138,2.58645,1.58526,0.78219,0.8,0.761,0.40986,1.50884,2.41667,1.6891,0.0001388,0.0001388,0.0001388
96,250.788,1.25195,2.60945,1.13476,0.78219,0.8,0.761,0.40986,1.50884,2.41667,1.6891,0.000119,0.000119,0.000119
97,253.009,1.13549,2.57331,1.27662,0.78219,0.8,0.761,0.40986,1.50884,2.41667,1.6891,9.92e-05,9.92e-05,9.92e-05
98,255.254,1.20006,2.36967,1.47728,0.78219,0.8,0.761,0.40986,1.50884,2.41667,1.6891,7.94e-05,7.94e-05,7.94e-05
99,257.465,1.07643,2.37137,1.20602,0.77692,0.8,0.761,0.40358,1.49484,2.39981,1.66908,5.96e-05,5.96e-05,5.96e-05
100,259.715,1.36091,2.45195,1.33963,0.77692,0.8,0.761,0.40358,1.49484,2.39981,1.66908,3.98e-05,3.98e-05,3.98e-05
```

---

## 4. Confusion matrices and `labels.jpg`

- `confusion_matrix.png`: PIL size `(3000, 2250)`, format `PNG`, mode `RGBA`, 76,262 bytes; metadata `Software: Matplotlib version3.10.8, https://matplotlib.org/`, `dpi ≈ (250.0122, 250.0122)`.
- `confusion_matrix_normalized.png`: PIL size `(3000, 2250)`, format `PNG`, mode `RGBA`, 84,079 bytes; same Matplotlib version and dpi metadata.
- OCR (Windows OCR engine) on the two images recovered only axis/title text:
  - raw: `Confusion Matrix cap background True`
  - normalized: `cap background Confusion Matrix Normalized 1.00 True 0.8 1.00 0.6 0.4 - 0.2 - 0.0`
  - Upscaled/cropped grayscale attempts returned no additional numeric cell values.
- **Confusion matrix cell values: NOT READABLE / NOT AVAILABLE.** No numeric `.npy`, `.csv`, or JSON confusion-matrix artifact exists in `yolo/runs/cap_detector/` (only the two PNG images). No values are inferred here.
- `labels.jpg`: PIL size `(1600, 1600)`, format `JPEG`, mode `RGB`, 88,521 bytes, `dpi (200, 200)`, JFIF version `(1,1)`. OCR recovered partial axis text (`x`, `width`) and tick labels around 0.10–0.55 and 0.225–0.550; full plot contents not extracted reliably.

---

## 5. `tracker.py` — atan2 target-angle formula and exact constants

Source: `software/robotic-arm-controller/vision/tracker.py` (OpenCV HSV red-object tracker; emits JSON frames to stdout, not serial).

### 5.1 Exact angle / base computation (lines 330–343)

```python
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
```

Constants: denominator floor `max(1, dy)`; center `90`; clamp `[10, 170]` degrees; alignment tolerance `3.0` degrees; angle rounded to 1 decimal; distance rounded to 1 decimal. When nothing is detected (line 357): `dx, dy, dist, angle_deg, target_base = 0, 0, 0.0, 0.0, 90` and `is_aligned = False`.

### 5.2 Equivalent in `yolo/camera.py` (`compute_arm_kinematics`, lines 200–230)

```python
dx = cap_x - arm_x
dy = arm_y - cap_y  # positive when item is forward in front of arm (upward in frame)
dist = float(math.hypot(dx, dy))
angle_rad = math.atan2(dx, max(1.0, dy))
angle_deg = float(math.degrees(angle_rad))
if invert_base:
    target_base = int(round(90.0 + angle_deg))
else:
    target_base = int(round(90.0 - angle_deg))
target_base = max(10, min(170, target_base))
reach_norm = max(0.0, min(1.0, (dist - r_min) / max(1.0, r_max - r_min)))
target_shoulder = int(round(76.0 - reach_norm * 24.0))
target_elbow    = int(round(145.0 - reach_norm * 40.0))
target_wrist    = int(round(155.0 - reach_norm * 20.0))
target_shoulder = max(20, min(150, target_shoulder))
target_elbow    = max(10, min(160, target_elbow))
target_wrist    = max(10, min(170, target_wrist))
in_reach = (dist >= r_min * 0.7) and (dist <= r_max * 1.2)
```

Defaults/constants: `r_min = 90`, `r_max = 440` px; clamp base `[10,170]`, shoulder `[20,150]`, elbow `[10,160]`, wrist `[10,170]`; `in_reach` bounds `0.7*r_min` to `1.2*r_max`; `base_center_angle: 90`.

### 5.3 HSV / contour parameters

`vision-config.json` and `tracker.py` CLI-derived values (identical):

| parameter | value |
|---|---|
| `hLower1` | 0 |
| `hUpper1` | 10 |
| `hLower2` | 170 |
| `hUpper2` | 180 |
| `sMin` | 100 |
| `sMax` | 255 |
| `vMin` | 70 |
| `vMax` | 255 |

```python
lower_red1 = np.array([args.h_lower1, args.s_min, args.v_min], dtype=np.uint8)  # [0,100,70]
upper_red1 = np.array([args.h_upper1, args.s_max, args.v_max], dtype=np.uint8)  # [10,255,255]
lower_red2 = np.array([args.h_lower2, args.s_min, args.v_min], dtype=np.uint8)  # [170,100,70]
upper_red2 = np.array([args.h_upper2, args.s_max, args.v_max], dtype=np.uint8)  # [180,255,255]
morph_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5))
...
mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN,  morph_kernel, iterations=1)
mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, morph_kernel, iterations=1)
contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
largest = max(contours, key=cv2.contourArea)
if area >= args.min_area: ...
```

- Conversion: `cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)`, dual masks combined with `cv2.bitwise_or`.
- `minArea` = **400** px². Largest contour only. Center from `cv2.moments` (`cx=int(M["m10"]/M["m00"])`, `cy=int(M["m01"]/M["m00"])`) if `m00 != 0`, else bounding-box center.
- Other tracker settings: `camera 0`, `source "http://192.168.29.88:8080/video"` (config), `width 480`, `height 360`, `fps 20`, `quality 55`, `armBase {x:240, y:330}`, `baseInvert false`, `autoPick false` (key present in config; tracker.py does not read this key). `target_dt = 1.0 / max(1, args.fps)`.
- URL sources: prefixed with `http://` if no scheme; `/video` appended unless ending `/video`, `/shot.jpg`, or `.mjpg`. URL sources skip `cv2.CAP_DSHOW`; Windows local cameras try `CAP_DSHOW` then fallback.

---

## 6. Coordinate conventions and payloads

- Tracker frame: `480 x 360` by config; resize with `cv2.INTER_LINEAR` if camera returns another size. Arm base reference: `armX/armY` payload = `(240, 330)` from config (code fallback when no config: `width//2 = 240`, `int(height*0.92) = 331`; module globals initialized `arm_ref_x=240`, `arm_ref_y=330`).
- `dy = ay - cy` is explicitly commented "positive when object is in front of arm (upward in frame)" — i.e. decreasing image y is "forward/up". `dx = cx - ax` positive to the right of the arm base. `atan2(dx, max(1, dy))` uses downward-positive image y converted to forward-positive `dy`.
- `yolo/camera.py`: display/processing frame forced to `DISPLAY_WIDTH=960`, `DISPLAY_HEIGHT=720`; default arm base `(480, 648)` from those constants, overridden by `yolo/calibration.json` to `arm_base_x=480`, `arm_base_y=660`. Click sets arm base to clicked pixel; W/A/S/D nudge by 5 px; `C` resets to `(480, 648)`.
- `yolo/calibration.json` exact contents: `arm_base_x 480`, `arm_base_y 660`, `base_invert false`, `reach_min_px 90`, `reach_max_px 440`, `base_center_angle 90`, `drop_angles {red:45, yellow:135, blue:15}`.
- Detection center in `camera.py`: `cap_x=(x1+x2)//2`, `cap_y=(y1+y2)//2` from `det.xyxy[0]`; only `detections[0]` used. `detect.py` uses the same midpoint and prints `bbox : (x1, y1) -> (x2, y2)` plus `center_x/center_y`.
- `tracker.py` stdout JSON payload keys (one line per frame): `detected`, `status` (`"RED OBJECT DETECTED"` / `"NO RED OBJECT"`), `x`, `y`, `armX`, `armY`, `dx`, `dy`, `dist`, `angleDeg`, `targetBase`, `aligned`, `w`, `h`, `fw`, `fh`, `area`, `frame` (`"data:image/jpeg;base64," + b64`). Startup: `{"event":"ready", "running":true, "camera":..., "width":..., "height":...}`; shutdown: `{"event":"stopped","running":false}`; errors: `{"error":...,"running":false}`.
- Tracker stdin control lines (not serial): `QUIT`/`STOP`/`EXIT` (case-insensitive, uppercased), `ARM,<x>,<y>` (floats cast to int), `INVERT,<true|1|yes...>` (lowercased comparison).
- `ai/inference/predictor.py` `Detection`: `x1` left, `y1` top, `x2` right, `y2` bottom; `centre = (x1 + width//2, y1 + height//2)`; `width=x2-x1`, `height=y2-y1`, `area=width*height`.

---

## 7. Detection thresholds / filtering

| location | parameter | value |
|---|---|---|
| `yolo/detect.py` | `CONFIDENCE_THRESH` | `0.40` (used in `model(frame, conf=conf, verbose=False)`; CLI `--conf` override) |
| `yolo/camera.py` | `CONFIDENCE_THRESH` | `0.40` (CLI `--conf`); `CONFIRM_FRAMES = 5` consecutive in-reach detections before arm trigger |
| `yolo/camera.py` | `in_reach` | `dist` in `[0.7*90, 1.2*440]` px = `[63, 528]` px |
| `yolo/train.py` / `args.yaml` | val `iou`, `conf`, `max_det` | `0.7`, `null`, `300` |
| `ai/config.py` | `CONFIDENCE_THRESHOLD` | `0.50` |
| `ai/config.py` | `IOU_THRESHOLD` | `0.45` |
| `ai/config.py` | `MAX_DETECTIONS` | `10` |
| `ai/config.py` | `COMMAND_CONFIDENCE_THRESHOLD` | `0.60` |
| `ai/config.py` | `COMMAND_STABILITY_FRAMES` | `3` |
| `ai/config.py` | `COMMAND_COOLDOWN_S` | `5.0` |
| `ai/config.py` | `MODEL_INPUT_SIZE` | `640` |
| `tracker.py` | contour `min_area` | `400` px² |
| `tracker.py` | alignment tolerance | `abs(angle_deg) <= 3.0` degrees |

`ai/inference/postprocess.py` applies: confidence gate `d.confidence >= COMMAND_CONFIDENCE_THRESHOLD` → stability counter over `best.label` → label→command mapping → cooldown. It selects the single highest-confidence candidate. Predictor sorts detections by confidence descending.

---

## 8. Serial / command formats

### 8.1 `yolo/camera.py` (USB serial to ESP32)

- `UART_BAUD_RATE = 115200`; `serial.Serial(port, baud, timeout=2)`, 1.5 s wait after opening, input buffer reset.
- `send_command(ser, cmd_str, label="")`: appends `"\n"` if missing, writes `cmd_str.encode("utf-8")`, flushes. Demo mode prints `Would send → <cmd>` when no port.
- `wait_for_ready`: reads lines; returns when line contains `DONE` or `OK`.
- Auto-detect port description keywords: `cp210`, `ch340`, `uart`, `esp`, `usb`; otherwise first available port.
- Exact commands used in the 8-step pick/drop sequence (`run_targeted_pick_and_drop`):

```
SETBLK,4,85                 (Step 1: gripper open)
SETBLK,0,<target_base>      (Step 2: base yaw to object)
SETBLK,1,<hover_shoulder>   hover_shoulder = min(150, target_shoulder + 14)
SETBLK,2,<hover_elbow>      hover_elbow    = min(160, target_elbow + 12)
SETBLK,3,<target_wrist>     (Step 3: wrist level)
SETBLK,1,<target_shoulder>  (Step 4: descend shoulder)
SETBLK,2,<target_elbow>     (Step 4: descend elbow)
SET,4,25                    (Step 5: gripper clamp)
SETBLK,1,90                 (Step 6: lift shoulder)
SETBLK,2,150                (Step 6: retract elbow)
SETBLK,3,165                (Step 6: wrist home)
SETBLK,0,<drop_base>        (Step 7: base to bin; red 45, yellow 135, blue 15)
SET,4,85                    (Step 8: release)
SETBLK,0,90 / SETBLK,1,90 / SETBLK,2,155 / SETBLK,3,165 / SETBLK,4,58   (return HOME)
HOME\n                      (H key, exit)
```

Format summary: `SETBLK,<block_index>,<angle>\n` and `SET,<block_index>,<angle>\n`, block indices 0=base, 1=shoulder, 2=elbow, 3=wrist, 4=gripper (per usage in code). Drop angles come from `calib["drop_angles"]` with default fallback `{"red":45,"yellow":135,"blue":15}`, unknown class defaults to `45`.

### 8.2 `ai/communication/protocol.py` + `serial_comm.py`

- `RobotCommand` values (exact ASCII, newline appended by `encode_command`): `HOME`, `PICK`, `DROP_RED`, `DROP_YELLOW`, `DROP_BLUE`, `DROP_WHITE`, `DROP_BLACK`, `STOP`, `STATUS`, `DEMO`.
- `encode_command(command)` → `(command.value + "\n").encode("utf-8")`; documented example `DROP_RED` → `b'DROP_RED\n'`.
- `RobotResponse` values: `STATUS:READY`, `STATUS:BUSY`, `STATUS:DONE`, `STATUS:STOPPED`, `STATUS:UNKNOWN_CMD`.
- `ai/config.py`: `SERIAL_PORT="COM3"`, `SERIAL_BAUD_RATE=115200`, `SERIAL_TIMEOUT_S=2.0`, `SERIAL_RECONNECT_DELAY_S=3.0`, `SERIAL_MAX_RECONNECT_ATTEMPTS=10`, `DEBUG_MODE` from env (`false` default; when true commands are logged, not sent).
- `ai/main.py`: sends `HOME` at startup (when serial enabled) and `STOP` at shutdown.

---

## 9. AI application configuration (`ai/config.py`) and dependencies

- `CAMERA_URL = "http://192.168.1.100:81/stream"`; `FRAME_WIDTH=640`, `FRAME_HEIGHT=480`; `CAMERA_RECONNECT_DELAY_S=3.0`, `CAMERA_MAX_RECONNECT_ATTEMPTS=10`.
- `PROJECT_ROOT = Path(__file__).resolve().parent` (`ai/`). `DATASET_YAML_PATH=<ai>/dataset/data.yaml`, `DATASET_IMAGES_PATH=<ai>/dataset/images`, `DATASET_LABELS_PATH=<ai>/dataset/labels` (the latter two directories are absent in the file listing).
- Display: title `"Biomedical Waste Segregation — AI Detection"`, `DISPLAY_SHOW_WINDOW=True`, `DISPLAY_SHOW_FPS=True`, `DISPLAY_SHOW_CONFIDENCE=True`. Logging: `ai/logs/detection.log`, `LOG_LEVEL="INFO"`, rotate at 5 MB with 3 backups.
- Debug env flags: `DEBUG_MODE`, `DEBUG_USE_WEBCAM`, `DEBUG_WEBCAM_INDEX=0`.
- `ai/requirements.txt` exact lines: `opencv-python>=4.9.0`, `ultralytics>=8.2.0`, `numpy>=1.26.0`, `pyserial>=3.5`, `Pillow>=10.3.0`.
- `ai/main.py` flow: load model → connect ESP32-CAM → connect serial + `HOME` → per-frame capture, `is_frame_valid`, predictor, postprocess→command, overlays, wait for `q`/Esc; shutdown sends `STOP`, disconnects camera, destroys windows. `FPSCounter(window_size=30)`; `time.sleep(0.001)` per loop.

---

## 10. Image inventory under `yolo/` (PIL, read-only)

Count: **57 image files** (PIL `Image.open().size`, format JPEG/PNG). Paths relative to `yolo/`:

| path | size (W,H) | format / mode |
|---|---|---|
| `cap1.jpeg` | (1200, 1600) | JPEG RGB |
| `cap2.jpeg` | (1600, 1200) | JPEG RGB |
| `cap3.jpeg` | (1600, 1200) | JPEG RGB |
| `cap4.jpeg` | (1600, 1200) | JPEG RGB |
| `cap5.jpeg` | (1200, 1600) | JPEG RGB |
| `detections/cap1.jpeg` | (1200, 1600) | JPEG RGB |
| `images/cap1.jpeg` | (1200, 1600) | JPEG RGB |
| `images/cap2.jpeg` | (1600, 1200) | JPEG RGB |
| `images/cap3.jpeg` | (1600, 1200) | JPEG RGB |
| `images/cap4.jpeg` | (1600, 1200) | JPEG RGB |
| `images/cap5.jpeg` | (1200, 1600) | JPEG RGB |
| `runs/cap_detector/BoxF1_curve.png` | (2250, 1500) | PNG RGBA |
| `runs/cap_detector/BoxP_curve.png` | (2250, 1500) | PNG RGBA |
| `runs/cap_detector/BoxPR_curve.png` | (2250, 1500) | PNG RGBA |
| `runs/cap_detector/BoxR_curve.png` | (2250, 1500) | PNG RGBA |
| `runs/cap_detector/confusion_matrix.png` | (3000, 2250) | PNG RGBA |
| `runs/cap_detector/confusion_matrix_normalized.png` | (3000, 2250) | PNG RGBA |
| `runs/cap_detector/labels.jpg` | (1600, 1600) | JPEG RGB |
| `runs/cap_detector/results.png` | (2400, 1200) | PNG RGBA |
| `runs/cap_detector/train_batch0.jpg` | (1280, 1280) | JPEG RGB |
| `runs/cap_detector/train_batch1.jpg` | (640, 640) | JPEG RGB |
| `runs/cap_detector/train_batch180.jpg` | (1280, 1280) | JPEG RGB |
| `runs/cap_detector/train_batch181.jpg` | (640, 640) | JPEG RGB |
| `runs/cap_detector/train_batch182.jpg` | (1280, 1280) | JPEG RGB |
| `runs/cap_detector/train_batch2.jpg` | (1280, 1280) | JPEG RGB |
| `runs/cap_detector/val_batch0_labels.jpg` | (1920, 1920) | JPEG RGB |
| `runs/cap_detector/val_batch0_pred.jpg` | (1920, 1920) | JPEG RGB |
| `verify/cap1_annotated.jpeg` | (480, 640) | JPEG RGB |
| `verify/cap1_check.jpeg` | (480, 640) | JPEG RGB |
| `verify/cap1_done.jpeg` | (480, 640) | JPEG RGB |
| `verify/cap1_final.jpeg` | (480, 640) | JPEG RGB |
| `verify/cap1_grid.jpeg` | (480, 640) | JPEG RGB |
| `verify/cap1_v2.jpeg` | (480, 640) | JPEG RGB |
| `verify/cap2_annotated.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap2_check.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap2_done.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap2_final.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap2_grid.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap2_v2.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap3_annotated.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap3_check.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap3_done.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap3_final.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap3_grid.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap3_v2.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap4_annotated.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap4_check.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap4_done.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap4_final.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap4_grid.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap4_v2.jpeg` | (640, 480) | JPEG RGB |
| `verify/cap5_annotated.jpeg` | (480, 640) | JPEG RGB |
| `verify/cap5_check.jpeg` | (480, 640) | JPEG RGB |
| `verify/cap5_done.jpeg` | (480, 640) | JPEG RGB |
| `verify/cap5_final.jpeg` | (480, 640) | JPEG RGB |
| `verify/cap5_grid.jpeg` | (480, 640) | JPEG RGB |
| `verify/cap5_v2.jpeg` | (480, 640) | JPEG RGB |

Non-image files under `yolo/runs/cap_detector`: `args.yaml`, `results.csv`, `weights/best.pt`, `weights/last.pt` (plus all images listed above). `yolo/yolov8n.pt` and `yolo/WhatsApp Video 2026-09-30 at 12.26.19 PM.mp4` exist outside `yolo/runs`; the .mp4 is a video, not included in the image inventory.

---

## 11. Explicitly missing / unreadable data

- Confusion matrix **cell values**: not present as numeric data and not readable from the PNGs with available tooling (OCR returned axis labels/ticks only). No values inferred.
- `labels.jpg`: metadata and partial axis OCR only; full plotted label statistics not extracted numerically.
- `ai/model/best.pt` and `ai/model/yolov8n.pt`: absent (directory contains scripts/README only). Trained weights used by `yolo/detect.py`/`yolo/camera.py` are at `yolo/runs/cap_detector/weights/best.pt` and `last.pt`.
- `ai/dataset/images/` and `ai/dataset/labels/`: absent.
- No separate validation/test image set for the YOLO cap dataset (`train: images`, `val: images` are identical).
- `results.csv` contains no per-image prediction records; `val_batch0_pred.jpg`/`val_batch0_labels.jpg` are images only.
