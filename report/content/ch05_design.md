# CHAPTER 5  DESIGN CONCEPTS

## 5.1 Actuator selection

The arm was divided into two actuator groups according to the load each joint carries. The base yaw and the shoulder pitch carry the full mass of the arm and must hold a pose while the distal joints move. A NEMA17 stepper with a DRV8825 driver was selected for both. The motor has 200 full steps per revolution; at 1/16 microstepping the controller issues 3200 pulses per revolution, or 8.889 steps per degree at the gear ratio of one used in the firmware. The driver limits the coil current and accepts a step and a direction signal, so the controller does not synthesise the coil waveforms. The stepper also provides holding torque when it is energised and stationary, which removed the heat and droop observed with the servo-only base.

The elbow, wrist and gripper carry lighter loads and need compact packages. Three hobby servos were retained: two MG996R-class servos for the elbow and wrist and one MG90S-class servo for the gripper, driven by a PCA9685 board at 50 Hz with a 12-bit duty setting. The PCA9685 generates the pulses independently of the ESP32, so the Main ESP32 only writes angle values over I2C. The firmware limits are 10 to 160 degrees for the elbow, 10 to 170 for the wrist and 20 to 100 for the gripper, with a narrower pulse range of 600 to 2400 microseconds for the gripper. The home pose is 90 degrees for the base and shoulder, 155 for the elbow, 165 for the wrist and 58 for the gripper.

## 5.2 Master-bridge architecture

The Main ESP32 is the only controller connected to the host. It accepts commands from Bluetooth SPP, from the USB serial port and from the ESP-NOW remote, and it owns the three servo channels. It does not generate step pulses. Base and shoulder commands are converted into short UART2 lines for the Stepper ESP32. The two controllers are wired cross-over: Main TX2 on GPIO 17 to Stepper RX2 on GPIO 16, and Stepper TX2 on GPIO 17 to Main RX2 on GPIO 16, with a common ground. Both UARTs run at 115200 baud, 8N1.

The bridge has three responsibilities. It translates channel-based host commands into joint-based stepper commands, it mirrors the stepper state so that the host and the dashboard can see it, and it refuses base and shoulder motion unless the stepper link reports READY or MOVING. The mirror is updated from status and event lines: ST,<STATE>,<base>,<shoulder> for telemetry, EVT,ARRIVED,<base>,<shoulder> on arrival, EVT,HOMED,<base>,<shoulder> after homing and EVT,FAULT,<code> on a fault. The Main ESP32 also sends a PING every second and declares the link offline if no line arrives for three seconds.

## 5.3 Line-based ASCII protocol

Every command is a single line terminated by a newline and is case-insensitive. The host-to-Main grammar includes PING, STATUS, SET,<channel>,<angle>, SETIMM, SETBLK, HOME, STOP, RESUME, MODE,<mode>, PICK and the DROP commands. The Main-to-Stepper grammar includes HOME, HOME,CW, HOME,CCW, M,<base>,<shoulder>, B,<angle>, S,<angle>, STEPS,<baseSteps>,<shoulderSteps>, SPEED,<value>, STOP, CLEAR, STATUS and PING. The Stepper-to-Main grammar includes OK, ERR,<reason>, ST,<state>,<base>,<shoulder>, EVT,BOOT, EVT,HOMING,<phase>, EVT,HOMED,<base>,<shoulder>, EVT,ARRIVED,<base>,<shoulder> and EVT,FAULT,<code>.

The format was chosen for observability: a serial monitor reads the conversation without a decoder, a malformed line produces an explicit error, and a newline terminates a command even if a byte is lost. The parser trims whitespace, converts to upper case and rejects unknown tokens. The stepper parser validates both angles against -180 to 270 degrees and rejects motion in UNHOMED, STOPPED, HOMING and FAULT with distinct error strings.

## 5.4 Stepper state machine

The stepper firmware has six states: UNHOMED, HOMING, READY, MOVING, STOPPED and FAULT. After reset the controller is UNHOMED and emits EVT,BOOT followed by INFO,READY_TO_HOME. A HOME command moves it to HOMING; a successful sequence moves it to READY. A motion command moves it to MOVING if there is a non-zero distance to travel, and an arrival event returns it to READY. STOP is accepted in any state, halts both motors with the current position preserved and moves to STOPPED. CLEAR is accepted only from STOPPED and returns to READY without changing the position. A homing timeout or a link loss during motion moves the controller to FAULT with a code such as HOME_TIMEOUT_CW, HOME_TIMEOUT_CCW or LINK_LOST. The state machine is shown in Fig. [[FIGREF:fig_state_machine]].

[[FIG:fig_state_machine]]

The design separates "stopped" from "faulted" because the recovery actions differ. A stop is an operator decision and can be cleared without re-homing. A fault means that the controller can no longer trust its position, so the only safe recovery is to home again. The Main ESP32 and the server mirror this distinction, and the dashboard presents STOP and CLEAR as separate actions.

## 5.5 Angle abstraction and open-loop position

The host and dashboard work in degrees because degrees are what the kinematic model and the operator understand. The stepper firmware converts degrees to steps with Eq. (1), where the number of full steps is 200, the microstep factor is 16, the gear ratio is one and a full turn is 360 degrees.

[[EQ:steps per degree = (200 × 16 × gear ratio) / 360]]

The target step count follows from the difference between the commanded angle and the home angle, as in Eq. (2), and the reported angle is obtained by the inverse relation. The sign term allows the motor mounting direction to be reversed without changing the host software.

[[EQ:target steps = round((θ − θhome) × steps per degree × sign)]]

The dashboard uses the same angles for a planar forward-kinematics model. With link lengths L1 = 150 mm from shoulder to elbow and L2 = 140 mm from elbow to tool, and with the elbow deflection measured from the straight pose, the reach and height are given by Eq. (3). The horizontal coordinates follow from the base yaw.

[[EQ:r = L1 cos θ2 + L2 cos(θ2 + θ3 − 90°); z = L1 sin θ2 + L2 sin(θ2 + θ3 − 90°); x = r cos θ1; y = r sin θ1]]

[[FIG:fig_arm_geometry]]

Because the controller has no encoder, the step count is an open-loop estimate. The design compensates with three measures: current-limited drivers, acceleration ramps and a homing routine that re-establishes the origin after every power-up or fault.

## 5.6 Microstepping, acceleration and non-blocking motion

The DRV8825 drivers are configured for 1/16 microstepping. This gives 3200 steps per revolution, fine enough for smooth visual motion and for the resolution of the forward-kinematics display. The firmware sets a default maximum speed of 800 steps per second, with a permitted range of 100 to 3000. Acceleration is set separately: 500 steps per second squared for the base and 1200 for the shoulder. The base is directly mounted and carries more inertia, so it accelerates more gently; the shoulder has a lighter effective load and can follow a steeper ramp.

Motion is generated by the AccelStepper library, which computes the next step time from the current speed and acceleration. The main loop calls run() on both steppers on every pass, so motion continues while the parser services new commands. The controller does not use a blocking delay during normal motion. During homing, by contrast, the firmware deliberately uses raw pulses with a fixed 3000 microsecond interval because the search must be slow and the switch must be sampled between steps.

## 5.7 Layered safety

Safety is implemented at four layers. The browser disables sliders unless the arm is connected, not stopped, in manual mode and, for the stepper axes, in READY or MOVING. The server repeats the check and returns a specific code such as STEPPER_NOT_HOMED, STOP_ACTIVE or REMOTE_ACTIVE. The Main ESP32 refuses base and shoulder commands with ERROR,STEPPER_OFFLINE, ERROR,STEPPER_NOT_HOMED, ERROR,STEPPER_BUSY, ERROR,STOP_ACTIVE, ERROR,STEPPER_FAULT or ERROR,ANGLE_LIMIT. The Stepper ESP32 refuses motion outside READY and MOVING, and a watchdog faults the controller if the link disappears during motion.

The emergency stop is deliberately simple. The host sends STOP to the Main ESP32; the Main ESP32 stops the servo targets and forwards STOP to the Stepper ESP32; the stepper firmware halts both motors, keeps the drivers enabled and enters STOPPED. The server also sends a direct STOP to the stepper path when a separate port is open. RESUME on the Main side clears the stop flag and sends CLEAR to the stepper controller, which is accepted only from STOPPED. A stop therefore cannot be cleared accidentally by a motion command.

## 5.8 Power isolation and grounding

The prototype uses three power domains. The ESP32 boards are powered from USB or a 5 V power bank. The servos use a separate 5 V rail that feeds the PCA9685 V+ terminal, so servo current does not pass through the ESP32 regulator. The stepper drivers are powered from a 12 V supply at VMOT, with a 100 microfarad capacitor at each driver to absorb the current pulses. All grounds are tied together at one point. The PCA9685 logic supply is kept separate from the servo rail, and the I2C lines are connected only after both boards are powered. This arrangement follows the driver and PWM board recommendations [23], [24] and prevents the brown-out resets observed when the servos shared the ESP32 supply.
