# 3-Axis PCB CNC Milling & Plotting System + CNC Plotter Studio

**Engineer:** Eng. Seif Hussein Abd-Elmoaty Alshabory  
**Discipline:** Mechatronics Engineering — Embedded Systems for Automotive Industry  
**Repository:** [github.com/s-hussein10/cnc-pcb-plotter-studio](https://github.com/s-hussein10/cnc-pcb-plotter-studio)  
**Live Web Controller:** [s-hussein10.github.io/cnc-pcb-plotter-studio](https://s-hussein10.github.io/cnc-pcb-plotter-studio/)  
**Project Media & Reports:** `[Insert Google Drive Link]`

---

## 1. Executive Summary & Problem Statement

Rapid PCB prototyping in academic and embedded development labs typically relies on chemical etching (slow, messy, hazardous) or fragmented software pipelines requiring separate CAD, CAM, auto-leveling, and G-code sender desktop tools.

This project delivers a **complete end-to-end mechatronic system**:
1. A **3-axis desktop PCB CNC machine** driven by an **Arduino Uno (ATmega328P)** running **GRBL 1.1h** real-time motion control firmware and a **CNC Shield V3**.
2. A **conductive Z-Probe & Auto-Leveling subsystem** achieving sub-0.05 mm Z-axis surface compensation on warped FR4 copper-clad boards.
3. **CNC Plotter Studio** — a custom, zero-dependency, browser-based CAM & CNC control suite communicating directly over USB via the **Web Serial API**.

---

## 2. System Architecture

```mermaid
flowchart LR
    subgraph Host["Host PC — CNC Plotter Studio (Browser)"]
        UI["PCB Emerald UI (EN / AR)"]
        CAM["Vectorizer & CAM Engine\n(SVG / Marching Squares / Thinning / Hatch)"]
        AL["Bilinear Auto-Leveling\n(Height Map Z-Compensation)"]
        STR["GRBL Streamer\n(128-Byte RX Character-Counting)"]
        PREV["Interactive 2D Canvas\n(Toolpath Preview & Simulation)"]
        UI --> CAM --> AL --> STR
        AL --> PREV
    end

    subgraph MCU["Embedded Controller — Arduino Uno (ATmega328P)"]
        UART["UART Serial\n(115200 baud)"]
        PARSE["GRBL 1.1h G-Code Parser\n& Real-Time Commands"]
        PLAN["Look-Ahead Motion Planner\n(Trapezoidal Accel + Junctions)"]
        ISR["Timer1 Hardware ISR\n(Bresenham Step Generator)"]
        PRB["Probe Input (Pin A5 / SCL)\nG38.2 Surface Detection"]
        UART --> PARSE --> PLAN --> ISR
        PRB --> PARSE
    end

    subgraph HW["Power & Mechanics — CNC Shield V3"]
        DRV["A4988 / DRV8825\nStepper Drivers"]
        MOT["3× NEMA 17 Steppers\n(X, Y, Z Lead-Screws)"]
        TOOL["Spindle (M3) / Pen Holder\n+ Copper PCB Touch Clips"]
        DRV --> MOT
    end

    STR <-->|"Web Serial API (USB)"| UART
    ISR -->|"STEP / DIR / EN"| DRV
    TOOL -->|"Closed Circuit on Contact"| PRB
```

---

## 3. Mechanical & Hardware Engineering

### 3.1 Mechanical Frame & Kinematics
- **Structure:** Rigid aluminum-extrusion 3-axis Cartesian gantry (3018-class footprint) with linear hardened steel rods and linear bearings (`LM8UU`).
- **Transmission:** Trapezoidal lead screws (T8, 8 mm lead) with anti-backlash brass nuts for zero-play positioning across X, Y, and Z axes.
- **End-Effector:** Modular Z-carriage supporting both a **DC Spindle** (for copper isolation milling & drilling) and a **Permanent-Marker Pen Holder** (for resist plotting and fast calibration tests).

### 3.2 Electrical & Embedded Hardware
| Subsystem | Component | Role & Technical Notes |
|---|---|---|
| **Microcontroller** | Arduino Uno (`ATmega328P`, 16 MHz) | Executes deterministic GRBL 1.1h real-time motion control |
| **Interface Shield** | CNC Shield V3 | Routes STEP/DIR/EN, limit switches, spindle PWM, and probe pin |
| **Motor Drivers** | 3× `A4988` / `DRV8825` | Current-controlled bipolar stepper drivers with microstepping jumpers |
| **Actuators** | 3× `NEMA 17` Stepper Motors | 1.8°/step (200 steps/rev) providing high holding torque on X, Y, Z |
| **Z-Probe Circuit** | `A5 (SCL)` + `GND` Alligator Clips | Uses the conductive copper PCB as a precision switch for `G38.2` probing |

### 3.3 Calibration Math (`Steps/mm`)
Axis resolution is calibrated directly in GRBL EEPROM (`$100`, `$101`, `$102`) using:

$$\text{Steps/mm} = \frac{\text{Motor Steps/Rev} \times \text{Microstepping}}{\text{Lead Screw Pitch (mm/rev)}}$$

For example, with a 200-step NEMA 17, 1/16 microstepping, and an 8 mm lead screw:

$$\text{Steps/mm} = \frac{200 \times 16}{8} = 400\ \text{steps/mm} \quad (\text{Resolution} = 0.0025\ \text{mm/step})$$

Empirical fine-tuning is automated in the software's **Calibration Wizard**:

$$\text{New Steps/mm} = \text{Current Steps/mm} \times \frac{\text{Commanded Distance}}{\text{Measured Distance}}$$

---

## 4. Embedded Firmware Deep Dive — GRBL 1.1h

GRBL is a bare-metal C real-time CNC controller optimized for the 8-bit `ATmega328P` (32 KB Flash, 2 KB SRAM). Its execution pipeline consists of five tightly coupled stages:

1. **System Initialization (`main()`):**
   - Initializes UART (`115200` baud), loads machine geometry and limits from **EEPROM** (`settings_init()`), configures hardware timers (`stepper_init()`), sets up limit/probe/emergency I/O (`system_init()`), and enables global interrupts.
2. **Protocol Main Loop (`protocol_main_loop()`):**
   - Non-blocking serial reception into a line buffer while prioritizing **single-byte real-time commands** (`?` Status Report, `!` Feed Hold, `~` Cycle Start, `0x18` Soft Reset, `0x85` Jog Cancel) that bypass the G-code queue for instant safety response.
3. **G-Code Parser (`gc_execute_line()`):**
   - Validates modal groups, units (`G20`/`G21`), coordinate modes (`G90`/`G91`), work coordinate offsets (`G10 L20`), linear/arc motions (`G0`/`G1`/`G2`/`G3`), homing (`$H`), and straight probing (`G38.2`).
4. **Look-Ahead Motion Planner (`plan_buffer_line()`):**
   - Computes axis step deltas, enforces per-axis acceleration (`$120`–`$122`) and max feed rates (`$110`–`$112`), calculates **maximum junction speeds** across consecutive corners, and continuously recalculates trapezoidal velocity profiles in a ring buffer so the machine decelerates smoothly without losing steps.
5. **Hardware Timer1 ISR (`ISR_TIMER1_COMPA`):**
   - Runs at up to **30 kHz**, executing **Bresenham's line algorithm** to generate synchronized multi-axis `STEP` pulses, updating real-time machine position (`sys_position`), and triggering a secondary pulse-reset timer for clean falling edges.

---

## 5. Custom Control Software — CNC Plotter Studio

Built from scratch in **Vanilla JavaScript, HTML5 Canvas, and CSS3** with **zero external runtime dependencies**, designed to run either locally (`serve.bat` + Node.js) or directly from **GitHub Pages (HTTPS)**.

### 5.1 Architecture & Modules
- **`serial.js` (Web Serial Transport):** Async stream reader/writer over Chrome/Edge Web Serial API with clean disconnect/cable-unplug recovery.
- **`grbl.js` (GRBL 1.1h Protocol & Streamer):**
  - Implements GRBL's **Character-Counting Streaming Protocol** (tracking the 128-byte RX buffer in-flight) for stutter-free high-density toolpaths.
  - Polls real-time status (`?`) every `150 ms` to update live Work Coordinates (`WPos`), machine state (`Idle`, `Run`, `Jog`, `Hold`, `Alarm`), and live probe pin state (`Pn:P`).
  - Decodes all 37 GRBL `error:N` and 9 `ALARM:N` codes, reads/writes EEPROM settings (`$$`), and provides async `probeZ()` and `sendCommand()` primitives.
- **`svgparse.js` (Vector Parser):** Flattens SVG `<path>`, `<rect>`, `<circle>`, `<ellipse>`, `<polygon>`, `<polyline>`, and `<line>` elements along with nested CSS/SVG transform matrices (`CTM`) into accurate polylines.
- **`tracer.js` (Raster-to-Vector Engine):**
  - **Shape Contours:** Binary thresholding + **Marching Squares** contour extraction.
  - **Centerline Mode:** **Zhang-Suen morphological thinning** + skeleton graph tracing for single-stroke sketches.
  - **Dark Hatching:** Even-odd scan-line polygon filling with zig-zag chain linking to minimize pen lifts.
- **`geom.js` (Geometry & Toolpath Optimizer):**
  - Iterative **Ramer–Douglas–Peucker** simplification & moving-average smoothing.
  - **Greedy Nearest-Neighbor Path Optimization** (with open-path reversal and closed-loop vertex rotation) + touching-path merging to minimize non-cutting travel time.
- **`gcode.js` (CAM Generator, Parser & Auto-Leveling):**
  - Generates GRBL 1.1h G-code supporting **Z-Stepper**, **Servo (`M3 S`)**, and **Spindle Engraving (`M3`/`M5`)**, plus **Mirror-X** (for bottom PCB copper layers) and multi-pass cutting.
  - Parses external `.gcode` / `.nc` files (e.g., from **FlatCAM**) for preview, height-map leveling, and streaming.
  - **Bilinear Height-Map Compensation (`applyHeightMap`):** Subdivides cutting segments (`≤ 2 mm`) and interpolates the probed Z surface offset across the board:
    $$z(u,v) = (1-u)(1-v)z_{00} + u(1-v)z_{10} + (1-u)v\,z_{01} + uv\,z_{11}$$
- **`preview.js` (2D Interactive Canvas & Simulator):** Hardware-scaled (`DPR`) pan/zoom canvas showing grid, bed bounds, pen-width rendering, travel moves, completed vs. remaining paths, live pen crosshair, area framing, and offline dry-run simulation.
- **`i18n.js` & `style.css`:** Full **English / Arabic (RTL)** localization and custom **PCB Emerald** dark theme (`#090C0B`, `#121816`, `#00DC82`, `#FACC15`, `#FF3B5C`).

---

## 6. Z-Probe & PCB Auto-Leveling Subsystem

Copper-clad FR4 boards have a copper thickness of only **35 µm (0.035 mm)**, while typical board bow/warp is **0.1–0.3 mm**. Without surface compensation, one side of the PCB is cut too deep while the other isn't cut at all.

- **Hardware:** `GND` clip attached to the engraving bit; `A5 (SCL)` clip attached to the isolated copper surface.
- **Live Diagnostics:** The UI displays real-time `Pn:P` state (`OPEN` vs. `TRIGGERED`) so the operator verifies electrical continuity before motion.
- **Single-Point Auto Z-Zero:** Executes `G38.2 G91 Z-<depth> F<feed>`, zeroes `Z` (`G10 L20 P1 Z<plate>`), and retracts safely.
- **Grid Height Map:** Snakes across an $N \times M$ grid over the exact drawing bounding box, visualizes board flatness as a color-coded **Heatmap** (`Min / Max / Δ mm`), and warps the G-code Z-coordinates automatically.

---

## 7. End-to-End Operational Workflow

1. **Connect:** Open CNC Plotter Studio (via `serve.bat` or GitHub Pages) and connect to Arduino Uno (`115200` baud).
2. **Import & Process:** Drop a PCB layout (`.svg`, `.png`, or FlatCAM `.gcode`), set target dimensions (`mm`), Mirror-X (if bottom layer), and feed rates.
3. **Origin & Frame:** Jog to the board corner, click **Zero X Y Only**, and run **Frame** to verify physical clearance on the copper board.
4. **Probe & Auto-Level:** Attach `GND`/`A5` clips, verify `Pn:P`, run **Auto Z-Probe** and **Scan Height Map**, then **remove clips**.
5. **Execute & Monitor:** Enable spindle (if milling) and click **Start Job** — monitor live DRO, progress bar, ETA, and real-time toolpath completion, with instant `Pause`, `Resume`, and `E-STOP`.

---

## 8. Engineering Skills Demonstrated (Automotive & Embedded Focus)

- **Real-Time Embedded Control:** Understanding of deterministic Timer ISRs, ring buffers, motion planning, and priority real-time interrupts on resource-constrained MCUs (`ATmega328P`).
- **Communication Protocols & Diagnostics:** Asynchronous UART serial framing, character-counting flow control, status telemetry parsing, and fault/alarm handling (`error:N`, `ALARM:N`, `E-STOP`).
- **Mechatronics Integration:** Stepper motor drive sizing, microstepping kinematics, mechanical calibration, and conductive sensor interfacing.
- **Algorithmic & Software Engineering:** Computational geometry (Marching Squares, Zhang-Suen thinning, RDP, bilinear interpolation, TSP heuristic), modular zero-dependency frontend architecture, and clean UI/UX.
