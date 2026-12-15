import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MISSIONS, flipperTip, type Engine } from "./engine";
import {
  ARC, BALL_R, BELLS, DROPS, FLIPPER_LEN, GATE, LANES, LANE_REST_Y, LANE_X, POSTS, SAUCER, SLINGS, TABLE_H, TABLE_W, WALLS,
  type Seg,
} from "./table";

/** Table units (600 by 1000, y down the table) to world units (x right, z toward the player, y up). */
const S = 1 / 100;
const wx = (x: number) => (x - TABLE_W / 2) * S;
const wz = (y: number) => (y - TABLE_H / 2) * S;

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const GLASS = ["#c2304a", "#2f6fd0", "#33a36b", "#e0a52e", "#8a4fc4"];

/** Shared materials: separate roles by roughness and metalness, not hue alone. */
function materials() {
  return {
    wood: new THREE.MeshStandardMaterial({ color: 0x3a2213, roughness: 0.62, metalness: 0.0 }),
    rail: new THREE.MeshStandardMaterial({ color: 0x4a2f6e, roughness: 0.45, metalness: 0.1 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0xc8913e, roughness: 0.3, metalness: 1.0 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe4e8ef, roughness: 0.12, metalness: 1.0 }),
    ivory: new THREE.MeshStandardMaterial({ color: 0xf1e7d0, roughness: 0.38, metalness: 0.0 }),
    rubberRed: new THREE.MeshStandardMaterial({ color: 0xa3192b, roughness: 0.85, metalness: 0.0, envMapIntensity: 0.4 }),
    rubberWhite: new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.8, metalness: 0.0, envMapIntensity: 0.4 }),
    slingBody: new THREE.MeshStandardMaterial({ color: 0x3b2a63, roughness: 0.35, metalness: 0.0 }),
    hole: new THREE.MeshStandardMaterial({ color: 0x050507, roughness: 1, metalness: 0 }),
  };
}

type Lamp = { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; base: THREE.Color };

export class Renderer3D {
  reducedMotion = false;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(37, 0.75, 0.1, 100);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private m = materials();
  private ballMeshes: THREE.Mesh[] = [];
  private ballShadows: THREE.Mesh[] = [];
  private flipperGroups: THREE.Group[] = [];
  private bellGroups: THREE.Group[] = [];
  private bellRings: Lamp[] = [];
  private slingLamps: Lamp[] = [];
  private dropMeshes: THREE.Mesh[] = [];
  private candles: Lamp[] = [];
  private multLamps: Lamp[] = [];
  private roseLamps: Lamp[] = [];
  private rankLamps: Lamp[] = [];
  private chapelArrow!: Lamp;
  private dropArrow!: Lamp;
  private orbitArrow!: Lamp;
  private inlaneArrows: Lamp[] = [];
  private againLamp!: Lamp;
  private extraLamp!: Lamp;
  private chapelGlow!: Lamp;
  private plunger!: THREE.Group;
  private sparks: THREE.Points;
  private sparkData: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number }[] = [];
  private shake = 0;
  private time = 0;
  private size = { w: 0, h: 0 };

  constructor(private canvas: HTMLCanvasElement) {
    const mobile = matchMedia("(pointer: coarse)").matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.3;
    pmrem.dispose();
    this.scene.background = new THREE.Color(0x07091a);
    this.scene.fog = new THREE.Fog(0x07091a, 16, 30);

    this.camera.position.set(0, 10.6, 8.6);
    this.camera.lookAt(0, 0, -0.35);

    this.lights();
    this.buildPlayfield();
    this.buildCabinet();
    this.buildWalls();
    this.buildBells();
    this.buildSlings();
    this.buildPosts();
    this.buildDrops();
    this.buildChapel();
    this.buildLamps();
    this.buildFlippers();
    this.buildPlunger();
    this.sparks = this.buildSparks();

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.4, 1.0);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  dispose() {
    this.composer.dispose();
    this.renderer.dispose();
  }

  /** Sparks and a small shake, skipped with reduced motion. */
  effect(kind: "bell" | "jackpot", x = 0, y = 0) {
    if (this.reducedMotion) return;
    if (kind === "bell") {
      for (let i = 0; i < 14; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 1.2 + Math.random() * 2;
        this.sparkData.push({ x: wx(x), y: 0.45, z: wz(y), vx: Math.cos(a) * s, vy: 1 + Math.random() * 2, vz: Math.sin(a) * s, t: 0.5 });
      }
      this.shake = Math.max(this.shake, 0.012);
    } else this.shake = 0.04;
  }

  // ---------- scene construction ----------

  private lights() {
    this.scene.add(new THREE.HemisphereLight(0x8fa6ff, 0x1a0f22, 0.3));
    // Key: cold moonlight from the upper left, casting the shadows.
    const key = new THREE.DirectionalLight(0xdfe6ff, 1.3);
    key.position.set(-4, 9, -3);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const sc = key.shadow.camera;
    sc.left = -4;
    sc.right = 4;
    sc.top = 6;
    sc.bottom = -6;
    sc.near = 1;
    sc.far = 25;
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.02;
    this.scene.add(key);
    // Fill: warm candlelight from the player's side.
    const fill = new THREE.DirectionalLight(0xffc98a, 0.35);
    fill.position.set(3, 5, 8);
    this.scene.add(fill);
    // Practical: a warm glow over the chapel and a cool one over the bells.
    const chapel = new THREE.PointLight(0xffa64a, 3, 3, 2);
    chapel.position.set(wx(470), 0.7, wz(525));
    this.scene.add(chapel);
    const bells = new THREE.PointLight(0x9fb8ff, 4, 4, 2);
    bells.position.set(wx(275), 1.4, wz(380));
    this.scene.add(bells);
  }

  /** The painted playfield: stone courses, a rose window, labels for the lamps. */
  private buildPlayfield() {
    const px = 2;
    const c = document.createElement("canvas");
    c.width = TABLE_W * px;
    c.height = TABLE_H * px;
    const ctx = c.getContext("2d")!;
    ctx.scale(px, px);
    // Night stone, lighter toward the middle.
    const g = ctx.createRadialGradient(290, 420, 40, 290, 520, 720);
    g.addColorStop(0, "#3d4670");
    g.addColorStop(0.55, "#262d4f");
    g.addColorStop(1, "#141830");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, TABLE_W, TABLE_H);
    // Stone courses.
    ctx.strokeStyle = "#11152a";
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1.6;
    for (let y = 0, row = 0; y < TABLE_H; y += 34, row++) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(TABLE_W, y);
      ctx.stroke();
      for (let x = row % 2 ? 0 : 36; x < TABLE_W; x += 72) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 34);
        ctx.stroke();
      }
    }
    // Speckle wear so the stone isn't flat.
    ctx.globalAlpha = 0.08;
    for (let i = 0; i < 2500; i++) {
      ctx.fillStyle = Math.random() < 0.5 ? "#000" : "#9aa6d8";
      ctx.fillRect(Math.random() * TABLE_W, Math.random() * TABLE_H, 1.5, 1.5);
    }
    ctx.globalAlpha = 1;
    // Painted bell tower silhouette behind the bells, with a moon.
    ctx.fillStyle = "#f3e6b8";
    ctx.globalAlpha = 0.09;
    ctx.beginPath();
    ctx.arc(400, 230, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#0d1020";
    ctx.beginPath();
    ctx.moveTo(235, 470);
    ctx.lineTo(235, 250);
    ctx.lineTo(275, 205);
    ctx.lineTo(315, 250);
    ctx.lineTo(315, 470);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    // Rose window.
    this.paintRose(ctx, 275, 610, 92);
    // Purple sweep bands, like painted ramps, along both sides.
    for (const [x0, x1] of [[60, 120], [430, 490]]) {
      const band = ctx.createLinearGradient(x0, 0, x1, 0);
      band.addColorStop(0, "#5b2d8a00");
      band.addColorStop(0.5, "#7a3fb866");
      band.addColorStop(1, "#5b2d8a00");
      ctx.fillStyle = band;
      ctx.fillRect(x0, 260, x1 - x0, 440);
    }
    // Labels.
    ctx.textAlign = "center";
    ctx.fillStyle = "#f0dfb0";
    ctx.font = `800 30px ${FONT}`;
    ctx.letterSpacing = "9px";
    ctx.fillText("BELFRY", 280, 748);
    ctx.letterSpacing = "0px";
    ctx.font = `700 11px ${FONT}`;
    ctx.fillStyle = "#c9b98e";
    ctx.fillText("RING THE BELLS · LIGHT THE CHAPEL", 275, 768);
    ctx.font = `800 13px ${FONT}`;
    LANES.forEach((l) => {
      ctx.fillStyle = "#f2cd78";
      ctx.fillText(l.letter, l.x, 200);
    });
    ctx.font = `800 9px ${FONT}`;
    ctx.fillStyle = "#e8d7a8";
    for (let m = 2; m <= 5; m++) ctx.fillText(`${m}×`, 215 + (m - 2) * 40, 509);
    ctx.fillText("RANK", 275, 818);
    ctx.fillText("EXTRA BALL", SAUCER.x - 8, 604);
    ctx.fillText("SHOOT AGAIN", 275, 978);
    ctx.fillText("GARGOYLES", 92, 590);
    ctx.save();
    ctx.translate(545, 760);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("PULL THE ROPE", 0, 3);
    ctx.restore();
    // Shooter lane and drain shading.
    ctx.fillStyle = "#0c0f1e";
    ctx.fillRect(520, 340, 50, 700);
    const apron = ctx.createLinearGradient(0, 900, 0, 1000);
    apron.addColorStop(0, "#00000000");
    apron.addColorStop(1, "#000000b0");
    ctx.fillStyle = apron;
    ctx.fillRect(0, 900, TABLE_W, 100);
    // Everything outside the arc is cabinet, not playfield.
    ctx.fillStyle = "#0a0b14";
    ctx.beginPath();
    ctx.rect(0, 0, TABLE_W, ARC.cy);
    ctx.moveTo(ARC.cx + ARC.r, ARC.cy);
    ctx.arc(ARC.cx, ARC.cy, ARC.r, 0, Math.PI, true);
    ctx.fill("evenodd");

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const field = new THREE.Mesh(
      new THREE.PlaneGeometry(TABLE_W * S, TABLE_H * S),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.0, envMapIntensity: 0.5 }),
    );
    field.rotation.x = -Math.PI / 2;
    field.receiveShadow = true;
    this.scene.add(field);
  }

  private paintRose(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
    ctx.fillStyle = "#0a0c18";
    ctx.beginPath();
    ctx.arc(x, y, r + 10, 0, Math.PI * 2);
    ctx.fill();
    const petals = 12;
    for (let i = 0; i < petals; i++) {
      const a0 = (i / petals) * Math.PI * 2;
      const a1 = ((i + 1) / petals) * Math.PI * 2;
      const grad = ctx.createRadialGradient(x, y, r * 0.4, x, y, r);
      grad.addColorStop(0, GLASS[i % GLASS.length]);
      grad.addColorStop(1, "#0a0c18");
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a0) * r * 0.42, y + Math.sin(a0) * r * 0.42);
      ctx.arc(x, y, r, a0 + 0.05, a1 - 0.05);
      ctx.lineTo(x + Math.cos(a1) * r * 0.42, y + Math.sin(a1) * r * 0.42);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = "#e0a52e";
    ctx.beginPath();
    ctx.arc(x, y, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  private buildCabinet() {
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      return mesh;
    };
    const len = TABLE_H * S + 0.6;
    // Side rails: wood with a chrome lockdown trim on top.
    add(0.35, 0.7, len, wx(-17), 0.25, 0.1, this.m.wood);
    add(0.35, 0.7, len, wx(617), 0.25, 0.1, this.m.wood);
    add(0.38, 0.04, len, wx(-17), 0.62, 0.1, this.m.bronze);
    add(0.38, 0.04, len, wx(617), 0.62, 0.1, this.m.bronze);
    // Back of the table.
    add(TABLE_W * S + 0.7, 0.9, 0.3, 0, 0.35, wz(-15), this.m.wood);
    // Apron at the bottom, which hides drained balls.
    add(TABLE_W * S, 0.22, 0.55, 0, 0.11, wz(1022), this.m.rail);
    add(TABLE_W * S, 0.03, 0.57, 0, 0.235, wz(1022), this.m.chrome);
    // Floor under everything, for the fog to sit on.
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x05060d, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.4;
    this.scene.add(floor);
  }

  /** Every wall is a lacquered rail with a bronze cap, drawn as two instanced box sets. */
  private buildWalls() {
    const segs: Seg[] = [...WALLS, GATE];
    const box = new THREE.BoxGeometry(1, 1, 1);
    const body = new THREE.InstancedMesh(box, this.m.rail, segs.length);
    const cap = new THREE.InstancedMesh(box, this.m.bronze, segs.length);
    body.castShadow = cap.castShadow = true;
    body.receiveShadow = true;
    const mtx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    segs.forEach((s, i) => {
      const dx = s.b.x - s.a.x;
      const dy = s.b.y - s.a.y;
      const len = Math.hypot(dx, dy) * S;
      const isGate = s === GATE;
      const h = isGate ? 0.05 : 0.26;
      q.setFromAxisAngle(up, -Math.atan2(dy, dx));
      const pos = new THREE.Vector3(wx((s.a.x + s.b.x) / 2), h / 2, wz((s.a.y + s.b.y) / 2));
      mtx.compose(pos, q, new THREE.Vector3(len + 0.05, h, 0.06));
      body.setMatrixAt(i, mtx);
      mtx.compose(new THREE.Vector3(pos.x, h + 0.012, pos.z), q, new THREE.Vector3(len + 0.06, 0.025, 0.085));
      cap.setMatrixAt(i, mtx);
    });
    this.scene.add(body, cap);
  }

  /** The bells: bronze, on ivory bumper skirts with a lit ring. */
  private buildBells() {
    const profile = [
      [0.0, 0.46], [0.05, 0.46], [0.08, 0.43], [0.1, 0.36], [0.115, 0.26], [0.13, 0.17], [0.17, 0.09], [0.22, 0.05], [0.235, 0.03],
      [0.225, 0.02], [0.18, 0.05], [0.12, 0.12], [0.0, 0.12],
    ].map(([r, h]) => new THREE.Vector2(r, h));
    const bellGeo = new THREE.LatheGeometry(profile, 48);
    const skirt = new THREE.CylinderGeometry(0.29, 0.31, 0.1, 40);
    const ring = new THREE.TorusGeometry(0.3, 0.025, 10, 48);
    const crown = new THREE.TorusGeometry(0.035, 0.012, 8, 20);
    for (const b of BELLS) {
      const base = new THREE.Mesh(skirt, this.m.ivory);
      base.position.set(wx(b.x), 0.05, wz(b.y));
      base.castShadow = base.receiveShadow = true;
      const lamp = this.lamp(ring, "#ffd27a");
      lamp.mesh.rotation.x = Math.PI / 2;
      lamp.mesh.position.set(wx(b.x), 0.1, wz(b.y));
      this.bellRings.push(lamp);
      const group = new THREE.Group();
      group.position.set(wx(b.x), 0.1, wz(b.y));
      const bell = new THREE.Mesh(bellGeo, this.m.bronze);
      bell.castShadow = true;
      group.add(bell);
      const top = new THREE.Mesh(crown, this.m.bronze);
      top.position.y = 0.48;
      group.add(top);
      this.scene.add(base, lamp.mesh, group);
      this.bellGroups.push(group);
    }
  }

  private buildSlings() {
    const backs = [
      [{ x: 112, y: 735 }, { x: 112, y: 812 }, { x: 162, y: 846 }],
      [{ x: 438, y: 735 }, { x: 438, y: 812 }, { x: 388, y: 846 }],
    ];
    backs.forEach((pts, i) => {
      const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(wx(p.x), -wz(p.y))));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 });
      geo.rotateX(-Math.PI / 2);
      const lamp: Lamp = this.lampFromMat(new THREE.MeshStandardMaterial({ color: 0x3b2a63, roughness: 0.3, emissive: 0xffc46a, emissiveIntensity: 0 }), geo);
      lamp.mesh.castShadow = true;
      this.scene.add(lamp.mesh);
      this.slingLamps.push(lamp);
      // White rubber across the kicker face.
      const s = SLINGS[i];
      this.scene.add(this.bar(s, this.m.rubberWhite, 0.13, 0.05));
    });
  }

  private bar(s: Seg, mat: THREE.Material, h: number, t: number) {
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(dx, dy) * S, h, t), mat);
    mesh.position.set(wx((s.a.x + s.b.x) / 2), h / 2 + 0.02, wz((s.a.y + s.b.y) / 2));
    mesh.rotation.y = -Math.atan2(dy, dx);
    mesh.castShadow = true;
    return mesh;
  }

  private buildPosts() {
    const postGeo = new THREE.CylinderGeometry(0.035, 0.04, 0.3, 16);
    const rubber = new THREE.TorusGeometry(0.06, 0.022, 8, 20);
    const spots = [...POSTS, { x: 112, y: 735 }, { x: 438, y: 735 }];
    for (const p of spots) {
      const post = new THREE.Mesh(postGeo, this.m.chrome);
      post.position.set(wx(p.x), 0.15, wz(p.y));
      post.castShadow = true;
      const ring = new THREE.Mesh(rubber, this.m.rubberRed);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(wx(p.x), 0.1, wz(p.y));
      this.scene.add(post, ring);
    }
    // Lane guide tips get chrome caps too.
    for (const x of [155, 215, 275, 335, 395]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), this.m.chrome);
      cap.position.set(wx(x), 0.3, wz(172));
      this.scene.add(cap);
    }
  }

  /** Gargoyle drop targets, with a face painted on the front. */
  private buildDrops() {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 96;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#cfc4a6";
    ctx.fillRect(0, 0, 64, 96);
    ctx.fillStyle = "#4a3b22";
    ctx.beginPath();
    ctx.moveTo(10, 26);
    ctx.lineTo(22, 12);
    ctx.lineTo(26, 30);
    ctx.moveTo(54, 26);
    ctx.lineTo(42, 12);
    ctx.lineTo(38, 30);
    ctx.fill();
    ctx.fillStyle = "#c2304a";
    ctx.fillRect(18, 36, 10, 8);
    ctx.fillRect(36, 36, 10, 8);
    ctx.fillStyle = "#4a3b22";
    ctx.fillRect(16, 60, 32, 6);
    for (let i = 0; i < 4; i++) ctx.fillRect(18 + i * 8, 66, 4, 6);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
    const geo = new THREE.BoxGeometry(0.07, 0.3, 0.38);
    // Box faces: +x first. The face texture goes on +x, toward the playfield.
    const mats = [face, this.m.ivory, this.m.ivory, this.m.ivory, this.m.ivory, this.m.ivory];
    for (const d of DROPS) {
      const mesh = new THREE.Mesh(geo, mats);
      mesh.position.set(wx(d.x) - 0.02, 0.15, wz(d.y));
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.dropMeshes.push(mesh);
    }
  }

  /** The chapel: a dark saucer with a bronze rim and an arched door on the wall behind. */
  private buildChapel() {
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.17, 32), this.m.hole);
    hole.rotation.x = -Math.PI / 2;
    hole.position.set(wx(SAUCER.x), 0.004, wz(SAUCER.y));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 10, 36), this.m.bronze);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(wx(SAUCER.x), 0.02, wz(SAUCER.y));
    this.scene.add(hole, rim);
    // Arched door, standing against the right wall.
    const shape = new THREE.Shape();
    shape.moveTo(-0.17, 0);
    shape.lineTo(-0.17, 0.25);
    shape.absarc(0, 0.25, 0.17, Math.PI, 0, true);
    shape.lineTo(0.17, 0);
    shape.closePath();
    const doorGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false });
    const frame = new THREE.Mesh(doorGeo, this.m.wood);
    frame.rotation.y = -Math.PI / 2;
    frame.position.set(wx(517), 0, wz(SAUCER.y));
    frame.castShadow = true;
    const inner = new THREE.Shape();
    inner.moveTo(-0.11, 0);
    inner.lineTo(-0.11, 0.24);
    inner.absarc(0, 0.24, 0.11, Math.PI, 0, true);
    inner.lineTo(0.11, 0);
    inner.closePath();
    this.chapelGlow = this.lampFromMat(
      new THREE.MeshStandardMaterial({ color: 0x1a0d04, emissive: 0xffa040, emissiveIntensity: 0.2, side: THREE.DoubleSide }),
      new THREE.ShapeGeometry(inner),
    );
    this.chapelGlow.mesh.rotation.y = -Math.PI / 2;
    this.chapelGlow.mesh.position.set(wx(515), 0.005, wz(SAUCER.y));
    this.scene.add(frame, this.chapelGlow.mesh);
  }

  private lamp(geo: THREE.BufferGeometry, color: string): Lamp {
    const base = new THREE.Color(color);
    const mat = new THREE.MeshStandardMaterial({
      color: base.clone().multiplyScalar(0.18),
      emissive: base,
      emissiveIntensity: 0.05,
      roughness: 0.25,
      metalness: 0,
    });
    return { mesh: new THREE.Mesh(geo, mat), mat, base };
  }

  private lampFromMat(mat: THREE.MeshStandardMaterial, geo: THREE.BufferGeometry): Lamp {
    return { mesh: new THREE.Mesh(geo, mat), mat, base: mat.emissive.clone() };
  }

  /** A flat insert set into the playfield. */
  private insert(geo: THREE.BufferGeometry, color: string, x: number, y: number, rot = 0): Lamp {
    const l = this.lamp(geo, color);
    l.mesh.rotation.set(-Math.PI / 2, 0, rot);
    l.mesh.position.set(wx(x), 0.006, wz(y));
    this.scene.add(l.mesh);
    return l;
  }

  private buildLamps() {
    const disc = new THREE.CircleGeometry(0.1, 28);
    const small = new THREE.CircleGeometry(0.05, 20);
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.16);
    arrowShape.lineTo(0.1, -0.06);
    arrowShape.lineTo(0, -0.01);
    arrowShape.lineTo(-0.1, -0.06);
    arrowShape.closePath();
    const arrow = new THREE.ShapeGeometry(arrowShape);
    const diamond = new THREE.CircleGeometry(0.06, 4);

    for (let m = 0; m < 4; m++) this.multLamps.push(this.insert(disc, "#ffb547", 215 + m * 40, 488));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
      this.roseLamps.push(this.insert(small, GLASS[i % GLASS.length], 275 + Math.cos(a) * 112, 610 + Math.sin(a) * 112));
    }
    for (let i = 0; i < 5; i++) this.rankLamps.push(this.insert(diamond, "#9fd2ff", 215 + i * 30, 800));
    // Arrows. The shape points along +y; on the table that's up (away from the player).
    this.chapelArrow = this.insert(arrow, "#ffb547", 428, 575, -0.75);
    this.dropArrow = this.insert(arrow, "#ff5a5a", 92, 520, 1.57);
    this.orbitArrow = this.insert(arrow, "#5ab0ff", 125, 340, 0.6);
    this.inlaneArrows = [this.insert(arrow, "#62e0a0", 97, 780, Math.PI), this.insert(arrow, "#62e0a0", 453, 780, Math.PI)];
    this.againLamp = this.insert(new THREE.CircleGeometry(0.075, 24), "#ff6a6a", 275, 958);
    this.extraLamp = this.insert(new THREE.CircleGeometry(0.075, 24), "#62e0a0", SAUCER.x - 8, 585);
    // Candles over the top lanes.
    const candleGeo = new THREE.CylinderGeometry(0.035, 0.04, 0.14, 12);
    const flameGeo = new THREE.ConeGeometry(0.03, 0.09, 10);
    for (const lane of LANES) {
      const candle = new THREE.Mesh(candleGeo, this.m.ivory);
      candle.position.set(wx(lane.x), 0.07, wz(100));
      candle.castShadow = true;
      const flame = this.lamp(flameGeo, "#ffb547");
      flame.mesh.position.set(wx(lane.x), 0.19, wz(100));
      this.scene.add(candle, flame.mesh);
      this.candles.push(flame);
    }
  }

  private buildFlippers() {
    const shape = new THREE.Shape();
    const r0 = 0.11;
    const r1 = 0.06;
    const L = FLIPPER_LEN * S;
    shape.absarc(0, 0, r0, Math.PI / 2, (Math.PI * 3) / 2, false);
    shape.lineTo(L, -r1);
    shape.absarc(L, 0, r1, -Math.PI / 2, Math.PI / 2, false);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0.02, 0);
    const pin = new THREE.CylinderGeometry(0.03, 0.03, 0.15, 12);
    for (const f of [0, 1]) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(geo, [this.m.ivory, this.m.rubberRed]);
      body.castShadow = true;
      g.add(body);
      const cap = new THREE.Mesh(pin, this.m.chrome);
      cap.position.y = 0.1;
      g.add(cap);
      this.scene.add(g);
      this.flipperGroups.push(g);
      void f;
    }
  }

  private buildPlunger() {
    this.plunger = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 12), this.m.chrome);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(0, 0.1, 0.3);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 20), this.m.rubberRed);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(0, 0.1, 0.0);
    this.plunger.add(rod, tip);
    this.scene.add(this.plunger);
  }

  private buildSparks() {
    const max = 240;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.PointsMaterial({ color: 0xffd98a, size: 0.05, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    return pts;
  }

  private ensureBalls(n: number) {
    const geo = new THREE.SphereGeometry(BALL_R * S, 32, 20);
    const blob = this.blobTexture();
    while (this.ballMeshes.length < n) {
      const mesh = new THREE.Mesh(geo, this.m.chrome);
      mesh.castShadow = true;
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(0.34, 0.34),
        new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.55 }),
      );
      shadow.rotation.x = -Math.PI / 2;
      this.scene.add(mesh, shadow);
      this.ballMeshes.push(mesh);
      this.ballShadows.push(shadow);
    }
  }

  private blobCache: THREE.Texture | null = null;
  private blobTexture() {
    if (this.blobCache) return this.blobCache;
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, "rgba(0,0,0,0.9)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    this.blobCache = new THREE.CanvasTexture(c);
    return this.blobCache;
  }

  // ---------- per frame ----------

  private set(l: Lamp, on: boolean | number, color?: string) {
    const v = typeof on === "number" ? on : on ? 1 : 0;
    if (color) l.mat.emissive.set(color);
    else l.mat.emissive.copy(l.base);
    l.mat.emissiveIntensity = 0.04 + v * 2.6;
  }

  private blink(rate = 3) {
    if (this.reducedMotion) return true;
    return Math.floor(this.time * rate) % 2 === 0;
  }

  draw(g: Engine, dt: number) {
    this.time += dt;
    this.resize();

    // Balls.
    this.ensureBalls(g.balls.length);
    this.ballMeshes.forEach((mesh, i) => {
      const b = g.balls[i];
      const shadow = this.ballShadows[i];
      mesh.visible = shadow.visible = !!b;
      if (!b) return;
      mesh.position.set(wx(b.x), BALL_R * S, wz(b.y));
      shadow.position.set(wx(b.x) + 0.05, 0.008, wz(b.y) + 0.04);
    });

    // Flippers.
    g.flippers.forEach((f, i) => {
      const grp = this.flipperGroups[i];
      const tip = flipperTip(f);
      grp.position.set(wx(f.x), 0, wz(f.y));
      grp.rotation.y = -Math.atan2(tip.y - f.y, tip.x - f.x);
    });

    // Bells swing when struck.
    this.bellGroups.forEach((grp, i) => {
      const k = g.bellFlash[i] / 0.22;
      grp.rotation.x = this.reducedMotion ? 0 : Math.sin(k * Math.PI * 3) * 0.3 * k;
      grp.rotation.z = this.reducedMotion ? 0 : Math.cos(k * Math.PI * 3) * 0.15 * k;
      this.set(this.bellRings[i], k > 0 ? 1 : 0.15);
    });
    this.slingLamps.forEach((l, i) => this.set(l, g.slingFlash[i] > 0 ? 0.9 : 0));

    // Drop targets sink when hit.
    this.dropMeshes.forEach((mesh, i) => {
      const target = g.drops[i] ? -0.17 : 0.15;
      mesh.position.y += (target - mesh.position.y) * Math.min(1, dt * 18);
    });

    // Plunger pulls back with the rope.
    this.plunger.position.set(wx(LANE_X), 0, wz(LANE_REST_Y + BALL_R + 6 + g.plunge * 26));

    // Lamps.
    const playing = g.phase === "play";
    LANES.forEach((_, i) => this.set(this.candles[i], g.lanes[i] ? (this.reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(this.time * 20 + i)) : 0));
    this.multLamps.forEach((l, i) => this.set(l, g.mult >= i + 2));
    this.rankLamps.forEach((l, i) => this.set(l, g.rank > i));
    const mission = g.mission;
    if (mission) {
      const lit = Math.round((mission.progress / MISSIONS[mission.i].goal) * 16);
      this.roseLamps.forEach((l, i) => this.set(l, i < lit ? 1 : 0.06));
    } else {
      // Attract chase around the rose window.
      const head = Math.floor(this.time * 10) % 16;
      this.roseLamps.forEach((l, i) =>
        this.set(l, this.reducedMotion ? 0.35 : (i - head + 16) % 16 < 3 ? 0.8 : 0.05),
      );
    }
    const chapelColor = g.jackpotLit ? "#ffb547" : g.extraBallLit ? "#62e0a0" : "#5ab0ff";
    this.set(this.chapelArrow, playing && (g.jackpotLit || g.extraBallLit || !mission) && this.blink(), chapelColor);
    this.set(this.chapelGlow, g.jackpotLit || g.saucerFlash > 0 ? 1 : 0.1);
    this.set(this.extraLamp, g.extraBallLit && this.blink(2));
    this.set(this.dropArrow, playing && mission !== null && MISSIONS[mission.i].kind === "gargoyles" && this.blink());
    this.set(this.orbitArrow, playing && mission !== null && MISSIONS[mission.i].kind === "orbits" && this.blink());
    const saving = g.ballSave > 0 && !g.ballWaiting;
    this.inlaneArrows.forEach((l) => this.set(l, saving && (g.ballSave > 2 || this.blink(6))));
    this.set(this.againLamp, g.extraBalls > 0 || saving);

    this.updateSparks(dt);

    // Camera, with a small shake on big hits.
    this.shake = Math.max(0, this.shake - dt * 0.12);
    const sx = this.shake ? (Math.random() - 0.5) * this.shake * 4 : 0;
    const sz = this.shake ? (Math.random() - 0.5) * this.shake * 4 : 0;
    this.camera.position.set(this.baseCam.x + sx, this.baseCam.y, this.baseCam.z + sz);
    this.camera.lookAt(this.lookAt);
    this.composer.render(dt);
  }

  private baseCam = new THREE.Vector3(0, 12.4, 6.6);
  private lookAt = new THREE.Vector3(0, 0, 0.35);

  private resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w === 0 || h === 0 || (w === this.size.w && h === this.size.h)) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w, h);
    this.camera.aspect = w / h;
    // Keep the whole table in view: back the camera off on narrow screens.
    const narrow = Math.max(0, 0.75 - this.camera.aspect);
    this.baseCam.set(0, 12.4 + narrow * 9, 6.6 + narrow * 5);
    this.camera.updateProjectionMatrix();
  }

  private updateSparks(dt: number) {
    const attr = this.sparks.geometry.getAttribute("position") as THREE.BufferAttribute;
    this.sparkData = this.sparkData.filter((s) => (s.t -= dt) > 0).slice(-240);
    this.sparkData.forEach((s, i) => {
      s.vy -= 9 * dt;
      s.x += s.vx * dt;
      s.y = Math.max(0.02, s.y + s.vy * dt);
      s.z += s.vz * dt;
      attr.setXYZ(i, s.x, s.y, s.z);
    });
    attr.needsUpdate = true;
    this.sparks.geometry.setDrawRange(0, this.sparkData.length);
  }
}
