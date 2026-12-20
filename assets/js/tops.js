// @license magnet:?xt=urn:btih:0b31508aeb0634b347b8270c7bee4d411b5d4109&dn=agpl-3.0.txt AGPL-3.0-or-later
/* How much compute this machine has, measured in the page: Sys. Status's
   Compute rows.

   TOPS is trillions of operations a second. A browser cannot reach an NPU, so
   this measures what it can, and says which it measured:
   - GPU: WebGPU multiplies two 2048×2048 matrices again and again (a tiled
     compute shader), in 32-bit floats and, where the GPU offers them, 16-bit
     floats. One multiply is 2·N³ operations; the time is the GPU's own.
   - CPU: one worker per core runs multiply-adds for about a second. This is
     plain JavaScript, so it shows far less than the CPU's vector peak; it is
     there to compare machines, not to quote.
   Nothing is sent anywhere. It runs only when Measure is pressed. */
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
  function cpu() {
    var n = Math.max(1, Math.min(32, navigator.hardwareConcurrency || 4));
    var src = 'onmessage=function(e){var a=new Float64Array(64),b=1.0000001,c=0.9999999,ops=0,end=performance.now()+e.data;' +
      'for(var i=0;i<64;i++)a[i]=i*1e-3;' +
      'while(performance.now()<end){for(var r=0;r<2000;r++){for(var i=0;i<64;i++)a[i]=a[i]*b+c;}ops+=2000*64*2;}' +
      'postMessage(ops+a[3]*0);}';
    var url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    var ms = 1000;
    return Promise.all(Array.from({ length: n }, function () {
      return new Promise(function (res) { var w = new Worker(url); w.onmessage = function (e) { w.terminate(); res(e.data); }; w.postMessage(ms); });
    })).then(function (ops) {
      URL.revokeObjectURL(url);
      return { ops: ops.reduce(function (x, y) { return x + y; }, 0) / (ms / 1000), threads: n };
    });
  }
  // 1.23 TOPS, or 456 GOPS below one trillion.
  function fmt(x) { return x >= 1e12 ? (x / 1e12).toFixed(x >= 1e13 ? 1 : 2) + ' TOPS' : Math.round(x / 1e9) + ' GOPS'; }
  window.CarinoTops = { gpu: gpu, cpu: cpu, fmt: fmt };
})();
// @license-end
