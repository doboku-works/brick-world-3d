import { MAX_HEIGHT, WORLD_SIZE, getRotatedSize, rotateLocalCell } from '../types';
import type {
  HouseConfig,
  HouseFloorStyle,
  HouseRoofStyle,
  HouseRoomPreset,
  HouseSize,
  Rotation,
} from '../types';
import { getPartDef, PART_MAP } from '../data/parts';
import { COLOR_MAP } from '../data/colors';
import type { WorldState } from './worldState';

export interface HouseBrickPlacement {
  partId: string;
  colorId: string;
  x: number;
  y: number;
  z: number;
  rot: Rotation;
}

export interface HouseSizeSpec {
  label: string;
  emoji: string;
  width: number;
  depth: number;
  wallH: number;
  desc: string;
}

export interface HouseChoiceOption<T extends string> {
  id: T;
  label: string;
  emoji: string;
  desc?: string;
}

export interface HouseBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
  wallTopY: number;
  roofStartY: number;
  innerMinX: number;
  innerMaxX: number;
  innerMinZ: number;
  innerMaxZ: number;
  yardMinX: number;
  yardMaxX: number;
  yardMinZ: number;
  yardMaxZ: number;
  doorStartX: number;
  doorCenterX: number;
  doorOutsideX: number;
  doorOutsideZ: number;
  doorInsideX: number;
  doorInsideZ: number;
  centerX: number;
  centerZ: number;
}

export const HOUSE_SIZE_SPECS: Record<HouseSize, HouseSizeSpec> = {
  cozy: {
    label: 'S ふつう',
    emoji: '🏠',
    width: 10,
    depth: 10,
    wallH: 9,
    desc: '8×8の かわいいおへや',
  },
  wide: {
    label: 'M ひろい',
    emoji: '🏡',
    width: 12,
    depth: 10,
    wallH: 9,
    desc: '10×8の ゆったりおへや',
  },
  mansion: {
    label: 'L おおきい',
    emoji: '🏰',
    width: 14,
    depth: 12,
    wallH: 12,
    desc: '12×10の ごうかなおうち',
  },
};

export const HOUSE_ROOF_STYLES: ReadonlyArray<HouseChoiceOption<HouseRoofStyle>> = [
  { id: 'gable', label: 'さんかく', emoji: '🔺', desc: 'えんとつ つき' },
  { id: 'hip', label: 'よつやね', emoji: '🏠', desc: '4ほうこう やね' },
  { id: 'modern', label: 'モダン', emoji: '🏙️', desc: 'おくじょう テラス' },
  { id: 'castle', label: 'おしろ', emoji: '🏰', desc: 'とんがり・はたつき' },
];

export const HOUSE_FLOOR_STYLES: ReadonlyArray<HouseChoiceOption<HouseFloorStyle>> = [
  { id: 'wood', label: 'フローリング', emoji: '🪵' },
  { id: 'checker', label: 'チェック', emoji: '🏁' },
  { id: 'tatami', label: 'たたみ', emoji: '🟩' },
  { id: 'pastel', label: 'パステル', emoji: '🌸' },
  { id: 'stone', label: 'タイル', emoji: '⬜' },
];

export const HOUSE_ROOM_PRESETS: ReadonlyArray<HouseChoiceOption<HouseRoomPreset>> = [
  { id: 'living', label: 'リビング', emoji: '🛋️', desc: 'ソファと だんろ' },
  { id: 'bedroom', label: 'ベッドルーム', emoji: '🛏️', desc: 'ベッドと ピアノ' },
  { id: 'cafe', label: 'カフェふう', emoji: '🍰', desc: 'キッチンと テーブル' },
  { id: 'gaming', label: 'ゲームべや', emoji: '🎮', desc: 'PCつくえと テレビ' },
  { id: 'none', label: 'からっぽ', emoji: '✨', desc: 'じゆうに かざろう' },
];

export const HOUSE_ROOF_COLORS: readonly string[] = [
  'red',
  'dark_red',
  'orange',
  'blue',
  'dark_blue',
  'green',
  'dark_green',
  'pink',
  'purple',
  'brown',
  'dark_gray',
  'gold',
];

export const HOUSE_WALL_COLORS: readonly string[] = [
  'white',
  'tan',
  'sky',
  'mint',
  'pink',
  'lavender',
  'yellow',
  'orange',
  'light_gray',
  'brown',
  'dark_gray',
  'lime',
];

export const HOUSE_DOOR_COLORS: readonly string[] = [
  'brown',
  'dark_brown',
  'red',
  'blue',
  'mint',
  'pink',
  'yellow',
  'green',
  'white',
  'black',
];

export const HOUSE_INNER_WALL_COLORS: readonly string[] = [
  'tan',
  'white',
  'pink',
  'sky',
  'mint',
  'lavender',
  'yellow',
  'light_gray',
  'brown',
  'lime',
];

const YARD_SHELL_PARTS = new Set<string>([
  'plate_1x1',
  'plate_1x2',
  'tile_1x1',
  'tile_1x2',
  'mailbox_1x1',
  'flower_1x1',
  'fence_1x4',
  'bench_1x3',
  'lamp_1x1',
]);

export function createDefaultHouseConfig(originX = 53, originZ = 50): HouseConfig {
  return {
    originX,
    originZ,
    rot: 0,
    size: 'cozy',
    roofStyle: 'gable',
    roofColor: 'red',
    wallColor: 'white',
    trimColor: 'tan',
    doorColor: 'brown',
    floorStyle: 'wood',
    innerWallColor: 'tan',
    hasYard: true,
  };
}

export function clampHouseOrigin(
  originX: number,
  originZ: number,
  size: HouseSize
): { originX: number; originZ: number } {
  const spec = HOUSE_SIZE_SPECS[size];
  return {
    originX: Math.max(2, Math.min(WORLD_SIZE - spec.width - 2, Math.round(originX))),
    originZ: Math.max(2, Math.min(WORLD_SIZE - spec.depth - 4, Math.round(originZ))),
  };
}

export function adjustOriginForResize(
  oldCfg: HouseConfig,
  newSize: HouseSize
): { originX: number; originZ: number } {
  const oldSpec = HOUSE_SIZE_SPECS[oldCfg.size];
  const newSpec = HOUSE_SIZE_SPECS[newSize];
  const oldCenterX = oldCfg.originX + oldSpec.width / 2;
  const oldMaxZ = oldCfg.originZ + oldSpec.depth - 1;
  const rawOriginX = Math.round(oldCenterX - newSpec.width / 2);
  const rawOriginZ = oldMaxZ - newSpec.depth + 1;
  return clampHouseOrigin(rawOriginX, rawOriginZ, newSize);
}

export function getHouseBounds(cfg: HouseConfig): HouseBounds {
  const spec = HOUSE_SIZE_SPECS[cfg.size];
  const minX = cfg.originX;
  const maxX = cfg.originX + spec.width - 1;
  const minZ = cfg.originZ;
  const maxZ = cfg.originZ + spec.depth - 1;
  const wallTopY = spec.wallH;
  const roofStartY = spec.wallH + 1;
  const innerMinX = minX + 1;
  const innerMaxX = maxX - 1;
  const innerMinZ = minZ + 1;
  const innerMaxZ = maxZ - 1;
  const yardMinX = minX;
  const yardMaxX = maxX;
  const yardMinZ = maxZ + 1;
  const yardMaxZ = maxZ + 1;
  const doorStartX = minX + Math.floor((spec.width - 3) / 2);
  const doorCenterX = doorStartX + 1.5;

  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: spec.width,
    depth: spec.depth,
    wallTopY,
    roofStartY,
    innerMinX,
    innerMaxX,
    innerMinZ,
    innerMaxZ,
    yardMinX,
    yardMaxX,
    yardMinZ,
    yardMaxZ,
    doorStartX,
    doorCenterX,
    doorOutsideX: doorCenterX,
    doorOutsideZ: maxZ + 2.5,
    doorInsideX: doorCenterX,
    doorInsideZ: maxZ - 2.0,
    centerX: minX + spec.width * 0.5,
    centerZ: minZ + spec.depth * 0.5,
  };
}

/**
 * Local zero-overlap voxel grid builder guaranteeing 100% valid house & room generation.
 */
class HouseGridBuilder {
  private bricks: HouseBrickPlacement[] = [];
  private occupied = new Set<string>();

  public reserveBox(
    xMin: number,
    xMax: number,
    yMin: number,
    yMax: number,
    zMin: number,
    zMax: number
  ) {
    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) {
        for (let z = zMin; z <= zMax; z++) {
          this.occupied.add(`${x},${y},${z}`);
        }
      }
    }
  }

  public add(
    partId: string,
    colorId: string,
    x: number,
    y: number,
    z: number,
    rot: Rotation = 0
  ): boolean {
    if (!PART_MAP.has(partId)) return false;
    const safeColor = COLOR_MAP.has(colorId) ? colorId : 'white';
    const def = getPartDef(partId);
    const [rx, ry, rz] = getRotatedSize(def.sx, def.sy, def.sz, rot);

    if (
      x < 0 ||
      z < 0 ||
      y < 0 ||
      x + rx > WORLD_SIZE ||
      z + rz > WORLD_SIZE ||
      y + ry > MAX_HEIGHT
    ) {
      return false;
    }

    const keys: string[] = [];
    if (def.footprint) {
      for (const [lx, lz] of def.footprint) {
        const [ox, oz] = rotateLocalCell(lx, lz, def.sx, def.sz, rot);
        for (let dy = 0; dy < def.sy; dy++) {
          keys.push(`${x + ox},${y + dy},${z + oz}`);
        }
      }
    } else {
      for (let dx = 0; dx < rx; dx++) {
        for (let dy = 0; dy < ry; dy++) {
          for (let dz = 0; dz < rz; dz++) {
            keys.push(`${x + dx},${y + dy},${z + dz}`);
          }
        }
      }
    }

    for (const key of keys) {
      if (this.occupied.has(key)) return false;
    }
    for (const key of keys) {
      this.occupied.add(key);
    }

    this.bricks.push({ partId, colorId: safeColor, x, y, z, rot });
    return true;
  }

  /** Greedily fills a horizontal 1-stud-thick wall run along X using standard bricks */
  public fillWallX(z: number, xStart: number, xEnd: number, y: number, colorId: string) {
    let x = xStart;
    while (x <= xEnd) {
      const rem = xEnd - x + 1;
      if (rem >= 6) {
        this.add('brick_1x6', colorId, x, y, z, 1);
        x += 6;
      } else if (rem >= 4) {
        this.add('brick_1x4', colorId, x, y, z, 1);
        x += 4;
      } else if (rem >= 3) {
        this.add('brick_1x3', colorId, x, y, z, 1);
        x += 3;
      } else if (rem >= 2) {
        this.add('brick_1x2', colorId, x, y, z, 1);
        x += 2;
      } else {
        this.add('brick_1x1', colorId, x, y, z, 0);
        x += 1;
      }
    }
  }

  /** Greedily fills a horizontal 1-stud-thick wall run along Z using standard bricks */
  public fillWallZ(x: number, zStart: number, zEnd: number, y: number, colorId: string) {
    let z = zStart;
    while (z <= zEnd) {
      const rem = zEnd - z + 1;
      if (rem >= 6) {
        this.add('brick_1x6', colorId, x, y, z, 0);
        z += 6;
      } else if (rem >= 4) {
        this.add('brick_1x4', colorId, x, y, z, 0);
        z += 4;
      } else if (rem >= 3) {
        this.add('brick_1x3', colorId, x, y, z, 0);
        z += 3;
      } else if (rem >= 2) {
        this.add('brick_1x2', colorId, x, y, z, 0);
        z += 2;
      } else {
        this.add('brick_1x1', colorId, x, y, z, 0);
        z += 1;
      }
    }
  }

  public build(): HouseBrickPlacement[] {
    return this.bricks;
  }
}

function addFloor(g: HouseGridBuilder, cfg: HouseConfig, bounds: HouseBounds) {
  const { minX, maxX, minZ, maxZ, width, depth, innerMinX, innerMaxX, innerMinZ, innerMaxZ } =
    bounds;

  if (cfg.floorStyle === 'wood') {
    for (let dz = 0; dz < depth; dz++) {
      const z = minZ + dz;
      if (dz % 2 === 0) {
        for (let dx = 0; dx < width; dx += 2) {
          const col = (dx / 2 + dz) % 2 === 0 ? 'tan' : 'brown';
          g.add('tile_1x2', col, minX + dx, 0, z, 1);
        }
      } else {
        g.add('tile_1x1', 'brown', minX, 0, z, 0);
        for (let dx = 1; dx < width - 1; dx += 2) {
          const col = ((dx - 1) / 2 + dz) % 2 === 0 ? 'tan' : 'brown';
          g.add('tile_1x2', col, minX + dx, 0, z, 1);
        }
        g.add('tile_1x1', 'tan', maxX, 0, z, 0);
      }
    }
    return;
  }

  if (cfg.floorStyle === 'tatami') {
    // Wall-base wood frame along outer edge
    for (let x = minX; x <= maxX; x += 2) {
      g.add('tile_1x2', 'dark_brown', x, 0, minZ, 1);
      g.add('tile_1x2', 'dark_brown', x, 0, maxZ, 1);
    }
    for (let z = minZ + 1; z <= maxZ - 1; z += 2) {
      g.add('tile_1x2', 'dark_brown', minX, 0, z, 0);
      g.add('tile_1x2', 'dark_brown', maxX, 0, z, 0);
    }
    // Dark green tatami border inside the walls
    for (let x = innerMinX; x <= innerMaxX; x += 2) {
      g.add('tile_1x2', 'dark_green', x, 0, innerMinZ, 1);
      g.add('tile_1x2', 'dark_green', x, 0, innerMaxZ, 1);
    }
    for (let z = innerMinZ + 1; z <= innerMaxZ - 1; z += 2) {
      g.add('tile_1x2', 'dark_green', innerMinX, 0, z, 0);
      g.add('tile_1x2', 'dark_green', innerMaxX, 0, z, 0);
    }
    // Bright lime tatami center mats
    for (let x = innerMinX + 1; x <= innerMaxX - 1; x += 2) {
      for (let z = innerMinZ + 1; z <= innerMaxZ - 1; z += 2) {
        g.add('tile_2x2', 'lime', x, 0, z, 0);
      }
    }
    return;
  }

  // Tile 2x2 grid patterns: checker, pastel, stone
  const pastelPalette = ['pink', 'white', 'mint'];
  for (let dx = 0; dx < width; dx += 2) {
    for (let dz = 0; dz < depth; dz += 2) {
      const ix = dx / 2;
      const iz = dz / 2;
      let col = 'white';
      if (cfg.floorStyle === 'checker') {
        col = (ix + iz) % 2 === 0 ? 'white' : 'sky';
      } else if (cfg.floorStyle === 'pastel') {
        col = pastelPalette[(ix + iz) % pastelPalette.length];
      } else {
        col = (ix + iz) % 2 === 0 ? 'light_gray' : 'white';
      }
      g.add('tile_2x2', col, minX + dx, 0, minZ + dz, 0);
    }
  }
}

function addWallSpanWithCenteredWindowX(
  g: HouseGridBuilder,
  z: number,
  xStart: number,
  xEnd: number,
  y: number,
  wallColor: string
) {
  const len = xEnd - xStart + 1;
  if (len < 2) {
    g.fillWallX(z, xStart, xEnd, y, wallColor);
    return;
  }
  const winX = xStart + Math.floor((len - 2) / 2);
  if (winX > xStart) {
    g.fillWallX(z, xStart, winX - 1, y, wallColor);
  }
  g.add('window_1x2', 'white', winX, y, z, 1);
  if (winX + 2 <= xEnd) {
    g.fillWallX(z, winX + 2, xEnd, y, wallColor);
  }
}

function addWalls(g: HouseGridBuilder, cfg: HouseConfig, bounds: HouseBounds) {
  const { minX, maxX, minZ, maxZ, width, depth, wallTopY, doorStartX } = bounds;
  const isMansion = wallTopY >= 12;

  // 4 corner trim pillars all the way to wallTopY
  for (let y = 1; y <= wallTopY; y += 3) {
    g.add('brick_1x1', cfg.trimColor, minX, y, minZ, 0);
    g.add('brick_1x1', cfg.trimColor, maxX, y, minZ, 0);
    g.add('brick_1x1', cfg.trimColor, minX, y, maxZ, 0);
    g.add('brick_1x1', cfg.trimColor, maxX, y, maxZ, 0);
  }

  // ---- Front wall (z = maxZ) ----
  // Passable doorway centered at doorStartX (y = 1..6)
  g.add('door_1x3', cfg.doorColor, doorStartX, 1, maxZ, 1);

  const leftFrontEnd = doorStartX - 1;
  const rightFrontStart = doorStartX + 3;

  // Lower course (y = 1..3) flanking door
  g.fillWallX(maxZ, minX + 1, leftFrontEnd, 1, cfg.wallColor);
  g.fillWallX(maxZ, rightFrontStart, maxX - 1, 1, cfg.wallColor);

  // Mid course (y = 4..6) with flanking windows (keep a crisp wall pier next to right of door)
  addWallSpanWithCenteredWindowX(g, maxZ, minX + 1, leftFrontEnd, 4, cfg.wallColor);
  if (maxX - 1 - rightFrontStart + 1 === 3) {
    // Cozy right side (3 studs): 1 wall pier beside door + 2-wide window
    g.add('brick_1x1', cfg.wallColor, rightFrontStart, 4, maxZ, 0);
    g.add('window_1x2', 'white', rightFrontStart + 1, 4, maxZ, 1);
  } else {
    addWallSpanWithCenteredWindowX(g, maxZ, rightFrontStart, maxX - 1, 4, cfg.wallColor);
  }

  // Upper course (y = 7..9)
  if (isMansion) {
    addWallSpanWithCenteredWindowX(g, maxZ, minX + 1, leftFrontEnd, 7, cfg.wallColor);
    g.fillWallX(maxZ, doorStartX, doorStartX + 2, 7, cfg.wallColor);
    addWallSpanWithCenteredWindowX(g, maxZ, rightFrontStart, maxX - 1, 7, cfg.wallColor);
    // Top frieze course (y = 10..12)
    g.fillWallX(maxZ, minX + 1, maxX - 1, 10, cfg.wallColor);
  } else {
    g.fillWallX(maxZ, minX + 1, maxX - 1, 7, cfg.wallColor);
  }

  // ---- Back wall (z = minZ): accent wallpaper in innerWallColor + big window ----
  const backWinX = minX + Math.floor((width - 4) / 2);
  g.add('window_1x4', 'white', backWinX, 1, minZ, 1);
  for (const y of [1, 4]) {
    g.fillWallX(minZ, minX + 1, backWinX - 1, y, cfg.innerWallColor);
    g.fillWallX(minZ, backWinX + 4, maxX - 1, y, cfg.innerWallColor);
  }
  if (isMansion) {
    addWallSpanWithCenteredWindowX(g, minZ, minX + 1, backWinX - 1, 7, cfg.innerWallColor);
    g.fillWallX(minZ, backWinX, backWinX + 3, 7, cfg.innerWallColor);
    addWallSpanWithCenteredWindowX(g, minZ, backWinX + 4, maxX - 1, 7, cfg.innerWallColor);
    g.fillWallX(minZ, minX + 1, maxX - 1, 10, cfg.innerWallColor);
  } else {
    g.fillWallX(minZ, minX + 1, maxX - 1, 7, cfg.innerWallColor);
  }

  // ---- Left (x = minX) & Right (x = maxX) walls ----
  const sideWinZ = minZ + Math.floor((depth - 4) / 2);
  for (const wx of [minX, maxX]) {
    g.add('window_1x4', 'white', wx, 1, sideWinZ, 0);
    // Back-corner accent strip (z = minZ + 1) wraps innerWallColor smoothly inside
    for (let y = 1; y <= wallTopY; y += 3) {
      g.add('brick_1x1', cfg.innerWallColor, wx, y, minZ + 1, 0);
    }
    for (const y of [1, 4]) {
      if (minZ + 2 <= sideWinZ - 1) {
        g.fillWallZ(wx, minZ + 2, sideWinZ - 1, y, cfg.wallColor);
      }
      g.fillWallZ(wx, sideWinZ + 4, maxZ - 1, y, cfg.wallColor);
    }
    if (isMansion) {
      // Bright clerestory window centered at y = 7..9
      const clereZ = sideWinZ + 1;
      g.fillWallZ(wx, minZ + 2, clereZ - 1, 7, cfg.wallColor);
      g.add('window_1x2', 'white', wx, 7, clereZ, 0);
      g.fillWallZ(wx, clereZ + 2, maxZ - 1, 7, cfg.wallColor);
      g.fillWallZ(wx, minZ + 2, maxZ - 1, 10, cfg.wallColor);
    } else {
      g.fillWallZ(wx, minZ + 2, maxZ - 1, 7, cfg.wallColor);
    }
  }
}

function addGableRoof(g: HouseGridBuilder, cfg: HouseConfig, bounds: HouseBounds) {
  const { minX, maxX, minZ, maxZ, depth, roofStartY } = bounds;
  const layers = depth / 2 - 1; // 4 for depth=10, 5 for depth=12

  for (let layer = 0; layer < layers; layer++) {
    const y = roofStartY + layer * 3;
    const northZ = minZ + layer;
    const southZ = maxZ - 1 - layer;

    for (let x = minX; x <= maxX - 1; x += 2) {
      g.add('slope_2x2', cfg.roofColor, x, y, northZ, 2);
      g.add('slope_2x2', cfg.roofColor, x, y, southZ, 0);
    }

    // Gable end triangles on left (minX) and right (maxX)
    const gableStartZ = northZ + 2;
    const gableEndZ = southZ - 1;
    if (gableStartZ <= gableEndZ) {
      for (const gx of [minX, maxX]) {
        if (layer === 1 && gableEndZ - gableStartZ + 1 >= 4) {
          const midZ = gableStartZ + Math.floor((gableEndZ - gableStartZ + 1 - 2) / 2);
          g.fillWallZ(gx, gableStartZ, midZ - 1, y, cfg.wallColor);
          g.add('window_1x2', 'white', gx, y, midZ, 0);
          g.fillWallZ(gx, midZ + 2, gableEndZ, y, cfg.wallColor);
        } else {
          g.fillWallZ(gx, gableStartZ, gableEndZ, y, cfg.wallColor);
        }
      }
    }
  }

  // Ridge cap tiles along the peak
  const ridgeY = roofStartY + layers * 3;
  const ridgeZ = minZ + layers;
  let rx = minX;
  while (rx <= maxX) {
    const rem = maxX - rx + 1;
    if (rem >= 4) {
      g.add('tile_2x4', cfg.roofColor, rx, ridgeY, ridgeZ, 1);
      rx += 4;
    } else {
      g.add('tile_2x2', cfg.roofColor, rx, ridgeY, ridgeZ, 0);
      rx += 2;
    }
  }

  // Cute brick chimney rising cleanly from the back-right slope
  const chimX = maxX - 2;
  const chimZ = minZ + 1;
  const chimBaseY = roofStartY + 6;
  const chimCourses = depth >= 12 ? 3 : 2;
  for (let i = 0; i < chimCourses; i++) {
    g.add('brick_1x1', 'brown', chimX, chimBaseY + i * 3, chimZ, 0);
  }
  g.add('tile_1x1', 'dark_gray', chimX, chimBaseY + chimCourses * 3, chimZ, 0);
}

function addHipRoof(g: HouseGridBuilder, cfg: HouseConfig, bounds: HouseBounds) {
  let x0 = bounds.minX;
  let x1 = bounds.maxX;
  let z0 = bounds.minZ;
  let z1 = bounds.maxZ;
  let y = bounds.roofStartY;

  while (x1 - x0 + 1 >= 4 && z1 - z0 + 1 >= 4) {
    // 4 hip corners (verified against slope_corner peak at -X, -Z sloping toward +X, +Z at rot=0)
    g.add('slope_corner', cfg.roofColor, x0, y, z0, 2); // NW: slopes -X, -Z
    g.add('slope_corner', cfg.roofColor, x1 - 1, y, z0, 3); // NE: slopes +X, -Z
    g.add('slope_corner', cfg.roofColor, x0, y, z1 - 1, 1); // SW: slopes -X, +Z
    g.add('slope_corner', cfg.roofColor, x1 - 1, y, z1 - 1, 0); // SE: slopes +X, +Z

    // North & South slopes between corners
    for (let x = x0 + 2; x <= x1 - 2; x += 2) {
      g.add('slope_2x2', cfg.roofColor, x, y, z0, 2); // slopes -Z
      g.add('slope_2x2', cfg.roofColor, x, y, z1 - 1, 0); // slopes +Z
    }

    // West & East slopes between corners
    for (let z = z0 + 2; z <= z1 - 2; z += 2) {
      g.add('slope_2x2', cfg.roofColor, x0, y, z, 1); // slopes -X
      g.add('slope_2x2', cfg.roofColor, x1 - 1, y, z, 3); // slopes +X
    }

    x0 += 1;
    x1 -= 1;
    z0 += 1;
    z1 -= 1;
    y += 3;
  }

  // Top ridge / finial cap
  const remW = x1 - x0 + 1;
  const remD = z1 - z0 + 1;
  if (remW === 2 && remD === 2) {
    g.add('pyramid_2x2', cfg.roofColor, x0, y, z0, 0);
  } else {
    let cx = x0;
    while (cx <= x1) {
      const rem = x1 - cx + 1;
      if (rem >= 4 && remD >= 2) {
        g.add('tile_2x4', cfg.roofColor, cx, y, z0, 1);
        cx += 4;
      } else {
        g.add('tile_2x2', cfg.roofColor, cx, y, z0, 0);
        cx += 2;
      }
    }
  }
}

function addModernRoof(g: HouseGridBuilder, cfg: HouseConfig, bounds: HouseBounds) {
  const { minX, maxX, minZ, maxZ, width, depth, roofStartY } = bounds;

  // Flat roof deck with bright center skylight
  const skyMinDx = width === 10 ? 2 : 4;
  const skyMaxDx = width === 10 ? 6 : width === 12 ? 6 : 8;
  const skyMinDz = 4;
  const skyMaxDz = depth >= 12 ? 6 : 4;

  for (let dx = 0; dx < width; dx += 2) {
    for (let dz = 0; dz < depth; dz += 2) {
      const isSkylight =
        dx >= skyMinDx && dx <= skyMaxDx && dz >= skyMinDz && dz <= skyMaxDz;
      g.add(
        'plate_2x2',
        isSkylight ? 'trans_clear' : cfg.roofColor,
        minX + dx,
        roofStartY,
        minZ + dz,
        0
      );
    }
  }

  // Perimeter terrace corner posts + warm patio lamps
  const railY = roofStartY + 1;
  g.add('brick_1x1', cfg.roofColor, minX, railY, minZ, 0);
  g.add('brick_1x1', cfg.roofColor, maxX, railY, minZ, 0);
  g.add('brick_1x1', cfg.roofColor, minX, railY, maxZ, 0);
  g.add('brick_1x1', cfg.roofColor, maxX, railY, maxZ, 0);
  g.add('lamp_1x1', 'glow_yellow', minX, railY + 3, maxZ, 0);
  g.add('lamp_1x1', 'glow_yellow', maxX, railY + 3, maxZ, 0);

  // Crisp terrace fence railings along all 4 edges
  const addRailSpanX = (z: number) => {
    const span = width - 2; // 8, 10, or 12
    const pad = span % 4 === 2 ? 1 : 0;
    if (pad) {
      g.add('brick_1x1', cfg.roofColor, minX + 1, railY, z, 0);
      g.add('brick_1x1', cfg.roofColor, maxX - 1, railY, z, 0);
    }
    for (let x = minX + 1 + pad; x <= maxX - 1 - pad; x += 4) {
      g.add('fence_1x4', 'white', x, railY, z, 1);
    }
  };
  const addRailSpanZ = (x: number) => {
    const span = depth - 2; // 8 or 10
    const pad = span % 4 === 2 ? 1 : 0;
    if (pad) {
      g.add('brick_1x1', cfg.roofColor, x, railY, minZ + 1, 0);
      g.add('brick_1x1', cfg.roofColor, x, railY, maxZ - 1, 0);
    }
    for (let z = minZ + 1 + pad; z <= maxZ - 1 - pad; z += 4) {
      g.add('fence_1x4', 'white', x, railY, z, 0);
    }
  };

  addRailSpanX(minZ);
  addRailSpanX(maxZ);
  addRailSpanZ(minX);
  addRailSpanZ(maxX);
}

function addCastleRoof(g: HouseGridBuilder, cfg: HouseConfig, bounds: HouseBounds) {
  const { minX, maxX, minZ, maxZ, width, depth, roofStartY } = bounds;

  // Stone flat roof deck
  for (let dx = 0; dx < width; dx += 2) {
    for (let dz = 0; dz < depth; dz += 2) {
      g.add('plate_2x2', 'dark_gray', minX + dx, roofStartY, minZ + dz, 0);
    }
  }

  // 4 corner turrets with conical spires & royal flags
  const turretY = roofStartY + 1;
  const turretCorners: Array<[number, number]> = [
    [minX, minZ],
    [maxX - 1, minZ],
    [minX, maxZ - 1],
    [maxX - 1, maxZ - 1],
  ];
  for (const [tx, tz] of turretCorners) {
    g.add('brick_2x2', cfg.trimColor, tx, turretY, tz, 0);
    g.add('cone_2x2', cfg.roofColor, tx, turretY + 3, tz, 0);
  }

  // Flags on front turrets (and rear turrets on mansion), strictly inside footprint
  const flagY = turretY + 7;
  g.add('flag_1x2', 'yellow', minX, flagY, maxZ - 1, 0);
  g.add('flag_1x2', 'red', maxX, flagY, maxZ - 1, 0);
  if (width >= 14) {
    g.add('flag_1x2', 'sky', minX, flagY, minZ, 0);
    g.add('flag_1x2', 'yellow', maxX, flagY, minZ, 0);
  }

  // Crenellated battlements every 2 studs around perimeter between turrets
  for (let x = minX + 2; x <= maxX - 2; x += 2) {
    g.add('brick_1x1', cfg.roofColor, x, turretY, minZ, 0);
    g.add('brick_1x1', cfg.roofColor, x, turretY, maxZ, 0);
  }
  for (let z = minZ + 2; z <= maxZ - 2; z += 2) {
    g.add('brick_1x1', cfg.roofColor, minX, turretY, z, 0);
    g.add('brick_1x1', cfg.roofColor, maxX, turretY, z, 0);
  }
}

function addFrontYard(g: HouseGridBuilder, cfg: HouseConfig, bounds: HouseBounds) {
  const { minX, maxX, maxZ, doorStartX } = bounds;
  const yardZ = maxZ + 1;

  // Smooth 1-plate doorstep directly in front of the 3-stud doorway (clear walkable entry!)
  g.add('tile_1x2', 'tan', doorStartX, 0, yardZ, 1);
  g.add('tile_1x1', 'tan', doorStartX + 2, 0, yardZ, 0);

  // Cute mailbox right beside the front path (faces +Z at rot=0)
  g.add('mailbox_1x1', cfg.roofColor, doorStartX + 3, 0, yardZ, 0);

  // Left side of front yard (minX .. doorStartX - 1)
  const leftWidth = doorStartX - minX;
  if (leftWidth >= 5) {
    g.add('flower_1x1', 'pink', minX, 0, yardZ, 0);
    g.add('bench_1x3', 'brown', minX + 1, 0, yardZ, 1);
    g.add('flower_1x1', 'yellow', minX + 4, 0, yardZ, 0);
  } else if (leftWidth >= 4) {
    g.add('bench_1x3', 'brown', minX, 0, yardZ, 1);
    g.add('flower_1x1', 'pink', minX + 3, 0, yardZ, 0);
  } else {
    g.add('flower_1x1', 'pink', minX, 0, yardZ, 0);
    g.add('flower_1x1', 'yellow', minX + 1, 0, yardZ, 0);
    g.add('flower_1x1', 'sky', minX + 2, 0, yardZ, 0);
  }

  // Right side of front yard (doorStartX + 4 .. maxX)
  const rightStart = doorStartX + 4;
  const rightWidth = maxX - rightStart + 1;
  if (rightWidth >= 5) {
    g.add('flower_1x1', 'pink', rightStart, 0, yardZ, 0);
    g.add('fence_1x4', 'white', rightStart + 1, 0, yardZ, 1);
  } else if (rightWidth >= 4) {
    g.add('fence_1x4', 'white', rightStart, 0, yardZ, 1);
  } else {
    g.add('flower_1x1', 'yellow', rightStart + 1, 0, yardZ, 0);
    g.add('flower_1x1', 'pink', maxX, 0, yardZ, 0);
  }
}

export function buildHouseShellBricks(cfg: HouseConfig): HouseBrickPlacement[] {
  const g = new HouseGridBuilder();
  const bounds = getHouseBounds(cfg);

  // 1) Floor plates (y = 0)
  addFloor(g, cfg, bounds);

  // 2) Walls (y = 1 .. wallTopY)
  addWalls(g, cfg, bounds);

  // 3) Roof (y >= roofStartY)
  switch (cfg.roofStyle) {
    case 'gable':
      addGableRoof(g, cfg, bounds);
      break;
    case 'hip':
      addHipRoof(g, cfg, bounds);
      break;
    case 'modern':
      addModernRoof(g, cfg, bounds);
      break;
    case 'castle':
      addCastleRoof(g, cfg, bounds);
      break;
  }

  // 4) Front yard (strictly at z = maxZ + 1, y = 0)
  if (cfg.hasYard) {
    addFrontYard(g, cfg, bounds);
  }

  return g.build();
}

export function buildRoomPresetFurniture(
  cfg: HouseConfig,
  preset: HouseRoomPreset
): HouseBrickPlacement[] {
  if (preset === 'none') return [];

  const g = new HouseGridBuilder();
  const bounds = getHouseBounds(cfg);
  const { innerMinX: ix0, innerMaxX: ix1, innerMinZ: iz0, innerMaxZ: iz1, doorStartX } = bounds;
  const innerW = ix1 - ix0 + 1;
  const innerD = iz1 - iz0 + 1;

  // Keep a clear 3-stud entrance corridor directly inside the front door so walking in is always effortless!
  g.reserveBox(doorStartX, doorStartX + 2, 1, 6, iz1 - 1, iz1);

  if (preset === 'living') {
    // Warm glowing fireplace & TV along the back wall
    g.add('fireplace_2x3', 'light_gray', ix0, 1, iz0, 1); // faces +Z
    g.add('tv_1x3', 'dark_gray', ix1 - 2, 1, iz0, 1); // faces +Z
    g.add('potted_plant_1x1', 'pink', ix0 + 3, 1, iz0, 0);

    // Cozy sofa + rug + coffee table + glowing lamp
    g.add('sofa_2x3', 'mint', ix0, 1, iz0 + 3, 0); // faces +X
    g.add('rug_2x3', 'lavender', ix0 + 2, 1, iz0 + 3, 1); // 3 wide x 2 deep
    g.add('table_2x2', 'tan', ix0 + 3, 2, iz0 + 3, 0); // sits cleanly on top of the rug!
    g.add('table_lamp_1x1', 'yellow', ix0 + 4, 4, iz0 + 3, 0); // warm lamp on table
    g.add('chair_1x1', 'orange', ix0 + 5, 1, iz0 + 3, 1); // faces -X toward table

    // Bookshelf in south-right corner + corner potted plant beside door
    g.add('bookshelf_1x3', 'brown', ix1, 1, iz1 - 2, 2); // faces -X
    g.add('potted_plant_1x1', 'orange', ix0, 1, iz1, 0);

    // Extra luxury pieces on wider / mansion rooms
    if (innerW >= 10) {
      g.add('piano_2x3', 'dark_brown', ix1 - 1, 1, iz0 + 2, 2); // faces -X
      g.add('chair_1x1', 'brown', ix1 - 2, 1, iz0 + 3, 3); // faces +X
    }
    if (innerD >= 10) {
      g.add('chest_2x2', 'brown', ix0, 1, iz0 + 7, 0);
      g.add('potted_plant_1x1', 'green', ix1 - 1, 1, iz1, 0);
    }
  } else if (preset === 'bedroom') {
    // Cozy bed + bedside table with glowing lamp
    g.add('bed_2x3', 'pink', ix0, 1, iz0, 0); // headboard at north wall, faces +Z
    g.add('table_2x2', 'white', ix0 + 2, 1, iz0, 0);
    g.add('table_lamp_1x1', 'yellow', ix0 + 2, 3, iz0, 0);

    // Bookshelf & piano music nook
    g.add('bookshelf_1x3', 'brown', ix1 - 2, 1, iz0, 1); // faces +Z
    g.add('piano_2x3', 'dark_brown', ix1 - 1, 1, iz0 + 2, 2); // faces -X
    g.add('chair_1x1', 'brown', ix1 - 2, 1, iz0 + 3, 3); // faces +X

    // Study desk & pastel center rug
    g.add('desk_2x3', 'white', ix0, 1, iz0 + 4, 0); // faces +X
    g.add('chair_1x1', 'sky', ix0 + 2, 1, iz0 + 5, 1); // faces -X
    g.add('rug_2x3', 'pink', ix0 + 2, 1, iz0 + 2, 1);

    // Potted plants in south corners
    g.add('potted_plant_1x1', 'orange', ix0, 1, iz1, 0);
    g.add('potted_plant_1x1', 'pink', ix1, 1, iz1, 0);

    if (innerW >= 10) {
      g.add('chest_2x2', 'brown', ix1 - 2, 1, iz1 - 1, 0);
      g.add('sofa_2x3', 'lavender', ix0 + 4, 1, iz0, 1); // faces +Z
    }
    if (innerD >= 10) {
      g.add('bed_2x3', 'sky', ix1 - 2, 1, iz0 + 6, 1); // guest bed facing -X
    }
  } else if (preset === 'cafe') {
    // Full café kitchen counter & fridge along the back wall
    g.add('kitchen_1x3', 'white', ix0, 1, iz0, 1); // faces +Z
    g.add('kitchen_1x3', 'mint', ix0 + 3, 1, iz0, 1); // faces +Z
    g.add('fridge_2x2', 'sky', ix1 - 1, 1, iz0, 0); // faces +Z

    // Left café table set with flowers & warm lamp
    g.add('table_2x2', 'tan', ix0, 1, iz0 + 3, 0);
    g.add('flower_1x1', 'pink', ix0, 3, iz0 + 3, 0);
    g.add('table_lamp_1x1', 'yellow', ix0 + 1, 3, iz0 + 4, 0);
    g.add('chair_1x1', 'orange', ix0 + 2, 1, iz0 + 3, 1); // faces -X
    g.add('chair_1x1', 'orange', ix0, 1, iz0 + 5, 2); // faces -Z

    // Right café table set with flowers & warm lamp
    g.add('table_2x2', 'tan', ix1 - 1, 1, iz0 + 3, 0);
    g.add('flower_1x1', 'yellow', ix1, 3, iz0 + 3, 0);
    g.add('table_lamp_1x1', 'orange', ix1 - 1, 3, iz0 + 4, 0);
    g.add('chair_1x1', 'mint', ix1 - 2, 1, iz0 + 3, 3); // faces +X
    g.add('chair_1x1', 'mint', ix1, 1, iz0 + 5, 2); // faces -Z

    // Center runner rug & doorway greenery
    g.add('rug_2x3', 'red', ix0 + 3, 1, iz0 + 2, 0);
    g.add('potted_plant_1x1', 'orange', ix0, 1, iz1, 0);
    g.add('potted_plant_1x1', 'green', ix1, 1, iz1, 0);

    if (innerW >= 12) {
      g.add('bookshelf_1x3', 'brown', ix0 + 6, 1, iz0, 1); // café pastry & menu shelf
    } else if (innerW >= 10) {
      g.add('table_2x2', 'white', ix0 + 6, 1, iz0, 0); // pastry counter between kitchen & fridge
      g.add('table_lamp_1x1', 'yellow', ix0 + 6, 3, iz0, 0);
    }
    if (innerD >= 10) {
      g.add('bench_1x3', 'brown', ix0, 1, iz0 + 6, 0); // faces +X
      g.add('fireplace_2x3', 'brown', ix1 - 1, 1, iz0 + 6, 2); // warm café hearth facing -X
    }
  } else if (preset === 'gaming') {
    // Neon PC desk + big TV entertainment wall
    g.add('lamp_1x1', 'glow_cyan', ix0, 1, iz0, 0);
    g.add('desk_2x3', 'dark_gray', ix0 + 1, 1, iz0, 1); // faces +Z
    g.add('chair_1x1', 'red', ix0 + 2, 1, iz0 + 2, 2); // faces -Z toward PC
    g.add('table_lamp_1x1', 'glow_pink', ix0 + 4, 1, iz0, 0);
    g.add('tv_1x3', 'black', ix1 - 2, 1, iz0, 1); // faces +Z

    // Gaming lounge rug & sofa facing the TV
    g.add('rug_2x3', 'sky', ix1 - 3, 1, iz0 + 2, 1);
    g.add('sofa_2x3', 'purple', ix1 - 2, 1, iz0 + 4, 3); // faces -Z toward TV

    // Game shelf & snack mini-fridge on left wall
    g.add('bookshelf_1x3', 'blue', ix0, 1, iz0 + 3, 0); // faces +X
    g.add('fridge_2x2', 'dark_gray', ix0, 1, iz1 - 1, 3); // faces +X
    g.add('table_lamp_1x1', 'glow_cyan', ix1, 1, iz1, 0);
    g.add('potted_plant_1x1', 'green', ix1 - 1, 1, iz1, 0);

    if (innerW >= 10) {
      g.add('table_2x2', 'dark_gray', ix0 + 4, 1, iz0 + 4, 0);
      g.add('lamp_1x1', 'glow_yellow', ix0 + 4, 3, iz0 + 4, 0);
    }
    if (innerD >= 10) {
      g.add('desk_2x3', 'blue', ix1 - 1, 1, iz0 + 6, 2); // 2nd co-op PC desk facing -X
      g.add('chair_1x1', 'sky', ix1 - 2, 1, iz0 + 7, 3); // faces +X
      g.add('chest_2x2', 'purple', ix0 + 2, 1, iz0 + 6, 0);
    }
  }

  return g.build();
}

export function collectShellBrickIds(world: WorldState, cfg: HouseConfig): number[] {
  const bounds = getHouseBounds(cfg);
  const ids: number[] = [];

  for (const b of world.getAllBricks()) {
    const def = getPartDef(b.partId);
    const [rx, , rz] = getRotatedSize(def.sx, def.sy, def.sz, b.rot);
    const bMaxX = b.x + rx - 1;
    const bMaxZ = b.z + rz - 1;

    const insideFootprint =
      b.x >= bounds.minX &&
      bMaxX <= bounds.maxX &&
      b.z >= bounds.minZ &&
      bMaxZ <= bounds.maxZ;

    if (insideFootprint) {
      // Floor (y === 0) or Roof (y >= roofStartY)
      if (b.y === 0 || b.y >= bounds.roofStartY) {
        ids.push(b.id);
        continue;
      }
      // Outer perimeter walls (y = 1 .. wallTopY) — strictly excludes interior furniture!
      const touchesOuterWall =
        b.x === bounds.minX ||
        bMaxX === bounds.maxX ||
        b.z === bounds.minZ ||
        bMaxZ === bounds.maxZ;
      if (touchesOuterWall && b.y >= 1 && b.y <= bounds.wallTopY) {
        ids.push(b.id);
        continue;
      }
    }

    // Front yard bricks strictly along z = maxZ + 1 at y = 0 (only managed when hasYard is ON)
    if (
      cfg.hasYard &&
      b.y === 0 &&
      b.x >= bounds.minX &&
      bMaxX <= bounds.maxX &&
      b.z === bounds.maxZ + 1 &&
      bMaxZ === bounds.maxZ + 1 &&
      YARD_SHELL_PARTS.has(b.partId)
    ) {
      ids.push(b.id);
    }
  }

  return ids;
}

export function collectInteriorBrickIds(world: WorldState, cfg: HouseConfig): number[] {
  const bounds = getHouseBounds(cfg);
  const ids: number[] = [];

  for (const b of world.getAllBricks()) {
    const def = getPartDef(b.partId);
    const [rx, , rz] = getRotatedSize(def.sx, def.sy, def.sz, b.rot);
    const bMaxX = b.x + rx - 1;
    const bMaxZ = b.z + rz - 1;

    if (
      b.x >= bounds.innerMinX &&
      bMaxX <= bounds.innerMaxX &&
      b.z >= bounds.innerMinZ &&
      bMaxZ <= bounds.innerMaxZ &&
      b.y >= 1 &&
      b.y < bounds.roofStartY
    ) {
      ids.push(b.id);
    }
  }

  return ids;
}

export function getCutawayBrickIds(world: WorldState, cfg: HouseConfig): Set<number> {
  const bounds = getHouseBounds(cfg);
  const hidden = new Set<number>();

  for (const b of world.getAllBricks()) {
    const def = getPartDef(b.partId);
    const [rx, , rz] = getRotatedSize(def.sx, def.sy, def.sz, b.rot);
    const bMaxX = b.x + rx - 1;
    const bMaxZ = b.z + rz - 1;

    if (
      b.x >= bounds.minX &&
      bMaxX <= bounds.maxX &&
      b.z >= bounds.minZ &&
      bMaxZ <= bounds.maxZ &&
      b.y >= bounds.roofStartY
    ) {
      hidden.add(b.id);
    }
  }

  return hidden;
}
