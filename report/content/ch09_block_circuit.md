# CHAPTER 9  BLOCK DIAGRAM AND CIRCUIT DIAGRAM

## 9.1 Block diagram

The block diagram in Fig. [[FIGREF:fig_system_arch]] shows six blocks. The operator block is a browser on a laptop, reaching the Node.js server over HTTP for commands and over a WebSocket for status. The server is the only block that opens a serial port. The Main ESP32 is the single link between the server and the arm; it also receives ESP-NOW packets from the C3 remote and drives the PCA9685 over I2C. The Stepper ESP32 owns the two DRV8825 drivers and the shared limit switch. The actuator block contains the two NEMA17 motors and the three servos, and the vision block is a host process that reads a camera and writes JSON to the server.

Each block has one clear responsibility: the browser handles presentation and throttling; the server handles validation, rate limiting, logging and the mode state; the Main ESP32 handles command routing, the servo pulse path and the stepper mirror; the Stepper ESP32 handles step timing, homing and fault detection; the drivers handle current limiting and microstepping; and the PCA9685 holds the servo pulses.

## 9.2 Circuit and wiring

The wiring diagram is shown in Fig. [[FIGREF:fig_wiring]]. The two ESP32 boards are connected by a cross-over UART at 115200 baud, 8N1, with a common ground alongside the two signal wires; Table 5 lists the pins. The cross-over is necessary because RX2 and TX2 are named from each board's own point of view.

The PCA9685 is connected to the Main ESP32 over I2C. The firmware probes address 0x40 with SDA on GPIO 22 and SCL on GPIO 21, then retries with the two pins swapped; if neither order finds the board it scans addresses 1 to 126 and reports any device that responds. The board is powered from the 5 V logic rail at VCC and from the separate servo rail at V+, with the grounds joined. The servo channels are 2 for the elbow, 3 for the wrist and 4 for the gripper.

Each DRV8825 receives STEP, DIR and EN from the Stepper ESP32. The base driver uses STEP on GPIO 21 and DIR on GPIO 18; the shoulder driver uses STEP on GPIO 26 and DIR on GPIO 27. The enable line is shared on GPIO 23 and is active low. The VMOT terminals are connected to the 12 V supply, with a 100 microfarad capacitor across VMOT and ground at each driver. The motor coils are connected to A1, A2, B1 and B2 in the pairs specified for the motor. The shared limit switch is connected between GPIO 25 and ground; the pin uses INPUT_PULLUP, so pressed reads LOW and released reads HIGH.

[[FIG:fig_wiring]]

## 9.3 Power tree

The power tree is shown in Fig. [[FIGREF:fig_power]]. The 12 V supply feeds only the two DRV8825 VMOT inputs. The 5 V servo supply feeds only the PCA9685 V+ rail. The ESP32 boards are fed from USB or a 5 V power bank, and the PCA9685 VCC is fed from the 5 V logic rail, not from the servo rail. All three domains share a common ground at one point. The separation prevents servo inrush current from pulling down the ESP32 supply and prevents stepper current pulses from coupling into the logic ground.

[[FIG:fig_power]]

The 100 microfarad capacitors at the drivers are not optional. A stepper driver draws current in short pulses, and a long supply lead has enough inductance to produce a voltage dip at each pulse; the capacitor supplies the pulse locally. The same reasoning applies to the servo rail, where a large capacitor near the PCA9685 reduces the dip when several servos start together.

## 9.4 Pin map

TABLE: Pin assignments used by the firmware
| Controller | Signal | GPIO / channel | Notes |
|---|---|---|---|
| Main ESP32 | UART2 RX2 | 16 | From Stepper TX2 |
| Main ESP32 | UART2 TX2 | 17 | To Stepper RX2 |
| Main ESP32 | I2C SDA (first attempt) | 22 | Probed at 0x40 |
| Main ESP32 | I2C SCL (first attempt) | 21 | Probed at 0x40 |
| Main ESP32 | I2C SDA (fallback) | 21 | Used if the first probe fails |
| Main ESP32 | I2C SCL (fallback) | 22 | Used if the first probe fails |
| Main ESP32 | PCA9685 channel 2 | 2 | Elbow servo |
| Main ESP32 | PCA9685 channel 3 | 3 | Wrist servo |
| Main ESP32 | PCA9685 channel 4 | 4 | Gripper servo |
| Stepper ESP32 | Base STEP | 21 | DRV8825 step input |
| Stepper ESP32 | Base DIR | 18 | DRV8825 direction input |
| Stepper ESP32 | Shoulder STEP | 26 | DRV8825 step input |
| Stepper ESP32 | Shoulder DIR | 27 | DRV8825 direction input |
| Stepper ESP32 | Driver enable | 23 | Shared, active low |
| Stepper ESP32 | Limit switch | 25 | INPUT_PULLUP, pressed = LOW |
| Stepper ESP32 | UART2 RX2 | 16 | From Main TX2 |
| Stepper ESP32 | UART2 TX2 | 17 | To Main RX2 |
| ESP32-C3 | Joystick 1 X (base) | 0 | ADC1 channel 0 |
| ESP32-C3 | Joystick 1 Y (shoulder) | 1 | ADC1 channel 1 |
| ESP32-C3 | Joystick 2 X (wrist) | 2 | ADC1 channel 2 |
| ESP32-C3 | Joystick 2 Y (elbow) | 3 | ADC1 channel 3 |
| ESP32-C3 | Gripper open | 21 | Active low; buttons disabled in firmware |
| ESP32-C3 | Gripper close | 20 | Active low; buttons disabled in firmware |
| ESP32-C3 | Home | 10 | Active low; buttons disabled in firmware |
| ESP32-C3 | Stop | 9 | Active low; buttons disabled in firmware |
| ESP32-C3 | Mode | 4 | Declared but not read |

## 9.5 Command and event summary

TABLE: Principal command and event strings
| Direction | String | Meaning |
|---|---|---|
| Host to Main | PING | Liveness check; reply PONG |
| Host to Main | STATUS | Return five cached joint angles |
| Host to Main | SET,<ch>,<angle> | Non-blocking joint move |
| Host to Main | SETIMM,<ch>,<angle> | Immediate joint move |
| Host to Main | SETBLK,<ch>,<angle> | Blocking joint move |
| Host to Main | MODE,<mode> | MANUAL, AUTONOMOUS or REMOTE |
| Host to Main | STOP / RESUME | Stop or clear the stop |
| Host to Main | STP,<sub> | Forward <sub> to the stepper controller |
| Main to Stepper | HOME / HOME,CW / HOME,CCW | Start shared-switch homing |
| Main to Stepper | M,<base>,<shoulder> | Move both stepper joints in degrees |
| Main to Stepper | B,<angle> / S,<angle> | Move one stepper joint in degrees |
| Main to Stepper | STEPS,<base>,<shoulder> | Move by step counts (debug) |
| Main to Stepper | SPEED,<value> | Set maximum speed, 100-3000 steps/s |
| Main to Stepper | STOP / CLEAR | Halt, or leave STOPPED |
| Stepper to Main | ST,<state>,<base>,<shoulder> | State and angle telemetry |
| Stepper to Main | EVT,HOMING,<phase> | Homing phase notification |
| Stepper to Main | EVT,HOMED,<base>,<shoulder> | Homing complete |
| Stepper to Main | EVT,ARRIVED,<base>,<shoulder> | Motion complete |
| Stepper to Main | EVT,FAULT,<code> | Fault with code |
