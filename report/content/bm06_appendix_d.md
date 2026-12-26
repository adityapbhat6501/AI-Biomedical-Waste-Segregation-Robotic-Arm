# APPENDIX D  TEST OUTPUT AND TRAINING CONFIGURATION

## D.1 Unified test run

The output below is the actual console output of `unit_test_stepper_logic.js` on the final workspace, with each check mark printed as PASS. The summary line reports 48 passed and 0 failed.

[[CODE]]
====================================================== 
 RUNNING UNIFIED STEPPER & MAIN ESP BRIDGE PRD TESTS   
====================================================== 
    config/stepper-config.json exists 
    Port is set to COM3 
    Baud rate is 115200 
    Base joint config allows full negative anticlockwise travel [-180, 180] 
    Shoulder joint config allows full negative anticlockwise travel [-180, 180] 
    Speed 800 and acceleration 1200 match PRD section 7.3 
    stepper_controller_esp32.ino exists 
    Base pins match PRD (STEP=21, DIR=18) 
    Shoulder pins match PRD (STEP=26, DIR=27) 
    EN=23 and single shared LIMIT switch=25 match physical arm setup 
    Stepper ESP initializes UART2 on GPIO 16 (RX) and 17 (TX) 
    All PRD state machine states implemented in firmware 
    Shared limit switch homing sequence with event emissions implemented 
    Stepper ESP emits EVT,BOOT on startup 
    Firmware blocks motion in UNHOMED with ERR,NOT_HOMED 
    Link-loss watchdog timer implemented 
    robotic_arm_esp32.ino exists 
    Main ESP initializes UART2 bridge to Stepper ESP on GPIO 16/17 
    Main ESP implements linkService() for bridge polling & watchdog 
    Main ESP implements single routing point setJointAngle() for ch0-4 
    Main ESP emits STP,EVT,ONLINE and STP,EVT,OFFLINE bridge events 
    Main ESP Wi-Fi channel is set to 1 (matching remote) 
    ESP32_C3_Remote.ino exists 
    ESP32-C3 Remote Wi-Fi channel is set to 1 
    config/arm-config.json exists 
    arm-config.json base limits match stepper travel 
    arm-config.json shoulder limits match stepper travel 
    server.js parses tunneled STP, lines from Main ESP 
    POST /api/stepper/home endpoint implemented 
    POST /api/stepper/move endpoint implemented 
    POST /api/stepper/stop endpoint implemented 
    POST /api/stepper/clear endpoint implemented 
    GET /api/stepper/status endpoint implemented 
    GET /api/stepper/config endpoint implemented 
    Server gates move requests with 409 NOT_HOMED if unhomed 
    Server broadcasts stepper_state to WebSockets 
    Global /api/arm/stop safely halts Stepper ESP 
    At 90 deg vertical pitch, reach r is approximately 0 
    At 90 deg vertical pitch, height z equals full reach (290 mm) 
    At theta1 = 90 deg, x offset is 0 
    index.html has #panel-steppers 
    index.html has Base and Shoulder sliders 
    index.html has Stepper Home CW, Home CCW and Stop buttons 
    index.html has Forward Kinematics (FK) canvas 
    app.js implements renderFKCanvas() using confirmed actual angles 
    app.js handles WebSocket stepper_state 
    app.js gates sequencer execution if steppers not READY 
    style.css has complete state badge styles 
Results: 48 passed, 0 failed. 
     ALL INTEGRATION AND BRIDGE ARCHITECTURE CRITERIA VERIFIED SUCCESSFULLY!
[[/CODE]]

## D.2 Live mode integration test

The live test starts the server on port 3000 and exercises five cases: the initial mode, an invalid mode, remote mode while disconnected, a move while disconnected, and the configuration endpoint. The successful run reported five passes and zero errors.

## D.3 Cap detector training arguments

The recorded training arguments are summarised below. The full file is `args.yaml` in the run directory.

TABLE: Cap detector training arguments recorded in args.yaml
| Argument | Value |
|---|---|
| Task / mode | detect / train |
| Base model | yolov8n.pt |
| Epochs | 100 |
| Batch size | 4 |
| Image size | 640 |
| Optimizer | auto |
| Patience | 0 |
| Seed | 0 |
| Deterministic | true |
| AMP | true |
| Validation split | val |

## D.4 Final training row

TABLE: Final row of results.csv
| Field | Value |
|---|---|
| Epoch | 100 |
| Elapsed time | 259.715 s |
| Precision (B) | 0.77692 |
| Recall (B) | 0.80000 |
| mAP50 (B) | 0.76100 |
| mAP50-95 (B) | 0.40358 |
