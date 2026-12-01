// three.js scene for the Holo 3D view. Loaded lazily (dynamic import) so the
// other views never download three.js.
//
// Shows either the car's own 3D model (a .glb uploaded in the menu, served by
// the backend) or a built-in low-poly car extruded from the same side profiles
// the 2D Holo view draws. Sits on a glowing grid turntable; drag to rotate.
// Rendering is capped at ~30 fps to stay light on a Raspberry Pi.

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { BodyType } from "../../types/telemetry";
import { bodyOutline, carShape, type CarShape } from "./carShapes";

export type CarSource =
  | { kind: "builtin"; body: BodyType; color: string }
  | { kind: "glb"; url: string; yaw: number };

const FRAME_MS = 1000 / 30;
const TARGET_LENGTH = 4.6; // uploaded models are scaled to this length (m)

export class CarScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  private turntable = new THREE.Group(); // rotates (spin / drag)
  private carHolder = new THREE.Group();
  private grid: THREE.GridHelper;
  private glow: THREE.Mesh;
  private rimLight = new THREE.PointLight(0xffffff, 6, 12);
  private wheels: THREE.Object3D[] = [];
  private wheelR = 0.33;
  private raf = 0;
  private last = 0;
  private lastFrame = 0;
  private speedKmh = 0;
  private spin = true;
  private dragging: { x: number; rot: number } | null = null;
  private resize: ResizeObserver;
  private loadToken = 0;
  private accent = new THREE.Color("#35c7e8");
  private bg = new THREE.Color("#000000");
  onError: (msg: string | null) => void = () => {};

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;

    this.camera.position.set(-6.2, 2.6, 6.4);
    this.camera.lookAt(0, 0.55, 0);

    this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x101018, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-4, 6, 3);
    this.scene.add(key);
    this.rimLight.position.set(3, 1.5, -3);
    this.scene.add(this.rimLight);

    this.grid = new THREE.GridHelper(24, 24, 0xffffff, 0xffffff);
    const gm = this.grid.material as THREE.LineBasicMaterial;
    gm.transparent = true;
    gm.opacity = 0.22;
    this.glow = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 9),
      new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.position.y = 0.005;

    this.turntable.add(this.grid, this.glow, this.carHolder);
    this.turntable.rotation.y = 0.35;
    this.scene.add(this.turntable);

    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(canvas.parentElement ?? canvas);
    this.fit();

    canvas.addEventListener("pointerdown", this.onDown);
    window.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);

    this.raf = requestAnimationFrame(this.loop);
  }

  // ---- inputs -----------------------------------------------------------------

  setTheme(accent: string, bg: string) {
    this.accent.set(accent || "#35c7e8");
    const gm = this.grid.material as THREE.LineBasicMaterial;
    gm.color.copy(this.accent);
    (this.glow.material as THREE.MeshBasicMaterial).color.copy(this.accent);
    this.rimLight.color.copy(this.accent);
    this.bg.set(bg || "#000000");
    this.updateFog();
    this.carHolder.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!m || Array.isArray(m) || !m.userData.accent) return;
      if (m instanceof THREE.LineBasicMaterial) m.color.copy(this.accent);
      else if (m instanceof THREE.MeshStandardMaterial) m.emissive.copy(this.accent);
    });
  }

  setSpeed(kmh: number) {
    this.speedKmh = kmh;
  }

  setSpin(on: boolean) {
    this.spin = on;
  }

  setCar(src: CarSource) {
    const token = ++this.loadToken;
    this.onError(null);
    if (src.kind === "builtin") {
      this.replaceCar(buildCar(carShape(src.body), src.color, this.accent), carShape(src.body).wheelR);
      return;
    }
    new GLTFLoader().load(
      src.url,
      (gltf) => {
        if (token !== this.loadToken) return; // a newer request won
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const scale = TARGET_LENGTH / Math.max(size.x, size.z, 1e-6);
        model.scale.setScalar(scale);
        box.setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        model.position.set(-center.x, -box.min.y, -center.z);
        const wrap = new THREE.Group();
        wrap.add(model);
        wrap.rotation.y = (src.yaw * Math.PI) / 180;
        this.replaceCar(wrap, 0);
      },
      undefined,
      () => {
        if (token !== this.loadToken) return;
        this.onError("Couldn't load the 3D model file — showing the built-in car.");
      },
    );
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    this.canvas.removeEventListener("pointerdown", this.onDown);
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    disposeTree(this.scene);
    this.renderer.dispose();
  }

  // ---- internals --------------------------------------------------------------

  private replaceCar(obj: THREE.Object3D, wheelR: number) {
    for (const child of [...this.carHolder.children]) {
      this.carHolder.remove(child);
      disposeTree(child);
    }
    this.carHolder.add(obj);
    this.wheels = [];
    obj.traverse((o) => {
      if (o.userData.wheel) this.wheels.push(o);
    });
    this.wheelR = wheelR || 0.33;
  }

  private fit() {
    const el = this.canvas.parentElement ?? this.canvas;
    const w = Math.max(1, el.clientWidth);
    const h = Math.max(1, el.clientHeight);
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // Pull back on narrow (portrait) screens so the whole car still fits across.
    const back = Math.max(1, 1.45 / aspect);
    this.camera.position.set(-6.2 * back, 2.6 * back, 6.4 * back);
    this.camera.lookAt(0, aspect < 1 ? 0.2 : 0.55, 0);
    this.camera.updateProjectionMatrix();
    this.updateFog();
  }

  // Fog fades the far grid into the background; scaled to the camera distance so
  // the car itself is never fogged.
  private updateFog() {
    const d = this.camera.position.length();
    this.scene.fog = new THREE.Fog(this.bg, d * 1.05, d * 2.3);
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    if (now - this.lastFrame < FRAME_MS) return;
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000);
    this.last = now;
    this.lastFrame = now;

    if (this.spin && !this.dragging) this.turntable.rotation.y += dt * 0.22;
    const mps = this.speedKmh / 3.6;
    // Wheels turn and the grid slides back under the car, as if driving forward (-x).
    const wheelStep = Math.min((mps / this.wheelR) * dt, 0.6);
    for (const w of this.wheels) w.rotation.z += wheelStep;
    this.grid.position.x = (this.grid.position.x + Math.min(mps, 30) * dt * 0.5) % 1;
    this.renderer.render(this.scene, this.camera);
  };

  private onDown = (e: PointerEvent) => {
    this.dragging = { x: e.clientX, rot: this.turntable.rotation.y };
  };
  private onMove = (e: PointerEvent) => {
    if (!this.dragging) return;
    this.turntable.rotation.y = this.dragging.rot + (e.clientX - this.dragging.x) * 0.01;
  };
  private onUp = () => {
    this.dragging = null;
  };
}

// ---- built-in car ------------------------------------------------------------------

function buildCar(s: CarShape, paint: string, accent: THREE.Color): THREE.Group {
  const car = new THREE.Group();
  const bevel = 0.06;
  const depth = s.width - 2 * bevel;

  const shape = new THREE.Shape(bodyOutline(s).map(([x, y]) => new THREE.Vector2(x, y)));
  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 4,
  });
  bodyGeo.translate(0, 0, -depth / 2);
  const paintMat = new THREE.MeshStandardMaterial({ color: paint, metalness: 0.55, roughness: 0.32 });
  car.add(new THREE.Mesh(bodyGeo, paintMat));

  // Hologram edge lines in the theme accent.
  const edgeMat = new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.55 });
  edgeMat.userData.accent = true;
  car.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo, 25), edgeMat));

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1018,
    metalness: 0.9,
    roughness: 0.08,
    emissive: accent,
    emissiveIntensity: 0.08,
    side: THREE.DoubleSide,
  });
  glassMat.userData.accent = true;

  // Side windows, just proud of each flank.
  const sideGeo = new THREE.ShapeGeometry(new THREE.Shape(s.glass.map(([x, y]) => new THREE.Vector2(x, y))));
  for (const z of [s.width / 2 + 0.004, -s.width / 2 - 0.004]) {
    const m = new THREE.Mesh(sideGeo, glassMat);
    m.position.z = z;
    car.add(m);
  }
  // Windshield + rear window on the steepest rising / falling roof segments.
  const half = s.length / 2;
  const segs = s.upper.slice(0, -1).map((a, i) => ({ a, b: s.upper[i + 1], slope: (s.upper[i + 1][1] - a[1]) / Math.max(1e-3, s.upper[i + 1][0] - a[0]) }));
  const front = segs.filter((g) => g.a[0] < half).sort((x, y) => y.slope - x.slope)[0];
  const rear = segs.filter((g) => g.b[0] > half && g.b[0] < s.length - 0.15).sort((x, y) => x.slope - y.slope)[0];
  for (const seg of [front, rear]) {
    if (!seg) continue;
    car.add(glassQuad(seg.a, seg.b, s.width * 0.42, glassMat));
  }

  // Wheels: dark tire + glowing rim ring; tagged so the scene can spin them.
  const tireGeo = new THREE.CylinderGeometry(s.wheelR, s.wheelR, 0.26, 28);
  tireGeo.rotateX(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111215, roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x222428, metalness: 0.8, roughness: 0.3, emissive: accent, emissiveIntensity: 0.9 });
  rimMat.userData.accent = true;
  const rimGeo = new THREE.TorusGeometry(s.wheelR * 0.68, 0.025, 8, 32);
  const spokeGeo = new THREE.BoxGeometry(s.wheelR * 1.3, 0.04, 0.02);
  for (const x of s.wheels) {
    for (const side of [1, -1]) {
      const wheel = new THREE.Group();
      wheel.userData.wheel = true;
      wheel.add(new THREE.Mesh(tireGeo, tireMat));
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.position.z = side * 0.135;
      wheel.add(rim);
      for (let k = 0; k < 3; k++) {
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        spoke.rotation.z = (k * Math.PI) / 3;
        spoke.position.z = side * 0.135;
        wheel.add(spoke);
      }
      wheel.position.set(x, s.wheelR, side * (s.width / 2 - 0.14));
      car.add(wheel);
    }
  }

  // Lights.
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe8f4ff, emissiveIntensity: 2.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a1a, emissiveIntensity: 2.0 });
  const lampY = s.upper[1][1] - 0.08;
  const tailY = s.upper[s.upper.length - 2][1] - 0.1;
  const lampGeo = new THREE.BoxGeometry(0.06, 0.08, 0.36);
  for (const side of [1, -1]) {
    const h = new THREE.Mesh(lampGeo, headMat);
    h.position.set(0.0, lampY, side * (s.width / 2 - 0.3));
    car.add(h);
    const t = new THREE.Mesh(lampGeo, tailMat);
    t.position.set(s.length + 0.01, tailY, side * (s.width / 2 - 0.3));
    car.add(t);
  }

  car.position.x = -s.length / 2; // center on the turntable; front points to -x
  return car;
}

function glassQuad(a: [number, number], b: [number, number], halfW: number, mat: THREE.Material) {
  // Lift the pane slightly off the body surface along the segment's normal.
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const off = 0.01;
  const inset = 0.08;
  const ax = a[0] + (dx / len) * inset + nx * off;
  const ay = a[1] + (dy / len) * inset + ny * off;
  const bx = b[0] - (dx / len) * inset + nx * off;
  const by = b[1] - (dy / len) * inset + ny * off;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([ax, ay, -halfW, bx, by, -halfW, bx, by, halfW, ax, ay, -halfW, bx, by, halfW, ax, ay, halfW], 3),
  );
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}

function glowTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,0.55)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.18)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  });
}
