import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { MISSION_TIERS, flipperTip, type Engine, type MissionKind } from "./engine";
import {
  ARC, BALL_R, BELLS, DROPS, DROP_ANGLE, FLIPPER_LEN, GATE, LANES, LANE_REST_Y, LANE_X, POSTS, RAMP, RAMP_ENTRANCE, SAUCER, SLINGS, TABLE_H, TABLE_W, WALLS,
  type Seg,
} from "./table";

/**
 * The table in 3D, styled like a mid-90s pre-rendered desktop pinball: saturated colours,
 * hard glossy highlights (Phong shading rather than physically based), and a playfield
 * packed with lamps.
 *
 * Table units (600 by 1000, y down the table) map to world units: x right, z toward the
 * player, y up.
 */
const S = 1 / 100;
const wx = (x: number) => (x - TABLE_W / 2) * S;
const wz = (y: number) => (y - TABLE_H / 2) * S;

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const RING_CENTER = { x: 275, y: 610 };

function materials() {
  const phong = (color: number, shininess = 60, specular = 0x555555) => new THREE.MeshPhongMaterial({ color, shininess, specular });
  return {
    wall: phong(0x9298ab, 30, 0x777777),
    wallDark: phong(0x3d4152, 20, 0x333333),
    wood: phong(0x3a2212, 35, 0x4a3020),
    bellBronze: phong(0xc98a2a, 50, 0x8a6a40),
    steel: phong(0x7c8190, 60, 0x666666),
    wire: phong(0xa9afbd, 90, 0x888888),
    rail: phong(0xb8142c, 90, 0xffb0b0),
    gold: phong(0xf2b23a, 120, 0xffffff),
    chrome: phong(0xd8dde8, 160, 0xffffff),
    white: phong(0xf4f4f4, 70, 0x999999),
    flipper: phong(0xb9b6c4, 25, 0x2a2a2a),
    red: phong(0xd0182c, 50, 0x996666),
    rubber: phong(0x101010, 8, 0x222222),
    yellow: phong(0xffd23a, 80, 0xffffff),
    purple: phong(0x7b3fd0, 90, 0xd0b0ff),
    hole: new THREE.MeshBasicMaterial({ color: 0x000000 }),
  };
}

type Lamp = { mesh: THREE.Mesh; mat: THREE.MeshPhongMaterial; base: THREE.Color };

export class Renderer3D {
  reducedMotion = false;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 0.7, 0.1, 100);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private m = materials();
  private ballMeshes: THREE.Mesh[] = [];
  private ballShadows: THREE.Mesh[] = [];
  private flipperGroups: THREE.Group[] = [];
  private bellGroups: THREE.Group[] = [];
  private bellRings: Lamp[] = [];
  private bellCaps: Lamp[] = [];
  private slingLamps: Lamp[] = [];
  private dropMeshes: THREE.Mesh[] = [];
  private candles: Lamp[] = [];
  private laneLamps: Lamp[] = [];
  private multLamps: Lamp[] = [];
  private outerRing: Lamp[] = [];
  private innerRing: Lamp[] = [];
  private ringCore!: Lamp;
  private rankLamps: Lamp[] = [];
  private leftColumn: Lamp[] = [];
  private rightColumn: Lamp[] = [];
  private bellArrows: Lamp[] = [];
  private chapelArrow!: Lamp;
  private orbitArrow!: Lamp;
  private inlaneArrows: Lamp[] = [];
  private outlaneLamps: Lamp[] = [];
  private againLamp!: Lamp;
  private extraLamp!: Lamp;
  private chapelGlow!: Lamp;
  private dropFaces: THREE.MeshPhongMaterial[] = [];
  private allLamps: Lamp[] = [];
  private tmp = new THREE.Vector3();
  private slingFaces: { mesh: THREE.Object3D; rest: THREE.Vector3; out: THREE.Vector3 }[] = [];
  private chapelLevelLamps: Lamp[] = [];
  private plunger!: THREE.Group;
  private sparks: THREE.Points;
  private sparkData: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number }[] = [];
  private shake = 0;
  private time = 0;
  private size = { w: 0, h: 0 };
  private baseCam = new THREE.Vector3(0, 9.6, 7.7);
  private lookAt = new THREE.Vector3(0, 0, 0.55);

  constructor(private canvas: HTMLCanvasElement) {
    const mobile = matchMedia("(pointer: coarse)").matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // No filmic tone mapping: the era's look is punchy, saturated and slightly clipped.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color(0x000000);

    this.lights();
    this.buildPlayfield();
    this.buildCabinet();
    this.buildWalls();
    this.buildRamp();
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
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.3, 0.86);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  dispose() {
    this.composer.dispose();
    this.renderer.dispose();
  }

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
    this.scene.add(new THREE.AmbientLight(0x9aa4ff, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(-3, 9, 4);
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
    const rim = new THREE.DirectionalLight(0xff9ad8, 0.9);
    rim.position.set(4, 3, -6);
    this.scene.add(rim);
  }

  /** The painted playfield: a stormy night sky over the belfry, with ramps and arrows painted on. */
  private buildPlayfield() {
    const px = 2;
    const c = document.createElement("canvas");
    c.width = TABLE_W * px;
    c.height = TABLE_H * px;
    const ctx = c.getContext("2d")!;
    ctx.scale(px, px);
    const g = ctx.createLinearGradient(0, 0, 0, TABLE_H);
    g.addColorStop(0, "#0a0f4a");
    g.addColorStop(0.5, "#141a6e");
    g.addColorStop(1, "#0b0d3a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, TABLE_W, TABLE_H);
    // Lightning cracks across the sky.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    ctx.lineCap = "round";
    for (let i = 0; i < 26; i++) {
      let x = rnd() * TABLE_W;
      let y = rnd() * TABLE_H;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 9; k++) {
        x += (rnd() - 0.5) * 70;
        y += (rnd() - 0.5) * 70;
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "#4a7bff";
      ctx.globalAlpha = 0.18;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = "#9bc0ff";
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = rnd() < 0.8 ? "#cfd8ff" : "#ffe28a";
      ctx.globalAlpha = 0.4 + rnd() * 0.6;
      const r = rnd() < 0.9 ? 0.8 : 1.8;
      ctx.beginPath();
      ctx.arc(rnd() * TABLE_W, rnd() * TABLE_H, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // The left orbit lane, painted where the ball really runs.
    this.paintRamp(ctx, [[62, 640], [60, 520], [62, 400], [80, 300], [120, 220]], 30);
    // An apron in front of the ramp mouth.
    ctx.fillStyle = "#5a2bb0";
    ctx.strokeStyle = "#ffd23a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(97, 612);
    ctx.lineTo(143, 612);
    ctx.lineTo(150, 660);
    ctx.lineTo(90, 660);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Central ring target: a blue glow under the lamps.
    const ring = ctx.createRadialGradient(RING_CENTER.x, RING_CENTER.y, 4, RING_CENTER.x, RING_CENTER.y, 120);
    ring.addColorStop(0, "#9ef0ff");
    ring.addColorStop(0.2, "#29a8ff");
    ring.addColorStop(0.55, "#1a2c9e");
    ring.addColorStop(1, "#1a2c9e00");
    ctx.fillStyle = ring;
    ctx.beginPath();
    ctx.arc(RING_CENTER.x, RING_CENTER.y, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffcf3a";
    ctx.lineWidth = 3;
    for (const r of [80, 112]) {
      ctx.beginPath();
      ctx.arc(RING_CENTER.x, RING_CENTER.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Painted red arrows pointing at the shots.
    const arrow = (x: number, y: number, rot: number, color: string, scale = 1) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(scale, scale);
      ctx.fillStyle = color;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.lineTo(16, 4);
      ctx.lineTo(6, 4);
      ctx.lineTo(6, 22);
      ctx.lineTo(-6, 22);
      ctx.lineTo(-6, 4);
      ctx.lineTo(-16, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    arrow(190, 395, -0.5, "#e02a3a", 1.2);
    arrow(360, 395, 0.5, "#e02a3a", 1.2);
    arrow(275, 515, 0, "#ff8a1a", 0.9);
    // Logo and labels.
    ctx.textAlign = "center";
    ctx.font = `900 italic 40px ${FONT}`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#2a0a4a";
    ctx.strokeText("PINBALL", 278, 772);
    const logo = ctx.createLinearGradient(0, 740, 0, 775);
    logo.addColorStop(0, "#fff2b0");
    logo.addColorStop(1, "#ff9f1a");
    ctx.fillStyle = logo;
    ctx.fillText("PINBALL", 278, 772);
    ctx.font = `800 13px ${FONT}`;
    LANES.forEach((l) => {
      ctx.fillStyle = "#ffe066";
      ctx.fillText(l.letter, l.x, 208);
    });
    ctx.font = `800 9px ${FONT}`;
    ctx.fillStyle = "#ffffff";
    for (let m = 2; m <= 5; m++) ctx.fillText(`${m}×`, 215 + (m - 2) * 40, 814);
    ctx.fillText("RANK", 275, 856);
    ctx.fillText("EXTRA BALL", SAUCER.x - 32, 606);
    ctx.fillText("SHOOT AGAIN", 275, 992);
    ctx.save();
    ctx.translate(545, 760);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#ffe066";
    ctx.fillText("PULL TO LAUNCH", 0, 3);
    ctx.restore();
    // Shooter lane.
    ctx.fillStyle = "#0a0a20";
    ctx.fillRect(520, 340, 50, 700);
    // Outside the arc is cabinet.
    ctx.fillStyle = "#05060f";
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
      new THREE.MeshPhongMaterial({ map: tex, shininess: 50, specular: 0x333355 }),
    );
    field.rotation.x = -Math.PI / 2;
    field.receiveShadow = true;
    this.scene.add(field);
  }

  private paintRamp(ctx: CanvasRenderingContext2D, pts: number[][], w: number) {
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last[0], last[1]);
    };
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    path();
    ctx.strokeStyle = "#ffd23a";
    ctx.lineWidth = w + 8;
    ctx.stroke();
    path();
    ctx.strokeStyle = "#7b3fd0";
    ctx.lineWidth = w;
    ctx.stroke();
    path();
    ctx.strokeStyle = "#b48cff";
    ctx.lineWidth = w * 0.35;
    ctx.globalAlpha = 0.6;
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Chevrons pointing up the ramp.
    ctx.fillStyle = "#ffe9ff";
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const a = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2;
      ctx.save();
      ctx.translate((x0 + x1) / 2, (y0 + y1) / 2);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-10, 6);
      ctx.lineTo(0, -6);
      ctx.lineTo(10, 6);
      ctx.lineTo(6, 8);
      ctx.lineTo(0, 0);
      ctx.lineTo(-6, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  /** A dark wooden cabinet with chrome side rails around the playfield. */
  private buildCabinet() {
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      return mesh;
    };
    const len = TABLE_H * S + 0.5;
    add(0.3, 0.5, len, wx(-15), 0.2, 0.05, this.m.wood);
    add(0.3, 0.5, len, wx(615), 0.2, 0.05, this.m.wood);
    add(0.34, 0.04, len, wx(-15), 0.47, 0.05, this.m.steel);
    add(0.34, 0.04, len, wx(615), 0.47, 0.05, this.m.steel);
    add(TABLE_W * S + 0.6, 0.7, 0.3, 0, 0.3, wz(-15), this.m.wood);
    add(TABLE_W * S + 0.64, 0.04, 0.34, 0, 0.67, wz(-15), this.m.steel);
    this.buildApron();
  }

  /**
   * The apron: solid plastic that fills the bottom corners, under the inlane guides and
   * around the flippers, and hides the outlanes and the drain like a real cabinet.
   */
  private buildApron() {
    const left: [number, number][] = [
      [75, 832], [176, 889], [168, 925], [245, 975], [245, 1000], [305, 1000], [305, 1060], [30, 1060], [30, 905], [75, 905],
    ];
    const right = left.map(([x, y]) => [550 - x, y] as [number, number]).reverse();
    const mat = new THREE.MeshPhongMaterial({ color: 0x1b1036, shininess: 40, specular: 0x444466 });
    const trim = new THREE.MeshPhongMaterial({ color: 0xffd23a, shininess: 80 });
    const edges = [left.slice(0, 5), left.slice(0, 5).map(([x, y]) => [550 - x, y] as [number, number])];
    [left, right].forEach((poly, k) => {
      const shape = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(wx(x), -wz(y))));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.26, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1 });
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = mesh.receiveShadow = true;
      this.scene.add(mesh);
      // A yellow edge along the top, facing the flippers.
      const edge = edges[k].map(([x, y]) => new THREE.Vector3(wx(x), 0.27, wz(y)));
      this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, false, "catmullrom", 0), 60, 0.012, 6), trim));
    });
  }

  /** Red lacquered rails with gold caps for every wall. */
  private buildWalls() {
    // The shooter lane wall stops above the apron, leaving the opening the trough serves balls through.
    const shown = WALLS.map((w) => (w.a.x === 520 && w.b.x === 520 && w.a.y === 1040 ? { ...w, a: { x: 520, y: 930 } } : w));
    const segs: Seg[] = [...shown, ...RAMP_ENTRANCE, GATE];
    const box = new THREE.BoxGeometry(1, 1, 1);
    const body = new THREE.InstancedMesh(box, this.m.rail, segs.length);
    const cap = new THREE.InstancedMesh(box, this.m.gold, segs.length);
    body.castShadow = cap.castShadow = true;
    body.receiveShadow = true;
    const mtx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    segs.forEach((s, i) => {
      const dx = s.b.x - s.a.x;
      const dy = s.b.y - s.a.y;
      const len = Math.hypot(dx, dy) * S;
      const h = s === GATE ? 0.05 : 0.24;
      q.setFromAxisAngle(up, -Math.atan2(dy, dx));
      const pos = new THREE.Vector3(wx((s.a.x + s.b.x) / 2), h / 2, wz((s.a.y + s.b.y) / 2));
      mtx.compose(pos, q, new THREE.Vector3(len + 0.05, h, 0.07));
      body.setMatrixAt(i, mtx);
      mtx.compose(new THREE.Vector3(pos.x, h + 0.015, pos.z), q, new THREE.Vector3(len + 0.06, 0.03, 0.1));
      cap.setMatrixAt(i, mtx);
    });
    this.scene.add(body, cap);
  }

  /**
   * The Stair: a purple plastic ramp rising from its mouth, then a chrome wire track on posts
   * that climbs over the table and drops into the right inlane. The ball rides exactly this path.
   */
  private buildRamp() {
    const pts = RAMP.path.map(([x, y, h]) => new THREE.Vector3(wx(x), h * S, wz(y)));
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    const plasticT = RAMP.plasticEnd / (pts.length - 1);
    const sideAt = (t: number) => {
      const tan = curve.getTangent(t);
      return new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    };

    // Plastic: a floor and two side walls, as strips along the first part of the track.
    const n = 24;
    const half = 0.25;
    const wallH = 0.2;
    const floor: number[] = [];
    const walls: number[] = [];
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * plasticT;
      const p = curve.getPoint(t);
      const side = sideAt(t);
      const l = p.clone().addScaledVector(side, -half);
      const r = p.clone().addScaledVector(side, half);
      floor.push(l.x, l.y + 0.005, l.z, r.x, r.y + 0.005, r.z);
      walls.push(l.x, l.y, l.z, l.x, l.y + wallH, l.z, r.x, r.y, r.z, r.x, r.y + wallH, r.z);
    }
    const strip = (pos: number[], stride: number, pairs: [number, number][]) => {
      const idx: number[] = [];
      for (let i = 0; i < n; i++)
        for (const [a, b] of pairs) {
          const i0 = i * stride + a;
          const i1 = i * stride + b;
          const j0 = (i + 1) * stride + a;
          const j1 = (i + 1) * stride + b;
          idx.push(i0, i1, j0, i1, j1, j0);
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return geo;
    };
    const plastic = new THREE.MeshPhongMaterial({
      color: 0x8a4dff, emissive: 0x2a0a66, transparent: true, opacity: 0.72, shininess: 140, specular: 0xffffff, side: THREE.DoubleSide,
    });
    const floorMesh = new THREE.Mesh(strip(floor, 2, [[0, 1]]), plastic);
    floorMesh.receiveShadow = true;
    const wallMesh = new THREE.Mesh(strip(walls, 4, [[0, 1], [2, 3]]), plastic);
    this.scene.add(floorMesh, wallMesh);
    // Yellow lips along the top of both plastic walls.
    for (const s of [-1, 1]) {
      const lip: THREE.Vector3[] = [];
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * plasticT;
        lip.push(curve.getPoint(t).addScaledVector(sideAt(t), s * half).add(new THREE.Vector3(0, wallH, 0)));
      }
      this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lip), 40, 0.018, 6), this.m.yellow));
    }

    // Wire: two lower rails the ball rolls on and two guard rails above them.
    const wire = (offset: number, lift: number) => {
      const line: THREE.Vector3[] = [];
      const m = 120;
      for (let i = 0; i <= m; i++) {
        const t = plasticT + (i / m) * (1 - plasticT);
        line.push(curve.getPoint(t).addScaledVector(sideAt(t), offset).add(new THREE.Vector3(0, lift, 0)));
      }
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 200, 0.014, 6), this.m.wire);
      tube.castShadow = true;
      this.scene.add(tube);
    };
    wire(-0.07, 0.03);
    wire(0.07, 0.03);
    wire(-0.13, 0.17);
    wire(0.13, 0.17);
    // Chrome posts holding the wire up, with a small cross-bar under the rails.
    const postGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 6);
    const barGeo = new THREE.BoxGeometry(0.3, 0.015, 0.015);
    for (let i = RAMP.plasticEnd + 1; i < RAMP.path.length - 1; i++) {
      const t = i / (RAMP.path.length - 1);
      const p = curve.getPoint(t);
      for (const s of [-1, 1]) {
        const at = p.clone().addScaledVector(sideAt(t), s * 0.13);
        const post = new THREE.Mesh(postGeo, this.m.wire);
        post.scale.y = p.y + 0.17;
        post.position.set(at.x, (p.y + 0.17) / 2, at.z);
        this.scene.add(post);
      }
      const bar = new THREE.Mesh(barGeo, this.m.wire);
      bar.position.set(p.x, p.y + 0.02, p.z);
      bar.rotation.y = -Math.atan2(sideAt(t).z, sideAt(t).x);
      this.scene.add(bar);
    }
  }

  /** Pop bumpers: a red base, a white body with a lit ring, and a coloured dome cap. */
  private buildBells() {
    const skirt = new THREE.CylinderGeometry(0.28, 0.31, 0.06, 32);
    const ring = new THREE.TorusGeometry(0.29, 0.028, 10, 40);
    const body = new THREE.CylinderGeometry(0.2, 0.22, 0.2, 32);
    const band = new THREE.CylinderGeometry(0.205, 0.205, 0.05, 32);
    const domeGeo = new THREE.SphereGeometry(0.24, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2.6);
    const colors = ["#ff3a3a", "#3ab4ff", "#ffd23a"];
    BELLS.forEach((b, i) => {
      const base = new THREE.Mesh(skirt, this.m.red);
      base.position.set(wx(b.x), 0.03, wz(b.y));
      base.receiveShadow = true;
      const lamp = this.lamp(ring, "#ffe14a");
      lamp.mesh.rotation.x = Math.PI / 2;
      lamp.mesh.position.set(wx(b.x), 0.08, wz(b.y));
      this.bellRings.push(lamp);
      const group = new THREE.Group();
      group.position.set(wx(b.x), 0.06, wz(b.y));
      const trunk = new THREE.Mesh(body, this.m.white);
      trunk.position.y = 0.1;
      trunk.castShadow = true;
      const stripe = new THREE.Mesh(band, new THREE.MeshPhongMaterial({ color: colors[i], shininess: 60 }));
      stripe.position.y = 0.12;
      group.add(trunk, stripe);
      const cap = this.lamp(domeGeo, colors[i]);
      cap.mat.color.set(colors[i]).multiplyScalar(0.7);
      cap.mat.transparent = true;
      cap.mat.opacity = 0.92;
      cap.mesh.position.y = 0.18;
      cap.mesh.scale.y = 0.75;
      cap.mesh.castShadow = true;
      group.add(cap.mesh);
      this.bellCaps.push(cap);
      this.scene.add(base, lamp.mesh, group);
      this.bellGroups.push(group);
    });
  }

  private buildSlings() {
    const backs = [
      [{ x: 112, y: 735 }, { x: 112, y: 812 }, { x: 162, y: 846 }],
      [{ x: 438, y: 735 }, { x: 438, y: 812 }, { x: 388, y: 846 }],
    ];
    backs.forEach((pts, i) => {
      const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(wx(p.x), -wz(p.y))));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshPhongMaterial({ color: 0xd0182c, shininess: 80, specular: 0xffffff, emissive: 0xffe14a, emissiveIntensity: 0 });
      const lamp: Lamp = { mesh: new THREE.Mesh(geo, mat), mat, base: new THREE.Color(0xffe14a) };
      lamp.mesh.castShadow = true;
      this.scene.add(lamp.mesh);
      this.slingLamps.push(lamp);
      // White outline on every edge, thick rubber on the kicker face.
      for (let k = 0; k < 3; k++) {
        const a = pts[k];
        const b = pts[(k + 1) % 3];
        const bar = this.bar({ a, b, e: 0 }, this.m.white, k === 2 ? 0.16 : 0.2, k === 2 ? 0.06 : 0.025);
        this.scene.add(bar);
        if (k === 2) {
          // The kicker face: it jumps out toward the middle of the table when the sling fires.
          const nx = i === 0 ? 1 : -1;
          this.slingFaces.push({ mesh: bar, rest: bar.position.clone(), out: new THREE.Vector3(nx * 0.9, 0, -0.42).normalize() });
        }
      }
      void SLINGS;
    });
  }

  private bar(s: Seg, mat: THREE.Material, h: number, t: number) {
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(dx, dy) * S, h, t), mat);
    mesh.position.set(wx((s.a.x + s.b.x) / 2), h / 2 + 0.01, wz((s.a.y + s.b.y) / 2));
    mesh.rotation.y = -Math.atan2(dy, dx);
    mesh.castShadow = true;
    return mesh;
  }

  private buildPosts() {
    const postGeo = new THREE.CylinderGeometry(0.035, 0.04, 0.3, 14);
    const rubber = new THREE.TorusGeometry(0.06, 0.024, 8, 20);
    const spots = [...POSTS, { x: 112, y: 735 }, { x: 438, y: 735 }];
    for (const p of spots) {
      const post = new THREE.Mesh(postGeo, this.m.chrome);
      post.position.set(wx(p.x), 0.15, wz(p.y));
      post.castShadow = true;
      const ring = new THREE.Mesh(rubber, this.m.rubber);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(wx(p.x), 0.1, wz(p.y));
      this.scene.add(post, ring);
    }
    const capGeo = new THREE.SphereGeometry(0.045, 12, 8);
    for (const x of [155, 215, 275, 335, 395]) {
      const cap = new THREE.Mesh(capGeo, this.m.yellow);
      cap.position.set(wx(x), 0.3, wz(172));
      this.scene.add(cap);
    }
  }

  /** Drop targets: yellow, with a red target face. */
  private buildDrops() {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 96;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffd23a";
    ctx.fillRect(0, 0, 64, 96);
    // A simple target face: red ring on yellow, with a white edge stripe.
    ctx.fillStyle = "#e0182c";
    ctx.beginPath();
    ctx.arc(32, 48, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd23a";
    ctx.beginPath();
    ctx.arc(32, 48, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e0182c";
    ctx.beginPath();
    ctx.arc(32, 48, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 64, 6);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.BoxGeometry(0.38, 0.3, 0.07);
    const y = this.m.yellow;
    for (const d of DROPS) {
      const face = new THREE.MeshPhongMaterial({ map: tex, shininess: 60, emissive: 0xffe080, emissiveIntensity: 0 });
      this.dropFaces.push(face);
      const mesh = new THREE.Mesh(geo, [y, y, y, y, face, y]);
      mesh.position.set(wx(d.x), 0.15, wz(d.y) - 0.02);
      mesh.rotation.y = -DROP_ANGLE;
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.dropMeshes.push(mesh);
    }
  }

  /** The chapel: a dark saucer with a gold rim and a glowing arched door on the wall. */
  private buildChapel() {
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.17, 32), this.m.hole);
    hole.rotation.x = -Math.PI / 2;
    hole.position.set(wx(SAUCER.x), 0.004, wz(SAUCER.y));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 10, 36), this.m.gold);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(wx(SAUCER.x), 0.02, wz(SAUCER.y));
    this.scene.add(hole, rim);
    const arch = (w: number, h: number) => {
      const s = new THREE.Shape();
      s.moveTo(-w, 0);
      s.lineTo(-w, h);
      s.absarc(0, h, w, Math.PI, 0, true);
      s.lineTo(w, 0);
      s.closePath();
      return s;
    };
    const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(arch(0.17, 0.25), { depth: 0.04, bevelEnabled: false }), this.m.purple);
    frame.rotation.y = -Math.PI / 2;
    frame.position.set(wx(517), 0, wz(SAUCER.y));
    frame.castShadow = true;
    const mat = new THREE.MeshPhongMaterial({ color: 0x1a0d04, emissive: 0xffa040, emissiveIntensity: 0.2, side: THREE.DoubleSide });
    this.chapelGlow = { mesh: new THREE.Mesh(new THREE.ShapeGeometry(arch(0.11, 0.24)), mat), mat, base: new THREE.Color(0xffa040) };
    this.chapelGlow.mesh.rotation.y = -Math.PI / 2;
    this.chapelGlow.mesh.position.set(wx(515), 0.005, wz(SAUCER.y));
    this.scene.add(frame, this.chapelGlow.mesh);
  }

  private lamp(geo: THREE.BufferGeometry, color: string): Lamp {
    const base = new THREE.Color(color);
    const mat = new THREE.MeshPhongMaterial({
      color: base.clone().multiplyScalar(0.3),
      emissive: base,
      emissiveIntensity: 0.1,
      shininess: 120,
      specular: 0xffffff,
    });
    const l = { mesh: new THREE.Mesh(geo, mat), mat, base };
    this.allLamps.push(l);
    return l;
  }

  /** A domed insert set into the playfield, with a chrome bezel. */
  private insert(geo: THREE.BufferGeometry, color: string, x: number, y: number, rot = 0): Lamp {
    const l = this.lamp(geo, color);
    l.mesh.rotation.set(-Math.PI / 2, 0, rot);
    l.mesh.position.set(wx(x), 0.006, wz(y));
    this.scene.add(l.mesh);
    return l;
  }

  private round(r: number) {
    return new THREE.CircleGeometry(r, 20);
  }

  private buildLamps() {
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.16);
    arrowShape.lineTo(0.1, -0.06);
    arrowShape.lineTo(0, -0.01);
    arrowShape.lineTo(-0.1, -0.06);
    arrowShape.closePath();
    const arrow = new THREE.ShapeGeometry(arrowShape);
    const smallArrow = arrow.clone().scale(0.6, 0.6, 1);
    const diamond = new THREE.CircleGeometry(0.06, 4);
    const big = this.round(0.075);
    const mid = this.round(0.055);
    const small = this.round(0.04);

    // Bonus multiplier lamps.
    for (let m = 0; m < 4; m++) this.multLamps.push(this.insert(big, "#ffb21a", 215 + m * 40, 796));
    // The central ring: an inner ring that chases and an outer ring that fills with mission progress.
    const ringColors = ["#ff3a3a", "#ffe14a", "#3aff7a", "#3ab4ff"];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      this.innerRing.push(this.insert(mid, "#ff8a1a", RING_CENTER.x + Math.cos(a) * 58, RING_CENTER.y + Math.sin(a) * 58));
    }
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 - Math.PI / 2;
      this.outerRing.push(this.insert(mid, ringColors[i % 4], RING_CENTER.x + Math.cos(a) * 96, RING_CENTER.y + Math.sin(a) * 96));
    }
    this.ringCore = this.insert(this.round(0.22), "#5ad8ff", RING_CENTER.x, RING_CENTER.y);
    for (let i = 0; i < 8; i++) this.rankLamps.push(this.insert(diamond, "#9fd2ff", 205 + i * 20, 838));
    // Mission select lamps beside the gargoyles, and the chapel level lamps under the saucer.
    for (let i = 0; i < 4; i++) this.chapelLevelLamps.push(this.insert(small, "#ff8a1a", 425 + i * 18, 628));
    // Lamp columns down both sides of the ring.
    for (let i = 0; i < 6; i++) {
      this.leftColumn.push(this.insert(small, i % 2 ? "#ffe14a" : "#ff3a3a", 150, 560 + i * 26));
      this.rightColumn.push(this.insert(small, i % 2 ? "#ffe14a" : "#3aff7a", 400, 560 + i * 26));
    }
    // A chase row under the logo.
    // Arrows under each bell, and at every shot.
    BELLS.forEach((b) => this.bellArrows.push(this.insert(smallArrow, "#ffe14a", b.x, b.y + 50)));
    this.chapelArrow = this.insert(arrow, "#ffb21a", 425, 572, -0.75);
    this.orbitArrow = this.insert(arrow, "#3ab4ff", 125, 345, 0.6);
    this.inlaneArrows = [this.insert(arrow, "#3aff7a", 97, 790, Math.PI), this.insert(arrow, "#3aff7a", 453, 790, Math.PI)];
    this.outlaneLamps = [this.insert(mid, "#ff3a3a", 52, 800), this.insert(mid, "#ff3a3a", 498, 800)];
    this.againLamp = this.insert(this.round(0.08), "#ff3a3a", 275, 960);
    this.extraLamp = this.insert(this.round(0.075), "#3aff7a", SAUCER.x - 32, 588);
    // Lane lamps and candles over the top lanes.
    for (const lane of LANES) this.laneLamps.push(this.insert(mid, "#ff3a3a", lane.x, 182));
    const candleGeo = new THREE.CylinderGeometry(0.035, 0.04, 0.14, 12);
    const flameGeo = new THREE.ConeGeometry(0.03, 0.09, 10);
    for (const lane of LANES) {
      const candle = new THREE.Mesh(candleGeo, this.m.white);
      candle.position.set(wx(lane.x), 0.07, wz(100));
      candle.castShadow = true;
      const flame = this.lamp(flameGeo, "#ffb21a");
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
    for (let f = 0; f < 2; f++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(geo, [this.m.flipper, this.m.red]);
      body.castShadow = true;
      g.add(body);
      const cap = new THREE.Mesh(pin, this.m.chrome);
      cap.position.y = 0.1;
      g.add(cap);
      this.scene.add(g);
      this.flipperGroups.push(g);
    }
  }

  private buildPlunger() {
    this.plunger = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 12), this.m.chrome);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(0, 0.1, 0.3);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 20), this.m.red);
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
    const mat = new THREE.PointsMaterial({ color: 0xffe68a, size: 0.05, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    return pts;
  }

  private ensureBalls(n: number) {
    const geo = new THREE.SphereGeometry(BALL_R * S, 32, 20);
    const blob = this.blobTexture();
    // A chrome ball: a tiny reflection map painted with a bright sky and dark floor.
    const ballMat = new THREE.MeshPhongMaterial({ color: 0xc9ced8, shininess: 200, specular: 0xffffff, envMap: this.ballEnv(), reflectivity: 0.6 });
    while (this.ballMeshes.length < n) {
      const mesh = new THREE.Mesh(geo, ballMat);
      mesh.castShadow = true;
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(0.34, 0.34),
        new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.6 }),
      );
      shadow.rotation.x = -Math.PI / 2;
      this.scene.add(mesh, shadow);
      this.ballMeshes.push(mesh);
      this.ballShadows.push(shadow);
    }
  }

  private envCache: THREE.Texture | null = null;
  private ballEnv() {
    if (this.envCache) return this.envCache;
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 64;
    const ctx = c.getContext("2d")!;
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.45, "#8fa0ff");
    g.addColorStop(0.55, "#20244a");
    g.addColorStop(1, "#05060f");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    this.envCache = tex;
    return tex;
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
    l.mat.emissiveIntensity = 0.12 + v * 2.2;
  }

  private blink(rate = 3) {
    if (this.reducedMotion) return true;
    return Math.floor(this.time * rate) % 2 === 0;
  }

  /** A moving chase: true for lamps near the head. */
  private chase(i: number, n: number, rate: number, width = 2) {
    if (this.reducedMotion) return i % 3 === 0;
    const head = Math.floor(this.time * rate) % n;
    return (i - head + n) % n < width;
  }

  draw(g: Engine, dt: number) {
    this.time += dt;
    this.resize();

    this.ensureBalls(g.balls.length);
    this.ballMeshes.forEach((mesh, i) => {
      const b = g.balls[i];
      const shadow = this.ballShadows[i];
      mesh.visible = shadow.visible = !!b;
      if (!b) return;
      mesh.position.set(wx(b.x), (BALL_R + b.z) * S, wz(b.y));
      shadow.position.set(wx(b.x) + 0.04 + b.z * S * 0.3, 0.008, wz(b.y) - 0.04);
      (shadow.material as THREE.MeshBasicMaterial).opacity = b.z > 0 ? 0.25 : 0.6;
    });

    g.flippers.forEach((f, i) => {
      const grp = this.flipperGroups[i];
      const tip = flipperTip(f);
      grp.position.set(wx(f.x), 0, wz(f.y));
      grp.rotation.y = -Math.atan2(tip.y - f.y, tip.x - f.x);
    });

    this.bellGroups.forEach((grp, i) => {
      const k = g.bellFlash[i] / 0.22;
      // The ring yanks down when the bumper fires.
      grp.position.y = this.reducedMotion ? 0.06 : 0.06 - Math.sin(k * Math.PI) * 0.04;
      this.set(this.bellRings[i], k > 0 ? 1 : 0.2);
      this.set(this.bellCaps[i], k > 0 ? 1 : 0.25);
    });
    this.slingLamps.forEach((l, i) => this.set(l, g.slingFlash[i] > 0 ? 1 : 0));
    this.slingFaces.forEach((f, i) => {
      const k = this.reducedMotion ? 0 : Math.sin((g.slingFlash[i] / 0.15) * Math.PI) * 0.07;
      f.mesh.position.copy(f.rest).addScaledVector(f.out, k);
    });

    this.dropMeshes.forEach((mesh, i) => {
      const target = g.drops[i] ? -0.17 : 0.15;
      mesh.position.y += (target - mesh.position.y) * Math.min(1, dt * 18);
    });

    this.plunger.position.set(wx(LANE_X), 0, wz(LANE_REST_Y + BALL_R + 6 + g.plunge * 26));

    const playing = g.phase === "play";
    const mission = g.mission;
    const kind: MissionKind | null = mission ? MISSION_TIERS[mission.tier][mission.i].kind : null;
    const skill = playing && (g.skillLive || (g.ballWaiting && g.balls.length === 1));
    LANES.forEach((_, i) => {
      this.set(this.candles[i], g.lanes[i] ? (this.reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(this.time * 20 + i)) : 0);
      this.set(this.laneLamps[i], skill && i === g.skillLane ? this.blink(8) : g.lanes[i] || (kind === "lanes" && this.blink(2)));
    });
    // The gargoyles glow to show the mission they pick: steady when picked, chasing while you choose.
    this.dropFaces.forEach((mat, i) => {
      const k = mission ? (kind === "gargoyles" && this.blink(3) ? 0.5 : 0) : g.selected === i ? 0.9 : g.selected === null && playing && this.chase(i, 3, 2, 1) ? 0.45 : 0;
      mat.emissiveIntensity = k;
    });
    this.chapelLevelLamps.forEach((l, i) => this.set(l, g.chapelLevel > i ? 1 : g.chapelLevel === i && g.chapelT > 0 && this.blink(3) ? 0.6 : 0.05));
    this.multLamps.forEach((l, i) => this.set(l, g.mult >= i + 2));
    this.rankLamps.forEach((l, i) => this.set(l, g.rank > i));
    if (mission) {
      const lit = Math.round((mission.progress / MISSION_TIERS[mission.tier][mission.i].goal) * 20);
      this.outerRing.forEach((l, i) => this.set(l, i < lit ? 1 : i === lit && this.blink(4) ? 0.6 : 0.05));
      this.set(this.ringCore, this.reducedMotion ? 0.8 : 0.6 + 0.4 * Math.sin(this.time * 4));
    } else {
      this.outerRing.forEach((l, i) => this.set(l, this.chase(i, 20, 14, 4) ? 0.9 : 0.08));
      this.set(this.ringCore, 0.35);
    }
    this.innerRing.forEach((l, i) => this.set(l, this.chase(11 - i, 12, 9, 3) ? 0.9 : 0.1));
    this.leftColumn.forEach((l, i) => this.set(l, g.jackpotLit ? this.blink(6) : this.chase(5 - i, 6, 5, 2) ? 0.7 : 0.08));
    this.rightColumn.forEach((l, i) => this.set(l, g.jackpotLit ? !this.blink(6) : this.chase(5 - i, 6, 5, 2) ? 0.7 : 0.08));
    this.bellArrows.forEach((l, i) => this.set(l, g.bellFlash[i] > 0 || (kind === "bells" && this.blink(3))));
    const chapelColor = g.jackpotLit ? "#ffb21a" : g.extraBallLit ? "#3aff7a" : "#3ab4ff";
    this.set(this.chapelArrow, playing && (g.jackpotLit || g.extraBallLit || g.selected !== null || kind === "chapel") && this.blink(), chapelColor);
    this.set(this.chapelGlow, g.jackpotLit || g.saucerFlash > 0 ? 1 : 0.15);
    this.set(this.extraLamp, g.extraBallLit && this.blink(2));
    this.set(this.orbitArrow, playing && kind === "orbits" && this.blink());
    const saving = g.ballSave > 0 && !g.ballWaiting;
    this.inlaneArrows.forEach((l) => this.set(l, saving && (g.ballSave > 2 || this.blink(6))));
    this.outlaneLamps.forEach((l) => this.set(l, saving));
    this.set(this.againLamp, g.extraBalls > 0 || saving);

    // Attract mode: with no game running, waves of light sweep up the table.
    if (!playing) {
      for (const l of this.allLamps) {
        const z = l.mesh.getWorldPosition(this.tmp).z;
        const x = this.tmp.x;
        const wave = this.reducedMotion ? 0.35 : Math.sin(this.time * 3.2 + z * 2.2) + 0.5 * Math.sin(this.time * 1.7 - x * 3);
        this.set(l, wave > 0.9 ? 1 : wave > 0.4 ? 0.35 : 0.05);
      }
    }

    this.updateSparks(dt);

    this.shake = Math.max(0, this.shake - dt * 0.12);
    const sx = this.shake ? (Math.random() - 0.5) * this.shake * 4 : 0;
    const sz = this.shake ? (Math.random() - 0.5) * this.shake * 4 : 0;
    this.camera.position.set(this.cam.x + sx, this.cam.y, this.cam.z + sz);
    this.camera.lookAt(this.lookAt);
    this.composer.render(dt);
  }

  private cam = this.baseCam.clone();

  private resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w === 0 || h === 0 || (w === this.size.w && h === this.size.h)) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w, h);
    this.camera.aspect = w / h;
    // Keep the whole table in view: back the camera off on screens narrower than the stage.
    const narrow = Math.max(0, 0.7 - this.camera.aspect);
    this.cam.set(this.baseCam.x, this.baseCam.y + narrow * 9, this.baseCam.z + narrow * 6);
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
