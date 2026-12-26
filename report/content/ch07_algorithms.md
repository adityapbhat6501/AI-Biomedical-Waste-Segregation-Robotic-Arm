# CHAPTER 7  ALGORITHM / FLOW CHART / DFD

## 7.1 Overall system algorithm

The overall algorithm is a sequence of commissioning steps followed by a command loop. At power-up the Main ESP32 starts its serial ports, initialises Bluetooth SPP, locks the Wi-Fi channel for ESP-NOW, probes the I2C bus for the PCA9685 and opens UART2. The Stepper ESP32 starts in UNHOMED and announces itself with EVT,BOOT. The operator connects the dashboard and selects Home. Homing runs on the stepper controller. When the completion event arrives, the Main ESP32 marks the stepper subsystem READY, the server updates its state, and the dashboard unlocks the base and shoulder sliders. The operator can then use manual, remote or autonomous mode. A stop request freezes the servo targets and halts the steppers; a resume clears the stop and returns the stepper controller to READY. The sequence is shown in Fig. [[FIGREF:fig_overall_flow]].

[[FIG:fig_overall_flow]]

## 7.2 Homing flowchart

Homing is the most safety-critical routine, so it is drawn separately in Fig. [[FIGREF:fig_homing_flow]]. The controller first checks whether the shared switch is already pressed. If it is not, the controller emits EVT,HOMING,CW or EVT,HOMING,CCW, then pulses both STEP pins in the same direction until the switch closes or 3200 steps have been issued. If the switch is already pressed, the search is skipped. The controller then emits EVT,HOMING,PAUSE and waits for 3000 milliseconds. During the pause and the search it services STOP, PING and STATUS, so the operator can abort or query the controller. After the pause it drives both motors in the opposite direction until the switch releases or 2000 steps have been issued. It then sets both step counters to zero, enters READY and emits EVT,HOMED,90.00,90.00. A stop during any phase returns the controller to UNHOMED; a timeout returns it to FAULT with HOME_TIMEOUT_CW or HOME_TIMEOUT_CCW.

[[FIG:fig_homing_flow]]

The shared switch is a deliberate simplification. Two independent switches would allow each joint to find its own origin, but they would also require two input pins, two search sequences and a rule for the order in which the joints home. The single switch forces both joints to move together, which is acceptable for a small arm because the two axes can be brought to the switch without colliding. The cost is a coupled home pose: both joints must be able to reach the switch from any starting position, and the mechanical design keeps that path clear.

## 7.3 Main ESP32 command routing

The Main ESP32 parses every host line in handleCommand(). The routing is shown in Fig. [[FIGREF:fig_routing_flow]]. A PING is answered with PONG. STATUS returns the five cached joint angles. MODE changes the system mode or reports it. STOP sets the stop flag, freezes the servo targets and forwards STOP to the stepper controller. RESUME clears the flag and sends CLEAR. A line beginning with STP, is forwarded verbatim to the stepper controller, which lets the server use stepper-specific commands through the same bridge. A SET, SETIMM or SETBLK command is split into a channel and an angle. Channels 0 and 1 are checked against the stepper state and then sent as B,<angle> or S,<angle>. Channels 2, 3 and 4 are checked against the servo limits and written to the PCA9685. A PICK or DROP command runs a blocking sequence and reports completion.

[[FIG:fig_routing_flow]]

The gate for channels 0 and 1 is the important part of the routing. The Main ESP32 refuses the command if the stepper is offline, unhomed, busy, stopped or faulted, and it also refuses an angle outside the configured limit. The server repeats the check before it writes to the serial port, and the dashboard disables the slider, so three clients cover three different failure times.

## 7.4 Stepper state machine

The stepper state machine is shown in Fig. [[FIGREF:fig_state_machine]] in Chapter 5. Its transitions are driven by commands and by events. Commands are HOME, motion commands, STOP and CLEAR; events are arrival, homing completion, homing timeout and link loss. A status line is emitted every 100 milliseconds while moving and every 1000 milliseconds while idle, so the mirror stays fresh between commands.

## 7.5 Vision servoing and pick sequence

The vision path is shown in Fig. [[FIGREF:fig_vision_flow]]. The tracker captures a frame, converts it to HSV, builds two masks for the red hue ranges, applies morphological opening and closing, and selects the largest contour above 400 square pixels. It computes the centroid and the vector from the arm-base reference to the centroid. The base angle is obtained from the atan2 form in Eq. (4), where dx is the horizontal offset and dy is the forward offset. The angle is clamped to 10 to 170 degrees, and the target is declared aligned when the absolute angle is at most 3 degrees.

[[EQ:θtarget = 90° − atan2(dx, max(1, dy)) × 180° / π]]

The tracker writes one JSON line per frame to standard output. The server forwards the line to the browser and, in autonomous mode, uses the target base angle and the distance to compute shoulder and elbow targets. When auto-pick is enabled and the target is aligned, the server starts the pick sequence: open the gripper, move to the target, lower, close, lift, move to the selected drop zone, open and return home. The sequence uses the same SET and SETBLK commands as manual control, so it passes through the same gates.

[[FIG:fig_vision_flow]]

## 7.6 Data-flow diagrams

The level-0 diagram in Fig. [[FIGREF:fig_dfd0]] treats the whole system as one process with four external entities: the operator, the camera, the arm and the bins. The operator supplies joint and mode commands and receives status. The camera supplies images. The arm receives PWM and step commands and returns motion. The bins receive the placed object. The diagram shows that the system has one control boundary and that the operator does not talk to the stepper controller directly.

[[FIG:fig_dfd0]]

The level-1 diagram in Fig. [[FIGREF:fig_dfd1]] decomposes the process into six functions: command and mode service, motion routing and gating, vision tracking and servoing, stepper control, servo PWM, and pick and drop sequencing. Only command lines and event lines cross the UART2 boundary.

[[FIG:fig_dfd1]]

Three data stores support these functions. D1 holds the stepper state that the Main ESP32 mirrors from the controller; it is volatile and is rebuilt at power-up. D2 holds the configuration, including the joint limits and the motion parameters that the server and firmware share. D3 holds the positions that the operator saves from the dashboard. Separating the volatile state from the persisted configuration and positions means that a controller restart does not erase the operator's saved poses.
