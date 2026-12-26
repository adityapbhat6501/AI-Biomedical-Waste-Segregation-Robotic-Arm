# CHAPTER 13  APPLICATIONS, ADVANTAGES AND LIMITATIONS

## 13.1 Applications

The prototype is suitable for teaching and laboratory work: it exposes the complete path from a browser event to a motor pulse, and it lets students observe homing, state transitions, forward kinematics and serial protocols on real hardware. The arm can also be used for light pick-and-place demonstrations, colour sorting exercises and remote-handling experiments. Because the controller is a standard ESP32 and the server runs on a laptop, the same software can be reused with a larger frame or a different gripper.

The biomedical waste context is a demonstration context, not a clinical claim. The arm can move a small item to one of three colour-coded zones and can show how a detector output becomes a drop command, but it is not sterilised, not sealed and not rated for contaminated sharps. Any real deployment would need a different enclosure, a validated detection model, a regulated power system and a risk assessment.

## 13.2 Advantages

The advantages are a single operator link through one server and one Main ESP32; smoother base and shoulder motion from microstepping, current limiting and separate acceleration ramps; homing-gated safety enforced in the browser, the server and both controllers; a physical remote independent of the browser and host; modularity, since the stepper subsystem, the servo subsystem and the vision process can each be tested alone; and low cost from widely available modules instead of custom electronics.

## 13.3 Limitations

The main limitation is that the stepper axes are open loop: a missed step from an overload, a loose coupling or a driver fault is not detected until the next homing. The shared limit switch is a second limitation, because both joints must reach the switch together, so the home pose is constrained and the joints cannot be homed independently. The Bluetooth SPP link has limited range and shares the radio with Wi-Fi, and the ESP-NOW remote still depends on the 2.4 GHz environment. The power bank has a limited current budget, and the servo rail must remain separate. The payload is light, the reach is about 290 mm, and the arm is not rigid enough for high-accuracy work. The vision model was trained on five images of one class, so its metrics do not establish generalisation. Finally, the intermittent servo failure observed during assembly was not recorded in the workspace; until it is confirmed fixed it remains an open reliability item.
