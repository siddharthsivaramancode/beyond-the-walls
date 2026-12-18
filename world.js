// The task world: a plane of sand at dusk, a great glowing tree, and one small figure for each thing Claude finished in the last two days.
// Click a figure to read what happened. Esc goes back to the desktop.
// If the Blender scene (world.glb) is there it is used; until then the same world is built here from simple shapes.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const $ = q => document.querySelector(q), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// In your own words
const GREETING = "Hello, sir. Nice to meet you. I've seen that you've been working on these projects, huh? Nice. I'll get you in right now.", GOODBYE = 'Thank you. And see you later.';
const nap = t => new Promise(r => setTimeout(r, t)), ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const ago = t => { const m = (Date.now() - t) / 6e4; return m < 60 ? Math.max(1, m | 0) + ' min ago' : m < 1440 ? (m / 60 | 0) + (m < 120 ? ' hour ago' : ' hours ago') : (m / 1440 | 0) + ' days ago'; };

// ---- the greeting, typed out while everything loads, and read aloud if you want
const voice = $('#voice input'); voice.checked = localStorage.getItem('world-voice') === '1';
voice.onchange = () => { localStorage.setItem('world-voice', voice.checked ? '1' : '0'); if (voice.checked) speak(); else { speechSynthesis.cancel(); tape?.pause(); } };
let tape = null;
async function speak(line = 'hello') {
  speechSynthesis.cancel(); tape?.pause();
  // Your own recording, if there is one in the HUD task world folder
  try { const a = new Audio('/voice/' + line); await a.play(); tape = a; return; } catch {}
  const u = new SpeechSynthesisUtterance(line === 'bye' ? GOODBYE : GREETING), vs = speechSynthesis.getVoices();
  u.voice = vs.find(v => /Natural/i.test(v.name) && /Andrew|Guy|Brian|Christopher/i.test(v.name)) || vs.find(v => /Andrew|Guy|Christopher|Brian/i.test(v.name) && /en-US/i.test(v.lang)) || vs.find(v => /David|Mark/i.test(v.name)) || vs.find(v => /^en/i.test(v.lang)) || null; u.rate = .97; u.pitch = .92; speechSynthesis.speak(u);
}
const typed = (async () => {
  const p = $('#greet p'); if (voice.checked) { if (!speechSynthesis.getVoices().length) await Promise.race([new Promise(r => speechSynthesis.onvoiceschanged = r), nap(600)]); speak(); }
  if (calm) { p.textContent = GREETING; } else for (let i = 1; i <= GREETING.length; i++) { p.textContent = GREETING.slice(0, i); await nap(/[.,?]/.test(GREETING[i - 1]) ? 230 : 34); }
  $('#greet').classList.add('typed'); await nap(700);
})();

// ---- the scene
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2; renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.prepend(renderer.domElement); renderer.domElement.tabIndex = -1;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, .5, 2600);
scene.fog = new THREE.FogExp2(0x0b1631, .0042);
const composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .9, .6, .6); composer.addPass(bloom); composer.addPass(new OutputPass());
const SUN_AT = new THREE.Vector3(0, 46, -620);

// A soft round glow, drawn once
const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const glow = (color, size, opacity = 1) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); s.scale.setScalar(size); return s; };

function sky() {
  const g = new THREE.SphereGeometry(1800, 32, 16), m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: SUN_AT.clone().normalize() } },
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 sun;void main(){float h=clamp(d.y,-.2,1.);vec3 top=vec3(.012,.028,.075),mid=vec3(.06,.12,.27),low=vec3(.22,.33,.55);
      vec3 c=mix(low,mid,smoothstep(-.02,.16,h));c=mix(c,top,smoothstep(.16,.7,h));float s=max(dot(d,sun),0.);c+=vec3(.9,.72,.45)*pow(s,40.)*.55+vec3(.35,.45,.7)*pow(s,6.)*.25;gl_FragColor=vec4(c,1.);}` });
  scene.add(new THREE.Mesh(g, m));
  // Stars, only in the upper sky
  const n = 1400, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const u = Math.random() * Math.PI * 2, v = .12 + Math.random() * .88, r = 1700; p.set([Math.cos(u) * Math.sqrt(1 - v * v) * r, v * r, Math.sin(u) * Math.sqrt(1 - v * v) * r], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(p, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: .75, fog: false, depthWrite: false })));
}
// The sun low on the horizon. Its ring only hints at an eye watching over the sand.
function sun() {
  const s = new THREE.Group(); s.position.copy(SUN_AT); s.name = 'Sun';
  const mat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, fog: false, depthWrite: false });
  s.add(glow(0x9fb8ff, 520, .55), glow(0xffe2b0, 210, .9), new THREE.Mesh(new THREE.CircleGeometry(48, 64), mat(0xfff1d2)));
  const ring = new THREE.Mesh(new THREE.RingGeometry(17, 30, 64), mat(0x4f93b3, .62)), dark = new THREE.Mesh(new THREE.CircleGeometry(9, 48), mat(0x0c1a33, .7));
  ring.position.z = dark.position.z = .5; dark.position.z = 1; s.add(ring, dark); scene.add(s); return s;
}
// Dunes, smooth near the tree so the figures stand level
const dune = (x, z) => { const r = Math.hypot(x, z), flat = THREE.MathUtils.smoothstep(r, 46, 130);
  return flat * (Math.sin(x * .021 + z * .006) * 3.4 + Math.sin(z * .017 - x * .011) * 4.2 + Math.sin((x + z) * .06) * .9) + Math.sin(r * .09) * .25; };
function sand() {
  const g = new THREE.PlaneGeometry(2400, 2400, 220, 220); g.rotateX(-Math.PI / 2); const p = g.attributes.position, c = new Float32Array(p.count * 3), a = new THREE.Color(0x56709c), b = new THREE.Color(0xa9bfe0);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = dune(x, z); p.setY(i, y); const k = THREE.MathUtils.clamp(.45 + y * .07 + Math.random() * .05, 0, 1); a.clone().lerp(b, k).toArray(c, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .93, metalness: 0, emissive: 0x0e1c3a, emissiveIntensity: .55 })); m.name = 'Sand'; scene.add(m);
  // Threads of light running out from the tree across the sand
  for (let i = 0; i < 16; i++) { const pts = [], ang = i / 16 * Math.PI * 2 + Math.random() * .3, bend = (Math.random() - .5) * .9, len = 260 + Math.random() * 420;
    for (let s = 0; s <= 70; s++) { const t = s / 70, r = 10 + t * len, u = ang + bend * t * t, x = Math.cos(u) * r, z = Math.sin(u) * r; pts.push(new THREE.Vector3(x, dune(x, z) + .25, z)); }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x9fd2ff, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false })); scene.add(line); }
}
// A huge branching tree that glows from inside. Built from tapered pieces, each split a little differently.
function tree() {
  const parts = [], tips = [], up = new THREE.Vector3(0, 1, 0); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const piece = (from, to, r0, r1) => { const d = to.clone().sub(from), g = new THREE.CylinderGeometry(r1, r0, d.length(), 7, 1); g.translate(0, d.length() / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize())); g.translate(from.x, from.y, from.z); parts.push(g); };
  const grow = (from, dir, len, r, depth) => { const to = from.clone().addScaledVector(dir, len); piece(from, to, r, r * .68); if (depth === 0 || r < .12) { tips.push(to); return; }
    const kids = depth > 4 ? 2 : 2 + (rnd() < .5 ? 1 : 0);
    for (let k = 0; k < kids; k++) { const yaw = rnd() * Math.PI * 2, tilt = .35 + rnd() * .5, d = dir.clone().lerp(new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw)), tilt).normalize(); d.y = Math.max(d.y, depth > 5 ? .45 : .05); d.normalize();
      grow(to, d, len * (.68 + rnd() * .14), r * .64, depth - 1); } };
  // Roots spreading into the sand
  for (let i = 0; i < 7; i++) { const u = i / 7 * Math.PI * 2 + rnd() * .4, d = new THREE.Vector3(Math.cos(u), -.18, Math.sin(u)).normalize(); grow(new THREE.Vector3(0, 1.4, 0), d, 9 + rnd() * 6, 1.1, 1); }
  grow(new THREE.Vector3(0, -1, 0), up.clone(), 22, 3.4, 7);
  const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: 0x0e1a33, emissive: 0x8cc8ff, emissiveIntensity: .85, roughness: .6 })); m.name = 'Tree';
  const g = new THREE.Group(); g.add(m);
  const n = tips.length, p = new Float32Array(n * 3); tips.forEach((t, i) => t.toArray(p, i * 3)); const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.add(new THREE.Points(tg, new THREE.PointsMaterial({ map: glowTex, color: 0xcfeaff, size: 5, transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending })));
  g.add(at(glow(0x7fb8ff, 150, .35), 0, 40, 0)); scene.add(g); return g;
}
// Specks of light drifting up out of the sand
let motes, glbMotes = false; function drift() {
  const n = calm ? 200 : 700, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const r = 8 + Math.random() * 260, u = Math.random() * Math.PI * 2; p.set([Math.cos(u) * r, Math.random() * 90, Math.sin(u) * r], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  motes = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTex, color: 0xbfe0ff, size: 1.6, transparent: true, opacity: .8, depthWrite: false, blending: THREE.AdditiveBlending })); scene.add(motes);
}
// One small figure, warm against the blue so they're easy to find
function figure() {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xf3dfae, emissive: 0x7a5418, emissiveIntensity: .45, roughness: .7 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.5, 1.15, 4, 10), m); body.position.y = 1.08; const head = new THREE.Mesh(new THREE.SphereGeometry(.42, 14, 10), m); head.position.y = 2.33;
  g.add(body, head, at(glow(0xf3dfae, 3.4, .5), 0, .12, 0)); return g;
}
const hemi = new THREE.HemisphereLight(0x7f9ee0, 0x0a1022, .9); scene.add(hemi);
const key = new THREE.DirectionalLight(0xffd9a6, 1.6); key.position.copy(SUN_AT).normalize().multiplyScalar(200); scene.add(key);
const rim = new THREE.PointLight(0x9fd2ff, 900, 160, 1.6); rim.position.set(0, 30, 0); scene.add(rim);
// How the Blender scene glows: the exporter keeps only base colours, so each part gets its look back here
const PULSE = { value: 0 };
const GLOWING = new Set(['Canopy', 'Stars', 'Core', 'Sun', 'Halo', 'Motes', 'Glow']);
function dress(m) {
  if (m.name === 'Sky') return new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  if (m.name === 'Veins') { // light pulses running along every vein, outward from the tree
    const v = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    v.onBeforeCompile = sh => { sh.uniforms.uTime = PULSE; sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'uniform float uTime; varying vec3 vW;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', 'float d = length(vW.xz) * .9 + vW.y * 1.4; outgoingLight *= .55 + 1.25 * pow(.5 + .5 * sin(d * .35 - uTime * 2.2), 6.0);\n#include <opaque_fragment>'); };
    return v; }
  if (m.name === 'Corona') return new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide });
  if (GLOWING.has(m.name)) return new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: !['Stars', 'Sun', 'Halo'].includes(m.name) });
  const s = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 });
  // Textures the scene brings along: bark and the sand's ripples
  if (m.map) { s.map = m.map; } if (m.normalMap) { s.normalMap = m.normalMap; s.normalScale.set(1.4, 1.4); }
  if (m.name === 'Sand') { s.emissive.set('#ffffff'); s.emissiveIntensity = .9; s.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor.rgb;'); }; }
  return s;
}

// ---- the Blender scene, if it is ready
const want = { start: { at: new THREE.Vector3(0, 150, 230), look: SUN_AT.clone() }, tree: { at: new THREE.Vector3(0, 15, 62), look: new THREE.Vector3(0, 13, 0) } };
let figureModel = null, spots = [];
async function load() {
  let made = null; try { made = await new GLTFLoader().loadAsync('/world.glb'); } catch { /* not made yet: build it here */ }
  if (made) {
    const w = made.scene, find = n => w.getObjectByName(n); scene.add(w); w.updateMatrixWorld(true);
    w.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(dress) : dress(o.material); });
    if (!find('Sky')) sky(); if (!find('Sun')) sun(); if (!find('Sand')) sand(); if (!find('Tree') && !find('Trunk')) tree(); motes = find('Motes') || null; glbMotes = !!motes;
    // Its own light and haze
    scene.fog = new THREE.FogExp2('#0a1430', .0016); scene.remove(hemi, rim); scene.add(new THREE.HemisphereLight('#7fa8ff', '#0a1430', .9));
    const sp = find('Sun'); if (sp) { sp.getWorldPosition(SUN_AT); bloom.strength = .75; bloom.radius = .5; bloom.threshold = .62; key.color.set('#9fc2ff'); key.intensity = 2.2; key.position.copy(SUN_AT); }
    const base = new THREE.Vector3(); (find('Trunk') || find('Tree'))?.getWorldPosition(base); const crown = crownLight = new THREE.PointLight('#8cbfff', 260, 160, 1.6); crown.position.set(base.x, base.y + 90, base.z); scene.add(crown);
    const f = find('Figure'); if (f) { f.removeFromParent(); figureModel = f; }
    ground = find('Sand') || null; let bk = null; w.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.name === 'Bark' && !bk) bk = m; });
    BARK = new THREE.MeshStandardMaterial({ color: bk?.map ? 0xffffff : 0x4a5670, roughness: .86, metalness: 0, emissive: 0x0f2244, emissiveIntensity: .25, map: bk?.map || null, normalMap: bk?.normalMap || null }); if (BARK.map) BARK.map.wrapS = BARK.map.wrapT = THREE.RepeatWrapping; if (BARK.normalMap) { BARK.normalMap.wrapS = BARK.normalMap.wrapT = THREE.RepeatWrapping; BARK.normalScale.set(1.6, 1.6); }
    // The trunk: the Blender one with its sockets when it's there, otherwise one grown here. The old branches make way for your repos.
    const tk = find('Trunk'); if (tk) { const p = new THREE.Vector3(); tk.getWorldPosition(p); const box = new THREE.Box3().setFromObject(tk); trunkTop.set(p.x, box.max.y, p.z);
      w.traverse(o => { if (/^Socket_\d+$/.test(o.name)) { const p = new THREE.Vector3(), q = new THREE.Quaternion(); o.getWorldPosition(p); o.getWorldQuaternion(q); sockets[+o.name.slice(7) - 1] = { p, d: new THREE.Vector3(0, 1, 0).applyQuaternion(q), tr: o.userData.trunk_radius || 2 }; } }); sockets = sockets.filter(Boolean); }
    if (tk) tk.traverse(o => { if (o.isMesh) o.material = BARK; });
    if (!sockets.length) { const old = find('Tree'), p = new THREE.Vector3(); if (old) { old.getWorldPosition(p); old.visible = false; } trunk(p); }
    find('Canopy') && (find('Canopy').visible = false);
    for (const [k, n] of [['start', 'Camera_Start'], ['tree', 'Camera_Tree']]) { const c = find(n); if (c) { const at = new THREE.Vector3(), q = new THREE.Quaternion(); c.getWorldPosition(at); c.getWorldQuaternion(q); want[k] = { at, look: at.clone().add(new THREE.Vector3(0, 0, -50).applyQuaternion(q)) }; } }
    w.traverse(o => { const m = /^Spot_(\d+)$/.exec(o.name); if (m) { const p = new THREE.Vector3(), q = new THREE.Quaternion(); o.getWorldPosition(p); o.getWorldQuaternion(q); spots[+m[1] - 1] = { p, q }; } }); spots = spots.filter(Boolean);
  } else { sky(); sun(); sand(); BARK = new THREE.MeshStandardMaterial({ color: 0x1b2436, roughness: .8, emissive: 0x1d3a66, emissiveIntensity: .25 }); trunk(new THREE.Vector3()); }
  if (!motes) drift();
}
// Where figures stand when the scene has no spots: a loose ring around the tree, nearest first
const spotFor = i => { if (spots[i]) return spots[i].p; const r = 17 + Math.sqrt(i) * 5.2, u = i * 2.39996 + .6, x = Math.cos(u) * r, z = Math.sin(u) * r; return new THREE.Vector3(x, dune(x, z), z); };

// ---- the tree grows from your GitHub repos: one limb for each, thicker and longer with more commits,
// lit gold where there were commits in the last two weeks. A new repo grows a new limb.
let BARK = null, trunkTop = new THREE.Vector3(0, 24, 0), sockets = [], limbs = [];
const seen = (() => { try { return JSON.parse(localStorage.getItem('world-seen')) || {}; } catch { return {}; } })();
function trunk(base) {
  // A strong flared trunk with buttress roots, used until the Blender trunk is ready
  const pts = []; for (let i = 0; i <= 24; i++) { const y = i / 24 * 26, r = 1.7 + 2.6 * Math.exp(-y / 2.2) + .25 * Math.sin(y * .7); pts.push(new THREE.Vector2(r, y)); }
  const g = new THREE.Group(), m = new THREE.Mesh(new THREE.LatheGeometry(pts, 22), BARK); g.add(m);
  for (let i = 0; i < 9; i++) { const u = i / 9 * Math.PI * 2 + Math.sin(i * 7) * .2, out = 7 + (i % 3) * 2.5, c = new THREE.CatmullRomCurve3([new THREE.Vector3(Math.cos(u) * 1.4, 4.2, Math.sin(u) * 1.4), new THREE.Vector3(Math.cos(u) * 3.4, 1.4, Math.sin(u) * 3.4), new THREE.Vector3(Math.cos(u + .15) * out, -.4, Math.sin(u + .15) * out)]);
    g.add(new THREE.Mesh(tube(c, 1.3, .25, 10), BARK)); }
  g.position.copy(base); scene.add(g); trunkTop.set(base.x, base.y + 25, base.z);
  for (let i = 0; i < 16; i++) { const y = 13 + (i % 8) * 1.55 + (i >= 8 ? .8 : 0), u = i * 2.39996, r = 1.7 + .2, p = new THREE.Vector3(base.x + Math.cos(u) * r, base.y + y, base.z + Math.sin(u) * r);
    sockets.push({ p, d: new THREE.Vector3(Math.cos(u), .75 + (y - 13) * .05, Math.sin(u)).normalize() }); }
}
// A tapered tube along a curve
function tube(curve, r0, r1, seg = 8, rad = 7) {
  const g = new THREE.TubeGeometry(curve, seg, 1, rad, false), p = g.attributes.position, n = rad + 1;
  for (let i = 0; i <= seg; i++) { const k = r0 + (r1 - r0) * (i / seg), c = curve.getPointAt(i / seg); for (let j = 0; j < n; j++) { const v = i * n + j; p.setXYZ(v, c.x + (p.getX(v) - c.x) * k, c.y + (p.getY(v) - c.y) * k, c.z + (p.getZ(v) - c.z) * k); } }
  const uv = g.attributes.uv, wraps = Math.max(1, Math.round(2 * Math.PI * (r0 + r1) / 2 / 2.4)), along = curve.getLength() / 2.4;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * wraps, uv.getX(i) * along);
  g.computeVertexNormals(); return g;
}
const sizeOf = c => Math.log2(1 + Math.max(0, c));
// Each repo has its own colour, from cyan through electric blue to violet; commits in the last two weeks burn gold
const hashOf = s => [...s].reduce((a, ch) => Math.imul(a ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);
const hueFor = name => new THREE.Color().setHSL(.49 + (hashOf(name) % 997) / 997 * .3, .95, .6);
const GOLD = new THREE.Color(2.6, 1.6, .5);
// A curve walked as a list of points, so lights can travel along it
function pathOf(curves) { const pts = []; curves.forEach((c, i) => { const s = c.getSpacedPoints(Math.max(4, Math.round(c.getLength() / .5))); pts.push(...(i ? s.slice(1) : s)); });
  const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1])); return { pts, len, total: len[len.length - 1] || 1 }; }
function along(p, u, out) { const d = u * p.total; let lo = 0, hi = p.len.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p.len[m] < d) lo = m; else hi = m; }
  const k = (d - p.len[lo]) / ((p.len[hi] - p.len[lo]) || 1); return out.lerpVectors(p.pts[lo], p.pts[hi], k); }
const additive = extra => Object.assign({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }, extra);
const lineMat = () => new THREE.LineBasicMaterial(additive({}));
const dotMat = size => new THREE.PointsMaterial(additive({ map: glowTex, size, sizeAttenuation: true }));
function lines(p, c) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; }

function limb(repo, s, i) {
  let seed = hashOf(repo.name) % 2147483646 + 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const hue = hueFor(repo.name), z = sizeOf(repo.commits), parts = [], tips = [], chains = [], depth = repo.commits ? 2 + Math.min(3, Math.round(z * .62)) : 1;
  const warm = Math.min(1, (repo.recent || 0) / 6), fresh = Math.max(.45, 1 - (Date.now() - new Date(repo.pushed)) / (90 * 864e5));
  const P = [], C = [], tint = (b, t) => { const c = hue.clone().multiplyScalar(b * fresh); if (t > 0) c.lerp(GOLD.clone().multiplyScalar(b * .8), t); return c; };
  const seg = (a, b, ca, cb) => { P.push(a.x, a.y, a.z, b.x, b.y, b.z); C.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b); };
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  // Neon strands that wind around a branch like wires around a cable
  const strands = (curve, r, lvl) => { const ns = r > .55 ? 6 : r > .25 ? 4 : 3, n = 16;
    for (let k = 0; k < ns; k++) { const a0 = rnd() * 6.283, turns = (k % 2 ? -1 : 1) * (.5 + rnd() * .9), gold = rnd() < warm * .55 ? 1 : 0; let prev = null, pc = null;
      for (let j = 0; j <= n; j++) { const t = j / n, c = curve.getPointAt(t); curve.getTangentAt(t, T); N.crossVectors(T, Math.abs(T.y) > .95 ? X : UP).normalize(); B.crossVectors(T, N);
        const a = a0 + turns * 6.283 * t, rr = r * (1 - .34 * t) * (1.06 + .1 * Math.sin(t * 11 + k)), p = c.clone().addScaledVector(N, Math.cos(a) * rr).addScaledVector(B, Math.sin(a) * rr), col = tint(.45 + 1.05 * (lvl + t) / (depth + 1), gold * (.4 + .6 * t));
        if (prev) seg(prev, p, pc, col); prev = p; pc = col; } } };
  // Fine threads fanning out of every tip, and strings hanging from the forks
  const hair = (from, go, lvl) => { for (let k = 0; k < 9; k++) { const d = go.clone().add(new THREE.Vector3(rnd() - .5, rnd() * .7 - .1, rnd() - .5).multiplyScalar(1.6)).normalize(), L = 1.6 + rnd() * 3.8, gold = rnd() < warm ? 1 : 0; let prev = from.clone(), pc = tint(1.5, gold);
      for (let j = 1; j <= 7; j++) { const t = j / 7, p = from.clone().addScaledVector(d, L * t); p.y -= L * .28 * t * t; const col = tint(1.5 * (1 - t) + .03, gold); seg(prev, p, pc, col); prev = p; pc = col; } tips.push(prev); } };
  const hang = from => { const L = 2.5 + rnd() * 6, sx = (rnd() - .5) * .8, sz = (rnd() - .5) * .8; let prev = from.clone(), pc = tint(1, 0);
    for (let j = 1; j <= 10; j++) { const t = j / 10, p = from.clone().add(new THREE.Vector3(sx * t * t, -L * t, sz * t * t)), col = tint(1.1 - .7 * t, 0); seg(prev, p, pc, col); prev = p; pc = col; } tips.push(prev); };
  const grow = (from, dir, len, r, d, chain) => {
    const bend = new THREE.Vector3(rnd() - .5, rnd() * .4, rnd() - .5).multiplyScalar(len * .3), mid = from.clone().addScaledVector(dir, len * .5).add(bend), to = from.clone().addScaledVector(dir, len).add(bend.clone().multiplyScalar(.6));
    const curve = new THREE.CatmullRomCurve3([from, mid, to]); parts.push(tube(curve, r, r * .66, 10, r > .5 ? 9 : 6)); strands(curve, r, depth - d); const go = to.clone().sub(mid).normalize(), here = [...chain, curve];
    if (d === 0) { hair(to, go, depth); chains.push(here); return; }
    if (d < depth && rnd() < .45) hang(mid);
    const kids = d > 2 ? 2 : 2 + (rnd() < .55 ? 1 : 0);
    for (let k = 0; k < kids; k++) { const side = new THREE.Vector3(rnd() - .5, 0, rnd() - .5).normalize(), nd = go.clone().lerp(side, .38 + rnd() * .3); nd.y = Math.max(nd.y, .18 + rnd() * .35); grow(to, nd.normalize(), len * (.66 + rnd() * .12), r * .6, d - 1, here); }
  };
  grow(s.p.clone(), s.d.clone(), 7 + z * 2.1, Math.min(.42 + z * .17, (s.tr || 2) * .5), depth, []);
  const g = new THREE.Group(), wood = new THREE.Mesh(mergeGeometries(parts), BARK); wood.userData.repo = repo.name; g.add(wood);
  const lm = lineMat(), tm = dotMat(1.1); g.add(new THREE.LineSegments(lines(P, C), lm));
  const tc = []; tips.forEach(() => { const c = rnd() < warm ? GOLD : hue.clone().multiplyScalar(1.3); tc.push(c.r, c.g, c.b); }); g.add(new THREE.Points(lines(tips.flatMap(t => [t.x, t.y, t.z]), tc), tm));

  // Its root: a vein of light from this repo's person across the sand and up the trunk to the limb
  const base = new THREE.Vector3(trunkTop.x, 0, trunkTop.z), out = s.p.clone().sub(base).setY(0).normalize(), side = new THREE.Vector3(-out.z, 0, out.x);
  const foot = base.clone().addScaledVector(out, 21 + (i % 3) * 4); foot.y = groundAt(foot);
  const gp = []; for (let j = 0; j <= 24; j++) { const t = j / 24, p = foot.clone().lerp(base.clone().addScaledVector(out, 4.2), t).addScaledVector(side, Math.sin(t * 7 + i) * (1 - t) * 1.6); p.y = groundAt(p) + .14; gp.push(p); }
  const veinG = new THREE.CatmullRomCurve3(gp), r0 = base.clone().addScaledVector(out, 3.4); r0.y = groundAt(r0) + .3;
  const turn = (v, a) => v.clone().applyAxisAngle(UP, a), climb = new THREE.CatmullRomCurve3([gp[gp.length - 1], r0, base.clone().addScaledVector(turn(out, .5), 2.6).setY(s.p.y * .3), base.clone().addScaledVector(turn(out, .2), (s.tr || 2) * 1.08).setY(s.p.y * .72), s.p.clone()]);
  const VP = [], VC = []; for (const [curve, w] of [[veinG, 3], [climb, 2]]) for (let k = 0; k < w; k++) { const pts = curve.getSpacedPoints(80), off = (k - (w - 1) / 2) * .18;
    for (let j = 1; j < pts.length; j++) { const a = pts[j - 1].clone().addScaledVector(side, off), b = pts[j].clone().addScaledVector(side, off), ca = hue.clone().multiplyScalar(1.3), cb = ca; VP.push(a.x, a.y, a.z, b.x, b.y, b.z); VC.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b); } }
  const vm = lineMat(), vein = new THREE.LineSegments(lines(VP, VC), vm); vein.material.opacity = 0; scene.add(vein);

  // Every commit is a light travelling that road, from the person up into the tree; this fortnight's burn gold and move faster
  const roads = chains.map(ch => pathOf([veinG, climb, ...ch])), count = Math.max(3, Math.min(repo.commits || 0, 360)), hot = Math.min(repo.recent || 0, count);
  const flow = []; for (const [n, gold] of [[count - hot, false], [hot, true]]) { if (!n) continue; const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), u = new Float32Array(n), v = new Float32Array(n), road = new Uint16Array(n);
    for (let k = 0; k < n; k++) { u[k] = rnd(); road[k] = (rnd() * roads.length) | 0; v[k] = (gold ? 5 : 2.6) * (.7 + rnd() * .6) / roads[road[k]].total; const c = gold ? GOLD : hue.clone().multiplyScalar(repo.commits ? 2 : .6); c.toArray(col, k * 3); }
    const pts = new THREE.Points(lines(pos, col), dotMat(gold ? 1.15 : .7)); pts.visible = false; pts.frustumCulled = false; scene.add(pts); flow.push({ pts, u, v, road }); }
  g.userData = { repo, hue, root: s.p.clone(), foot, roads, flow, tips, mats: [lm, tm, vm, ...flow.map(f => f.pts.material)], glow: 1, i, vein };
  const was = seen[repo.name] ?? repo.before ?? repo.commits; g.userData.from = repo.commits ? Math.min(1, sizeOf(was) / sizeOf(repo.commits)) : 1;
  if (seen[repo.name] === undefined && Object.keys(seen).length) g.userData.from = 0;   // a new repo grows a whole new limb
  g.scale.setScalar(Math.max(.001, g.userData.from)); g.position.copy(s.p).multiplyScalar(1 - g.scale.x);
  scene.add(g); limbs.push(g); return g;
}
let growStart = 0, crownLight = null, grown = false, focus = null;
function growing(now) {
  if (!growStart) return; const k = Math.min(1, (now - growStart) / (calm ? 1 : 3200)), e = ease(k);
  for (const g of limbs) { const s = g.userData.from + (1 - g.userData.from) * e; g.scale.setScalar(Math.max(.001, s)); g.position.copy(g.userData.root).multiplyScalar(1 - s); g.userData.vein.material.opacity = e; }
  if (k >= 1) { growStart = 0; grown = true; for (const g of limbs) { g.userData.flow.forEach(f => f.pts.visible = true); seen[g.userData.repo.name] = g.userData.repo.commits; }
    try { localStorage.setItem('world-seen', JSON.stringify(seen)); } catch {}
    if (crownLight) { const b = new THREE.Box3(); limbs.forEach(l => b.expandByObject(l.children[0])); if (!b.isEmpty()) crownLight.position.y = b.max.y + 4; } }
}
// Spores of light drifting down from the tips, in each repo's colour
let spores = null; const SP = 420;
function sporesInit() { const pos = new Float32Array(SP * 3), col = new Float32Array(SP * 3), life = new Float32Array(SP), vel = new Float32Array(SP * 3); spores = new THREE.Points(lines(pos, col), dotMat(.5)); spores.frustumCulled = false; spores.userData = { life, vel }; scene.add(spores); for (let k = 0; k < SP; k++) spawn(k, Math.random()); }
function spawn(k, age = 0) { const L = limbs[(Math.random() * limbs.length) | 0]; if (!L) return; const t = L.userData.tips[(Math.random() * L.userData.tips.length) | 0], p = spores.geometry.attributes.position, c = spores.geometry.attributes.color, { life, vel } = spores.userData;
  p.setXYZ(k, t.x, t.y, t.z); const h = L.userData.repo.recent && Math.random() < .4 ? GOLD : L.userData.hue.clone().multiplyScalar(1.6); c.setXYZ(k, h.r, h.g, h.b); life[k] = 6 + Math.random() * 10 - age * 10; vel.set([(Math.random() - .5) * .5, -.35 - Math.random() * .5, (Math.random() - .5) * .5], k * 3); c.needsUpdate = true; }
const tmpV = new THREE.Vector3();
function neon(dt, t) {
  for (const g of limbs) { const d = g.userData, want = focus ? (focus === g ? 2.4 : .28) : 1; d.glow += (want - d.glow) * Math.min(1, dt * 6); const k = d.glow * (1 + .07 * Math.sin(t * 1.4 + d.i));
    for (const m of d.mats) m.color.setScalar(k);
    if (!grown || calm) continue; const sp = focus === g ? 2.2 : 1;
    for (const f of d.flow) { const a = f.pts.geometry.attributes.position; for (let k2 = 0; k2 < f.u.length; k2++) { f.u[k2] = (f.u[k2] + f.v[k2] * dt * sp) % 1; along(d.roads[f.road[k2]], f.u[k2], tmpV); a.setXYZ(k2, tmpV.x, tmpV.y, tmpV.z); } a.needsUpdate = true; } }
  if (grown && !spores && limbs.length) sporesInit();
  if (spores && !calm) { const p = spores.geometry.attributes.position, { life, vel } = spores.userData; for (let k = 0; k < SP; k++) { life[k] -= dt; if (life[k] <= 0 || p.getY(k) < 0) { spawn(k); continue; }
      p.setXYZ(k, p.getX(k) + (vel[k * 3] + Math.sin(t * .7 + k) * .25) * dt, p.getY(k) + vel[k * 3 + 1] * dt, p.getZ(k) + vel[k * 3 + 2] * dt); } p.needsUpdate = true; }
}
// ---- the figures each hold a report
const early = fetch('/reports').then(r => r.ok ? r.json() : { reports: [], repos: [] }).catch(() => ({ reports: [], repos: [] }));
const people = [], tags = document.createElement('div'); tags.id = 'tags'; document.body.append(tags);
const TONE = [new THREE.Color(.7, 1.1, 2.2), new THREE.Color(2, 1.5, .7), new THREE.Color(3, 1.7, .5)];
async function people_() {
  let data = { reports: [], repos: [] }; try { data = await early; } catch {}
  const repoReports = data.reports.filter(r => r.kind === 'repo'), topics = data.reports.filter(r => r.kind !== 'repo');
  // Limbs, oldest repo lowest
  const repos = [...data.repos].sort((a, b) => new Date(a.created) - new Date(b.created));
  repos.forEach((r, i) => { const s = sockets[i % sockets.length]; if (s) limb(r, s, i); });
  const grew = repos.filter(r => (seen[r.name] ?? r.commits) < r.commits), fresh = Object.keys(seen).length ? repos.filter(r => seen[r.name] === undefined) : [];
  const needs = data.reports.filter(r => r.urgent === 2).length;
  $('#top h1').textContent = `${repos.length} repos on the tree, ${needs ? needs + ' need you' : 'all calm'}`;
  $('#top p').textContent = fresh.length ? `New branch: ${fresh.map(r => r.name).join(', ')}. ` : grew.length ? `Grew since you last looked: ${grew.map(r => `${r.name} +${r.commits - (seen[r.name] ?? r.commits)}`).join(', ')}. ` : '';
  $('#top p').append('Click someone to read their report. Esc takes you back.');
  if (data.offline) $('#top p').prepend("GitHub couldn't be reached, so the tree shows what it knew last. ");
  const stand = (rep, at, face) => {
    const f = figureModel ? figureModel.clone(true) : figure(); f.position.copy(at); f.lookAt(face.x, at.y, face.z);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 4.2, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 1.9; f.add(hit);
    f.userData = { rep, bob: Math.random() * 6 }; f.traverse(o => { o.userData.person = f; if (o.material) { o.material = o.material.clone(); if (o.material.name === 'Core' || (!figureModel && o.isMesh && o.material.isMeshStandardMaterial)) { if (o.material.isMeshBasicMaterial) o.material.color.copy(TONE[rep.urgent || 0]); } } });
    if (!figureModel) f.traverse(o => { if (o.material?.isMeshStandardMaterial) { o.material.color.set(rep.urgent ? 0xf3dfae : 0xbcd2f0); } });
    const t = document.createElement('span'); t.className = 'tag' + (rep.urgent === 2 ? ' hot' : ''); t.textContent = rep.title; tags.append(t); f.userData.tag = t;
    scene.add(f); people.push(f); };
  // Each repo's figure stands on the sand under its own limb, facing out
  const base = new THREE.Vector3(trunkTop.x, 0, trunkTop.z);
  repoReports.forEach(rep => { const g = limbs.find(l => l.userData.repo.name === rep.repo); const s = g ? g.userData.root.clone().sub(base).setY(0).normalize() : new THREE.Vector3(1, 0, 0);
    const at = g ? g.userData.foot.clone() : base.clone().addScaledVector(s, 21); at.y = groundAt(at); stand(rep, at, at.clone().addScaledVector(s, 10)); });
  // The other reports stand together in front, facing you
  const cam = want.tree.at.clone().sub(base).setY(0).normalize(), side = new THREE.Vector3(-cam.z, 0, cam.x);
  topics.forEach((rep, i) => { const off = (i - (topics.length - 1) / 2) * 7.5, at = base.clone().addScaledVector(cam, 36 - Math.abs(off) * .3).addScaledVector(side, off); at.y = groundAt(at); stand(rep, at, want.tree.at); });
}
// How high the sand is at a point
const down = new THREE.Raycaster(); let ground = null;
function groundAt(p) { if (!ground) return dune(p.x, p.z); down.set(new THREE.Vector3(p.x, 200, p.z), new THREE.Vector3(0, -1, 0)); const h = down.intersectObject(ground, false)[0]; return h ? h.point.y : 0; }
const tagAt = new THREE.Vector3();
function placeTags() {
  const shown = [], list = people.map(f => ({ f, d: camera.position.distanceTo(f.position) })).sort((a, b) => (b.f.userData.rep.urgent === 2) - (a.f.userData.rep.urgent === 2) || a.d - b.d);
  for (const { f, d } of list) { const t = f.userData.tag; tagAt.copy(f.position).y += 3.8; tagAt.project(camera); let on = landed && tagAt.z < 1 && Math.abs(tagAt.x) < 1.05 && Math.abs(tagAt.y) < 1.05 && f !== hover;
    if (on) { const x = (tagAt.x + 1) / 2 * innerWidth, y = (1 - tagAt.y) / 2 * innerHeight, w = t.offsetWidth || t.textContent.length * 7.5, h = 24, r = [x - w / 2 - 4, y - h - 2, x + w / 2 + 4, y + 2];
      on = !shown.some(s => r[0] < s[2] && r[2] > s[0] && r[1] < s[3] && r[3] > s[1]); if (on) { shown.push(r); t.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`; t.style.opacity = Math.max(.45, Math.min(1, 1.7 - d / 70)); } }
    t.hidden = !on; } }

// ---- moving the camera
const look = new THREE.Vector3(); let flight = null, yaw = 0, pitch = 0, dist = .82, dragging = null;
function fly(from, to, ms) { return new Promise(done => { flight = { from, to, t0: performance.now(), ms: calm ? 1 : ms, done }; }); }
function place(p) { camera.position.copy(p.at); look.copy(p.look); camera.lookAt(look); }
function steer() { // after landing you can drag to turn around the tree and scroll to come closer
  const base = want.tree.at.clone().sub(want.tree.look), r = base.length() * dist, a = Math.atan2(base.x, base.z) + yaw, e = Math.asin(base.y / base.length()) + pitch;
  camera.position.set(want.tree.look.x + Math.sin(a) * Math.cos(e) * r, want.tree.look.y + Math.sin(e) * r, want.tree.look.z + Math.cos(a) * Math.cos(e) * r); camera.lookAt(want.tree.look); }
let landed = false;

// ---- picking someone
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let hover = null;
const who = e => { mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(mouse, camera); const hit = ray.intersectObjects([...people, ...limbs.map(l => l.children[0])], false)[0] || ray.intersectObjects(people, true)[0]; if (!hit) return null; if (hit.object.userData.repo) return people.find(p => p.userData.rep.repo === hit.object.userData.repo) || null; return hit.object.userData.person || null; };
const lit = (f, on) => { if (!f) return; f.scale.setScalar(on ? 1.18 : 1); f.traverse(o => { const m = o.material; if (m?.isMeshStandardMaterial) { if (!m.userData.e) m.userData.e = [m.emissive.getHex(), m.emissiveIntensity]; if (on) { m.emissive.set(0xf3dfae); m.emissiveIntensity = .5; } else { m.emissive.setHex(m.userData.e[0]); m.emissiveIntensity = m.userData.e[1]; } } }); };
addEventListener('pointermove', e => {
  if (dragging) { yaw = dragging.yaw - (e.clientX - dragging.x) * .004; pitch = THREE.MathUtils.clamp(dragging.pitch + (e.clientY - dragging.y) * .002, -.12, .5); if (Math.abs(e.clientX - dragging.x) + Math.abs(e.clientY - dragging.y) > 4) dragging.moved = true; return; }
  if (!landed) return; const f = who(e); if (f !== hover) { lit(hover, false); hover = f; lit(f, true); focus = f ? limbs.find(l => l.userData.repo.name === f.userData.rep.repo) || null : null; }
  const tip = $('#tip'); tip.hidden = !f; document.body.style.cursor = f ? 'pointer' : '';
  if (f) { tip.replaceChildren(); const b = document.createElement('b'); b.textContent = f.userData.rep.title; tip.append(b, f.userData.rep.summary); tip.style.left = Math.min(e.clientX, innerWidth - tip.offsetWidth - 24) + 'px'; tip.style.top = Math.min(e.clientY, innerHeight - tip.offsetHeight - 24) + 'px'; }
});
renderer.domElement.addEventListener('pointerdown', e => { if (landed && e.button === 0) dragging = { x: e.clientX, y: e.clientY, yaw, pitch, moved: false }; });
addEventListener('pointerup', e => { const d = dragging; dragging = null; if (!landed || d?.moved || e.target !== renderer.domElement) return; const f = who(e); if (f) report(f.userData.rep); });
addEventListener('wheel', e => { if (landed) dist = THREE.MathUtils.clamp(dist * (1 + Math.sign(e.deltaY) * .08), .45, 1.9); }, { passive: true });

// ---- a report, and a task's story inside it
let showing = null;
const plain = t => String(t).replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/^#{1,6}\s+/gm, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
const say = (cls, text, whoName) => { const p = document.createElement('p'); p.className = cls; p.textContent = plain(text); if (whoName) p.dataset.who = whoName; return p; };
function report(r) {
  const box = $('#story'), lines = $('#lines'); showing = r.id; box.querySelector('h2').textContent = r.title; box.querySelector('header p').textContent = r.summary;
  const out = []; for (const s of r.sections) { const h = document.createElement('h3'); h.textContent = s.head; out.push(h);
    for (const l of s.lines) { if (l.link || l.story || l.said) { const b = document.createElement('button'); b.type = 'button'; b.className = 'line go'; b.textContent = l.text;
        b.onclick = () => l.link ? fetch('/link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: l.link }) }).then(x => { b.dataset.said = x.ok ? 'Opened' : "Couldn't open"; }) : story(r, l);
        out.push(b); } else { const p = document.createElement('p'); p.className = 'line'; p.textContent = l.text; out.push(p); } } }
  lines.replaceChildren(...out); lines.scrollTop = 0; box.classList.add('open'); $('#tip').hidden = true; box.querySelector('header button').focus({ preventScroll: true });
}
async function story(r, l) {
  const lines = $('#lines'), me = showing = r.id + l.text, back = document.createElement('button'); back.type = 'button'; back.className = 'back'; back.textContent = 'Back to the report'; back.onclick = () => report(r);
  lines.replaceChildren(back, say('wait', 'Opening it')); let items;
  if (l.said) items = [{ who: 'you', text: l.text }, { who: 'claude', text: l.said }];
  else try { const x = await fetch('/story?id=' + encodeURIComponent(l.story)); if (!x.ok) throw 0; items = (await x.json()).items; } catch { if (showing === me) lines.replaceChildren(back, say('wait', "This one couldn't be read. It may have been deleted.")); return; }
  if (showing === me) { lines.replaceChildren(back, ...items.map(i => say(i.who, i.text, i.who === 'claude' ? 'Claude' : ''))); lines.scrollTop = 0; }
}
const shut = () => { $('#story').classList.remove('open'); showing = null; renderer.domElement.focus({ preventScroll: true }); };
$('#story header button').onclick = shut;

// ---- leaving
let leaving = false;
async function leave() {
  if (leaving) return; leaving = true; shut(); const bye = $('#greet'); bye.querySelector('p').textContent = GOODBYE; bye.classList.add('typed', 'bye'); bye.classList.remove('gone'); if (voice.checked) speak('bye'); $('#top').hidden = $('#back').hidden = true; $('#tip').hidden = true; landed = false;
  await fly({ at: camera.position.clone(), look: look.clone() }, want.start, 1300); await nap(voice.checked ? 1400 : 500); parent.postMessage('world-close', location.origin);
}
$('#back').onclick = leave;
addEventListener('keydown', e => { if (e.key !== 'Escape') return; e.preventDefault(); const back = $('#lines .back'); if (back) back.click(); else if ($('#story').classList.contains('open')) shut(); else leave(); });
addEventListener('message', e => { if (e.origin === location.origin && e.data === 'world-leave') leave(); });

// ---- every frame, only while this is open
const clock = new THREE.Timer();
renderer.setAnimationLoop(() => {
  clock.update(); const dt = Math.min(clock.getDelta(), .05), t = clock.getElapsed();
  if (flight) { const k = Math.min(1, (performance.now() - flight.t0) / flight.ms), e = ease(k); camera.position.lerpVectors(flight.from.at, flight.to.at, e); look.lerpVectors(flight.from.look, flight.to.look, e); camera.lookAt(look); if (k >= 1) { const d = flight.done; flight = null; d(); } }
  else if (landed) steer();
  if (motes && glbMotes && !calm) { motes.rotation.y = t * .02; motes.position.y = Math.sin(t * .4) * .8; }
  else if (motes && !calm) { const p = motes.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) + dt * (1.2 + (i % 7) * .35); if (y > 95) y = 0; p.setY(i, y); } p.needsUpdate = true; }
  PULSE.value = calm ? 0 : t; growing(performance.now()); neon(dt, t); placeTags();
  for (const f of people) if (!calm && !figureModel) f.children[1] && (f.children[1].position.y = 2.33 + Math.sin(t * 1.6 + f.userData.bob) * .05);
  composer.render();
});
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });

// For checking how it looks from the browser's console
Object.defineProperty(window, 'world', { get: () => ({ scene, bloom, key, BARK, limbs, people, camera }) });
// ---- in we go
(async () => {
  await load(); await people_(); place(want.start);
  await typed; $('#greet').classList.add('gone'); $('#voice').hidden = true;
  const near = want.tree.look.clone().lerp(want.tree.at, dist); await fly(want.start, { at: near, look: want.tree.look }, 3600); landed = true; growStart = performance.now(); $('#top').hidden = $('#back').hidden = false; renderer.domElement.focus({ preventScroll: true });
})();
