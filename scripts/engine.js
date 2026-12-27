/* taiwan-neon-street 繪圖引擎：純 Canvas 2D，沒有用任何外部套件或圖片。 */
"use strict";
(function () {
const CFG = JSON.parse(document.getElementById("cfg").textContent);
// 手機直拿時自動改成直式畫面
if (!CFG.export && innerHeight > innerWidth && CFG.width > CFG.height) [CFG.width, CFG.height] = [CFG.height, CFG.width];
const W = CFG.width, H = CFG.height, TAU = Math.PI * 2;
const PERIOD = 60, HALF = 5, WALL_H = 15, PPM = 72;      // 街道每 60 公尺重複一次
const FAR = 57, NEAR = 1.6, CAM_Y = 1.75;
const F = 0.72 * Math.max(W, H * 0.9), CX = W / 2, HOR = Math.round(H * 0.66);
const HEI = '"Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei","PingFang TC","Heiti TC",sans-serif';
const MING = '"Noto Serif TC","Noto Serif CJK TC","PMingLiU","Songti TC",serif';
const KAI = '"DFKai-SB","標楷體","BiauKai","Kaiti TC",' + MING;

const THEMES = {
  rainy:  { label: "雨夜", sky: ["#070a1c", "#1a1c44", "#5b3b6c"], fog: [66, 48, 92],  haze: "255,150,120", asphalt: "#0c0d17" },
  cyber:  { label: "電馭", sky: ["#04041a", "#1b0f4e", "#7a1f86"], fog: [74, 28, 112], haze: "255,70,200",  asphalt: "#090818" },
  retro:  { label: "懷舊", sky: ["#0d0a12", "#33203a", "#9a4b3a"], fog: [96, 56, 56],  haze: "255,180,90",  asphalt: "#120d10" },
};
const ORDER = Object.keys(THEMES);
// [底色, 字色, 邊框]：壓克力燈箱常見配色
const BOX = [["#fff6dc", "#d3141c", "#d3141c"], ["#e2231a", "#fff8e0", "#ffd84a"], ["#ffd52e", "#c10f14", "#1b3fa0"],
             ["#0c8a4a", "#fffbe6", "#ffe05a"], ["#1747c4", "#ffffff", "#ffdf4d"], ["#f7f9ff", "#0f3fae", "#e2231a"],
             ["#f0641a", "#fffbe8", "#fff0a8"], ["#b4126b", "#fff3fa", "#ffd0ea"]];
const TUBE = { rainy: ["#ff3b5c", "#35e0ff", "#ffb52e", "#5dff9b", "#ff6ad5"],
               cyber: ["#ff2fd0", "#23f0ff", "#9a6bff", "#4dffb0", "#ff4f7b"],
               retro: ["#ff5a36", "#ffb52e", "#ffe27a", "#5fe0c0", "#ff7a9a"] };

function rngOf(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = (r, a) => a[Math.floor(r() * a.length)];
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); };
function shade(hex, k) { const n = parseInt(hex.slice(1), 16); return "rgb(" + [n >> 16, n >> 8 & 255, n & 255].map(v => Math.round(clamp(v * k, 0, 255))).join() + ")"; }
function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; }

/* ---------- 招牌 ---------- */
const S = 110; // 招牌貼圖每公尺像素
const isLatin = s => /^[\x20-\x7e\u00c0-\u024f]+$/.test(s);
const charsOf = s => window.Intl && Intl.Segmenter ? [...new Intl.Segmenter("zh", { granularity: "grapheme" }).segment(s)].map(x => x.segment) : [...s];

function fitFont(g, text, weight, family, size, maxW) {
  g.font = `${weight} ${size}px ${family}`;
  const w = g.measureText(text).width;
  if (w > maxW) { size = size * maxW / w; g.font = `${weight} ${size}px ${family}`; }
  return size;
}
/* 決定每個字放哪裡，回傳 draw(fn)，fn(文字,x,y,字級) */
function layout(name, vertical, cell) {
  const g = canvas(1, 1).getContext("2d");
  if (vertical && isLatin(name)) {               // 英文直招：整串轉 90 度
    g.font = `900 ${cell * .8}px ${HEI}`;
    const len = Math.min(g.measureText(name).width + cell * .3, cell * 6);
    return { w: cell, h: Math.max(len, cell * 1.6), rot: true };
  }
  if (vertical) {
    const cols = name.trim().split(/\s+/).flatMap(p => { const c = charsOf(p);
      return c.length > 7 ? [c.slice(0, Math.ceil(c.length / 2)), c.slice(Math.ceil(c.length / 2))] : [c]; }).slice(0, 3);
    const rows = Math.max(...cols.map(c => c.length));
    return { w: cell * cols.length, h: cell * 1.02 * rows, cols, rows };
  }
  g.font = `900 ${cell}px ${HEI}`;
  return { w: clamp(g.measureText(name).width, cell * 1.5, cell * 5.2), h: cell * 1.1 };
}
function putText(g, name, L, x, y, cell, weight, family, paint) {
  g.textAlign = "center"; g.textBaseline = "middle";
  if (L.rot) {
    g.save(); g.translate(x + L.w / 2, y + L.h / 2); g.rotate(Math.PI / 2);
    fitFont(g, name, weight, family, cell * .8, L.h * .94); paint(g, name, 0, cell * .04); g.restore();
  } else if (L.cols) {
    L.cols.forEach((col, i) => {
      const cx = x + L.w - cell * (i + .5), step = L.h / L.rows * (col.length < L.rows ? Math.min(1.25, L.rows / col.length) : 1);
      const y0 = y + (L.h - step * col.length) / 2;
      col.forEach((ch, j) => { g.save(); g.translate(cx, y0 + step * (j + .5) + cell * .03);
        if (/[ー〜~—\-（）()「」…]/.test(ch)) g.rotate(Math.PI / 2);
        fitFont(g, ch, weight, family, cell * .92, cell * .95); paint(g, ch, 0, 0); g.restore(); });
    });
  } else {
    fitFont(g, name, weight, family, cell, L.w); paint(g, name, x + L.w / 2, y + L.h / 2 + cell * .03);
  }
}
const fillWith = (c, edge) => (g, s, x, y) => {
  if (edge) { g.lineJoin = "round"; g.strokeStyle = edge; g.lineWidth = 9; g.strokeText(s, x, y); }
  g.fillStyle = c; g.fillText(s, x, y); };
const neonWith = c => (g, s, x, y) => {
  g.lineJoin = "round"; g.shadowColor = c;
  g.shadowBlur = 26; g.strokeStyle = c; g.lineWidth = 9; g.strokeText(s, x, y);
  g.shadowBlur = 10; g.lineWidth = 6; g.strokeText(s, x, y);
  g.shadowBlur = 0; g.fillStyle = rgba(c, .5); g.fillText(s, x, y);
  g.strokeStyle = "#fff6f2"; g.lineWidth = 2.6; g.strokeText(s, x, y); };

/* 回傳 {frames:[canvas...], w,h(公尺), side(側面色), glow(光色), pad} */
function makeSign(name, style, r, theme, full) {
  const vertical = style !== "wide" && style !== "led", cell = style === "led" ? 74 : 100;
  const L = style === "round" ? null : layout(name, vertical, cell);
  const box = pick(r, BOX), tube = pick(r, TUBE[theme]);
  if (style === "round") {
    const chars = charsOf(name.replace(/\s+/g, "")).slice(0, 4), d = 170, c = canvas(d, d), g = c.getContext("2d");
    const gr = g.createRadialGradient(d / 2, d / 2, 8, d / 2, d / 2, d / 2); gr.addColorStop(0, shade(box[0], 1.22)); gr.addColorStop(1, shade(box[0], .8));
    g.fillStyle = gr; g.beginPath(); g.arc(d / 2, d / 2, d / 2 - 2, 0, TAU); g.fill();
    g.strokeStyle = box[2]; g.lineWidth = 9; g.beginPath(); g.arc(d / 2, d / 2, d / 2 - 11, 0, TAU); g.stroke();
    g.fillStyle = box[1]; g.textAlign = "center"; g.textBaseline = "middle";
    if (isLatin(name)) { fitFont(g, name, 900, HEI, 80, d * .72); g.fillText(name, d / 2, d / 2 + 3); }
    else if (chars.length < 3) { fitFont(g, chars.join(""), 900, KAI, 104, d * .74); g.fillText(chars.join(""), d / 2, d / 2 + 4); }
    else { g.font = `900 58px ${HEI}`; // 傳統直書：右上起，由上到下、由右到左
      const pos = chars.length === 3 ? [[0, -32], [31, 29], [-31, 29]] : [[31, -30], [31, 31], [-31, -30], [-31, 31]];
      if (chars.length === 3) { g.font = `900 52px ${HEI}`; g.fillText(chars.join("").slice(0, 1), d / 2, d / 2 - 31); g.fillText(chars.slice(1).join(""), d / 2, d / 2 + 27); }
      else chars.forEach((ch, i) => g.fillText(ch, d / 2 + pos[i][0], d / 2 + pos[i][1] + 2)); }
    return { frames: [c], w: d / S, h: d / S, side: shade(box[2], .5), glow: box[0], round: true };
  }
  if (style === "neon") {
    const pad = 38, w = L.w + pad * 2, h = L.h + pad * 2, c = canvas(w, h), g = c.getContext("2d");
    g.fillStyle = "#130d1b"; rr(g, 0, 0, w, h, 8); g.fill();
    const edge = pick(r, TUBE[theme].filter(x => x !== tube));
    for (const [i, col] of [[13, edge], [22, tube]]) {
      g.shadowColor = col; g.shadowBlur = 16; g.strokeStyle = col; g.lineWidth = 5; rr(g, i, i, w - i * 2, h - i * 2, 14); g.stroke(); g.stroke();
      g.shadowBlur = 0; g.strokeStyle = "#fff4f0"; g.lineWidth = 1.6; g.stroke(); }
    putText(g, name, L, pad, pad, cell, 700, r() < .5 ? MING : HEI, neonWith(tube));
    return { frames: [c], w: w / S, h: h / S, side: "#1d1626", glow: tube };
  }
  if (style === "led") { // 點陣 LED，字會捲動
    const rows = 20, dot = 6, t = canvas(1, 1).getContext("2d"); t.font = `700 ${rows - 2}px ${HEI}`;
    const tw = Math.ceil(t.measureText(name).width) + 14, reps = Math.max(1, Math.ceil(70 / tw)), cols = tw * reps;
    const m = canvas(cols, rows), mg = m.getContext("2d", { willReadFrequently: true });
    mg.font = t.font; mg.textBaseline = "middle"; mg.fillStyle = "#fff"; for (let i = 0; i < reps; i++) mg.fillText(name, i * tw + 7, rows / 2 + 1);
    const d = mg.getImageData(0, 0, cols, rows).data, strip = canvas(cols * dot, rows * dot), sg = strip.getContext("2d");
    const col = pick(r, ["#ff3a22", "#ffb01f", "#45ff7a"]);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const a = d[(y * cols + x) * 4 + 3];
      sg.fillStyle = a > 105 ? col : "#23141a"; sg.beginPath(); sg.arc((x + .5) * dot, (y + .5) * dot, a > 105 ? 2.75 : 1.7, 0, TAU); sg.fill(); }
    const vw = (full ? tw : 62) * dot, w = vw + 20, h = rows * dot + 20, c = canvas(w, h), g = c.getContext("2d");
    const draw = u => { g.fillStyle = "#0b070c"; g.fillRect(0, 0, w, h); g.strokeStyle = "#4b4254"; g.lineWidth = 5; g.strokeRect(3, 3, w - 6, h - 6);
      const off = Math.floor(mod(u, 1) * tw) * dot; g.save(); g.beginPath(); g.rect(10, 10, vw, rows * dot); g.clip();
      for (let x = -off; x < vw; x += strip.width) g.drawImage(strip, 10 + x, 10); g.restore(); };
    draw(0);
    return { frames: [c], w: w / S, h: h / S, side: "#1a151f", glow: col, scroll: draw };
  }
  // 燈箱：box / bulbs / wide
  const bulbs = style === "bulbs", pad = bulbs ? 40 : 24, w = L.w + pad * 2, h = L.h + pad * 2 - (vertical ? 0 : 8);
  const paint = phase => { const c = canvas(w, h), g = c.getContext("2d");
    const lg = vertical ? g.createLinearGradient(0, 0, w, 0) : g.createLinearGradient(0, 0, 0, h);
    lg.addColorStop(0, shade(box[0], .8)); lg.addColorStop(.5, shade(box[0], 1.08)); lg.addColorStop(1, shade(box[0], .8));
    g.fillStyle = lg; rr(g, 0, 0, w, h, 7); g.fill();
    if (bulbs) { g.strokeStyle = "#7d1014"; g.lineWidth = 24; g.strokeRect(12, 12, w - 24, h - 24);
      const pts = [], sx = (w - 24) / Math.round((w - 24) / 23), sy = (h - 24) / Math.round((h - 24) / 23);
      for (let x = 12; x < w - 13; x += sx) pts.push([x, 12]); for (let y = 12; y < h - 13; y += sy) pts.push([w - 12, y]);
      for (let x = w - 12; x > 13; x -= sx) pts.push([x, h - 12]); for (let y = h - 12; y > 13; y -= sy) pts.push([12, y]);
      pts.forEach((p, i) => { const on = i % 3 !== phase; g.fillStyle = on ? "#fff3b8" : "#8a5a20"; g.beginPath(); g.arc(p[0], p[1], on ? 6.5 : 5, 0, TAU); g.fill(); });
    } else { g.strokeStyle = box[2]; g.lineWidth = 7; rr(g, 8, 8, w - 16, h - 16, 5); g.stroke(); }
    putText(g, name, L, pad, pad - (vertical ? 0 : 4), cell, 900, fam, fillWith(box[1], shade(box[0], 1.05)));
    return c; };
  const fam = pick(r, [HEI, HEI, KAI, MING]);
  return { frames: bulbs ? [paint(0), paint(1), paint(2)] : [paint(0)], w: w / S, h: h / S, side: shade(box[0], .55), glow: box[0] };
}

/* ---------- 街道物件（全部程式畫） ---------- */
const PS = 170;
function sprite(w, h, fn) { const c = canvas(w * PS, h * PS), g = c.getContext("2d"); g.scale(PS, PS); g.lineCap = "round"; g.lineJoin = "round"; fn(g); return { cv: c, w, h }; }
function scooter(col) { return sprite(.86, 1.2, g => {
  g.fillStyle = "#08080c"; rr(g, .34, .72, .18, .48, .07); g.fill();
  g.strokeStyle = "#1c1c24"; g.lineWidth = .045; g.beginPath(); g.moveTo(.43, .5); g.lineTo(.1, .3); g.moveTo(.43, .5); g.lineTo(.76, .3); g.stroke();
  g.strokeStyle = "#23232c"; g.lineWidth = .025; g.beginPath(); g.moveTo(.14, .31); g.lineTo(.1, .12); g.moveTo(.72, .31); g.lineTo(.76, .12); g.stroke();
  g.fillStyle = "#3a4258"; for (const x of [.09, .77]) { g.beginPath(); g.ellipse(x, .1, .085, .055, 0, 0, TAU); g.fill(); }
  g.fillStyle = col; g.beginPath(); g.moveTo(.2, .52); g.quadraticCurveTo(.43, .36, .66, .52); g.lineTo(.6, .86); g.quadraticCurveTo(.43, .94, .26, .86); g.closePath(); g.fill();
  g.fillStyle = "rgba(255,255,255,.22)"; g.beginPath(); g.ellipse(.33, .56, .06, .12, .4, 0, TAU); g.fill();
  g.fillStyle = "#15151c"; rr(g, .23, .4, .4, .13, .06); g.fill();
  g.fillStyle = "#ff2a22"; rr(g, .32, .6, .22, .075, .03); g.fill(); g.fillStyle = "#ffb0a0"; rr(g, .37, .62, .12, .03, .015); g.fill();
  g.fillStyle = "#e9e9e4"; g.fillRect(.33, .73, .2, .11); }); }
function walker(coat, um, k) { return sprite(1.2, 2.05, g => {
  g.strokeStyle = "#11111a"; g.lineWidth = .15; g.beginPath(); g.moveTo(.54, 1.35); g.lineTo(.54 - .05 * k, 1.93); g.moveTo(.66, 1.35); g.lineTo(.66 + .05 * k, 1.9); g.stroke();
  g.fillStyle = "#e8e4dc"; g.fillRect(.45 - .05 * k, 1.95, .16, .07); g.fillRect(.59 + .05 * k, 1.92, .16, .07);
  g.fillStyle = coat; g.beginPath(); g.moveTo(.42, .84); g.quadraticCurveTo(.6, .72, .78, .84); g.lineTo(.84, 1.47); g.lineTo(.36, 1.47); g.closePath(); g.fill();
  g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(.595, .86, .015, .6);
  g.fillStyle = "#17131a"; g.beginPath(); g.arc(.6, .64, .13, 0, TAU); g.fill();
  g.strokeStyle = "#999"; g.lineWidth = .02; g.beginPath(); g.moveTo(.68, .2); g.lineTo(.72, 1.05); g.stroke();
  g.fillStyle = um; g.beginPath(); g.moveTo(.04, .52); g.bezierCurveTo(.1, -.08, 1.14, -.08, 1.18, .52);
  for (let i = 3; i >= 0; i--) { const x0 = .04 + 1.14 * i / 4; g.quadraticCurveTo(x0 + .1425, .43, x0, .52); } g.fill();
  g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = .012; for (const x of [.32, .61, .9]) { g.beginPath(); g.moveTo(.61, .07); g.quadraticCurveTo((x + .61) / 2, .16, x, .5); g.stroke(); } }); }
function stall(c1) { return sprite(2.3, 2.6, g => {
  const gl = g.createLinearGradient(0, .7, 0, 1.6); gl.addColorStop(0, "#ffe9a8"); gl.addColorStop(1, "#f09a3c"); g.fillStyle = gl; g.fillRect(.2, .62, 1.9, 1);
  g.fillStyle = "#4a2a1c"; g.beginPath(); g.arc(1.55, .98, .15, 0, TAU); g.fill(); g.fillStyle = "#fbfaf2"; g.beginPath(); g.moveTo(1.3, 1.65); g.quadraticCurveTo(1.55, .95, 1.8, 1.65); g.fill();
  g.fillStyle = "#f2efe6"; g.beginPath(); g.ellipse(1.55, .87, .16, .08, 0, 0, TAU); g.fill();
  g.fillStyle = "#b9c0c8"; g.fillRect(.12, 1.58, 2.06, .1); g.fillStyle = "#8d96a2"; g.fillRect(.16, 1.68, 1.98, .62);
  g.fillStyle = "#d33a2a"; g.fillRect(.26, 1.76, 1.78, .44); g.fillStyle = "#ffe07a"; g.font = `900 .34px ${HEI}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("熱 騰 騰", 1.15, 1.99);
  for (const x of [.42, .8]) { g.fillStyle = "#6d747e"; rr(g, x - .17, 1.36, .34, .24, .04); g.fill(); g.fillStyle = "#c9ced4"; g.fillRect(x - .19, 1.33, .38, .05); }
  g.fillStyle = "#101016"; for (const x of [.45, 1.85]) { g.beginPath(); g.arc(x, 2.42, .17, 0, TAU); g.fill(); }
  g.strokeStyle = "#9aa"; g.lineWidth = .04; for (const x of [.18, 2.12]) { g.beginPath(); g.moveTo(x, .5); g.lineTo(x, 1.6); g.stroke(); }
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#fff6e6" : c1; const x = .02 + i * .2825; g.beginPath(); g.moveTo(.2 + i * .2375, .12); g.lineTo(.2 + (i + 1) * .2375, .12); g.lineTo(x + .2825, .56); g.arc(x + .14125, .56, .14125, 0, Math.PI); g.closePath(); g.fill(); }
  for (const x of [.6, 1.15, 1.7]) { g.fillStyle = "#fffbe0"; g.beginPath(); g.arc(x, .8, .055, 0, TAU); g.fill(); } }); }
const lantern = sprite(.62, .95, g => {
  g.strokeStyle = "#241414"; g.lineWidth = .02; g.beginPath(); g.moveTo(.31, 0); g.lineTo(.31, .14); g.stroke();
  const gr = g.createRadialGradient(.31, .43, .03, .31, .43, .33); gr.addColorStop(0, "#ffe08a"); gr.addColorStop(.35, "#ff5a30"); gr.addColorStop(1, "#c4121a");
  g.fillStyle = gr; g.beginPath(); g.ellipse(.31, .43, .29, .27, 0, 0, TAU); g.fill();
  g.strokeStyle = "rgba(110,0,8,.5)"; g.lineWidth = .012; for (const k of [.1, .2]) { g.beginPath(); g.ellipse(.31, .43, k, .27, 0, 0, TAU); g.stroke(); }
  g.fillStyle = "#e7b43c"; g.fillRect(.19, .13, .24, .06); g.fillRect(.19, .67, .24, .05);
  g.strokeStyle = "#e7b43c"; g.lineWidth = .02; for (const x of [.26, .31, .36]) { g.beginPath(); g.moveTo(x, .72); g.lineTo(x, .92); g.stroke(); } });

/* ---------- 世界 ---------- */
let world, theme = CFG.theme, names = CFG.names.slice(), rainOn = CFG.rain;

function wallTexture(side, r, signs) {
  const c = canvas(PERIOD * PPM, WALL_H * PPM), g = c.getContext("2d"); g.scale(PPM, PPM);
  const Y = y => WALL_H - y, tiles = ["#4a4656", "#574a50", "#3f4c55", "#5a5148", "#46505a", "#50424f"];
  let u = 0, bi = 0;
  while (u < PERIOD - .01) {
    let bw = 4.5 + r() * 2.5; if (PERIOD - u - bw < 4) bw = PERIOD - u;
    const floors = 2 + Math.floor(r() * 2), top = 4.2 + floors * 3.1 + .7, base = pick(r, tiles);
    g.fillStyle = base; g.fillRect(u, Y(top), bw, top);
    g.strokeStyle = "rgba(0,0,0,.16)"; g.lineWidth = .015; g.beginPath(); for (let y = 4.4; y < top; y += .22) { g.moveTo(u, Y(y)); g.lineTo(u + bw, Y(y)); } g.stroke();
    g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(u, Y(top), bw, .18); g.fillRect(u, Y(top), .07, top);
    if (r() < .6) { g.fillStyle = "#5e6570"; rr(g, u + bw * .3, Y(top + .95), 1.1, .95, .15); g.fill(); g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(u + bw * .3 + .15, Y(top + .9), .15, .85); }
    for (let f = 0; f < floors; f++) {
      const n = bw > 5.6 ? 3 : 2, cw = bw / n, y0 = 4.95 + f * 3.1;
      for (let i = 0; i < n; i++) {
        const x = u + cw * i + cw * .14, w = cw * .72, h = 1.6, lit = r();
        const col = lit < .36 ? pick(r, ["#ffd890", "#ffc46a", "#ffe6b8"]) : lit < .46 ? "#a9d8ff" : "#141826";
        if (lit < .46) { const gr = g.createLinearGradient(0, Y(y0 + h), 0, Y(y0)); gr.addColorStop(0, col); gr.addColorStop(1, shade(col, .55)); g.fillStyle = gr; } else g.fillStyle = col;
        g.fillRect(x, Y(y0 + h), w, h);
        if (lit < .46 && r() < .6) { g.fillStyle = "rgba(80,40,30,.45)"; g.fillRect(x, Y(y0 + h), w * .24, h); g.fillRect(x + w * .8, Y(y0 + h), w * .2, h); }
        g.strokeStyle = "#0e0e15"; g.lineWidth = .07; g.strokeRect(x, Y(y0 + h), w, h); g.beginPath(); g.moveTo(x + w / 2, Y(y0 + h)); g.lineTo(x + w / 2, Y(y0)); g.stroke();
        if (r() < .55) { // 鐵窗
          g.strokeStyle = "rgba(190,196,206,.6)"; g.lineWidth = .028; g.beginPath();
          for (let k = 0; k <= 7; k++) { g.moveTo(x - .06 + (w + .12) * k / 7, Y(y0 + h + .05)); g.lineTo(x - .06 + (w + .12) * k / 7, Y(y0 - .12)); }
          for (let k = 0; k <= 3; k++) { g.moveTo(x - .06, Y(y0 - .12 + (h + .17) * k / 3)); g.lineTo(x + w + .06, Y(y0 - .12 + (h + .17) * k / 3)); } g.stroke();
          if (r() < .7) for (let k = 0; k < 4; k++) { g.fillStyle = pick(r, ["#2f7a45", "#3f9455", "#25613a"]); g.beginPath(); g.arc(x + .15 + r() * (w - .3), Y(y0 + .02), .1 + r() * .1, 0, TAU); g.fill(); } }
        if (r() < .5) { g.fillStyle = pick(r, ["#2c6e58", "#2f5b8c", "#7c3b36"]); g.beginPath(); g.moveTo(x - .1, Y(y0 + h + .3)); g.lineTo(x + w + .1, Y(y0 + h + .3)); g.lineTo(x + w + .2, Y(y0 + h - .02)); g.lineTo(x - .2, Y(y0 + h - .02)); g.fill(); }
        if (r() < .5) { g.fillStyle = "#b9bdc2"; g.fillRect(x + w * .1, Y(y0 - .22), .75, .5); g.fillStyle = "#5b6068"; g.beginPath(); g.arc(x + w * .1 + .28, Y(y0 - .47), .18, 0, TAU); g.fill(); g.fillStyle = "#8f959c"; g.fillRect(x + w * .1 + .54, Y(y0 - .3), .15, .34); } } }
    // 一樓店面
    g.fillStyle = "#16131c"; g.fillRect(u, Y(3.05), bw, 3.05);
    const open = r() < .78, sx = u + .45, sw = bw - .9;
    if (open) { const warm = pick(r, [["#fff0c8", "#e8a04e"], ["#f3fbff", "#a7c6d8"], ["#ffe6d2", "#e0705a"]]);
      const gr = g.createLinearGradient(0, Y(2.8), 0, Y(0)); gr.addColorStop(0, warm[0]); gr.addColorStop(1, warm[1]); g.fillStyle = gr; g.fillRect(sx, Y(2.8), sw, 2.8);
      g.fillStyle = "#fffef4"; for (let x = sx + .3; x < sx + sw - .8; x += 1.5) g.fillRect(x, Y(2.66), .9, .07);
      for (let k = 0; k < 3; k++) { const yy = 1 + k * .55; g.fillStyle = "rgba(70,40,30,.7)"; g.fillRect(sx + .1, Y(yy), sw * .45, .05);
        for (let x = sx + .16; x < sx + sw * .45; x += .17) { g.fillStyle = pick(r, ["#c83a2e", "#2d7fc0", "#e7c23a", "#3a9c5b", "#e9e4d8", "#7a4aa0"]); const h = .18 + r() * .2; g.fillRect(x, Y(yy + h), .12, h); } }
      g.fillStyle = "#5a3324"; g.fillRect(sx + sw * .56, Y(.95), sw * .36, .95); g.fillStyle = "#d9b48a"; g.fillRect(sx + sw * .54, Y(1.02), sw * .4, .09);
      g.fillStyle = "#2a2230"; g.beginPath(); g.arc(sx + sw * .72, Y(1.62), .15, 0, TAU); g.fill(); rr(g, sx + sw * .72 - .22, Y(1.45), .44, .45, .12); g.fill();
    } else { g.fillStyle = "#6d7480"; g.fillRect(sx, Y(2.8), sw, 2.8); g.strokeStyle = "rgba(0,0,0,.3)"; g.lineWidth = .02; g.beginPath(); for (let y = .1; y < 2.8; y += .13) { g.moveTo(sx, Y(y)); g.lineTo(sx + sw, Y(y)); } g.stroke(); }
    g.fillStyle = shade(base, .75); g.fillRect(u, Y(3.05), .4, 3.05); g.fillRect(u + bw - .4, Y(3.05), .4, 3.05);
    // 橫幅店招
    const nm = names[(bi * 2 + (side > 0 ? 1 : 0)) % names.length], b = pick(r, BOX);
    const gr = g.createLinearGradient(0, Y(4.25), 0, Y(3.05)); gr.addColorStop(0, shade(b[0], .72)); gr.addColorStop(.5, shade(b[0], 1)); gr.addColorStop(1, shade(b[0], .72));
    g.fillStyle = gr; g.fillRect(u + .1, Y(4.25), bw - .2, 1.2); g.strokeStyle = b[2]; g.lineWidth = .07; g.strokeRect(u + .18, Y(4.17), bw - .36, 1.04);
    g.fillStyle = b[1]; g.textAlign = "center"; g.textBaseline = "middle"; fitFont(g, nm, 900, HEI, .86, bw - .8); g.fillText(nm, u + bw / 2, Y(3.63));
    u += bw; bi++;
  }
  g.fillStyle = "rgba(8,6,22,.44)"; g.globalCompositeOperation = "source-atop";
  g.fillRect(0, 0, PERIOD, Y(4.3)); g.fillStyle = "rgba(8,6,22,.12)"; g.fillRect(0, Y(4.3), PERIOD, 4.3);
  g.globalCompositeOperation = "lighter"; // 招牌的光染在牆上
  for (const s of signs) if (s.side === side) for (const o of [-PERIOD, 0, PERIOD]) {
    const x = (side > 0 ? PERIOD - s.z : s.z) + o, y = Y(s.y + s.spr.h / 2), R = 1.6 + s.spr.h * .6;
    if (x < -R || x > PERIOD + R) continue;
    const l = g.createRadialGradient(x, y, .1, x, y, R); l.addColorStop(0, rgba(s.spr.glow, .3)); l.addColorStop(1, rgba(s.spr.glow, 0)); g.fillStyle = l; g.fillRect(x - R, y - R, R * 2, R * 2); }
  g.globalCompositeOperation = "source-over";
  const mips = [c]; for (let i = 0; i < 3; i++) { const p = mips[i], q = canvas(p.width / 2, p.height / 2); q.getContext("2d").drawImage(p, 0, 0, q.width, q.height); mips.push(q); }
  return mips;
}

function build() {
  const r = rngOf(CFG.seed), signs = [], th = THEMES[theme];
  const vert = ["box", "neon", "bulbs", "box", "neon"], cache = new Map();
  const get = (n, st) => { const v = Math.floor(r() * 2), k = n + "|" + st + v; if (!cache.has(k)) cache.set(k, makeSign(n, st, r, theme)); else r(); return cache.get(k); };
  const usable = { "-1": CFG.styles, "1": CFG.styles };
  let k = 0;
  const allowed = st => !usable[1].length || usable[1].includes(st);
  const some = list => { const a = list.filter(allowed); return a.length ? pick(r, a) : pick(r, CFG.styles); };
  // 由近到遠輪流掛，先給的名字會掛在開場最前面
  for (let i = 0; i < 19; i++) for (const side of [-1, 1]) {
    const z = mod(12.4 + i * 3 + (side > 0 ? 1.5 : 0) + r() * .6, PERIOD), high = (i + (side > 0 ? 1 : 0)) % 2;
    const st = high ? some(["wide", "neon", "box", "led", "wide"]) : some(vert), nm = names[k++ % names.length];
    const spr = get(nm, st), y = high ? 7.1 + r() * 1.1 : Math.max(3.2, 3.5 + r() * .5);
    signs.push({ name: nm, spr, side, z, y, off: .25 + r() * .45, on: 1, t0: -9, ph: r(), fl: r() < .16 });
    if (r() < .55) { const st2 = some(["round", "led", "round", "wide"]), n2 = names[k++ % names.length], s2 = get(n2, st2);
      signs.push({ name: n2, spr: s2, side, z: mod(z + 1.4, PERIOD), y: high ? 4.6 + r() * .4 : Math.min(9.6, y + spr.h + .4), off: .2 + r() * .3, on: 1, t0: -9, ph: r(), fl: false }); }
  }
  // 橫招太寬會擋住整條街，縮到 3.1 公尺以內；太長的直招不可以高過頭
  for (const s of signs) fitSpan(s);
  for (const s of signs) { const over = s.y + s.spr.h - 12.4; if (over > 0) s.y = Math.max(3, s.y - over); }
  const props = [], cols = ["#c62f2b", "#e9e6dc", "#2b5fa8", "#23252e", "#d8a72c", "#4c8f7c"];
  for (const side of [-1, 1]) for (let z = 2; z < PERIOD; ) {
    if (r() < .17) { const sp = stall(pick(r, ["#d8322a", "#1f6fb5", "#1d8a55"])); props.push({ spr: sp, x: side * 3.55, z, steam: 1, ph: r() }); z += 4.5; }
    else { const n = 2 + Math.floor(r() * 3); for (let i = 0; i < n; i++) { props.push({ spr: scooter(pick(r, cols)), x: side * (3.95 + r() * .15), z }); z += .95; } z += 1.5 + r() * 4; } }
  const um = ["#e23b4e", "#f4c430", "#3aa6d8", "#eef0f2", "#7d5bd0", "#2f9e6b"], coat = ["#3b4a6b", "#7b4a3b", "#54606b", "#8a7a55", "#463b5e"];
  const people = []; for (let i = 0; i < 9; i++) { const u = um[i % 6], c = pick(r, coat); people.push({ a: walker(c, u, 1), b: walker(c, u, -1), x: (i % 2 ? 1 : -1) * (1.15 + r() * 1.5), z: 11 + i * 6.3 + r() * 2, v: .45 + r() * .5, ph: r() }); }
  const strings = []; for (let z = 5; z < PERIOD; z += 10) strings.push({ z, y: 6.3 + r() * .5 });
  const wires = []; for (let i = 0; i < 9; i++) wires.push({ x: (r() - .5) * 7, y: 9.4 + r() * 2.6 });
  // 水窪遮罩（可無縫）
  const N = 512, mask = canvas(N, N), mg = mask.getContext("2d");
  for (let i = 0; i < 150; i++) { const x = r() * N, y = r() * N, R = 14 + r() * 46, a = .1 + r() * .16;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { if (x + ox < -R * 2 || x + ox > N + R * 2 || y + oy < -R * 2 || y + oy > N + R * 2) continue;
      const l = mg.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, R); l.addColorStop(0, `rgba(5,5,14,${a})`); l.addColorStop(.7, `rgba(5,5,14,${a * .8})`); l.addColorStop(1, "rgba(5,5,14,0)"); mg.fillStyle = l; mg.fillRect(x + ox - R, y + oy - R, R * 2, R * 2); } }
  const drops = []; for (let i = 0; i < 260; i++) drops.push({ x: r(), y: r(), d: .35 + r() * .65, c: 3 + Math.floor(r() * 3) });
  const splash = []; for (let i = 0; i < 70; i++) splash.push({ x: (r() - .5) * 9, z: 2.6 + r() * 14, ph: r(), c: 5 + Math.floor(r() * 4) });
  const stars = []; for (let i = 0; i < 70; i++) stars.push([r() * W, r() * HOR * .6, r()]);
  world = { th, signs, props, people, strings, wires, mask, drops, splash, stars, L: wallTexture(-1, r, signs), R: wallTexture(1, r, signs) };
}

function fitSpan(s) { const k = 3.1 / s.spr.w; if (k < 1) s.spr = { ...s.spr, w: 3.1, h: s.spr.h * k }; }

/* ---------- 每一格 ---------- */
const main = canvas(W, H), ctx = main.getContext("2d", { alpha: false, willReadFrequently: !!CFG.export });
const Q = 3, refl = canvas(W / Q, (H - HOR) / Q), rg = refl.getContext("2d");
const b1 = canvas(W / 4, H / 4), b2 = canvas(W / 10, H / 10), b3 = canvas(W / 28, H / 28);
let hits = [], lite = false, odd = 0; // lite：電腦跑不動時自動降低細節
const cam = { x: 0, z: 0, yaw: 0 };

function lum(s, t, loop) { // 招牌亮度：接觸不良會閃
  let v = s.on ? 1 : .13; const dt = t - s.t0;
  if (dt >= 0 && dt < .9 && s.on) v = [1, .15, .8, .1, .5, 1, .3, 1, 1][Math.floor(dt * 10)] || 1;
  else if (s.fl && s.on) { const q = mod((loop ? t / loop : t / 5) + s.ph, 1); if (q < .09) v = Math.floor(q * 90) % 2 ? .25 : .9; }
  return v;
}
function walls(g, sx0, w, scale, flip, cx) {
  const f = F * scale, step = flip ? 1 : lite ? 4 : 2, hor = flip ? 0 : HOR, fog = world.th.fog.join();
  for (let x = 0; x < w; x += step) {
    const d = x + step / 2 - cx, side = d < 0 ? -1 : 1, z = f * (HALF - side * cam.x) / Math.max(.001, Math.abs(d));
    if (z > FAR * 1.4) continue;
    const px = f / z, mips = side < 0 ? world.L : world.R;
    let lv = 0, q = PPM; while (lv < 3 && q > px * 1.7) { q /= 2; lv++; }
    const tex = mips[lv], u = mod(cam.z + z, PERIOD), tu = (side < 0 ? u : PERIOD - u) / PERIOD * tex.width;
    const dz = z * step / Math.abs(d), sw = clamp(dz / PERIOD * tex.width, 1, 60), h = WALL_H * px, sx = clamp(tu - sw / 2, 0, tex.width - sw);
    if (flip) { const y = CAM_Y * px; if (y > refl.height) continue; g.save(); g.translate(0, y + h); g.scale(1, -1); g.drawImage(tex, sx, 0, sw, tex.height, x, 0, step, h); g.restore(); }
    else g.drawImage(tex, sx, 0, sw, tex.height, x, hor + CAM_Y * px - h, step + .6, h);
    const a = 1 - Math.exp(-Math.max(0, z - 8) / 34); g.fillStyle = `rgba(${fog},${a.toFixed(3)})`;
    if (!flip) g.fillRect(x, HOR + CAM_Y * px - Math.min(h, 12.4 * px), step, Math.min(h, 12.4 * px));
    else g.fillRect(x, CAM_Y * px, step, h);
  }
}
/* 把立面朝鏡頭的貼圖放進場景；flip = 畫倒影 */
function board(g, img, x, y, w, h, z, sc, flip, cx) { const p = F * sc / z, X = cx + (x - cam.x) * p;
  if (!flip) g.drawImage(img, X - w * p / 2, HOR - (y + h - CAM_Y) * p, w * p, h * p);
  else { g.save(); g.translate(X, (y + CAM_Y) * p); g.scale(1, -1); g.drawImage(img, -w * p / 2, -h * p, w * p, h * p); g.restore(); } }

function objects(g, t, loop, sc, flip, cx) {
  const list = [], put = (z0, fn, near = NEAR) => { const z = mod(z0 - cam.z - near, PERIOD) + near; if (z < FAR) list.push([z, fn]); };
  for (const s of world.signs) put(s.z, z => {
    const p = F * sc / z, sp = s.spr, x = s.side * (HALF - s.off - sp.w / 2), l = lum(s, t, loop), vis = Math.exp(-Math.max(0, z - 10) / 42);
    const X = cx + (x - cam.x) * p, w = sp.w * p, h = sp.h * p; if (X + w < -20 || X - w > (flip ? refl.width : W) + 20) return;
    if (sp.scroll) sp.scroll(loop ? t / loop : t / 7);
    const img = sp.frames[sp.frames.length > 1 ? Math.floor(mod(t * 6, sp.frames.length)) : 0];
    g.globalAlpha = vis;
    if (!flip) {
      const Yt = HOR - (s.y + sp.h - CAM_Y) * p, Yb = HOR - (s.y - CAM_Y) * p, pb = F / (z + .28), inner = x - s.side * sp.w / 2;
      const Xi = cx + (inner - cam.x) * p, Xj = cx + (inner - cam.x) * pb, Xo = cx + (x + s.side * sp.w / 2 - cam.x) * p, Xw = cx + (s.side * HALF - cam.x) * p;
      const Ybt = HOR - (s.y + sp.h - CAM_Y) * pb, Ybb = HOR - (s.y - CAM_Y) * pb;
      g.fillStyle = "#15131c"; for (const q of [.2, .8]) g.fillRect(Math.min(Xo, Xw), Yt + h * q, Math.abs(Xw - Xo) + 1, Math.max(1, .07 * p)); // 鐵架
      if (!sp.round) { g.fillStyle = sp.side; g.beginPath(); g.moveTo(Xi, Yt); g.lineTo(Xj, Ybt); g.lineTo(Xj, Ybb); g.lineTo(Xi, Yb); g.fill();
        g.beginPath(); g.moveTo(Xi, Yb); g.lineTo(Xj, Ybb); g.lineTo(cx + (x + s.side * sp.w / 2 - cam.x) * pb, Ybb); g.lineTo(Xo, Yb); g.fill(); }
      hits.push([X - w / 2, Yt, w, h, s]);
    }
    if (l < 1) { board(g, img, x, s.y, sp.w, sp.h, z, sc, flip, cx); // 熄燈：蓋暗
      if (!flip) { g.fillStyle = `rgba(10,8,20,${(1 - l) * .86})`; const y0 = HOR - (s.y + sp.h - CAM_Y) * p; if (sp.round) { g.beginPath(); g.arc(X, y0 + h / 2, w / 2, 0, TAU); g.fill(); } else g.fillRect(X - w / 2, y0, w, h); }
      else { g.fillStyle = `rgba(6,5,14,${(1 - l) * .9})`; g.fillRect(X - w / 2, (s.y + CAM_Y) * p, w, h); } }
    else board(g, img, x, s.y, sp.w, sp.h, z, sc, flip, cx);
    g.globalAlpha = 1;
  }, 2.4);
  for (const o of world.props) put(o.z, z => { g.globalAlpha = Math.exp(-Math.max(0, z - 12) / 34); board(g, o.spr.cv, o.x, 0, o.spr.w, o.spr.h, z, sc, flip, cx);
    if (o.steam && !flip) { const p = F / z; for (let i = 0; i < 5; i++) { const q = mod((loop ? t / loop * 2 : t / 2.4) + o.ph + i / 5, 1), X = cx + (o.x - .5 - cam.x + Math.sin(q * 5 + i) * .12) * p, Y = HOR - (1.35 + q * 1.5 - CAM_Y) * p, R = (.14 + q * .38) * p;
      const l = g.createRadialGradient(X, Y, 0, X, Y, R); l.addColorStop(0, `rgba(255,240,220,${.3 * (1 - q) * Math.min(1, q * 6)})`); l.addColorStop(1, "rgba(255,240,220,0)"); g.fillStyle = l; g.fillRect(X - R, Y - R, R * 2, R * 2); } }
    g.globalAlpha = 1; });
  for (const o of world.people) put(o.z + (loop ? 0 : o.v * t), z => { const q = mod(t * 1.5 + o.ph, 1); g.globalAlpha = Math.exp(-Math.max(0, z - 14) / 34) * clamp((z - 4.6) / 1.6, 0, 1);
    board(g, (q < .5 ? o.a : o.b).cv, o.x, Math.abs(Math.sin(q * TAU)) * .035, 1.2, 2.05, z, sc, flip, cx); g.globalAlpha = 1; });
  for (const o of world.strings) put(o.z, z => { const p = F * sc / z, n = 7; g.globalAlpha = Math.exp(-Math.max(0, z - 12) / 40);
    const at = i => { const u = i / (n + 1); return [-HALF + u * HALF * 2, o.y - Math.sin(u * Math.PI) * .9]; };
    if (!flip) { g.strokeStyle = "#0d0a14"; g.lineWidth = Math.max(1, .03 * p); g.beginPath(); for (let i = 0; i <= n + 1; i++) { const [x, y] = at(i); g.lineTo(cx + (x - cam.x) * p, HOR - (y - CAM_Y) * p); } g.stroke(); }
    for (let i = 1; i <= n; i++) { const [x, y] = at(i); board(g, lantern.cv, x + Math.sin(TAU * (loop ? t / loop : t / 4) + i) * .05, y - .95, .62, .95, z, sc, flip, cx); } g.globalAlpha = 1; }, 3);
  list.sort((a, b) => b[0] - a[0]); for (const [z, fn] of list) fn(z);
}

function frame(t, loop) {
  const th = world.th, g = ctx, cx = CX + cam.yaw; hits = []; const strip = 2;
  // 天空
  let l = g.createLinearGradient(0, 0, 0, HOR); l.addColorStop(0, th.sky[0]); l.addColorStop(.55, th.sky[1]); l.addColorStop(1, th.sky[2]); g.fillStyle = l; g.fillRect(0, 0, W, HOR + 2);
  if (!rainOn) for (const s of world.stars) { g.fillStyle = `rgba(255,250,235,${.25 + .5 * s[2]})`; g.fillRect(s[0], s[1], 1.6, 1.6); }
  // 遠方大樓
  const fr = rngOf(7); for (let i = 0; i < 16; i++) { const w = W * (.018 + fr() * .025), x = cx + (i - 8) * W * .026, h = H * (.06 + fr() * .16) * (1 - Math.abs(i - 8) / 14); g.fillStyle = `rgba(${th.fog.map(v => Math.round(v * .62)).join()},.9)`; g.fillRect(x, HOR - h, w, h + 2);
    for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(255,214,140,${.2 + fr() * .5})`; g.fillRect(x + fr() * (w - 3), HOR - h * (.1 + fr() * .85), 2, 2.4); } }
  l = g.createRadialGradient(cx, HOR, 4, cx, HOR, H * .42); l.addColorStop(0, `rgba(${th.haze},.6)`); l.addColorStop(1, `rgba(${th.haze},0)`); g.fillStyle = l; g.fillRect(0, 0, W, HOR + 2);
  // 地面
  l = g.createLinearGradient(0, HOR, 0, H); l.addColorStop(0, `rgb(${th.fog.join()})`); l.addColorStop(.12, shade(th.asphalt, 2.2)); l.addColorStop(1, th.asphalt); g.fillStyle = l; g.fillRect(0, HOR, W, H - HOR);
  // 倒影（真的把場景倒過來再畫一次）
  if (!lite || odd++ % 3 === 0) {
  rg.globalAlpha = 1; rg.fillStyle = "#05050c"; rg.fillRect(0, 0, refl.width, refl.height);
  l = rg.createRadialGradient(cx / Q, 0, 2, cx / Q, 0, refl.height * .8); l.addColorStop(0, `rgba(${th.haze},.62)`); l.addColorStop(1, `rgba(${th.haze},0)`); rg.fillStyle = l; rg.fillRect(0, 0, refl.width, refl.height);
  walls(rg, 0, refl.width, 1 / Q, true, cx / Q); objects(rg, t, loop, 1 / Q, true, cx / Q);
  for (let k = 0; k < refl.height; k++) { const y = k * Q; // 水窪遮罩依透視貼在地上
    const z = F * CAM_Y / (y + 1), v = mod((cam.z + z) * 40, 512), uw = Math.min(512, W * z / F * 40), u0 = mod(256 + cam.x * 40 - uw * cx / W, 512);
    if (z < 40) { rg.drawImage(world.mask, u0, Math.min(511, v), Math.max(1, Math.min(uw, 512 - u0)), 1, 0, k, refl.width * Math.min(1, (512 - u0) / uw), 1);
      if (u0 + uw > 512) rg.drawImage(world.mask, 0, Math.min(511, v), u0 + uw - 512, 1, refl.width * (512 - u0) / uw, k, refl.width * (u0 + uw - 512) / uw, 1); } }
  }
  g.globalCompositeOperation = "screen"; g.globalAlpha = rainOn ? .92 : .5;
  const ph = loop ? t / loop * TAU : t * 1.6;
  for (let y = 0; y < H - HOR; y += strip) { const a = 1.2 + y / (H - HOR) * 7, o = (Math.sin(y * .33 / (1 + y * .006) + ph * 2) + Math.sin(y * .11 - ph)) * a * .5;
    g.drawImage(refl, 0, y / Q, refl.width, strip / Q, o - 6, HOR + y, W + 12, strip); }
  g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  for (const s of [-1, 1]) { g.fillStyle = "rgba(214,44,40,.55)"; const e = (x, z) => [cx + (x - cam.x) * F / z, HOR + CAM_Y * F / z]; g.beginPath(); g.moveTo(...e(s * 3.02, 2)); g.lineTo(...e(s * 3.02, 50)); g.lineTo(...e(s * 3.14, 50)); g.lineTo(...e(s * 3.14, 2)); g.fill(); } // 紅線
  walls(g, 0, W, 1, false, cx);
  g.strokeStyle = "rgba(9,8,16,.85)"; for (const w of world.wires) { g.lineWidth = 1.4; g.beginPath(); for (let i = 0; i < 230; i++) { const z = 2.4 + i * .25, wz = mod(cam.z + z, 15) / 15, y = w.y - Math.sin(wz * Math.PI) * .7; g.lineTo(cx + (w.x - cam.x) * F / z, HOR - (y - CAM_Y) * F / z); } g.stroke(); }
  objects(g, t, loop, 1, false, cx);
  // 光暈：取亮部、縮小再放大疊回去
  const glow = b1.getContext("2d"); glow.globalCompositeOperation = "source-over"; glow.drawImage(main, 0, 0, b1.width, b1.height); glow.globalCompositeOperation = "multiply"; glow.drawImage(b1, 0, 0);
  for (const [s, d] of [[b1, b2], [b2, b3]]) { const q = d.getContext("2d"); q.imageSmoothingQuality = "high"; q.drawImage(s, 0, 0, d.width, d.height); }
  g.imageSmoothingQuality = "high"; g.globalCompositeOperation = "screen"; g.globalAlpha = .42; g.drawImage(b2, 0, 0, W, H); g.globalAlpha = .42; g.drawImage(b3, 0, 0, W, H); g.globalAlpha = 1;
  if (rainOn) { g.lineWidth = 1.2; const T = loop || 4;
    for (const d of world.drops) { const y = mod(d.y + t / T * d.c, 1) * (H * 1.2) - H * .1, x = d.x * W * 1.1 - y * .05, len = 14 + 34 * d.d; g.strokeStyle = `rgba(205,222,255,${.1 + d.d * .2})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x - len * .05, y + len); g.stroke(); }
    for (const s of world.splash) { const q = mod(t / T * s.c + s.ph, 1), p = F / s.z, X = cx + (s.x - cam.x) * p, Y = HOR + CAM_Y * p; g.strokeStyle = `rgba(220,230,255,${.4 * (1 - q)})`; g.beginPath(); g.ellipse(X, Y, .13 * q * p, .035 * q * p, 0, 0, TAU); g.stroke(); } }
  g.globalCompositeOperation = "source-over";
  l = g.createRadialGradient(CX, H * .55, Math.min(W, H) * .5, CX, H * .55, Math.max(W, H) * .72); l.addColorStop(0, "rgba(4,3,12,0)"); l.addColorStop(1, "rgba(4,3,12,.5)"); g.fillStyle = l; g.fillRect(0, 0, W, H);
}
function loopCam(t, T) { const a = t / T * TAU; cam.z = 1.3 - Math.cos(a) * 1.3; cam.x = Math.sin(a) * .28; cam.yaw = 0; }

/* ---------- GIF 編碼（自己寫的 GIF89a + LZW） ---------- */
function gifEncode(frames, w, h, delay) {
  const hist = new Uint32Array(32768), sum = new Float64Array(32768 * 3);
  for (const d of frames) for (let i = 0; i < d.length; i += 4 * 3) { const k = d[i] >> 3 << 10 | d[i + 1] >> 3 << 5 | d[i + 2] >> 3; hist[k]++; sum[k * 3] += d[i]; sum[k * 3 + 1] += d[i + 1]; sum[k * 3 + 2] += d[i + 2]; }
  let boxes = [[]]; for (let k = 0; k < 32768; k++) if (hist[k]) boxes[0].push(k);
  const ch = [10, 5, 0], stat = b => { let best = 0, ax = 0, n = 0; for (const k of b) n += hist[k]; for (let a = 0; a < 3; a++) { let lo = 31, hi = 0; for (const k of b) { const v = k >> ch[a] & 31; if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo > best) { best = hi - lo; ax = a; } } return { b, ax, score: best * Math.pow(n, .38), n }; };
  boxes = boxes.map(stat);
  while (boxes.length < 256) { let m = 0; boxes.forEach((b, i) => { if (b.score > boxes[m].score) m = i; }); const x = boxes[m]; if (x.b.length < 2 || !x.score) break;
    x.b.sort((p, q) => (p >> ch[x.ax] & 31) - (q >> ch[x.ax] & 31)); let c = 0, i = 0; while (i < x.b.length - 1 && c < x.n / 2) c += hist[x.b[i++]]; i = Math.max(1, i); boxes.splice(m, 1, stat(x.b.slice(0, i)), stat(x.b.slice(i))); }
  const pal = new Uint8Array(768); boxes.forEach((x, i) => { let r = 0, g = 0, b = 0; for (const k of x.b) { r += sum[k * 3]; g += sum[k * 3 + 1]; b += sum[k * 3 + 2]; } pal[i * 3] = r / x.n; pal[i * 3 + 1] = g / x.n; pal[i * 3 + 2] = b / x.n; });
  const cache = new Int16Array(32768).fill(-1), near = k => { if (cache[k] >= 0) return cache[k]; const r = (k >> 10) * 8 + 4, g = (k >> 5 & 31) * 8 + 4, b = (k & 31) * 8 + 4; let m = 0, bd = 1e9; for (let i = 0; i < boxes.length; i++) { const x = pal[i * 3] - r, y = pal[i * 3 + 1] - g, z = pal[i * 3 + 2] - b, dd = x * x * 3 + y * y * 6 + z * z; if (dd < bd) { bd = dd; m = i; } } return cache[k] = m; };
  let out = new Uint8Array(1 << 20), n = 0; const byte = v => { if (n === out.length) { const o = new Uint8Array(n * 2); o.set(out); out = o; } out[n++] = v; }, u16 = v => { byte(v & 255); byte(v >> 8); }, str = s => { for (const c of s) byte(c.charCodeAt(0)); };
  str("GIF89a"); u16(w); u16(h); byte(0xf7); byte(0); byte(0); pal.forEach(byte); byte(0x21); byte(0xff); byte(11); str("NETSCAPE2.0"); byte(3); byte(1); u16(0); byte(0);
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (const d of frames) {
    byte(0x21); byte(0xf9); byte(4); byte(0); u16(delay); byte(0); byte(0); byte(0x2c); u16(0); u16(0); u16(w); u16(h); byte(0); byte(8);
    let block = [], acc = 0, bits = 0, size = 9, next = 258, dict = new Map(), cur = -1;
    const flush = () => { byte(block.length); block.forEach(byte); block = []; }, code = c => { acc |= c << bits; bits += size; while (bits >= 8) { block.push(acc & 255); acc >>>= 8; bits -= 8; if (block.length === 255) flush(); } };
    code(256);
    for (let i = 0, p = 0; i < w * h; i++, p += 4) { const e = (bayer[(i % w & 3) + ((i / w | 0) & 3) * 4] - 7.5) * .55, q = v => (v = v + e, v < 0 ? 0 : v > 255 ? 31 : v >> 3), px = near(q(d[p]) << 10 | q(d[p + 1]) << 5 | q(d[p + 2]));
      if (cur < 0) { cur = px; continue; } const k = cur << 8 | px, f = dict.get(k);
      if (f !== undefined) cur = f; else { code(cur); if (next < 4096) { dict.set(k, next); if (next === 1 << size && size < 12) size++; next++; } else { code(256); dict = new Map(); next = 258; size = 9; } cur = px; } }
    code(cur); code(257); if (bits) block.push(acc & 255); if (block.length) flush(); byte(0);
  }
  byte(0x3b); return out.subarray(0, n);
}
function gifFrames(count, T, gw) { const gh = Math.round(gw * H / W), c = canvas(gw, gh), g = c.getContext("2d", { willReadFrequently: true }), out = []; g.imageSmoothingQuality = "high";
  const keep = { ...cam }; for (let i = 0; i < count; i++) { const t = i / count * T; loopCam(t, T); frame(t, T); g.drawImage(main, 0, 0, gw, gh); out.push(g.getImageData(0, 0, gw, gh).data); } Object.assign(cam, keep); return [out, gw, gh, Math.round(T / count * 100)]; }

/* ---------- 輸出模式（給 make_street.py 用） ---------- */
build();
if (CFG.export) {
  const out = {}; const b64 = u => { let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  if (CFG.export.includes("png")) { loopCam(0, 4); frame(0.4, 4); out.png = main.toDataURL("image/png").split(",")[1]; }
  if (CFG.export.includes("gif")) out.gif = b64(gifEncode(...gifFrames(CFG.gifFrames, 4, CFG.gifWidth)));
  if (CFG.export.includes("signs")) out.signs = names.map((n, i) => { const r = rngOf(CFG.seed + i * 97), st = CFG.styles[i % CFG.styles.length], s = makeSign(n, st, r, theme, true); return { name: n, style: st, png: s.frames[0].toDataURL("image/png").split(",")[1] }; });
  document.body.textContent = ""; const p = document.createElement("pre"); p.id = "result"; p.textContent = "@@BEGIN@@" + JSON.stringify(out).replace(/[<>&\u007f-\uffff]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) + "@@END@@"; document.body.appendChild(p); return;
}

/* ---------- 互動 ---------- */
const view = document.getElementById("view"), vg = view.getContext("2d", { alpha: false }), $ = id => document.getElementById(id); view.width = W; view.height = H;
const calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
let slow = 0, last = performance.now(), t = 0, vel = 0, auto = calm ? 0 : 1, drag = null, sideN = 0, tipTimer;
const tip = s => { $("tip").textContent = s; $("tip").style.opacity = 1; clearTimeout(tipTimer); tipTimer = setTimeout(() => $("tip").style.opacity = 0, 3800); };
tip($("tip").textContent);
function tick(now) { slow += now - last > 40 ? 1 : slow > 0 ? -1 : 0; if (slow > 45) lite = true; const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt * (calm ? .15 : 1);
  if (!drag) { cam.z += (auto * .85 + vel) * dt; vel *= Math.exp(-dt * 2.5); if (auto) cam.x += (Math.sin(t * .35) * .35 - cam.x) * dt; cam.yaw *= Math.exp(-dt * .35); }
  frame(t, 0); vg.drawImage(main, 0, 0); requestAnimationFrame(tick); }
requestAnimationFrame(tick);
const toScene = e => { const b = view.getBoundingClientRect(), k = Math.max(b.width / W, b.height / H); return [(e.clientX - b.left - b.width / 2) / k + W / 2, (e.clientY - b.top - b.height / 2) / k + H / 2]; };
view.addEventListener("pointerdown", e => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; view.setPointerCapture(e.pointerId); });
view.addEventListener("pointermove", e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy); cam.yaw = clamp(cam.yaw + dx, -W * .3, W * .3); cam.z += dy * .03; vel = dy * .9; });
view.addEventListener("pointerup", e => { if (drag && drag.moved < 8) { const [x, y] = toScene(e), h = [...hits].reverse().find(q => x > q[0] && x < q[0] + q[2] && y > q[1] && y < q[1] + q[3]); if (h) { h[4].on = h[4].on ? 0 : 1; h[4].t0 = t; } } drag = null; });
view.addEventListener("pointercancel", () => drag = null);
view.addEventListener("wheel", e => { e.preventDefault(); vel = clamp(vel - e.deltaY * .02, -14, 14); }, { passive: false });
addEventListener("keydown", e => { if (e.target.tagName === "INPUT") return; if (e.key === "ArrowUp") vel = 5; if (e.key === "ArrowDown") vel = -5; });
$("add").addEventListener("submit", e => { e.preventDefault(); const n = $("name").value.trim(); if (!n) return; names.unshift(n); const side = sideN++ % 2 ? 1 : -1;
  // 換掉前方最近的一塊招牌
  const c = world.signs.filter(s => s.side === side && s.y < 5).map(s => [mod(s.z - cam.z, PERIOD), s]).filter(q => q[0] > Math.max(9.5, F * 4.3 / (W / 2) + 1.5)).sort((a, b) => a[0] - b[0])[0]; if (!c) return;
  const st = CFG.styles.filter(x => ["box", "neon", "bulbs"].includes(x)); const s = c[1]; s.spr = makeSign(n, st.length ? st[Math.floor(Math.random() * st.length)] : CFG.styles[0], Math.random, theme); fitSpan(s); s.name = n; s.y = Math.max(3, Math.min(s.y, 12.4 - s.spr.h)); s.off = .3; s.on = 1; s.t0 = t;
  $("name").value = ""; tip(`「${n}」掛在${side < 0 ? "左" : "右"}邊了`); });
const rainLabel = () => $("rain").textContent = rainOn ? "雨：開" : "雨：關"; rainLabel();
$("rain").onclick = () => { rainOn = !rainOn; rainLabel(); };
$("theme").onclick = () => { theme = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length]; build(); tip("色調：" + THEMES[theme].label); };
const save = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
$("png").onclick = () => main.toBlob(b => save(b, "neon-street.png"));
$("gif").onclick = () => { $("gif").disabled = true; $("gif").textContent = "製作中…"; setTimeout(() => { try { save(new Blob([gifEncode(...gifFrames(CFG.gifFrames, 4, CFG.gifWidth))], { type: "image/gif" }), "neon-street.gif"); } finally { $("gif").disabled = false; $("gif").textContent = "存 GIF"; last = performance.now(); } }, 60); };
})();
