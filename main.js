/* ============================================================
   Fantas mvegallery — animation engine
   移植自 mathildedechiara.com 的动画架构（学习自用）：
   - GSAP ticker 统一驱动 Lenis.raf 与 OGL.render，lagSmoothing(0)
   - OGL Plane(32×32) + 自定义顶点/片元着色器
   - Discover 菱形 CSS 状态动画
   - DOM overlay 的 slider → hero 转场 + hero-transition:finished
   - IntersectionObserver + clip-path 波浪揭示
   ============================================================ */

import gsap from './vendor/gsap.mjs';
import Lenis from './vendor/lenis.mjs';
import { Renderer, Camera, Transform, Plane, Program, Mesh, Texture } from './vendor/ogl.mjs';
import { SITE, PROJECTS } from './data.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = window.matchMedia('(pointer: coarse)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const lerp = (a, b, t) => a + (b - a) * t;
const pad2 = (n) => String(n + 1).padStart(2, '0');

/* ------------------------------------------------------------
   1. 程序化占位纹理 —— 用户放入 assets/ 并填 image 字段后自动替换
   ------------------------------------------------------------ */
function makeArtwork(project, index) {
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 1500;
  const x = c.getContext('2d');
  const [bg, main, light] = project.palette;

  const g = x.createLinearGradient(0, 0, 1200, 1500);
  g.addColorStop(0, light);
  g.addColorStop(.55, bg);
  g.addColorStop(1, main);
  x.fillStyle = g;
  x.fillRect(0, 0, 1200, 1500);

  // 柔和的建筑性色块
  const seed = index * 97 + 31;
  const rnd = (i) => {
    const v = Math.sin(seed + i * 12.9898) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let i = 0; i < 5; i++) {
    x.save();
    x.globalAlpha = .14 + rnd(i) * .16;
    x.fillStyle = i % 2 ? light : main;
    x.beginPath();
    const cx = 180 + rnd(i + 10) * 840;
    const cy = 200 + rnd(i + 20) * 1100;
    const rx = 180 + rnd(i + 30) * 380;
    const ry = 240 + rnd(i + 40) * 420;
    x.ellipse(cx, cy, rx, ry, rnd(i + 50) * Math.PI, 0, Math.PI * 2);
    x.fill();
    x.restore();
  }

  // 细线网格，制造编辑排版感
  x.strokeStyle = 'rgba(255,255,255,.16)';
  x.lineWidth = 1;
  for (let i = 1; i < 8; i++) {
    x.beginPath();
    x.moveTo(i * 150, 0);
    x.lineTo(i * 150, 1500);
    x.stroke();
  }
  for (let i = 1; i < 9; i++) {
    x.beginPath();
    x.moveTo(0, i * 166);
    x.lineTo(1200, i * 166);
    x.stroke();
  }

  // 中央留白与题签
  x.fillStyle = 'rgba(247,245,242,.82)';
  x.fillRect(90, 1080, 1020, 300);
  x.fillStyle = main;
  x.font = '86px Georgia, serif';
  x.fillText(project.title, 130, 1190, 940);
  x.font = '30px Helvetica, Arial, sans-serif';
  x.fillStyle = 'rgba(28,27,25,.55)';
  x.fillText(project.category.toUpperCase(), 132, 1250, 940);
  x.fillText(project.year, 132, 1305);

  // 细颗粒
  const img = x.getImageData(0, 0, 1200, 1500);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - .5) * 13;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  x.putImageData(img, 0, 0);
  return c;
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

/* ------------------------------------------------------------
   2. 着色器（直接移植分析报告中的实现，补充 hover 隆起）
   ------------------------------------------------------------ */
const VERTEX = /* glsl */ `
  precision highp float;
  attribute vec3 position;
  attribute vec2 uv;
  uniform mat4 modelMatrix;
  uniform mat4 viewMatrix;
  uniform mat4 projectionMatrix;
  uniform float u_distortionAmount;
  uniform float uWind;
  uniform vec2 uWindDir;
  uniform float uSphere;
  uniform float uSphereDepth;
  uniform float uHover;
  uniform vec2 uMouse;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;

    float d = distance(uv, vec2(0.5)) / 0.5;
    pos.z -= d * u_distortionAmount;

    float windAxis = dot(uv - 0.5, uWindDir);
    float bend = windAxis * uWind * 0.5;
    float ripple = sin(windAxis * 6.28318) * uWind * 0.12;
    pos.z += bend + ripple;

    float dist = distance(uv, uMouse);
    float bulge = smoothstep(0.5, 0.0, dist) * uHover * 0.3;
    pos.z += bulge;

    vec4 world = modelMatrix * vec4(pos, 1.0);
    float bow = uSphere * dot(world.xy, world.xy);
    world.z -= bow / (1.0 + bow / max(uSphereDepth, 1e-4));

    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D uTexture;
  uniform float u_parallax;
  uniform vec2 uResolution;
  uniform vec2 uMeshSize;
  uniform float uAlpha;
  uniform float uTextureReady;
  uniform float uInactive;
  uniform float uWorldPx;
  uniform float uUvAngle;
  varying vec2 vUv;
  #define PARALLAX_AMOUNT 0.1

  vec2 coverUv(vec2 uv, vec2 textureSize, vec2 meshSize) {
    vec2 s = meshSize / textureSize;
    float scale = max(s.x, s.y);
    vec2 newSize = textureSize * scale;
    vec2 offset = (newSize - meshSize) / newSize * 0.5;
    return uv * meshSize / newSize + offset;
  }

  void main() {
    vec2 coords = vUv;
    if (uUvAngle != 0.0) {
      float c = cos(uUvAngle);
      float s = sin(uUvAngle);
      coords = 0.5 + mat2(c, s, -s, c) * (vUv - 0.5) / (abs(c) + abs(s));
    }
    coords.y += u_parallax * PARALLAX_AMOUNT;
    vec2 uv = coverUv(coords, uResolution, uMeshSize);
    vec4 tex = texture2D(uTexture, uv);

    float lum = dot(tex.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 grey = vec3(lum);
    tex.rgb = mix(tex.rgb, grey * 0.6, uInactive);
    gl_FragColor = tex;
    gl_FragColor.a *= uAlpha * uTextureReady;

    vec2 feather = max(vec2(uWorldPx * 1.5) / uMeshSize, vec2(1e-5));
    vec2 e = smoothstep(vec2(0.0), feather, vUv) *
             smoothstep(vec2(0.0), feather, 1.0 - vUv);
    gl_FragColor.a *= e.x * e.y;
  }
`;

/* ------------------------------------------------------------
   3. 场景、纹理、mesh 池
   ------------------------------------------------------------ */
const wrap = $('#gl-wrap');
let renderer, gl, scene, camera, geometry;
const items = [];
const artworks = [];
let webglOK = true;

function viewport() {
  const fov = camera.fov * Math.PI / 180;
  const height = 2 * Math.tan(fov / 2) * camera.position.z;
  return { width: height * gl.canvas.width / gl.canvas.height, height };
}

function makeUniforms(texture, w, h) {
  return {
    uTexture: { value: texture },
    u_distortionAmount: { value: 0 },
    u_parallax: { value: 0 },
    uResolution: { value: [1, 1] },
    uMeshSize: { value: [w, h] },
    uAlpha: { value: 0 },
    uTextureReady: { value: 1 },
    uWind: { value: 0 },
    uWindDir: { value: [1, 0] },
    uWorldPx: { value: 2 },
    uSphere: { value: 0 },
    uSphereDepth: { value: 1 },
    uUvAngle: { value: 0 },
    uInactive: { value: 0 },
    uHover: { value: 0 },
    uMouse: { value: [.5, .5] },
  };
}

async function initGL() {
  try {
    renderer = new Renderer({ dpr: Math.min(window.devicePixelRatio || 1, 2), alpha: true, antialias: true });
    gl = renderer.gl;
    gl.clearColor(0, 0, 0, 0);
    wrap.appendChild(gl.canvas);

    camera = new Camera(gl, { fov: 45 });
    camera.position.set(0, 0, 5);
    scene = new Transform();
    geometry = new Plane(gl, { widthSegments: 32, heightSegments: 32 });

    for (let i = 0; i < PROJECTS.length; i++) {
      let source = await loadImage(PROJECTS[i].image);
      if (!source) source = makeArtwork(PROJECTS[i], i);
      artworks.push(source);

      const texture = new Texture(gl, {
        image: source,
        generateMipmaps: false,
        minFilter: gl.LINEAR,
        magFilter: gl.LINEAR,
        wrapS: gl.CLAMP_TO_EDGE,
        wrapT: gl.CLAMP_TO_EDGE,
      });

      const uniforms = makeUniforms(texture, 1, 1);
      uniforms.uResolution.value = [source.width || source.naturalWidth, source.height || source.naturalHeight];

      const program = new Program(gl, {
        vertex: VERTEX,
        fragment: FRAGMENT,
        uniforms,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        cullFace: null,
      });
      const mesh = new Mesh(gl, { geometry, program });
      mesh.setParent(scene);
      items.push({ mesh, uniforms, index: i, currentY: 0 });
    }
    resize();
  } catch (err) {
    console.warn('[gallery] WebGL init failed, falling back to DOM gallery.', err);
    webglOK = false;
    wrap.remove();
  }
}

/* ------------------------------------------------------------
   4. Lenis + GSAP 统一 ticker（按分析报告配置）
   ------------------------------------------------------------ */
let lenis = null;
function initScroll() {
  if (reduced) return;
  lenis = new Lenis({
    duration: 1.2,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    direction: 'vertical',
    gestureOrientation: 'vertical',
    smoothWheel: true,
    wheelMultiplier: 1,
    touchMultiplier: coarse ? 2 : 1,
    syncTouch: false,
  });
}

let lastY = 0;
let velocity = 0;
let activeIndex = 0;
let interactionLocked = false;

function frame(time) {
  if (lenis) lenis.raf(time * 1000);

  const y = lenis ? lenis.scroll : window.scrollY;
  const delta = y - lastY;
  lastY = y;
  velocity = lerp(velocity, delta, .12);

  updateHeroState(y);
  updateActive(y);

  if (webglOK && items.length) {
    const v = viewport();
    const spacingPx = window.innerHeight * 1.28;
    const spacingW = spacingPx * (v.height / window.innerHeight);
    // 首屏保持纯净：图片初始位于视口下方一屏处，滚动后才进入
    const progress = y / spacingPx - 1;
    const imgW = Math.min(v.width * .27, 2.35);
    const imgH = imgW * 1.25;
    const worldPerPx = v.height / window.innerHeight;

    for (const it of items) {
      const rel = it.index - progress;
      // Y 轴正向朝上：滚动时图片自下而上穿过视口中心
      const targetY = -rel * spacingW;
      it.currentY = lerp(it.currentY, targetY, .14);
      it.mesh.position.y = it.currentY;
      it.mesh.scale.set(imgW, imgH, 1);

      const u = it.uniforms;
      const dist = Math.abs(rel);
      const alpha = clamp(1 - Math.pow(dist / 1.3, 2), 0, 1);
      u.uAlpha.value = lerp(u.uAlpha.value, alpha, .16);
      u.uMeshSize.value = [imgW, imgH];
      u.uWorldPx.value = worldPerPx;
      u.u_parallax.value = clamp(rel * .85, -1, 1);
      u.uInactive.value = lerp(u.uInactive.value, it.index === activeIndex ? 0 : 1, .1);
      u.uUvAngle.value = lerp(u.uUvAngle.value, clamp(rel * .015, -.05, .05), .1);
      u.u_distortionAmount.value = lerp(u.u_distortionAmount.value, clamp(Math.abs(velocity) * .0035, 0, .55), .14);
      u.uWind.value = lerp(u.uWind.value, clamp(velocity * .0016, -.45, .45), .14);
      u.uWindDir.value = [delta >= 0 ? 1 : -1, .12];
    }
    updateHover(v, imgW, imgH);
    renderer.render({ scene, camera });
  }
}
gsap.ticker.add(frame);
gsap.ticker.lagSmoothing(0);

/* ------------------------------------------------------------
   5. 首屏 / HUD 状态
   ------------------------------------------------------------ */
const hero = $('#hero');
const hud = $('#hud');
const discover = $('#discover');
let hudVisible = false;

function updateHeroState(y) {
  if (interactionLocked) return;
  const p = clamp(y / (window.innerHeight * .85), 0, 1);
  hero.style.opacity = String(1 - p);
  hero.style.transform = `translateY(${-p * 60}px)`;
  hero.style.pointerEvents = p > .6 ? 'none' : 'auto';

  const show = y > window.innerHeight * .55;
  if (show !== hudVisible) {
    hudVisible = show;
    hud.classList.toggle('is-visible', show);
    hud.setAttribute('aria-hidden', String(!show));
    if (show) revealMinimap();
  }
}

function updateActive(y) {
  const spacingPx = window.innerHeight * 1.28;
  const idx = clamp(Math.round(y / spacingPx - 1), 0, PROJECTS.length - 1);
  if (idx !== activeIndex) {
    activeIndex = idx;
    $('#counter-current').textContent = pad2(idx);
    $('#hud-title').textContent = PROJECTS[idx].title;
    $$('.categories button').forEach((b) => b.classList.toggle('is-active', b.dataset.cat === PROJECTS[idx].category));
    $$('.minimap__item').forEach((b, i) => b.classList.toggle('is-active', i === idx));
  }
}

/* ------------------------------------------------------------
   6. Hover 隆起（鼠标位置 → mesh 局部 UV）
   ------------------------------------------------------------ */
const mouse = { x: -10, y: -10 };
window.addEventListener('pointermove', (e) => {
  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -((e.clientY / window.innerHeight) * 2 - 1);
}, { passive: true });

function updateHover(v, imgW, imgH) {
  let over = false;
  for (const it of items) {
    const u = it.uniforms;
    const cx = it.mesh.position.x / (v.width / 2);
    const cy = it.mesh.position.y / (v.height / 2);
    const hx = (imgW / 2) / (v.width / 2);
    const hy = (imgH / 2) / (v.height / 2);
    const inside = Math.abs(mouse.x - cx) < hx && Math.abs(mouse.y - cy) < hy && u.uAlpha.value > .4;
    u.uHover.value = lerp(u.uHover.value, inside ? 1 : 0, .12);
    if (inside) {
      over = true;
      u.uMouse.value = [
        clamp((mouse.x - cx) / (2 * hx) + .5, 0, 1),
        clamp((mouse.y - cy) / (2 * hy) + .5, 0, 1),
      ];
    }
  }
  if (!interactionLocked && !hud.hidden) document.body.style.cursor = over ? 'pointer' : '';
}

function meshRect(mesh) {
  const v = viewport();
  const cx = (mesh.position.x / (v.width / 2) * .5 + .5) * window.innerWidth;
  const cy = (-mesh.position.y / (v.height / 2) * .5 + .5) * window.innerHeight;
  const w = (mesh.scale.x / (v.width / 2) * .5) * window.innerWidth;
  const h = (mesh.scale.y / (v.height / 2) * .5) * window.innerHeight;
  return { left: cx - w / 2, top: cy - h / 2, width: w, height: h };
}

/* ------------------------------------------------------------
   7. HUD 数据填充：分类 / minimap / 波浪揭示
   ------------------------------------------------------------ */
function artworkURL(i) {
  const src = artworks[i];
  if (!src) return '';
  if (typeof src.toDataURL === 'function') return src.toDataURL('image/jpeg', .6);
  return src.src || '';
}

function buildHUD() {
  $('#counter-total').textContent = pad2(PROJECTS.length - 1);
  $('#headerYear').textContent = SITE.year;
  $('#hud-title').textContent = PROJECTS[0].title;

  const cats = $('#categories');
  const unique = [...new Set(PROJECTS.map((p) => p.category))];
  unique.forEach((cat) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.cat = cat;
    b.textContent = cat;
    b.addEventListener('click', () => {
      const i = PROJECTS.findIndex((p) => p.category === cat);
      scrollToIndex(i);
    });
    cats.appendChild(b);
  });

  const mini = $('#minimap');
  PROJECTS.forEach((p, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'minimap__item';
    b.setAttribute('aria-label', p.title);
    b.style.backgroundImage = `url("${artworkURL(i)}")`;
    b.addEventListener('click', () => scrollToIndex(i));
    mini.appendChild(b);
  });
  $$('.minimap__item')[0]?.classList.add('is-active');
  cats.firstElementChild?.classList.add('is-active');
}

function revealMinimap() {
  const nodes = $$('.minimap__item');
  if (!nodes.length || nodes[0].dataset.revealed) return;
  nodes[0].dataset.revealed = '1';
  if (reduced) {
    gsap.set(nodes, { clipPath: 'inset(0 0 0 0)' });
    return;
  }
  gsap.set(nodes, { clipPath: 'inset(0% 100% 0% 0%)' });
  const mid = Math.floor(nodes.length / 2);
  const far = Math.max(mid, nodes.length - 1 - mid, 1);
  const io = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    io.disconnect();
    nodes.forEach((n, i) => {
      const d = .25 * (Math.abs(i - mid) / far);
      gsap.to(n, {
        clipPath: 'inset(0% 0% 0% 0%)',
        duration: .85 - d,
        delay: d,
        ease: 'power3.out',
        onComplete: () => gsap.set(n, { clearProps: 'clipPath' }),
      });
    });
  }, { threshold: .15 });
  io.observe($('#minimap'));
}

function scrollToIndex(i) {
  const target = (i + 1) * window.innerHeight * 1.28;
  if (lenis) lenis.scrollTo(target, { duration: 1.1, easing: (t) => 1 - Math.pow(1 - t, 3) });
  else window.scrollTo({ top: target, behavior: reduced ? 'auto' : 'smooth' });
}

/* ------------------------------------------------------------
   8. Discover 交互
   ------------------------------------------------------------ */
discover.addEventListener('pointerenter', () => discover.classList.add('is-hover'));
discover.addEventListener('pointerleave', () => discover.classList.remove('is-hover'));
discover.addEventListener('click', () => {
  discover.classList.add('is-leaving');
  setTimeout(() => discover.classList.remove('is-leaving'), 700);
  scrollToIndex(0);
});

/* ------------------------------------------------------------
   9. Hero 转场 + 项目详情（DOM overlay，1.1s cubic in-out）
   ------------------------------------------------------------ */
const layer = $('#transition-layer');
const overlay = $('#transition-overlay');
const panel = $('#project-panel');
const cubicInOut = (e) => e < .5 ? 4 * e * e * e : 1 - Math.pow(-2 * e + 2, 3) / 2;
let currentProject = 0;

function openProject(index) {
  if (interactionLocked) return;
  interactionLocked = true;
  currentProject = index;
  const p = PROJECTS[index];
  const rect = webglOK && items[index]
    ? meshRect(items[index].mesh)
    : { left: window.innerWidth * .3, top: window.innerHeight * .2, width: window.innerWidth * .4, height: window.innerHeight * .6 };

  overlay.style.backgroundImage = `url("${artworkURL(index)}")`;
  gsap.set(overlay, {
    left: rect.left, top: rect.top,
    width: rect.width, height: rect.height,
    opacity: 1, force3D: true,
  });
  layer.hidden = false;

  const marginX = clamp(window.innerWidth * .03, 16, 48);
  const marginY = clamp(window.innerHeight * .04, 24, 64);
  const heroH = Math.min(window.innerHeight * .8 - marginY, window.innerHeight * .72);
  const target = {
    left: marginX,
    top: marginY + 64,
    width: window.innerWidth - marginX * 2,
    height: heroH,
  };

  if (lenis) lenis.stop();
  gsap.timeline({
    onComplete() {
      fillPanel(p, index);
      panel.hidden = false;
      gsap.fromTo(panel, { opacity: 0 }, { opacity: 1, duration: .45, ease: 'power2.out' });
      gsap.to(overlay, { opacity: 0, duration: .35, onComplete: () => { layer.hidden = true; } });
      window.dispatchEvent(new CustomEvent('hero-transition:finished'));
    },
  })
    .to(overlay, { left: target.left, top: target.top, duration: .75, ease: 'power3.inOut' }, 0)
    .to(overlay, { width: target.width, height: target.height, duration: 1.1, ease: cubicInOut }, 0);
}

function fillPanel(p, index) {
  $('#project-category').textContent = p.category;
  $('#project-year').textContent = p.year;
  $('#project-title').textContent = p.title;
  $('#project-subtitle').textContent = p.subtitle;
  $('#project-description').textContent = p.description;
  $('#project-index').textContent = `${pad2(index)} / ${pad2(PROJECTS.length - 1)}`;
  $('#project-hero').style.backgroundImage = `url("${artworkURL(index)}")`;
  $('.project-panel__content').style.opacity = '0';
  gsap.to('.project-panel__content', { opacity: 1, duration: .7, delay: .1, ease: 'power2.out' });
}

function closePanel(which) {
  const el = which === 'info' ? $('#info-view') : panel;
  gsap.to(el, {
    opacity: 0, duration: .4, ease: 'power2.in',
    onComplete() {
      el.hidden = true;
      gsap.set(el, { opacity: 1 });
      interactionLocked = false;
      if (lenis) lenis.start();
      document.body.style.cursor = '';
    },
  });
}
$$('[data-close]').forEach((b) => b.addEventListener('click', () => closePanel(b.dataset.close)));

$('#explore').addEventListener('click', () => openProject(activeIndex));
window.addEventListener('click', (e) => {
  if (interactionLocked || !hudVisible || webglOK === false) return;
  if (!gridView.hidden || !$('#info-view').hidden || !panel.hidden) return;
  if (e.target.closest('button, a')) return;
  const r = meshRect(items[activeIndex].mesh);
  if (e.clientX >= r.left && e.clientX <= r.left + r.width && e.clientY >= r.top && e.clientY <= r.top + r.height) {
    openProject(activeIndex);
  }
});

/* ------------------------------------------------------------
   10. Info / Grid 视图
   ------------------------------------------------------------ */
$$('[data-nav]').forEach((b) => b.addEventListener('click', () => {
  $$('[data-nav]').forEach((n) => n.classList.toggle('is-active', n === b));
  if (b.dataset.nav === 'info') {
    interactionLocked = true;
    if (lenis) lenis.stop();
    const el = $('#info-view');
    el.hidden = false;
    gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: .5, ease: 'power2.out' });
  } else {
    if (!$('#info-view').hidden) closePanel('info');
  }
}));

const gridView = $('#grid-view');
let gridBuilt = false;
let savedScroll = 0;
function buildGrid() {
  if (gridBuilt) return;
  gridBuilt = true;
  gridView.innerHTML = `
    <div class="grid-view__head">
      <h2>Index</h2>
      <span>${pad2(PROJECTS.length - 1)} projects — ${SITE.year}</span>
    </div>
    <div class="grid">${PROJECTS.map((p, i) => `
      <article class="grid__item" data-index="${i}">
        <div class="grid__media" style="background-image:url('${artworkURL(i)}')"></div>
        <div class="grid__caption"><strong>${p.title}</strong><span>${pad2(i)}</span></div>
      </article>`).join('')}</div>`;
  $$('.grid__item', gridView).forEach((el) => {
    el.addEventListener('click', () => {
      setMode('slider');
      scrollToIndex(Number(el.dataset.index));
    });
  });
}

function revealGrid() {
  const nodes = $$('.grid__item', gridView);
  const mid = Math.floor(nodes.length / 2);
  const far = Math.max(mid, nodes.length - 1 - mid, 1);
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const i = nodes.indexOf(entry.target);
      const d = .22 * (Math.abs(i - mid) / far);
      gsap.to(entry.target.querySelector('.grid__media'), {
        clipPath: 'inset(0% 0% 0% 0%)',
        duration: .85 - d, delay: d, ease: 'power3.out',
      });
      io.unobserve(entry.target);
    });
  }, { threshold: .15 });
  nodes.forEach((n) => io.observe(n));
}

function setMode(mode) {
  const sliderBtn = $('[data-mode="slider"]');
  const gridBtn = $('[data-mode="grid"]');
  if (mode === 'grid') {
    buildGrid();
    gridView.hidden = false;
    hud.classList.remove('is-visible');
    wrap.style.opacity = '0';
    sliderBtn.classList.remove('is-active');
    gridBtn.classList.add('is-active');
    if (lenis) lenis.stop();
    requestAnimationFrame(revealGrid);
  } else {
    gridView.hidden = true;
    wrap.style.opacity = '';
    sliderBtn.classList.add('is-active');
    gridBtn.classList.remove('is-active');
    if (lenis) lenis.start();
  }
}
$$('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

/* ------------------------------------------------------------
   11. 尺寸与降级
   ------------------------------------------------------------ */
function resize() {
  const height = `${PROJECTS.length * window.innerHeight * 1.28 + window.innerHeight}px`;
  if (!webglOK || !renderer) {
    $('#scroll-space').style.height = height;
    return;
  }
  renderer.setSize(window.innerWidth, window.innerHeight);
  $('#scroll-space').style.height = height;
  // 首帧初始化：将 mesh 放到各自目标位置，避免全部堆在原点
  const v = viewport();
  const spacingW = window.innerHeight * 1.28 * (v.height / window.innerHeight);
  items.forEach((it) => {
    if (!it.initialized) {
      it.currentY = -(it.index + 1) * spacingW;
      it.mesh.position.y = it.currentY;
      it.initialized = true;
    }
  });
}
window.addEventListener('resize', resize, { passive: true });

function initFallback() {
  const space = $('#scroll-space');
  space.style.height = 'auto';
  space.style.pointerEvents = 'auto';
  space.innerHTML = PROJECTS.map((p, i) => `
    <article class="fallback-item" data-index="${i}">
      <div style="background-image:url('${artworkURL(i)}')"></div>
      <h2>${p.title}</h2><p>${p.subtitle}</p>
    </article>`).join('');
  const style = document.createElement('style');
  style.textContent = `
    .fallback-item{max-width:620px;margin:0 auto 18vh;padding:0 var(--pad-x)}
    .fallback-item>div{width:100%;aspect-ratio:4/5;background-size:cover;background-position:center}
    .fallback-item h2{font:400 clamp(28px,5vw,52px)/1 var(--serif);margin:16px 0 6px}
    .fallback-item p{font:italic 18px var(--serif);color:#5c7d72;margin:0}`;
  document.head.appendChild(style);
  $$('.fallback-item', space).forEach((el) => el.addEventListener('click', () => openProject(Number(el.dataset.index))));
}

/* ------------------------------------------------------------
   12. 启动
   ------------------------------------------------------------ */
(async function boot() {
  $('#counter-total').textContent = pad2(PROJECTS.length - 1);
  await initGL();
  initScroll();
  buildHUD();
  resize();
  if (!webglOK) initFallback();
  frame(0);
})();
