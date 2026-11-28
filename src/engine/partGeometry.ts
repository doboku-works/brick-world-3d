import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PLATE_HEIGHT } from '../types';
import type { PartDef } from '../types';
import { PARTS } from '../data/parts';

export type FixedMaterialBucket =
  | 'glass'
  | 'rubber'
  | 'metal_silver'
  | 'metal_gold'
  | 'wood_trunk'
  | 'plant_stem'
  | 'figure_skin'
  | 'blush_pink'
  | 'flower_center'
  | 'pom_white'
  | 'dark_ink'
  | 'glow_warm'
  | 'glow_cyan';

export interface PartGeometryBundle {
  partId: string;
  /** Colored by the brick's selected colorId */
  primary: THREE.BufferGeometry | null;
  /** Fixed-color accent sub-geometries */
  accents: Partial<Record<FixedMaterialBucket, THREE.BufferGeometry>>;
  /** Merged single geometry for ghost preview & bounding calculations */
  ghost: THREE.BufferGeometry;
}

const GAP_XZ = 0.022;
const GAP_Y = 0.01;
const STUD_RADIUS = 0.305;
const STUD_HEIGHT = 0.165;
const STUD_SEGMENTS = 12;

function toNonIndexed(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  // Remove UV attribute so mergeGeometries never mismatches attributes
  if (g.attributes.uv) {
    g.deleteAttribute('uv');
  }
  return g;
}

function mergeList(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;
  const normalized = geos.map(toNonIndexed);
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (!merged) {
    throw new Error('Failed to merge geometries');
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function makeBox(
  w: number,
  h: number,
  d: number,
  cx: number,
  bottomY: number,
  cz: number
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(cx, bottomY + h * 0.5, cz);
  return geo;
}

/** Slightly chamfered-look box: main core + slightly inset top bevel lip for crisp brick seams */
function makeBrickBox(
  w: number,
  h: number,
  d: number,
  cx: number,
  bottomY: number,
  cz: number
): THREE.BufferGeometry[] {
  const bevel = Math.min(0.035, h * 0.12);
  if (h < 0.25) {
    return [makeBox(w, h, d, cx, bottomY, cz)];
  }
  const mainH = h - bevel;
  const g1 = makeBox(w, mainH, d, cx, bottomY, cz);
  const g2 = makeBox(w - 0.04, bevel, d - 0.04, cx, bottomY + mainH, cz);
  return [g1, g2];
}

function makeStud(cx: number, topY: number, cz: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(
    STUD_RADIUS * 0.96,
    STUD_RADIUS,
    STUD_HEIGHT,
    STUD_SEGMENTS,
    1,
    false
  );
  geo.translate(cx, topY + STUD_HEIGHT * 0.5, cz);
  return geo;
}

function makeCylinder(
  rTop: number,
  rBot: number,
  h: number,
  cx: number,
  bottomY: number,
  cz: number,
  segs = 18
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  geo.translate(cx, bottomY + h * 0.5, cz);
  return geo;
}

function makeRotatedBox(
  w: number,
  h: number,
  d: number,
  cx: number,
  cy: number,
  cz: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (rx !== 0) geo.rotateX(rx);
  if (rz !== 0) geo.rotateZ(rz);
  if (ry !== 0) geo.rotateY(ry);
  geo.translate(cx, cy, cz);
  return geo;
}

/** Extruded profile along X axis (centered at cx=0), profile in (z, y) plane */
function makeExtrudedAlongX(
  pointsZY: Array<[number, number]>,
  widthX: number,
  offsetX = 0
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pointsZY[0][0], pointsZY[0][1]);
  for (let i = 1; i < pointsZY.length; i++) {
    shape.lineTo(pointsZY[i][0], pointsZY[i][1]);
  }
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: widthX,
    bevelEnabled: false,
    curveSegments: 8,
  });
  // ExtrudeGeometry builds shape in XY and extrudes along +Z.
  // Rotate so shape X -> Z, shape Y -> Y, extrude Z -> X.
  // Rotation around Y by +PI/2 maps (x, y, z) -> (z, y, -x)
  // Better: map explicitly via matrix:
  // newX = z - widthX/2 + offsetX
  // newY = y
  // newZ = x
  const pos = extrude.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const sx = pos.getX(i);
    const sy = pos.getY(i);
    const sz = pos.getZ(i);
    pos.setXYZ(i, sz - widthX * 0.5 + offsetX, sy, sx);
  }
  // Flip winding because determinant of mapping (z, y, x) is -1
  const nonIdx = extrude.index ? extrude.toNonIndexed() : extrude;
  const p = nonIdx.attributes.position;
  for (let i = 0; i < p.count; i += 3) {
    const x1 = p.getX(i + 1), y1 = p.getY(i + 1), z1 = p.getZ(i + 1);
    const x2 = p.getX(i + 2), y2 = p.getY(i + 2), z2 = p.getZ(i + 2);
    p.setXYZ(i + 1, x2, y2, z2);
    p.setXYZ(i + 2, x1, y1, z1);
  }
  nonIdx.computeVertexNormals();
  return nonIdx;
}

function addTopStudsForFootprint(
  list: THREE.BufferGeometry[],
  sx: number,
  sz: number,
  topY: number,
  footprint?: ReadonlyArray<readonly [number, number]>
) {
  if (footprint) {
    for (const [lx, lz] of footprint) {
      list.push(makeStud(lx + 0.5 - sx * 0.5, topY, lz + 0.5 - sz * 0.5));
    }
  } else {
    for (let lx = 0; lx < sx; lx++) {
      for (let lz = 0; lz < sz; lz++) {
        list.push(makeStud(lx + 0.5 - sx * 0.5, topY, lz + 0.5 - sz * 0.5));
      }
    }
  }
}

function buildPart(def: PartDef): PartGeometryBundle {
  const primary: THREE.BufferGeometry[] = [];
  const accentLists: Partial<Record<FixedMaterialBucket, THREE.BufferGeometry[]>> = {};

  const addAccent = (bucket: FixedMaterialBucket, geo: THREE.BufferGeometry) => {
    if (!accentLists[bucket]) accentLists[bucket] = [];
    accentLists[bucket]!.push(geo);
  };

  const w = def.sx - GAP_XZ;
  const h = def.sy * PLATE_HEIGHT - GAP_Y;
  const d = def.sz - GAP_XZ;
  const id = def.id;

  if (id === 'brick_corner') {
    // L-shape occupying (0,0), (1,0), (0,1) inside 2x2
    // Part A: (0,0)-(1,0) along X => width 2-GAP, depth 1-GAP, centered at cx=0, cz=-0.5
    primary.push(...makeBrickBox(2 - GAP_XZ, h, 1 - GAP_XZ, 0, 0, -0.5));
    // Part B: (0,1) => width 1-GAP, depth 1-GAP, centered at cx=-0.5, cz=+0.5
    primary.push(...makeBrickBox(1 - GAP_XZ, h, 1 - GAP_XZ, -0.5, 0, 0.5));
    addTopStudsForFootprint(primary, def.sx, def.sz, h, def.footprint);
  } else if (id.startsWith('brick_') || id.startsWith('plate_') || id.startsWith('tile_')) {
    primary.push(...makeBrickBox(w, h, d, 0, 0, 0));
    if (def.hasTopStuds) {
      addTopStudsForFootprint(primary, def.sx, def.sz, h);
    }
  } else if (id === 'slope_1x2' || id === 'slope_2x2' || id === 'slope_2x3' || id === 'slope_2x4') {
    // Back row (z near -d/2) is full height with 1 row of studs, sloping down toward +d/2
    const zMin = -d * 0.5;
    const zMax = d * 0.5;
    const flatBack = zMin + 0.92;
    const lipH = 0.22;
    primary.push(
      makeExtrudedAlongX(
        [
          [zMin, 0],
          [zMax, 0],
          [zMax, lipH],
          [flatBack, h],
          [zMin, h],
        ],
        w
      )
    );
    // Studs on the back flat row (lz = 0)
    for (let lx = 0; lx < def.sx; lx++) {
      primary.push(makeStud(lx + 0.5 - def.sx * 0.5, h, 0.5 - def.sz * 0.5));
    }
  } else if (id === 'slope_corner') {
    // 2x2 outer roof corner: peak at (-0.5, -0.5) square, sloping down to +X and +Z
    const x0 = -w * 0.5, x1 = w * 0.5;
    const z0 = -d * 0.5, z1 = d * 0.5;
    const xm = x0 + 0.92;
    const zm = z0 + 0.92;
    const lip = 0.22;
    // Build via custom triangles (clean pyramid-like corner hip roof)
    const verts: number[] = [];
    const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
      verts.push(...a, ...b, ...c);
    };
    const quad = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      dd: [number, number, number]
    ) => {
      tri(a, b, c);
      tri(a, c, dd);
    };
    // Base corners
    const b00: [number, number, number] = [x0, 0, z0];
    const b10: [number, number, number] = [x1, 0, z0];
    const b11: [number, number, number] = [x1, 0, z1];
    const b01: [number, number, number] = [x0, 0, z1];
    // Lip corners on outer edges
    const l10: [number, number, number] = [x1, lip, z0];
    const l11: [number, number, number] = [x1, lip, z1];
    const l01: [number, number, number] = [x0, lip, z1];
    // Top flat plateau at (-x, -z) corner
    const t00: [number, number, number] = [x0, h, z0];
    const tm0: [number, number, number] = [xm, h, z0];
    const tmm: [number, number, number] = [xm, h, zm];
    const t0m: [number, number, number] = [x0, h, zm];

    // Bottom (-Y)
    quad(b00, b10, b11, b01);
    // Top plateau (+Y)
    quad(t00, t0m, tmm, tm0);
    // Back -Z face
    tri(b00, t00, tm0);
    quad(b00, tm0, l10, b10);
    // Left -X face
    tri(b00, t0m, t00);
    quad(b00, b01, l01, t0m);
    // Outer +X lip
    quad(b10, l10, l11, b11);
    // Outer +Z lip
    quad(b01, b11, l11, l01);
    // Slope face +X (outward normal +X, +Y)
    quad(tm0, tmm, l11, l10);
    // Slope face +Z (outward normal +Z, +Y)
    quad(t0m, l01, l11, tmm);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.computeVertexNormals();
    primary.push(g);
    primary.push(makeStud(-0.5, h, -0.5));
  } else if (id === 'slope_inv_1x2') {
    const zMin = -d * 0.5;
    const zMax = d * 0.5;
    const baseBack = zMin + 0.92;
    const topLip = h - 0.24;
    primary.push(
      makeExtrudedAlongX(
        [
          [zMin, 0],
          [baseBack, 0],
          [zMax, topLip],
          [zMax, h],
          [zMin, h],
        ],
        w
      )
    );
    addTopStudsForFootprint(primary, def.sx, def.sz, h);
  } else if (id === 'curve_1x2' || id === 'curve_2x2') {
    const zMin = -d * 0.5;
    const zMax = d * 0.5;
    const pts: Array<[number, number]> = [
      [zMin, 0],
      [zMax, 0],
      [zMax, 0.16],
    ];
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = (t * Math.PI) / 2;
      const zz = zMin + Math.cos(angle) * d;
      const yy = 0.16 + Math.sin(angle) * (h - 0.16);
      pts.push([zz, yy]);
    }
    pts.push([zMin, h]);
    primary.push(makeExtrudedAlongX(pts, w));
  } else if (id === 'arch_1x4' || id === 'arch_1x6') {
    const zMin = -d * 0.5;
    const zMax = d * 0.5;
    const pillarW = 0.96;
    const innerHalf = d * 0.5 - pillarW;
    const archSpringY = h * 0.42;
    const archTopY = h - 0.34;
    const pts: Array<[number, number]> = [
      [zMin, 0],
      [zMin + pillarW, 0],
      [zMin + pillarW, archSpringY],
    ];
    const arcSteps = 12;
    for (let i = 0; i <= arcSteps; i++) {
      const ang = Math.PI - (i / arcSteps) * Math.PI;
      const zz = Math.cos(ang) * innerHalf;
      const yy = archSpringY + Math.sin(ang) * (archTopY - archSpringY);
      pts.push([zz, yy]);
    }
    pts.push([zMax - pillarW, 0]);
    pts.push([zMax, 0]);
    pts.push([zMax, h]);
    pts.push([zMin, h]);
    primary.push(makeExtrudedAlongX(pts, w));
    addTopStudsForFootprint(primary, def.sx, def.sz, h);
  } else if (id === 'pyramid_2x2') {
    const baseH = 0.22;
    primary.push(makeBox(w, baseH, d, 0, 0, 0));
    const pyr = new THREE.ConeGeometry(w * 0.7071, h - baseH, 4);
    pyr.rotateY(Math.PI / 4);
    pyr.translate(0, baseH + (h - baseH) * 0.5, 0);
    primary.push(pyr);
  } else if (id === 'cyl_1x1' || id === 'cyl_1x1_plate' || id === 'cyl_2x2') {
    const r = def.sx * 0.5 - GAP_XZ * 0.5;
    primary.push(makeCylinder(r, r, h, 0, 0, 0, 20));
    if (def.sx === 1) {
      primary.push(makeStud(0, h, 0));
    } else {
      addTopStudsForFootprint(primary, def.sx, def.sz, h);
    }
  } else if (id === 'cone_1x1' || id === 'cone_2x2') {
    const rBot = def.sx * 0.5 - GAP_XZ * 0.5;
    const rTop = def.sx === 1 ? 0.16 : 0.26;
    const baseH = 0.2;
    primary.push(makeCylinder(rBot, rBot, baseH, 0, 0, 0, 20));
    primary.push(makeCylinder(rTop, rBot, h - baseH, 0, baseH, 0, 20));
    if (def.sx === 2) {
      primary.push(makeStud(0, h, 0));
    }
  } else if (id === 'dome_2x2') {
    const r = def.sx * 0.5 - GAP_XZ * 0.5;
    const baseH = 0.22;
    primary.push(makeCylinder(r, r, baseH, 0, 0, 0, 20));
    const hemi = new THREE.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    hemi.scale(1, (h - baseH) / r, 1);
    hemi.translate(0, baseH, 0);
    primary.push(hemi);
  } else if (id === 'window_1x2' || id === 'window_1x4') {
    const frameT = 0.24;
    // Bottom sill & top header
    primary.push(makeBox(w, frameT, d, 0, 0, 0));
    primary.push(makeBox(w, frameT, d, 0, h - frameT, 0));
    // Left & right jambs
    primary.push(makeBox(w, h - frameT * 2, frameT, 0, frameT, -d * 0.5 + frameT * 0.5));
    primary.push(makeBox(w, h - frameT * 2, frameT, 0, frameT, d * 0.5 - frameT * 0.5));
    // Center muntin bars (cross)
    primary.push(makeBox(w * 0.45, h - frameT * 2, 0.12, 0, frameT, 0));
    if (def.sy >= 6) {
      primary.push(makeBox(w * 0.45, 0.12, d - frameT * 2, 0, h * 0.5 - 0.06, 0));
    }
    // Glass pane
    addAccent('glass', makeBox(0.14, h - frameT * 2, d - frameT * 2, 0, frameT, 0));
    addTopStudsForFootprint(primary, def.sx, def.sz, h);
  } else if (id === 'door_1x3') {
    const frameT = 0.26;
    // Outer frame (top, left, right)
    primary.push(makeBox(w, frameT, d, 0, h - frameT, 0));
    primary.push(makeBox(w, h - frameT, frameT, 0, 0, -d * 0.5 + frameT * 0.5));
    primary.push(makeBox(w, h - frameT, frameT, 0, 0, d * 0.5 - frameT * 0.5));
    // Door threshold
    primary.push(makeBox(w, 0.14, d, 0, 0, 0));
    // Recessed door leaf
    const leafW = w * 0.52;
    const leafH = h - frameT - 0.14;
    const leafD = d - frameT * 2 - 0.06;
    primary.push(makeBox(leafW, leafH * 0.58, leafD, 0, 0.14, 0));
    // Upper door window frame + glass
    const winY = 0.14 + leafH * 0.58;
    const winH = leafH * 0.42;
    primary.push(makeBox(leafW, winH, 0.24, 0, winY, -leafD * 0.5 + 0.12));
    primary.push(makeBox(leafW, winH, 0.24, 0, winY, leafD * 0.5 - 0.12));
    primary.push(makeBox(leafW, 0.2, leafD, 0, winY + winH - 0.2, 0));
    addAccent('glass', makeBox(0.12, winH - 0.2, leafD - 0.48, 0, winY, 0));
    // Golden door knobs on both sides
    addAccent('metal_gold', makeBox(0.14, 0.14, 0.14, leafW * 0.5 + 0.07, h * 0.42, leafD * 0.34));
    addAccent('metal_gold', makeBox(0.14, 0.14, 0.14, -leafW * 0.5 - 0.07, h * 0.42, leafD * 0.34));
    addTopStudsForFootprint(primary, def.sx, def.sz, h);
  } else if (id === 'fence_1x4') {
    // Bottom rail & top rail
    primary.push(makeBox(w * 0.65, 0.22, d, 0, 0, 0));
    primary.push(makeBox(w * 0.65, 0.22, d, 0, h - 0.22, 0));
    // Vertical pickets
    const posts = 5;
    for (let i = 0; i < posts; i++) {
      const z = -d * 0.5 + 0.16 + (i / (posts - 1)) * (d - 0.32);
      primary.push(makeBox(w * 0.45, h - 0.22, 0.22, 0, 0.11, z));
    }
    addTopStudsForFootprint(primary, def.sx, def.sz, h);
  } else if (id === 'stairs_2x4') {
    // 4 clean steps going up from +Z toward -Z
    const steps = 4;
    const stepD = d / steps;
    const stepH = h / steps;
    for (let i = 0; i < steps; i++) {
      const sh = stepH * (i + 1);
      const cz = d * 0.5 - stepD * (i + 0.5);
      primary.push(makeBox(w, sh, stepD, 0, 0, cz));
    }
  } else if (id === 'lamp_1x1' || id === 'lamp_2x2') {
    primary.push(...makeBrickBox(w, h, d, 0, 0, 0));
    addTopStudsForFootprint(primary, def.sx, def.sz, h);
  } else if (id === 'streetlight') {
    // Base pedestal + tall pole + lantern head
    primary.push(makeCylinder(0.42, 0.46, 0.32, 0, 0, 0, 14));
    primary.push(makeCylinder(0.14, 0.2, h - 1.15, 0, 0.32, 0, 12));
    // Lamp top cap & bottom collar
    primary.push(makeCylinder(0.32, 0.2, 0.16, 0, h - 0.85, 0, 12));
    primary.push(makeCylinder(0.12, 0.42, 0.24, 0, h - 0.24, 0, 12));
    // Glowing warm lantern globe
    addAccent('glow_warm', makeCylinder(0.32, 0.26, 0.46, 0, h - 0.69, 0, 14));
  } else if (id === 'bed_2x3') {
    // Cozy 2x3 bed facing +Z: wood frame & headboard at -Z, white mattress/pillow, primary blanket on middle/+Z
    const legX = w * 0.5 - 0.14;
    const legZ = d * 0.5 - 0.14;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addAccent('wood_trunk', makeBox(0.24, 0.22, 0.24, sx * legX, 0, sz * legZ));
      }
    }
    // Wood bed frame + low footboard (+Z) + tall headboard (-Z)
    addAccent('wood_trunk', makeBox(w, 0.2, d, 0, 0.2, 0));
    addAccent('wood_trunk', makeBox(w, 0.22, 0.14, 0, 0.4, d * 0.5 - 0.07));
    addAccent('wood_trunk', makeBox(w, h - 0.3, 0.2, 0, 0.2, -d * 0.5 + 0.1));
    addAccent('wood_trunk', makeBox(w - 0.12, 0.1, 0.24, 0, h - 0.1, -d * 0.5 + 0.12));
    // Decorative headboard side posts
    addAccent('wood_trunk', makeBox(0.18, h - 0.22, 0.22, -w * 0.5 + 0.09, 0.2, -d * 0.5 + 0.11));
    addAccent('wood_trunk', makeBox(0.18, h - 0.22, 0.22, w * 0.5 - 0.09, 0.2, -d * 0.5 + 0.11));
    // Crisp white mattress & puffy layered pillow at -Z
    addAccent('pom_white', makeBox(w - 0.14, 0.28, d - 0.36, 0, 0.4, 0.03));
    addAccent('pom_white', makeBox(1.38, 0.14, 0.56, 0, 0.68, -0.88));
    addAccent('pom_white', makeBox(1.18, 0.08, 0.4, 0, 0.82, -0.88));
    // Sheet peeking right under blanket fold
    addAccent('pom_white', makeBox(w - 0.12, 0.04, 0.1, 0, 0.68, -0.5));
    // Primary-colored folded blanket covering middle/+Z with soft side drapes
    primary.push(makeBox(w - 0.08, 0.13, 1.78, 0, 0.68, 0.44));
    primary.push(makeBox(0.07, 0.28, 1.78, -w * 0.5 + 0.035, 0.46, 0.44));
    primary.push(makeBox(0.07, 0.28, 1.78, w * 0.5 - 0.035, 0.46, 0.44));
    primary.push(makeBox(w - 0.04, 0.09, 0.26, 0, 0.78, -0.34));
  } else if (id === 'sofa_2x3') {
    // Plush 2x3 sofa facing +X: wood feet, thick backrest along -X, armrests at -Z/+Z, pom_white throw pillow
    const footX = w * 0.5 - 0.22;
    const footZ = d * 0.5 - 0.22;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addAccent('wood_trunk', makeCylinder(0.11, 0.09, 0.18, sx * footX, 0, sz * footZ, 12));
      }
    }
    // Base frame
    primary.push(makeBox(w - 0.06, 0.22, d - 0.06, 0, 0.18, 0));
    // Thick backrest along -X with rounded-block top lip & back cushions
    primary.push(makeBox(0.46, 0.91, d - 0.08, -w * 0.5 + 0.25, 0.18, 0));
    primary.push(makeBox(0.36, 0.1, d - 0.22, -w * 0.5 + 0.25, 1.09, 0));
    primary.push(makeBox(0.16, 0.48, 1.04, -0.44, 0.6, -0.55));
    primary.push(makeBox(0.16, 0.48, 1.04, -0.44, 0.6, 0.55));
    // Left & right armrests at -Z/+Z with soft top pads
    for (const sz of [-1, 1]) {
      const az = sz * (d * 0.5 - 0.19);
      primary.push(makeBox(w - 0.1, 0.56, 0.34, 0.02, 0.18, az));
      primary.push(makeBox(w - 0.18, 0.09, 0.28, 0.02, 0.74, az));
    }
    // 2 plush seat cushions
    for (const cz of [-0.55, 0.55]) {
      primary.push(makeBox(1.34, 0.22, 1.04, 0.26, 0.4, cz));
      primary.push(makeBox(1.22, 0.05, 0.94, 0.26, 0.62, cz));
    }
    // Cute tilted pom_white throw pillow tucked in -Z corner facing (+X, +Z)
    addAccent('pom_white', makeRotatedBox(0.18, 0.34, 0.38, -0.18, 0.82, -0.84, 0, -0.42, 0.22));
    addAccent('pom_white', makeRotatedBox(0.21, 0.24, 0.28, -0.18, 0.82, -0.84, 0, -0.42, 0.22));
  } else if (id === 'chair_1x1') {
    // Cozy 1x1 chair facing +Z: 4 wood legs, primary seat pad, tall backrest at -Z
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addAccent('wood_trunk', makeBox(0.13, 0.48, 0.13, sx * 0.34, 0, sz * 0.34));
      }
    }
    // Under-seat wood apron & backrest side posts
    addAccent('wood_trunk', makeBox(0.78, 0.08, 0.78, 0, 0.4, 0));
    addAccent('wood_trunk', makeBox(0.12, h - 0.5, 0.12, -0.34, 0.5, -0.35));
    addAccent('wood_trunk', makeBox(0.12, h - 0.5, 0.12, 0.34, 0.5, -0.35));
    // Primary-colored seat pad & backrest panels
    primary.push(makeBox(w - 0.06, 0.13, d - 0.06, 0, 0.48, 0));
    primary.push(makeBox(w - 0.14, 0.04, d - 0.14, 0, 0.61, 0));
    primary.push(makeBox(0.64, 0.16, 0.1, 0, 0.73, -0.35));
    primary.push(makeBox(0.82, 0.24, 0.14, 0, 0.93, -0.35));
  } else if (id === 'table_2x2') {
    // Symmetric 2x2 table with wood legs, primary tabletop & top studs for stacking lamps/flowers
    const legOff = w * 0.5 - 0.22;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addAccent('wood_trunk', makeBox(0.24, h - 0.2, 0.24, sx * legOff, 0, sz * legOff));
      }
    }
    addAccent('wood_trunk', makeBox(w - 0.32, 0.12, d - 0.32, 0, h - 0.3, 0));
    primary.push(...makeBrickBox(w, 0.2, d, 0, h - 0.2, 0));
    addTopStudsForFootprint(primary, def.sx, def.sz, h);
  } else if (id === 'desk_2x3') {
    // 2x3 PC desk facing +X: primary legs/drawers & tabletop, dark_ink monitor + glow_cyan screen, keyboard & silver mouse
    const deskY = 0.8;
    const bodyW = w - 0.14;
    primary.push(...makeBrickBox(w, 0.14, d, 0, deskY - 0.14, 0));
    // Left (-Z) side panel leg & back modesty panel (-X)
    primary.push(makeBox(bodyW, deskY - 0.14, 0.16, 0, 0, -d * 0.5 + 0.12));
    primary.push(makeBox(0.1, 0.38, d - 0.9, -w * 0.5 + 0.12, 0.28, -0.32));
    // Right (+Z) drawer cabinet with 2 drawers & silver handles facing +X
    const drawerZ = d * 0.5 - 0.44;
    primary.push(makeBox(bodyW, deskY - 0.14, 0.78, 0, 0, drawerZ));
    primary.push(makeBox(0.05, 0.24, 0.66, bodyW * 0.5 + 0.015, 0.08, drawerZ));
    primary.push(makeBox(0.05, 0.24, 0.66, bodyW * 0.5 + 0.015, 0.36, drawerZ));
    addAccent('metal_silver', makeBox(0.04, 0.05, 0.24, bodyW * 0.5 + 0.045, 0.18, drawerZ));
    addAccent('metal_silver', makeBox(0.04, 0.05, 0.24, bodyW * 0.5 + 0.045, 0.46, drawerZ));
    // Monitor stand + housing + glowing cyan screen facing +X
    addAccent('dark_ink', makeBox(0.34, 0.05, 0.5, -0.38, deskY, -0.15));
    addAccent('dark_ink', makeBox(0.12, 0.22, 0.14, -0.44, deskY + 0.05, -0.15));
    addAccent('dark_ink', makeBox(0.14, 0.58, 1.24, -0.38, deskY + 0.2, -0.15));
    addAccent('glow_cyan', makeBox(0.04, 0.46, 1.1, -0.3, deskY + 0.26, -0.15));
    // Keyboard & keycap rows + metallic silver mouse
    addAccent('dark_ink', makeBox(0.34, 0.05, 0.96, 0.32, deskY, -0.22));
    addAccent('dark_ink', makeBox(0.09, 0.03, 0.84, 0.24, deskY + 0.05, -0.22));
    addAccent('dark_ink', makeBox(0.09, 0.03, 0.84, 0.38, deskY + 0.05, -0.22));
    addAccent('metal_silver', makeBox(0.22, 0.065, 0.16, 0.36, deskY, 0.54));
    // Small cozy mug on corner
    addAccent('pom_white', makeCylinder(0.11, 0.1, 0.2, -0.42, deskY, 1.06, 12));
  } else if (id === 'bookshelf_1x3') {
    // Tall 1x3 bookshelf facing +X with top studs & varied blocky books across 3 shelves
    primary.push(makeBox(w, 0.16, d, 0, 0, 0));
    primary.push(makeBox(w, 0.16, d, 0, h - 0.16, 0));
    primary.push(makeBox(w, h - 0.32, 0.16, 0, 0.16, -d * 0.5 + 0.08));
    primary.push(makeBox(w, h - 0.32, 0.16, 0, 0.16, d * 0.5 - 0.08));
    primary.push(makeBox(0.14, h - 0.32, d - 0.32, -w * 0.5 + 0.07, 0.16, 0));
    primary.push(makeBox(w - 0.14, 0.12, d - 0.32, 0.05, 0.78, 0));
    primary.push(makeBox(w - 0.14, 0.12, d - 0.32, 0.05, 1.5, 0));
    addTopStudsForFootprint(primary, def.sx, def.sz, h);

    const addBook = (
      bucket: FixedMaterialBucket,
      cz: number,
      thickZ: number,
      bh: number,
      depthX: number,
      shelfY: number
    ) => {
      addAccent(bucket, makeBox(depthX, bh, thickZ, -0.32 + depthX * 0.5, shelfY, cz));
    };

    // Bottom shelf (y = 0.16): upright colorful books + horizontal stack on +Z
    addBook('wood_trunk', -1.18, 0.22, 0.54, 0.7, 0.16);
    addBook('pom_white', -0.94, 0.18, 0.46, 0.66, 0.16);
    addBook('blush_pink', -0.72, 0.2, 0.52, 0.72, 0.16);
    addBook('flower_center', -0.48, 0.22, 0.44, 0.64, 0.16);
    addBook('plant_stem', -0.22, 0.22, 0.55, 0.7, 0.16);
    addBook('dark_ink', 0.02, 0.18, 0.48, 0.66, 0.16);
    addBook('pom_white', 0.24, 0.2, 0.5, 0.68, 0.16);
    // Horizontal stacked books on right end of bottom shelf
    addAccent('blush_pink', makeBox(0.68, 0.15, 0.62, 0.04, 0.16, 0.88));
    addAccent('pom_white', makeBox(0.62, 0.14, 0.56, 0.02, 0.31, 0.88));
    addAccent('flower_center', makeBox(0.56, 0.12, 0.5, 0.0, 0.45, 0.88));

    // Middle shelf (y = 0.90): books + 1 leaning book + glass/glow_cyan curio
    addBook('blush_pink', -1.16, 0.24, 0.52, 0.72, 0.9);
    addBook('pom_white', -0.9, 0.2, 0.46, 0.66, 0.9);
    addBook('flower_center', -0.66, 0.22, 0.54, 0.7, 0.9);
    addBook('wood_trunk', -0.42, 0.18, 0.48, 0.65, 0.9);
    // Slightly tilted book
    addAccent('plant_stem', makeRotatedBox(0.64, 0.46, 0.18, 0.0, 1.14, -0.14, -0.24, 0, 0));
    // Glowing bottle / curio ornament + right books
    addAccent('glass', makeCylinder(0.14, 0.16, 0.34, 0.08, 0.9, 0.34, 10));
    addAccent('glow_cyan', makeBox(0.16, 0.16, 0.16, 0.08, 0.98, 0.34));
    addBook('pom_white', 0.72, 0.2, 0.5, 0.68, 0.9);
    addBook('blush_pink', 0.96, 0.22, 0.54, 0.72, 0.9);
    addBook('wood_trunk', 1.2, 0.18, 0.46, 0.66, 0.9);

    // Top shelf (y = 1.62): encyclopedias + warm cube accent
    addBook('flower_center', -1.18, 0.2, 0.54, 0.7, 1.62);
    addBook('wood_trunk', -0.94, 0.22, 0.56, 0.72, 1.62);
    addBook('pom_white', -0.7, 0.2, 0.52, 0.68, 1.62);
    addBook('blush_pink', -0.46, 0.2, 0.48, 0.66, 1.62);
    // Small warm accent lamp cube in center gap
    addAccent('metal_gold', makeBox(0.32, 0.08, 0.32, 0.04, 1.62, 0.0));
    addAccent('glow_warm', makeBox(0.24, 0.26, 0.24, 0.04, 1.7, 0.0));
    addBook('plant_stem', 0.44, 0.2, 0.5, 0.68, 1.62);
    addBook('pom_white', 0.68, 0.22, 0.55, 0.72, 1.62);
    addBook('flower_center', 0.94, 0.2, 0.48, 0.66, 1.62);
    addBook('dark_ink', 1.18, 0.2, 0.54, 0.7, 1.62);
  } else if (id === 'tv_1x3') {
    // 1x3 TV on low wood media stand facing +X, recessed dark_ink screen + glow_cyan bar + twin silver antennas
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addAccent('wood_trunk', makeBox(0.14, 0.12, 0.16, sx * 0.32, 0, sz * 1.26));
      }
    }
    addAccent('wood_trunk', makeBox(w - 0.06, 0.34, d - 0.04, 0, 0.12, 0));
    addAccent('dark_ink', makeBox(0.05, 0.14, 1.0, w * 0.5 - 0.035, 0.22, 0));
    addAccent('metal_gold', makeBox(0.04, 0.06, 0.06, w * 0.5 - 0.02, 0.26, -0.88));
    addAccent('metal_gold', makeBox(0.04, 0.06, 0.06, w * 0.5 - 0.02, 0.26, 0.88));
    // TV stand neck
    addAccent('dark_ink', makeBox(0.26, 0.12, 0.68, 0, 0.46, 0));
    // Primary-colored TV housing + 4-sided bezel for recessed screen
    const tvD = d - 0.24;
    primary.push(makeBox(0.28, 0.86, tvD, -0.09, 0.56, 0));
    primary.push(makeBox(0.14, 0.1, tvD, 0.12, 0.56, 0));
    primary.push(makeBox(0.14, 0.1, tvD, 0.12, 1.32, 0));
    primary.push(makeBox(0.14, 0.66, 0.14, 0.12, 0.66, -tvD * 0.5 + 0.07));
    primary.push(makeBox(0.14, 0.66, 0.14, 0.12, 0.66, tvD * 0.5 - 0.07));
    // Wide recessed dark_ink screen facing +X with subtle glow_cyan screen bars
    addAccent('dark_ink', makeBox(0.06, 0.66, tvD - 0.28, 0.08, 0.66, 0));
    addAccent('glow_cyan', makeBox(0.03, 0.1, 1.72, 0.12, 0.82, -0.18));
    addAccent('glow_cyan', makeBox(0.03, 0.08, 0.84, 0.12, 1.0, -0.45));
    addAccent('glow_cyan', makeBox(0.04, 0.04, 0.08, 0.19, 0.59, 1.12));
    // Tiny twin metal_silver antennas on top
    addAccent('dark_ink', makeCylinder(0.09, 0.11, 0.04, -0.04, 1.42, 0, 10));
    for (const side of [-1, 1]) {
      const ant = new THREE.CylinderGeometry(0.015, 0.022, 0.17, 8);
      ant.translate(0, 0.085, 0);
      ant.rotateX(side * 0.55);
      ant.translate(-0.04, 1.42, side * 0.03);
      addAccent('metal_silver', ant);
      const tip = new THREE.SphereGeometry(0.024, 8, 6);
      tip.translate(
        -0.04,
        1.42 + 0.17 * Math.cos(0.55),
        side * (0.03 + 0.17 * Math.sin(0.55))
      );
      addAccent('metal_silver', tip);
    }
  } else if (id === 'piano_2x3') {
    // Upright 2x3 piano facing +X: primary body, lower leg panels, music stand, white/black keys, gold foot pedals
    primary.push(makeBox(1.04, h - 0.08, d - 0.08, -0.45, 0, 0));
    primary.push(makeBox(1.1, 0.08, d - 0.02, -0.43, h - 0.08, 0));
    // Lower leg panels & keybed support extending toward +X
    primary.push(makeBox(0.84, 0.7, 0.18, 0.44, 0, -d * 0.5 + 0.14));
    primary.push(makeBox(0.84, 0.7, 0.18, 0.44, 0, d * 0.5 - 0.14));
    primary.push(makeBox(0.92, 0.12, d - 0.08, 0.48, 0.68, 0));
    primary.push(makeBox(0.78, 0.16, 0.16, 0.46, 0.8, -d * 0.5 + 0.14));
    primary.push(makeBox(0.78, 0.16, 0.16, 0.46, 0.8, d * 0.5 - 0.14));
    // Music stand ledge + tilted white music sheet
    primary.push(makeBox(0.14, 0.06, 1.24, 0.12, 1.06, 0));
    addAccent('pom_white', makeRotatedBox(0.04, 0.34, 0.86, 0.11, 1.27, 0, 0, 0, 0.16));
    // Crisp pom_white keyboard ledge & tiny dark_ink black keys (2-3-2-3 octave layout)
    addAccent('pom_white', makeBox(0.76, 0.11, d - 0.44, 0.46, 0.8, 0));
    const blackKeyZs = [-1.08, -0.88, -0.56, -0.36, -0.16, 0.16, 0.36, 0.68, 0.88, 1.08];
    for (const kz of blackKeyZs) {
      addAccent('dark_ink', makeBox(0.44, 0.07, 0.09, 0.3, 0.91, kz));
    }
    // Pedal plinth + 3 metal_gold foot pedals
    primary.push(makeBox(0.14, 0.18, 0.86, 0.08, 0, 0));
    for (const pz of [-0.24, 0, 0.24]) {
      addAccent('metal_gold', makeBox(0.22, 0.06, 0.09, 0.2, 0.05, pz));
    }
  } else if (id === 'kitchen_1x3') {
    // 1x3 kitchen counter facing +X: primary cabinet + silver handles, white countertop, recessed sink + faucet, stovetop + 2 burners, clear top stud
    const baseH = h - 0.14;
    primary.push(makeBox(w - 0.04, baseH, d, 0, 0, 0));
    // Raised cabinet doors (-Z) & 2 drawers (+Z) facing +X
    primary.push(makeBox(0.05, 0.78, 0.6, w * 0.5 - 0.015, 0.16, -1.04));
    primary.push(makeBox(0.05, 0.78, 0.6, w * 0.5 - 0.015, 0.16, -0.38));
    primary.push(makeBox(0.05, 0.34, 1.24, w * 0.5 - 0.015, 0.16, 0.72));
    primary.push(makeBox(0.05, 0.34, 1.24, w * 0.5 - 0.015, 0.58, 0.72));
    // Metallic silver handles facing +X
    addAccent('metal_silver', makeBox(0.05, 0.24, 0.05, w * 0.5 + 0.015, 0.56, -0.8));
    addAccent('metal_silver', makeBox(0.05, 0.24, 0.05, w * 0.5 + 0.015, 0.56, -0.62));
    addAccent('metal_silver', makeBox(0.05, 0.05, 0.36, w * 0.5 + 0.015, 0.31, 0.72));
    addAccent('metal_silver', makeBox(0.05, 0.05, 0.36, w * 0.5 + 0.015, 0.73, 0.72));
    // Pom_white countertop framed around recessed sink on -Z half
    const sinkZ0 = -1.32;
    const sinkZ1 = -0.44;
    const sinkMidZ = (sinkZ0 + sinkZ1) * 0.5;
    const sinkLenZ = sinkZ1 - sinkZ0;
    const rightSlabLen = d * 0.5 - sinkZ1;
    addAccent('pom_white', makeBox(w, 0.14, rightSlabLen, 0, baseH, sinkZ1 + rightSlabLen * 0.5));
    const leftRimLen = d * 0.5 + sinkZ0;
    addAccent('pom_white', makeBox(w, 0.14, leftRimLen, 0, baseH, -d * 0.5 + leftRimLen * 0.5));
    addAccent('pom_white', makeBox(0.22, 0.14, sinkLenZ, -w * 0.5 + 0.11, baseH, sinkMidZ));
    addAccent('pom_white', makeBox(0.16, 0.14, sinkLenZ, w * 0.5 - 0.08, baseH, sinkMidZ));
    // Metal_silver recessed sink basin & curved faucet
    addAccent('metal_silver', makeBox(0.6, 0.04, sinkLenZ, 0.03, h - 0.12, sinkMidZ));
    addAccent('metal_silver', makeBox(0.04, 0.09, sinkLenZ, -0.25, h - 0.1, sinkMidZ));
    addAccent('metal_silver', makeBox(0.04, 0.09, sinkLenZ, 0.31, h - 0.1, sinkMidZ));
    addAccent('metal_silver', makeBox(0.6, 0.09, 0.04, 0.03, h - 0.1, sinkZ0 + 0.02));
    addAccent('metal_silver', makeBox(0.6, 0.09, 0.04, 0.03, h - 0.1, sinkZ1 - 0.02));
    addAccent('dark_ink', makeCylinder(0.075, 0.075, 0.02, 0.03, h - 0.08, sinkMidZ, 10));
    // Curved faucet rising from back rim (-X) over sink
    addAccent('metal_silver', makeCylinder(0.075, 0.085, 0.06, -0.37, h, sinkMidZ, 10));
    addAccent('metal_silver', makeCylinder(0.042, 0.048, 0.25, -0.37, h + 0.06, sinkMidZ, 10));
    addAccent('metal_silver', makeBox(0.25, 0.065, 0.065, -0.25, h + 0.25, sinkMidZ));
    addAccent('metal_silver', makeCylinder(0.038, 0.042, 0.1, -0.14, h + 0.17, sinkMidZ, 10));
    // Dark_ink stovetop + 2 burner rings on +Z half
    addAccent('dark_ink', makeBox(0.76, 0.04, 0.98, 0.02, h, 0.94));
    for (const bz of [0.68, 1.2]) {
      addAccent('metal_silver', makeCylinder(0.19, 0.2, 0.03, 0.02, h + 0.04, bz, 14));
      addAccent('dark_ink', makeCylinder(0.11, 0.11, 0.036, 0.02, h + 0.04, bz, 12));
    }
    // Top stud on clear center counter spot (grid cell z=0)
    addAccent('pom_white', makeStud(0, h, 0));
  } else if (id === 'fridge_2x2') {
    // Tall 2x2 fridge facing +Z with upper/lower door seams, 2 silver handles, glow_cyan dispenser & top studs
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addAccent('dark_ink', makeBox(0.22, 0.06, 0.22, sx * 0.76, 0, sz * 0.76));
      }
    }
    // Main rear body
    primary.push(makeBox(w, h - 0.05, d - 0.28, 0, 0.05, -0.14));
    // Lower freezer door + dark seam + upper fridge door on +Z
    primary.push(makeBox(w - 0.04, 0.84, 0.2, 0, 0.07, d * 0.5 - 0.16));
    addAccent('dark_ink', makeBox(w - 0.1, 0.06, 0.12, 0, 0.91, d * 0.5 - 0.2));
    primary.push(makeBox(w - 0.04, h - 0.97, 0.2, 0, 0.97, d * 0.5 - 0.16));
    // 2 sleek vertical metal_silver door handles on +Z
    const handleX = 0.68;
    const doorFrontZ = d * 0.5 - 0.06;
    addAccent('metal_silver', makeBox(0.08, 0.54, 0.07, handleX, 1.2, doorFrontZ + 0.06));
    addAccent('metal_silver', makeBox(0.07, 0.06, 0.07, handleX, 1.26, doorFrontZ + 0.02));
    addAccent('metal_silver', makeBox(0.07, 0.06, 0.07, handleX, 1.62, doorFrontZ + 0.02));
    addAccent('metal_silver', makeBox(0.08, 0.38, 0.07, handleX, 0.42, doorFrontZ + 0.06));
    addAccent('metal_silver', makeBox(0.07, 0.06, 0.07, handleX, 0.47, doorFrontZ + 0.02));
    addAccent('metal_silver', makeBox(0.07, 0.06, 0.07, handleX, 0.69, doorFrontZ + 0.02));
    // Small glow_cyan water dispenser on upper door
    addAccent('dark_ink', makeBox(0.42, 0.46, 0.05, -0.24, 1.46, doorFrontZ + 0.01));
    addAccent('glow_cyan', makeBox(0.28, 0.16, 0.04, -0.24, 1.72, doorFrontZ + 0.035));
    addAccent('metal_silver', makeBox(0.3, 0.04, 0.07, -0.24, 1.48, doorFrontZ + 0.035));
    addTopStudsForFootprint(primary, def.sx, def.sz, h);
  } else if (id === 'fireplace_2x3') {
    // 2x3 brick fireplace facing +X: hearth, chimney surround, mantel ledge, top studs, recessed firebox, logs & layered flames
    primary.push(...makeBrickBox(w, 0.22, d, 0, 0, 0));
    // Left & right side surround pillars + back wall
    primary.push(makeBox(w - 0.14, 1.24, 0.72, -0.05, 0.22, -d * 0.5 + 0.36));
    primary.push(makeBox(w - 0.14, 1.24, 0.72, -0.05, 0.22, d * 0.5 - 0.36));
    // Subtle decorative brick bands on front pillar faces
    for (const by of [0.54, 0.96]) {
      primary.push(makeBox(0.05, 0.1, 0.68, w * 0.5 - 0.1, by, -d * 0.5 + 0.36));
      primary.push(makeBox(0.05, 0.1, 0.68, w * 0.5 - 0.1, by, d * 0.5 - 0.36));
    }
    primary.push(makeBox(0.44, 1.24, 1.56, -w * 0.5 + 0.22, 0.22, 0));
    // Mantel ledge + tapered chimney breast + top cornice with full 2x3 top studs
    primary.push(...makeBrickBox(w, 0.18, d, 0, 1.46, 0));
    primary.push(makeBox(w - 0.24, 0.61, d - 0.44, -0.1, 1.64, 0));
    primary.push(makeBox(w, 0.14, d, 0, h - 0.14, 0));
    addTopStudsForFootprint(primary, def.sx, def.sz, h);
    // Recessed dark_ink firebox lining facing +X
    addAccent('dark_ink', makeBox(0.1, 1.18, 1.48, -w * 0.5 + 0.48, 0.22, 0));
    addAccent('dark_ink', makeBox(1.18, 0.06, 1.48, 0.08, 0.22, 0));
    addAccent('dark_ink', makeBox(1.18, 1.18, 0.06, 0.08, 0.22, -0.74));
    addAccent('dark_ink', makeBox(1.18, 1.18, 0.06, 0.08, 0.22, 0.74));
    addAccent('dark_ink', makeBox(1.18, 0.06, 1.48, 0.08, 1.4, 0));
    // Wood_trunk logs inside firebox
    for (const lx of [0.02, 0.24]) {
      const log = new THREE.CylinderGeometry(0.11, 0.11, 1.02, 10);
      log.rotateX(Math.PI / 2);
      log.translate(lx, 0.38, 0);
      addAccent('wood_trunk', log);
    }
    const topLog = new THREE.CylinderGeometry(0.095, 0.095, 0.86, 10);
    topLog.rotateX(Math.PI / 2);
    topLog.rotateY(0.35);
    topLog.translate(0.12, 0.5, 0);
    addAccent('wood_trunk', topLog);
    // Bright glow_warm layered block flames
    addAccent('glow_warm', makeBox(0.34, 0.28, 0.74, 0.1, 0.48, 0));
    addAccent('glow_warm', makeBox(0.24, 0.48, 0.3, 0.12, 0.68, 0));
    addAccent('glow_warm', makeBox(0.2, 0.36, 0.24, 0.14, 0.62, -0.32));
    addAccent('glow_warm', makeBox(0.2, 0.34, 0.24, 0.14, 0.62, 0.32));
    addAccent('glow_warm', makeBox(0.14, 0.18, 0.14, 0.12, 1.12, 0.04));
  } else if (id === 'table_lamp_1x1') {
    // Symmetric 1x1 table lamp: gold base + stem, glow_warm inner bulb, primary tapered lampshade
    addAccent('metal_gold', makeCylinder(0.28, 0.34, 0.12, 0, 0, 0, 16));
    addAccent('metal_gold', makeCylinder(0.18, 0.24, 0.08, 0, 0.12, 0, 14));
    addAccent('metal_gold', makeCylinder(0.065, 0.085, 0.44, 0, 0.2, 0, 12));
    // Warm glowing inner bulb visible underneath & subtle glow rim on top opening
    addAccent('glow_warm', makeCylinder(0.18, 0.14, 0.2, 0, 0.5, 0, 14));
    addAccent('glow_warm', makeCylinder(0.22, 0.22, 0.025, 0, 1.145, 0, 14));
    // Primary-colored tapered lampshade + tiny gold finial on top
    primary.push(makeCylinder(0.28, 0.44, 0.52, 0, 0.64, 0, 18));
    addAccent('metal_gold', makeCylinder(0.05, 0.07, 0.045, 0, 1.145, 0, 10));
  } else if (id === 'potted_plant_1x1') {
    // Symmetric 1x1 potted plant: terracotta-style tapered pot + rim + soil + lush layered plant_stem fronds
    primary.push(makeCylinder(0.36, 0.25, 0.52, 0, 0, 0, 16));
    primary.push(makeCylinder(0.41, 0.39, 0.14, 0, 0.5, 0, 16));
    addAccent('wood_trunk', makeCylinder(0.34, 0.34, 0.08, 0, 0.58, 0, 14));
    addAccent('plant_stem', makeCylinder(0.08, 0.1, 0.34, 0, 0.62, 0, 10));

    const addLeafTier = (
      count: number,
      angleOffset: number,
      leafW: number,
      leafLen: number,
      leafT: number,
      tilt: number,
      baseY: number
    ) => {
      for (let i = 0; i < count; i++) {
        const ang = angleOffset + (i / count) * Math.PI * 2;
        const leaf = new THREE.BoxGeometry(leafW, leafLen, leafT);
        leaf.translate(0, leafLen * 0.5, 0);
        leaf.rotateX(tilt);
        leaf.rotateY(ang);
        leaf.translate(0, baseY, 0);
        addAccent('plant_stem', leaf);
      }
    };

    addLeafTier(5, 0, 0.16, 0.44, 0.06, 0.78, 0.64);
    addLeafTier(5, Math.PI / 5, 0.17, 0.58, 0.06, 0.52, 0.72);
    addLeafTier(4, Math.PI / 4, 0.14, 0.58, 0.055, 0.24, 0.86);
    addLeafTier(2, 0.4, 0.11, 0.54, 0.05, 0.1, 0.98);
  } else if (id === 'rug_2x3') {
    // Flat symmetric 2x3 cozy rug (height ~0.165) with pom_white woven border frame & tiny tassels
    primary.push(makeBox(w - 0.1, 0.14, d - 0.16, 0, 0, 0));
    primary.push(makeBox(w - 0.44, 0.025, d - 0.5, 0, 0.14, 0));
    // Pom_white woven border frame on top
    addAccent('pom_white', makeBox(w - 0.22, 0.025, 0.12, 0, 0.14, -d * 0.5 + 0.22));
    addAccent('pom_white', makeBox(w - 0.22, 0.025, 0.12, 0, 0.14, d * 0.5 - 0.22));
    addAccent('pom_white', makeBox(0.12, 0.025, d - 0.56, -w * 0.5 + 0.17, 0.14, 0));
    addAccent('pom_white', makeBox(0.12, 0.025, d - 0.56, w * 0.5 - 0.17, 0.14, 0));
    // Tiny corner tassels & fringe tufts along -Z/+Z ends
    for (const sz of [-1, 1]) {
      const tz = sz * (d * 0.5 - 0.06);
      for (const tx of [-w * 0.5 + 0.12, -0.42, 0, 0.42, w * 0.5 - 0.12]) {
        addAccent('pom_white', makeBox(0.1, 0.055, 0.12, tx, 0, tz));
      }
    }
  } else if (id === 'mailbox_1x1') {
    // 1x1 yard mailbox facing +Z: wood post + base, primary rounded mailbox top, dark_ink slot flap on +Z, raised flag on +X
    addAccent('wood_trunk', makeBox(0.54, 0.14, 0.54, 0, 0, 0));
    addAccent('wood_trunk', makeBox(0.22, 0.86, 0.22, 0, 0.14, 0));
    addAccent('wood_trunk', makeBox(0.48, 0.08, 0.64, 0, 0.96, 0));
    // Primary-colored mailbox body (lower box + horizontal half-cylinder roof along Z)
    primary.push(makeBox(0.56, 0.24, 0.82, 0, 1.04, 0));
    const mbRoof = new THREE.CylinderGeometry(
      0.28,
      0.28,
      0.82,
      16,
      1,
      false,
      -Math.PI * 0.5,
      Math.PI
    );
    mbRoof.rotateX(-Math.PI * 0.5);
    mbRoof.translate(0, 1.28, 0);
    primary.push(mbRoof);
    // Dark_ink mail slot flap & tiny silver knob on +Z
    addAccent('dark_ink', makeBox(0.42, 0.12, 0.05, 0, 1.2, 0.42));
    addAccent('metal_silver', makeBox(0.12, 0.05, 0.05, 0, 1.12, 0.43));
    // Raised flag on +X side
    addAccent('metal_silver', makeBox(0.06, 0.06, 0.06, 0.3, 1.16, 0.06));
    addAccent('metal_gold', makeBox(0.05, 0.34, 0.05, 0.32, 1.16, 0.06));
    addAccent('flower_center', makeBox(0.05, 0.14, 0.18, 0.32, 1.38, -0.02));
  } else if (id === 'bench_1x3') {
    // 1x3 park bench facing +X: dark_ink/silver side legs & armrests, primary slatted wooden seat & angled backrest at -X
    const sideZ = d * 0.5 - 0.16;
    for (const sz of [-1, 1]) {
      const cz = sz * sideZ;
      // Front & rear legs + angled backrest support bar
      addAccent('dark_ink', makeBox(0.11, 0.48, 0.1, 0.34, 0, cz));
      addAccent('dark_ink', makeBox(0.11, 0.5, 0.1, -0.26, 0, cz));
      addAccent('dark_ink', makeRotatedBox(0.1, 0.7, 0.1, -0.33, 0.8, cz, 0, 0, 0.2));
      // Seat rail & armrest
      addAccent('dark_ink', makeBox(0.68, 0.08, 0.1, 0.04, 0.44, cz));
      addAccent('dark_ink', makeBox(0.08, 0.24, 0.09, 0.34, 0.48, cz));
      addAccent('dark_ink', makeBox(0.62, 0.07, 0.11, 0.05, 0.68, cz));
      // Metallic silver rivet bolts on outer frame faces
      addAccent('metal_silver', makeBox(0.06, 0.06, 0.04, 0.34, 0.46, cz + sz * 0.06));
      addAccent('metal_silver', makeBox(0.06, 0.06, 0.04, -0.26, 0.46, cz + sz * 0.06));
    }
    // Under-seat metal stretcher bar connecting left & right frames
    addAccent('metal_silver', makeBox(0.08, 0.07, d - 0.34, 0.04, 0.2, 0));
    // Primary-colored slatted wooden seat (3 planks)
    const slatD = d - 0.12;
    for (const sx of [-0.14, 0.09, 0.32]) {
      primary.push(makeBox(0.18, 0.07, slatD, sx, 0.5, 0));
    }
    // Primary-colored angled slatted backrest at -X (3 planks)
    primary.push(makeRotatedBox(0.07, 0.16, slatD, -0.25, 0.72, 0, 0, 0, 0.2));
    primary.push(makeRotatedBox(0.07, 0.16, slatD, -0.29, 0.91, 0, 0, 0, 0.2));
    primary.push(makeRotatedBox(0.07, 0.16, slatD, -0.33, 1.1, 0, 0, 0, 0.2));
  } else if (id === 'wheel_2x2') {
    // Top mudguard brick + big rubber tire underneath
    const topH = PLATE_HEIGHT;
    primary.push(makeBox(w, topH, d, 0, h - topH, 0));
    addTopStudsForFootprint(primary, def.sx, def.sz, h);
    // Axle housing
    primary.push(makeBox(w * 0.6, h - topH - 0.25, d * 0.45, 0, 0.35, 0));
    // Rubber tire centered horizontally along X
    const wheelR = (h - topH) * 0.62;
    const tire = new THREE.CylinderGeometry(wheelR, wheelR, w * 0.72, 20);
    tire.rotateZ(Math.PI / 2);
    tire.translate(0, wheelR, 0);
    addAccent('rubber', tire);
    const hub = new THREE.CylinderGeometry(wheelR * 0.52, wheelR * 0.52, w * 0.76, 14);
    hub.rotateZ(Math.PI / 2);
    hub.translate(0, wheelR, 0);
    addAccent('metal_silver', hub);
  } else if (id === 'wheel_axle_2x4') {
    // 4-wide chassis bar with 2 side tires (left & right along X!)
    const topH = PLATE_HEIGHT;
    primary.push(makeBox(w - 0.55, topH, d, 0, h - topH, 0));
    // Top studs on the middle 2x2 area (or all 4x2 so bricks stack right on top!)
    addTopStudsForFootprint(primary, def.sx, def.sz, h);
    // Axle beam
    primary.push(makeBox(w - 0.3, 0.34, 0.5, 0, 0.45, 0));
    const wheelR = 0.56;
    for (const side of [-1, 1]) {
      const wx = side * (w * 0.5 - 0.36);
      const tire = new THREE.CylinderGeometry(wheelR, wheelR, 0.62, 20);
      tire.rotateZ(Math.PI / 2);
      tire.translate(wx, wheelR, 0);
      addAccent('rubber', tire);
      const hub = new THREE.CylinderGeometry(wheelR * 0.52, wheelR * 0.52, 0.66, 14);
      hub.rotateZ(Math.PI / 2);
      hub.translate(wx, wheelR, 0);
      addAccent('metal_silver', hub);
    }
  } else if (id === 'windshield_2x4') {
    // Sleek angled car windshield (colorable base trim + tinted glass canopy)
    const baseH = 0.24;
    primary.push(makeBox(w, baseH, d, 0, 0, 0));
    // Glass sloped canopy
    const zMin = -d * 0.5 + 0.08;
    const zMax = d * 0.5 - 0.08;
    const canopy = makeExtrudedAlongX(
      [
        [zMin, baseH],
        [zMax, baseH],
        [zMax - 0.85, h],
        [zMin, h],
      ],
      w - 0.12
    );
    addAccent('glass', canopy);
    // Side pillars
    primary.push(makeBox(0.18, h - baseH, 0.22, -w * 0.5 + 0.12, baseH, zMin + 0.14));
    primary.push(makeBox(0.18, h - baseH, 0.22, w * 0.5 - 0.12, baseH, zMin + 0.14));
    // Top roof bar
    primary.push(makeBox(w, 0.14, 0.45, 0, h - 0.14, zMin + 0.24));
  } else if (id === 'wing_2x4') {
    // Tapered airplane wing (thick at -X root, tapered toward +X tip)
    const x0 = -w * 0.5, x1 = w * 0.5;
    const z0 = -d * 0.5, z1 = d * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(x0, z0);
    shape.lineTo(x1, z0 + 0.45);
    shape.lineTo(x1, z1 - 0.15);
    shape.lineTo(x0, z1);
    shape.closePath();
    const ext = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
    ext.rotateX(Math.PI / 2);
    ext.translate(0, h, 0);
    primary.push(ext);
    // Studs on inner half
    primary.push(makeStud(-1.5, h, -0.5));
    primary.push(makeStud(-1.5, h, 0.5));
    primary.push(makeStud(-0.5, h, -0.5));
    primary.push(makeStud(-0.5, h, 0.5));
    primary.push(makeStud(0.5, h, 0.5));
  } else if (id === 'jet_1x2') {
    // Jet engine nacelle + glowing blue exhaust nozzle
    const r = 0.44;
    const body = new THREE.CylinderGeometry(r * 0.85, r, d * 0.78, 16);
    body.rotateX(Math.PI / 2);
    body.translate(0, h * 0.55, -0.1);
    primary.push(body);
    // Mounting bracket
    primary.push(makeBox(w * 0.75, 0.35, d * 0.65, 0, 0, -0.1));
    // Metallic nozzle & glowing flame
    const nozzle = new THREE.CylinderGeometry(r * 0.65, r * 0.82, 0.28, 14);
    nozzle.rotateX(Math.PI / 2);
    nozzle.translate(0, h * 0.55, d * 0.36);
    addAccent('metal_silver', nozzle);
    const flame = new THREE.ConeGeometry(r * 0.52, 0.42, 12);
    flame.rotateX(Math.PI / 2);
    flame.translate(0, h * 0.55, d * 0.52);
    addAccent('glow_cyan', flame);
  } else if (id === 'propeller_2x2') {
    // Rotor hub + 4 crossed blades
    primary.push(makeCylinder(0.32, 0.38, 0.36, 0, 0, 0, 14));
    addAccent('metal_silver', makeCylinder(0.24, 0.28, 0.28, 0, 0.36, 0, 14));
    primary.push(makeBox(w * 0.98, 0.1, 0.32, 0, 0.52, 0));
    primary.push(makeBox(0.32, 0.1, d * 0.98, 0, 0.52, 0));
  } else if (id === 'radar_2x2') {
    // Base + tilted satellite dish
    primary.push(makeBox(1.1, 0.26, 1.1, 0, 0, 0));
    primary.push(makeCylinder(0.18, 0.22, 0.45, 0, 0.26, 0, 12));
    const dish = new THREE.CylinderGeometry(0.88, 0.22, 0.28, 18);
    dish.rotateX(Math.PI * 0.26);
    dish.translate(0, 0.78, 0.08);
    primary.push(dish);
    const pin = new THREE.CylinderGeometry(0.06, 0.08, 0.42, 8);
    pin.rotateX(Math.PI * 0.26);
    pin.translate(0, 0.95, 0.25);
    addAccent('metal_silver', pin);
  } else if (id === 'flower_1x1') {
    // Green stem + 2 tiny leaves + colorful 5-petal blossom + yellow center
    addAccent('plant_stem', makeCylinder(0.1, 0.13, 0.54, 0, 0, 0, 10));
    addAccent('plant_stem', makeBox(0.55, 0.1, 0.22, 0, 0.12, 0));
    const petalCount = 5;
    for (let i = 0; i < petalCount; i++) {
      const ang = (i / petalCount) * Math.PI * 2;
      const px = Math.cos(ang) * 0.23;
      const pz = Math.sin(ang) * 0.23;
      primary.push(makeCylinder(0.17, 0.15, 0.18, px, 0.5, pz, 10));
    }
    addAccent('flower_center', makeCylinder(0.15, 0.15, 0.21, 0, 0.52, 0, 12));
  } else if (id === 'bush_2x2') {
    // Layered blocky leafy bush puffs
    primary.push(makeBox(1.4, 0.35, 1.4, 0, 0, 0));
    primary.push(makeCylinder(0.58, 0.68, 0.55, -0.32, 0.25, -0.25, 10));
    primary.push(makeCylinder(0.56, 0.66, 0.52, 0.34, 0.25, 0.22, 10));
    primary.push(makeCylinder(0.54, 0.62, 0.48, -0.25, 0.28, 0.35, 10));
    primary.push(makeCylinder(0.58, 0.64, 0.52, 0.26, 0.28, -0.32, 10));
    primary.push(makeCylinder(0.55, 0.65, 0.45, 0, 0.68, 0, 12));
  } else if (id === 'tree_2x2') {
    // Brown trunk + 3 tiered pine/leaf crowns (primary colored -> green, pink sakura, orange autumn!)
    addAccent('wood_trunk', makeCylinder(0.36, 0.46, 1.45, 0, 0, 0, 12));
    addAccent('wood_trunk', makeBox(1.1, 0.22, 1.1, 0, 0, 0));
    // Layered leafy tiers
    primary.push(makeCylinder(0.68, 0.96, 0.85, 0, 1.35, 0, 10));
    primary.push(makeCylinder(0.52, 0.84, 0.82, 0, 2.05, 0, 10));
    primary.push(makeCylinder(0.18, 0.64, 0.8, 0, 2.74, 0, 10));
  } else if (id === 'rock_2x2') {
    // Faceted blocky boulder
    primary.push(makeBox(1.82, 0.35, 1.78, 0, 0, 0));
    primary.push(makeCylinder(0.75, 0.96, 0.55, -0.1, 0.3, 0.05, 6));
    primary.push(makeCylinder(0.45, 0.72, 0.42, 0.14, 0.75, -0.08, 6));
  } else if (id === 'flag_1x2') {
    // Pole at z = -0.5 + wavy flag extending toward +Z
    addAccent('metal_silver', makeCylinder(0.28, 0.34, 0.22, 0, 0, -0.5, 12));
    addAccent('metal_silver', makeCylinder(0.09, 0.1, h - 0.18, 0, 0.18, -0.5, 10));
    addAccent('metal_gold', makeCylinder(0.14, 0.14, 0.16, 0, h - 0.12, -0.5, 12));
    // Wavy pennant flag
    primary.push(makeBox(0.14, 0.85, 0.75, 0, h - 1.05, -0.05));
    primary.push(makeBox(0.14, 0.72, 0.65, 0.05, h - 1.0, 0.6));
  } else if (id === 'chest_2x2') {
    // Treasure chest body + domed lid + golden bands & lock
    primary.push(makeBox(1.84, 0.74, 1.36, 0, 0, 0));
    const lid = new THREE.CylinderGeometry(0.68, 0.68, 1.84, 14, 1, false, 0, Math.PI);
    lid.rotateZ(Math.PI / 2);
    lid.translate(0, 0.74, 0);
    primary.push(lid);
    // Gold straps & clasp
    addAccent('metal_gold', makeBox(0.16, 0.78, 1.42, -0.62, 0, 0));
    addAccent('metal_gold', makeBox(0.16, 0.78, 1.42, 0.62, 0, 0));
    addAccent('metal_gold', makeBox(0.34, 0.3, 0.12, 0, 0.56, 0.7));
  } else if (id === 'figure') {
    // Original cute cube-headed block buddy! (2 wide x 1 deep x 6 plates = 2.4 tall)
    // Shoes & legs
    addAccent('pom_white', makeBox(0.42, 0.2, 0.56, -0.26, 0, 0.03));
    addAccent('pom_white', makeBox(0.42, 0.2, 0.56, 0.26, 0, 0.03));
    primary.push(makeBox(0.4, 0.64, 0.48, -0.26, 0.2, 0));
    primary.push(makeBox(0.4, 0.64, 0.48, 0.26, 0.2, 0));
    // Rounded-block tunic torso
    primary.push(makeBox(0.92, 0.82, 0.52, 0, 0.84, 0));
    addAccent('pom_white', makeBox(0.28, 0.26, 0.06, 0, 1.24, 0.27));
    // Cute blocky arms + mitten-cube hands
    primary.push(makeBox(0.24, 0.54, 0.28, -0.6, 1.08, 0));
    primary.push(makeBox(0.24, 0.54, 0.28, 0.6, 1.08, 0));
    addAccent('figure_skin', makeBox(0.22, 0.2, 0.24, -0.6, 0.88, 0.02));
    addAccent('figure_skin', makeBox(0.22, 0.2, 0.24, 0.6, 0.88, 0.02));
    // Original cute square-cube head (warm peach-cream skin!)
    addAccent('figure_skin', makeBox(0.66, 0.54, 0.58, 0, 1.66, 0));
    // Eyes, smiling mouth & rosy pink cheeks (+Z front)
    addAccent('dark_ink', makeBox(0.09, 0.11, 0.05, -0.14, 1.94, 0.3));
    addAccent('dark_ink', makeBox(0.09, 0.11, 0.05, 0.14, 1.94, 0.3));
    addAccent('dark_ink', makeBox(0.18, 0.05, 0.05, 0, 1.79, 0.3));
    addAccent('blush_pink', makeBox(0.11, 0.07, 0.05, -0.23, 1.83, 0.3));
    addAccent('blush_pink', makeBox(0.11, 0.07, 0.05, 0.23, 1.83, 0.3));
    // Cute knit beanie hat + white pom-pom on top!
    primary.push(makeBox(0.72, 0.16, 0.64, 0, 2.12, 0));
    primary.push(makeBox(0.58, 0.14, 0.52, 0, 2.26, 0));
    addAccent('pom_white', makeBox(0.22, 0.18, 0.22, 0, 2.38, 0));
  } else if (id === 'pet_dog') {
    // Cute blocky pet dog facing +Z
    // 4 legs
    primary.push(makeBox(0.24, 0.38, 0.28, -0.22, 0, -0.46));
    primary.push(makeBox(0.24, 0.38, 0.28, 0.22, 0, -0.46));
    primary.push(makeBox(0.24, 0.38, 0.28, -0.22, 0, 0.36));
    primary.push(makeBox(0.24, 0.38, 0.28, 0.22, 0, 0.36));
    // Body
    primary.push(makeBox(0.68, 0.42, 1.18, 0, 0.36, -0.06));
    // Wagging tail
    primary.push(makeBox(0.16, 0.34, 0.18, 0, 0.68, -0.68));
    // Head & snout
    primary.push(makeBox(0.56, 0.46, 0.52, 0, 0.68, 0.46));
    primary.push(makeBox(0.34, 0.24, 0.26, 0, 0.7, 0.76));
    // Cute ears
    primary.push(makeBox(0.14, 0.32, 0.22, -0.32, 0.8, 0.38));
    primary.push(makeBox(0.14, 0.32, 0.22, 0.32, 0.8, 0.38));
    // Eyes & nose
    addAccent('dark_ink', makeBox(0.09, 0.09, 0.06, -0.14, 0.96, 0.72));
    addAccent('dark_ink', makeBox(0.09, 0.09, 0.06, 0.14, 0.96, 0.72));
    addAccent('dark_ink', makeBox(0.14, 0.1, 0.08, 0, 0.84, 0.89));
  } else if (id === 'robot_head') {
    // Cool 2x2 blocky robot head with glowing cyan visor eyes + side ears + studs
    primary.push(...makeBrickBox(w, h, d, 0, 0, 0));
    addTopStudsForFootprint(primary, def.sx, def.sz, h);
    // Dark faceplate recess + glowing eyes on +Z
    addAccent('dark_ink', makeBox(1.52, 0.42, 0.12, 0, 0.54, d * 0.5 + 0.01));
    addAccent('glow_cyan', makeBox(0.42, 0.24, 0.14, -0.38, 0.63, d * 0.5 + 0.03));
    addAccent('glow_cyan', makeBox(0.42, 0.24, 0.14, 0.38, 0.63, d * 0.5 + 0.03));
    // Mouth grill
    addAccent('metal_silver', makeBox(0.86, 0.16, 0.1, 0, 0.2, d * 0.5 + 0.02));
    // Side ear sensors
    addAccent('metal_silver', makeBox(0.14, 0.46, 0.46, -w * 0.5 - 0.05, 0.42, 0));
    addAccent('metal_silver', makeBox(0.14, 0.46, 0.46, w * 0.5 + 0.05, 0.42, 0));
  } else {
    // Fallback standard brick
    primary.push(...makeBrickBox(w, h, d, 0, 0, 0));
    if (def.hasTopStuds) {
      addTopStudsForFootprint(primary, def.sx, def.sz, h);
    }
  }

  const mergedPrimary = mergeList(primary);
  const accents: Partial<Record<FixedMaterialBucket, THREE.BufferGeometry>> = {};
  const allForGhost: THREE.BufferGeometry[] = [];
  if (mergedPrimary) allForGhost.push(mergedPrimary);

  for (const [bucket, list] of Object.entries(accentLists) as Array<
    [FixedMaterialBucket, THREE.BufferGeometry[]]
  >) {
    const m = mergeList(list);
    if (m) {
      accents[bucket] = m;
      allForGhost.push(m);
    }
  }

  const ghost = mergeList(allForGhost) ?? makeBox(w, h, d, 0, 0, 0);

  return {
    partId: def.id,
    primary: mergedPrimary,
    accents,
    ghost,
  };
}

let cachedLibrary: Map<string, PartGeometryBundle> | null = null;

export function getPartGeometryLibrary(): Map<string, PartGeometryBundle> {
  if (!cachedLibrary) {
    cachedLibrary = new Map();
    for (const def of PARTS) {
      cachedLibrary.set(def.id, buildPart(def));
    }
  }
  return cachedLibrary;
}

export function getPartGeometry(partId: string): PartGeometryBundle {
  const lib = getPartGeometryLibrary();
  return lib.get(partId) ?? lib.get('brick_2x4')!;
}
