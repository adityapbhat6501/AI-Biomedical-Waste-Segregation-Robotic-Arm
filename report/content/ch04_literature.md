# CHAPTER 4  LITERATURE SURVEY

## 4.1 Thematic overview

The literature relevant to this project falls into six themes: low-cost manipulator design, stepper-driven arms, embedded and wireless teleoperation, web-based robot interfaces, vision-guided pick-and-place, and homing and safety. The survey treats each theme in turn and then consolidates the gaps.

Low-cost manipulator design has been dominated by hobby servos and 3D-printed structures. Bhargava and Kumar described an Arduino-controlled arm in which the controller generated servo pulses directly and the operator issued simple joint commands [3]. Komitov et al. built a five-degree-of-freedom arm from printed parts with an ESP32 as the single controller [2]. Both show that a small arm can be built from accessible parts, and both report the same practical difficulty: one controller must service the user link, the display or sensors and the actuator timing at once. The present work follows the same mechanical philosophy but separates the two load-bearing axes onto a second controller.

Stepper-driven manipulators trade feedback for repeatability. Sharan and Onwubolu modelled the arm movements of a stepper-controlled pick-and-place machine and showed that the step count can serve as an open-loop position estimate when the load is within the torque margin [4]. Their model makes the relation between angle, steps and time explicit, but it also shows the limitation: without a reference switch the count has no physical meaning at start-up. The present design adopts the step-based angle abstraction and adds a shared limit switch and a homing state machine to supply the missing origin.

Kinematic descriptions of small arms have been reported for four, five and six joints. Mohammed and Sunar derived the kinematics of a four-degree-of-freedom arm [5], Hock and Sedo compared forward and inverse solutions for a six-axis educational arm [6], and Abaas et al. analysed a five-degree-of-freedom arm using Denavit-Hartenberg parameters [7]. These works confirm that a planar two-link chain is adequate for reach and height when the wrist is treated as a tool offset. The dashboard uses that reduced model, because the wrist pitch is set independently and does not change the position of the tool centre in the elevation plane.

Embedded teleoperation has moved from tethered joysticks to network links. Kato et al. demonstrated internet teleoperation of a pneumatic arm using UDP and a web camera and highlighted the effect of variable delay on operator control [8]. More recent work uses the ESP32 family, which combines Wi-Fi, Bluetooth and a capable microcontroller on one board. Kuppuswamy et al. used an ESP32 and a wireless joystick to control an arm [21], and Komitov et al. used the same family for a printed five-axis arm [2]. The recurring problem is coexistence: Bluetooth and Wi-Fi share the 2.4 GHz radio, and a controller that also generates motor timing can suffer when the radio stack runs. The dual-controller architecture isolates that risk.

Web-based interfaces are attractive because they remove the need to install a desktop application. Kato et al. used a browser for teleoperation [8], and later low-cost projects commonly serve an HTML page from the controller or from a host. The design issue is the command path rather than the page: a browser sends high-level events, while firmware expects short deterministic commands. A server between them can enforce rate limits, deduplicate slider events and maintain the authoritative state. The present system uses a Node.js server with Express and WebSocket over a line-oriented ASCII protocol, which can be inspected on a serial monitor.

Vision-guided pick-and-place has two branches. Colour segmentation, usually in HSV space, is fast and needs no training data. Learned detectors predict boxes and classes directly: Redmon et al. introduced YOLO as a single-pass detector [11], He et al. showed that very deep residual networks improve recognition accuracy [12], and Ren et al. developed region-proposal detection with shared convolutional features [13]. Later YOLO versions improved the speed-accuracy trade-off [14], [15], and surveys document the rapid expansion of the field [16], [17]. For waste-related tasks, Mohite and Sankpal classified biomedical waste objects with machine learning [18], and Rajakumaran et al. described a waste-segregation pipeline [19]. These works establish that detection is feasible, but they rarely describe the complete path from a detected centroid to a joint command on a low-cost arm.

Homing and safety are treated less often. Sharan and Onwubolu note the need for a reference position but do not give a recovery procedure [4]. Industrial controllers treat homing as a standard state with a search phase, a back-off phase and a timeout. The firmware here implements that pattern: search towards a switch, pause, back off until the switch releases, zero both counters, and enter a fault state on timeout. The same state machine gates all later motion.

## 4.2 Survey table

TABLE: Summary of surveyed work
| Ref. | Authors et al. | Title of paper | Advantages | Disadvantages / gaps |
|---|---|---|---|---|
| [1] | P. Corke | Robotics, Vision and Control | Unified treatment of kinematics, vision and control with worked examples | General text; no low-cost ESP32 implementation |
| [2] | N. Komitov et al. | Design and Implementation of a 3D-Printed Robotic Arm Model with Five Degrees of Freedom Using an ESP32 | Printed five-axis arm; single ESP32; low cost | One controller shares radio and actuator timing; no stepper homing |
| [3] | A. Bhargava, A. Kumar | Arduino controlled robotic arm | Simple servo pulse generation; accessible hardware | Tethered control; no state machine or position feedback |
| [4] | R. V. Sharan, G. C. Onwubolu | Simulating the Arm Movements of a Stepper Motor Controlled Pick-and-Place Robot | Step-based motion model; explicit angle-step relation | Simulation only; no physical homing or fault handling |
| [5] | A. A. Mohammed, M. Sunar | Kinematics modeling of a 4-DOF robotic arm | Clear geometric derivation | Four axes; no actuator or control design |
| [6] | O. Hock, J. Sedo | Inverse kinematics using transposition method for robotic arm | Forward and inverse solutions compared | Requires accurate link data; no embedded implementation |
| [7] | T. Abaas et al. | Kinematics Analysis of 5 DOF Robotic Arm | DH model for five axes; workspace discussion | No stepper or servo driver integration |
| [8] | T. Kato et al. | Teleoperation of a Robot Arm System Using Pneumatic Artificial Rubber Muscles | Internet teleoperation with camera feedback | Delay-sensitive; pneumatic actuation; no local safety state |
| [9] | K. Aishwarya et al. | Arduino Controlled Robotic Arm | Servo arm with a simple microcontroller interface | Tethered; no vision, homing or state supervision |
| [10] | M. P. Sunil | Waste Segregation Robot: a Swachh Bharat Initiation | Application-driven segregation concept | Limited technical detail on control and sensing |
| [11] | J. Redmon et al. | You Only Look Once: Unified, Real-Time Object Detection | Single-pass detection; high speed | Small-object accuracy weaker than two-stage methods |
| [12] | K. He et al. | Deep Residual Learning for Image Recognition | Very deep networks train reliably | Heavy compute; not aimed at embedded control |
| [13] | S. Ren et al. | Faster R-CNN: Towards Real-Time Object Detection | Strong accuracy with region proposals | Slower than single-stage detectors |
| [14] | J. Redmon, A. Farhadi | YOLOv3: An Incremental Improvement | Better small-object performance; still fast | Requires a trained model and a capable host |
| [15] | A. Bochkovskiy et al. | YOLOv4: Optimal Speed and Accuracy of Object Detection | Strong accuracy-speed balance | Training cost; no robot integration |
| [16] | M. Shafiq, Z. Gu | Deep Residual Learning for Image Recognition: A Survey | Broad review of residual architectures | Survey only; no deployment guidance |
| [17] | C. Weng, L. Zhang | A Survey of Object Detection Models Based on Deep Learning | Organises detector families and metrics | No low-cost hardware constraints |
| [18] | T. Mohite, S. Sankpal | Machine learning approach for detection and classification of biomedical waste objects | Direct application to biomedical waste | Classification only; no manipulator |
| [19] | G. Rajakumaran et al. | Smart Waste Management: Waste Segregation using Machine Learning | End-to-end waste-segregation concept | Limited actuator detail and field validation |
| [20] | X. Zhang et al. | Digital twin and hardware-in-the-loop based robotic arm modelling simulation | Simulation and hardware-in-the-loop comparison | Requires a calibrated digital model |
| [21] | A. Kuppuswamy et al. | Wireless Joystick Control Robotic Arm Using ESP32 Microcontroller | Low-cost wireless joystick control | No homing, vision or multi-controller bridge |

## 4.3 Gaps and conclusive remarks

Three observations emerge from the table. The low-cost arm papers concentrate on the actuator and the user interface and usually assume that the arm starts from a known pose. The vision papers concentrate on detection accuracy and treat the robot as a downstream consumer of a bounding box, without describing the command and safety path. The embedded teleoperation papers rarely report what happens when a link is lost or a controller reboots. The present work treats these three concerns as one design problem: position origin, command routing and link supervision belong to the same state machine.

Five gaps follow. No reported low-cost arm combined stepper-driven load-bearing joints with servo-driven distal joints under a single web interface. The gating of a browser command when the stepper subsystem is unhomed was not described. Homing routines for shared-switch, two-motor axes were not documented in the accessible low-cost literature. The path from a detected centroid to a base-angle command and then to a pick sequence was not described end to end. Finally, the interaction between a Bluetooth host link, an ESP-NOW remote link and step generation on one microcontroller had not been addressed.

The literature supports the individual choices made here: printed structures and hobby servos for a low-cost arm, steppers for holding torque and resolution, ESP32 boards for connectivity, HSV segmentation for fast colour tracking and YOLO for learned detection. It does not provide an integrated design covering homing, state gating, dual-controller routing and vision-triggered picking at this cost point. The kinematic formulation follows the standard planar treatment [1], [22], and the driver and PWM stages follow the manufacturer data [23], [24].
