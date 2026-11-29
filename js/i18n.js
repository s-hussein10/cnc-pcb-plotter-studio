/* CNC Plotter Studio — translations (English / Arabic) */
window.CPS = window.CPS || {};

CPS.i18n = (function () {
  const dict = {
    en: {
      langLabel: 'عربي',
      connect: 'Connect', disconnect: 'Disconnect', unlock: 'Unlock ($X)', returnZero: 'Return Zero', estop: 'E-STOP',
      noSerial: 'Your browser does not support Web Serial. Please use Google Chrome or Microsoft Edge (desktop). If you opened the file directly and it still fails, run serve.bat.',
      jogTitle: 'Manual Jog Control', jogCont: 'Continuous (Hold)', jogStep: 'Fixed Step (mm)',
      bed: 'Bed', gantry: 'Gantry', ready: 'Ready', moving: 'Moving…',
      penUp: 'Pen Up', penDown: 'Pen Down', xySpeed: 'X/Y Speed (mm/min)', zSpeed: 'Z Speed (mm/min)',
      zeroAll: 'Zero All (X0 Y0 Z0)', zeroXY: 'Zero X Y Only', zeroZ: 'Zero Z Only', home: 'Home ($H)',
      jogHint: 'Keyboard: ← → ↑ ↓ = X/Y, PgUp / PgDn = Z',
      calibTitle: 'Calibration & Setup', liveZ: 'Live Z',
      tabPen: 'Pen Height (Z)', tabAxes: 'Axis Steps/mm', tabMachine: 'Machine', tabProbe: 'Z-Probe',
      probeState: 'Probe Pin (A5)', probeOpen: 'OPEN', probeTriggered: 'TRIGGERED (Pn:P)',
      probeSingleTitle: 'Auto Z-Zero Probe (G38.2)', probeDepth: 'Max Depth (mm)', probeFeed: 'Feed (mm/min)',
      probePlate: 'Plate Thick (mm)', probeRetract: 'Retract (mm)',
      runProbe: 'Run Auto Z-Probe', probing: 'Probing Z…',
      probeOk: 'Z-Probe done! Z zeroed at surface (raw Z={z} mm).',
      probeFail: 'Probe failed: {e}',
      hmapTitle: 'PCB Auto-Leveling (Height Map)', gridX: 'Grid X', gridY: 'Grid Y',
      scanMap: 'Scan Height Map', clearMap: 'Clear Map',
      applyHmap: 'Apply Height Map to G-Code',
      hmapHint: 'Connect GND → Bit and A5 (SCL) → Copper PCB. Remove clips before turning ON the spindle!',
      hmapScanning: 'Scanning point {a} / {b}…',
      hmapDone: 'Height Map ready ({n} pts) · Min {min} / Max {max} / Δ {d} mm',
      hmapNone: 'No Height Map scanned yet.',
      hmapCleared: 'Height Map cleared.',
      confirmProbe: 'Start Auto Z-Probe (G38.2)?\n\nMake sure:\n• GND clip is on the bit\n• A5 (SCL) clip is on the copper PCB / touch plate\n• Spindle is OFF',
      confirmHmap: 'Scan {n} points ({gx}×{gy}) across the drawing area?\n\nMake sure:\n• X0 Y0 is set at the board corner\n• Probe clips are attached (GND → Bit, A5 → PCB)\n• Spindle is OFF',
      penMode: 'Pen Lift Method', penModeZ: 'Z Axis Stepper (G0 Z)', penModeServo: 'Servo (M3 S / GRBL-Servo)',
      capture: 'Capture', save: 'Save', test: 'Test', servoUp: 'Up (S)', servoDown: 'Down (S)', servoDelay: 'Delay (ms)',
      testUp: 'Test Up', testDown: 'Test Down',
      penHint: 'Jog Z down until the pen just touches the board → Capture "Pen Down". Raise 1–2 mm → Capture "Pen Up". Then Save.',
      stepsmm: 'Steps/mm', maxRate: 'Max rate', accel: 'Accel', invert: 'Invert',
      readSettings: 'Read from GRBL ($$)', writeSettings: 'Write to GRBL',
      calcTitle: 'Steps/mm Calibration Wizard', axis: 'Axis', commanded: 'Commanded (mm)', measured: 'Measured (mm)',
      calMove: '1) Move commanded distance', calApply: '2) Apply new steps/mm',
      calHint: 'Formula: steps/mm = (motor steps × microsteps) ÷ screw lead. e.g. 200 × 16 ÷ 8 mm = 400',
      calResult: 'Current: {cur} → New: {nw} steps/mm',
      bedW: 'Bed Width X (mm)', bedH: 'Bed Height Y (mm)', travelFeed: 'Travel Speed (mm/min)', plungeFeed: 'Pen Z Speed (mm/min)',
      penWidth: 'Pen Tip Width (mm)', spindleS: 'Spindle Speed (S)',
      spindleOn: 'Turn spindle ON during job (M3) — for engraving instead of pen',
      returnHomeOpt: 'Return to X0 Y0 when job finishes',
      console: 'Console', showStatus: 'Status', clear: 'Clear', consolePh: 'G-code or $ command…', send: 'Send',
      wsTitle: 'Drawing Workspace & Live Preview', dlSvg: 'Download SVG', dlGcode: 'Download G-Code',
      mode1L: '1-Layer PCB', mode2L: '2-Layer PCB (Double-Sided)', guideToggle: 'Workflow Guide',
      sidePins: '1. Alignment Holes', sideTop: '2. Top Layer', sideBottom: '3. Bottom Layer (Mirrored)',
      flipAxis: 'Flip Axis', flipAxisX: 'Left ↔ Right (Mirror X)', flipAxisY: 'Top ↕ Bottom (Mirror Y)',
      pinMargin: 'Pin Margin (mm)', pinDepth: 'Hole Depth (mm)', pinPeck: 'Peck Step (mm)', pinFeed: 'Drill Feed (mm/min)',
      genPins: 'Generate Pins G-Code',
      pinsReady: 'Alignment Holes G-Code ready (2 symmetric holes).',
      needBoardForPins: 'Load the Top Layer file first so the app knows the board dimensions.',
      switchedTop: 'Switched to Top Layer (Normal orientation).',
      switchedBottom: 'Switched to Bottom Layer (Auto-Mirrored for flip). Drop Bottom file if different from Top.',
      guide1Title: '1-Layer PCB — Step-by-Step Workflow',
      guide1Steps: [
        'Mount the single-sided copper PCB flat on the bed (insulated from aluminum bed with double-sided tape).',
        'Load your Top/Bottom file (.svg, .png, or FlatCAM .gcode) and set Target Width, Feed Rate, and Mirror X if needed.',
        'Jog to the bottom-left corner of the board → click Zero X Y Only → click Frame to verify clearance.',
        'Go to Z-Probe tab: attach GND → Bit and A5 (SCL) → Copper PCB → run Auto Z-Probe + Scan Height Map.',
        'Remove both probe clips! Turn on Spindle (M3) if milling, then click Start Job.'
      ],
      guide2Title: '2-Layer PCB (Double-Sided) — Step-by-Step Workflow',
      guide2Steps: [
        'Mount an MDF spoilboard under the double-sided PCB. Set Offset X ≥ Pin Margin (e.g. 8 mm) so both pins stay inside X > 0.',
        'Load your Top Layer file, jog to the board origin, and click Zero X Y Only — NEVER change X0 Y0 until both sides are finished!',
        'Step 1 (Alignment Holes): Click "Generate Pins G-Code", install a 3.175 mm drill bit, and run it to drill both holes through the PCB + MDF spoilboard.',
        'Step 2 (Top Layer): Switch to "2. Top Layer", run Auto Z-Probe + Scan Height Map, remove clips, and run Start Job.',
        'Flip the PCB: Insert two 3.175 mm alignment pins (old bit shanks) into the MDF holes, flip the PCB along the chosen Flip Axis onto the pins, and tape it down.',
        'Step 3 (Bottom Layer): Switch to "3. Bottom Layer" (auto-mirrored), drop the Bottom file, run a fresh Auto Z-Probe + Scan Height Map, remove clips, and run Start Job. Connect Vias with wire or copper rivets.'
      ],
      dropMain: 'Drop a drawing file here or click to browse',
      dropSub: 'Supports .svg, .gcode / .nc, and images (.png / .jpg / .webp)', browse: 'Browse File',
      traceMode: 'Trace Mode', modeVector: 'SVG Vector Paths (exact)', modeContour: 'Shape Contours (Logo / Line Art)',
      modeCenter: 'Centerline (Thin Lines / Sketch)', modeHatch: 'Fill Hatch Only',
      threshold: 'Threshold / Contrast', smoothing: 'Smoothing', hatchOn: 'Dark Hatching (fill)', invertOn: 'Invert Colors',
      targetWidth: 'Target Width (mm → Scale)', drawFeed: 'Draw Speed (mm/min)', hatchSpacing: 'Hatch Spacing (mm)',
      passes: 'Passes', offsetX: 'Offset X (mm)', offsetY: 'Offset Y (mm)',
      flipY: 'Flip Y Axis', mirrorX: 'Mirror X (PCB bottom)', optimize: 'Optimize path order',
      stFile: 'File', stSize: 'Size', stPaths: 'Paths', stLength: 'Length', stTime: 'Est. Time', stPen: 'Pen',
      fit: 'Fit', travelPaths: 'Travel Paths', showBed: 'Bed', showPenWidth: 'Pen width',
      lgDraw: 'Draw Path', lgDone: 'Completed', lgTravel: 'Pen Travel', lgPen: 'Live Pen',
      emptyHint: 'Load a drawing to see the preview',
      start: 'Start Job', pause: 'Pause', resume: 'Resume', stop: 'Stop', frame: 'Frame', simulate: 'Simulate', stopSim: 'Stop Sim',
      disconnected: 'Disconnected', connectedTo: 'Connected ({baud})', connecting: 'Connecting…',
      waitingGrbl: 'Port opened — waiting for GRBL…', welcome: 'GRBL ready: {v}',
      notConnected: 'Not connected to the machine.', unlockFirst: 'Machine is in ALARM. Press Unlock ($X) or Home first.',
      jobRunning: 'A job is running.', busy: 'Machine is busy ({s}). Wait until it is Idle.',
      noFile: 'Load a drawing first.',
      confirmStart: 'Start drawing?\n\n• Make sure X0 Y0 is set at the board corner (Zero X Y)\n• Make sure Pen Up / Pen Down are calibrated\n\nPen Up = {up}   Pen Down = {down}',
      jobDone: 'Job finished ✔', jobStopped: 'Job stopped.', jobAlarm: 'Job aborted: ALARM.', jobReset: 'Job aborted: controller reset.',
      jobDisconnected: 'Job aborted: disconnected.', jobEstop: 'EMERGENCY STOP sent. Press Unlock ($X) to continue.',
      portLost: 'Serial port lost (cable unplugged?).',
      penSaved: 'Saved in browser: Pen Up = {up} mm | Pen Down = {down} mm',
      servoSaved: 'Saved in browser: Servo Up = S{up} | Down = S{down}',
      settingsWritten: 'Settings sent to GRBL.', confirmWrite: 'Write these settings to the GRBL EEPROM?',
      needSettings: 'Read settings first ($$).',
      unsupported: 'Unsupported file type.', loadError: 'Could not load file: {e}',
      svgNoPaths: 'No drawable paths found in this SVG.',
      jobProgress: 'Line {a} / {b} · {p}% · elapsed {el} · remaining ≈ {rem}',
      jobIdle: 'No job running', framing: 'Framing the drawing area…',
      errorMsg: '{e} on line: {l}',
      alarmMsg: '{a}',
      softLimit: 'Soft limits are on and the machine is not homed — jog distance limited.',
      geomEmpty: 'Nothing to draw with the current settings (try adjusting threshold or invert).',
      dlNone: 'Nothing to download yet.',
      simDone: 'Simulation finished.'
    },
    ar: {
      langLabel: 'English',
      connect: 'اتصال', disconnect: 'قطع الاتصال', unlock: 'فتح القفل ($X)', returnZero: 'رجوع للصفر', estop: 'إيقاف طوارئ',
      noSerial: 'المتصفح ده مش بيدعم Web Serial. استخدم Google Chrome أو Microsoft Edge على الكمبيوتر. ولو فتحت الملف مباشرة ولسه مش شغال، شغّل serve.bat.',
      jogTitle: 'التحكم اليدوي في الحركة', jogCont: 'حركة مستمرة (اضغط مطولاً)', jogStep: 'خطوة ثابتة (مم)',
      bed: 'السرير', gantry: 'الجسر', ready: 'جاهز', moving: 'بيتحرك…',
      penUp: 'رفع القلم', penDown: 'إنزال القلم', xySpeed: 'سرعة X/Y (مم/دقيقة)', zSpeed: 'سرعة Z (مم/دقيقة)',
      zeroAll: 'تصفير الكل (X0 Y0 Z0)', zeroXY: 'تصفير X و Y بس', zeroZ: 'تصفير Z بس', home: 'رجوع للهوم ($H)',
      jogHint: 'الكيبورد: ← → ↑ ↓ = X/Y ، PgUp / PgDn = Z',
      calibTitle: 'المعايرة والإعدادات', liveZ: 'Z الحالي',
      tabPen: 'ارتفاع القلم (Z)', tabAxes: 'خطوات/مم للمحاور', tabMachine: 'الماكينة', tabProbe: 'حساس Z-Probe',
      probeState: 'حالة الحساس (A5)', probeOpen: 'مفتوح (OPEN)', probeTriggered: 'متلامس (Pn:P)',
      probeSingleTitle: 'تصفير Z تلقائي (G38.2)', probeDepth: 'أقصى عمق (مم)', probeFeed: 'السرعة (مم/د)',
      probePlate: 'سمك الصفيحة (مم)', probeRetract: 'الرفع بعد اللمس (مم)',
      runProbe: 'تشغيل Auto Z-Probe', probing: 'جاري قياس Z…',
      probeOk: 'تم التصفير التلقائي لـ Z بنجاح! (القراءة {z} مم)',
      probeFail: 'فشل القياس: {e}',
      hmapTitle: 'تسوية لوحة الـ PCB تلقائياً (Height Map)', gridX: 'شبكة X', gridY: 'شبكة Y',
      scanMap: 'مسح خريطة الارتفاعات', clearMap: 'مسح الخريطة',
      applyHmap: 'تطبيق خريطة الارتفاعات على الـ G-Code',
      hmapHint: 'وصّل GND بالبنطة و A5 (SCL) بلوحة النحاس. مهم جداً: شيل المشابك قبل تشغيل السبيندل!',
      hmapScanning: 'جاري قياس نقطة {a} / {b}…',
      hmapDone: 'خريطة الارتفاعات جاهزة ({n} نقطة) · أدنى {min} / أعلى {max} / الفرق {d} مم',
      hmapNone: 'لم يتم مسح خريطة ارتفاعات بعد.',
      hmapCleared: 'تم مسح خريطة الارتفاعات.',
      confirmProbe: 'تشغيل التصفير التلقائي لـ Z (G38.2)؟\n\nاتأكد إن:\n• مشبك GND راكب في البنطة\n• مشبك A5 (SCL) راكب في لوحة النحاس / الصفيحة\n• السبيندل مطفي',
      confirmHmap: 'مسح {n} نقطة ({gx}×{gy}) على مساحة الرسمة؟\n\nاتأكد إن:\n• X0 Y0 متظبط عند ركن البوردة\n• مشابك الحساس راكبة (GND في البنطة و A5 في النحاس)\n• السبيندل مطفي',
      penMode: 'طريقة رفع القلم', penModeZ: 'موتور محور Z (G0 Z)', penModeServo: 'سيرفو (M3 S / GRBL-Servo)',
      capture: 'التقاط', save: 'حفظ', test: 'تجربة', servoUp: 'رفع (S)', servoDown: 'إنزال (S)', servoDelay: 'تأخير (ms)',
      testUp: 'تجربة رفع', testDown: 'تجربة إنزال',
      penHint: 'نزّل Z لحد ما سن القلم يلمس اللوحة بالظبط ← دوس "التقاط" تحت إنزال القلم. ارفع 1–2 مم ← "التقاط" تحت رفع القلم. وبعدين حفظ.',
      stepsmm: 'خطوة/مم', maxRate: 'أقصى سرعة', accel: 'التسارع', invert: 'عكس',
      readSettings: 'قراءة من GRBL ($$)', writeSettings: 'كتابة على GRBL',
      calcTitle: 'معالج معايرة خطوات/مم', axis: 'المحور', commanded: 'المسافة المطلوبة (مم)', measured: 'المسافة المقاسة (مم)',
      calMove: '1) حرّك المسافة المطلوبة', calApply: '2) طبّق القيمة الجديدة',
      calHint: 'المعادلة: خطوة/مم = (خطوات الموتور × المايكروستيب) ÷ خطوة الاسكرو. مثال: 200 × 16 ÷ 8 مم = 400',
      calResult: 'الحالي: {cur} ← الجديد: {nw} خطوة/مم',
      bedW: 'عرض السرير X (مم)', bedH: 'طول السرير Y (مم)', travelFeed: 'سرعة التنقل (مم/دقيقة)', plungeFeed: 'سرعة Z للقلم (مم/دقيقة)',
      penWidth: 'سُمك سن القلم (مم)', spindleS: 'سرعة السبيندل (S)',
      spindleOn: 'تشغيل السبيندل أثناء الشغل (M3) — للحفر بدل القلم',
      returnHomeOpt: 'الرجوع لـ X0 Y0 بعد ما الشغل يخلص',
      console: 'الكونسول', showStatus: 'الحالة', clear: 'مسح', consolePh: 'أمر G-code أو $…', send: 'إرسال',
      wsTitle: 'مساحة الرسم والمعاينة المباشرة', dlSvg: 'تحميل SVG', dlGcode: 'تحميل G-Code',
      mode1L: 'PCB وش واحد (1-Layer)', mode2L: 'PCB وشّين (2-Layer)', guideToggle: 'الإرشادات',
      sidePins: '1. فتحات المحاذاة', sideTop: '2. الوش الأول (Top)', sideBottom: '3. الوش التاني (Bottom مقلوب)',
      flipAxis: 'محور القلب', flipAxisX: 'يمين ↔ شمال (Mirror X)', flipAxisY: 'فوق ↕ تحت (Mirror Y)',
      pinMargin: 'بُعد المسمار (مم)', pinDepth: 'عمق الثقب (مم)', pinPeck: 'خطوة التخريم (مم)', pinFeed: 'سرعة التخريم (مم/د)',
      genPins: 'توليد G-Code للمحاذاة',
      pinsReady: 'ملف G-Code لفتحتين المحاذاة جاهز للتشغيل!',
      needBoardForPins: 'افتح ملف الوش الأول (Top) الأول علشان البرنامج يعرف مقاس البوردة.',
      switchedTop: 'تم التبديل للوش الأول (Top) — بدون قلب.',
      switchedBottom: 'تم التبديل للوش التاني (Bottom) — تم تفعيل القلب (Mirror) تلقائياً. اسحب ملف الـ Bottom لو مختلف.',
      guide1Title: 'إرشادات التشغيل — PCB وش واحد (1-Layer)',
      guide1Steps: [
        'ثبّت لوحة الـ PCB النحاس على السرير بدبل فيس كويس (تكون معزولة عن السرير الألومنيوم).',
        'اسحب ملف الرسمة (.svg أو .png أو .gcode من FlatCAM) وظبّط العرض والسرعة و Mirror X لو محتاج.',
        'حرّك البنطة لركن البوردة ← اضغط تصفير X و Y بس ← اضغط تحديد الإطار (Frame) للتأكد من المقاس.',
        'من تبويب حساس Z-Probe: وصّل GND بالبنطة و A5 (SCL) بالنحاس ← شغّل Auto Z-Probe ثم مسح خريطة الارتفاعات.',
        'شيل مشبكين الحساس فوراً! شغّل السبيندل لو هتحفر، وبعدين اضغط ابدأ الرسم (Start Job).'
      ],
      guide2Title: 'إرشادات التشغيل — PCB وشّين (2-Layer Double-Sided)',
      guide2Steps: [
        'ثبّت خشبة MDF تحت بوردة الـ PCB الوشّين. خلي إزاحة X أكبر من بُعد المسمار (مثلاً Offset X = 8 مم) علشان الفتحتين يبقوا في المنطقة الموجبة.',
        'افتح ملف الوش الأول (Top)، حرّك البنطة لركن البوردة واضغط تصفير X و Y بس — ومتغيّرش X0 Y0 نهائياً لحد ما الوشّين يخلصوا!',
        'الخطوة 1 (فتحات المحاذاة): اضغط "توليد G-Code للمحاذاة"، ركّب بنطة تخريم 3.175 مم وشغّل الملف ليخرم البوردة والخشبة سوا.',
        'الخطوة 2 (الوش الأول Top): اضغط "2. الوش الأول"، اعمل Auto Z-Probe + خريطة الارتفاعات، شيل المشابك، وشغّل الحفر.',
        'قلب البوردة: فك البوردة، ركّب بنطتين 3.175 مم مقلوبين في فتحتين الخشبة كدبابيس محاذاة، اقلب البوردة حوالين محور القلب ونزّلها عليهم وثبّتها.',
        'الخطوة 3 (الوش التاني Bottom): اضغط "3. الوش التاني" (بيتقلب أوتوماتيك)، اسحب ملف الـ Bottom، اعمل Z-Probe + خريطة ارتفاعات جديدة، شيل المشابك، وشغّل الحفر — وبعدين وصّل الـ Vias بسلك نحاس أو برشام.'
      ],
      dropMain: 'اسحب ملف الرسمة هنا أو دوس للاختيار',
      dropSub: 'بيدعم .svg و .gcode / .nc والصور (.png / .jpg / .webp)', browse: 'اختيار ملف',
      traceMode: 'طريقة التتبع', modeVector: 'مسارات SVG (بالظبط)', modeContour: 'حدود الأشكال (لوجو / رسم خطي)',
      modeCenter: 'خط المنتصف (خطوط رفيعة / اسكتش)', modeHatch: 'تظليل الملء بس',
      threshold: 'العتبة / التباين', smoothing: 'التنعيم', hatchOn: 'تظليل الأماكن الغامقة (ملء)', invertOn: 'عكس الألوان',
      targetWidth: 'العرض المطلوب (مم ← المقياس)', drawFeed: 'سرعة الرسم (مم/دقيقة)', hatchSpacing: 'مسافة التظليل (مم)',
      passes: 'عدد المرات', offsetX: 'إزاحة X (مم)', offsetY: 'إزاحة Y (مم)',
      flipY: 'قلب محور Y', mirrorX: 'مراية X (الوش التحتاني للـ PCB)', optimize: 'ترتيب المسارات لتقليل الحركة',
      stFile: 'الملف', stSize: 'المقاس', stPaths: 'المسارات', stLength: 'الطول', stTime: 'الوقت المتوقع', stPen: 'القلم',
      fit: 'ملائمة', travelPaths: 'مسارات التنقل', showBed: 'السرير', showPenWidth: 'سُمك القلم',
      lgDraw: 'مسار الرسم', lgDone: 'اتنفذ', lgTravel: 'تنقل القلم', lgPen: 'مكان القلم',
      emptyHint: 'افتح رسمة علشان تشوف المعاينة',
      start: 'ابدأ الرسم', pause: 'إيقاف مؤقت', resume: 'استكمال', stop: 'إيقاف', frame: 'تحديد الإطار', simulate: 'محاكاة', stopSim: 'إيقاف المحاكاة',
      disconnected: 'غير متصل', connectedTo: 'متصل ({baud})', connecting: 'جاري الاتصال…',
      waitingGrbl: 'البورت اتفتح — مستني GRBL…', welcome: 'GRBL جاهز: {v}',
      notConnected: 'مش متصل بالماكينة.', unlockFirst: 'الماكينة في وضع ALARM. دوس فتح القفل ($X) أو Home الأول.',
      jobRunning: 'فيه شغل شغال دلوقتي.', busy: 'الماكينة مشغولة ({s}). استنى لحد ما تبقى Idle.',
      noFile: 'افتح رسمة الأول.',
      confirmStart: 'تبدأ الرسم؟\n\n• اتأكد إن X0 Y0 متظبط على ركن اللوحة (تصفير X و Y)\n• اتأكد إن رفع وإنزال القلم متعايرين\n\nرفع القلم = {up}   إنزال القلم = {down}',
      jobDone: 'الرسم خلص ✔', jobStopped: 'الشغل اتوقف.', jobAlarm: 'الشغل اتلغى: ALARM.', jobReset: 'الشغل اتلغى: الكنترولر عمل ريست.',
      jobDisconnected: 'الشغل اتلغى: الاتصال اتقطع.', jobEstop: 'اتبعت إيقاف طوارئ. دوس فتح القفل ($X) علشان تكمل.',
      portLost: 'البورت اتقطع (الكابل اتشال؟).',
      penSaved: 'تم الحفظ في المتصفح: Pen Up = {up} مم | Pen Down = {down} مم',
      servoSaved: 'تم الحفظ في المتصفح: سيرفو رفع = S{up} | إنزال = S{down}',
      settingsWritten: 'الإعدادات اتبعتت لـ GRBL.', confirmWrite: 'تكتب الإعدادات دي على EEPROM بتاع GRBL؟',
      needSettings: 'اقرأ الإعدادات الأول ($$).',
      unsupported: 'نوع الملف مش مدعوم.', loadError: 'مش قادر أفتح الملف: {e}',
      svgNoPaths: 'مفيش مسارات ترسم في ملف الـ SVG ده.',
      jobProgress: 'سطر {a} / {b} · {p}% · فات {el} · فاضل ≈ {rem}',
      jobIdle: 'مفيش شغل شغال', framing: 'بيرسم إطار منطقة الرسم…',
      errorMsg: '{e} في السطر: {l}',
      alarmMsg: '{a}',
      softLimit: 'الـ Soft limits شغالة والماكينة مش عاملة Home — مسافة الحركة اتحددت.',
      geomEmpty: 'مفيش حاجة ترسم بالإعدادات دي (جرب تغير العتبة أو عكس الألوان).',
      dlNone: 'مفيش حاجة تتحمل لسه.',
      simDone: 'المحاكاة خلصت.'
    }
  };

  let lang = localStorage.getItem('cps.lang') || 'en';
  if (!dict[lang]) lang = 'en';
  const listeners = [];

  function t(key, vars) {
    let s = (dict[lang] && dict[lang][key]) || dict.en[key] || key;
    if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
    return s;
  }

  function apply() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
    const ll = document.getElementById('langLabel');
    if (ll) ll.textContent = t('langLabel');
  }

  function set(l) {
    if (!dict[l]) return;
    lang = l;
    localStorage.setItem('cps.lang', l);
    apply();
    listeners.forEach(f => f(l));
  }

  return {
    t, apply, set,
    toggle() { set(lang === 'en' ? 'ar' : 'en'); },
    get lang() { return lang; },
    onChange(f) { listeners.push(f); }
  };
})();
