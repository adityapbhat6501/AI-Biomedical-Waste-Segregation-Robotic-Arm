# Source-document facts: 6-DOF biomedical-waste robotic arm

**Prepared by:** documentation subagent
**Date:** 2026-11-21
**Purpose:** exhaustive, exact fact extraction from the assigned source documents, with an explicit conflict register against the repository firmware. All prose below is paraphrased from the sources (source facts only, no verbatim sentences copied). Reproduced tables/data cells are literal values (names, numbers, pins, commands), not prose.

## Source tags used below

| Tag | File |
|-----|------|
| `R` | `README.md` (repo root) |
| `PO` | `docs/Project_Overview.md` |
| `SA` | `docs/System_Architecture.md` |
| `SW` | `docs/Software_Architecture.md` |
| `HA` | `docs/Hardware_Architecture.md` |
| `FL` | `docs/Flowchart.md` |
| `CL` | `docs/Component_List.md` |
| `COMP` | `hardware/Components.md` |
| `WIRE` | `hardware/Wiring.md` |
| `IMG` | `images/*` (PIL metadata inspection; OCR check) |

Firmware references used only for the conflict register (not part of the assigned reading scope, but read to make the flags exact):

| Tag | File(s) |
|-----|---------|
| `FW1` | `firmware/esp32/README.md`, `firmware/esp32/src/config.h`, `main.c`, `communication.c`, `arm_control.c`, `servo.c`, `gripper.c`, `kinematics.c` — modular embedded-C firmware, header version `1.0.0`, dated `2026-07-28` in file headers |
| `FW2` | `software/robotic-arm-controller/firmware/robotic_arm_esp32.ino` (header: version `2.0.0`, "Unified Bridge Architecture per PRD"), its `README.md`, `config/arm-config.json`, plus `firmware/stepper_controller_esp32/stepper_controller_esp32.ino` (version `2.2.0`) and `firmware/ESP32_C3_Remote/ESP32_C3_Remote.ino` |

---

## 1. Project identity and attribution

| Item | Fact | Source |
|------|------|--------|
| Project title | "AI-Based Biomedical Waste Segregation Robotic Arm" | `R`, `COMP`, `CL` (title line / preamble), `FW1` project line, `FW2` README title is "6-DOF Robotic Arm Controller" |
| One-line description | An intelligent robotic system that automatically detects, classifies and segregates biomedical waste using AI, computer vision and embedded systems | `R` |
| Named individual | **Aditya Bhat** — listed as "Author" | `R` |
| Qualification/degree listed for that person | Bachelor of Engineering (Computer Science & Engineering) | `R` |
| Stated areas of interest | Robotics; Embedded Systems; IoT; Artificial Intelligence; Industrial Automation | `R` |
| Team names | **Not present** in any assigned source document | — |
| USNs (university serial numbers) | **Not present** in any assigned source document | — |
| Batch / year of study | **Not present** in any assigned source document | — |
| Guide / faculty mentor | **Not present** in any assigned source document | — |
| College / university / department | **Not present** in any assigned source document | — |
| Firmware author fields | `[Author Placeholder]` in `FW1` file headers and `FW1` README | `FW1` |
| AI module author fields | `[Author Placeholder]` in `ai/inference/classes.py` (out of assigned scope, noted only because it mirrors the placeholder pattern) | out of scope |

**Inference for the report writer:** the only attributable name in the assigned documents is Aditya Bhat, in the root README's Author section; team/USN/batch/guide details must come from another source or be omitted.

---

## 2. Motivation and problem statements (facts to paraphrase, not to quote)

All items below are *claims made by the source documents*. They are listed as source material to be paraphrased; they are not independent facts verified by this extraction.

| # | Paraphrased claim | Source |
|---|-------------------|--------|
| M1 | Hospital and healthcare waste requires careful handling to limit infection spread and to protect staff and the environment | `PO` (Introduction) |
| M2 | Manual segregation exposes personnel to hazardous materials and raises the chance of waste being disposed of incorrectly | `PO` (Introduction); similar claim in `R` (Overview) |
| M3 | Manual segregation is characterized as slow, inconsistent and hazardous; human involvement raises contamination, infection and improper-disposal risks | `PO` (Problem Statement) |
| M4 | Automating segregation is claimed to improve workplace safety, sorting accuracy and reduce direct human contact with hazardous waste | `PO` (Problem Statement) |
| M5 | The project is positioned as a demonstration of practical integration of AI, robotics and embedded systems for healthcare automation | `PO` (Expected Outcome) |
| M6 | The proposed approach is described as combining AI, computer vision, robotics and embedded systems; live camera images feed an AI model, and an ESP32 drives a 6-DOF arm for pick-and-place | `PO` (Proposed Solution) |
| M7 | Stated aim: safer, more accurate and more efficient biomedical waste management | `R` (Overview) |
| M8 | Design-selection rationale stated: performance, compatibility, reliability and ease of integration drove component choices | `COMP` (Overview) |
| M9 | Hardware design claims: modularity, independent logic/actuator power, expandability, low cost, easy maintenance | `HA` (Design Considerations) |
| M10 | Software design claims: modular design for development/testing/debugging/expansion; well-defined module interfaces | `SW` (Overview) |
| M11 | Stated design principles: modular programming, readable code, reusable functions, low coupling, high cohesion, easy debugging | `SW` (Design Principles) |

**Do not copy** sentences from `PO` Introduction/Problem Statement, `R` Overview, or `HA`/`SW` overviews; paraphrase items M1–M11.

---

## 3. Objectives, features, expected outcome, progress, future scope

### 3.1 Objectives (paraphrased; near-duplicate lists appear in `R` and `PO`)

| Objective | `R` | `PO` |
|-----------|:---:|:----:|
| Automate biomedical waste segregation | ✓ | ✓ |
| Reduce human exposure to hazardous waste/materials | ✓ | ✓ |
| Improve segregation/classification accuracy using AI | ✓ | ✓ |
| Develop a reliable robotic manipulation system | ✓ | ✓ |
| Integrate embedded hardware / AI with embedded hardware | ✓ | ✓ |
| Build a scalable automation solution / scalable modular platform | ✓ | ✓ |

### 3.2 Features advertised in `R`

6-DOF robotic arm; AI-based waste classification; computer-vision object detection; embedded firmware development; sensor integration; servo motor control; IoT-ready architecture; modular software design.

### 3.3 Expected outcome (`PO`)

Automated detection of biomedical waste, AI classification, placement into the appropriate disposal container with minimal human intervention, and a demonstration of AI/robotics/embedded integration for real-world healthcare automation.

### 3.4 Progress checklist (`R`, exact checkbox states)

| Item | State |
|------|-------|
| Problem Statement | done `[x]` |
| Literature Survey | done `[x]` |
| System Planning | done `[x]` |
| Hardware Selection | done `[x]` |
| Mechanical Assembly | not done `[ ]` |
| Embedded Firmware Development | not done `[ ]` |
| AI Model Training | not done `[ ]` |
| System Integration | not done `[ ]` |
| Testing & Validation | not done `[ ]` |

Note for report writer: this checklist is stale relative to the repository, which contains firmware, AI training code, trained weights and robot photographs/videos. Treat the checkbox states as source-document facts only.

### 3.5 Future scope / enhancements / improvements (all sources, deduplicated but with exact item wording preserved per source)

| Theme | Items | Source |
|-------|-------|--------|
| Future scope | Cloud Monitoring; Conveyor Belt Integration; Autonomous Navigation; Industrial PLC Integration; Real-Time Analytics Dashboard | `R` |
| System future enhancements | IoT monitoring; Cloud-based analytics; Automatic calibration; Conveyor belt integration; Multi-object detection | `SA` |
| Hardware future upgrades (Components) | Custom PCB; Higher precision servo motors; Force feedback sensors; Battery backup; Emergency stop circuit; Wireless monitoring | `COMP` |
| Hardware future improvements (Architecture) | Custom PCB; Current monitoring; Emergency stop system; Battery backup; Wireless communication | `HA` |
| Wiring future improvements | Custom PCB for improved reliability; Cable management system; Power protection circuitry; Emergency stop switch; Current monitoring for each servo | `WIRE` |
| Future components | Custom PCB; Conveyor Belt; Distance Sensor; Limit Switches; Wi-Fi Monitoring Module; IoT Dashboard; Battery Backup System | `CL` |

---

## 4. Complete component inventory (names, specs, quantities, purposes)

Sources: `CL` (quantity table), `COMP` (per-component purpose/features), `HA` (component responsibilities), `R` (technology list). Where a spec appears in only one source, the source is named.

### 4.1 Bill of materials from `docs/Component_List.md` (exact table)

| Component | Quantity | Purpose |
|-----------|---------:|---------|
| ESP32 Development Board | 1 | Main embedded controller |
| USB Camera | 1 | Image acquisition for AI detection |
| PCA9685 Servo Driver | 1 | PWM control for multiple servos |
| Servo Motors | 6 | Robotic arm movement |
| Robotic Gripper | 1 | Object gripping mechanism |
| External DC Power Supply | 1 | Powers the robotic arm |
| Breadboard / PCB | 1 | Circuit implementation |
| Jumper Wires | As Required | Electrical connections |
| Mechanical Links | Multiple | Robotic arm structure |
| Bearings and Fasteners | Multiple | Mechanical assembly |

### 4.2 Component detail from `hardware/Components.md` and `docs/Hardware_Architecture.md`

| Subsystem | Component | Stated purpose / responsibilities | Stated features / specs | Source |
|-----------|-----------|-----------------------------------|-------------------------|--------|
| Main controller | ESP32 Development Board | Primary embedded controller; coordinates robotic arm, processes commands from the AI application, controls all servo motors | Dual-core microcontroller; Wi-Fi and Bluetooth support; multiple GPIO pins; PWM support; UART, SPI and I2C | `COMP` |
| Main controller | ESP32 | Servo control; motion planning; communication with AI application; peripheral interfacing | — | `HA` |
| Vision | USB Camera | Captures real-time images of biomedical waste for AI-based detection/classification; sends image stream to AI model | Live video streaming; high-resolution image capture; USB interface; OpenCV-compatible | `COMP`, `HA` |
| Servo driver | PCA9685 16-Channel PWM Driver | Generates accurate PWM for simultaneous servo control; drives multiple servos simultaneously | 16 independent PWM channels; I2C communication; 12-bit PWM resolution; reduces ESP32 processing load | `COMP`, `HA` |
| Actuators | Six servo motors (one per DOF) | Base rotates arm; Shoulder lifts arm; Elbow extends/retracts arm; Wrist Pitch controls wrist angle; Wrist Rotation rotates end effector; Gripper opens/closes gripper | `COMP` states "six servo motors to provide six degrees of freedom"; `HA` calls them "high torque servo motors" and lists base rotation, shoulder, elbow, wrist, wrist rotation, gripper | `COMP`, `HA` |
| Mechanical | Robotic arm structure | Designed in Fusion 360; fabricated from lightweight materials for stability with low weight | — | `COMP` |
| Power | External regulated DC power supply | Supplies enough current for all servo motors; ESP32 gets a dedicated regulated supply for stable operation during high-current servo motion | Voltage/current ratings **not stated** | `COMP`, `HA` |
| Software tools | Arduino IDE; Visual Studio Code; Git; GitHub | Development tooling | — | `COMP`, `SW`, `CL` |
| Design tools | Fusion 360; KiCad | Mechanical CAD and PCB/eCAD design | — | `COMP`, `HA`, `CL` |

### 4.3 Joint map claimed by `hardware/Components.md`

| Joint | Purpose (paraphrased) |
|-------|-----------------------|
| Base | Rotates the arm |
| Shoulder | Lifts the arm |
| Elbow | Extends/retracts the arm |
| Wrist Pitch | Sets wrist angle |
| Wrist Rotation | Rotates the end effector |
| Gripper | Opens/closes the gripper |

`docs/Hardware_Architecture.md` actuator list: Base rotation, Shoulder movement, Elbow movement, Wrist movement, Wrist rotation, Gripper control.

### 4.4 Technology stack names (exact spellings)

| Category | Names | Source |
|----------|-------|--------|
| Programming languages | Embedded C; Python | `R`, `SW`, `CL` |
| AI / computer vision | OpenCV; AI-Based Object Detection | `R`, `PO`, `CL` |
| Embedded hardware | ESP32; Servo Motors; PCA9685 Servo Driver; Sensors (`R` only); USB Camera; External Power Supply | `R`, `PO`, `CL` |
| Hardware design | KiCad; Fusion 360 | `R`, `PO`, `CL`, `COMP` |
| Development tools | Git; GitHub; Visual Studio Code; Arduino IDE | `R`, `PO`, `SW`, `CL`, `COMP` |

### 4.5 Repository structure stated in `R` (exact directory list)

`firmware/` — embedded firmware; `hardware/` — PCB designs, schematics, KiCad files; `ai/` — AI model, datasets, training scripts; `docs/` — project documentation; `images/` — project images and screenshots; `videos/` — demonstration videos.

---

## 5. Wiring, pin and communication tables (exact values from source)

### 5.1 ESP32 ↔ PCA9685 (`hardware/Wiring.md`)

| ESP32 Pin | PCA9685 Pin | Description |
|-----------|-------------|-------------|
| 3.3V | VCC | Logic Power |
| GND | GND | Common Ground |
| GPIO 21 | SDA | I2C Data |
| GPIO 22 | SCL | I2C Clock |

### 5.2 PCA9685 PWM channel map (`hardware/Wiring.md`)

| PWM Channel | Function |
|-------------|----------|
| Channel 0 | Base Servo |
| Channel 1 | Shoulder Servo |
| Channel 2 | Elbow Servo |
| Channel 3 | Wrist Pitch |
| Channel 4 | Wrist Rotation |
| Channel 5 | Gripper Servo |

### 5.3 Communication links (`hardware/Wiring.md`)

| From | To | Protocol |
|------|----|----------|
| USB Camera | Computer | USB |
| Computer | ESP32 | Serial UART (USB) |
| ESP32 | PCA9685 | I2C |
| PCA9685 | Servo Motors | PWM |

### 5.4 Power connections (`hardware/Wiring.md`, paraphrased)

- Servo power: external regulated DC supply wired directly into the PCA9685 servo power input.
- ESP32 power: independently via USB or a regulated DC supply.
- Common ground: grounds of ESP32, PCA9685 and the external supply tied together for reliable communication.

### 5.5 System connection narrative (`hardware/Wiring.md`, paraphrased)

USB camera plugs into the host computer where the AI model runs object detection; the ESP32 receives detected-object information over serial from the computer; the ESP32 talks to the PCA9685 over I2C; the PCA9685 produces PWM for all six servos. The AI app on the computer continuously grabs camera frames for detection.

### 5.6 Safety considerations listed (`WIRE`, paraphrased)

Do not feed servos from the ESP32; tie all grounds together; check supply polarity before power-up; use a regulated supply sized for total servo current; secure wiring before running the arm.

---

## 6. Architecture descriptions

### 6.1 System architecture (`SA`)

- Three major subsystems: (1) AI and Computer Vision, (2) Embedded Control System, (3) Mechanical Robotic Arm; they communicate to perform real-time detection, classification and manipulation.
- Major subsystem roles (paraphrased): Vision System acquires images and detects waste using AI; Embedded Controller receives detection info, computes joint movements and controls all servos; Motion Control generates smooth servo trajectories; Robotic Manipulator executes pick-and-place from controller commands.
- System is characterized as an intelligent automation system that identifies waste through computer vision and segregates it into the appropriate bins with a 6-DOF arm.

### 6.2 Hardware architecture (`HA`)

- Hardware consists of robotic manipulator, embedded controller, camera system, power distribution and actuator-control modules.
- Components and responsibilities: ESP32 (servo control, motion planning, AI-app communication, peripheral interfacing); USB camera (live image capture, stream to AI model); PCA9685 (PWM generation, multiple simultaneous servos); high-torque servos for six DOFs; external regulated DC supply for the arm, separately powered ESP32.
- Block diagram content (paraphrased as topology): power supply branches to ESP32 and PCA9685; ESP32 and PCA9685 connect to servo motors; servo motors drive robotic arm. A separate branch shows USB camera → computer.

### 6.3 Software architecture (`SW`)

| Module | Responsibilities (paraphrased) |
|--------|--------------------------------|
| AI Detection Module | Capture camera frames; detect biomedical waste; classify waste category; send detection results to ESP32 |
| Communication Module | Serial communication; data validation; error handling |
| Motion Planning Module | Calculate joint angles; generate movement sequence; avoid unnecessary motion |
| Servo Control Module | Generate PWM signals; move each joint; control gripper |
| System Controller | Coordinate all modules; receive commands; execute pick-and-place sequence; monitor state; handle errors |

### 6.4 Stated software/hardware split

AI and vision run on the host computer (Python + OpenCV); embedded C firmware runs on the ESP32; design work in KiCad/Fusion 360 (`R`, `PO`, `SW`, `HA`).

---

## 7. Flows (all flow statements from the assigned docs)

### 7.1 `SA` system workflow (8 numbered steps, paraphrased in order)

1. USB camera continuously captures images of biomedical waste.
2. AI model processes each frame and identifies the waste category.
3. Detected-object information is sent to the ESP32.
4. ESP32 calculates required joint movements.
5. Servo motors move the arm toward the object.
6. Gripper picks the object.
7. Arm places it into the appropriate waste bin.
8. Arm returns home and waits for the next object.

### 7.2 `SA` functional architecture chain

Camera → Computer Vision → AI Object Detection → ESP32 Controller → Motion Planning → Servo Driver → Servo Motors → 6-DOF Robotic Arm → Biomedical Waste Bin.

### 7.3 `SA` communication flow chain

Camera → Python AI Application → ESP32 Serial Communication → Servo Driver → Servo Motors.

### 7.4 `SW` software flow chain

Camera Input → AI Detection → Object Classification → ESP32 Communication → Motion Planning → Servo Control → Pick Object → Place Object → Return Home.

### 7.5 `FL` system flowchart (exact node order, paraphrased wording)

Start → Initialize System → Initialize Camera → Initialize ESP32 → Initialize Servo Driver → Move Robotic Arm to Home Position → Capture Image → Process Image using AI → decision "Object Detected?" (No branch: Capture Next Frame; Yes branch continues) → Classify Biomedical Waste → Send Detection Data to ESP32 → Calculate Arm Movement → Move Robotic Arm → Close Gripper → Pick Object → Move to Target Bin → Open Gripper → Release Object → Return to Home Position → Repeat Process.

Notes on the flowchart: the "No" branch is drawn as "Capture Next Frame"; the loop-back is textual ("Repeat Process") rather than a drawn connector; initialization order places camera before ESP32 and servo driver.

### 7.6 `R` "Current Progress" and `R` "Future Scope" are not flows; see section 3.4/3.5.

---

## 8. Image assets: PIL metadata and OCR availability

Inspection method: Python PIL `Image.open()` on all four files in `images/`; `getexif()`, `.info`, `.size`, `.format`, `.mode`, `os.path.getsize()`. OCR availability checked with `where.exe tesseract` from the repo root.

### 8.1 Dimensions and metadata (exact)

| File | Format | Pixel dimensions (W×H) | Mode | EXIF entries | File bytes | JPEG details |
|------|--------|------------------------|------|--------------|-----------|--------------|
| `images/robot_front` | JPEG | 1600 × 1200 | RGB | 0 (empty) | 97,118 | JFIF 1.01; density unit 0; density (1,1); progressive JPEG |
| `images/robot_side` | JPEG | 1200 × 1600 | RGB | 0 (empty) | 173,064 | JFIF 1.01; density unit 0; density (1,1); progressive JPEG |
| `images/robot_side2` | JPEG | 1200 × 1600 | RGB | 0 (empty) | 147,028 | JFIF 1.01; density unit 0; density (1,1); progressive JPEG |
| `images/robot_software` | JPEG | 1600 × 1200 | RGB | 0 (empty) | 98,803 | JFIF 1.01; density unit 0; density (1,1); progressive JPEG |

All four files have **no EXIF tags** (PIL `getexif()` length 0), no ICC profile, and `.info` keys limited to `jfif`, `jfif_version`, `jfif_unit`, `jfif_density`, `progressive`, `progression`. No camera make/model, timestamp, GPS, orientation or software tags are embedded.

### 8.2 OCR result

`where.exe tesseract` output: `INFO: Could not find files for the given pattern(s).` (exit code 1).

**Tesseract OCR is NOT available in this environment.** Therefore no OCR was performed and no detected text can be recorded for any of the four images. No files were modified by the metadata inspection. (If the report needs text from these images, an alternative OCR route or a human reading of the images is required; the parent session should decide.)

---

## 9. Information explicitly absent from all assigned source documents

| Requested item | Finding |
|----------------|---------|
| Team member names | Not present |
| USNs | Not present |
| Batch / semester / graduation year | Not present |
| Guide / supervisor name | Not present |
| Month-wise work plan, Gantt-style monthly breakdown, or dated milestones | Not present (the only dates anywhere in the assigned docs are none; the `2026-07-28` date exists only in `FW1` source headers, outside assigned scope) |
| Costs, budgets, component prices, currency amounts | Not present. The only related phrase is "Low-cost implementation" in `HA` Design Considerations — a qualitative claim, not a cost figure |
| Paper / publication / conference / journal / DOI / ISBN details | Not present. The only "paper" occurrences in the repo are an object class named `paper_waste` in `ai/...` and training docs (outside assigned scope) |
| Exact electrical ratings (servo torque, supply voltage/current, camera resolution) | Not present; sources say "high torque", "sufficient current", "high-resolution" without numbers |
| Named waste categories/bins in the assigned docs | Not present; docs only say "appropriate disposal container/bin". Concrete colour-coded categories exist in firmware and in `ai/inference/classes.py`, outside assigned scope |

---

## 10. CONFLICT REGISTER: assigned docs vs firmware

**Rule given by the parent session: firmware wins.** Both firmware families are cited because they disagree with each other in places; where they disagree, the conflict is marked. `FW2` is the newest, actively integrated controller (v2.0.0 with web dashboard, stepper bridge and remote) and `FW1` is a standalone modular C firmware (v1.0.0). Use `FW2` as primary truth for the running system, `FW1` as secondary truth for the modular firmware, and **never use the docs' conflicting numbers**.

| # | Doc claim (paraphrased) | Doc source | Firmware fact | FW source | Severity / action |
|---|-------------------------|-----------|---------------|-----------|-------------------|
| C1 | System is a **6-DOF** arm with **six servo motors** providing six degrees of freedom | `R` (title/features), `PO`, `SA`, `HA`, `FL`, `CL`, `COMP` | **5 DOF / 5 joints / 5 servos.** `SERVO_JOINT_COUNT = 5`; `SERVO_COUNT = 5`; headers call it a 5-DOF arm; kinematics is for a 5-DOF chain. `FW2` README title still says "6-DOF Robotic Arm Controller" but its own first line says "control system for a 5-servo robotic arm". | `FW1` README, `config.h:77`, `kinematics.c:3`; `FW2` .ino:128, README:1–3 | **CRITICAL.** Do not state six actuators/DOFs in the report unless explicitly framed as the project's aspirational title. State physical/implemented arm = 5 joints. |
| C2 | Joint list has **both Wrist Pitch and Wrist Rotation** as separate joints; gripper is the sixth | `COMP`, `HA`, `WIRE` ch3–ch5 | Only **one Wrist** joint exists (channel 3) and **Gripper** is channel 4. No wrist-rotation servo/channel. | `FW1` `config.h:70–74`; `FW2` .ino servo table ch2–ch4, `arm-config.json` wrist/gripper | **CRITICAL.** Remove "Wrist Rotation" as an implemented joint. |
| C3 | **USB Camera** (1×) is the vision sensor, connected to host computer | `R`, `PO`, `CL`, `COMP`, `HA`, `WIRE`, `SA`, `FL` | `FW1` specifies **ESP32-CAM** as a separate image-streaming module; `FW2` has **no camera code at all** in firmware (vision lives in the host-side `vision/tracker.py` process). | `FW1` README:12,27; `FW2` .ino header/README | **HIGH.** Camera type is source-dependent. The "camera on the host" topology is compatible with `FW2`; the "USB camera" spec conflicts with `FW1`'s ESP32-CAM. Describe as host-side camera/vision pipeline without claiming ESP32-CAM or USB in the firmware section. |
| C4 | ESP32 **calculates joint movements**, does **motion planning**, generates **smooth servo trajectories**, and computes required arm movement after detection | `SA`, `HA`, `SW`, `PO`, `FL` | `FW1` states ESP32 performs **no AI inference**, is a **pure motion controller** running **pre-defined coordinated sequences**; FK/IK are **placeholders** (FK returns fixed x=0,y=0,z=200 mm; IK returns home angles). `FW2` implements joint-level smooth moves and fixed drop angles but no IK solver; base/shoulder angles are commanded by host/vision or remote. | `FW1` README:16–18; `kinematics.c:55–94`; `FW2` .ino PICK/DROP logic | **HIGH.** Do not credit the firmware with real IK or trajectory planning. |
| C5 | AI model sends "detected object information" / "detection data" / classified category to ESP32 | `SA`, `SW`, `PO`, `FL` | Firmware expects **specific plain-text command tokens** over UART (and, in `FW2`, Bluetooth/serial): `HOME`, `PICK`, `PICK,<base>,<shoulder>,<elbow>,<wrist>`, `DROP_RED`, `DROP_YELLOW`, `DROP_BLUE`, `STOP`, `STATUS`, `DEMO`; `FW1` also `PING`, `SET,<ch>,<angle>`, `SETBLK,<ch>,<angle>`. A generic category string is not a valid command; the host must map categories to `DROP_*`. | `FW1` `config.h:199–221`, `communication.c:141–184`; `FW2` .ino command handlers | **HIGH.** Describe the host-to-ESP32 link as command-based, not raw category data. |
| C6 | I2C pins: **SDA GPIO21, SCL GPIO22** | `WIRE` (ESP32→PCA9685 table); `FW1` agrees (`I2C_SDA_PIN 21`, `I2C_SCL_PIN 22`) | `FW2` main firmware calls **`Wire.begin(22, 21)` → SDA=22, SCL=21**, with a fallback `Wire.begin(21, 22)` only if PCA9685 probe at 0x40 fails. | `FW2` .ino:743–753 and header line 6 | **HIGH (firmware-internal split).** `WIRE` matches `FW1` but contradicts the active `FW2` primary mapping. Follow `FW2`: SDA 22 / SCL 21, note fallback. |
| C7 | ESP32 **3.3V → PCA9685 VCC** (logic power) | `WIRE` row 1 | `FW2` README explicitly says **do not connect ESP32 3.3V/5V to PCA9685 Vcc**; PCA9685 VCC is powered separately from ATX +5V (VCC and V+ are separate rails). | `FW2` README Wiring Guide / PCA9685 Power / warning block | **HIGH.** Do not reproduce the 3.3V→VCC connection as fact. |
| C8 | Servo power from a generic "external regulated DC supply"; ESP32 has a "dedicated regulated supply"; ESP32 powered "via USB or regulated DC" | `COMP`, `HA`, `WIRE` | `FW2` specifies **ATX PSU +5V rail** for servos and PCA9685 V+/VCC; **ESP32 powered by USB from laptop**; PS_ON jumper to GND to run the ATX supply. | `FW2` README Hardware Overview / Power / ATX turn-on | **MEDIUM.** Replace generic wording with ATX +5V + USB-powered ESP32 when describing the implemented setup. Common ground requirement agrees on both sides. |
| C9 | Six generic / "high torque" servo motors; no part numbers | `COMP`, `HA`, `CL` | `FW1`: **5× standard hobby servo (SG90 / MG996R)**. `FW2`: **4× MG996R + 1× MG90S**; additionally **2× NEMA17 steppers with 2× DRV8825** for Base and Shoulder (per `arm-config.json` types and stepper firmware). | `FW1` README:29; `FW2` README:5,33–41; `arm-config.json:6,16,26,36,46`; stepper .ino header | **CRITICAL.** Implemented actuation is 3 hobby servos + 2 stepper joints, not six identical servos. |
| C10 | ESP32 → PCA9685 → **all six** servo motors (single actuation chain) | `WIRE`, `SA`, `HA`, `CL` | `FW2`: PCA9685 drives **only Elbow (ch2), Wrist (ch3), Gripper (ch4)**; **Base and Shoulder** are commanded through **UART2 (GPIO16 RX / GPIO17 TX, 115200)** to a second ESP32 running DRV8825 stepper drivers. | `FW2` .ino header, `servos[]`, stepper .ino header/pins | **CRITICAL.** The wiring diagram in the docs is incomplete/wrong for the running hardware. |
| C11 | PCA9685 channel map: ch0 Base, ch1 Shoulder, ch2 Elbow, ch3 Wrist Pitch, ch4 Wrist Rotation, ch5 Gripper | `WIRE` | `FW1`: ch0 Base, ch1 Shoulder, ch2 Elbow, ch3 Wrist, ch4 Gripper, **ch5 unused**. `FW2`: ch2 Elbow, ch3 Wrist, ch4 Gripper; ch0/ch1 nominal labels exist in config but are routed to steppers. | `FW1` `config.h:61–74`, README:39–47; `FW2` .ino servo table, `arm-config.json` | **CRITICAL.** Never publish ch5 as gripper. |
| C12 | Communication is only USB camera→computer, computer→ESP32 serial UART, ESP32→PCA9685 I2C, PCA9685→servos PWM | `WIRE` (communication table and narrative) | `FW2` adds **Bluetooth SPP** (`ESP32_RoboticArm`) to the host/dashboard, **ESP-NOW** from an ESP32-C3 joystick remote (channel 1, broadcast), and **UART2 bridge** to the stepper ESP32; `FW1` is UART-only but at **115200 baud, newline-terminated**. | `FW2` .ino header/BT/remote/stepper sections; `FW1` `config.h:38–45` | **HIGH.** Docs omit all wireless and bridge links. Also no baud rate in docs; firmware uses 115200. |
| C13 | Flow: continuous auto loop — capture → AI detect → classify → send data → calculate arm movement → move → pick → move to bin → release → return home → repeat | `SA`, `SW`, `FL` | Firmware is **command-driven**: boot → HOME → wait for command → `PICK` → `DROP_*` (each drop auto-returns home); `FW2` additionally requires **stepper homing before PICK/DROP** and supports MANUAL/AUTONOMOUS/REMOTE modes. No autonomous image-driven loop inside firmware. | `FW1` README Typical Operation, `main.c`; `FW2` .ino mode/command handlers, `ERROR,STEPPER_NOT_HOMED` | **HIGH.** Present auto-cycle as host-side orchestration; stepper homing and modes are undocumented in the assigned docs. |
| C14 | Init order: Camera → ESP32 → Servo Driver → Home | `FL` | `FW1` boot order: UART (`communication_init`) → I2C (`Wire.begin`) → PCA9685 (`servo_init`, fatal halt if absent) → arm-control init → HOME. `FW2` boot: BT/Serial → stepper link → PCA9685 probe → servos to home. Camera is never initialized by firmware. | `FW1` `main.c:62–104`; `FW2` .ino setup | **MEDIUM.** Correct the init ordering if reproducing a startup flow. |
| C15 | "IoT-Ready Architecture" / future IoT monitoring, cloud analytics, wireless monitoring | `R`, `SA`, `COMP`, `HA`, `CL` | Implemented wireless links are local **Bluetooth SPP + ESP-NOW**; no cloud/IoT stack in firmware. | `FW2` .ino header/BT/remote | **LOW.** Treat IoT/cloud as roadmap only; do not describe as implemented. |
| C16 | Waste bins are only referred to generically as "appropriate disposal container/bin" | `R`, `PO`, `SA`, `FL`, `HA` | Both firmware families define exactly **three colour-coded bins**: **Red = infectious**, **Yellow = chemical**, **Blue = sharps/recyclable** (`FW1` config base angles 45°/135°/0°; `FW2` .ino drop bases 45°/135°/15°). | `FW1` README commands, `config.h:128–135`; `FW2` .ino:650 | **MEDIUM (gap, and FW-internal angle conflict).** Uses three bins; note firmware disagreement on Blue base angle (0° vs 15°) if angles are reported. |
| C17 | "Sensor Integration" listed as a feature | `R` | No sensors in firmware except a **shared limit switch on GPIO25** on the stepper controller; force/current sensors appear only as future work in `FW1`. | stepper .ino header/pins; `FW1` README Future Work | **LOW.** Specify the actual sensor (limit switch) rather than generic "sensors". |
| C18 | "Embedded Firmware Development" unchecked (not done) in progress list | `R` | Two complete firmware implementations exist with version numbers 1.0.0 and 2.0.0/2.2.0. | `FW1`, `FW2` headers | **LOW (staleness).** Treat README checklist as historical, not current state. |
| C19 | Docs describe "Motion Planning Module" as a software module calculating joint angles and avoiding unnecessary motion | `SW` | `FW1` has `kinematics.c` explicitly labelled placeholder; `FW2` has no separate motion-planning module — host-side server computes pick geometry (`server.js`) and sends `SETBLK`/`PICK` commands. | `FW1` `kinematics.c`; `FW2` server.js (out of assigned scope but part of running system) | **MEDIUM.** Module name in docs is conceptual, not a firmware module. |

### 10.1 Statements in the assigned docs that are CONSISTENT with firmware (do not flag as conflicts)

- Common ground among ESP32, PCA9685 and supply is mandatory (`WIRE`) — matches `FW2` README.
- Do not power servos from the ESP32 (`WIRE`) — matches `FW2` README.
- PCA9685 is I2C, address 0x40, 16-channel/12-bit, ~50 Hz hobby-servo PWM, UART host link at 115200 — matches `FW1` config/README and `FW2` (`FW2` has the SDA/SCL swap noted in C6).
- AI inference runs on the host computer, not on the ESP32 (`R`, `PO`, `SA`, `SW`) — matches `FW1` explicit statement.
- Home position return after operations (`SA`, `SW`, `FL`) — matches both firmware families (each DROP auto-homes in `FW1`; `HOME` command in `FW2`).
- Open gripper before grasp, close to grasp, open to release (`FL`) — matches `arm_pick_object()` / `arm_drop_*()` in `FW1` and `FW2` PICK/DROP handlers.
- Vision/AI processing on a laptop/computer with Python + OpenCV (`R`, `PO`, `SA`, `SW`, `WIRE`) — matches `FW1` architecture diagram and `FW2` host-side tracker.
- Emergency stop, battery backup, custom PCB, current monitoring, conveyor, cloud dashboard are **future** items in docs — consistent with them being absent from firmware.

### 10.2 Out-of-scope observation (for parent session awareness, not derived from assigned docs)

`ai/inference/classes.py` defines **five** waste-colour categories and commands (`DROP_RED`, `DROP_YELLOW`, `DROP_BLUE`, `DROP_WHITE`, `DROP_BLACK`) with 18 class labels, whereas both firmware families implement only **three** drop commands (`DROP_RED`, `DROP_YELLOW`, `DROP_BLUE`). This is a real AI↔firmware mismatch, but it originates outside the documents I was assigned to read. Flagging it here only so it is not lost.

---

## 11. How to use this file in the final report

1. Use section 1 for title/author; do not invent team/USN/batch/guide data.
2. Use section 2 as *source material to paraphrase* for motivation/problem statement; never paste source sentences.
3. Use sections 4–7 for BOM, wiring, architecture and flows, but apply the conflict register (section 10) first: replace the docs' "6 DOF / six servos / wrist rotation / ch5 gripper / 3.3V→VCC / SDA21+SCL22 as active mapping" with firmware facts, and describe the USB camera carefully (host-side vision vs `FW1` ESP32-CAM).
4. Use section 8 for image facts; state plainly that OCR was unavailable.
5. Use section 9 to answer any "month-wise / cost / paper" requirement with an explicit "not present in source documents" rather than fabricated content.
