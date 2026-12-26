# CHAPTER 2  OBJECTIVE / AIM

The work was guided by four measurable objectives, each written so that it could be checked against the final system rather than against an intention.

The first was to control all five joints from one browser interface over a single host link. The check was that every joint slider produced the corresponding motion while the server used one serial or Bluetooth connection to the Main ESP32, with no second operator link to the arm.

The second was to drive the base and shoulder with stepper motors using the same joint-angle values that the dashboard used for forward kinematics. The check was that a commanded angle in degrees was converted to steps by the firmware and that the reported angle matched the kinematic model within one microstep.

The third was to prevent stepper motion until limit-switch homing had completed. The check was that base and shoulder commands were rejected in the UNHOMED, HOMING, STOPPED, FAULT and OFFLINE states and accepted only in READY or MOVING.

The fourth was to add a physical wireless remote and a vision-based pick-and-sort path. The check was that the ESP32-C3 remote could move the joints through ESP-NOW without the browser, and that the vision process could produce a target base angle and trigger a pick sequence when the target was aligned.

The aim was a low-cost hybrid stepper-servo arm that a single operator could commission, home, jog, teach and run from a web dashboard, with a physical remote as a second control path and a camera-based detection path for sorting. The goal was a working prototype in which the arm, the two ESP32 controllers, the PCA9685 board, the Node.js server, the dashboard, the ESP32-C3 remote and the vision pipeline operated as one system, and in which every safety rule was enforced in firmware rather than only in the user interface.

TABLE: Objective-wise verification plan
| No. | Objective | Verification method | Evidence |
|---|---|---|---|
| 1 | Control all five joints from one web interface over one host link | Move every joint from the dashboard with only one serial or Bluetooth port open | Chapter 11, Chapter 12 |
| 2 | Drive base and shoulder with stepper motors from forward-kinematics angles | Compare commanded degrees with reported degrees and step counts | Chapter 8, Chapter 12 |
| 3 | Block stepper motion until homing is complete | Attempt base and shoulder moves in each non-ready state | Chapter 7, Chapter 12 |
| 4 | Add wireless remote control and vision-based pick-and-sort | Operate joints from the C3 remote; align a target and run a pick | Chapter 11, Chapter 12 |
