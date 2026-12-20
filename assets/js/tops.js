// @license magnet:?xt=urn:btih:0b31508aeb0634b347b8270c7bee4d411b5d4109&dn=agpl-3.0.txt AGPL-3.0-or-later
/* How much compute this machine has, measured in the page: Sys. Status's
   Compute rows.

   TOPS is trillions of operations a second. A browser cannot reach an NPU, so
   this measures what it can, and says which it measured:
   - GPU: WebGPU multiplies two 2048×2048 matrices again and again (a tiled
     compute shader), in 32-bit floats and, where the GPU offers them, 16-bit
     floats. One multiply is 2·N³ operations; the time is the GPU's own.
   - CPU: one worker per core runs a WebAssembly loop of 128-bit vector
     multiply-adds (four 32-bit floats at a time) for about a second. Where a
     browser has no WebAssembly SIMD it falls back to plain JavaScript, which
     shows far less, and says so.
   - Memory: up to eight workers copy 32 MB blocks for half a second; every
     byte is read once and written once. A language model reads all its
     weights for every word it writes, so this sets its speed.
   - NPU: WebNN, where the browser has it, and which of NPU, GPU and CPU it
     offers. A browser without WebNN has no way to an NPU.
   - AI models: which sizes of a llama.cpp model (GGUF, Q4_K_M) fit in the
     memory the browser reports, and about how many tokens a second the
     memory allows for an 8B one. A discrete GPU's own memory cannot be read
     from a page, so this is the system memory alone.
   Nothing is sent anywhere. It runs when Sys. Status is first opened, and
   again with Retry. */
(function () {
  'use strict';
  var N = 2048, TILE = 16;
  function shader(f16) {
    var T = f16 ? 'f16' : 'f32';
    return (f16 ? 'enable f16;\n' : '') +
      '@group(0) @binding(0) var<storage, read> A: array<' + T + '>;\n' +
      '@group(0) @binding(1) var<storage, read> B: array<' + T + '>;\n' +
      '@group(0) @binding(2) var<storage, read_write> C: array<' + T + '>;\n' +
      'const N: u32 = ' + N + 'u;\nconst TS: u32 = ' + TILE + 'u;\n' +
      'var<workgroup> tA: array<array<' + T + ', ' + TILE + '>, ' + TILE + '>;\n' +
      'var<workgroup> tB: array<array<' + T + ', ' + TILE + '>, ' + TILE + '>;\n' +
      '@compute @workgroup_size(' + TILE + ', ' + TILE + ')\n' +
      'fn main(@builtin(global_invocation_id) g: vec3<u32>, @builtin(local_invocation_id) l: vec3<u32>) {\n' +
      '  var acc: ' + T + ' = ' + T + '(0);\n' +
      '  for (var k: u32 = 0u; k < N; k = k + TS) {\n' +
      '    tA[l.y][l.x] = A[g.y * N + k + l.x];\n' +
      '    tB[l.y][l.x] = B[(k + l.y) * N + g.x];\n' +
      '    workgroupBarrier();\n' +
      '    for (var i: u32 = 0u; i < TS; i = i + 1u) { acc = acc + tA[l.y][i] * tB[i][l.x]; }\n' +
      '    workgroupBarrier();\n' +
      '  }\n' +
      '  C[g.y * N + g.x] = acc;\n' +
      '}\n';
  }
  async function gpuRun(device, f16) {
    var bytes = N * N * (f16 ? 2 : 4);
    var usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    var a = device.createBuffer({ size: bytes, usage: usage }), b = device.createBuffer({ size: bytes, usage: usage });
    var c = device.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE });
    var fill = f16 ? new Uint16Array(N * N).fill(0x3c00) : new Float32Array(N * N).fill(1);   // all ones
    device.queue.writeBuffer(a, 0, fill); device.queue.writeBuffer(b, 0, fill);
    var pipe = await device.createComputePipelineAsync({ layout: 'auto', compute: { module: device.createShaderModule({ code: shader(f16) }), entryPoint: 'main' } });
    var bind = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [a, b, c].map(function (buf, i) { return { binding: i, resource: { buffer: buf } }; }) });
    function pass(reps) {
      var enc = device.createCommandEncoder();
      for (var r = 0; r < reps; r++) {
        var p = enc.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, bind);
        p.dispatchWorkgroups(N / TILE, N / TILE); p.end();
      }
      device.queue.submit([enc.finish()]);
      return device.queue.onSubmittedWorkDone();
    }
    await pass(1);                                                  // warm up: compile and first run
    var reps = 2, secs = 0;
    for (;;) {                                                      // grow the batch until it takes ~0.4 s
      var t = performance.now(); await pass(reps); secs = (performance.now() - t) / 1000;
      if (secs > 0.4 || reps >= 256) break;
      reps = Math.min(256, Math.ceil(reps * Math.max(2, 0.5 / Math.max(secs, 0.001))));
    }
    [a, b, c].forEach(function (x) { x.destroy(); });
    return 2 * Math.pow(N, 3) * reps / secs;                         // operations a second
  }
  async function gpu() {
    if (!navigator.gpu) return { error: 'WebGPU is not available in this browser' };
    var adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return { error: 'No GPU adapter' };
    var f16ok = adapter.features.has('shader-f16');
    var device = await adapter.requestDevice({ requiredFeatures: f16ok ? ['shader-f16'] : [] });
    var out = { fp32: await gpuRun(device, false) };
    if (f16ok) { try { out.fp16 = await gpuRun(device, true); } catch (e) { /* the FP32 number stands */ } }
    var info = adapter.info || {};
    out.name = [info.vendor, info.architecture || info.description].filter(Boolean).join(' ');
    device.destroy();
    return out;
  }
  /* The CPU loop, as WebAssembly bytes (no toolchain needed): run(n) does n
     rounds of 4 × 8 independent f32x4 multiply-adds — eight accumulators so the
     vector units stay busy — and returns a lane of the sum so nothing is
     optimised away. 256 floating-point operations a round. */
  var OPS_PER_ROUND = 256;
  function simdModule() {
    var f32 = function (v) { var b = new Uint8Array(new Float32Array([v]).buffer); return [0x43, b[0], b[1], b[2], b[3]]; };
    var SPLAT = [0xfd, 0x13], MUL = [0xfd, 0xe6, 0x01], ADD = [0xfd, 0xe4, 0x01];
    var body = [0x01, 0x0a, 0x7b];                                   // locals: 10 × v128 (1–8 sums, 9 m, 10 c)
    body = body.concat(f32(0.9999), SPLAT, [0x21, 9], f32(0.0001), SPLAT, [0x21, 10]);
    for (var i = 1; i <= 8; i++) body = body.concat(f32(i * 0.01), SPLAT, [0x21, i]);
    body.push(0x03, 0x40);                                            // loop
    for (var r = 0; r < 4; r++) for (var j = 1; j <= 8; j++) body = body.concat([0x20, j, 0x20, 9], MUL, [0x20, 10], ADD, [0x21, j]);
    body.push(0x20, 0, 0x41, 1, 0x6b, 0x22, 0, 0x0d, 0, 0x0b);        // n = n - 1; if n, loop again; end
    body.push(0x20, 1);
    for (var k = 2; k <= 8; k++) body = body.concat([0x20, k], ADD);
    body.push(0xfd, 0x1f, 0, 0x0b);                                   // f32x4.extract_lane 0; end
    var leb = function (n) { var o = []; do { var b = n & 0x7f; n >>>= 7; o.push(n ? b | 0x80 : b); } while (n); return o; };
    var fn = leb(body.length).concat(body);
    var sec = function (id, bytes) { return [id].concat(leb(bytes.length), bytes); };
    return new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]
      .concat(sec(1, [1, 0x60, 1, 0x7f, 1, 0x7d]), sec(3, [1, 0]), sec(7, [1, 3, 0x72, 0x75, 0x6e, 0, 0]), sec(10, [1].concat(fn))));
  }
  function cpu() {
    var n = Math.max(1, Math.min(64, navigator.hardwareConcurrency || 4)), ms = 1000;
    var bytes = simdModule(), simd = typeof WebAssembly === 'object' && WebAssembly.validate(bytes);
    var src = simd
      ? 'onmessage=async function(e){var m=await WebAssembly.instantiate(e.data.bytes),run=m.instance.exports.run,it=0,end;' +
        'run(1000);end=performance.now()+e.data.ms;while(performance.now()<end){run(50000);it+=50000;}postMessage(it*' + OPS_PER_ROUND + ');}'
      : 'onmessage=function(e){var a=new Float64Array(64),b=1.0000001,c=0.9999999,ops=0,end=performance.now()+e.data.ms;' +
        'for(var i=0;i<64;i++)a[i]=i*1e-3;' +
        'while(performance.now()<end){for(var r=0;r<2000;r++){for(var i=0;i<64;i++)a[i]=a[i]*b+c;}ops+=2000*64*2;}' +
        'postMessage(ops+a[3]*0);}';
    var url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    return Promise.all(Array.from({ length: n }, function () {
      return new Promise(function (res, rej) {
        var w = new Worker(url);
        w.onmessage = function (e) { w.terminate(); res(e.data); };
        w.onerror = function (e) { w.terminate(); rej(e); };
        w.postMessage({ bytes: bytes, ms: ms });
      });
    })).then(function (ops) {
      URL.revokeObjectURL(url);
      return { ops: ops.reduce(function (x, y) { return x + y; }, 0) / (ms / 1000), threads: n, simd: simd };
    });
  }
  function memory() {
    var n = Math.max(1, Math.min(8, navigator.hardwareConcurrency || 4)), ms = 500;
    var src = 'onmessage=function(e){var a=new Float64Array(4194304),b=new Float64Array(4194304),k=0,end;' +
      'for(var i=0;i<a.length;i+=512)a[i]=i;b.set(a);end=performance.now()+e.data;' +
      'while(performance.now()<end){(k&1?a:b).set(k&1?b:a);k++;}postMessage(k*a.byteLength*2);}';
    var url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    return Promise.all(Array.from({ length: n }, function () {
      return new Promise(function (res, rej) {
        var w = new Worker(url);
        w.onmessage = function (e) { w.terminate(); res(e.data); };
        w.onerror = function (e) { w.terminate(); rej(e); };
        w.postMessage(ms);
      });
    })).then(function (bytes) {
      URL.revokeObjectURL(url);
      return { bps: bytes.reduce(function (x, y) { return x + y; }, 0) / (ms / 1000), threads: n };
    });
  }
  async function webnn() {
    if (!navigator.ml || !navigator.ml.createContext) return null;
    var out = [];
    for (var t of ['npu', 'gpu', 'cpu']) {
      try { await navigator.ml.createContext({ deviceType: t }); out.push(t.toUpperCase()); } catch (e) { /* not offered */ }
    }
    return out;
  }
  // About how many tokens a second an 8B model at Q4 would write: each one reads
  // the 4.9 GB of weights once, at about 70 % of the copy speed measured above.
  function tokens(bps) { return bps ? bps * 0.7 / 4.9e9 : 0; }

  /* Which llama.cpp model sizes fit: a Q4_K_M GGUF's file size, plus about 15 %
     for the context, against three quarters of the memory (the rest is the
     system's). */
  var MODELS = [['3B', 2.0], ['8B', 4.9], ['14B', 9.0], ['32B', 19.9], ['70B', 42.5]];
  function fit(ramGB) {
    if (!ramGB) return null;
    var room = ramGB * 0.75, ok = MODELS.filter(function (m) { return m[1] * 1.15 <= room; });
    return { ram: ramGB, largest: ok.length ? ok[ok.length - 1][0] : '', all: MODELS.map(function (m) { return { size: m[0], fits: m[1] * 1.15 <= room }; }) };
  }
  // 1.23 TOPS, or 456 GOPS below one trillion.
  function fmt(x) { return x >= 1e12 ? (x / 1e12).toFixed(x >= 1e13 ? 1 : 2) + ' TOPS' : Math.round(x / 1e9) + ' GOPS'; }
  window.CarinoTops = { gpu: gpu, cpu: cpu, memory: memory, webnn: webnn, tokens: tokens, fit: fit, fmt: fmt };
})();
// @license-end
