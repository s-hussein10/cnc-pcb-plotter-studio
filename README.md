# CNC Plotter Studio — PCB CNC & GRBL 1.1h Controller

A standalone, zero-dependency web application for converting images, SVG files, and G-code into precision PCB plotting & CNC engraving toolpaths, and streaming them directly to an **Arduino Uno + GRBL 1.1h + CNC Shield** via the **Web Serial API**.

> **Author:** Eng. Seif Hussein Abd-Elmoaty Alshabory  
> **Field:** Mechatronics Engineering — Embedded Systems for Automotive Industry  
> **Theme:** PCB Emerald (`#090C0B` / `#00DC82` / `#FACC15` / `#FF3B5C`)

---

## Features

- **Direct USB Connection (Web Serial API):** Connects straight to Arduino Uno running GRBL 1.1h (`115200` baud) from Chrome or Edge — no drivers, no Electron, no Python needed.
- **Character-Counting G-Code Streamer:** Uses GRBL's 128-byte RX buffer protocol for smooth, stutter-free motion, with real-time `Feed Hold (!)`, `Cycle Start (~)`, `Jog Cancel (0x85)`, and `E-STOP (Ctrl-X)`.
- **Manual Jog & Calibration:**
  - Continuous hold jogging and fixed-step jogging (`0.1` to `50 mm`) + keyboard shortcuts (`← → ↑ ↓`, `PgUp/PgDn`).
  - Live DRO (`X / Y / Z`) work coordinates and GRBL state badge (`Idle`, `Run`, `Jog`, `Hold`, `Alarm`).
  - **Pen Height Calibration:** Supports both **Z-Axis Stepper** (`G0/G1 Z`) and **Servo** (`M3 S`), plus optional **Spindle ON (`M3`)** mode for PCB copper engraving.
  - **Auto Z-Probe & PCB Auto-Leveling (Height Map):** Live `A5 (SCL)` probe status indicator (`Pn:P`), one-click `G38.2` Auto Z-Zero with configurable touch-plate thickness, and multi-point grid Height Map scanning with bilinear Z interpolation applied directly to G-code.
  - **Steps/mm Wizard:** Reads/writes GRBL EEPROM settings (`$$`, `$100–$122`, `$3` direction invert) and calculates exact `steps/mm` from measured travel.
- **Built-In Vectorizer & CAM Engine:**
  - **1-Layer & 2-Layer (Double-Sided) PCB Modes:** Built-in interactive step-by-step workflow guide, separate Top/Bottom layer slots with automatic Mirror-X/Y flipping, and automatic **Alignment Holes Peck-Drilling G-Code Generator** with live pin coordinates shown on the 2D preview.
  - **4-Stage PCB Pipeline, Presets & Multi-File Auto-Sequence:** Drop all PCB files at once (`.nc`, `.gcode`, `.drl`) and the app automatically classifies & sorts them into the exact production sequence (`Alignment Holes → Top Copper → Bottom Copper → Solder Mask → Drilling → Cutout`), auto-advancing safely between stages with per-step operator reminders.
  - **Excellon Drill Parser (`.drl` / `.xln`) & `M6` Tool-Change Assistant:** Imports KiCad/EasyEDA drill files directly into nearest-neighbor peck-drilling G-code and automatically pauses on `M6` tool changes with an interactive dialog to swap bits and re-run **Auto Z-Probe**.
  - Imports `.svg`, `.png`, `.jpg`, `.webp`, `.drl` / `.xln`, and pre-generated `.gcode` / `.nc` files (e.g., from FlatCAM).
  - Trace modes: **SVG Vector Paths**, **Shape Contours (Marching Squares)**, **Centerline (Zhang-Suen Thinning)**, and **Dark Hatching Fill**.
  - Nearest-neighbor path optimization, path joining, Y-flip, **Mirror X (for PCB bottom layer)**, multi-pass support, and SVG / G-code export.
- **Interactive 2D Preview & Simulation:** Zoom/pan canvas with bed outline, travel paths, live pen cursor, area **Framing**, and offline dry-run simulation.
- **Bilingual UI:** Instant toggle between **English** and **Arabic (RTL)**.

---

## Quick Start

### Option 1: Local (Windows)
1. Connect your **Arduino Uno (GRBL 1.1h + CNC Shield)** via USB.
2. Double-click `serve.bat` (starts a lightweight local server on `http://127.0.0.1:8787` and opens your browser).
3. Use **Google Chrome** or **Microsoft Edge**, click **Connect**, and select the Arduino COM port.

### Option 2: GitHub Pages (No Local Server Needed)
Enable **GitHub Pages** on this repository (`Settings → Pages → Branch: main / root`). Because GitHub Pages serves over `HTTPS`, the Web Serial API works directly from the live URL.

---

## Hardware Setup (Arduino Uno + CNC Shield V3)

| Component | Configuration |
|---|---|
| Controller | Arduino Uno (ATmega328P) flashed with **GRBL 1.1h** |
| Shield | CNC Shield V3 with A4988 / DRV8825 stepper drivers |
| Baud Rate | `115200` |
| Z Axis | Lead-screw stepper (`Z+` Pen Up / `Z-` Pen Down) or GRBL-Servo on `SpnEn` |

---

## Project Structure

```text
CNC Plotter Studio/
├── index.html        # Main application UI
├── serve.bat         # Windows one-click launcher
├── server.js         # Zero-dependency Node.js static server
├── LICENSE           # Copyright & proprietary license
├── css/
│   └── style.css     # PCB Emerald dark theme
└── js/
    ├── app.js        # UI controller & state persistence
    ├── serial.js     # Web Serial transport layer
    ├── grbl.js       # GRBL 1.1h protocol & streamer
    ├── geom.js       # Simplification, smoothing, hatching, optimization
    ├── svgparse.js   # SVG geometry & transform flattener
    ├── tracer.js     # Raster binarization, contours & thinning
    ├── gcode.js      # G-code generator, parser & SVG exporter
    ├── preview.js    # Interactive 2D toolpath canvas & simulator
    └── i18n.js       # English / Arabic localization
```

---

## License

Copyright (c) 2026 **Eng. Seif Hussein Abd-Elmoaty Alshabory**. All Rights Reserved.  
See [LICENSE](LICENSE) for details.
