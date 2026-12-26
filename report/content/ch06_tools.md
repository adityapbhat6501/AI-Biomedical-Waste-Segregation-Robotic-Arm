# CHAPTER 6  TOOLS

## 6.1 Hardware

The prototype used two ESP32 DevKit V1 boards, one ESP32-C3 Mini, one PCA9685 sixteen-channel PWM board, two DRV8825 stepper drivers, two NEMA17 stepper motors, two MG996R-class servos, one MG90S-class servo, one mechanical limit switch, two analogue joystick modules, a camera, a 5 V power bank, a 12 V motor supply and two 100 microfarad capacitors. The Main ESP32 owns the host link, the ESP-NOW receiver and the servo channels. The Stepper ESP32 owns the two step/direction channels and the shared limit switch. The ESP32-C3 Mini owns the joysticks and the physical buttons.

The driver stage follows the DRV8825 data [23]. Each driver receives a step pulse, a direction level and a shared enable level. The enable pin is active low, so the firmware writes LOW to enable the coils and HIGH to release them. The PWM stage follows the PCA9685 data [24]: the board is addressed at 0x40, programmed for 50 Hz and driven with 12-bit duty values. The Main ESP32 maps an angle to a pulse width between 500 and 2500 microseconds, except for the gripper, which uses 600 to 2400, and then converts the pulse width to a tick count.

The remote link follows the ESP-NOW documentation [25]. The ESP32-C3 Mini sends a packed 19-byte structure to the broadcast address on Wi-Fi channel 1 every 40 milliseconds when a joystick moves, and every 400 milliseconds as a heartbeat when it does not. The Main ESP32 checks the protocol version and packet length and copies valid packets into a shared structure. The remote does not drive any actuator directly; it only sends axis deflections and button events.

TABLE: Hardware components used in the prototype
| Component | Quantity | Role | Key specification used in the design |
|---|---|---|---|
| ESP32 DevKit V1 | 2 | Main bridge and stepper controller | Dual-core MCU with Wi-Fi, Bluetooth and UART; 3.3 V logic |
| ESP32-C3 Mini | 1 | Physical remote | Wi-Fi/ESP-NOW; 12-bit ADC; 3.3 V logic |
| PCA9685 PWM board | 1 | Servo pulse generation | 16 channels, 12-bit resolution, I2C address 0x40, 50 Hz |
| DRV8825 driver | 2 | Stepper current control | Step/direction interface, 1/16 microstepping, external VMOT |
| NEMA17 stepper | 2 | Base yaw and shoulder pitch | 200 full steps per revolution; 3200 steps per revolution at 1/16 |
| MG996R-class servo | 2 | Elbow and wrist | Position command through PWM; 500-2500 microsecond range |
| MG90S-class servo | 1 | Gripper | Position command through PWM; 600-2400 microsecond range |
| Limit switch | 1 | Shared home reference | INPUT_PULLUP on GPIO 25; pressed reads LOW |
| Analogue joystick | 2 | Remote axes | Two potentiometers per module; ADC1 pins on the C3 |
| Camera | 1 | Vision input | Host-side capture at 480 x 360 in the tracker configuration |
| Power bank / USB | 1 | Logic supply | 5 V for the ESP32 boards |
| 12 V supply | 1 | Motor supply | DRV8825 VMOT |
| 100 microfarad capacitor | 2 | Supply decoupling | One at each DRV8825 VMOT input |

## 6.2 Software

The firmware was written in the Arduino framework for the ESP32. The Main sketch uses the Bluetooth Serial library for SPP, the ESP-NOW API for the remote, the Wire library for I2C and the Adafruit PWM Servo Driver library for the PCA9685. The Stepper sketch uses the AccelStepper library for normal motion and direct digital writes for the homing pulses. The ESP32-C3 sketch uses the ESP-NOW API and the Arduino ADC API. The Arduino core version is not recorded; the source covers both the 2.x and 3.x cores.

The host software is a Node.js application. The lock file resolves the declared dependency ranges to Express 4.22.3, ws 8.21.3, serialport 12.0.0 and cors 2.8.6. The package requires Node 18 or later; the verification runs used Node 24.15.0.

The vision and analysis tools are Python based. The verification environment used Python 3.10.0, OpenCV 4.13.0.92, NumPy 2.2.6, Pillow 12.2.0 and Matplotlib 3.10.8. The YOLO detector was trained with the Ultralytics YOLOv8 tooling using yolov8n weights, 100 epochs, an image size of 640 and a batch size of 4.

TABLE: Software tools and versions found in the workspace
| Tool | Version / identifier | Purpose |
|---|---|---|
| Arduino framework for ESP32 | Core branch for 2.x and 3.x present in source | Main, stepper and remote firmware |
| AccelStepper | Library used by the stepper sketch | Accelerated step generation |
| Adafruit PWM Servo Driver | Library used by the Main sketch | PCA9685 configuration and PWM writes |
| Bluetooth Serial | ESP32 Arduino library | Bluetooth SPP host link |
| ESP-NOW | ESP-IDF / Arduino API | Remote control link |
| Node.js | 24.15.0 used; package requires 18 or later | Server runtime |
| Express | 4.22.3 resolved | HTTP API |
| ws | 8.21.3 resolved | WebSocket updates |
| serialport | 12.0.0 resolved | Serial link to the Main ESP32 |
| cors | 2.8.6 resolved | Cross-origin requests |
| Python | 3.10.0 | Vision and analysis |
| OpenCV | 4.13.0.92 | Capture, HSV segmentation, contours |
| NumPy | 2.2.6 | Array and geometry operations |
| Pillow | 12.2.0 | Image metadata checks |
| Matplotlib | 3.10.8 | Result plots and report diagrams |
| Ultralytics YOLOv8 | yolov8n weights; requirements specify 8.2.0 or later | Cap detector training and inference |

## 6.3 How the tools served the problem

The Arduino ecosystem was chosen because it exposes the ESP32 peripherals directly and because the libraries for steppers, servos and Bluetooth are mature. AccelStepper removed the need to write a step scheduler, while the homing routine still used direct pulses so that the switch could be sampled between steps. The Adafruit library hid the PCA9685 register sequence but kept the angle-to-pulse conversion visible in the application code. Node.js handles many short HTTP requests and a persistent WebSocket without additional infrastructure, and Python was chosen for vision because OpenCV and the YOLO tooling are available there.
