# CHAPTER 8  WORKING PRINCIPLE

## 8.1 From a slider to a stepper

A base slider movement begins in the browser. The client reads the slider value, waits for the 50 millisecond throttle window to expire and sends a POST request to /api/stepper/move with the base and shoulder angles. The server checks that the arm is connected, not stopped and in manual mode, then checks the stepper state: the request is rejected with 409 NOT_HOMED unless the state is READY or MOVING. If accepted, the server writes STP,M,<base>,<shoulder> to the Main ESP32. A second request inside the window replaces the first, so the arm follows the newest slider position.

The Main ESP32 strips the STP, prefix and forwards M,<base>,<shoulder> to the Stepper ESP32 over UART2. The stepper firmware parses the two angles, validates them against the range of -180 to 270 degrees, converts each angle to a target step count with Eq. (1) and Eq. (2), and calls moveTo() on the corresponding AccelStepper object. The state changes to MOVING. On every pass of the loop the firmware calls run() on both steppers, which issues a step when the acceleration profile says that the next step is due. The base uses 500 steps per second squared and the shoulder 1200, so the base starts and stops more gently. When both motors reach their targets, the firmware emits EVT,ARRIVED,<base>,<shoulder>, changes to READY and resumes idle telemetry.

The conversion is the key to the angle abstraction. A full revolution is 3200 microsteps, so one degree is 8.889 steps; a command from 90 to 100 degrees therefore moves 89 steps. The dashboard displays the target angle, the reported angle and the raw step count relative to home, and the forward-kinematics pane uses the reported angles so that the drawing follows the arm rather than the slider.

## 8.2 Forward kinematics

The dashboard models the arm as a planar two-link chain for reach and height, plus a yaw rotation for the base. The shoulder angle θ2 is measured from the horizontal, and the elbow angle θ3 is the servo command, so the deflection from a straight arm is θ3 minus 90 degrees. Eq. (3) gives the reach r and the height z, and θ1 rotates that point into the horizontal plane. At the home pose of 90 degrees for both the shoulder and the elbow, the model predicts r = 0 and z = L1 + L2 = 290 mm, which is the fully folded vertical pose. The unit test checks exactly this case.

The model is a display and planning aid, not a closed-loop controller: it does not correct for link flex, servo dead band or step loss, but it gives the operator a consistent picture of the tool position and the vision path a way to reason about reach.

## 8.3 Servo path

A servo command follows a shorter path. The browser sends SET,<channel>,<angle> for a channel from 2 to 4. The server checks the stop and remote-mode gates and writes the line to the Main ESP32. The Main ESP32 checks the per-servo minimum and maximum, stores the target and, for a smooth move, steps the target by one degree every 20 milliseconds. The PWM writer maps the angle to a pulse width, converts it to a 12-bit tick count for the 50 Hz frame and calls setPWM() on the PCA9685. The board holds the pulse until the next update, so the servo keeps its position without further work from the ESP32. A blocking command uses the same path but waits for the move to finish.

## 8.4 Remote joystick path

The ESP32-C3 samples four ADC channels, subtracts the calibrated centre, applies a dead zone of 120 counts and scales the result to -100 to +100. It packs the four axis values and the button flags into a 19-byte packet and sends it by ESP-NOW on channel 1 every 40 milliseconds while a stick is moving. The Main ESP32 validates the packet and, in remote mode, converts each axis value to an angle increment of at most 0.7 degrees per packet, clamped to the joint limits. For the stepper axes it sends a new target only when the change is at least 0.5 degrees, at most once every 40 milliseconds, and only when the stepper is ready. If no packet arrives for three seconds, it declares the remote link disconnected and stops applying remote motion.

## 8.5 Vision path

The vision process captures a frame, converts it to HSV and builds a mask for red. It finds the largest contour above 400 square pixels and computes its centroid. The vector from the arm-base reference to the centroid gives dx and dy, where dy is positive when the object is in front of the arm. Eq. (4) converts that vector to a target base angle, clamped to 10 to 170 degrees, and the target is aligned when the absolute angle is at most 3 degrees. The tracker sends the angle, the distance and the alignment flag to the server as a JSON line.

In autonomous mode the server uses the target base angle and the distance to compute a shoulder target between 67 and 85 degrees and an elbow target between 105 and 145 degrees, then sends SET,0 and SET,1. When auto-pick is enabled and the target is aligned, the server runs the pick sequence described in Chapter 7 through the same command path and safety gates as manual control.

## 8.6 Emergency stop path

The stop path is intentionally short. The browser sends POST /api/arm/stop. The server sends STOP to the Main ESP32 and, if a separate stepper port is open, STOP to the stepper controller as well. The Main ESP32 sets its stop flag, freezes the servo targets and forwards STOP over UART2. The stepper firmware halts both motors, keeps the drivers enabled and enters STOPPED. The server marks the arm as stopped and refuses further motion with 403 STOP_ACTIVE. RESUME clears the stop flag and sends CLEAR to the stepper controller; CLEAR is accepted only from STOPPED and keeps the current position. If the stop occurred during homing, the stepper controller returns to UNHOMED and the arm must be homed again before it can move.
