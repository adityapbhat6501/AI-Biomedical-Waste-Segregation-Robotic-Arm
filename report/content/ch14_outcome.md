# CHAPTER 14  OUTCOME AND REFLECTION

## 14.1 Deliverables

The project produced a working prototype, two firmware images for the arm, a firmware image for the remote, a Node.js server, a browser dashboard, a vision pipeline and a test suite. The prototype includes the printed frame, the two stepper axes with drivers and shared switch, the three servo axes with the PCA9685, the two ESP32 boards, the C3 remote and the power wiring. The firmware implements the command grammar, the stepper state machine, the homing routine, the bridge, the servo path and the ESP-NOW receiver. The server implements the REST and WebSocket interfaces, the state gates, the mode logic and vision control. The dashboard implements the joint controls, the stepper panel, the forward-kinematics view, saved positions, the sequence runner and the console. The vision pipeline implements the HSV tracker and the YOLO cap detector; the test suite has 48 assertions plus a five-case live mode test.

## 14.2 Objective-wise outcome

The first objective was met: all five joints can be controlled from one browser interface over one host link. The second was met at the logic level: base and shoulder are driven by stepper motors from the same degree values used by the forward-kinematics model. The third was met: base and shoulder motion is refused until homing is complete, and the refusal is enforced at three layers. The fourth was met in part: the remote and the vision pipeline operate, but the physical remote buttons are disabled in the current firmware and the vision dataset is too small for a strong accuracy claim.

## 14.3 Published paper

The team reported a Scopus-indexed publication arising from this work. The bibliographic details were not in the project workspace, so the title, authors, venue, volume, pages, DOI and indexing are left blank in the back matter.

## 14.4 Reflection

The most useful lesson was that a state machine is a design tool, not a documentation artifact: it forced the team to decide what "ready" means, what a stop preserves and what a fault invalidates. The second was that interfaces should be observable; the line-based protocol let the team see every command and event on a serial monitor.

The third was timing: one loop could not service the radio, the display and step generation, and the fix was architectural. The fourth was power, because servo current was invisible in code but obvious on the bench. The fifth was evidence: only the tests, training output and photographs were verifiable, so unmeasured values are left blank.
