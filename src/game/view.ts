import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Engine } from "./engine.ts";
import {
  ARCH, BALL_R, DOCK, FLIPPERS, H, KICKBACKS, MID, PLUNGER, RAMP, DOCK_WIRE, RAMP_FLOOR, RING, SPINNER, TOP_LANES, W,
  arcs, blocks, bumpers, drops, gates, lamps, posts, rampLift, rollovers, slings, targets, walls,
} from "./table.ts";
import { paintField, paintPlastics } from "./art.ts";

/** Table (x, y, height) to scene coordinates: the table lies flat and y runs towards the camera. */
const P = (x: number, y: number, z = 0) => new THREE.Vector3(x - W / 2, z, y - H / 2);

const steel = () => new THREE.MeshStandardMaterial({ color: 0xc9d0e0, metalness: 0.95, roughness: 0.28 });

function box(ax: number, ay: number, bx: number, by: number, t: number, h: number, z0 = 0) {
  const len = Math.hypot(bx - ax, by - ay);
  const g = new THREE.BoxGeometry(len, h, t * 2);
  g.rotateY(-Math.atan2(by - ay, bx - ax));
  const c = P((ax + bx) / 2, (ay + by) / 2, z0 + h / 2);
  g.translate(c.x, c.y, c.z);
  return g;
}
function cyl(x: number, y: number, r: number, h: number, z0 = 0, seg = 16) {
  const g = new THREE.CylinderGeometry(r, r, h, seg);
  const c = P(x, y, z0 + h / 2);
  g.translate(c.x, c.y, c.z);
  return g;
}
/** A flat outline in table coordinates, extruded upwards. */
function slab(pts: [number, number][], h: number, z0 = 0, bevel = 0) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x - W / 2, -(y - H / 2))));
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, z0, 0);
  return g;
}

export class TableView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 0.75, 100, 5000);
  private camHome = new THREE.Vector3();
  private balls: THREE.Mesh[] = [];
  private ballGeo = new THREE.SphereGeometry(BALL_R, 32, 20);
  private ballMat = new THREE.MeshStandardMaterial({ color: 0xf2f4f8, metalness: 1, roughness: 0.08 });
  private flippers: THREE.Group[] = [];
  private bumperCaps: { cap: THREE.Mesh; ring: THREE.Mesh; mat: THREE.MeshStandardMaterial }[] = [];
  private slingMats: THREE.MeshStandardMaterial[] = [];
  private slingBands: THREE.Mesh[] = [];
  private dropMeshes: THREE.Mesh[] = [];
  private dropZ = [0, 0, 0];
  private targetMats: THREE.MeshStandardMaterial[] = [];
  private lampMats = new Map<string, { mat: THREE.MeshBasicMaterial; glow: THREE.Sprite; on: THREE.Color; off: THREE.Color }>();
  private spinner!: THREE.Mesh;
  private gateMeshes: THREE.Group[] = [];
  private plunger!: THREE.Group;
  private kickers: THREE.Mesh[] = [];
  private w = 0;
  private h = 0;
  reducedMotion = false;

  constructor(private canvas: HTMLCanvasElement) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    this.scene.add(new THREE.HemisphereLight(0xbfd0ff, 0x1a1030, 0.55));
    const sun = new THREE.DirectionalLight(0xfff2e0, 2.1);
    sun.position.set(-260, 900, 380);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -340; sc.right = 340; sc.top = 560; sc.bottom = -560; sc.near = 200; sc.far = 1800;
    sun.shadow.bias = -0.0006;
    sun.shadow.radius = 3;
    this.scene.add(sun);

    this.build();
    this.resize();
  }

  // ---------- building the table ----------

  private build() {
    const add = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true, receive = true) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = shadow;
      mesh.receiveShadow = receive;
      this.scene.add(mesh);
      return mesh;
    };

    // Playfield: painted on a canvas, under a glossy clear coat.
    const art = document.createElement("canvas");
    art.width = W * 2;
    art.height = (H + 20) * 2;
    paintField(art.getContext("2d")!, 2);
    const tex = new THREE.CanvasTexture(art);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const fieldGeo = new THREE.PlaneGeometry(W, H + 20);
    fieldGeo.rotateX(-Math.PI / 2);
    fieldGeo.translate(0, 0, 10);
    add(fieldGeo, new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.42, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.18 }), false);

    // Cabinet: a thin dark frame, so the table itself fills the view.
    const wood = new THREE.MeshStandardMaterial({ color: 0x0c0a18, roughness: 0.6, metalness: 0.3 });
    const cab: THREE.BufferGeometry[] = [];
    const m = 8;
    cab.push(box(-m / 2, -m, -m / 2, H + 20, m / 2, 40, -4), box(W + m / 2, -m, W + m / 2, H + 20, m / 2, 40, -4));
    cab.push(box(-m, -m / 2, W + m, -m / 2, m / 2, 40, -4), box(-m, H + 20 + m / 2, W + m, H + 20 + m / 2, m / 2, 26, -4));
    add(mergeGeometries(cab)!, wood);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1c1540, roughness: 0.55, metalness: 0.2 });
    // Printed plastics: one painted sheet, cut to each outline.
    const sheet = document.createElement("canvas");
    sheet.width = W * 2;
    sheet.height = (H + 20) * 2;
    paintPlastics(sheet.getContext("2d")!, 2);
    const sheetTex = new THREE.CanvasTexture(sheet);
    sheetTex.colorSpace = THREE.SRGBColorSpace;
    sheetTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const printed = new THREE.MeshPhysicalMaterial({ map: sheetTex, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15 });
    const print = (pts: [number, number][], z: number) => {
      const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, -y))));
      const pos = g.attributes.position;
      const uv = g.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / W, 1 + pos.getY(i) / (H + 20));
      g.rotateX(-Math.PI / 2);
      g.translate(-W / 2, z, -H / 2);
      return g;
    };
    const prints: THREE.BufferGeometry[] = [];
    blocks.forEach((b) => {
      add(slab(b, 27), bodyMat);
      prints.push(print(b, 27.4));
    });
    // Corner plates: the square corners outside the round top.
    const corner = (sx: number) => {
      const pts: [number, number][] = [[sx > 0 ? W : 0, 0]];
      for (let i = 0; i <= 16; i++) {
        const a = sx > 0 ? -Math.PI / 2 + (i / 16) * (Math.PI / 2) : Math.PI + (i / 16) * (Math.PI / 2);
        pts.push([ARCH.cx + (ARCH.outer + 3) * Math.cos(a), ARCH.cy + (ARCH.outer + 3) * Math.sin(a)]);
      }
      if (sx < 0) pts.reverse();
      prints.push(print(pts, 34.4));
      return slab(pts, 34);
    };
    add(mergeGeometries([corner(-1), corner(1)])!, new THREE.MeshStandardMaterial({ color: 0x15102a, roughness: 0.5, metalness: 0.3 }));

    add(mergeGeometries(prints)!, printed, false);

    // Walls, grouped by what they are made of.
    const groups: Record<string, THREE.BufferGeometry[]> = { rail: [], guide: [], block: [] };
    for (const a of arcs) {
      const n = Math.ceil(((a.a1 - a.a0) * a.r) / 14);
      for (let i = 0; i < n; i++) {
        const t0 = a.a0 + ((a.a1 - a.a0) * i) / n - 0.004;
        const t1 = a.a0 + ((a.a1 - a.a0) * (i + 1)) / n + 0.004;
        groups[a.kind].push(box(a.cx + a.r * Math.cos(t0), a.cy + a.r * Math.sin(t0), a.cx + a.r * Math.cos(t1), a.cy + a.r * Math.sin(t1), a.t, a.h));
      }
    }
    for (const w of walls) {
      if (w.kind === "stop") continue;
      for (let i = 1; i < w.pts.length; i++) groups[w.kind].push(box(w.pts[i - 1][0], w.pts[i - 1][1], w.pts[i][0], w.pts[i][1], w.t, w.h));
      for (const p of w.pts) groups[w.kind].push(cyl(p[0], p[1], w.t, w.h, 0, 10));
    }
    add(mergeGeometries(groups.rail)!, new THREE.MeshStandardMaterial({ color: 0x9aa3c2, metalness: 0.9, roughness: 0.32 }));
    add(mergeGeometries(groups.guide)!, steel());
    add(mergeGeometries(groups.block)!, new THREE.MeshStandardMaterial({ color: 0xd8dcf0, metalness: 0.85, roughness: 0.3 }));

    // Roof behind the drop targets.
    add(slab([[255, 428], [300, 410], [345, 428]], 3, 21), new THREE.MeshPhysicalMaterial({ color: 0xff4f9a, roughness: 0.25, clearcoat: 1, emissive: 0xff4f9a, emissiveIntensity: 0.2 }));
    // The bumps on the side walls and the apron corners.
    const plastic = new THREE.MeshPhysicalMaterial({ color: 0x23e0c0, roughness: 0.25, clearcoat: 1, emissive: 0x23e0c0, emissiveIntensity: 0.15 });
    add(mergeGeometries([slab([[22, 652], [49, 705], [22, 736]], 3, 23), slab([[494, 652], [2 * MID - 49, 705], [494, 736]], 3, 23)])!, plastic);
    const apron = new THREE.MeshStandardMaterial({ color: 0x120d26, roughness: 0.45, metalness: 0.4 });
    add(mergeGeometries([slab([[20, 938], [218, 1014], [218, 1020], [20, 1020]], 20), slab([[496, 938], [2 * MID - 218, 1014], [2 * MID - 218, 1020], [496, 1020]], 20)])!, apron);

    // Posts: a steel pin in a rubber ring.
    const rubber = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.7 });
    const pins: THREE.BufferGeometry[] = [];
    const rings: THREE.BufferGeometry[] = [];
    for (const p of posts) {
      pins.push(cyl(p.x, p.y, p.r * 0.55, 28));
      rings.push(cyl(p.x, p.y, p.r, 10, 9));
    }
    add(mergeGeometries(pins)!, steel());
    add(mergeGeometries(rings)!, rubber);

    // Top lane guides get coloured caps so they read as lanes.
    const caps = walls.filter((w) => w.t === 7).map((w) => slab([[w.pts[0][0] - 7, w.pts[0][1] - 4], [w.pts[0][0] + 7, w.pts[0][1] - 4], [w.pts[1][0] + 7, w.pts[1][1] + 4], [w.pts[1][0] - 7, w.pts[1][1] + 4]], 3, 24, 1));
    add(mergeGeometries(caps)!, new THREE.MeshPhysicalMaterial({ color: 0xffd24a, roughness: 0.3, clearcoat: 1, emissive: 0xffb000, emissiveIntensity: 0.25 }));

    // Bumpers.
    const bumperColors = [0xff4f9a, 0x38d6ff, 0xffc23a, 0x7dff6a, 0xb68cff];
    bumpers.forEach((b, i) => {
      add(cyl(b.x, b.y, b.r - 6, 20, 0, 28), new THREE.MeshStandardMaterial({ color: 0xf4f2ea, roughness: 0.35 }));
      const ring = add(cyl(b.x, b.y, b.r + 1, 4, 9, 32), steel());
      const mat = new THREE.MeshStandardMaterial({ color: bumperColors[i % bumperColors.length], roughness: 0.25, metalness: 0.1, emissive: bumperColors[i % bumperColors.length], emissiveIntensity: 0.35 });
      const capGeo = new THREE.CylinderGeometry(b.r - 1, b.r + 2, 10, 32);
      const dome = new THREE.SphereGeometry(b.r - 1, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2);
      dome.scale(1, 0.32, 1);
      dome.translate(0, 5, 0);
      const cap = add(mergeGeometries([capGeo, dome])!, mat);
      cap.position.copy(P(b.x, b.y, 27));
      this.bumperCaps.push({ cap, ring, mat });
    });

    // Slingshots: a plastic on top, a rubber band around the three posts.
    slings.forEach((s, i) => {
      const mat = new THREE.MeshStandardMaterial({ color: 0xff3d6e, roughness: 0.3, emissive: 0xff3d6e, emissiveIntensity: 0.2 });
      const inset = (p: [number, number], q: [number, number], r: [number, number]): [number, number] => [p[0] * 0.8 + (q[0] + r[0]) * 0.1, p[1] * 0.8 + (q[1] + r[1]) * 0.1];
      add(slab([inset(s.a, s.b, s.c), inset(s.b, s.a, s.c), inset(s.c, s.a, s.b)], 3, 26, 1), mat);
      this.slingMats.push(mat);
      add(mergeGeometries([box(s.a[0], s.a[1], s.c[0], s.c[1], 2.5, 8, 9), box(s.c[0], s.c[1], s.b[0], s.b[1], 2.5, 8, 9)])!, rubber);
      const band = add(box(s.a[0], s.a[1], s.b[0], s.b[1], 2.5, 8, 9), rubber);
      this.slingBands.push(band);
      void i;
    });

    // Standing targets and drop targets.
    targets.forEach((t) => {
      const mat = new THREE.MeshStandardMaterial({ color: 0xf6f6fa, roughness: 0.35, emissive: t.bank === "left" ? 0x38c8ff : 0xffb43a, emissiveIntensity: 0 });
      add(box(t.ax, t.ay, t.bx, t.by, 2.5, 20), mat);
      this.targetMats.push(mat);
    });
    drops.forEach((t) => {
      const mesh = add(box(t.ax + 1, t.ay, t.bx - 1, t.by, 3.5, 24), new THREE.MeshStandardMaterial({ color: 0xfff4f8, roughness: 0.3, emissive: 0xff4f9a, emissiveIntensity: 0.35 }));
      this.dropMeshes.push(mesh);
    });

    // Rollover wires.
    const wires = rollovers.map((r) => box(r.x, r.y - 9, r.x, r.y + 9, 1.2, 2.5, 0));
    add(mergeGeometries(wires)!, steel(), false);

    // Lamps set into the playfield, each with a soft glow that comes up when lit.
    const glowTex = glowTexture();
    for (const l of lamps) {
      const size = l.size ?? 8;
      let g: THREE.BufferGeometry;
      if (l.shape === "arrow") {
        const s = new THREE.Shape([new THREE.Vector2(0, size * 1.25), new THREE.Vector2(size * 0.9, -size * 0.8), new THREE.Vector2(-size * 0.9, -size * 0.8)]);
        g = new THREE.ShapeGeometry(s);
      } else g = new THREE.CircleGeometry(size, 20);
      g.rotateX(-Math.PI / 2);
      g.rotateY((-(l.rot ?? 0) * Math.PI) / 180);
      const on = new THREE.Color(l.color);
      const off = on.clone().multiplyScalar(0.16);
      const mat = new THREE.MeshBasicMaterial({ color: off, toneMapped: false });
      const mesh = new THREE.Mesh(g, mat);
      mesh.position.copy(P(l.x, l.y, 0.6));
      this.scene.add(mesh);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: on, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
      glow.scale.setScalar(size * 5.5);
      glow.position.copy(P(l.x, l.y, 3));
      this.scene.add(glow);
      this.lampMats.set(l.id, { mat, glow, on, off });
    }

    // Flippers: a white bat with a red rubber.
    FLIPPERS.forEach((f) => {
      const outline = (r0: number, r1: number) => {
        const s = new THREE.Shape();
        const a = Math.asin((r0 - r1) / f.len);
        s.absarc(0, 0, r0, Math.PI / 2 + a, (Math.PI * 3) / 2 - a, false);
        s.absarc(f.len, 0, r1, -Math.PI / 2 - a, Math.PI / 2 + a, false);
        return s;
      };
      const group = new THREE.Group();
      const band = new THREE.ExtrudeGeometry(outline(f.r0, f.r1), { depth: 9, bevelEnabled: false });
      const bat = new THREE.ExtrudeGeometry(outline(f.r0 - 2.2, f.r1 - 2.2), { depth: 16, bevelEnabled: true, bevelSize: 1, bevelThickness: 1, bevelSegments: 2 });
      for (const g of [band, bat]) g.rotateX(-Math.PI / 2);
      const mb = new THREE.Mesh(band, new THREE.MeshStandardMaterial({ color: 0xe8203a, roughness: 0.6 }));
      mb.position.y = 3;
      const mt = new THREE.Mesh(bat, new THREE.MeshStandardMaterial({ color: 0xf7f7fb, roughness: 0.3, metalness: 0.05 }));
      mt.position.y = 3;
      mb.castShadow = mt.castShadow = true;
      group.add(mb, mt);
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 3, 16), steel());
      pin.position.y = 21;
      group.add(pin);
      group.position.copy(P(f.x, f.y, 0));
      this.scene.add(group);
      this.flippers.push(group);
    });

    // The wire ramp: two rails on hoops, with a clear blue floor up from the mouth.
    const rail = (pts: [number, number, number][], side: number) => {
      const v: THREE.Vector3[] = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)];
        const b = pts[Math.min(pts.length - 1, i + 1)];
        let dx = b[0] - a[0];
        let dy = b[1] - a[1];
        const len = Math.hypot(dx, dy) || 1;
        dx /= len; dy /= len;
        v.push(P(pts[i][0] - dy * side * 11, pts[i][1] + dx * side * 11, pts[i][2] + 5));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v, false, "centripetal", 0.3), pts.length * 6, 1.7, 6);
    };
    const wireGeo: THREE.BufferGeometry[] = [rail(RAMP, 1), rail(RAMP, -1)];
    const stub = DOCK_WIRE.slice(1, 5);
    wireGeo.push(rail(stub, 1), rail(stub, -1));
    // Hoops under the rails and a few legs down to the table.
    const hoop = (x: number, y: number, z: number, ang: number) => {
      const g = new THREE.TorusGeometry(12.5, 1.4, 6, 16, Math.PI);
      g.rotateZ(Math.PI);
      g.rotateY(-ang);
      const c = P(x, y, z + 6);
      g.translate(c.x, c.y, c.z);
      return g;
    };
    for (let i = 3; i < RAMP.length - 2; i += 2) {
      const a = RAMP[i - 1];
      const b = RAMP[i + 1];
      wireGeo.push(hoop(RAMP[i][0], RAMP[i][1], RAMP[i][2], Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2));
    }
    for (const [x, y, z] of [[300, 228, 50], [435, 520, 42], [435, 660, 34]]) wireGeo.push(hoop(x, y, z, x === 300 ? Math.PI / 2 : 0), cyl(x, y + (x === 300 ? 0 : 0), 1.6, z - 7, 0, 6));
    add(mergeGeometries(wireGeo)!, new THREE.MeshStandardMaterial({ color: 0xe6ecff, metalness: 1, roughness: 0.18 }));
    const f = RAMP_FLOOR;
    const floor = new THREE.BufferGeometry();
    const a0 = P(f.x0 + 3, f.y0, 0.8), a1 = P(f.x1 - 3, f.y0, 0.8), b0 = P(f.x0 + 3, f.y1, f.top - 4), b1 = P(f.x1 - 3, f.y1, f.top - 4);
    floor.setAttribute("position", new THREE.Float32BufferAttribute([a0, a1, b1, a0, b1, b0].flatMap((p) => [p.x, p.y, p.z]), 3));
    floor.computeVertexNormals();
    add(floor, new THREE.MeshPhysicalMaterial({ color: 0x2aa8ff, transparent: true, opacity: 0.55, roughness: 0.15, clearcoat: 1, side: THREE.DoubleSide, emissive: 0x0a5fd0, emissiveIntensity: 0.4 }), false, false);

    // Orbit spinner.
    this.spinner = add(new THREE.BoxGeometry(SPINNER.half * 2 - 6, 15, 1.6), new THREE.MeshStandardMaterial({ color: 0xff5fa8, roughness: 0.3, metalness: 0.4, emissive: 0xff2f88, emissiveIntensity: 0.3 }));
    this.spinner.position.copy(P(SPINNER.x, SPINNER.y, 17));
    add(box(SPINNER.x - SPINNER.half, SPINNER.y, SPINNER.x + SPINNER.half, SPINNER.y, 0.8, 1.6, 16.5), steel(), false);

    // Gates.
    gates.forEach((g) => {
      const grp = new THREE.Group();
      const len = Math.hypot(g.bx - g.ax, g.by - g.ay) - 8;
      const wire = new THREE.Mesh(new THREE.BoxGeometry(len, 1.6, 1.6), steel());
      const flap = new THREE.Mesh(new THREE.BoxGeometry(len - 4, 16, 1.2), steel());
      flap.position.y = -9;
      grp.add(wire, flap);
      grp.position.copy(P((g.ax + g.bx) / 2, (g.ay + g.by) / 2, 27));
      grp.rotation.y = -Math.atan2(g.by - g.ay, g.bx - g.ax);
      this.scene.add(grp);
      this.gateMeshes.push(grp);
    });

    // Dock: a dark cup with a lit rim.
    const hole = new THREE.Mesh(new THREE.CircleGeometry(DOCK.r, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x05030c }));
    hole.position.copy(P(DOCK.x, DOCK.y, 0.5));
    this.scene.add(hole);
    add(new THREE.TorusGeometry(DOCK.r + 1, 2, 8, 28).rotateX(Math.PI / 2).translate(DOCK.x - W / 2, 1.5, DOCK.y - H / 2), new THREE.MeshStandardMaterial({ color: 0xffb43a, metalness: 0.8, roughness: 0.3, emissive: 0xff8a00, emissiveIntensity: 0.5 }), false);

    // Outlane kickers.
    KICKBACKS.forEach((k) => {
      const mesh = add(new THREE.CylinderGeometry(9, 9, 10, 16), new THREE.MeshStandardMaterial({ color: 0xffe14a, roughness: 0.4, metalness: 0.5, emissive: 0xffc800, emissiveIntensity: 0.2 }));
      mesh.position.copy(P(k.x, k.y + 30, 5));
      this.kickers.push(mesh);
    });

    // Plunger: a rod with a rubber tip and a spring.
    this.plunger = new THREE.Group();
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 10, 16).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x101018, roughness: 0.8 }));
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 70, 12).rotateX(Math.PI / 2), steel());
    rod.position.z = 38;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(11, 16, 12), new THREE.MeshStandardMaterial({ color: 0xe8203a, roughness: 0.3 }));
    knob.position.z = 76;
    this.plunger.add(tip, rod, knob);
    this.plunger.traverse((o) => (o.castShadow = true));
    this.scene.add(this.plunger);
  }

  // ---------- each frame ----------

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    const cam = this.camera;
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    // Look down the table from the player's end, and back off until the whole cabinet fits.
    const tilt = (61 * Math.PI) / 180;
    const target = new THREE.Vector3(0, 0, 18);
    const dir = new THREE.Vector3(0, Math.sin(tilt), Math.cos(tilt));
    const corners = [[-10, -10], [W + 10, -10], [-10, H + 30], [W + 10, H + 30]].flatMap(([x, y]) => [P(x, y, 0), P(x, y, 38)]);
    let lo = 600, hi = 5000;
    for (let i = 0; i < 24; i++) {
      const d = (lo + hi) / 2;
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      const pr = corners.map((c) => c.clone().project(cam));
      const ys = pr.map((v) => v.y);
      const fits = pr.every((v) => Math.abs(v.x) <= 0.99) && Math.max(...ys) - Math.min(...ys) <= 1.975;
      if (fits) hi = d;
      else lo = d;
    }
    cam.position.copy(target).addScaledVector(dir, hi);
    cam.lookAt(target);
    // Centre what is left over vertically.
    cam.updateMatrixWorld();
    const ys = corners.map((c) => c.clone().project(cam).y);
    const off = (Math.max(...ys) + Math.min(...ys)) / 2;
    cam.setViewOffset(w, h, 0, (-off * h) / 2, w, h);
    this.camHome.copy(cam.position);
  }

  private tmpAxis = new THREE.Vector3();
  draw(g: Engine, dt: number) {
    this.resize();
    // Balls.
    while (this.balls.length < g.balls.length) {
      const mesh = new THREE.Mesh(this.ballGeo, this.ballMat);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.balls.push(mesh);
    }
    this.balls.forEach((mesh, i) => {
      const b = g.balls[i];
      mesh.visible = !!b;
      if (!b) return;
      let z = b.z;
      if (b.mode === "free") z = rampLift(b.x, b.y);
      else if (b.mode === "dock") z = -5;
      const p = P(b.x, b.y, z + BALL_R);
      // Roll: spin about the axis across the direction of travel.
      const dx = p.x - mesh.position.x;
      const dz = p.z - mesh.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.01 && dist < 80) mesh.rotateOnWorldAxis(this.tmpAxis.set(dz / dist, 0, -dx / dist), dist / BALL_R);
      mesh.position.copy(p);
    });

    FLIPPERS.forEach((_, i) => (this.flippers[i].rotation.y = -g.flippers[i].angle));

    bumpers.forEach((b, i) => {
      const k = Math.min(1, g.bumperFlash[i] / 0.2);
      const c = this.bumperCaps[i];
      c.mat.emissiveIntensity = 0.35 + k * 2.2 + g.bumperLevel * 0.25;
      c.cap.position.y = 27 + 5 - k * 5;
      c.ring.position.y = -k * 6;
      void b;
    });
    slings.forEach((s, i) => {
      const k = Math.min(1, g.slingFlash[i] / 0.16);
      this.slingMats[i].emissiveIntensity = 0.2 + k * 2.5;
      // The band snaps out towards the ball.
      this.slingBands[i].position.set(s.nx * k * 7, 0, s.ny * k * 7);
    });
    targets.forEach((t, i) => {
      const lit = g.bankLit[t.bank as "left" | "right"][t.i];
      this.targetMats[i].emissiveIntensity = (lit ? 0.9 : 0.08) + (g.targetFlash[i] > 0 ? 1.5 : 0);
    });
    drops.forEach((_, i) => {
      const goal = g.dropDown[i] ? -23 : 0;
      this.dropZ[i] += (goal - this.dropZ[i]) * Math.min(1, dt * 30 + (dt === 0 ? 1 : 0));
      this.dropMeshes[i].position.y = this.dropZ[i];
    });
    for (const [id, l] of this.lampMats) {
      const v = g.lamp[id] ?? 0;
      l.mat.color.copy(l.off).lerp(l.on, v);
      l.glow.material.opacity = Math.max(0, v - 0.2) * 0.75;
    }
    this.spinner.rotation.x = g.spinner.angle;
    gates.forEach((_, i) => (this.gateMeshes[i].rotation.x = g.gateSwing[i] * 0.9 * (i === 0 ? 1 : -1)));
    KICKBACKS.forEach((k, i) => this.kickers[i].position.copy(P(k.x, k.y + 30 - Math.min(1, g.kickFlash[i] / 0.3) * 28, 5)));
    this.plunger.position.copy(P(PLUNGER.x, PLUNGER.y + BALL_R + 6 + g.pull * 26, BALL_R));

    const s = this.reducedMotion ? 0 : 1;
    this.camera.position.set(this.camHome.x + g.shake.x * s, this.camHome.y, this.camHome.z + g.shake.y * s);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
    });
  }
}

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

// Kept for the art file, which draws labels next to the same parts.
export const _parts = { RING, TOP_LANES };
