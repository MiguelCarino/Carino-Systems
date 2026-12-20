// i18n bridge — i18n.js is deferred and this file is not, so window.t does not
// exist yet at parse time; resolve it lazily on each call. Falls back to the
// English key, which is exactly what the dictionary is keyed on.
// (Named `tt` because several functions below shadow `t` with a timeout id.)
function tt(s) { return (typeof window.t === 'function') ? window.t(s) : s; }
function pad2(n) { return String(n).padStart(2, '0'); }
let battListenersBound = false;

// CONFIGURATION: SPEED TEST FILES
const TEST_FILE_SMALL = "https://raw.githubusercontent.com/MiguelCarino/Carino-Systems/refs/heads/main/assets/files/sample_1mb";
const TEST_FILE_LARGE = "https://raw.githubusercontent.com/MiguelCarino/Carino-Systems/refs/heads/main/assets/files/sample_25mb";


// MODULE: TIME & GREETING
const GREETINGS = {
  morning: [
    "Good Morning, Boss.",
    "おはようございます、組長。",
    "Buenos días, Jefe.",
    "Доброе утро, Босс.",
    "좋은 아침입니다, 보스님.",
    "早上好，老大。",
    "Καλημέρα, Αρχηγέ.",
    "ᐅᓪᓛᒃᑯᑦ, ᐊᖓᔪᖅᑳᖅ.",
    "בוקר טוב, בוס.",
    "Buongiorno, Capo.",
    "Bonjour, Chef.",
    "Bom dia, Chefe."
  ],

  afternoon: [
    "Good Afternoon, Boss.",
    "こんにちは、組長。",
    "Buenas tardes, Jefe.",
    "Добрый день, Босс.",
    "좋은 오후입니다, 보스님.",
    "下午好，老大。",
    "Καλό απόγευμα, Αρχηγέ.",
    "ᐅᓐᓄᓴᒃᑯᑦ, ᐊᖓᔪᖅᑳᖅ.",
    "צהריים טובים, בוס.",
    "Buon pomeriggio, Capo.",
    "Bon après-midi, Chef.",
    "Boa tarde, Chefe."
  ],

  evening: [
    "Good Evening, Boss.",
    "こんばんは、組長。",
    "Buenas tardes, Jefe.",
    "Добрый вечер, Босс.",
    "좋은 저녁입니다, 보스님.",
    "晚上好，老大。",
    "Καλησπέρα, Αρχηγέ.",
    "ᐅᓐᓄᒃᑯᑦ, ᐊᖓᔪᖅᑳᖅ.",
    "ערב טוב, בוס.",
    "Buonasera, Capo.",
    "Bonsoir, Chef.",
    "Boa noite, Chefe."
  ],

  night: [
    "Good Night, Boss.",
    "おやすみなさい、組長。",
    "Buenas noches, Jefe.",
    "Спокойной ночи, Босс.",
    "안녕히 주무세요, 보스님.",
    "晚安，老大。",
    "Καληνύχτα, Αρχηγέ.",
    "ᐅᓐᓄᐊᒃᑯᑦ, ᐊᖓᔪᖅᑳᖅ.",
    "לילה טוב, בוס.",
    "Buonanotte, Capo.",
    "Bonne nuit, Chef.",
    "Boa noite, Chefe."
  ]
};

let greetLangIndex = 0;
let greetPeriod = null;
// The header clock (Local/UTC/Epoch/TAI/.beats + click-to-cycle) is owned by
// the shared module carino-clock.js. This file only keeps the greeting and the
// Sys-Status diagnostics rows fresh.

function getGreetPeriod(hrs) {
  if (hrs >= 5 && hrs < 12) return 'morning';
  if (hrs >= 12 && hrs < 18) return 'afternoon';
  if (hrs >= 18 && hrs < 22) return 'evening';
  return 'night';
}

function fadeSetText(el, text) {
  el.style.opacity = '0';
  setTimeout(() => { el.textContent = text; el.style.opacity = '1'; }, 500);
}

function updateTime() {
  const now = new Date();

  const elUTC = document.getElementById('clockUTC');
  const elEpoch = document.getElementById('clockEpoch');
  const elGreet = document.getElementById('greeting');

  // clockLocal / tzName (the header clock) are owned by carino-clock.js — here we
  // only refresh the diagnostics dropdown rows.
  if(elUTC) elUTC.textContent = now.toISOString().substring(11, 19) + 'Z';
  if(elEpoch) elEpoch.textContent = Math.floor(now.getTime() / 1000);

  if(elGreet) {
    const period = getGreetPeriod(now.getHours());
    if (period !== greetPeriod) {
      greetPeriod = period;
      greetLangIndex = 0;
      elGreet.textContent = GREETINGS[period][0];
      elGreet.style.opacity = '1';
    }
  }
}
setInterval(updateTime, 1000);
updateTime();

setInterval(() => {
  const elGreet = document.getElementById('greeting');
  if (!elGreet || !greetPeriod) return;
  greetLangIndex = (greetLangIndex + 1) % 12;
  fadeSetText(elGreet, GREETINGS[greetPeriod][greetLangIndex]);
}, 5000);


// MODULE: SYSTEM & HARDWARE DETECTION
const $ = (id) => document.getElementById(id);

// "Last Check" names a check, so it is stamped when one finishes rather than
// ticked from the clock every second. Nothing probes until the panel is opened
// now, so a wall clock there would have claimed a check that never happened —
// and the PNG export would have carried that claim out of the page. Formatted by
// hand like every other clock row in this file: toLocaleTimeString with only
// `second` requested returns exactly that one field, and hour12:false is what
// makes V8 print midnight as "24:00" where WebKit and Gecko print "00:00".
function stampLastCheck() {
  const el = $('lastCheck');
  if (!el) return;
  const n = new Date();
  el.textContent = pad2(n.getHours()) + ':' + pad2(n.getMinutes()) + ':' + pad2(n.getSeconds());
}

// Several rows are backed by APIs that only Chromium ships (deviceMemory,
// getBattery, connection) or that Gecko and WebKit mask outright
// (WEBGL_debug_renderer_info). Printing "Masked"/"N/A" there reads to a visitor
// like a privacy switch they could flip, when the truth is their browser simply
// has no such API — so when the API is ABSENT we hide the row entirely. A row
// whose API exists but returned nothing still prints its value.
// Returns false when there is no .diag-row to hide, so callers can fall back to
// writing text instead of leaving a stale placeholder on screen.
function hideRow(id) {
  const el = $(id);
  if (!el) return true;                       // nothing to show either way
  const row = el.closest('.diag-row');
  if (!row) return false;
  row.style.display = 'none';
  row.classList.add('diag-hidden');           // read back by the PNG exporter
  const pair = row.parentElement;
  if (!pair || !pair.classList.contains('diag-pair')) return true;
  // A .diag-pair carries two rows side by side (Ping/Jitter, Conn/Speed,
  // CPU/RAM, UTC/Epoch). With one half gone the survivor takes the full width —
  // the flex and grid declarations below are each ignored by the layout that
  // isn't in use — and with both gone the pair itself would leave a blank gap.
  const alive = [];
  for (const child of pair.children) if (!child.classList.contains('diag-hidden')) alive.push(child);
  if (!alive.length) { pair.style.display = 'none'; return true; }
  if (alive.length === 1) { alive[0].style.flex = '1 1 100%'; alive[0].style.gridColumn = '1 / -1'; }
  return true;
}

// GPU identity is resolved once and cached: detectSystem() re-runs on every
// carino:langchange, and a fresh WebGL context per pass accumulates until the
// engine's live-context cap (lowest in WebKit) is hit, after which every probe
// fails and the row sticks on the disabled state forever. undefined = not yet
// probed, null = no WebGL context at all.
let _gpuInfo;

async function detectSystem() {
  const ua = navigator.userAgent;
  let os = "Unknown";
  let browser = "Browser";
  let browserVersion = "";
  let arch = "";

  // 1. OS DETECTION
  if (ua.includes("Win")) os = "Windows";
  else if (ua.includes("Mac")) os = "macOS";
  else if (ua.includes("Android")) os = "Android";
  else if (ua.includes("iPhone") || ua.includes("iPad")) os = "iOS";
  else if (ua.includes("Linux")) {
    if (ua.includes("Fedora")) os = "Fedora";
    else if (ua.includes("Ubuntu")) os = "Ubuntu";
    else if (ua.includes("Debian")) os = "Debian";
    else if (ua.includes("Arch")) os = "Arch";
    else if (ua.includes("Gentoo")) os = "Gentoo";
    else if (ua.includes("NixOS")) os = "NixOS";
    else os = "Linux";
  }

  // 2. BROWSER DETECTION
  const isBrave = (navigator.brave && await navigator.brave.isBrave()) || false;

  if (isBrave) {
    browser = "Brave";
    const match = ua.match(/Chrome\/(\d+\.\d+)/); 
    if (match) browserVersion = match[1];
  } else if (ua.includes("CriOS")) {
    browser = "Chrome iOS";
    const match = ua.match(/CriOS\/(\d+\.\d+)/);
    if (match) browserVersion = match[1];
  } else if (ua.includes("FxiOS")) {
    browser = "Firefox iOS";
    const match = ua.match(/FxiOS\/(\d+\.\d+)/);
    if (match) browserVersion = match[1];
  } else if (ua.includes("Edg")) {
    browser = "Edge";
    const match = ua.match(/Edg\/(\d+\.\d+)/);
    if (match) browserVersion = match[1];
  } else if (ua.includes("Chrome") && !ua.includes("Chromium")) {
    browser = "Chrome";
    const match = ua.match(/Chrome\/(\d+\.\d+)/);
    if (match) browserVersion = match[1];
  } else if (ua.includes("Chromium")) {
    browser = "Chromium";
    const match = ua.match(/Chromium\/(\d+\.\d+)/);
    if (match) browserVersion = match[1];
  } else if (ua.includes("Firefox")) {
    browser = "Firefox";
    const match = ua.match(/Firefox\/(\d+\.\d+)/);
    if (match) browserVersion = match[1];
  } else if (ua.includes("Safari")) {
    browser = "Safari";
    const match = ua.match(/Version\/(\d+\.\d+)/);
    if (match) browserVersion = match[1];
  }

  // 3. ARCHITECTURE
  if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
    try {
      const uaData = await navigator.userAgentData.getHighEntropyValues(["architecture", "bitness"]);
      if (uaData.architecture) arch = ` ${uaData.architecture}`;
      if (uaData.bitness) arch += ` ${uaData.bitness}-bit`;
    } catch(e) {}
  } else {
    if (ua.includes("WOW64") || ua.includes("Win64") || ua.includes("x86_64")) arch = " x64";
    else if (ua.includes("arm")) arch = " arm";
  }

  const versionText = browserVersion ? ` v${browserVersion}` : '';
  const el = $('sysClient');
  if(el) el.textContent = `${browser}${versionText} on ${os} [${arch.trim()}]`;

  // 4. CPU CORES
  const elCPU = $('sysCPU');
  if(elCPU) {
    const cores = navigator.hardwareConcurrency;
    elCPU.textContent = cores ? `${cores} ` + tt("Logical Cores") : tt("Unknown (Masked)");
  }

  // 4b. RAM — navigator.deviceMemory is Chromium-only; hide the row elsewhere.
  const elRAM = $('sysRAM');
  if(elRAM) {
    if (!('deviceMemory' in navigator)) {
      if (!hideRow('sysRAM')) elRAM.textContent = tt("Masked");
    } else {
      const ram = navigator.deviceMemory;
      elRAM.textContent = ram ? `~${ram} GB` : tt("Masked");
    }
  }

  // 5. DISPLAY
  const elScreen = $('sysScreen');
  if(elScreen) {
    const w = window.screen.width;
    const h = window.screen.height;
    const dpr = window.devicePixelRatio || 1;
    elScreen.textContent = `${w}x${h} (${dpr.toFixed(1)}x)`;
  }

  // 5'. SCREENS — whether the desktop spans more than one, with no permission
  // (screen.isExtended). Where the browser has the Window Management API
  // (Chromium), Details asks once and lists each screen: size, scale, which is
  // the main one and which is built in.
  const elScreens = $('sysScreens');
  if (elScreens) {
    if (!('isExtended' in screen)) { if (!hideRow('sysScreens')) elScreens.textContent = tt('N/A'); }
    else if (!screensListed) elScreens.textContent = screen.isExtended ? tt('2 or more, extended') : '1';
    const more = $('screensMore');
    if (more) more.hidden = !(screen.isExtended && 'getScreenDetails' in window) || screensListed;
  }
  // 5''. INPUTS — touch points, the main pointer, connected gamepads.
  const elIn = $('sysInputs');
  if (elIn && window.matchMedia) {
    const parts = [matchMedia('(pointer: fine)').matches ? tt('mouse or trackpad') : matchMedia('(pointer: coarse)').matches ? tt('touch') : tt('no pointer')];
    if (navigator.maxTouchPoints > 0) parts.push(tt('{n} touch points').replace('{n}', navigator.maxTouchPoints));
    const pads = (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter(Boolean).length;
    if (pads) parts.push(tt('{n} gamepads').replace('{n}', pads));
    elIn.textContent = parts.join(' · ');
  }
  // 5'''. DEVICES — whether there is a camera, a microphone and speakers. Only
  // that: without permission the browser gives no names and at most one of each.
  const elDev = $('sysDevices');
  if (elDev) {
    if (!(navigator.mediaDevices && navigator.mediaDevices.enumerateDevices)) { if (!hideRow('sysDevices')) elDev.textContent = tt('N/A'); }
    else navigator.mediaDevices.enumerateDevices().then((ds) => {
      const has = (k) => ds.some((d) => d.kind === k);
      elDev.textContent = [[tt('Camera'), 'videoinput'], [tt('Microphone'), 'audioinput'], [tt('Speakers'), 'audiooutput']]
        .map(([n, k]) => `${n} ${has(k) ? '✓' : '✗'}`).join(' · ');
    }, () => { elDev.textContent = tt('N/A'); });
  }

  // 5a. COLOUR — HDR and the widest colour space the screen reports.
  const elCol = $('sysColour');
  if (elCol && window.matchMedia) {
    const mq = (q) => matchMedia(q).matches;
    const gamut = mq('(color-gamut: rec2020)') ? 'Rec. 2020' : mq('(color-gamut: p3)') ? 'P3' : 'sRGB';
    elCol.textContent = `${mq('(dynamic-range: high)') ? 'HDR' : 'SDR'} · ${gamut}`;
  }
  // 5a'. VIDEO — which codecs this machine plays at 4K 60, and which of them in
  // hardware (powerEfficient). Media Capabilities is local: nothing is fetched.
  const elVid = $('sysVideo');
  if (elVid) {
    if (!(navigator.mediaCapabilities && navigator.mediaCapabilities.decodingInfo)) { if (!hideRow('sysVideo')) elVid.textContent = tt('N/A'); }
    else {
      const CODECS = [['AV1', 'video/mp4; codecs="av01.0.12M.08"'], ['HEVC', 'video/mp4; codecs="hvc1.1.6.L153.B0"'],
                      ['VP9', 'video/webm; codecs="vp09.00.51.08"'], ['H.264', 'video/mp4; codecs="avc1.640033"']];
      Promise.all(CODECS.map(([name, type]) => navigator.mediaCapabilities.decodingInfo({ type: 'file',
        video: { contentType: type, width: 3840, height: 2160, bitrate: 20000000, framerate: 60 } })
        .then(r => [name, r], () => [name, null]))).then((rs) => {
        elVid.textContent = rs.map(([n, r]) => `${n} ${!r || !r.supported ? '✗' : r.powerEfficient ? tt('HW') : tt('SW')}`).join(' · ');
        elVid.title = tt('4K 60 decoding. HW: in hardware. SW: in software, which works but costs battery. ✗: not supported.');
      });
    }
  }

  // 5b. BATTERY
  const elBatt = $('sysBattery');
  if(elBatt) {
    if ('getBattery' in navigator) {
      try {
        const batt = await navigator.getBattery();
        // chargingTime / dischargingTime are seconds, Infinity while unknown.
        const fmt = (b) => {
          const pct = `${Math.round(b.level * 100)}%`;
          if (b.charging && b.level >= 1) return `${pct} — ${tt('Plugged in')}`;
          const t = b.charging ? b.chargingTime : b.dischargingTime;
          const when = isFinite(t) && t > 0 ? ' · ' + tt(b.charging ? 'full in {t}' : '{t} left').replace('{t}', spanText(t)) : '';
          return `${pct} — ${b.charging ? tt('Charging') : tt('On battery')}${when}`;
        };
        elBatt.textContent = fmt(batt);
        // detectSystem() re-runs on a language switch; bind the battery events
        // only on the first pass so switching languages never stacks listeners.
        if (!battListenersBound) {
          battListenersBound = true;
          batt.addEventListener('levelchange',   () => { elBatt.textContent = fmt(batt); });
          batt.addEventListener('chargingchange', () => { elBatt.textContent = fmt(batt); });
          batt.addEventListener('chargingtimechange',    () => { elBatt.textContent = fmt(batt); });
          batt.addEventListener('dischargingtimechange', () => { elBatt.textContent = fmt(batt); });
        }
      // The API is there and answered badly — that IS a value, so keep the row.
      } catch(e) { elBatt.textContent = tt("N/A"); }
    } else if (!hideRow('sysBattery')) { elBatt.textContent = tt("N/A"); }
  }

  // 5b'. STORAGE — what this site may keep in the browser, and what it keeps:
  // Files, the DICOM Editor and Clinic store their work there.
  const elSto = $('sysStorage');
  if (elSto) {
    if (!(navigator.storage && navigator.storage.estimate)) { if (!hideRow('sysStorage')) elSto.textContent = tt('N/A'); }
    else navigator.storage.estimate().then(async (e) => {
      const gb = (b) => b >= 1e9 ? (b / 1e9).toFixed(b >= 1e10 ? 0 : 1) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : Math.round(b / 1e3) + ' KB';
      const kept = navigator.storage.persisted ? await navigator.storage.persisted().catch(() => false) : false;
      elSto.textContent = tt('{u} of {q}').replace('{u}', gb(e.usage || 0)).replace('{q}', gb(e.quota || 0)) + (kept ? ' · ' + tt('kept') : '');
    }, () => { elSto.textContent = tt('N/A'); });
  }
  // 5b''. LANGUAGE — the languages the browser asks sites for, in its order.
  const elLang = $('sysLang');
  if (elLang) elLang.textContent = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]).join(', ');
  // 5b'''. PRIVACY — what this browser tells sites: is the page secure, are
  // cookies on, Global Privacy Control, Do Not Track.
  const elPriv = $('sysPrivacy');
  if (elPriv) {
    const on = (b) => tt(b ? 'on' : 'off');
    elPriv.textContent = [window.isSecureContext ? tt('Secure page') : tt('Not secure'), `${tt('Cookies')} ${on(navigator.cookieEnabled)}`,
      `GPC ${on(navigator.globalPrivacyControl === true)}`, `DNT ${on(navigator.doNotTrack === '1' || window.doNotTrack === '1')}`].join(' · ');
  }
  paintZone();

  // 5c. CONNECTION TYPE — navigator.connection is Chromium-only. The Speed row
  // shares this pair but is a real measurement everywhere, so only Conn goes.
  const elConn = $('sysConn');
  if(elConn) {
    const conn = navigator.connection;
    if(conn) {
      const type = (conn.type && conn.type !== 'unknown') ? conn.type : (conn.effectiveType || null);
      elConn.textContent = type ? type.toUpperCase() : tt("Unknown");
    } else if (!hideRow('sysConn')) {
      elConn.textContent = tt("N/A");
    }
  }

  // 6. GPU
  const elGPU = document.getElementById('sysGPU');
  if (!elGPU) return;

  const safeSet = (main, sub, title) => {
    elGPU.textContent = "";
    elGPU.style.lineHeight = "1.2";
    elGPU.style.textAlign = "right";
    if (title) elGPU.title = title;

    const mainSpan = document.createElement("span");
    mainSpan.textContent = main || tt("Unknown GPU");

    const subSpan = document.createElement("span");
    subSpan.textContent = sub || "";
    subSpan.style.fontSize = "0.75em";
    subSpan.style.opacity = "0.7";
    subSpan.style.display = "block";
    subSpan.style.marginTop = "2px";

    elGPU.appendChild(mainSpan);
    if (sub) elGPU.appendChild(subSpan);
  };

  const tryGetGL = () => {
    const canvas = document.createElement("canvas");
    // Avoid huge canvases; we just need a context + parameters. low-power on
    // purpose: asking macOS to spin up the discrete GPU to read a name string
    // costs real battery for no extra information.
    const opts = { powerPreference: "low-power" };
    return (
      canvas.getContext("webgl2", opts) ||
      canvas.getContext("webgl", opts) ||
      canvas.getContext("experimental-webgl", opts) ||
      null
    );
  };

  const stripParens = (s) => {
    // Remove parenthetical parts: "Foo (bar)" -> "Foo"
    // Keeps you from getting long backend strings in the "clean" name.
    let out = "", depth = 0;
    for (const ch of s) {
      if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      else if (depth === 0) out += ch;
    }
    return out.replace(/\s+/g, " ").trim();
  };

  const normalizeName = (s) => {
    if (!s) return "";
    return s
      .replace(/\/PCIe\/SSE2/gi, "")
      .replace(/\s+/g, " ")
      .trim();
  };

  const parseANGLE = (raw) => {
    // Example patterns:
    // "ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x2684) Direct3D11 vs_5_0 ps_5_0, D3D11)"
    // "ANGLE (Apple, Apple M2, Metal)"
    const m = raw.match(/^ANGLE\s*\((.+)\)\s*$/);
    if (!m) return null;

    const parts = m[1].split(/,\s*/g).map(p => p.trim()).filter(Boolean);
    // Usually: vendor, renderer, api/backend...
    const vendor = parts[0] || "";
    let device = parts[1] || parts[0] || "";
    let api = parts.slice(2).join(", ");

    // Clean D3D shader suffixes if present
    device = device.replace(/\s(vs|ps|gs|ds|es|cs)_\d_\d/gi, "").trim();

    return { vendor, device, api };
  };

  const classifyGPU = (vendorRaw, rendererRaw) => {
    const s = `${vendorRaw} ${rendererRaw}`.toLowerCase();

    // Software-ish
    if (s.includes("swiftshader") || s.includes("llvmpipe") || s.includes("soft") || s.includes("software"))
      return "Software";

    // Integrated-ish
    if (
      s.includes("intel") || s.includes("uhd") || s.includes("iris") ||
      s.includes("apple") || s.includes("m1") || s.includes("m2") || s.includes("m3") ||
      s.includes("adreno") || s.includes("mali") || s.includes("powervr") ||
      s.includes("radeon graphics") // AMD iGPU branding on some systems
    ) return "Integrated";

    // Discrete-ish
    if (
      s.includes("nvidia") || s.includes("geforce") || s.includes("quadro") || s.includes("rtx") || s.includes("gtx") ||
      s.includes("amd") || s.includes("radeon") || s.includes("rx ") || s.includes("vega") ||
      s.includes("arc ") // Intel Arc (discrete)
    ) return "Discrete";

    return "Unknown";
  };

  // Repaint from the cache instead of re-probing: the strings below are
  // translated, so a language switch still refreshes the row, but no second
  // WebGL context is ever created.
  const paintGPU = (g) => {
    // No WebGL context at all: the API is absent, so the row goes rather than
    // printing a disabled state a visitor would read as their own setting.
    if (g === null) { if (!hideRow('sysGPU')) safeSet(tt("N/A"), "", ""); return; }
    if (g.error) { safeSet(tt("Error"), "", ""); return; }
    const sub = [`[${tt(g.type)}]`, g.backend || "", `Tex: ${g.maxTex}`].filter(Boolean).join(" | ");
    safeSet(g.name || tt("Unknown GPU"), sub, g.title);
  };
  if (_gpuInfo !== undefined) { paintGPU(_gpuInfo); return; }

  try {
    const gl = tryGetGL();
    if (!gl) {
      _gpuInfo = null;
      paintGPU(_gpuInfo);
      return;
    }

    // 1) Prefer unmasked renderer/vendor; fall back to standard RENDERER/VENDOR
    let vendor = "";
    let renderer = "";
    try {
      // Gecko deprecated the debug extension (it warns on every request) and
      // its plain RENDERER already names the GPU, so it is not asked there.
      const gecko = /\bFirefox\//.test(navigator.userAgent);
      const dbg = gecko ? null : gl.getExtension("WEBGL_debug_renderer_info");
      if (dbg) {
        vendor   = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL)   || "";
        renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "";
      }
    } catch(e) {}
    // Standard params always available (Firefox prefers these now)
    const maskedRenderer = gl.getParameter(gl.RENDERER) || "";
    const maskedVendor   = gl.getParameter(gl.VENDOR)   || "";
    const raw      = renderer || maskedRenderer || "Unknown";
    const rawVendor = vendor  || maskedVendor   || "";

    // 3) ANGLE parsing (if present)
    let cleanName = raw;
    let backend = "";
    const angle = parseANGLE(raw);
    if (angle) {
      cleanName = angle.device || cleanName;
      backend = angle.api ? `ANGLE (${angle.api})` : "ANGLE";
    } else if (/swiftshader/i.test(raw)) {
      backend = "Software rasterizer";
    }

    cleanName = normalizeName(stripParens(cleanName));

    // 4) Limits
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);

    // 5) Type
    const gpuType = classifyGPU(rawVendor, raw);

    // Everything we need has been read, so hand the context back to the driver
    // right away instead of waiting for GC — live contexts are capped per engine
    // and this page may sit open for hours.
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();

    // 6) Render. The raw parts are cached, not the finished strings, so a later
    // repaint re-translates the type label.
    // The “full raw string” goes in title for hover inspection.
    const title = [rawVendor && `Vendor: ${rawVendor}`, `Renderer: ${raw}`].filter(Boolean).join("\n");
    _gpuInfo = { name: cleanName, type: gpuType, backend: backend, maxTex: maxTex, title: title };
    paintGPU(_gpuInfo);
  } catch (e) {
    _gpuInfo = { error: true };
    paintGPU(_gpuInfo);
  }
}

// MODULE: NETWORK, PING & SPEED

async function fetchJSON(url, { timeoutMs = 4000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { mode: "cors", signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(t); }
}

async function tryProviders(getters) {
  const errors = [];
  for (const g of getters) {
    try { return await g(); }
    catch (e) { errors.push(e.message || String(e)); }
  }
  throw new Error(errors.join(" | "));
}

async function detectIPs() {
  const ipv4 = $('ipv4'); const ipv6 = $('ipv6');
  const dot4 = $('dot4'); const dot6 = $('dot6');

  if(ipv4) ipv4.textContent = "..."; 
  if(ipv6) ipv6.textContent = "...";
  if(dot4) dot4.className = "status-dot scanning"; 
  if(dot6) dot6.className = "status-dot scanning";

  const v6Promise = tryProviders([
    async () => (await fetchJSON("https://api6.ipify.org?format=json")).ip,
    async () => (await fetchJSON("https://api64.ipify.org?format=json")).ip,
    async () => (await fetchJSON("https://ipapi.co/json/")).ip,
  ]);

  const v4Promise = tryProviders([
    async () => (await fetchJSON("https://api4.ipify.org?format=json")).ip,
    async () => (await fetchJSON("https://api.ipify.org?format=json")).ip,
    async () => (await fetchJSON("https://ipapi.co/json/")).ip,
  ]);

  const [v6, v4] = await Promise.allSettled([v6Promise, v4Promise]);

  // A probe that failed is a probe that failed: an ad blocker, a content
  // blocker, a captive portal and a genuinely unreachable provider are
  // indistinguishable from here, in every engine — so one honest wording and a
  // neutral dot for all of them. The old UA sniff also missed Firefox on iOS
  // (which reports FxiOS) and painted Safari/Brave/ad-blocked Chromium red for
  // a fault that does not exist.
  if (v6.status === "fulfilled" && v6.value.includes(":")) {
    if(ipv6) ipv6.textContent = v6.value;
    if(dot6) dot6.className = "status-dot success";
  } else {
    if(ipv6) ipv6.textContent = tt("Blocked or unreachable");
    if(dot6) dot6.className = "status-dot unknown";
  }

  if (v4.status === "fulfilled" && v4.value.includes(".")) {
    if(ipv4) ipv4.textContent = v4.value;
    if(dot4) dot4.className = "status-dot success";
  } else {
    if(ipv4) ipv4.textContent = tt("Blocked or unreachable");
    if(dot4) dot4.className = "status-dot unknown";
  }
}

// TIME ZONE — the one this computer is set to, against the one its public
// address is in (from the same ipapi.co answer as the ISP row: no new request).
// They differ behind a VPN or on a computer set to the wrong zone.
let addrZone = null;
function paintZone() {
  const el = $('sysZone');
  if (!el) return;
  let mine = '';
  try { mine = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
  if (!addrZone) { el.textContent = mine || '--'; return; }
  el.textContent = mine === addrZone ? `${mine} · ${tt('matches your address')}` : `${mine} · ${tt('address: {z}').replace('{z}', addrZone)}`;
}

async function detectISP() {
  const el = $('sysISP');
  if (!el) return;
  el.textContent = "...";
  try {
    const data = await fetchJSON("https://ipapi.co/json/", { timeoutMs: 5000 });
    const org = (data.org || "").replace(/^AS\d+\s+/i, "").trim();
    el.textContent = org || tt("Unknown");
    addrZone = data.timezone || null;
    paintZone();
  } catch(e) {
    // Same reasoning as detectIPs: blocked and unreachable look identical from
    // inside the page, so say so and leave the dot neutral rather than red.
    el.textContent = tt("Blocked or unreachable");
    const row = el.closest('.diag-row');
    const dot = row && row.querySelector('.status-dot');
    if (dot) dot.className = "status-dot unknown";
  }
}

// === PING & JITTER ===
// A browser can't ICMP-ping, so we time HEAD requests to our own page: the RTT
// includes the HTTP stack, but it is the same overhead on every sample, so the
// *variation* between samples is still a fair jitter reading.
//   - The first sample is discarded: it pays for DNS + TCP + TLS setup and would
//     otherwise show up as one huge outlier and inflate jitter.
//   - Ping = median of the remaining samples (robust against a single stall).
//   - Jitter = mean absolute difference between CONSECUTIVE samples (the IPDV
//     mean of RFC 3550), which is what speed tests report — not the stddev.
// Requests are sequential and cache-busted so each one is a real round trip.
const PING_SAMPLES = 6;   // 1 warm-up + 5 measured
let idlePing = null;      // the median above, for the loaded ping to compare against
function medianOf(xs) {
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

async function checkPing() {
  const el = $('pingVal');
  const elJit = $('jitterVal');
  if (el) el.textContent = tt("Testing...");
  if (elJit) elJit.textContent = "...";

  // origin+pathname, so a #hash route or existing query can't break the buster
  const base = window.location.origin + window.location.pathname;
  const samples = [];

  for (let i = 0; i < PING_SAMPLES; i++) {
    const start = performance.now();
    try {
      await fetch(`${base}?_p=${start}`, { method: 'HEAD', cache: 'no-store' });
      samples.push(performance.now() - start);
    } catch (e) { /* a dropped sample just shrinks the set */ }
  }

  const measured = samples.slice(1);   // drop the warm-up (connection setup)
  if (!measured.length) {
    if (el) el.textContent = tt("Timeout");
    if (elJit) elJit.textContent = "--";
    return;
  }

  const median = medianOf(measured);
  idlePing = median;

  if (el) {
    el.textContent = Math.round(median) + " ms";
    el.title = `Median of ${measured.length} HTTP HEAD round trips (warm-up discarded).\n` +
               `Samples: ${measured.map(v => Math.round(v)).join(', ')} ms`;
  }

  if (elJit) {
    if (measured.length < 2) { elJit.textContent = "--"; return; }
    let sum = 0;
    for (let i = 1; i < measured.length; i++) sum += Math.abs(measured[i] - measured[i - 1]);
    const jitter = sum / (measured.length - 1);
    elJit.textContent = (jitter < 10 ? jitter.toFixed(1) : Math.round(jitter)) + " ms";
    elJit.title = 'Mean deviation between consecutive round trips (RFC 3550 IPDV).\n' +
                  'Under ~30 ms is comfortable for calls and remote desktop; ' +
                  'high jitter with a low ping still means a choppy connection.';
  }
}

// === SMART SPEED TEST ===
function formatSpeed(bitsPerSecond) {
    const kbps = bitsPerSecond / 1000;
    const mbps = kbps / 1000;
    if (mbps >= 1) return mbps.toFixed(1) + " Mbps";
    if (kbps >= 1) return kbps.toFixed(0) + " Kbps";
    return bitsPerSecond.toFixed(0) + " bps";
}

async function performDownload(url) {
    const start = performance.now();
    const res = await fetch(url, { method: 'GET', cache: 'no-store' });
    if (!res.ok) throw new Error("Net Error");
    const blob = await res.blob();
    const duration = (performance.now() - start) / 1000;
    const bytes = blob.size;
    return { duration, bytes };
}

// LATENCY UNDER LOAD — the same HEAD round trip as Ping, sent every 250 ms
// while the speed test fills the line. How much it rises is bufferbloat: a
// router that queues too much, the usual reason a fast connection still feels
// slow on a call. Graded as the common bufferbloat tests do.
function startLoadedPing() {
  const base = window.location.origin + window.location.pathname, samples = [];
  let on = true;
  (async () => {
    while (on) {
      const t0 = performance.now();
      try { await fetch(`${base}?_l=${t0}`, { method: 'HEAD', cache: 'no-store' }); if (on) samples.push(performance.now() - t0); } catch (e) {}
      await new Promise(r => setTimeout(r, 250));
    }
  })();
  return () => { on = false; return samples; };
}
function showLoadedPing(samples) {
  const el = $('loadPing');
  if (!el) return;
  if (samples.length < 2 || idlePing == null) { el.textContent = '--'; return; }
  const loaded = medianOf(samples), rise = Math.max(0, loaded - idlePing);
  const grade = rise < 5 ? 'A+' : rise < 30 ? 'A' : rise < 60 ? 'B' : rise < 200 ? 'C' : rise < 400 ? 'D' : 'F';
  el.textContent = `${Math.round(loaded)} ms · +${Math.round(rise)} ms · ${grade}`;
  el.title = `Median of ${samples.length} round trips while downloading, against ${Math.round(idlePing)} ms idle.\n` +
             'A+ under 5 ms more, A under 30, B under 60, C under 200, D under 400.';
}

async function runSpeedTest() {
    const elSpeed = $('sysSpeed');
    if (!elSpeed) return;
    
    elSpeed.textContent = tt("Testing...");
    if ($('loadPing')) $('loadPing').textContent = tt("Testing...");
    const stopPing = startLoadedPing();
    try {
        let result = await performDownload(TEST_FILE_SMALL);
        
        if (result.duration < 0.5) {
            elSpeed.textContent = tt("Boost Test...");
            result = await performDownload(TEST_FILE_LARGE);
        }

        showLoadedPing(stopPing());
        if (result.duration <= 0) throw new Error("Instant");
        const bits = result.bytes * 8;
        const bps = bits / result.duration;
        elSpeed.textContent = formatSpeed(bps);

    } catch (e) {
        showLoadedPing(stopPing());
        if (navigator.connection && navigator.connection.downlink) {
           elSpeed.textContent = "~" + navigator.connection.downlink + " Mbps (Est)";
        } else {
           elSpeed.textContent = tt("Error");
        }
    }
}

// MODULE: WEBRTC NETWORK PROBE — local IP, NAT type, interfaces, VPN/route hints
// A browser can't traceroute, can't ICMP-ping the gateway, and can't fetch an
// http:// router from an https:// page (mixed-content). The one window into the
// network's shape is WebRTC ICE candidates:
//   host  candidates = local interface addresses. Modern browsers MASK these
//                      behind a random <uuid>.local mDNS name, so a numeric LAN
//                      IP is rare — but each distinct name is still one real
//                      interface, so VPN/virtual adapters and multi-homing count
//                      even when the address itself is hidden.
//   srflx candidates = the public ip:port a STUN server sees us from — our WAN
//                      address plus the NAT's port mapping. Comparing that mapping
//                      across two STUN servers separates cone NAT (same external
//                      port = endpoint-independent) from symmetric NAT.
// Unlike the old iceServers:[] probe, adding STUN is what lets us read the WAN
// mapping and NAT behaviour instead of only (masked) host candidates.
const STUN_SERVERS = [
  'stun:stun.l.google.com:19302',
  'stun:stun.cloudflare.com:3478',
];
let _rtc = { ready: false, ts: 0, locals: [], mdns: 0, ifaces: 0, publics: [], ports: [] };
function _isPrivate(ip) {
  // RFC1918 + link-local + CGNAT (100.64/10, common on carrier/Starlink networks).
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip);
}

async function probeWebRTC(timeoutMs = 2500) {
  if (_rtc.ready && Date.now() - _rtc.ts < 60000) return _rtc;
  return new Promise((resolve) => {
    const locals = new Set(), mdns = new Set(), publics = new Set(), ports = new Set();
    let pc, settled = false;
    const finish = () => {
      if (settled) return; settled = true;
      try { pc && pc.close(); } catch (e) {}
      _rtc = { ready: true, ts: Date.now(),
               locals: [...locals], mdns: mdns.size, ifaces: locals.size + mdns.size,
               publics: [...publics], ports: [...ports] };
      resolve(_rtc);
    };
    try { pc = new RTCPeerConnection({ iceServers: STUN_SERVERS.map(urls => ({ urls })) }); }
    catch (e) { return finish(); }
    try { pc.createDataChannel('probe'); } catch (e) {}
    pc.onicecandidate = (e) => {
      if (!e || !e.candidate) return finish();
      // candidate:<foundation> <comp> <proto> <prio> <ADDR> <PORT> typ <type> ...
      const parts = (e.candidate.candidate || '').split(' ');
      const addr = parts[4] || '', port = +parts[5] || 0;
      const ti = parts.indexOf('typ');
      const typ = ti >= 0 ? parts[ti + 1] : '';
      if (/\.local$/i.test(addr)) { mdns.add(addr.toLowerCase()); return; }  // masked interface
      if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(addr)) return;                     // ignore IPv6 for the topology math
      if (typ === 'host') locals.add(addr);
      else if (typ === 'srflx' || typ === 'prflx') { publics.add(addr); if (port) ports.add(port); }
    };
    pc.createOffer().then(o => pc.setLocalDescription(o)).catch(finish);
    setTimeout(finish, timeoutMs);
  });
}

function classifyNAT(r) {
  if (!r.publics.length) return { txt: tt(r.ifaces ? 'UDP blocked' : 'Hidden'), ok: false };
  if (r.locals.some(ip => !_isPrivate(ip) && r.publics.includes(ip))) return { txt: tt('Open — no NAT'), ok: true };
  if (r.publics.length > 1) return { txt: tt('Symmetric (multi-WAN)'), ok: true };
  if (r.ports.length > 1) return { txt: tt('Symmetric NAT'), ok: true };   // mapping changed per STUN server
  return { txt: tt('Cone NAT'), ok: true };                                // same external port = endpoint-independent
}

async function detectLAN() {
  const r = await probeWebRTC();
  const set = (id, dotId, text, cls, title) => {
    const el = $(id), dot = $(dotId);
    if (el) { el.textContent = text; if (title != null) el.title = title; }
    if (dot) dot.className = 'status-dot ' + cls;
  };

  // LAN IP (numeric if the browser leaked one; otherwise flag the mDNS mask).
  const lan = r.locals.find(_isPrivate) || r.locals[0] || null;
  if (lan) set('lanip', 'dotLan', r.locals.length > 1 ? `${lan} +${r.locals.length - 1}` : lan, 'success', r.locals.join(', '));
  else set('lanip', 'dotLan', tt('mDNS masked'), 'unknown', 'Browsers hide the LAN IP behind a random .local mDNS name for privacy.');

  // NAT type, with a WebRTC-public-IP vs HTTP-WAN cross-check (VPN/proxy leak).
  const nat = classifyNAT(r);
  const wanEl = $('ipv4');
  const wan = wanEl && /^\d{1,3}(\.\d{1,3}){3}$/.test(wanEl.textContent.trim()) ? wanEl.textContent.trim() : null;
  const rtcPub = r.publics[0] || null;
  let natTxt = nat.txt, natCls = nat.ok ? 'success' : 'unknown', natTitle;
  if (rtcPub) {
    if (wan && rtcPub !== wan) {
      natTxt += ' ⚠'; natCls = 'fail';
      natTitle = `WebRTC exposes ${rtcPub}, but the WAN address is ${wan} — VPN/proxy split-tunnel or a WebRTC leak.`;
    } else {
      natTitle = `Public via WebRTC: ${rtcPub}${wan ? ' — matches WAN' : ''}`;
    }
  } else {
    natTitle = 'No STUN reflexive candidate — UDP is blocked or WebRTC is restricted by the browser.';
  }
  set('natType', 'dotNat', natTxt, natCls, natTitle);

  // Interface / path count — a topology signal that survives mDNS masking.
  const n = r.ifaces;
  const desc = [r.locals.length && `${r.locals.length} numeric`, r.mdns && `${r.mdns} masked`].filter(Boolean).join(' + ');
  set('netPaths', 'dotPaths', n ? `${n} iface${n > 1 ? 's' : ''}` : '—', n ? 'success' : 'unknown',
      n ? `${n} local interface path(s) seen by WebRTC${desc ? ` (${desc})` : ''}. More than one usually means a VPN/virtual adapter or multi-homing.`
        : 'No interface candidates surfaced.');
}

// CLOCK — this computer's clock against the server's, from the Date header of
// one request to this page's own origin. The header counts whole seconds, so
// anything within two of them is "in sync". A clock minutes out breaks HTTPS,
// two-factor codes and logins in ways that look like something else.
function spanText(sec) {
  sec = Math.round(Math.abs(sec));
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return h ? `${h} h ${m} min` : m ? `${m} min ${s} s` : `${s} s`;
}
async function checkClock() {
  const el = $('sysClock');
  if (!el) return;
  try {
    const t0 = Date.now();
    const r = await fetch(window.location.origin + window.location.pathname + '?_c=' + t0, { method: 'HEAD', cache: 'no-store' });
    const t1 = Date.now(), d = r.headers.get('Date');
    if (!d) throw new Error('no Date');
    const off = (t0 + t1) / 2 - Date.parse(d) - 500;   // the header is truncated to the second: +0.5 s on average
    el.textContent = Math.abs(off) <= 2000 ? tt('In sync') : tt(off > 0 ? 'Ahead by {t}' : 'Behind by {t}').replace('{t}', spanText(off / 1000));
    el.title = `Server: ${new Date(Date.parse(d)).toISOString()}\nThis computer: ${new Date((t0 + t1) / 2).toISOString()}`;
  } catch (e) { el.textContent = '--'; }
}

async function runNetwork() {
  await Promise.all([detectIPs(), detectISP()]);
  await detectLAN();   // runs after detectIPs so #ipv4 is populated for the WebRTC-vs-WAN leak check
  await checkPing();
  await Promise.all([runSpeedTest(), checkClock()]);
  stampLastCheck();
  // The page's TOPS measurement waits for this: run together, the two would
  // slow each other down and both numbers would be wrong.
  document.dispatchEvent(new Event('carino:network-done'));
}

// MODULE: REACHABILITY
// Well-known endpoints probed from the visitor's browser to tell apart "I'm
// offline", "my DNS is broken", "this site is blocked/geo-fenced by my network
// or VPN", and "Carino's own infra is down". Chosen so the FAILURE PATTERN is
// diagnostic:
//   - The four public resolvers are raw IPs, so they answer even when DNS is
//     broken: those up + the domains down => a DNS problem, not a dead link.
//   - Google / GitHub / the cloud fronts are the usual casualties of corporate
//     filters, censorship and VPN geo-fencing.
//   - carino.systems is our own infrastructure.
// no-cors fetches resolve opaquely when reachable and reject otherwise, so we
// only learn up/down + latency (never the HTTP status) — which is all we need.
// Each card shows just a status dot + name; the resolved IP + latency stay in the
// DOM for the PNG export and the hover title. IPs for hostname targets come from
// a DNS-over-HTTPS lookup (Cloudflare DoH, Google DoH fallback) so a wrong/blank
// IP flags a DNS problem or hijack independently of whether the site answers.
// The regional flagships (Baidu/Yandex/Yahoo Japan/Wikipedia/Mercado Libre) double
// as censorship canaries AND latency anchors: e.g. Baidu up while Google is down =>
// behind the Great Firewall (Yahoo Japan up + Baidu up but Google down sharpens
// that to "specifically China", not just "East Asia reachable"). From far away they
// read "slow" (white), so the colour spread reflects your routing/geography.
// For the full 50-site sweep and the extended diagnostics, see test.carino.systems.
const REACH_TARGETS = [
  { name: "Cloudflare DNS", host: "1.1.1.1",             ip: "1.1.1.1" },
  { name: "Google DNS",     host: "8.8.8.8",             ip: "8.8.8.8" },
  { name: "Quad9 DNS",      host: "9.9.9.9",             ip: "9.9.9.9" },
  { name: "OpenDNS",        host: "208.67.222.222",      ip: "208.67.222.222" },
  { name: "Google",         host: "google.com" },
  { name: "Cloudflare",     host: "cloudflare.com" },
  { name: "AWS Cloud",      host: "aws.amazon.com" },
  { name: "Azure Cloud",    host: "azure.microsoft.com" },
  { name: "Baidu",          host: "baidu.com" },           // China / Great-Firewall discriminator
  { name: "Yandex",         host: "yandex.com" },          // Russia sphere
  { name: "Yahoo Japan",    host: "yahoo.co.jp" },         // Japan flagship
  { name: "Wikipedia",      host: "wikipedia.org" },       // regime-agnostic censorship canary
  { name: "Mercado Libre",  host: "mercadolibre.com.mx" }, // Latin America anchor
  { name: "GitHub",         host: "github.com" },
  { name: "Carino.systems", host: "carino.systems" },
];
const HIGH_MS = 500;   // above this a reachable target's dot goes white ("slow") instead of gold
let reachLastRun = 0;

async function resolveIP(host, timeoutMs = 5000) {
  const pick = (j) => {
    const a = (j && j.Answer || []).find(x => x.type === 1); // A record
    return a ? a.data : null;
  };
  for (const url of [
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=A`,
    `https://dns.google/resolve?name=${encodeURIComponent(host)}&type=A`,
  ]) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetch(url, { headers: { accept: 'application/dns-json' }, cache: 'no-store', signal: ctrl.signal });
      const ip = pick(await r.json());
      if (ip) return ip;
    } catch (e) { /* try next resolver */ } finally { clearTimeout(t); }
  }
  return null;
}

async function probeHost(host, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  const start = performance.now();
  try {
    await fetch(`https://${host}/favicon.ico`, { mode: "no-cors", cache: "no-store", signal: ctrl.signal });
    return Math.round(performance.now() - start);
  } finally { clearTimeout(t); }
}

function buildReachRows() {
  const list = $('reachList');
  if (!list || list.childElementCount) return;
  for (let i = 0; i < REACH_TARGETS.length; i++) {
    const tgt = REACH_TARGETS[i];
    const cell = document.createElement('div');
    cell.className = 'reach-cell';
    cell.id = `rcell-${i}`;
    cell.title = tgt.name;
    const dot = document.createElement('span');
    dot.className = 'status-dot unknown';
    dot.id = `rdot-${i}`;
    const lbl = document.createElement('span');
    lbl.className = 'lbl';
    lbl.textContent = tgt.name;
    const ms = document.createElement('span');
    ms.className = 'ms'; ms.id = `rms-${i}`; ms.textContent = '—';
    // Hidden by CSS — retained only so the PNG export can print the full IP.
    const ip = document.createElement('span');
    ip.className = 'ip'; ip.id = `rip-${i}`; ip.textContent = '—';
    cell.append(dot, lbl, ms, ip);
    list.appendChild(cell);
  }
}

async function checkReach(force = false) {
  const list = $('reachList');
  const count = $('reachCount');
  if (!list) return;
  if (!force && Date.now() - reachLastRun < 60000) return;
  reachLastRun = Date.now();
  buildReachRows();

  let up = 0, done = 0;
  const bump = () => {
    done++;
    if (count) count.textContent = done < REACH_TARGETS.length ? `${up}/${done}` : `${up}/${REACH_TARGETS.length} up`;
  };
  if (count) count.textContent = "0/" + REACH_TARGETS.length;
  await Promise.all(REACH_TARGETS.map(async (tgt, i) => {
    const cell = $(`rcell-${i}`), dot = $(`rdot-${i}`), ipEl = $(`rip-${i}`), msEl = $(`rms-${i}`);
    if (dot) dot.className = 'status-dot scanning';
    if (msEl) { msEl.textContent = '...'; msEl.classList.remove('bad'); }
    if (ipEl) ipEl.textContent = '…';

    // Literal-IP targets skip the DoH lookup; hostname targets resolve via DoH so
    // a wrong/blank IP flags a DNS problem independently of reachability.
    const ipP = tgt.ip ? Promise.resolve(tgt.ip) : resolveIP(tgt.host);
    const [ipRes, msRes] = await Promise.allSettled([ipP, probeHost(tgt.host)]);
    const ipTxt = (ipRes.status === 'fulfilled' && ipRes.value) ? ipRes.value : 'no DNS';
    if (ipEl) ipEl.textContent = ipTxt;

    if (msRes.status === 'fulfilled') {
      up++;
      const ms = msRes.value;
      // Dot encodes status: gold = reachable & responsive, white = reachable but slow.
      if (dot) dot.className = 'status-dot ' + (ms > HIGH_MS ? 'slow' : 'success');
      if (msEl) msEl.textContent = ms + ' ms';
    } else {
      // No connection → grey (not red): we only know it didn't answer, not why.
      if (dot) dot.className = 'status-dot unknown';
      if (msEl) msEl.textContent = tt('down');
    }
    // Hover reveals the full detail the compact card omits.
    if (cell) cell.title = `${tgt.name} · ${ipTxt}` + (msRes.status === 'fulfilled' ? ` · ${msRes.value} ms` : ' · ' + tt('no connection'));
    bump();
  }));
  stampLastCheck();
}

// MODULE: CERTIFICATE
// /certs.json is written by baseline/certwatch.py, which a daily Forgejo workflow
// runs against every site: what each one serves, checked from outside. A page
// cannot read the certificate its own connection used, so these rows say what
// the browser SHOULD see; when the padlock disagrees, something on this device
// or network re-signed the connection (the note under the rows says so).
// Read once per session, same origin. If it cannot be read the section stays
// hidden: the rows never show a value that was not in the file.
let _certs;

function paintCerts(data) {
  const all = data && data.domains, hub = all && all['carino.systems'];
  if (!hub || !hub.sha256) return;
  const expected = data.expected_issuer || '';
  const now = Date.now();
  const names = Object.keys(all);
  // The same tests certwatch.py alerts on (classify), so this row and the
  // Certificate alert issue agree: issuer, a name that covers the site, 14+ days.
  const named = (d, san) => (san || []).some((n) => n === d || (n.startsWith('*.') && n.slice(2) === d.split('.').slice(1).join('.')));
  const off = names.filter((d) => {
    const c = all[d];
    return c.error || c.issuer_org !== expected || !(Date.parse(c.not_after) - now >= 14 * 864e5) || !named(d, c.san);
  });
  const ok = names.length - off.length;
  const set = (id, text, title) => { const el = $(id); if (el) { el.textContent = text; if (title != null) el.title = title; } };
  // After a failed check the file keeps the last certificate seen, plus the error.
  const stale = hub.error ? `\n${tt('Last certificate seen; now failing:')} ${hub.error}` : '';
  set('certIssuer', [hub.issuer_org, hub.issuer_cn].filter(Boolean).join(' '), hub.subject + stale);
  set('certUntil', String(hub.not_after).slice(0, 10), hub.not_after + stale);
  set('certSha', hub.sha256.split(':').slice(0, 8).join(':') + '…', hub.sha256 + stale);
  set('certFleet', `${ok}/${names.length} ${tt('as expected')}`,
      off.length ? off.join('\n') : `${expected}, ${tt('names the site, 14+ days left')}`);
  const dot = $('dotCert');
  if (dot) dot.className = 'status-dot ' + (off.length ? 'slow' : 'success');
  document.querySelectorAll('#diagBox [data-cert]').forEach((el) => { el.hidden = false; });
}

function loadCerts() {
  // A failed read is not cached, so the next open (or Retry) asks again.
  if (!_certs) _certs = fetchJSON('/certs.json', { timeoutMs: 6000 }).catch(() => { _certs = undefined; return null; });
  return _certs.then(paintCerts);
}

// MODULE: EXPORT SYS-STATUS AS IMAGE
// Renders the current dropdown contents to a canvas (no external libs) and
// downloads a PNG, stamped with carino.systems at the bottom.
function rowModelOf(el) {
  const l = el.querySelector('.diag-lbl'), v = el.querySelector('.diag-val');
  // The GPU row is the one value built from two stacked spans (name, then the
  // bracketed detail). Flattening its textContent ran them together into one
  // unreadable string, so join the children where there are children.
  const value = v ? (v.children.length
    ? Array.from(v.children).map((n) => n.textContent.trim()).filter(Boolean).join(' · ')
    : v.textContent.trim()) : '';
  return { type: 'row', label: l ? l.textContent.trim() : '', value: value,
           dot: dotColorOf(el.querySelector('.status-dot')) };
}

// Rows hidden by hideRow() (no such API in this engine) must not show up in the
// PNG either — the marker class is checked first because offsetParent is null
// for every child while the dropdown is closed, not only for hidden rows.
function isHiddenRow(el) {
  return el.classList.contains('diag-hidden') || el.offsetParent === null;
}

function readDiagModel() {
  const box = $('diagBox');
  const out = [];
  if (!box) return out;
  // The panel's columns are wrappers only: read what is inside them, in order.
  const flat = [];
  for (const el of box.children) {
    if (el.classList.contains('diag-cols')) { for (const c of el.children) flat.push(...(c.classList.contains('diag-col') ? c.children : [c])); }
    else flat.push(el);
  }
  for (const el of flat) {
    if (el.classList.contains('diag-actions')) continue;
    if (isHiddenRow(el)) continue;
    if (el.classList.contains('diag-section')) {
      // Positional, not first-match: the Reachability heading is two spans — the
      // translated label and the up/total count — and querySelector('span')
      // returned the label, so the export printed the heading twice and dropped
      // the count it was there to carry.
      const spans = el.querySelectorAll(':scope > span');
      out.push({ type: 'section',
                 text: (spans.length ? spans[0].textContent : el.textContent).trim(),
                 extra: spans.length > 1 ? spans[spans.length - 1].textContent.trim() : '' });
    } else if (el.classList.contains('diag-row')) {
      out.push(rowModelOf(el));
    } else if (el.classList.contains('diag-pair')) {
      // Side-by-side on screen; the PNG is a narrow single column, so unfold
      // the pair back into one row per line rather than cramming both in.
      for (const sub of el.children) { if (!isHiddenRow(sub)) out.push(rowModelOf(sub)); }
    } else if (el.id === 'reachList') {
      for (const item of el.children) {
        const l = item.querySelector('.lbl'), ip = item.querySelector('.ip'), ms = item.querySelector('.ms');
        const parts = [ip ? ip.textContent.trim() : '', ms ? ms.textContent.trim() : ''].filter(Boolean);
        out.push({ type: 'row', label: l ? l.textContent.trim() : '',
                   value: parts.join('  ·  '), dot: dotColorOf(item.querySelector('.status-dot')) });
      }
    }
  }
  return out;
}

function dotColorOf(dot) {
  if (!dot) return null;
  if (dot.classList.contains('slow')) return '#ffffff';
  if (dot.classList.contains('success')) return '#eab308';
  if (dot.classList.contains('fail')) return '#ef4444';
  if (dot.classList.contains('scanning')) return '#a3a3a3';
  return '#666666';
}

// Deliberately synchronous from the click down to a.click(): WebKit only honours
// a download that is still attached to the user gesture, so the old
// `await document.fonts.ready` plus the toBlob callback put the anchor several
// async turns away and Safari dropped the file with no error. toDataURL is
// synchronous; the fonts used here all have local fallbacks in the stack.
function exportStatusImage() {
  const rows = readDiagModel();
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const W = 460, padX = 24, padTop = 24, padBottom = 52;
  const titleH = 44, sectionH = 26, rowH = 22;
  let h = padTop + titleH;
  for (const r of rows) h += (r.type === 'section' ? sectionH : rowH);
  h += padBottom;

  const cv = document.createElement('canvas');
  cv.width = W * scale; cv.height = h * scale;
  const ctx = cv.getContext('2d');
  ctx.scale(scale, scale);
  const mono = "'IBM Plex Mono', ui-monospace, monospace";
  const disp = "'Red Hat Display', 'IBM Plex Sans', sans-serif";

  // Background + gold frame
  ctx.fillStyle = '#0b0b0b'; ctx.fillRect(0, 0, W, h);
  ctx.strokeStyle = 'rgba(234,179,8,0.3)'; ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, W - 1, h - 1);

  // Title
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#eab308'; ctx.font = '900 20px ' + disp;
  ctx.fillText('SYSTEM STATUS', padX, padTop + 20);
  ctx.fillStyle = '#a3a3a3'; ctx.font = '11px ' + mono;
  ctx.textAlign = 'right';
  ctx.fillText(new Date().toISOString().replace('T', ' ').substring(0, 19) + ' UTC', W - padX, padTop + 19);
  ctx.textAlign = 'left';

  let y = padTop + titleH;
  for (const r of rows) {
    if (r.type === 'section') {
      y += 4;
      ctx.strokeStyle = '#262626'; ctx.beginPath(); ctx.moveTo(padX, y + sectionH - 8); ctx.lineTo(W - padX, y + sectionH - 8); ctx.stroke();
      ctx.fillStyle = '#666666'; ctx.font = '700 10px ' + mono;
      ctx.fillText(r.text.toUpperCase(), padX, y + 12);
      if (r.extra) { ctx.textAlign = 'right'; ctx.fillStyle = '#a3a3a3'; ctx.fillText(r.extra, W - padX, y + 12); ctx.textAlign = 'left'; }
      y += sectionH;
    } else {
      let vx = W - padX;
      if (r.dot) {
        ctx.fillStyle = r.dot; ctx.beginPath(); ctx.arc(vx - 3, y + 6, 3, 0, Math.PI * 2); ctx.fill();
        vx -= 12;
      }
      ctx.fillStyle = '#666666'; ctx.font = '11px ' + mono;
      ctx.fillText(r.label, padX, y + 10);
      ctx.fillStyle = r.value === 'blocked' ? '#ef4444' : '#ffffff'; ctx.font = '11px ' + mono;
      ctx.textAlign = 'right';
      ctx.fillText(r.value, vx, y + 10);
      ctx.textAlign = 'left';
      y += rowH;
    }
  }

  // Footer wordmark
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eab308'; ctx.font = '900 15px ' + disp;
  ctx.fillText('carino.systems', W / 2, h - 22);
  ctx.textAlign = 'left';

  const a = document.createElement('a');
  a.href = cv.toDataURL('image/png');
  a.download = 'carino-sysstatus-' + Math.floor(Date.now() / 1000) + '.png';
  document.body.appendChild(a); a.click(); a.remove();
}

// The panel as plain text, for pasting into a message or a ticket: one line
// per row, labels padded so the values line up, sections in capitals.
function statusText() {
  const rows = readDiagModel();
  const w = Math.max(0, ...rows.filter(r => r.type !== 'section').map(r => r.label.length));
  const lines = [tt('Sys. Status') + ' — carino.systems — ' + new Date().toISOString().replace('T', ' ').substring(0, 19) + ' UTC'];
  for (const r of rows) {
    if (r.type === 'section') lines.push('', (r.text.toUpperCase() + (r.extra ? '  ' + r.extra : '')).trim());
    else lines.push((r.label + ':').padEnd(w + 2) + r.value);
  }
  return lines.join('\n') + '\n';
}
function copyStatusText() {
  const text = statusText(), btn = $('copyStatus'), label = btn && btn.querySelector('span');
  const said = (ok) => {
    if (!label) return;
    const was = label.textContent;
    label.textContent = tt(ok ? 'Copied' : 'Could not copy');
    setTimeout(() => { label.textContent = was; }, 1800);
  };
  // The clipboard API needs a secure page; the old way still works where it is missing.
  const fallback = () => {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove(); said(ok);
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(() => said(true), fallback);
  else fallback();
}

// SCREENS, IN DETAIL — asks for the Window Management permission once, when
// Details is pressed, never on its own.
let screensListed = false;
async function listScreens() {
  const el = $('sysScreens'), btn = $('screensMore');
  try {
    const d = await window.getScreenDetails();
    const each = d.screens.map((sc) => `${sc.width}×${sc.height} @${+(sc.devicePixelRatio || 1).toFixed(2)}×` +
      (sc.isPrimary ? ' ' + tt('main') : '') + (sc.isInternal ? ' ' + tt('built-in') : ''));
    el.textContent = `${d.screens.length} · ${each.join(' · ')}`;
    el.title = each.join('\n');
    screensListed = true;
    if (btn) btn.hidden = true;
  } catch (e) { if (btn) btn.textContent = tt('Not allowed'); }
}

// REFRESH RATE — frames counted over one second while the panel is open
// (requestAnimationFrame only runs for a page on screen), rounded to the
// nearest common rate.
let refreshMeasured = false;
function measureRefresh() {
  const el = $('sysRefresh');
  if (!el || refreshMeasured) return;
  refreshMeasured = true;
  let n = 0, t0 = 0;
  const step = (t) => {
    if (!t0) t0 = t;
    if (t - t0 < 1000) { n++; requestAnimationFrame(step); return; }
    const hz = n * 1000 / (t - t0);
    const common = [30, 48, 50, 60, 75, 90, 100, 120, 144, 165, 175, 180, 200, 240, 360];
    const near = common.reduce((a, b) => Math.abs(b - hz) < Math.abs(a - hz) ? b : a);
    el.textContent = `${Math.abs(near - hz) <= 3 ? near : Math.round(hz)} Hz`;
    el.title = `${hz.toFixed(1)} frames a second, measured`;
  };
  requestAnimationFrame(step);
}

// INIT
// The network sweep is roughly 26 cross-origin requests plus a bandwidth test
// that pulls 1 MB — 25 MB on a fast link — into a Blob in memory. This page is
// the hub's front door and most visitors arrive on a phone and never open the
// panel, so none of that fires until they do. Only detectSystem() runs eagerly:
// it is local, cheap and touches no network.
let netSwept = false;

const retryBtn = $('retryNetwork');
if(retryBtn) retryBtn.addEventListener("click", () => { netSwept = true; runNetwork(); checkReach(true); loadCerts(); refreshMeasured = false; measureRefresh(); });

const exportBtn = $('exportStatus');
if(exportBtn) exportBtn.addEventListener("click", exportStatusImage);
const screensBtn = $('screensMore');
if (screensBtn) screensBtn.addEventListener('click', listScreens);
const copyBtn = $('copyStatus');
if (copyBtn) copyBtn.addEventListener('click', copyStatusText);

// First open runs the full sweep; every later open only re-probes reachability,
// which checkReach() throttles to once a minute on its own. Closed panel = no
// traffic at all. index.html binds toggleDiag to this button first (its inline
// script runs before this file), so the open state is already current here.
const statusToggleBtn = document.querySelector('.status-toggle');
if (statusToggleBtn) statusToggleBtn.addEventListener("click", () => {
  const box = $('diagBox');
  if (!box || !box.classList.contains('open')) return;
  if (!netSwept) { netSwept = true; runNetwork(); }
  measureRefresh();
  checkReach();
  loadCerts();
});

detectSystem();

// …and again once the deferred scripts have run. The pass above happens at parse
// time, before carino-lang.js has resolved the locale or i18n.js has defined t(),
// so every value it writes ("Logical Cores", "Charging", "Masked", the GPU class)
// lands in English — and for a visitor whose language was auto-detected rather
// than switched by hand, no carino:langchange event ever fires to correct it.
// detectSystem() is idempotent: the GPU probe is cached and the battery listeners
// are bound once.
document.addEventListener('DOMContentLoaded', () => { detectSystem(); });

// The hardware rows are written once, at parse time — before carino-lang.js has
// even defined window.CarinoLang — so re-detect on a language switch to pull
// their values ("N/A", "Masked", "Charging"…) into the new locale. Purely local
// detection: no network probe is repeated here.
// The Fleet row's "as expected" is repainted from the cached file, if it was read.
window.addEventListener('carino:langchange', () => { detectSystem(); if (_certs) loadCerts(); });