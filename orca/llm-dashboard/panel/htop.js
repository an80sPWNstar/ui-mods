window.renderHtop = function (root, snap, hist, onScan) {
  if (!document.getElementById('htop-style')) {
    var style = document.createElement('style');
    style.id = 'htop-style';
    style.textContent = [
      '.htop{background:#060A12;color:rgba(255,255,255,0.92);font:12px "Segoe UI",system-ui,sans-serif;padding:6px 8px;display:flex;flex-direction:column;gap:6px;box-sizing:border-box}',
      '.htop .card{margin:0}',
      '.htop .card{background:linear-gradient(145deg,rgba(255,255,255,0.045) 0%,rgba(255,255,255,0.02) 100%);border:1px solid rgba(255,255,255,0.10);border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,0.4),0 0 1px rgba(255,255,255,0.05) inset;padding:7px 9px}',
      '.htop .card-head{display:flex;align-items:baseline;gap:8px;margin-bottom:4px;white-space:nowrap;min-width:0}',
      '.htop .card-title{min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:rgba(255,255,255,0.50)}',
      '.htop .card-val{margin-left:auto;font-family:"Cascadia Code","Consolas","Courier New",monospace;font-size:15px;font-weight:600}',
      '.htop .sub{color:rgba(255,255,255,0.25);font-size:11px;font-family:"Cascadia Code","Consolas","Courier New",monospace}',
      '.htop canvas.graph{width:100%;height:36px;display:block;border-radius:6px;background:rgba(0,0,0,0.25);border:1px solid rgba(255,255,255,0.06)}',
      '.htop .legend{font-family:"Cascadia Code","Consolas","Courier New",monospace;font-size:10px;color:rgba(255,255,255,0.50);display:flex;gap:12px;margin-top:2px;align-items:center}',
      '.htop .legend-item{display:flex;align-items:center;gap:4px}',
      '.htop .legend-swatch{width:8px;height:8px;border-radius:2px;display:inline-block}',
      '.htop .bar-row{display:flex;align-items:center;gap:8px;margin-top:3px}',
      '.htop .lbl{width:44px;color:rgba(255,255,255,0.50);font-size:11px;font-family:"Cascadia Code","Consolas","Courier New",monospace}',
      '.htop .bar-track{flex:1;height:9px;border-radius:4px;background:rgba(255,255,255,0.05);overflow:hidden}',
      '.htop .bar-fill{height:100%;border-radius:4px}',
      '.htop .num{min-width:72px;text-align:right;font-family:"Cascadia Code","Consolas","Courier New",monospace;font-size:11px;color:rgba(255,255,255,0.50)}',
      '.htop .gpu-grid{margin-top:4px;display:grid;grid-template-columns:44px 1fr 40px;gap:1px 8px;font-family:"Cascadia Code","Consolas","Courier New",monospace;font-size:11px;align-items:center}',
      '.htop .slot-row{display:grid;grid-template-columns:44px 1fr 58px 60px;gap:6px;font-family:"Cascadia Code","Consolas","Courier New",monospace;font-size:11px;align-items:center;margin-top:1px}',
      '.htop .two-col{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
      '.htop .two-col .card-title{letter-spacing:1px}',
      '.htop .dot{width:7px;height:7px;border-radius:50%;display:inline-block;flex-shrink:0}',
      '.htop .status-line{display:flex;align-items:center;gap:6px;font-family:"Cascadia Code","Consolas","Courier New",monospace;font-size:11px;margin-top:1px}',
      '.htop .scan-btn{font-family:"Cascadia Code","Consolas","Courier New",monospace;font-size:10px;padding:1px 8px;border:1px solid rgba(255,255,255,0.10);border-radius:10px;background:transparent;color:rgba(255,255,255,0.50);cursor:pointer;margin-left:auto}',
      '.htop .scan-btn:hover{color:rgba(255,255,255,0.92)}',
      '.htop .scan-btn:disabled{opacity:0.4;cursor:default}'
    ].join('\n');
    document.head.appendChild(style);
  }

  var COL_CPU = '#4C9AFF';
  var COL_MEM = '#F5A623';
  var COL_TEMP = '#FF4757';
  var COL_UTIL = '#00D4AA';
  var COL_NORMAL = '#00D4AA';
  var COL_WARNING = '#FFC857';
  var COL_CRITICAL = '#FF4757';
  // Status dots for ComfyUI ports and CPU models: red off, orange idle, green working.
  var DOT_OFF = '#FF4757';
  var DOT_IDLE = '#FF9500';
  var DOT_ACTIVE = '#4ADE80';
  var COL_TEXT_SEC = 'rgba(255,255,255,0.50)';
  var COL_TEXT_DIM = 'rgba(255,255,255,0.25)';

  function pctColor(p) {
    if (p == null) return COL_TEXT_DIM;
    if (p < 60) return COL_NORMAL;
    if (p < 85) return COL_WARNING;
    return COL_CRITICAL;
  }

  function tempColor(t) {
    if (t == null) return COL_TEXT_DIM;
    if (t < 70) return COL_NORMAL;
    if (t < 85) return COL_WARNING;
    return COL_CRITICAL;
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function ctxShort(n) {
    return n >= 1024 ? Math.round(n / 1024) + 'k' : String(n);
  }

  function el(tag, cls) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    return e;
  }

  function makeBarRow(label, pct, fillColor, numText, numColor, fillOpacity) {
    var row = el('div', 'bar-row');
    var lbl = el('span', 'lbl');
    lbl.textContent = label;
    row.appendChild(lbl);
    var track = el('div', 'bar-track');
    var fill = el('div', 'bar-fill');
    var w = pct != null ? clamp(pct, 0, 100) : 0;
    fill.style.width = w + '%';
    fill.style.background = fillColor;
    if (fillOpacity != null) fill.style.opacity = String(fillOpacity);
    track.appendChild(fill);
    row.appendChild(track);
    var num = el('span', 'num');
    num.textContent = numText;
    if (numColor) num.style.color = numColor;
    row.appendChild(num);
    return row;
  }

  function drawGraph(canvas, seriesList) {
    var dpr = window.devicePixelRatio || 1;
    var cssW = canvas.clientWidth || 300;
    var cssH = 36;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    var ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // guides at 25/50/75
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    [25, 50, 75].forEach(function (pct) {
      var y = cssH - (pct / 100) * cssH;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cssW, y);
      ctx.stroke();
    });

    var totalSlots = 60;
    seriesList.forEach(function (s) {
      var data = s.data;
      if (!data || data.length === 0) return;
      var color = s.color;
      var len = data.length;
      var startSlot = totalSlots - len;

      // Build segments (null breaks)
      var segments = [];
      var cur = [];
      for (var i = 0; i < len; i++) {
        if (data[i] == null) {
          if (cur.length > 0) segments.push(cur);
          cur = [];
        } else {
          cur.push({ slot: startSlot + i, val: data[i] });
        }
      }
      if (cur.length > 0) segments.push(cur);

      segments.forEach(function (seg) {
        if (seg.length === 0) return;
        // Area fill
        ctx.beginPath();
        var firstX = (seg[0].slot / (totalSlots - 1)) * cssW;
        ctx.moveTo(firstX, cssH);
        seg.forEach(function (pt) {
          var x = (pt.slot / (totalSlots - 1)) * cssW;
          var y = cssH - (clamp(pt.val, 0, 100) / 100) * cssH;
          ctx.lineTo(x, y);
        });
        var lastX = (seg[seg.length - 1].slot / (totalSlots - 1)) * cssW;
        ctx.lineTo(lastX, cssH);
        ctx.closePath();
        ctx.fillStyle = color + '26'; // ~15% alpha
        ctx.fill();

        // Line
        ctx.beginPath();
        seg.forEach(function (pt, idx) {
          var x = (pt.slot / (totalSlots - 1)) * cssW;
          var y = cssH - (clamp(pt.val, 0, 100) / 100) * cssH;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });
    });
  }

  function makeLegend(items) {
    var row = el('div', 'legend');
    items.forEach(function (it) {
      var item = el('span', 'legend-item');
      var swatch = el('span', 'legend-swatch');
      swatch.style.background = it.color;
      item.appendChild(swatch);
      var lbl = el('span');
      lbl.textContent = it.label;
      item.appendChild(lbl);
      row.appendChild(item);
    });
    return row;
  }

  var wrapper = el('div', 'htop');
  root.appendChild(wrapper);

  // 1. Host card
  if (snap.host) {
    var h = snap.host;
    var card = el('div', 'card');
    wrapper.appendChild(card);
    var head = el('div', 'card-head');
    var title = el('span', 'card-title');
    title.textContent = 'TESLA HOST';
    head.appendChild(title);
    var val = el('span', 'card-val');
    val.textContent = h.cpu_pct != null ? Math.round(h.cpu_pct) + '%' : '\u2013';
    val.style.color = pctColor(h.cpu_pct);
    head.appendChild(val);
    card.appendChild(head);

    var canvas = el('canvas', 'graph');
    card.appendChild(canvas);
    var hostHist = hist.host || [];
    var cpuData = hostHist.map(function (r) { return r.cpu; });
    var memData = hostHist.map(function (r) { return r.mem; });
    drawGraph(canvas, [
      { data: cpuData, color: COL_CPU },
      { data: memData, color: COL_MEM }
    ]);

    card.appendChild(makeLegend([
      { color: COL_CPU, label: 'CPU' },
      { color: COL_MEM, label: 'RAM' }
    ]));

    card.appendChild(makeBarRow('CPU', h.cpu_pct, COL_CPU, h.cpu_pct != null ? Math.round(h.cpu_pct) + '%' : '\u2013'));
    card.appendChild(makeBarRow('RAM', h.mem_pct, COL_MEM, h.mem_used_gb + '/' + h.mem_total_gb + ' G'));
    var tc = h.cpu_temp_c;
    var tCol = tempColor(tc);
    card.appendChild(makeBarRow('TEMP', tc, tCol, tc != null ? Math.round(tc) + '\u00b0C' : '\u2013', tCol));

    var subParts = [];
    if (h.cores != null) subParts.push(h.cores + ' cores');
    if (h.load1 != null) subParts.push('load ' + h.load1);
    if (subParts.length > 0) {
      var sub = el('div', 'sub');
      sub.textContent = subParts.join(' \u00b7 ');
      sub.style.marginTop = '3px';
      card.appendChild(sub);
    }
  }

  // 2. Server cards
  if (snap.servers && snap.servers.length > 0) {
    snap.servers.forEach(function (srv) {
      var card = el('div', 'card');
      wrapper.appendChild(card);
      var head = el('div', 'card-head');
      var title = el('span', 'card-title');
      title.textContent = srv.model;
      head.appendChild(title);
      var subEl = el('span', 'sub');
      subEl.textContent = srv.ctxSize;
      head.appendChild(subEl);
      var val = el('span', 'card-val');
      val.textContent = srv.icon + ' ' + srv.label;
      val.style.color = srv.color;
      val.style.fontSize = '12px';
      head.appendChild(val);
      card.appendChild(head);

      var canvas = el('canvas', 'graph');
      card.appendChild(canvas);
      var key = srv.box + ':' + srv.port;
      var actData = (hist.servers && hist.servers[key]) || [];
      drawGraph(canvas, [{ data: actData, color: COL_CPU }]);

      card.appendChild(makeBarRow('VRAM', srv.vramPct, COL_MEM, srv.vram + ' ' + srv.vramGb));
      var tCol = tempColor(srv.tempC);
      card.appendChild(makeBarRow('TEMP', srv.tempC, tCol, srv.temp, tCol));
      card.appendChild(makeBarRow('ACT', srv.activityPct, COL_CPU, srv.gpu));

      // GPU grid
      if (srv.gpus && srv.gpus.length > 0) {
        var grid = el('div', 'gpu-grid');
        srv.gpus.forEach(function (g) {
          var nameEl = el('span');
          nameEl.textContent = g.name;
          nameEl.style.color = COL_TEXT_SEC;
          grid.appendChild(nameEl);

          var track = el('div', 'bar-track');
          track.style.height = '6px';
          var fill = el('div', 'bar-fill');
          fill.style.height = '100%';
          fill.style.width = (g.util != null ? clamp(g.util, 0, 100) : 0) + '%';
          fill.style.background = COL_UTIL;
          track.appendChild(fill);
          grid.appendChild(track);

          var tempEl = el('span');
          tempEl.style.textAlign = 'right';
          tempEl.textContent = g.temp != null ? g.temp + '\u00b0' : '\u2013';
          tempEl.style.color = tempColor(g.temp);
          grid.appendChild(tempEl);
        });
        card.appendChild(grid);
      }

      // Slots
      if (srv.slots && srv.slots.length > 0) {
        srv.slots.forEach(function (slot) {
          var row = el('div', 'slot-row');

          var speedEl = el('span');
          speedEl.style.textAlign = 'right';
          speedEl.style.whiteSpace = 'nowrap';
          if (slot.tps != null) {
            speedEl.textContent = Math.round(slot.tps) + ' tok/s';
            speedEl.style.fontWeight = '700';
            var r = Math.round(slot.tps);
            speedEl.style.color = r <= 19 ? '#FF4757' : r < 50 ? '#FFC857' : '#D7DEE8';
          } else if (slot.busy) {
            speedEl.textContent = 'busy';
            speedEl.style.color = COL_TEXT_DIM;
          } else {
            speedEl.textContent = '';
          }
          var idEl = el('span');
          idEl.textContent = 'CTX' + slot.id;
          idEl.style.color = COL_TEXT_SEC;
          row.appendChild(idEl);

          var track = el('div', 'bar-track');
          track.style.height = '6px';
          var fill = el('div', 'bar-fill');
          fill.style.height = '100%';
          var pct = slot.total > 0 ? (slot.used / slot.total) * 100 : 0;
          fill.style.width = clamp(pct, 0, 100) + '%';
          fill.style.background = slot.busy ? COL_UTIL : COL_CPU;
          track.appendChild(fill);
          row.appendChild(track);

          var numEl = el('span');
          numEl.textContent = ctxShort(slot.used) + '/' + ctxShort(slot.total);
          numEl.style.color = COL_TEXT_SEC;
          numEl.style.textAlign = 'right';
          row.appendChild(numEl);
          row.appendChild(speedEl);

          card.appendChild(row);
        });
      }
    });
  } else {
    var card = el('div', 'card');
    var sub = el('div', 'sub');
    sub.textContent = 'No model is serving.';
    card.appendChild(sub);
    wrapper.appendChild(card);
  }

  // 4. Bottom card: Comfy + CPU Models
  var bottomCard = el('div', 'card');
  var twoCol = el('div', 'two-col');

  // Left: Comfy
  var leftCol = el('div');
  var comfyHead = el('div', 'card-head');
  var comfyTitle = el('span', 'card-title');
  comfyTitle.textContent = 'COMFY';
  comfyHead.appendChild(comfyTitle);
  var scanBtn = el('button', 'scan-btn');
  scanBtn.textContent = 'Scan';
  scanBtn.addEventListener('click', function () {
    scanBtn.disabled = true;
    onScan().then(function () { scanBtn.disabled = false; }, function () { scanBtn.disabled = false; });
  });
  comfyHead.appendChild(scanBtn);
  leftCol.appendChild(comfyHead);

  if (snap.comfy && snap.comfy.length > 0) {
    snap.comfy.forEach(function (c) {
      var line = el('div', 'status-line');
      var dot = el('span', 'dot');
      if (!c.up) {
        dot.style.background = DOT_OFF;
      } else if (c.running > 0 || c.pending > 0) {
        dot.style.background = DOT_ACTIVE;
      } else {
        dot.style.background = DOT_IDLE;
      }
      line.appendChild(dot);
      var txt = el('span');
      if (!c.up) {
        txt.textContent = c.port + ' down';
      } else if (c.running > 0 || c.pending > 0) {
        txt.textContent = c.port + ' \u25b6' + c.running + (c.pending > 0 ? '+' + c.pending : '');
      } else {
        txt.textContent = String(c.port);
      }
      line.appendChild(txt);
      leftCol.appendChild(line);
    });
  } else {
    var sub = el('div', 'sub');
    sub.textContent = 'none';
    leftCol.appendChild(sub);
  }
  twoCol.appendChild(leftCol);

  // Right: CPU Models
  var rightCol = el('div');
  var cpuHead = el('div', 'card-head');
  var cpuTitle = el('span', 'card-title');
  cpuTitle.textContent = 'CPU MODELS';
  cpuHead.appendChild(cpuTitle);
  rightCol.appendChild(cpuHead);

  if (snap.cpu && snap.cpu.length > 0) {
    snap.cpu.forEach(function (c) {
      var line = el('div', 'status-line');
      var dot = el('span', 'dot');
      if (!c.up) {
        dot.style.background = DOT_OFF;
      } else if (c.busy) {
        dot.style.background = DOT_ACTIVE;
      } else {
        dot.style.background = DOT_IDLE;
      }
      line.appendChild(dot);
      var txt = el('span');
      txt.textContent = c.name;
      line.appendChild(txt);
      rightCol.appendChild(line);
    });
  }
  twoCol.appendChild(rightCol);

  bottomCard.appendChild(twoCol);
  wrapper.appendChild(bottomCard);
};
