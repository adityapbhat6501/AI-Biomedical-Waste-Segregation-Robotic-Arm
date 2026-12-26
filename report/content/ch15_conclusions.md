# CHAPTER 15  CONCLUSION

## 15.1 Summary of the work

The project converted an inexpensive servo-only arm into a hybrid stepper-servo manipulator that is commissioned, homed and operated from one browser interface, with a wireless remote and a camera path as additional command sources. The final system has five actuated joints. Base yaw and shoulder pitch are driven by NEMA17 steppers through DRV8825 drivers under a dedicated Stepper ESP32. The elbow, wrist and gripper are driven by hobby servos through a PCA9685 board under a Main ESP32. The Main ESP32 is the single host-facing controller: it bridges the browser, the Bluetooth link, the ESP-NOW remote and the stepper controller, and it mirrors the stepper state so that motion is gated consistently.

The most important result is not the arm itself but the origin discipline around it. Because the stepper axes are open loop, the system cannot assume a position at power-up. The shared limit switch, the search-and-back-off routine, the three-second pause, the zeroed counters and the six-state machine together create a repeatable starting condition. Every later command is expressed relative to that condition, and every software layer refuses stepper motion until it has been established. The same state is visible in the firmware, the server, the dashboard and the test suite.

The second result is the separation of timing domains. Step generation, radio traffic, I2C transfers and USB serial all compete for processor time on one microcontroller. Moving step generation to a second controller removed that competition, and the UART2 bridge kept the interface small enough to observe as plain text. The line-based protocol made every command and event visible on a serial monitor.

The third result is the integration of a vision path with the same command grammar. The HSV tracker produces a target base angle from a colour centroid, and the YOLO detector produces boxes for the cap class. Both feed the server, which issues the same SET and SETBLK commands a human operator would issue. The vision path therefore inherits the homing and stop gates rather than bypassing them.

## 15.2 Objective-wise assessment

TABLE: Objective-wise assessment of the completed work
| No. | Objective | Status | Evidence and qualification |
|---|---|---|---|
| 1 | Control all five joints from one browser interface over one host link | Reached | Every joint is exposed as a slider or button on the dashboard; the server uses one serial or Bluetooth connection to the Main ESP32. Chapter 11 describes the path and Chapter 12 records the front-end assertions. |
| 2 | Drive base and shoulder with stepper motors from forward-kinematics angles | Reached at logic level | The degree-to-step conversion is implemented in firmware at 3200 steps per revolution and 8.889 steps per degree; the dashboard reports target and actual angles. Physical angular accuracy was not measured and is an open item. |
| 3 | Block stepper motion until homing is complete | Reached | The browser, the server and both controllers refuse base and shoulder motion outside READY and MOVING. The NOT_HOMED gate is covered by the server assertions in Chapter 12. |
| 4 | Add a wireless remote and a vision-based pick-and-sort path | Partially reached | The ESP32-C3 remote moves the joints over ESP-NOW and the vision path produces target angles and a pick sequence. The physical remote buttons are disabled in the current firmware, and the detector was trained on five images of one class, so generalisation is not established. |

## 15.3 Contributions of the project

The project makes four practical contributions at student-prototype level. It documents a master-bridge architecture in which one controller owns the host link and the servo channels while a second owns step timing, homing and fault detection. It documents a shared-switch homing routine for two stepper joints, including the pause, the back-off and the timeout behaviour. It shows how an angle abstraction can hide the difference between a stepper axis and a servo axis from the user while keeping the stepper state explicit for safety. Finally, it shows how a colour tracker and a learned detector can be connected to the same protocol that manual control uses, so that a vision command obeys the same gates as a slider movement.

## 15.4 Future work

Several extensions follow directly from the limitations. Closed-loop stepper control is the first: incremental encoders on the two shafts, or closed-loop driver modules, would let the firmware detect a missed step and correct position without a new homing cycle. Independent homing is the second: two limit switches, one per joint, would remove the constraint that both joints must reach the same reference.

The third extension is inverse kinematics. The dashboard currently computes forward kinematics for display; an inverse solver would let the operator or the vision process command a tool position rather than three joint angles. The fourth is the sixth axis: a wrist rotation motor would complete the six-degree-of-freedom chain that the project title describes, with the mechanical mount and one additional servo channel as the main requirements.

The fifth extension is a richer network interface. Supplementing Bluetooth SPP with Wi-Fi and MQTT would allow monitoring beyond Bluetooth range. The sixth is a larger and more varied vision dataset with a held-out test split and more than one class, so that the metrics describe generalisation rather than fit. The seventh is a payload and stiffness study: maximum payload at each reach, homing repeatability and angular error under load would turn the qualitative statements in this report into quantitative ones.

A final extension concerns reliability. The intermittent servo behaviour observed during assembly should be reproduced, logged and resolved before long demonstrations. A recorded command trace, a supply-current log and a repeatability test would together provide evidence that this report could not include.

## 15.5 Month-wise work carried out

TABLE: Month-wise progress of the project
| Month | Work carried out | Evidence in the workspace |
|---|---|---|
| January | __________ | __________ |
| February | __________ | __________ |
| March | __________ | __________ |
| April | __________ | __________ |
| May | __________ | __________ |
| June | __________ | __________ |
| July | Project architecture, documentation set and initial photographs | Repository history dated 28 July 2026; `docs/` and `images/` |
| August | __________ | __________ |
| September | Cap dataset preparation and YOLO detector training | Training output dated 23 September 2026 in `yolo/runs/cap_detector` |
| October | Integration of the controller, server and vision software folders | Repository history dated 10 October 2026 |
| November | Test runs, figure preparation and report compilation | Test outputs and report sources |
| December | __________ | __________ |
