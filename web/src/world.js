// The hopper: a three.js world that acts out Earn Out. Fee grains pour out of a v4.fun pool into a
// glass escrow jar on a ledger desk. A ship receipt prints out of the jar's lid, the lid ring counts
// down the veto window, and the grains either pour on to the team's tray (blue) or, if holders
// raise their token stacks, bounce back into the jar (red). In wind-down they go to the holders.
// Scenes: 0 today (no escrow), 1 held, 2 ship + release, 3 ship + veto, 4 wind-down, 'auto'.
import * as THREE from 'three';

const N = 5200;
const C = {
  ink: new THREE.Color('#1b2820'), held: new THREE.Color('#b57b14'), heldHi: new THREE.Color('#e3b04a'),
  team: new THREE.Color('#2343a6'), veto: new THREE.Color('#c0392b'), holder: new THREE.Color('#44574a'), paper: new THREE.Color('#d4e0c8'),
};
const POOL = new THREE.Vector3(-6.2, 0.6, 0);
const JAR = { x: 0, y: 0, r: 1.55, h: 3.1 };
const TEAM = new THREE.Vector3(6.2, 0.15, 0);
const HOLDERS = Array.from({ length: 9 }, (_, i) => new THREE.Vector3(-4 + i, 0, 3.6 - Math.abs(i - 4) * 0.12));

const FREE = 0, FLY = 1, HELD = 2, AT_TEAM = 3, AT_HOLDER = 4;

const deskVert = /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const deskFrag = /* glsl */ `
uniform vec3 uPaper; uniform vec3 uRule; uniform vec3 uRed; uniform float uTime; uniform vec3 uCam;
varying vec3 vW;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*n(p); p*=2.03; a*=.5; } return s; }
float line(float c, float w){ float d = abs(fract(c)-.5); return smoothstep(.5-w, .5, d); }
void main(){
  vec2 p = vW.xz;
  float fib = fbm(p*vec2(3.,18.)+7.)*.06 + fbm(p*.35)*.08;
  vec3 col = uPaper*(0.96+fib);
  float fw = fwidth(p.y)*1.2;
  float rows = line(p.y*2.0 + .5, fw*2.0);
  float cols = line(p.x*.5 + .5, fwidth(p.x)*.6);
  col = mix(col, uRule, rows*.35 + cols*.65);
  float margin = smoothstep(.035, .0, abs(p.x+8.3)) + smoothstep(.035,.0,abs(p.x+8.45));
  col = mix(col, uRed, margin*.8);
  // soft contact shadows under the jar and the tray
  col *= 1. - .22*smoothstep(2.6, .4, length(p - vec2(0., 0.))) - .12*smoothstep(1.8, .2, length(p - vec2(6.2, 0.)));
  float d = length(vW - uCam);
  col = mix(col, uPaper, smoothstep(14., 34., d));
  gl_FragColor = vec4(col, 1.);
  #include <colorspace_fragment>
}`;

const glassVert = /* glsl */ `varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vec4 w=modelMatrix*vec4(position,1.); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); vY=position.y; gl_Position=projectionMatrix*viewMatrix*w; }`;
const glassFrag = /* glsl */ `
uniform vec3 uInk; uniform float uOpacity; uniform float uTime; uniform float uLevel; uniform float uHalf;
varying vec3 vN; varying vec3 vV; varying float vY;
void main(){
  float fr = pow(1. - abs(dot(normalize(vN), vV)), 2.4);
  float tick = smoothstep(.02, 0., abs(fract((vY+uHalf)*2.) - .5) - .47) * step(.92, fract(atan(vN.z, vN.x)*1.2));
  float lvl = smoothstep(.03, 0., abs(vY + uHalf - uLevel*uHalf*2.));
  float a = (fr*.75 + .05 + tick*.5 + lvl*.6) * uOpacity;
  gl_FragColor = vec4(mix(uInk, vec3(.95,1.,.93), .12 + .3*(1.-fr)), a);
  #include <colorspace_fragment>
}`;

const ringFrag = /* glsl */ `
uniform float uProg; uniform vec3 uA; uniform vec3 uB; uniform float uOpacity; varying vec2 vUv;
void main(){ float a = fract(atan(vUv.y-.5, vUv.x-.5)/6.28318 + .25); vec3 c = a < uProg ? uA : uB; float on = a < uProg ? 1. : .25; gl_FragColor = vec4(c, on*uOpacity);
  #include <colorspace_fragment>
}`;

const grainVert = /* glsl */ `
attribute vec3 aColor; attribute float aSize; varying vec3 vC; uniform float uScale;
void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vC=aColor; gl_PointSize = aSize*uScale/-mv.z; gl_Position = projectionMatrix*mv; }`;
const grainFrag = /* glsl */ `
varying vec3 vC;
void main(){ vec2 q = gl_PointCoord*2.-1.; float r = dot(q,q); if(r>1.) discard; float shade = .72 + .38*(1.-r) - .18*q.y; gl_FragColor = vec4(vC*shade, 1.);
  #include <colorspace_fragment>
}`;

function label(text, sub, color = '#1b2820') {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 160;
  const g = cv.getContext('2d');
  g.fillStyle = color;
  g.font = '62px "Young Serif", Georgia, serif';
  g.fillText(text, 8, 70);
  g.font = '30px "Victor Mono", monospace';
  g.globalAlpha = 0.75;
  g.fillText(sub, 10, 120);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(2.5, 0.78, 1);
  s.center.set(0, 0.5);
  return s;
}

export class World {
  constructor(canvas, { autoplay = false, onStatus } = {}) {
    this.canvas = canvas;
    this.autoplay = autoplay;
    this.onStatus = onStatus;
    this.scene = 1;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.setClearColor(C.paper);
    this.s = new THREE.Scene();
    this.s.fog = new THREE.Fog(C.paper, 18, 40);
    this.cam = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    this.camBase = new THREE.Vector3(0.6, 5.4, 15.5);
    this.look = new THREE.Vector3(0.3, 1.0, 0);
    this.build();
    this.initGrains();
    this.timer = new THREE.Timer();
    this.phase = { name: 'fill', t: 0, outcome: 'release', n: 0 };
    this.spawnAcc = 0;
    this.frameMs = 16;
    this.running = true;
    this.resize();
    addEventListener('resize', () => this.resize());
    this.mouse = { x: 0, y: 0 };
    addEventListener('pointermove', (e) => { this.mouse.x = e.clientX / innerWidth - 0.5; this.mouse.y = e.clientY / innerHeight - 0.5; });
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; }).observe(canvas);
    this.visible = true;
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  build() {
    const desk = new THREE.Mesh(new THREE.PlaneGeometry(120, 80), new THREE.ShaderMaterial({
      vertexShader: deskVert, fragmentShader: deskFrag,
      uniforms: { uPaper: { value: C.paper }, uRule: { value: new THREE.Color('#8fa985') }, uRed: { value: C.veto }, uTime: { value: 0 }, uCam: { value: new THREE.Vector3() } },
      extensions: { derivatives: true },
    }));
    desk.rotation.x = -Math.PI / 2;
    this.desk = desk;
    this.s.add(desk);

    // glass escrow jar
    this.glassMat = new THREE.ShaderMaterial({ vertexShader: glassVert, fragmentShader: glassFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uInk: { value: C.ink }, uOpacity: { value: 1 }, uTime: { value: 0 }, uLevel: { value: 0 }, uHalf: { value: JAR.h / 2 } } });
    this.jar = new THREE.Mesh(new THREE.CylinderGeometry(JAR.r, JAR.r * 0.94, JAR.h, 64, 8, true), this.glassMat);
    this.jar.position.set(JAR.x, JAR.h / 2, 0);
    this.s.add(this.jar);
    const rimGeo = new THREE.TorusGeometry(JAR.r, 0.035, 8, 80);
    this.rimMat = new THREE.MeshBasicMaterial({ color: C.ink, transparent: true });
    const rimTop = new THREE.Mesh(rimGeo, this.rimMat); rimTop.rotation.x = Math.PI / 2; rimTop.position.y = JAR.h;
    const rimBot = new THREE.Mesh(new THREE.TorusGeometry(JAR.r * 0.94, 0.035, 8, 80), this.rimMat); rimBot.rotation.x = Math.PI / 2; rimBot.position.y = 0.02;
    this.s.add(rimTop, rimBot);

    // lid ring = veto window countdown
    this.ringMat = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: ringFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uProg: { value: 0 }, uA: { value: C.held }, uB: { value: C.ink }, uOpacity: { value: 0 } } });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(JAR.r + 0.18, JAR.r + 0.42, 96, 1), this.ringMat);
    // RingGeometry UVs are planar, which is what the angle test in ringFrag wants
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = JAR.h + 0.02;
    this.s.add(this.ring);

    // v4.fun pool: a shallow ink bowl
    const bowl = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.06, 10, 64), new THREE.MeshBasicMaterial({ color: C.ink }));
    bowl.rotation.x = Math.PI / 2; bowl.position.copy(POOL).setY(0.6);
    const bowl2 = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.04, 10, 64), new THREE.MeshBasicMaterial({ color: C.ink }));
    bowl2.rotation.x = Math.PI / 2; bowl2.position.copy(POOL).setY(0.08);
    this.poolSwirl = new THREE.Group(); this.poolSwirl.position.copy(POOL).setY(0.55);
    this.s.add(bowl, bowl2, this.poolSwirl);

    // team tray
    const trayMat = new THREE.MeshBasicMaterial({ color: C.team });
    const tray = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 1.8), trayMat); base.position.y = 0.03;
    tray.add(base);
    for (const [x, z, w, d] of [[0, 0.9, 2.6, 0.06], [0, -0.9, 2.6, 0.06], [1.3, 0, 0.06, 1.8], [-1.3, 0, 0.06, 1.8]]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 0.4, d), trayMat); wall.position.set(x, 0.2, z); tray.add(wall);
    }
    tray.position.copy(TEAM).setY(0);
    this.tray = tray;
    this.s.add(tray);

    // holders' token stacks
    this.stacks = HOLDERS.map((p, i) => {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: C.holder });
      const edge = new THREE.MeshBasicMaterial({ color: C.ink });
      const n = 3 + ((i * 7) % 5);
      for (let k = 0; k < n; k++) {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.09, 28), k % 2 ? mat : edge);
        disc.position.y = 0.05 + k * 0.1;
        g.add(disc);
      }
      g.position.copy(p);
      g.userData = { mat, lift: 0, top: 0.1 + n * 0.1 };
      this.s.add(g);
      return g;
    });

    // ship receipt printed out of the lid
    this.rcv = document.createElement('canvas');
    this.rcv.width = 512; this.rcv.height = 640;
    this.rtex = new THREE.CanvasTexture(this.rcv);
    this.rtex.colorSpace = THREE.SRGBColorSpace;
    this.receipt = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 1.7), new THREE.MeshBasicMaterial({ map: this.rtex, transparent: true, side: THREE.DoubleSide }));
    this.receipt.geometry.translate(0, 0.85, 0);
    this.receipt.position.set(0.15, JAR.h + 0.05, -0.2);
    this.receipt.scale.y = 0.001;
    this.s.add(this.receipt);

    this.labels = [label('v4.fun pool', 'trading fees'), label('Earn Out', 'escrow'), label('Team', 'paid on ship', '#2343a6'), label('Holders', 'veto with tokens', '#44574a')];
    this.labels[0].position.set(POOL.x - 1.1, 2.2, 0);
    this.labels[1].position.set(JAR.r + 0.55, 2.4, 0);
    this.labels[2].position.set(TEAM.x - 1.0, 1.4, 0);
    this.labels[3].position.set(4.75, 0.3, 4.1);
    this.labels.forEach((l) => this.s.add(l));
  }

  drawReceipt(tag, eth, stamp) {
    const g = this.rcv.getContext('2d');
    g.clearRect(0, 0, 512, 640);
    g.fillStyle = '#fbfcf7';
    g.beginPath();
    for (let x = 0; x <= 512; x += 16) g.lineTo(x, x % 32 ? 10 : 0);
    g.lineTo(512, 640); g.lineTo(0, 640); g.closePath(); g.fill();
    g.strokeStyle = '#1b2820'; g.lineWidth = 3; g.strokeRect(2, 12, 508, 626);
    g.fillStyle = '#1b2820';
    g.font = '40px "Victor Mono", monospace'; g.fillText('SHIP RECEIPT', 40, 80);
    g.fillRect(40, 100, 432, 3);
    g.font = '64px "Young Serif", Georgia, serif'; g.fillText(tag, 40, 190);
    g.font = '32px "Victor Mono", monospace';
    g.fillText(`claims  ${eth}`, 40, 260);
    g.fillText('commit  a1f8793', 40, 310);
    g.fillText('window  open', 40, 360);
    g.setLineDash([8, 8]); g.beginPath(); g.moveTo(40, 400); g.lineTo(472, 400); g.stroke(); g.setLineDash([]);
    if (stamp) {
      g.save(); g.translate(256, 500); g.rotate(-0.12);
      g.strokeStyle = g.fillStyle = stamp === 'RELEASED' ? '#2343a6' : '#c0392b';
      g.lineWidth = 8; g.strokeRect(-190, -54, 380, 108);
      g.font = '64px "Victor Mono", monospace'; g.textAlign = 'center'; g.fillText(stamp, 0, 22);
      g.restore();
    }
    this.rtex.needsUpdate = true;
  }

  initGrains() {
    this.pos = new Float32Array(N * 3);
    this.col = new Float32Array(N * 3);
    this.size = new Float32Array(N);
    this.st = new Uint8Array(N);
    this.from = new Float32Array(N * 3);
    this.to = new Float32Array(N * 3);
    this.ctl = new Float32Array(N * 3);
    this.t = new Float32Array(N);
    this.spd = new Float32Array(N);
    this.next = new Uint8Array(N); // state on landing
    this.life = new Float32Array(N);
    this.mark = new Uint8Array(N); // 1 = reserved for the open receipt
    this.tgtCol = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.size[i] = 0; this.pos[i * 3 + 1] = -5; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.grainMat = new THREE.ShaderMaterial({ vertexShader: grainVert, fragmentShader: grainFrag, uniforms: { uScale: { value: 300 } } });
    this.points = new THREE.Points(geo, this.grainMat);
    this.points.frustumCulled = false;
    this.s.add(this.points);
    this.heldCount = 0;
    this.freeList = [];
    for (let i = N - 1; i >= 0; i--) this.freeList.push(i);
  }

  jarPoint(out, fill) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * (JAR.r - 0.16);
    out[0] = JAR.x + Math.cos(a) * r;
    out[2] = Math.sin(a) * r;
    out[1] = 0.1 + Math.pow(Math.random(), 1.6) * Math.max(0.25, fill) * (JAR.h - 0.3);
  }

  fly(i, to, state, speed, col, lift = 2.6) {
    const k = i * 3;
    this.from[k] = this.pos[k]; this.from[k + 1] = this.pos[k + 1]; this.from[k + 2] = this.pos[k + 2];
    this.to[k] = to[0]; this.to[k + 1] = to[1]; this.to[k + 2] = to[2];
    this.ctl[k] = (this.from[k] + to[0]) / 2 + (Math.random() - 0.5) * 0.8;
    this.ctl[k + 1] = Math.max(this.from[k + 1], to[1]) + lift + Math.random() * 1.2;
    this.ctl[k + 2] = (this.from[k + 2] + to[2]) / 2 + (Math.random() - 0.5) * 1.2;
    this.t[i] = 0; this.spd[i] = speed * (0.75 + Math.random() * 0.5);
    this.st[i] = FLY; this.next[i] = state;
    if (col) this.setTgt(i, col);
  }

  setTgt(i, c) { this.tgtCol[i * 3] = c.r; this.tgtCol[i * 3 + 1] = c.g; this.tgtCol[i * 3 + 2] = c.b; }

  spawn(toJar) {
    const i = this.freeList.pop();
    if (i === undefined) return;
    const k = i * 3;
    const a = Math.random() * Math.PI * 2, r = Math.random() * 0.8;
    this.pos[k] = POOL.x + Math.cos(a) * r; this.pos[k + 1] = 0.4; this.pos[k + 2] = Math.sin(a) * r;
    this.col[k] = C.held.r; this.col[k + 1] = C.held.g; this.col[k + 2] = C.held.b;
    this.size[i] = 0.11 + Math.random() * 0.07;
    this.mark[i] = 0;
    const tmp = [0, 0, 0];
    if (toJar) { this.jarPoint(tmp, this.fill()); this.fly(i, tmp, HELD, 0.75, C.held, 3.2); }
    else { this.trayPoint(tmp); this.fly(i, tmp, AT_TEAM, 0.55, C.team, 3.6); }
  }

  trayPoint(out) { out[0] = TEAM.x + (Math.random() - 0.5) * 2.3; out[1] = 0.12 + Math.random() * 0.25; out[2] = (Math.random() - 0.5) * 1.5; }

  count(state, marked) { let n = 0; for (let i = 0; i < N; i++) if (this.st[i] === state && this.size[i] > 0 && (marked === undefined || this.mark[i] === marked)) n++; return n; }
  fill() { return Math.min(1, this.heldCount / 2600); }

  setScene(s) {
    if (s === this.scene) return;
    this.scene = s;
    this.phase = { name: 'fill', t: 0, outcome: s === 3 ? 'veto' : 'release', n: this.phase.n };
    if (s === 0 || s === 1 || s === 4) this.closeReceipt();
  }

  // Phases inside a cycle: fill -> ship (receipt prints, grains reserved) -> window (countdown) -> outcome
  direct(dt) {
    const p = this.phase;
    p.t += dt;
    const sc = this.autoplay ? 'auto' : this.scene;
    const pouring = sc !== 4;
    const toJar = sc !== 0;
    this.spawnAcc += dt * (pouring ? (sc === 0 ? 70 : 85) : 0);
    while (this.spawnAcc > 1) { this.spawnAcc -= 1; if (toJar && this.heldCount > 2800) continue; this.spawn(toJar); }

    if (sc === 4) {
      // wind-down: everything held goes out to the holders, pro rata to their stacks
      let moved = 0;
      for (let i = 0; i < N && moved < 40; i++) if (this.st[i] === HELD && Math.random() < 0.08) {
        const h = HOLDERS[(Math.random() * HOLDERS.length) | 0];
        this.fly(i, [h.x + (Math.random() - 0.5) * 0.5, 0.9 + Math.random() * 0.4, h.z + (Math.random() - 0.5) * 0.5], AT_HOLDER, 0.7, C.holder, 1.6);
        moved++;
      }
      this.status('Wind-down: the team went silent, so holders register and claim the escrow pro rata.');
      return;
    }
    if (sc === 0) { this.status('Today: fees go straight to the launcher\'s wallet. Nothing is asked in return.'); return; }
    if (sc === 1) { this.status('Fees pour into the Earn Out escrow and wait there.'); return; }

    const timeline = { fill: 3.2, ship: 1.4, window: 4.4, outcome: 3.2 };
    if (p.name === 'fill') {
      this.status('Fees accrue in escrow. The team owes a ship receipt.');
      if (p.t > timeline.fill) {
        p.name = 'ship'; p.t = 0;
        if (this.autoplay) p.outcome = p.n % 2 ? 'veto' : 'release';
        p.n++;
        const tags = ['v0.2.0', 'v0.3.0', 'v0.3.1', 'v0.4.0', 'v1.0.0'];
        this.receiptTag = tags[p.n % tags.length];
        this.drawReceipt(this.receiptTag, `${(0.0005 * (1 + (p.n % 3))).toFixed(4)} ETH`, null);
        let k = 0; for (let i = 0; i < N; i++) if (this.st[i] === HELD) { this.mark[i] = 1; this.setTgt(i, C.heldHi); k++; }
      }
    } else if (p.name === 'ship') {
      this.status(`Team posts ship receipt ${this.receiptTag}. Every fee so far is reserved to it.`);
      this.receipt.scale.y += (1 - this.receipt.scale.y) * 0.12;
      if (p.t > timeline.ship) { p.name = 'window'; p.t = 0; }
    } else if (p.name === 'window') {
      const prog = p.t / timeline.window;
      this.ringMat.uniforms.uProg.value = 1 - prog;
      this.status(p.outcome === 'veto' ? 'Veto window open. Holders find nothing shipped and lock tokens against it.' : 'Veto window open. Holders check the commit and stay quiet.');
      if (p.outcome === 'veto') this.stacks.forEach((s, i) => { if (i % 2 === 0 && prog > 0.25) s.userData.lift = 1; });
      if (p.t > timeline.window) {
        p.name = 'outcome'; p.t = 0;
        this.drawReceipt(this.receiptTag, '—', p.outcome === 'veto' ? 'VETOED' : 'RELEASED');
        const tmp = [0, 0, 0];
        for (let i = 0; i < N; i++) if (this.mark[i]) {
          this.mark[i] = 0;
          if (p.outcome === 'release') { this.trayPoint(tmp); this.fly(i, tmp, AT_TEAM, 0.5 + Math.random() * 0.2, C.team, 2.8); this.t[i] = -Math.random() * 1.2; }
          else { this.jarPoint(tmp, this.fill()); this.fly(i, tmp, HELD, 0.6, C.veto, 2.2); this.t[i] = -Math.random() * 0.6; this.life[i] = 1.6 + Math.random(); }
        }
      }
    } else if (p.name === 'outcome') {
      this.status(p.outcome === 'veto' ? 'Vetoed: the fees go back into escrow for the next receipt.' : 'Window closed with no veto: the fees are released to the team.');
      if (p.t > timeline.outcome) { this.closeReceipt(); this.stacks.forEach((s) => (s.userData.lift = 0)); p.name = 'fill'; p.t = 0; }
    }
  }

  closeReceipt() { this.receipt.scale.y = 0.001; this.ringMat.uniforms.uProg.value = 0; this.stacks.forEach((s) => (s.userData.lift = 0)); }

  status(s) { if (s !== this.lastStatus) { this.lastStatus = s; this.onStatus?.(s, this); } }

  step(dt, time) {
    let held = 0;
    for (let i = 0; i < N; i++) {
      if (this.size[i] === 0) continue;
      const k = i * 3;
      const st = this.st[i];
      if (st === FLY) {
        this.t[i] += dt * this.spd[i];
        const t = Math.max(0, Math.min(1, this.t[i]));
        const e = t * t * (3 - 2 * t), u = 1 - e;
        for (let a = 0; a < 3; a++) this.pos[k + a] = u * u * this.from[k + a] + 2 * u * e * this.ctl[k + a] + e * e * this.to[k + a];
        if (this.t[i] >= 1) {
          this.st[i] = this.next[i];
          // a vetoed grain keeps its red for `life` seconds after landing back in the jar
          if (this.next[i] !== HELD) this.life[i] = 5 + Math.random() * 5;
          else if (this.life[i] <= 0) this.setTgt(i, this.mark[i] ? C.heldHi : C.held);
        }
      } else if (st === HELD) {
        held++;
        this.pos[k] += Math.sin(time * 1.7 + i) * 0.0016;
        this.pos[k + 2] += Math.cos(time * 1.3 + i * 1.7) * 0.0016;
        if (this.life[i] > 0) { this.life[i] -= dt; if (this.life[i] <= 0) this.setTgt(i, this.mark[i] ? C.heldHi : C.held); }
      } else if (st === AT_TEAM || st === AT_HOLDER) {
        this.life[i] -= dt;
        if (this.life[i] < 0) { this.size[i] *= 0.9; if (this.size[i] < 0.01) { this.size[i] = 0; this.st[i] = FREE; this.freeList.push(i); } }
      }
      for (let a = 0; a < 3; a++) this.col[k + a] += (this.tgtCol[k + a] - this.col[k + a]) * 0.08;
    }
    this.heldCount = held;
    const g = this.points.geometry.attributes;
    g.position.needsUpdate = g.aColor.needsUpdate = g.aSize.needsUpdate = true;
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    const portrait = w / h < 0.9;
    this.camDist = portrait ? 1.9 : (w / h < 1.4 ? 1.25 : 1) * (this.camScale ?? 1);
    // keep the hopper clear of the copy by sliding the view (separate offsets for portrait)
    const off = portrait ? this.viewOffsetPortrait : this.viewOffset;
    if (off) this.cam.setViewOffset(w, h, -w * off[0], -h * off[1], w, h);
    else this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix();
    this.grainMat.uniforms.uScale.value = h * 0.9;
  }

  loop() {
    requestAnimationFrame(this.loop);
    this.timer.update();
    if (!this.visible || !this.running) return;
    const dt = Math.min(0.05, this.timer.getDelta());
    const time = this.timer.getElapsed();
    this.direct(dt);
    this.step(dt, time);

    const jarOn = (this.autoplay || this.scene !== 0) ? 1 : 0;
    this.glassMat.uniforms.uOpacity.value += (jarOn - this.glassMat.uniforms.uOpacity.value) * 0.06;
    this.rimMat.opacity = this.glassMat.uniforms.uOpacity.value;
    this.labels[1].material.opacity = this.glassMat.uniforms.uOpacity.value;
    this.glassMat.uniforms.uLevel.value += (this.fill() - this.glassMat.uniforms.uLevel.value) * 0.05;
    const ringOn = this.phase.name === 'window' || this.phase.name === 'ship' ? 1 : 0;
    this.ringMat.uniforms.uOpacity.value += (ringOn - this.ringMat.uniforms.uOpacity.value) * 0.1;
    this.ringMat.uniforms.uA.value = this.phase.outcome === 'veto' && this.phase.name === 'window' && this.phase.t > 1 ? C.veto : C.held;
    this.receipt.rotation.y = Math.sin(time * 0.6) * 0.12;
    this.stacks.forEach((s, i) => {
      const u = s.userData;
      s.position.y += (u.lift * 0.9 - s.position.y) * 0.08;
      u.mat.color.lerp(u.lift ? C.veto : C.holder, 0.08);
      s.rotation.y = time * 0.3 + i;
    });
    this.poolSwirl.rotation.y = time;

    const cam = this.cam;
    const d = this.camDist;
    cam.position.set(this.camBase.x * d + this.mouse.x * 1.4, this.camBase.y * d - this.mouse.y * 0.8, this.camBase.z * d);
    cam.lookAt(this.look);
    this.desk.material.uniforms.uCam.value.copy(cam.position);

    const t0 = performance.now();
    this.renderer.render(this.s, cam);
    this.frameMs += (performance.now() - t0 + dt * 1000 - this.frameMs) * 0.05;
    if (this.frameMs > 26 && this.renderer.getPixelRatio() > 1) { this.renderer.setPixelRatio(1); this.resize(); }
    if (!this.shown) { this.shown = true; this.canvas.classList.add('on'); }
  }
}
