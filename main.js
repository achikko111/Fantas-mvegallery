/* ============================================================
   Fantas mvegallery — 按参考站实测布局重构的动画引擎
   - 加载动画：30 张图从四周聚拢成 45° 菱形，随后散开
   - Slider：窄条图片竖向滚动，鱼眼/柱面畸变
   - GSAP ticker 统一驱动 Lenis.raf 与 OGL.render
   - 中央菱形光标 / 分类 / About / Grid / 详情页转场
   ============================================================ */

import gsap from './vendor/gsap.mjs';
import Lenis from './vendor/lenis.mjs';
import { Renderer, Camera, Transform, Plane, Program, Mesh, Texture } from './vendor/ogl.mjs';
import { SITE, PROJECTS, CATEGORIES } from './data.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = window.matchMedia('(pointer: coarse)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const lerp = (a, b, t) => a + (b - a) * t;
const pad2 = (n) => String(n).padStart(2, '0');
const TOTAL = PROJECTS.length;

// 禁用浏览器滚动恢复，避免刷新时加载动画与滚动位置错乱
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.scrollTo(0, 0);

/* ---------- 着色器：鱼眼/柱面桶形畸变 ---------- */
const VERTEX = /* glsl */ `
  precision highp float;
  attribute vec3 position;
  attribute vec2 uv;
  uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
  uniform float uDistort;      // 鱼眼强度（滚动/加载时增大）
  uniform float uWind;
  uniform vec2  uWindDir;
  uniform float uInactive;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // 桶形鱼眼：中间向前凸、上下边缘向后收（边缘呈向内弯的弧线）
    float ny = uv.y - 0.5;
    float bow = (ny * ny * 4.0) * uDistort;
    pos.z -= bow;
    // 横向同样中间凸、两侧收
    float nx = uv.x - 0.5;
    pos.z -= (nx * nx * 2.0) * uDistort * 0.5;

    // 风场波纹（滚动速度驱动）
    float axis = dot(uv - 0.5, uWindDir);
    pos.z += sin(axis * 6.28318) * uWind * 0.12 + axis * uWind * 0.4;

    vec4 world = modelMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D uTexture;
  uniform vec2 uResolution, uMeshSize;
  uniform float uAlpha, uTextureReady, uInactive, uWorldPx;
  varying vec2 vUv;
  #define PARALLAX 0.06

  vec2 coverUv(vec2 uv, vec2 texSize, vec2 meshSize) {
    vec2 s = meshSize / texSize;
    float sc = max(s.x, s.y);
    vec2 ns = texSize * sc;
    vec2 off = (ns - meshSize) / ns * 0.5;
    return uv * meshSize / ns + off;
  }
  void main() {
    // 因顶点着色器的弯曲在片元做轻微 UV 补偿
    vec2 coords = vUv;
    coords.y += (vUv.y - 0.5) * PARALLAX;
    vec2 uv = coverUv(coords, uResolution, uMeshSize);
    vec4 tex = texture2D(uTexture, uv);

    float lum = dot(tex.rgb, vec3(0.2126, 0.7152, 0.0722));
    tex.rgb = mix(tex.rgb, vec3(lum) * 0.55, uInactive);
    gl_FragColor = tex;
    gl_FragColor.a *= uAlpha * uTextureReady;

    vec2 feather = max(vec2(uWorldPx * 1.5) / uMeshSize, vec2(1e-5));
    vec2 e = smoothstep(vec2(0.0), feather, vUv) * smoothstep(vec2(0.0), feather, 1.0 - vUv);
    gl_FragColor.a *= e.x * e.y;
  }
`;

/* ---------- 场景 ---------- */
const wrap = $('#gl-wrap');
let renderer, gl, scene, camera, geometry;
const items = [];
let webglOK = true;

function viewport() {
  const fov = camera.fov * Math.PI / 180;
  const h = 2 * Math.tan(fov / 2) * camera.position.z;
  return { width: h * gl.canvas.width / gl.canvas.height, height: h };
}

function makeUniforms(texture, w, h) {
  return {
    uTexture: { value: texture },
    uResolution: { value: [1, 1] },
    uMeshSize: { value: [w, h] },
    uAlpha: { value: 0 },
    uTextureReady: { value: 1 },
    uDistort: { value: 0 },
    uWind: { value: 0 },
    uWindDir: { value: [0, 1] },
    uInactive: { value: 0 },
    uWorldPx: { value: 2 },
  };
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function initGL() {
  try {
    renderer = new Renderer({ dpr: Math.min(devicePixelRatio || 1, 2), alpha: true, antialias: true });
    gl = renderer.gl;
    gl.clearColor(0, 0, 0, 0);
    wrap.appendChild(gl.canvas);
    camera = new Camera(gl, { fov: 45 });
    camera.position.set(0, 0, 5);
    scene = new Transform();
    geometry = new Plane(gl, { widthSegments: 32, heightSegments: 32 });

    for (let i = 0; i < TOTAL; i++) {
      const source = await loadImage(PROJECTS[i].image);
      const img = source || { width: 600, height: 800 };
      const texture = new Texture(gl, {
        image: img, generateMipmaps: false,
        minFilter: gl.LINEAR, magFilter: gl.LINEAR,
        wrapS: gl.CLAMP_TO_EDGE, wrapT: gl.CLAMP_TO_EDGE,
      });
      const uniforms = makeUniforms(texture, 1, 1);
      uniforms.uResolution.value = [img.width || img.naturalWidth, img.height || img.naturalHeight];
      const program = new Program(gl, { vertex: VERTEX, fragment: FRAGMENT, uniforms,
        transparent: true, depthTest: false, depthWrite: false, cullFace: null });
      const mesh = new Mesh(gl, { geometry, program });
      mesh.setParent(scene);
      items.push({ mesh, uniforms, index: i, x: 0, y: 0, w: 1, h: 1 });
    }
    resize();
  } catch (err) {
    console.warn('[gallery] WebGL failed, fallback.', err);
    webglOK = false;
    wrap.remove();
  }
}

/* ---------- 加载菱形动画（DOM，与主 WebGL Slider 分离） ---------- */
function diamondPositions(n) {
  // 生成 n 个落在旋转 45° 菱形网格上的坐标（曼哈顿半径递增）
  const pts = [[0, 0]];
  for (let r = 1; pts.length < n; r++) {
    for (let k = 0; k < r && pts.length < n; k++) {
      pts.push([r, k], [-r, k], [k, r], [k, -r]);
    }
    for (let k = 0; k < r && pts.length < n; k++) {
      pts.push([r, -k], [-r, -k], [-k, r], [-k, -r]);
    }
  }
  return pts.slice(0, n);
}

function buildIntro() {
  const grid = $('#intro-grid');
  const positions = diamondPositions(TOTAL);
  const cell = Math.min(window.innerWidth, window.innerHeight) * 0.072;
  const gap = cell * 1.06;
  const cells = [];
  positions.forEach(([row, col], i) => {
    const el = document.createElement('div');
    el.className = 'intro__cell';
    el.style.backgroundImage = `url("${PROJECTS[i].image}")`;
    el.style.width = el.style.height = `${cell}px`;
    el.style.margin = `${-cell / 2}px 0 0 ${-cell / 2}px`;
    // 旋转坐标系：(col,row) → 屏幕，父容器已 rotate(45deg)，这里用直角网格
    const x = col * gap;
    const y = row * gap;
    el.dataset.tx = x;
    el.dataset.ty = y;
    // 起始：从屏幕四角飞入
    const ang = (i / TOTAL) * Math.PI * 2;
    const far = Math.max(window.innerWidth, window.innerHeight) * 0.9;
    el.style.transform = `translate(${Math.cos(ang) * far}px, ${Math.sin(ang) * far}px) rotate(-45deg)`;
    grid.appendChild(el);
    cells.push(el);
  });
  return cells;
}

function playIntro(cells) {
  return new Promise((resolve) => {
    if (reduced) { $('#intro').classList.add('is-hidden'); resolve(); return; }
    const tl = gsap.timeline({ onComplete: resolve });
    // 1) 聚拢成菱形
    cells.forEach((el, i) => {
      tl.to(el, {
        x: Number(el.dataset.tx), y: Number(el.dataset.ty),
        opacity: 1, rotation: -45,
        duration: 1.15, ease: 'power3.out',
      }, i * 0.012);
    });
    // 2) 菱形停留后整体放大淡出，进入 Slider
    tl.to(cells, { scale: 1.35, opacity: 0, duration: .7, ease: 'power2.in', stagger: { amount: .18, from: 'center' } }, '+=0.35');
    tl.to('#intro', { opacity: 0, duration: .5, ease: 'power2.inOut' }, '<');
    tl.set('#intro', { display: 'none' });
  });
}

/* ---------- Lenis ---------- */
let lenis = null;
function initScroll() {
  if (reduced) return;
  lenis = new Lenis({
    duration: 1.2,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true, wheelMultiplier: 1,
    touchMultiplier: coarse ? 2 : 1, syncTouch: false,
  });
  lenis.stop();
}

let lastY = 0, velocity = 0, activeIndex = 0, locked = false;
let introDone = false;

function frame(time) {
  if (lenis) lenis.raf(time * 1000);
  const y = lenis ? lenis.scroll : window.scrollY;
  const delta = y - lastY; lastY = y;
  velocity = lerp(velocity, delta, .12);

  updateActive(y);
  updateHudState(y);

  if (webglOK && items.length && introDone) {
    const v = viewport();
    const spacingPx = window.innerHeight * 0.38;
    const spacingW = spacingPx * (v.height / window.innerHeight);
    const progress = y / spacingPx;
    const imgW = Math.min(v.width * .175, 1.42);  // 静止时方形
    const imgH = imgW;
    const worldPerPx = v.height / window.innerHeight;
    // 速率归一化：静止=0，快速滑动→1。只有中线（活动）图片据此弯曲+放大
    const speed = clamp(Math.abs(velocity) * .012, 0, 1);

    for (const it of items) {
      const rel = it.index - progress;
      const targetY = -rel * spacingW;
      it.y = lerp(it.y, targetY, .16);
      it.mesh.position.set(0, it.y, 0);

      const u = it.uniforms;
      const dist = Math.abs(rel);
      const isCenter = dist < .5;
      // 中线图片随速率放大，其余保持原尺寸
      const grow = isCenter ? 1 + speed * .3 : 1;
      const w = imgW * grow, h = imgH * grow;
      it.mesh.scale.set(w, h, 1);

      const alpha = clamp(1 - Math.pow(dist / 1.25, 2), 0, 1);
      u.uAlpha.value = lerp(u.uAlpha.value, alpha, .18);
      u.uMeshSize.value = [w, h];
      u.uWorldPx.value = worldPerPx;
      u.uInactive.value = lerp(u.uInactive.value, it.index === activeIndex ? 0 : .85, .1);
      // 弯曲：静止时所有图片都是方形直线；仅中线图片随速率弯曲
      const targetDistort = isCenter ? speed * 1.15 : 0;
      u.uDistort.value = lerp(u.uDistort.value, targetDistort, .18);
      u.uWind.value = lerp(u.uWind.value, isCenter ? clamp(velocity * .0018, -.5, .5) : 0, .14);
      u.uWindDir.value = [0, 1];
    }
    renderer.render({ scene, camera });
  }
}
gsap.ticker.add(frame);
gsap.ticker.lagSmoothing(0);

function updateActive(y) {
  const spacingPx = window.innerHeight * 0.38;
  const idx = clamp(Math.round(y / spacingPx), 0, TOTAL - 1);
  if (idx !== activeIndex) {
    activeIndex = idx;
    $('#counter-current').textContent = pad2(idx);
    const p = PROJECTS[idx];
    $('#current-cat').textContent = p.category;
    $$('.categories__list button').forEach((b) => b.classList.toggle('is-active', b.dataset.cat === p.categoryId));
  }
}

function updateHudState(y) {
  if (locked || !introDone) return;
  const heroHidden = y > window.innerHeight * .15 || introDone;
  hero.classList.toggle('is-hidden', heroHidden);
  const show = introDone && (y > 4 || heroHidden);
  hud.classList.toggle('is-visible', show);
}

/* ---------- HUD ---------- */
const hero = $('#hero');
const hud = $('#hud');
const discover = $('#discover');

function buildHUD() {
  $('#counter-total').textContent = pad2(TOTAL);
  const cats = $('#categories');
  CATEGORIES.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.cat = c.id; b.textContent = c.label;
    b.addEventListener('click', () => filterCategory(c.id));
    cats.appendChild(b);
  });
  cats.firstElementChild.classList.add('is-active');
  // Grid
  const grid = $('#grid');
  PROJECTS.forEach((p, i) => {
    const el = document.createElement('article');
    el.className = 'grid__item';
    el.innerHTML = `<div class="grid__media" style="background-image:url('${p.image}')"></div>`;
    el.addEventListener('click', () => { setMode('slider'); scrollToIndex(i); });
    grid.appendChild(el);
  });
}

function revealGrid() {
  const nodes = $$('.grid__item');
  const mid = Math.floor(nodes.length / 2), far = Math.max(mid, nodes.length - 1 - mid, 1);
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const i = nodes.indexOf(en.target);
      const d = .22 * (Math.abs(i - mid) / far);
      gsap.to(en.target.querySelector('.grid__media'), {
        clipPath: 'inset(0% 0% 0% 0%)', duration: .8 - d, delay: d, ease: 'power3.out',
      });
      io.unobserve(en.target);
    });
  }, { threshold: .12 });
  nodes.forEach((n) => io.observe(n));
}

function filterCategory(id) {
  $$('.categories__list button').forEach((b) => b.classList.toggle('is-active', b.dataset.cat === id));
  if (id === 'all') { scrollToIndex(0); return; }
  const i = PROJECTS.findIndex((p) => p.categoryId === id);
  if (i >= 0) scrollToIndex(i);
}

function scrollToIndex(i) {
  const target = i * window.innerHeight * 0.38;
  if (lenis) lenis.scrollTo(target, { duration: 1.1, easing: (t) => 1 - Math.pow(1 - t, 3) });
  else window.scrollTo({ top: target, behavior: reduced ? 'auto' : 'smooth' });
}

/* ---------- 交互 ---------- */
discover.addEventListener('click', () => scrollToIndex(0));
$('#about').addEventListener('click', () => {
  locked = true; if (lenis) lenis.stop();
  const el = $('#info-view'); el.hidden = false;
  gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: .45 });
});
$('#cursor-diamond').addEventListener('click', () => openProject(activeIndex));

$$('[data-close]').forEach((b) => b.addEventListener('click', () => {
  const el = b.dataset.close === 'info' ? $('#info-view') : $('#project-panel');
  gsap.to(el, { opacity: 0, duration: .35, onComplete: () => {
    el.hidden = true; gsap.set(el, { opacity: 1 }); locked = false; if (lenis) lenis.start();
  }});
}));

/* ---------- 详情页转场 ---------- */
const transitionLayer = $('#transition-layer');
const overlay = $('#transition-overlay');
const panel = $('#project-panel');
const cubicInOut = (e) => e < .5 ? 4 * e * e * e : 1 - Math.pow(-2 * e + 2, 3) / 2;

function openProject(index) {
  if (locked) return;
  locked = true;
  const p = PROJECTS[index];
  const rect = { left: window.innerWidth * .405, top: window.innerHeight * .34,
    width: window.innerWidth * .19, height: window.innerHeight * .32 };
  overlay.style.backgroundImage = `url("${p.image}")`;
  gsap.set(overlay, { left: rect.left, top: rect.top, width: rect.width, height: rect.height, opacity: 1 });
  transitionLayer.hidden = false;
  if (lenis) lenis.stop();
  const mx = clamp(window.innerWidth * .04, 20, 64);
  const target = { left: mx, top: window.innerHeight * .1,
    width: window.innerWidth - mx * 2, height: window.innerHeight * .76 };
  gsap.timeline({ onComplete: () => {
    $('#project-category').textContent = p.category;
    $('#project-year').textContent = p.year;
    $('#project-title').textContent = p.title;
    $('#project-subtitle').textContent = p.subtitle;
    $('#project-description').textContent = p.description;
    $('#project-index').textContent = `${pad2(index)} / ${pad2(TOTAL - 1)}`;
    $('#project-hero').style.backgroundImage = `url("${p.image}")`;
    panel.hidden = false;
    gsap.fromTo(panel, { opacity: 0 }, { opacity: 1, duration: .4 });
    gsap.to(overlay, { opacity: 0, duration: .3, onComplete: () => { transitionLayer.hidden = true; } });
    window.dispatchEvent(new CustomEvent('hero-transition:finished'));
  }})
    .to(overlay, { left: target.left, top: target.top, duration: .75, ease: 'power3.inOut' }, 0)
    .to(overlay, { width: target.width, height: target.height, duration: 1.1, ease: cubicInOut }, 0);
}

/* ---------- 显示模式 ---------- */
const gridView = $('#grid-view');
function setMode(mode) {
  const s = $('[data-mode="slider"]'), g = $('[data-mode="grid"]');
  if (mode === 'grid') {
    document.body.classList.add('grid-mode');
    gridView.hidden = false; hud.classList.add('is-visible');
    wrap.style.opacity = '0'; s.classList.remove('is-active'); g.classList.add('is-active');
    if (lenis) lenis.stop();
    requestAnimationFrame(revealGrid);
  } else {
    document.body.classList.remove('grid-mode');
    gridView.hidden = true; wrap.style.opacity = '';
    s.classList.add('is-active'); g.classList.remove('is-active');
    if (lenis) lenis.start();
  }
}
$$('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

/* ---------- 尺寸 / 降级 ---------- */
function resize() {
  $('#scroll-space').style.height = `${TOTAL * window.innerHeight * 0.38 + window.innerHeight}px`;
  if (webglOK && renderer) renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize, { passive: true });

/* ---------- 启动 ---------- */
(async function boot() {
  $('#counter-total').textContent = pad2(TOTAL);
  resize();
  await initGL();
  initScroll();
  buildHUD();
  const cells = buildIntro();
  await playIntro(cells);
  introDone = true;
  // 加载动画结束后强制回到顶部，避免浏览器滚动恢复造成位置错乱
  if (lenis) { lenis.scrollTo(0, { immediate: true }); lenis.start(); }
  else window.scrollTo(0, 0);
  lastY = 0; velocity = 0; activeIndex = 0;
  hero.classList.add('is-hidden');
  hud.classList.add('is-visible');
  updateActive(lenis ? lenis.scroll : window.scrollY);
  frame(0);
})();
