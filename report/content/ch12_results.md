# CHAPTER 12  RESULTS AND DISCUSSION

## 12.1 Test suite results

The unified test script was run from the project directory with Node.js. It checks the configuration files, the three firmware sketches, the server routes and gates, the forward-kinematics mathematics and the browser elements. The run produced 48 passing assertions and no failures. The assertions fall into eight categories, and the counts below are the assertions in each category as written in the script.

TABLE: Summary of the 48 assertions in the unified test
| Category | Assertions | What was checked | Result |
|---|---|---|---|
| Stepper configuration | 6 | Port, baud, joint limits, home angles, speed and acceleration | Pass |
| Stepper firmware | 10 | Pin constants, UART2 setup, state names, events, homing events, watchdog | Pass |
| Main ESP32 bridge | 6 | UART2 setup, link service, joint routing, online/offline events, channel 1 | Pass |
| ESP32-C3 remote | 2 | Sketch presence and Wi-Fi channel 1 | Pass |
| Arm configuration | 3 | File presence and base/shoulder limits | Pass |
| Server implementation | 10 | STP tunnelling, six stepper routes, NOT_HOMED gate, WebSocket state, global stop | Pass |
| Forward kinematics | 3 | Zero reach, 290 mm height and zero x offset at the vertical pose | Pass |
| Front-end | 8 | Stepper panel, sliders, home/stop buttons, FK canvas, state handling, badges | Pass |
| Total | 48 | All categories | 48 passed, 0 failed |

The live mode-integration test was run separately against a server started on port 3000. It checks the initial mode, rejects an invalid mode, rejects remote mode while disconnected, rejects a move while disconnected and confirms that the configuration endpoint returns the servo list. The successful run reported five passes and zero errors. An earlier run failed immediately after start-up with an empty error message; a rerun passed. The test waits a fixed 1500 milliseconds for the server, so the first failure is consistent with the server not being ready, but the workspace does not contain enough evidence to prove the cause. The observation is recorded rather than explained away.

## 12.2 Experimental evidence

The four photographs in the workspace document the physical build and the interface. Fig. [[FIGREF:fig_front]] shows the assembled arm from the front, with the base, shoulder, elbow, wrist and gripper visible. Fig. [[FIGREF:fig_side]] shows the arm from the side on the workbench, with the servo leads and the controller area behind it. Fig. [[FIGREF:fig_dashboard]] shows the browser-based digital-twin interface on a laptop, with the joint sliders, the robot view and the connection status panel. These are photographs of the actual setup; no image was generated or altered.

[[FIG:fig_front]]

[[FIG:fig_side]]

[[FIG:fig_dashboard]]

The workspace does not contain a saved capture of a complete homing session or a timestamped command trace. The report therefore describes the message sequence from the code and does not present a log excerpt as if it were a recording. The event names in Fig. [[FIGREF:fig_sequence]] are the exact strings emitted by the firmware.

## 12.3 Vision results

The YOLO cap detector was trained for 100 epochs on the five-image cap dataset with one class, cap. The dataset is very small, and the same five images were used for training and validation, so the metrics describe the fit to those images rather than generalisation to new scenes. The final epoch recorded a precision of 0.77692, a recall of 0.8, an mAP50 of 0.761 and an mAP50-95 of 0.40358. The best mAP50 in the run was 0.995 at epochs 78 to 84, and the best mAP50-95 was 0.46118 at epochs 71 to 77. The training curves and the confusion matrix are reproduced in Fig. [[FIGREF:fig_yolo_results]] to Fig. [[FIGREF:fig_pr_curve]].

TABLE: YOLO cap-detector results recorded in results.csv
| Metric | Final epoch (100) | Best value in the run | Epoch of best value |
|---|---|---|---|
| Precision | 0.77692 | 1.00000 | 78-84 |
| Recall | 0.80000 | 1.00000 | 1-7, 15-28, 36-42, 71-77 |
| mAP50 | 0.76100 | 0.99500 | 78-84 |
| mAP50-95 | 0.40358 | 0.46118 | 71-77 |
| Training time | 259.715 s at epoch 100 | - | - |
| Dataset | 5 images, 1 class (cap) | - | - |

[[FIG:fig_yolo_results]]

[[FIG:fig_confusion]]

[[FIG:fig_pr_curve]]

The confusion-matrix image is present, but the workspace does not contain the numeric cell values, and the image alone was not sufficient to recover them reliably. The matrix is therefore shown as recorded and is not interpreted numerically. The validation prediction image in Fig. [[FIGREF:fig_val_pred]] shows the detector's boxes on the validation batch. The dataset has no held-out test split, so no separate test accuracy is reported.

[[FIG:fig_val_pred]]

## 12.4 Measurements

The workspace does not contain recorded measurements of homing repeatability, angular accuracy or command latency. The corresponding cells are left blank rather than filled with estimates. The test suite verifies logic and configuration, not physical accuracy. The missing measurements are listed in the open-items file.

TABLE: Physical measurements (to be completed by the team)
| Quantity | Method | Value | Unit |
|---|---|---|---|
| Homing repeatability | Repeated HOME and measure the tool position | __________ | mm |
| Base angle accuracy | Commanded versus measured angle over the range | __________ | degree |
| Shoulder angle accuracy | Commanded versus measured angle over the range | __________ | degree |
| Servo angle accuracy | Commanded versus measured angle | __________ | degree |
| Command latency, browser to motion | Timestamp at send and at first step | __________ | ms |
| Remote latency | Timestamp at C3 send and at Main receive | __________ | ms |
| Vision base-angle error | Known target angle versus tracker output | __________ | degree |

## 12.5 Comparison with surveyed systems

TABLE: Qualitative comparison with representative surveyed systems
| System | Actuation | Host link | Vision | Homing and state gating |
|---|---|---|---|---|
| Bhargava and Kumar [3] | Servos | Tethered serial | None | Not reported |
| Sharan and Onwubolu [4] | Steppers | Simulation | None | Reference position discussed, not implemented |
| Komitov et al. [2] | Servos | ESP32 link | None | Not reported |
| Kuppuswamy et al. [21] | Servos | ESP32 wireless joystick | None | Not reported |
| Mohite and Sankpal [18] | None (classification) | Not applicable | Learned classifier | Not applicable |
| This work | 2 steppers + 3 servos | One host link plus ESP-NOW remote | HSV tracker and YOLO detector | Shared-switch homing, six-state machine, three-layer gates |

The comparison is qualitative because the surveyed papers do not report the same measurements. The distinguishing feature of this work is not a new detector or a new motor; it is the integration of a stepper origin, a dual-controller bridge and a vision path behind one command protocol.

## 12.6 Discussion

The design met its main functional objectives. The arm can be homed, jogged, taught, replayed, driven from a remote and driven from a vision target. The stepper state is visible at every layer, and the gates prevented motion before homing in the tests. The forward-kinematics model matched the expected vertical pose exactly in the unit test, which confirms that the dashboard and the test use the same link lengths and angle convention.

Several problems were met and fixed during integration. A Wi-Fi channel mismatch between the Main ESP32 and the C3 remote in an earlier build was resolved; both sketches now set channel 1, and the Main ESP32 re-checks the channel once per second. A firmware compile failure caused by the state-string function taking an untyped parameter was fixed by taking an int, which also removed a prototype warning. A blocking-delay effect in the bridge delayed the forwarding of stepper lines and made the state mirror lag; the final loop services the link on every pass and uses short waits that call the link service. The servos could not share the ESP32 supply without brown-outs, so the servo rail was separated and the grounds were joined at one point. Without a remote timeout, a lost remote left the last target active; the three-second timeout now marks the link disconnected.

Two limitations remain visible in the results. The stepper axes are open loop, so a stall would not be detected until the next homing. The vision dataset is too small to support a claim of generalisation. Both are stated in Chapter 13 and in the future work. The intermittent servo failure reported during development is also listed as an open item because the workspace contains no record of a confirmed fix.
