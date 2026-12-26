# CHAPTER 10  PROPOSED METHODOLOGY

The system was built in nine stages, and each stage ended with a check that had to pass before the next began. The order was chosen so that a failure could be attributed to one change rather than to several changes at once.

The first stage was the servo baseline. The printed arm was assembled with six servos, the PCA9685 was connected to a single ESP32, and each joint was moved through its range. The purpose was to establish the mechanical limits, the home pose and the direction of each joint. The stage ended when every servo could be commanded from a serial monitor without binding or stalling.

The second stage was the stepper bring-up. The base and shoulder servos were replaced by NEMA17 motors and DRV8825 drivers. The current limit was set, the microstep configuration was checked, and the motors were jogged with a simple step-and-direction sketch. The stage ended when both motors could move a known number of steps in each direction and hold their position.

The third stage was homing. A single limit switch was mounted so that both joints could reach it, and the homing sequence was written with a search phase, a three-second pause, a back-off phase and timeouts. The stage ended when repeated HOME commands returned the same physical pose and both counters were zero.

The fourth stage was angle control. The degree-to-step conversion was added, the home angle was set to 90 degrees for both axes, and the firmware was given M, B and S commands. The stage ended when a commanded angle produced the expected number of steps and the reported angle matched the command.

The fifth stage was the UART bridge. The Main ESP32 was connected to the Stepper ESP32 with the cross-over UART, and the host grammar was extended with the STP, prefix and the state mirror. The stage ended when the host could home the stepper, read its state and move both axes through the Main ESP32 without a second serial connection.

The sixth stage was the server and dashboard. The Node.js server was extended with the arm, stepper, vision and mode endpoints, and the page was extended with the stepper panel, the forward-kinematics canvas, the mode bar and the console. The stage ended when every joint could be moved from the page and the state badges followed the firmware.

The seventh stage was remote integration. The ESP32-C3 remote was built with two joysticks, the ESP-NOW packet format was matched on both sides, and the Main ESP32 was given the remote-mode path and the three-second link timeout. The stage ended when the remote could move all four arm axes and the browser showed the link as connected.

The eighth stage was vision integration. The HSV tracker was written, the arm-base reference was calibrated, and the server was given the vision endpoints and the autonomous servoing path. The YOLO cap detector was trained separately and its outputs were recorded. The stage ended when a red target produced a base angle, the arm turned towards it, and the pick sequence could be triggered when the target was aligned.

The ninth stage was testing. The unified test script checked the configuration, firmware constants, server gates, forward kinematics and user-interface elements. The mode integration test was run against a live server. The vision metrics were read from the training output. The tests were repeated after every change, and the results are reported in Chapter 12.

Two constraints governed the methodology. No stage was allowed to depend on a later stage: the stepper could be tested without the server, the server without the camera, and the camera without the arm. Every interface was kept as text: the UART link, the serial link and the vision link all carry newline-terminated or JSON lines, so a failure can be observed with a terminal rather than a debugger. This choice slowed the first integration slightly but made later faults much easier to localise.
