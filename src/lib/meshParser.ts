import JSZip from 'jszip';
import * as THREE from 'three';
import {
  packObjectsOntoPlates,
  type PlatePackingOptions,
} from '../../shared/pricing';

export interface Slicer3mfFilament {
  slotId: string;
  type: string;
  colorHex: string;
  usedGrams: number;
}

export interface SlotSwapTransition {
  fromSlot: number;
  toSlot: number;
  count: number;
}

export interface Slicer3mfMetadata {
  source: 'bambu-3mf';
  totalWeightGrams: number;
  totalPrintSeconds: number;
  plateCount: number;
  filaments: Slicer3mfFilament[];
  /** Print sequence saved in Bambu Studio project settings (default: by layer) */
  printSequence?: 'by_layer' | 'by_object';
  /** Exact filament swap count parsed from Metadata/plate_*.gcode */
  gcodeSwapCount?: number;
  /** Exact fromSlot→toSlot transitions parsed from Metadata/plate_*.gcode */
  gcodeTransitions?: SlotSwapTransition[];
  /** Exact flush extrusion grams parsed from ; FLUSH_START .. ; FLUSH_END in plate_*.gcode */
  gcodeFlushGrams?: number;
  /** Exact prime tower extrusion grams parsed from plate_*.gcode */
  gcodePrimeTowerGrams?: number;
  /** Exact Z height (mm) of the last tool change in plate_*.gcode */
  gcodeLastSwapHeightMm?: number;
  /** Exact model printing seconds parsed from `; model printing time:` in plate_*.gcode */
  gcodeModelPrintSeconds?: number;
  /** Exact startup prepare seconds (`total estimated time` - `model printing time`) from plate_*.gcode */
  gcodePrepareSeconds?: number;
  /** Exact AMS swap + unload/load + pulsatile flush seconds measured from plate_*.gcode */
  gcodeSwapAndFlushSeconds?: number;
  /** Exact prime tower print seconds measured from `; FEATURE: Prime tower` in plate_*.gcode */
  gcodePrimeTowerSeconds?: number;
}

export interface Painted3mfSwapSummary {
  totalSwaps: number;
  lastSwapHeightMm: number;
  activeSlots: number[];
  transitions: SlotSwapTransition[];
}

export interface ProjectPrintSettings {
  layerHeightMm?: number;
  infillPercent?: number;
  infillPattern?: 'gyroid' | 'grid' | 'crosshatch' | 'cubic' | 'honeycomb' | 'rectilinear' | 'lightning';
  wallLoops?: number;
  supports?: boolean;
}

export interface ZipPartOption {
  id: string;
  label: string;
  model: ParsedModel;
}

export interface ZipArchiveContext {
  archiveName: string;
  parts: ZipPartOption[];
  activePartId: string;
}

export type ComponentHierarchy = 'single' | 'parts' | 'objects';

export interface ModelComponent {
  id: string;
  name: string;
  geometry: THREE.BufferGeometry;
  volumeCm3: number;
  dimensionsMm?: {
    x: number;
    y: number;
    z: number;
  };
  zRangeMm?: {
    min: number;
    max: number;
  };
  defaultSlotIndex?: number;
}

export interface PlateThumbnailEntry {
  plateIndex: number;
  dataUrl: string;
}

export interface ParsedModel {
  fileName: string;
  format: 'STL' | '3MF' | 'OBJ' | 'ZIP' | 'SAMPLE';
  geometry: THREE.BufferGeometry;
  volumeCm3: number;
  surfaceAreaCm2: number;
  dimensionsMm: {
    x: number;
    y: number;
    z: number;
  };
  triangleCount: number;
  componentHierarchy?: ComponentHierarchy;
  components?: ModelComponent[];
  detectedShells?: ModelComponent[];
  originalAssembled?: {
    geometry: THREE.BufferGeometry;
    dimensionsMm: { x: number; y: number; z: number };
  };
  slicerMetadata?: Slicer3mfMetadata;
  /** Per-AMS-slot filament colors saved in a Bambu Studio project (Metadata/project_settings.config) */
  projectFilaments?: ProjectFilamentSlot[];
  /** Layer-by-layer swap summary decoded from Bambu Studio triangle paint_color attributes */
  paintedSwaps?: Painted3mfSwapSummary;
  /** Slicer print settings read from Metadata/project_settings.config */
  projectPrintSettings?: ProjectPrintSettings;
  /** Native Bambu Studio rendered plate preview thumbnails (Metadata/plate_N.png) */
  plateThumbnails?: PlateThumbnailEntry[];
  zipContext?: ZipArchiveContext;
}

export interface ProjectFilamentSlot {
  /** 0-based AMS slot / extruder index */
  slotIndex: number;
  colorHex: string;
  type: string;
}

interface RawComponentMesh {
  id: string;
  name: string;
  positions: number[];
  defaultSlotIndex?: number;
}

function buildComponentGeometry(
  rawPositions: number[],
  cx: number,
  cy: number,
  minZ: number
): {
  geometry: THREE.BufferGeometry;
  volumeCm3: number;
  dimensionsMm: { x: number; y: number; z: number };
  zRangeMm: { min: number; max: number };
} {
  const triCount = Math.floor(rawPositions.length / 9);
  const centered = new Float32Array(triCount * 9);
  let signedVolumeMm3 = 0;
  let cMinX = Infinity,
    cMinY = Infinity,
    cMinZ = Infinity;
  let cMaxX = -Infinity,
    cMaxY = -Infinity,
    cMaxZ = -Infinity;

  for (let t = 0; t < triCount; t++) {
    const base = t * 9;
    const ax = rawPositions[base] - cx;
    const ay = rawPositions[base + 1] - cy;
    const az = rawPositions[base + 2] - minZ;

    const bx = rawPositions[base + 3] - cx;
    const by = rawPositions[base + 4] - cy;
    const bz = rawPositions[base + 5] - minZ;

    const cxp = rawPositions[base + 6] - cx;
    const cyp = rawPositions[base + 7] - cy;
    const czp = rawPositions[base + 8] - minZ;

    for (const [px, py, pz] of [
      [ax, ay, az],
      [bx, by, bz],
      [cxp, cyp, czp],
    ]) {
      if (px < cMinX) cMinX = px;
      if (px > cMaxX) cMaxX = px;
      if (py < cMinY) cMinY = py;
      if (py > cMaxY) cMaxY = py;
      if (pz < cMinZ) cMinZ = pz;
      if (pz > cMaxZ) cMaxZ = pz;
    }

    const bxcX = by * czp - bz * cyp;
    const bxcY = bz * cxp - bx * czp;
    const bxcZ = bx * cyp - by * cxp;
    signedVolumeMm3 += (ax * bxcX + ay * bxcY + az * bxcZ) / 6;

    centered[base] = ax;
    centered[base + 1] = az;
    centered[base + 2] = -ay;

    centered[base + 3] = bx;
    centered[base + 4] = bz;
    centered[base + 5] = -by;

    centered[base + 6] = cxp;
    centered[base + 7] = czp;
    centered[base + 8] = -cyp;
  }

  const cDimX = Math.max(0.1, cMaxX - cMinX);
  const cDimY = Math.max(0.1, cMaxY - cMinY);
  const cDimZ = Math.max(0.1, cMaxZ - cMinZ);

  let volCm3 = Math.abs(signedVolumeMm3) / 1000;
  const bboxVolCm3 = (cDimX * cDimY * cDimZ) / 1000;
  if (!Number.isFinite(volCm3) || volCm3 < bboxVolCm3 * 0.005) {
    volCm3 = Math.max(0.1, bboxVolCm3 * 0.25);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(centered, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return {
    geometry,
    volumeCm3: Math.round(volCm3 * 100) / 100,
    dimensionsMm: {
      x: Math.round(cDimX * 10) / 10,
      y: Math.round(cDimY * 10) / 10,
      z: Math.round(cDimZ * 10) / 10,
    },
    zRangeMm: {
      min: Math.max(0, Math.round(cMinZ * 10) / 10),
      max: Math.max(0.1, Math.round(cMaxZ * 10) / 10),
    },
  };
}

function finalizeGeometry(
  positions: Float32Array,
  fileName: string,
  format: ParsedModel['format'],
  rawComponents?: RawComponentMesh[],
  options?: {
    hierarchy?: ComponentHierarchy;
    detectedOnly?: boolean;
  }
): ParsedModel {
  const triCount = Math.floor(positions.length / 9);
  if (triCount === 0) {
    throw new Error('No 3D mesh triangles found in file.');
  }

  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  for (let i = 0; i < triCount * 9; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const dimX = Math.max(0.1, maxX - minX);
  const dimY = Math.max(0.1, maxY - minY);
  const dimZ = Math.max(0.1, maxZ - minZ);

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  // Convert CAD Z-up (X, Y, Z) -> Three.js Y-up (X, Z, -Y), centered on plate and resting at Y=0
  let signedVolumeMm3 = 0;
  let surfaceAreaMm2 = 0;

  const centeredPositions = new Float32Array(triCount * 9);

  for (let t = 0; t < triCount; t++) {
    const base = t * 9;
    const ax = positions[base] - cx;
    const ay = positions[base + 1] - cy;
    const az = positions[base + 2] - minZ;

    const bx = positions[base + 3] - cx;
    const by = positions[base + 4] - cy;
    const bz = positions[base + 5] - minZ;

    const cxp = positions[base + 6] - cx;
    const cyp = positions[base + 7] - cy;
    const czp = positions[base + 8] - minZ;

    const bxcX = by * czp - bz * cyp;
    const bxcY = bz * cxp - bx * czp;
    const bxcZ = bx * cyp - by * cxp;
    signedVolumeMm3 += (ax * bxcX + ay * bxcY + az * bxcZ) / 6;

    const abX = bx - ax,
      abY = by - ay,
      abZ = bz - az;
    const acX = cxp - ax,
      acY = cyp - ay,
      acZ = czp - az;
    const crX = abY * acZ - abZ * acY;
    const crY = abZ * acX - abX * acZ;
    const crZ = abX * acY - abY * acX;
    surfaceAreaMm2 += 0.5 * Math.sqrt(crX * crX + crY * crY + crZ * crZ);

    centeredPositions[base] = ax;
    centeredPositions[base + 1] = az;
    centeredPositions[base + 2] = -ay;

    centeredPositions[base + 3] = bx;
    centeredPositions[base + 4] = bz;
    centeredPositions[base + 5] = -by;

    centeredPositions[base + 6] = cxp;
    centeredPositions[base + 7] = czp;
    centeredPositions[base + 8] = -cyp;
  }

  let volumeCm3 = Math.abs(signedVolumeMm3) / 1000;
  const surfaceAreaCm2 = surfaceAreaMm2 / 100;

  const bboxVolCm3 = (dimX * dimY * dimZ) / 1000;
  if (!Number.isFinite(volumeCm3) || volumeCm3 < bboxVolCm3 * 0.005) {
    volumeCm3 = Math.max(0.2, bboxVolCm3 * 0.25);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(centeredPositions, 3)
  );
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  let builtComponents: ModelComponent[] | undefined;
  const nonEmptyRaw = (rawComponents || []).filter((c) => c.positions.length >= 9);
  if (nonEmptyRaw.length > 1) {
    builtComponents = nonEmptyRaw.map((raw, idx) => {
      const built = buildComponentGeometry(raw.positions, cx, cy, minZ);
      return {
        id: raw.id || `comp-${idx + 1}`,
        name: raw.name || `Part ${idx + 1}`,
        geometry: built.geometry,
        volumeCm3: built.volumeCm3,
        dimensionsMm: built.dimensionsMm,
        zRangeMm: built.zRangeMm,
        ...(raw.defaultSlotIndex !== undefined
          ? { defaultSlotIndex: raw.defaultSlotIndex }
          : {}),
      };
    });
    // Mirrored .3mf parts have negative signed volume and can cancel out positive halves;
    // summing each component's unsigned volume avoids severe underestimation.
    const compVolumeSum = builtComponents.reduce((sum, c) => sum + c.volumeCm3, 0);
    if (Number.isFinite(compVolumeSum) && compVolumeSum > volumeCm3) {
      volumeCm3 = compVolumeSum;
    }
  }

  const detectedOnly = Boolean(options?.detectedOnly);
  const activeComponents = detectedOnly ? undefined : builtComponents;
  const hierarchy: ComponentHierarchy =
    activeComponents && activeComponents.length > 1
      ? options?.hierarchy || 'parts'
      : 'single';

  return {
    fileName,
    format,
    geometry,
    volumeCm3: Math.round(volumeCm3 * 100) / 100,
    surfaceAreaCm2: Math.round(surfaceAreaCm2 * 100) / 100,
    dimensionsMm: {
      x: Math.round(dimX * 10) / 10,
      y: Math.round(dimY * 10) / 10,
      z: Math.round(dimZ * 10) / 10,
    },
    triangleCount: triCount,
    componentHierarchy: hierarchy,
    ...(activeComponents ? { components: activeComponents } : {}),
    ...(builtComponents ? { detectedShells: builtComponents } : {}),
  };
}

/**
 * Detects clean disconnected shells in an STL/OBJ/3MF mesh without over-splitting CAD seams
 * or tiny micro-fragments. Welds vertices within 0.02mm, filters out <0.5% volume noise,
 * and caps cleanly at 12 significant shells.
 */
function detectCleanShells(
  positions: Float32Array,
  prefix = 'Part'
): RawComponentMesh[] {
  const triCount = Math.floor(positions.length / 9);
  if (triCount < 2 || triCount > 800000) return [];

  const parent = new Int32Array(triCount);
  for (let i = 0; i < triCount; i++) parent[i] = i;

  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  // 0.02mm weld quantization (prevents CAD export face cracks from exploding into dozens of shards)
  const OFFSET = 1048576;
  const clampQ = (v: number) => {
    const q = Math.round(v * 50) + OFFSET;
    return q < 0 ? 0 : q > 2097151 ? 2097151 : q;
  };

  const vertToTri = new Map<bigint, number>();
  for (let t = 0; t < triCount; t++) {
    const base = t * 9;
    for (let v = 0; v < 3; v++) {
      const idx = base + v * 3;
      const qx = clampQ(positions[idx]);
      const qy = clampQ(positions[idx + 1]);
      const qz = clampQ(positions[idx + 2]);
      const key = (BigInt(qx) << 42n) | (BigInt(qy) << 21n) | BigInt(qz);
      const prevTri = vertToTri.get(key);
      if (prevTri === undefined) {
        vertToTri.set(key, t);
      } else {
        union(prevTri, t);
      }
    }
  }

  interface ShellBucket {
    tris: number[];
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
    bboxVol: number;
  }

  const buckets = new Map<number, ShellBucket>();
  for (let t = 0; t < triCount; t++) {
    const root = find(t);
    let b = buckets.get(root);
    if (!b) {
      b = {
        tris: [],
        minX: Infinity,
        maxX: -Infinity,
        minY: Infinity,
        maxY: -Infinity,
        minZ: Infinity,
        maxZ: -Infinity,
        bboxVol: 0,
      };
      buckets.set(root, b);
    }
    b.tris.push(t);
    const base = t * 9;
    for (let v = 0; v < 3; v++) {
      const x = positions[base + v * 3];
      const y = positions[base + v * 3 + 1];
      const z = positions[base + v * 3 + 2];
      if (x < b.minX) b.minX = x;
      if (x > b.maxX) b.maxX = x;
      if (y < b.minY) b.minY = y;
      if (y > b.maxY) b.maxY = y;
      if (z < b.minZ) b.minZ = z;
      if (z > b.maxZ) b.maxZ = z;
    }
  }

  if (buckets.size <= 1) return [];

  let totalBboxVol = 0;
  const shells = Array.from(buckets.values()).map((b) => {
    const vol =
      Math.max(0.1, b.maxX - b.minX) *
      Math.max(0.1, b.maxY - b.minY) *
      Math.max(0.1, b.maxZ - b.minZ);
    b.bboxVol = vol;
    totalBboxVol += vol;
    return b;
  });

  // Sort by physical volume descending (not triangle count, so a 12-tri box isn't behind a 5000-tri rivet)
  shells.sort((a, b) => b.bboxVol - a.bboxVol);

  // Keep only physically meaningful shells (>= 0.6% of total volume and >= 12 tris), max 12 shells;
  // fold tiny micro-fragments into the overlapping/nearest major shell instead of spamming 30 items.
  const minVol = totalBboxVol * 0.006;
  const kept: ShellBucket[] = [];
  for (const s of shells) {
    if (
      kept.length === 0 ||
      (s.tris.length >= 12 && s.bboxVol >= minVol && kept.length < 12)
    ) {
      kept.push({ ...s, tris: [...s.tris] });
    } else {
      // Fold small fragment into closest major shell by center distance
      const scx = (s.minX + s.maxX) / 2;
      const scy = (s.minY + s.maxY) / 2;
      const scz = (s.minZ + s.maxZ) / 2;
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < kept.length; i++) {
        const k = kept[i];
        const d =
          Math.hypot(
            (k.minX + k.maxX) / 2 - scx,
            (k.minY + k.maxY) / 2 - scy,
            (k.minZ + k.maxZ) / 2 - scz
          );
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      kept[bestIdx].tris.push(...s.tris);
    }
  }

  if (kept.length <= 1) return [];

  return kept.map((s, idx) => {
    const coords: number[] = new Array(s.tris.length * 9);
    for (let i = 0; i < s.tris.length; i++) {
      const src = s.tris[i] * 9;
      const dst = i * 9;
      for (let k = 0; k < 9; k++) {
        coords[dst + k] = positions[src + k];
      }
    }
    return {
      id: `shell-${idx + 1}`,
      name: `${prefix} ${idx + 1}`,
      positions: coords,
    };
  });
}

function parseStlBuffer(buffer: ArrayBuffer, fileName: string): ParsedModel {
  const view = new DataView(buffer);
  const byteLength = buffer.byteLength;

  // Check if binary STL: 80-byte header + 4-byte count + 50 bytes per triangle (allow minor trailing padding)
  let isBinary = false;
  if (byteLength >= 84) {
    const faceCount = view.getUint32(80, true);
    const expectedSize = 84 + faceCount * 50;
    if (
      faceCount > 0 &&
      expectedSize <= byteLength &&
      byteLength - expectedSize <= 16
    ) {
      isBinary = true;
    }
  }

  if (isBinary) {
    const faceCount = view.getUint32(80, true);
    const positions = new Float32Array(faceCount * 9);
    const attrGroups = new Map<number, number[]>();
    let offset = 84;
    for (let i = 0; i < faceCount; i++) {
      // Skip 12-byte normal
      offset += 12;
      const base = i * 9;
      for (let v = 0; v < 3; v++) {
        positions[base + v * 3] = view.getFloat32(offset, true);
        positions[base + v * 3 + 1] = view.getFloat32(offset + 4, true);
        positions[base + v * 3 + 2] = view.getFloat32(offset + 8, true);
        offset += 12;
      }
      const attr = view.getUint16(offset, true);
      offset += 2;
      if (attr !== 0) {
        let arr = attrGroups.get(attr);
        if (!arr) {
          arr = [];
          attrGroups.set(attr, arr);
        }
        arr.push(i);
      }
    }

    let shells = detectCleanShells(positions, 'Part');

    // Fallback: VisCAM/Magics color-coded binary STL attributes
    if (shells.length <= 1 && attrGroups.size >= 2 && attrGroups.size <= 12) {
      const validGroups = Array.from(attrGroups.entries())
        .filter(([, tris]) => tris.length >= 12)
        .sort((a, b) => b[1].length - a[1].length);
      if (validGroups.length >= 2) {
        const assigned = new Uint8Array(faceCount);
        shells = validGroups.map(([, tris], idx) => {
          const coords: number[] = new Array(tris.length * 9);
          for (let k = 0; k < tris.length; k++) {
            const triIdx = tris[k];
            assigned[triIdx] = 1;
            const src = triIdx * 9;
            const dst = k * 9;
            for (let m = 0; m < 9; m++) coords[dst + m] = positions[src + m];
          }
          return {
            id: `stl-color-${idx + 1}`,
            name: `Part ${idx + 1}`,
            positions: coords,
          };
        });
        const restCoords: number[] = [];
        for (let t = 0; t < faceCount; t++) {
          if (!assigned[t]) {
            const src = t * 9;
            for (let m = 0; m < 9; m++) restCoords.push(positions[src + m]);
          }
        }
        if (restCoords.length >= 108) {
          shells.push({
            id: `stl-color-${shells.length + 1}`,
            name: `Part ${shells.length + 1}`,
            positions: restCoords,
          });
        }
      }
    }

    // Just like Bambu Studio, an imported .STL always starts as 1 Single Object,
    // with detectedShells ready for explicit "Split to Parts" or "Split to Objects".
    return finalizeGeometry(positions, fileName, 'STL', shells, {
      detectedOnly: true,
    });
  }

  // ASCII STL fallback (supports multi-solid ASCII STL blocks)
  const text = new TextDecoder('utf-8').decode(buffer);
  const vertexRegex =
    /vertex\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/g;

  const solidBlockRegex = /solid([^\r\n]*)([\s\S]*?)endsolid/gi;
  const solidBlocks: RawComponentMesh[] = [];
  const coords: number[] = [];
  let blockMatch: RegExpExecArray | null;
  let blockIdx = 0;
  while ((blockMatch = solidBlockRegex.exec(text)) !== null) {
    const rawLabel = (blockMatch[1] || '').trim();
    const body = blockMatch[2] || '';
    const blockCoords: number[] = [];
    vertexRegex.lastIndex = 0;
    let vMatch: RegExpExecArray | null;
    while ((vMatch = vertexRegex.exec(body)) !== null) {
      const x = parseFloat(vMatch[1]);
      const y = parseFloat(vMatch[2]);
      const z = parseFloat(vMatch[3]);
      coords.push(x, y, z);
      blockCoords.push(x, y, z);
    }
    if (blockCoords.length >= 9) {
      blockIdx++;
      solidBlocks.push({
        id: `stl-solid-${blockIdx}`,
        name: rawLabel || `Part ${blockIdx}`,
        positions: blockCoords,
      });
    }
  }

  if (coords.length === 0) {
    vertexRegex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = vertexRegex.exec(text)) !== null) {
      coords.push(
        parseFloat(match[1]),
        parseFloat(match[2]),
        parseFloat(match[3])
      );
    }
  }

  const posArr = new Float32Array(coords);
  const shells =
    solidBlocks.length > 1
      ? solidBlocks
      : detectCleanShells(posArr, 'Part');
  return finalizeGeometry(posArr, fileName, 'STL', shells, {
    detectedOnly: true,
  });
}

function parseObjText(text: string, fileName: string): ParsedModel {
  const vertices: number[] = [];
  const positions: number[] = [];
  const groups = new Map<string, number[]>();
  let currentGroupName = 'Part 1';

  const pushToGroup = (name: string, coords: number[]) => {
    let arr = groups.get(name);
    if (!arr) {
      arr = [];
      groups.set(name, arr);
    }
    arr.push(...coords);
  };

  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('o ') || line.startsWith('g ')) {
      const label = line.slice(2).trim();
      if (label) currentGroupName = label;
    } else if (line.startsWith('v ')) {
      const parts = line.split(/\s+/);
      if (parts.length >= 4) {
        vertices.push(
          parseFloat(parts[1]),
          parseFloat(parts[2]),
          parseFloat(parts[3])
        );
      }
    } else if (line.startsWith('f ')) {
      const parts = line.split(/\s+/).slice(1);
      const indices: number[] = [];
      const vertexCount = vertices.length / 3;
      for (const token of parts) {
        const idxStr = token.split('/')[0];
        let idx = parseInt(idxStr, 10);
        if (Number.isNaN(idx)) continue;
        if (idx < 0) idx = vertexCount + idx;
        else idx = idx - 1;
        if (idx >= 0 && idx < vertexCount) {
          indices.push(idx);
        }
      }
      // Fan triangulation for polygons (triangles, quads, n-gons)
      for (let i = 1; i + 1 < indices.length; i++) {
        const i0 = indices[0] * 3;
        const i1 = indices[i] * 3;
        const i2 = indices[i + 1] * 3;
        const tri = [
          vertices[i0],
          vertices[i0 + 1],
          vertices[i0 + 2],
          vertices[i1],
          vertices[i1 + 1],
          vertices[i1 + 2],
          vertices[i2],
          vertices[i2 + 1],
          vertices[i2 + 2],
        ];
        positions.push(...tri);
        pushToGroup(currentGroupName, tri);
      }
    }
  }

  const posArr = new Float32Array(positions);
  const nativeGroups: RawComponentMesh[] = Array.from(groups.entries())
    .filter(([, coords]) => coords.length >= 9)
    .map(([name, coords], idx) => ({
      id: `obj-${idx + 1}`,
      name,
      positions: coords,
    }));

  if (nativeGroups.length > 1) {
    return finalizeGeometry(posArr, fileName, 'OBJ', nativeGroups, {
      hierarchy: 'parts',
    });
  }

  const shells = detectCleanShells(posArr, 'Part');
  return finalizeGeometry(posArr, fileName, 'OBJ', shells, {
    detectedOnly: true,
  });
}

function parse3mfTransform(attr: string | null): THREE.Matrix4 {
  const mat = new THREE.Matrix4();
  if (!attr) return mat;
  const nums = attr
    .trim()
    .split(/\s+/)
    .map((n) => parseFloat(n));
  if (nums.length !== 12 || nums.some((n) => Number.isNaN(n))) return mat;

  // 3MF 3x4 affine row-major matrix: m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32
  const [m00, m01, m02, m10, m11, m12, m20, m21, m22, m30, m31, m32] = nums;
  mat.set(
    m00,
    m10,
    m20,
    m30,
    m01,
    m11,
    m21,
    m31,
    m02,
    m12,
    m22,
    m32,
    0,
    0,
    0,
    1
  );
  return mat;
}

function normalize3mfZipPath(raw: string): string {
  return raw.trim().replace(/^\/+/, '').toLowerCase();
}

function get3mfPathAttr(el: Element): string | null {
  const direct = el.getAttribute('p:path') || el.getAttribute('path');
  if (direct) return direct;
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    if (attr.localName === 'path' || attr.name.endsWith(':path')) {
      return attr.value;
    }
  }
  return null;
}

interface BambuModelSettings {
  names: Map<string, string>;
  extruders: Map<string, number>;
}

async function extractBambuModelSettings(
  zip: JSZip,
  domParser: DOMParser
): Promise<BambuModelSettings> {
  const names = new Map<string, string>();
  const extruders = new Map<string, number>();
  const settingsPath = Object.keys(zip.files).find((f) =>
    f.toLowerCase().endsWith('metadata/model_settings.config')
  );
  if (!settingsPath) return { names, extruders };
  try {
    const xmlText = await zip.files[settingsPath].async('text');
    const doc = domParser.parseFromString(xmlText, 'application/xml');
    const objEls = doc.getElementsByTagName('object');
    for (let i = 0; i < objEls.length; i++) {
      const objEl = objEls[i];
      const objId = objEl.getAttribute('id');
      if (objId) {
        for (let c = 0; c < objEl.children.length; c++) {
          const child = objEl.children[c];
          if (child.tagName.toLowerCase() !== 'metadata') continue;
          const key = child.getAttribute('key');
          const val = child.getAttribute('value')?.trim();
          if (!val) continue;
          if (key === 'name') names.set(`obj:${objId}`, val);
          else if (key === 'extruder') {
            const extNum = parseInt(val, 10);
            if (Number.isFinite(extNum) && extNum >= 1) {
              extruders.set(`obj:${objId}`, extNum - 1);
            }
          }
        }
      }
      const partEls = objEl.getElementsByTagName('part');
      for (let p = 0; p < partEls.length; p++) {
        const partEl = partEls[p];
        const partId = partEl.getAttribute('id');
        if (!partId) continue;
        const metaEls = partEl.getElementsByTagName('metadata');
        for (let m = 0; m < metaEls.length; m++) {
          const key = metaEls[m].getAttribute('key');
          const val = metaEls[m].getAttribute('value')?.trim();
          if (!val) continue;
          if (key === 'name') {
            names.set(`part:${partId}`, val);
            if (objId) names.set(`obj:${objId}:part:${partId}`, val);
          } else if (key === 'extruder') {
            const extNum = parseInt(val, 10);
            if (Number.isFinite(extNum) && extNum >= 1) {
              extruders.set(`part:${partId}`, extNum - 1);
              if (objId) extruders.set(`obj:${objId}:part:${partId}`, extNum - 1);
            }
          }
        }
      }
    }
  } catch {
    // ignore malformed config
  }
  return { names, extruders };
}

// Bambu Studio triangle paint_color encoding (index = 0-based AMS slot)
const BAMBU_PAINT_CODES: Array<[string, number]> = [
  ['FC', 15], ['EC', 14], ['DC', 13], ['CC', 12],
  ['BC', 11], ['AC', 10], ['9C', 9], ['8C', 8],
  ['5C', 7], ['4C', 6], ['3C', 5], ['2C', 4],
  ['1C', 3], ['0C', 2], ['8', 1], ['4', 0],
];

function decodeBambuPaintSlots(raw: string): number[] {
  let s = raw.trim().toUpperCase();
  const slots: number[] = [];
  for (const [code, slotIdx] of BAMBU_PAINT_CODES) {
    if (s.includes(code)) {
      s = s.split(code).join('');
      slots.push(slotIdx);
    }
  }
  return slots;
}

interface GcodePlateStats {
  swapCount: number;
  transitions: SlotSwapTransition[];
  flushGrams: number;
  primeTowerGrams: number;
  lastSwapHeightMm: number;
  modelPrintSeconds: number;
  totalEstimatedSeconds: number;
  prepareSeconds: number;
  swapAndFlushSeconds: number;
  primeTowerSeconds: number;
}

/** Parses Bambu Studio `get_time_dhms` strings like "1d 2h 3m 4s", "5h 12m 34s", "42m 15s", or "58s". */
function parseBambuDurationSeconds(raw: string): number {
  let total = 0;
  let matched = false;
  const re = /(\d+(?:\.\d+)?)\s*([dhms])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const val = parseFloat(m[1]);
    if (!Number.isFinite(val)) continue;
    matched = true;
    const unit = m[2].toLowerCase();
    if (unit === 'd') total += val * 86400;
    else if (unit === 'h') total += val * 3600;
    else if (unit === 'm') total += val * 60;
    else if (unit === 's') total += val;
  }
  return matched ? Math.round(total) : 0;
}

/**
 * Fast single-pass scanner for Bambu Studio / OrcaSlicer `Metadata/plate_*.gcode` inside sliced .3mf files.
 * Extracts:
 *  - Bambu Studio header times (`; model printing time: ...; total estimated time: ...`)
 *  - Real filament changes (`T0..T15` / `M620 S<n>A`) and exact from→to transitions
 *  - Exact flush grams & pulsatile flush + unload(29s) + load(25s) + dwell seconds
 *  - Exact prime tower grams & move seconds (`; FEATURE: Prime tower` / `; TYPE:Prime tower`)
 *  - Last swap Z height
 */
async function extractBambuGcodeStats(
  zip: JSZip,
  avgDensityGPerCm3 = 1.24
): Promise<GcodePlateStats | undefined> {
  const gcodePaths = Object.keys(zip.files)
    .filter((f) => /^metadata\/plate_\d+\.gcode$/i.test(f))
    .sort();
  if (gcodePaths.length === 0) return undefined;

  const gramsPerMm = (avgDensityGPerCm3 * Math.PI * 0.875 * 0.875) / 1000;
  // Official Bambu Lab A1 profile: machine_unload_filament_time (29s) + machine_load_filament_time (25s)
  const BAMBU_A1_UNLOAD_LOAD_SEC = 29 + 25;

  let totalSwaps = 0;
  let totalFlushMm = 0;
  let totalTowerMm = 0;
  let maxLastSwapZ = 0;
  let totalModelPrintSec = 0;
  let totalEstimatedSec = 0;
  let totalPrepareSec = 0;
  let totalSwapAndFlushSec = 0;
  let totalPrimeTowerSec = 0;
  const pairCounts = new Map<string, number>();

  for (const gPath of gcodePaths) {
    let text: string;
    try {
      text = await zip.files[gPath].async('text');
    } catch {
      continue;
    }
    // Guard against enormous G-code files (> 60 MB) stalling mobile browsers
    if (text.length > 60_000_000) continue;

    let currentSlot: number | null = null;
    let curX = 0;
    let curY = 0;
    let curZ = 0;
    let curFeedMmPerSec = 100; // default 6000 mm/min
    let inFlush = false;
    let inToolChange = false;
    let inPrimeTower = false;
    let relativeE = true; // Bambu Studio uses M83 relative extrusion
    let lastAbsE = 0;
    let headerChecked = false;

    let pos = 0;
    const len = text.length;
    while (pos < len) {
      let end = text.indexOf('\n', pos);
      if (end === -1) end = len;
      const line = text.slice(pos, end).trim();
      pos = end + 1;
      if (!line) continue;

      const c0 = line.charCodeAt(0);
      if (c0 === 59 /* ';' */) {
        if (!headerChecked && line.startsWith('; model printing time:')) {
          // Bambu Studio GCodeProcessor.cpp L718:
          // `; model printing time: Xh Ym Zs; total estimated time: Xh Ym Zs`
          const modelMatch = /;\s*model printing time:\s*([^;]+)/i.exec(line);
          const totalMatch = /total estimated time:\s*([^;]+)/i.exec(line);
          const mSec = modelMatch ? parseBambuDurationSeconds(modelMatch[1]) : 0;
          const tSec = totalMatch ? parseBambuDurationSeconds(totalMatch[1]) : 0;
          if (mSec > 0) totalModelPrintSec += mSec;
          if (tSec > 0) totalEstimatedSec += tSec;
          if (tSec > mSec && mSec > 0) totalPrepareSec += tSec - mSec;
          headerChecked = true;
        } else if (line.startsWith('; FLUSH_START')) {
          inFlush = true;
        } else if (line.startsWith('; FLUSH_END')) {
          inFlush = false;
        } else if (line.startsWith('; FEATURE:') || line.startsWith('; TYPE:')) {
          inToolChange = false;
          inPrimeTower = /prime\s*tower|wipe\s*tower/i.test(line);
        } else if (line.startsWith('; CHANGE_LAYER') || line.startsWith('; MESH:')) {
          inToolChange = false;
        } else if (line.startsWith('; Z_HEIGHT:')) {
          const z = parseFloat(line.slice(11));
          if (Number.isFinite(z) && z >= 0) curZ = z;
        }
        continue;
      }

      // Tool change: T0..T15 (ignore T255 / T1000 / T1100 firmware markers)
      if (c0 === 84 /* 'T' */) {
        const m = /^T(\d+)(?:\s|$|;)/.exec(line);
        if (m) {
          const nextSlot = parseInt(m[1], 10);
          if (nextSlot >= 0 && nextSlot < 16) {
            if (currentSlot !== null && nextSlot !== currentSlot) {
              totalSwaps++;
              totalSwapAndFlushSec += BAMBU_A1_UNLOAD_LOAD_SEC;
              inToolChange = true;
              if (curZ > maxLastSwapZ) maxLastSwapZ = curZ;
              const key = `${currentSlot}>${nextSlot}`;
              pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
            }
            currentSlot = nextSlot;
          }
        }
        continue;
      }

      if (c0 === 77 /* 'M' */) {
        if (line.startsWith('M83')) {
          relativeE = true;
        } else if (line.startsWith('M82')) {
          relativeE = false;
        } else if (line.startsWith('M620 S')) {
          const m = /^M620\s+S(\d+)A?\b/.exec(line);
          if (m) {
            const nextSlot = parseInt(m[1], 10);
            if (nextSlot >= 0 && nextSlot < 16) {
              if (currentSlot !== null && nextSlot !== currentSlot) {
                totalSwaps++;
                totalSwapAndFlushSec += BAMBU_A1_UNLOAD_LOAD_SEC;
                inToolChange = true;
                if (curZ > maxLastSwapZ) maxLastSwapZ = curZ;
                const key = `${currentSlot}>${nextSlot}`;
                pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
              }
              currentSlot = nextSlot;
            }
          }
        } else if (line.startsWith('M621')) {
          inToolChange = false;
        } else if ((inToolChange || inFlush) && line.startsWith('M400')) {
          // Bambu GCodeProcessor.cpp L5880: M400 S<sec> / P<ms> adds dwell time (e.g. M400 S3)
          const sm = /\bS(\d*\.?\d+)/.exec(line);
          const pm = /\bP(\d*\.?\d+)/.exec(line);
          const dwell = (sm ? parseFloat(sm[1]) : 0) + (pm ? parseFloat(pm[1]) / 1000 : 0);
          if (Number.isFinite(dwell) && dwell > 0 && dwell < 300) {
            totalSwapAndFlushSec += dwell;
          }
        }
        continue;
      }

      if (c0 === 71 /* 'G' */) {
        if (line.startsWith('G92')) {
          const em = /\bE(-?\d*\.?\d+)/.exec(line);
          if (em) lastAbsE = parseFloat(em[1]) || 0;
          continue;
        }
        if ((inToolChange || inFlush) && line.startsWith('G4 ')) {
          const sm = /\bS(\d*\.?\d+)/.exec(line);
          const pm = /\bP(\d*\.?\d+)/.exec(line);
          const dwell = (sm ? parseFloat(sm[1]) : 0) + (pm ? parseFloat(pm[1]) / 1000 : 0);
          if (Number.isFinite(dwell) && dwell > 0 && dwell < 300) {
            totalSwapAndFlushSec += dwell;
          }
          continue;
        }
        if (line.startsWith('G1 ') || line.startsWith('G0 ')) {
          if (line.includes('F')) {
            const fm = /\bF(\d*\.?\d+)/.exec(line);
            if (fm) {
              const fVal = parseFloat(fm[1]);
              if (Number.isFinite(fVal) && fVal > 1) curFeedMmPerSec = fVal / 60;
            }
          }

          let nextX = curX;
          let nextY = curY;
          let nextZ = curZ;
          let hasXYZ = false;
          if (inToolChange || inFlush || inPrimeTower) {
            if (line.includes('X')) {
              const xm = /\bX(-?\d*\.?\d+)/.exec(line);
              if (xm) {
                const v = parseFloat(xm[1]);
                if (Number.isFinite(v)) {
                  nextX = v;
                  hasXYZ = true;
                }
              }
            }
            if (line.includes('Y')) {
              const ym = /\bY(-?\d*\.?\d+)/.exec(line);
              if (ym) {
                const v = parseFloat(ym[1]);
                if (Number.isFinite(v)) {
                  nextY = v;
                  hasXYZ = true;
                }
              }
            }
          }
          if (line.includes('Z')) {
            const zm = /\bZ(\d*\.?\d+)/.exec(line);
            if (zm) {
              const z = parseFloat(zm[1]);
              if (Number.isFinite(z) && z >= 0 && z < 400) {
                nextZ = z;
                hasXYZ = true;
              }
            }
          }

          let deltaE = 0;
          if (line.includes('E')) {
            const em = /\bE(-?\d*\.?\d+)/.exec(line);
            if (em) {
              const eVal = parseFloat(em[1]);
              if (Number.isFinite(eVal)) {
                deltaE = relativeE ? eVal : eVal - lastAbsE;
                if (!relativeE) lastAbsE = eVal;
                if (deltaE > 0 && deltaE < 500) {
                  if (inFlush) totalFlushMm += deltaE;
                  else if (inPrimeTower) totalTowerMm += deltaE;
                }
              }
            }
          }

          if (inToolChange || inFlush || inPrimeTower) {
            const spatialDist = hasXYZ
              ? Math.hypot(nextX - curX, nextY - curY, nextZ - curZ)
              : 0;
            const moveDist = spatialDist > 0.001 ? spatialDist : Math.abs(deltaE);
            if (moveDist > 0 && curFeedMmPerSec > 0.1) {
              // Add ~16% corner acceleration overhead for spatial toolpath segments
              const moveSec = (moveDist / curFeedMmPerSec) * (spatialDist > 0.001 ? 1.16 : 1.0);
              if (moveSec > 0 && moveSec < 300) {
                if (inToolChange || inFlush) totalSwapAndFlushSec += moveSec;
                else if (inPrimeTower) totalPrimeTowerSec += moveSec;
              }
            }
          }

          curX = nextX;
          curY = nextY;
          curZ = nextZ;
        }
      }
    }
  }

  const transitions: SlotSwapTransition[] = [];
  for (const [key, count] of pairCounts.entries()) {
    const [fromSlot, toSlot] = key.split('>').map(Number);
    transitions.push({ fromSlot, toSlot, count });
  }

  return {
    swapCount: totalSwaps,
    transitions,
    flushGrams: Math.round(totalFlushMm * gramsPerMm * 10) / 10,
    primeTowerGrams: Math.round(totalTowerMm * gramsPerMm * 10) / 10,
    lastSwapHeightMm: Math.round(maxLastSwapZ * 10) / 10,
    modelPrintSeconds: totalModelPrintSec,
    totalEstimatedSeconds: totalEstimatedSec,
    prepareSeconds: totalPrepareSec,
    swapAndFlushSeconds: Math.round(totalSwapAndFlushSec),
    primeTowerSeconds: Math.round(totalPrimeTowerSec),
  };
}

async function parse3mfBuffer(
  buffer: ArrayBuffer,
  fileName: string
): Promise<ParsedModel> {
  const zip = await JSZip.loadAsync(buffer);
  const modelFiles = Object.keys(zip.files).filter((name) =>
    name.toLowerCase().endsWith('.model')
  );
  if (modelFiles.length === 0) {
    throw new Error('No .model mesh entry found inside 3MF archive.');
  }

  const domParser = new DOMParser();
  const { names: bambuPartNames, extruders: bambuExtruders } =
    await extractBambuModelSettings(zip, domParser);
  const unitScaleMap: Record<string, number> = {
    micron: 0.001,
    millimeter: 1,
    centimeter: 10,
    inch: 25.4,
    foot: 304.8,
    meter: 1000,
  };

  interface MeshObj {
    name?: string;
    unitScale: number;
    vertices: number[];
    triangles: number[];
    /** Optional per-triangle paint_color string (parallel to triangles/3) when Bambu brush paint is present */
    paintColors?: Array<string | null>;
    components: Array<{
      objectId: string;
      path?: string;
      transform: THREE.Matrix4;
    }>;
  }

  const objectsByFile = new Map<string, Map<string, MeshObj>>();
  const buildItems: Array<{
    file: string;
    objectId: string;
    transform: THREE.Matrix4;
    unitScale: number;
  }> = [];

  for (const modelPath of modelFiles) {
    const normFileKey = normalize3mfZipPath(modelPath);
    const xmlText = await zip.files[modelPath].async('text');
    const doc = domParser.parseFromString(xmlText, 'application/xml');
    const modelEl = doc.getElementsByTagName('model')[0];
    const unit = (modelEl?.getAttribute('unit') || 'millimeter').toLowerCase();
    const unitScale = unitScaleMap[unit] ?? 1;

    const objMap = new Map<string, MeshObj>();
    const objectEls = doc.getElementsByTagName('object');
    for (let i = 0; i < objectEls.length; i++) {
      const objEl = objectEls[i];
      const id = objEl.getAttribute('id');
      if (!id) continue;
      const objName =
        objEl.getAttribute('name')?.trim() ||
        objEl.getAttribute('partnumber')?.trim() ||
        bambuPartNames.get(`obj:${id}`) ||
        bambuPartNames.get(`part:${id}`) ||
        undefined;

      const verts: number[] = [];
      const tris: number[] = [];
      let paintColors: Array<string | null> | undefined;
      let hasAnyPaint = false;
      const components: Array<{
        objectId: string;
        path?: string;
        transform: THREE.Matrix4;
      }> = [];

      const meshEl = objEl.getElementsByTagName('mesh')[0];
      if (meshEl) {
        const vEls = meshEl.getElementsByTagName('vertex');
        for (let v = 0; v < vEls.length; v++) {
          const el = vEls[v];
          verts.push(
            parseFloat(el.getAttribute('x') || '0'),
            parseFloat(el.getAttribute('y') || '0'),
            parseFloat(el.getAttribute('z') || '0')
          );
        }
        const tEls = meshEl.getElementsByTagName('triangle');
        const tempPaint: Array<string | null> = new Array(tEls.length);
        for (let t = 0; t < tEls.length; t++) {
          const el = tEls[t];
          tris.push(
            parseInt(el.getAttribute('v1') || '0', 10),
            parseInt(el.getAttribute('v2') || '0', 10),
            parseInt(el.getAttribute('v3') || '0', 10)
          );
          const pc = el.getAttribute('paint_color');
          if (pc) {
            hasAnyPaint = true;
            tempPaint[t] = pc;
          } else {
            tempPaint[t] = null;
          }
        }
        if (hasAnyPaint) paintColors = tempPaint;
      }

      const compEls = objEl.getElementsByTagName('component');
      for (let c = 0; c < compEls.length; c++) {
        const comp = compEls[c];
        const compId = comp.getAttribute('objectid');
        if (compId) {
          const compPath = get3mfPathAttr(comp);
          components.push({
            objectId: compId,
            path: compPath ? normalize3mfZipPath(compPath) : undefined,
            transform: parse3mfTransform(comp.getAttribute('transform')),
          });
        }
      }

      objMap.set(id, {
        name: objName,
        unitScale,
        vertices: verts,
        triangles: tris,
        ...(paintColors ? { paintColors } : {}),
        components,
      });
    }
    objectsByFile.set(normFileKey, objMap);

    const buildEl = doc.getElementsByTagName('build')[0];
    if (buildEl) {
      const items = buildEl.getElementsByTagName('item');
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const objId = item.getAttribute('objectid');
        if (objId) {
          const itemPath = get3mfPathAttr(item);
          buildItems.push({
            file: itemPath ? normalize3mfZipPath(itemPath) : normFileKey,
            objectId: objId,
            transform: parse3mfTransform(item.getAttribute('transform')),
            unitScale,
          });
        }
      }
    }
  }

  const allPositions: number[] = [];
  const rawComponents: RawComponentMesh[] = [];
  const paintedTriBands: Array<{ minZ: number; maxZ: number; slotMask: number }> = [];
  let hasAnyPaintedMesh = false;
  let globalMinZ = Infinity;
  let globalMaxZ = -Infinity;
  const tempVec = new THREE.Vector3();

  const emitObject = (
    fileKey: string,
    objId: string,
    parentMat: THREE.Matrix4,
    fallbackUnitScale: number,
    parentObjId?: string,
    parentLabel?: string,
    parentSlot?: number,
    depth = 0
  ) => {
    if (depth > 8) return;
    let resolvedFileKey = fileKey;
    let obj = objectsByFile.get(fileKey)?.get(objId);
    if (!obj) {
      for (const [fKey, map] of objectsByFile.entries()) {
        if (map.has(objId)) {
          obj = map.get(objId);
          resolvedFileKey = fKey;
          break;
        }
      }
    }
    if (!obj) return;

    const unitScale = obj.unitScale || fallbackUnitScale;
    const partSpecificName = parentObjId
      ? bambuPartNames.get(`obj:${parentObjId}:part:${objId}`)
      : undefined;
    const fileBaseName = resolvedFileKey
      .split('/')
      .pop()
      ?.replace(/\.model$/i, '');
    const resolvedName =
      partSpecificName ||
      obj.name ||
      parentLabel ||
      (fileBaseName && fileBaseName !== '3dmodel' ? fileBaseName : undefined);

    const resolvedSlot =
      (parentObjId ? bambuExtruders.get(`obj:${parentObjId}:part:${objId}`) : undefined) ??
      bambuExtruders.get(`part:${objId}`) ??
      bambuExtruders.get(`obj:${objId}`) ??
      parentSlot;

    if (obj.triangles.length > 0 && obj.vertices.length > 0) {
      const partPositions: number[] = [];
      const baseSlot = resolvedSlot ?? 0;
      const paintArr = obj.paintColors;
      if (paintArr) hasAnyPaintedMesh = true;

      for (let i = 0; i < obj.triangles.length; i += 3) {
        const i0 = obj.triangles[i] * 3;
        const i1 = obj.triangles[i + 1] * 3;
        const i2 = obj.triangles[i + 2] * 3;
        let triMinZ = Infinity;
        let triMaxZ = -Infinity;

        for (const idx of [i0, i1, i2]) {
          tempVec.set(
            obj.vertices[idx] * unitScale,
            obj.vertices[idx + 1] * unitScale,
            obj.vertices[idx + 2] * unitScale
          );
          tempVec.applyMatrix4(parentMat);
          allPositions.push(tempVec.x, tempVec.y, tempVec.z);
          partPositions.push(tempVec.x, tempVec.y, tempVec.z);
          if (tempVec.z < triMinZ) triMinZ = tempVec.z;
          if (tempVec.z > triMaxZ) triMaxZ = tempVec.z;
        }
        if (triMinZ < globalMinZ) globalMinZ = triMinZ;
        if (triMaxZ > globalMaxZ) globalMaxZ = triMaxZ;

        if (paintArr) {
          const pc = paintArr[i / 3];
          let mask = 0;
          if (pc) {
            const decoded = decodeBambuPaintSlots(pc);
            for (const s of decoded) {
              if (s >= 0 && s < 16) mask |= 1 << s;
            }
          }
          if (mask === 0 && baseSlot >= 0 && baseSlot < 16) {
            mask = 1 << baseSlot;
          }
          if (mask !== 0) {
            paintedTriBands.push({ minZ: triMinZ, maxZ: triMaxZ, slotMask: mask });
          }
        }
      }
      if (partPositions.length >= 9) {
        const idx = rawComponents.length + 1;
        rawComponents.push({
          id: `3mf-${idx}`,
          name: resolvedName || `Part ${idx}`,
          positions: partPositions,
          ...(resolvedSlot !== undefined ? { defaultSlotIndex: resolvedSlot } : {}),
        });
      }
    }

    for (const comp of obj.components) {
      const nextMat = parentMat.clone().multiply(comp.transform);
      const nextFileKey = comp.path || resolvedFileKey;
      emitObject(
        nextFileKey,
        comp.objectId,
        nextMat,
        unitScale,
        objId,
        resolvedName,
        resolvedSlot,
        depth + 1
      );
    }
  };

  if (buildItems.length > 0) {
    for (const item of buildItems) {
      emitObject(item.file, item.objectId, item.transform, item.unitScale);
    }
  }

  if (allPositions.length === 0) {
    const identity = new THREE.Matrix4();
    for (const [fileKey, objMap] of objectsByFile.entries()) {
      for (const [objId, obj] of objMap.entries()) {
        if (obj.triangles.length > 0) {
          emitObject(fileKey, objId, identity, obj.unitScale || 1);
        }
      }
    }
  }

  function normalizeHexColor(raw: string | null | undefined): string {
    if (!raw) return '#888888';
    const cleaned = raw.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(cleaned)) return `#${cleaned.toUpperCase()}`;
    if (/^[0-9a-fA-F]{8}$/.test(cleaned)) {
      return `#${cleaned.slice(0, 6).toUpperCase()}`;
    }
    return '#888888';
  }

  async function extractBambu3mfMetadata(
    zipFile: JSZip,
    parser: DOMParser
  ): Promise<Slicer3mfMetadata | undefined> {
    const fileNames = Object.keys(zipFile.files);

    const sliceInfoPath = fileNames.find((f) =>
      f.toLowerCase().endsWith('metadata/slice_info.config')
    );
    if (sliceInfoPath) {
      try {
        const xmlText = await zipFile.files[sliceInfoPath].async('text');
        const doc = parser.parseFromString(xmlText, 'application/xml');
        const plateEls = doc.getElementsByTagName('plate');

        let totalWeight = 0;
        let totalSeconds = 0;
        let plateCount = 0;
        const filamentAccum = new Map<string, Slicer3mfFilament>();

        for (let i = 0; i < plateEls.length; i++) {
          const plate = plateEls[i];
          let plateWeight = 0;
          let platePrediction = 0;

          const metaEls = plate.getElementsByTagName('metadata');
          for (let m = 0; m < metaEls.length; m++) {
            const key = (metaEls[m].getAttribute('key') || '').toLowerCase();
            const val = parseFloat(metaEls[m].getAttribute('value') || '0');
            if (!Number.isFinite(val)) continue;
            if (key === 'weight') plateWeight = val;
            else if (key === 'prediction') platePrediction = val;
          }

          const filEls = plate.getElementsByTagName('filament');
          let filamentWeightSum = 0;
          for (let f = 0; f < filEls.length; f++) {
            const el = filEls[f];
            const usedG = parseFloat(el.getAttribute('used_g') || '0');
            if (!Number.isFinite(usedG) || usedG <= 0) continue;
            filamentWeightSum += usedG;

            const slotId = el.getAttribute('id') || String(f + 1);
            const type = (el.getAttribute('type') || 'PLA').toUpperCase();
            const colorHex = normalizeHexColor(el.getAttribute('color'));
            const key = `${slotId}:${type}:${colorHex}`;
            const prev = filamentAccum.get(key);
            if (prev) {
              prev.usedGrams = Math.round((prev.usedGrams + usedG) * 10) / 10;
            } else {
              filamentAccum.set(key, {
                slotId,
                type,
                colorHex,
                usedGrams: Math.round(usedG * 10) / 10,
              });
            }
          }

          const effectivePlateWeight = plateWeight > 0 ? plateWeight : filamentWeightSum;
          if (effectivePlateWeight > 0 || platePrediction > 0) {
            plateCount++;
            totalWeight += effectivePlateWeight;
            totalSeconds += platePrediction;
          }
        }

        if (totalWeight > 0 || totalSeconds > 0) {
          return {
            source: 'bambu-3mf',
            totalWeightGrams: Math.round(totalWeight * 10) / 10,
            totalPrintSeconds: Math.round(totalSeconds),
            plateCount: Math.max(1, plateCount),
            filaments: Array.from(filamentAccum.values()).sort(
              (a, b) => b.usedGrams - a.usedGrams
            ),
          };
        }
      } catch {
        // fall through to plate_*.json check
      }
    }

    const plateJsonPaths = fileNames.filter((f) =>
      /metadata\/plate_\d+\.json$/i.test(f)
    );
    if (plateJsonPaths.length > 0) {
      let totalWeight = 0;
      let totalSeconds = 0;
      let plateCount = 0;
      for (const p of plateJsonPaths) {
        try {
          const parsed = JSON.parse(await zipFile.files[p].async('text')) as {
            weight?: number;
            prediction?: number;
          };
          const w = Number(parsed.weight || 0);
          const s = Number(parsed.prediction || 0);
          if (w > 0 || s > 0) {
            plateCount++;
            totalWeight += w;
            totalSeconds += s;
          }
        } catch {
          // ignore invalid plate json
        }
      }
      if (totalWeight > 0 || totalSeconds > 0) {
        return {
          source: 'bambu-3mf',
          totalWeightGrams: Math.round(totalWeight * 10) / 10,
          totalPrintSeconds: Math.round(totalSeconds),
          plateCount: Math.max(1, plateCount),
          filaments: [],
        };
      }
    }

    return undefined;
  }

  const posArr = new Float32Array(allPositions);
  const hasNativeMulti = rawComponents.length > 1;
  // In 3MF: multiple <build><item> entries = separate Objects on plate;
  // 1 <build><item> with multiple child <component>s = Parts inside 1 Object!
  const nativeHierarchy: ComponentHierarchy =
    buildItems.length > 1 && buildItems.length === rawComponents.length
      ? 'objects'
      : 'parts';

  const parsedModel = hasNativeMulti
    ? finalizeGeometry(posArr, fileName, '3MF', rawComponents, {
        hierarchy: nativeHierarchy,
      })
    : finalizeGeometry(
        posArr,
        fileName,
        '3MF',
        detectCleanShells(posArr, 'Part'),
        { detectedOnly: true }
      );
  const slicerMetadata = await extractBambu3mfMetadata(zip, domParser);
  let detectedLayerHeight = 0.2;
  let avgFilamentDensity = 1.24;

  // Bambu project settings: per-AMS-slot filament colors/types + print sequence + slicer params
  const settingsPath = Object.keys(zip.files).find((f) =>
    f.toLowerCase().endsWith('metadata/project_settings.config')
  );
  if (settingsPath) {
    try {
      const settings = JSON.parse(await zip.files[settingsPath].async('text')) as {
        print_sequence?: string;
        filament_colour?: string[] | string;
        filament_type?: string[] | string;
        filament_density?: string[] | string;
        layer_height?: string | number;
        sparse_infill_density?: string | number;
        sparse_infill_pattern?: string;
        wall_loops?: string | number;
        enable_support?: string | number | boolean;
      };
      const toList = (v: string[] | string | undefined) =>
        Array.isArray(v) ? v : typeof v === 'string' ? v.split(';') : [];
      const colours = toList(settings.filament_colour);
      const types = toList(settings.filament_type);
      const densities = toList(settings.filament_density)
        .map((d) => parseFloat(String(d)))
        .filter((d) => Number.isFinite(d) && d > 0.7 && d < 2.5);
      if (densities.length > 0) {
        avgFilamentDensity = densities.reduce((a, b) => a + b, 0) / densities.length;
      }

      const slots: ProjectFilamentSlot[] = [];
      colours.forEach((raw, idx) => {
        const cleaned = String(raw || '').trim().replace(/^#/, '');
        if (!/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(cleaned)) return;
        slots.push({
          slotIndex: idx,
          colorHex: `#${cleaned.slice(0, 6).toUpperCase()}`,
          type: String(types[idx] || types[0] || 'PLA').toUpperCase(),
        });
      });
      if (slots.length > 0) parsedModel.projectFilaments = slots;

      const projSettings: ProjectPrintSettings = {};
      const lh = parseFloat(String(settings.layer_height ?? ''));
      if (Number.isFinite(lh) && lh >= 0.06 && lh <= 0.4) {
        projSettings.layerHeightMm = lh;
        detectedLayerHeight = lh;
      }
      const infillRaw = String(settings.sparse_infill_density ?? '').replace('%', '');
      const infill = parseFloat(infillRaw);
      if (Number.isFinite(infill) && infill >= 0 && infill <= 100) {
        projSettings.infillPercent = Math.round(infill);
      }
      const rawPattern = String(settings.sparse_infill_pattern ?? '').toLowerCase().trim();
      if (rawPattern) {
        if (rawPattern.includes('gyroid')) projSettings.infillPattern = 'gyroid';
        else if (rawPattern.includes('crosshatch') || rawPattern.includes('zig')) projSettings.infillPattern = 'crosshatch';
        else if (rawPattern.includes('cubic')) projSettings.infillPattern = 'cubic';
        else if (rawPattern.includes('honeycomb')) projSettings.infillPattern = 'honeycomb';
        else if (rawPattern.includes('lightning')) projSettings.infillPattern = 'lightning';
        else if (rawPattern.includes('rectilinear') || rawPattern.includes('monotonic') || rawPattern.includes('line')) projSettings.infillPattern = 'rectilinear';
        else if (rawPattern.includes('grid') || rawPattern.includes('triangle')) projSettings.infillPattern = 'grid';
      }
      const walls = parseInt(String(settings.wall_loops ?? ''), 10);
      if (Number.isFinite(walls) && walls >= 1 && walls <= 12) {
        projSettings.wallLoops = walls;
      }
      if (settings.enable_support !== undefined) {
        const sup = String(settings.enable_support).toLowerCase();
        projSettings.supports = sup === '1' || sup === 'true';
      }
      if (Object.keys(projSettings).length > 0) {
        parsedModel.projectPrintSettings = projSettings;
      }

      if (slicerMetadata) {
        const seq = String(settings.print_sequence || '').toLowerCase();
        if (seq.includes('object')) slicerMetadata.printSequence = 'by_object';
        else if (seq.includes('layer')) slicerMetadata.printSequence = 'by_layer';
      }
    } catch {
      // ignore malformed settings
    }
  }

  // If sliced plate_*.gcode exists inside the .3mf, scan exact times, tool changes, flush & prime tower
  if (slicerMetadata) {
    const gcodeStats = await extractBambuGcodeStats(zip, avgFilamentDensity);
    if (gcodeStats) {
      if (gcodeStats.modelPrintSeconds > 0) {
        slicerMetadata.gcodeModelPrintSeconds = gcodeStats.modelPrintSeconds;
      }
      if (gcodeStats.prepareSeconds > 0) {
        slicerMetadata.gcodePrepareSeconds = gcodeStats.prepareSeconds;
      }
      if (gcodeStats.swapCount > 0) {
        slicerMetadata.gcodeSwapCount = gcodeStats.swapCount;
        slicerMetadata.gcodeTransitions = gcodeStats.transitions;
        if (gcodeStats.flushGrams > 0) slicerMetadata.gcodeFlushGrams = gcodeStats.flushGrams;
        if (gcodeStats.primeTowerGrams > 0) {
          slicerMetadata.gcodePrimeTowerGrams = gcodeStats.primeTowerGrams;
        }
        if (gcodeStats.lastSwapHeightMm > 0) {
          slicerMetadata.gcodeLastSwapHeightMm = gcodeStats.lastSwapHeightMm;
        }
        if (gcodeStats.swapAndFlushSeconds > 0) {
          slicerMetadata.gcodeSwapAndFlushSeconds = gcodeStats.swapAndFlushSeconds;
        }
        if (gcodeStats.primeTowerSeconds > 0) {
          slicerMetadata.gcodePrimeTowerSeconds = gcodeStats.primeTowerSeconds;
        }
      }
    }
    parsedModel.slicerMetadata = slicerMetadata;
  }

  // Compute layer-by-layer swap count from triangle paint_color (for brush-painted Bambu .3mf files)
  if (hasAnyPaintedMesh && paintedTriBands.length > 0 && globalMaxZ > globalMinZ) {
    const heightMm = globalMaxZ - globalMinZ;
    const totalLayers = Math.max(1, Math.min(4000, Math.ceil(heightMm / detectedLayerHeight)));
    const layerMasks = new Int32Array(totalLayers);
    let allSlotsMask = 0;

    for (const band of paintedTriBands) {
      const startL = Math.max(
        0,
        Math.min(totalLayers - 1, Math.floor((band.minZ - globalMinZ) / detectedLayerHeight))
      );
      const endL = Math.max(
        startL,
        Math.min(totalLayers - 1, Math.floor((band.maxZ - globalMinZ) / detectedLayerHeight))
      );
      allSlotsMask |= band.slotMask;
      for (let l = startL; l <= endL; l++) {
        layerMasks[l] |= band.slotMask;
      }
    }

    const activeSlots: number[] = [];
    for (let s = 0; s < 16; s++) {
      if ((allSlotsMask & (1 << s)) !== 0) activeSlots.push(s);
    }

    if (activeSlots.length > 1) {
      let currentSlot: number | null = null;
      let totalSwaps = 0;
      let lastSwapHeightMm = 0;
      const pairCounts = new Map<string, number>();

      for (let l = 0; l < totalLayers; l++) {
        const mask = layerMasks[l];
        if (mask === 0) continue;
        const present: number[] = [];
        for (const s of activeSlots) {
          if ((mask & (1 << s)) !== 0) present.push(s);
        }
        if (present.length === 0) continue;
        // Bambu optimization: print currently loaded slot first on the new layer
        if (currentSlot !== null && present.includes(currentSlot)) {
          present.splice(present.indexOf(currentSlot), 1);
          present.unshift(currentSlot);
        }
        for (const s of present) {
          if (currentSlot === null) {
            currentSlot = s;
            continue;
          }
          if (s !== currentSlot) {
            totalSwaps++;
            lastSwapHeightMm = (l + 1) * detectedLayerHeight;
            const key = `${currentSlot}>${s}`;
            pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
            currentSlot = s;
          }
        }
      }

      if (totalSwaps > 0) {
        const transitions: SlotSwapTransition[] = [];
        for (const [key, count] of pairCounts.entries()) {
          const [fromSlot, toSlot] = key.split('>').map(Number);
          transitions.push({ fromSlot, toSlot, count });
        }
        parsedModel.paintedSwaps = {
          totalSwaps,
          lastSwapHeightMm: Math.round(lastSwapHeightMm * 10) / 10,
          activeSlots,
          transitions,
        };
      }
    }
  }

  // Extract native Bambu Studio plate preview thumbnails (Metadata/plate_N.png)
  const thumbMap = new Map<number, string>();
  const thumbFiles = Object.keys(zip.files).filter((f) =>
    /^metadata\/plate_\d+\.png$/i.test(f)
  );
  const fallbackTopFiles =
    thumbFiles.length > 0
      ? []
      : Object.keys(zip.files).filter((f) => /^metadata\/top_plate_\d+\.png$/i.test(f));
  const selectedThumbPaths = (thumbFiles.length > 0 ? thumbFiles : fallbackTopFiles)
    .sort((a, b) => {
      const na = parseInt(a.match(/(\d+)\.png$/i)?.[1] || '0', 10);
      const nb = parseInt(b.match(/(\d+)\.png$/i)?.[1] || '0', 10);
      return na - nb;
    })
    .slice(0, 8);

  for (const tPath of selectedThumbPaths) {
    const plateIndex = parseInt(tPath.match(/(\d+)\.png$/i)?.[1] || '1', 10);
    try {
      const base64 = await zip.files[tPath].async('base64');
      // Skip tiny blank PNG placeholders (< 400 bytes base64)
      if (base64 && base64.length > 400) {
        thumbMap.set(plateIndex, `data:image/png;base64,${base64}`);
      }
    } catch {
      // ignore corrupted thumbnail entry
    }
  }
  if (thumbMap.size > 0) {
    parsedModel.plateThumbnails = Array.from(thumbMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([plateIndex, dataUrl]) => ({ plateIndex, dataUrl }));
  }

  return parsedModel;
}

function shiftGeometryXZ(
  src: THREE.BufferGeometry,
  dx: number,
  dz: number
): THREE.BufferGeometry {
  const posAttr = src.getAttribute('position');
  const out = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    out[i * 3] = posAttr.getX(i) + dx;
    out[i * 3 + 1] = posAttr.getY(i);
    out[i * 3 + 2] = posAttr.getZ(i) + dz;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function combineModelsOnPlate(
  models: ParsedModel[],
  archiveName: string,
  format: ParsedModel['format'] = 'ZIP'
): ParsedModel {
  const gapMm = 6;
  const maxRowWidthMm = 230;

  // Arrange parts in clean rows on the build plate (Three.js X = CAD X, Three.js Z = -CAD Y, Three.js Y = CAD Z)
  interface PlacedPart {
    model: ParsedModel;
    offsetX: number;
    offsetZ: number;
  }

  const placed: PlacedPart[] = [];
  let cursorX = 0;
  let cursorZ = 0;
  let rowDepth = 0;
  let totalWidth = 0;

  for (const m of models) {
    const w = m.dimensionsMm.x;
    const d = m.dimensionsMm.y;
    if (cursorX > 0 && cursorX + w > maxRowWidthMm) {
      cursorX = 0;
      cursorZ += rowDepth + gapMm;
      rowDepth = 0;
    }
    placed.push({
      model: m,
      offsetX: cursorX + w / 2,
      offsetZ: cursorZ + d / 2,
    });
    cursorX += w + gapMm;
    rowDepth = Math.max(rowDepth, d);
    totalWidth = Math.max(totalWidth, cursorX - gapMm);
  }

  const totalDepth = cursorZ + rowDepth;
  const shiftX = totalWidth / 2;
  const shiftZ = totalDepth / 2;

  let totalFloats = 0;
  let totalVolumeCm3 = 0;
  let totalSurfaceAreaCm2 = 0;
  let totalTriangles = 0;
  let maxZHeight = 0;

  for (const p of placed) {
    const posAttr = p.model.geometry.getAttribute('position');
    totalFloats += posAttr.count * 3;
    totalVolumeCm3 += p.model.volumeCm3;
    totalSurfaceAreaCm2 += p.model.surfaceAreaCm2;
    totalTriangles += p.model.triangleCount;
    maxZHeight = Math.max(maxZHeight, p.model.dimensionsMm.z);
  }

  const mergedPositions = new Float32Array(totalFloats);
  const components: ModelComponent[] = [];
  let writeIdx = 0;
  let compCounter = 0;

  for (let pIdx = 0; pIdx < placed.length; pIdx++) {
    const p = placed[pIdx];
    const posAttr = p.model.geometry.getAttribute('position');
    const dx = p.offsetX - shiftX;
    const dz = p.offsetZ - shiftZ;

    for (let i = 0; i < posAttr.count; i++) {
      mergedPositions[writeIdx++] = posAttr.getX(i) + dx;
      mergedPositions[writeIdx++] = posAttr.getY(i);
      mergedPositions[writeIdx++] = posAttr.getZ(i) + dz;
    }

    const cleanName = p.model.fileName.replace(/\.(stl|3mf|obj)$/i, '');
    if (
      p.model.componentHierarchy === 'objects' &&
      p.model.components &&
      p.model.components.length > 1
    ) {
      for (const sub of p.model.components) {
        compCounter++;
        components.push({
          id: `plate-obj-${compCounter}`,
          name: sub.name,
          geometry: shiftGeometryXZ(sub.geometry, dx, dz),
          volumeCm3: sub.volumeCm3,
          dimensionsMm: sub.dimensionsMm,
          zRangeMm: sub.zRangeMm || { min: 0, max: sub.dimensionsMm?.z ?? p.model.dimensionsMm.z },
        });
      }
    } else {
      compCounter++;
      components.push({
        id: `plate-obj-${compCounter}`,
        name: cleanName || `Object ${compCounter}`,
        geometry: shiftGeometryXZ(p.model.geometry, dx, dz),
        volumeCm3: p.model.volumeCm3,
        dimensionsMm: p.model.dimensionsMm,
        zRangeMm: { min: 0, max: p.model.dimensionsMm.z },
      });
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(mergedPositions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return {
    fileName: `${archiveName} (${components.length} objects)`,
    format,
    geometry,
    volumeCm3: Math.round(totalVolumeCm3 * 100) / 100,
    surfaceAreaCm2: Math.round(totalSurfaceAreaCm2 * 100) / 100,
    dimensionsMm: {
      x: Math.round(totalWidth * 10) / 10,
      y: Math.round(totalDepth * 10) / 10,
      z: Math.round(maxZHeight * 10) / 10,
    },
    triangleCount: totalTriangles,
    componentHierarchy: components.length > 1 ? 'objects' : 'single',
    ...(components.length > 1 ? { components } : {}),
  };
}

/**
 * Bambu Studio "Split to Parts" (拆分為零件):
 * Keeps all shells in their original assembled 3D position under ONE Object so different
 * filaments can be assigned per part. Because all parts belong to ONE object, it MUST
 * print By Layer (逐層列印) with AMS swaps + Prime Tower — never By Object.
 */
export function splitModelToParts(model: ParsedModel): ParsedModel {
  const source = model.detectedShells || model.components;
  if (!source || source.length <= 1) return model;
  const restoredGeom = model.originalAssembled?.geometry || model.geometry;
  const restoredDims = model.originalAssembled?.dimensionsMm || model.dimensionsMm;
  return {
    ...model,
    geometry: restoredGeom,
    dimensionsMm: restoredDims,
    componentHierarchy: 'parts',
    components: source,
    detectedShells: source,
  };
}

/**
 * Bambu Studio "Split to Objects" (拆分為物件):
 * Separates shells into independent Objects, drops each object flat onto the build plate (Z=0),
 * and spaces them apart on the bed so they can be printed By Object (逐件列印) or Multi-Plate (分盤列印).
 */
export function splitModelToObjects(model: ParsedModel): ParsedModel {
  const source = model.detectedShells || model.components;
  if (!source || source.length <= 1) return model;
  const originalAssembled = model.originalAssembled || {
    geometry: model.geometry,
    dimensionsMm: model.dimensionsMm,
  };

  // Drop each shell flat to Y=0 (bed Z=0) and center locally, then arrange spaced apart on plate
  const gapMm = 14; // Spaced apart so separated objects are clearly distinct on bed
  const maxRowWidthMm = 230;

  interface DroppedShell {
    comp: ModelComponent;
    centeredGeom: THREE.BufferGeometry;
    w: number;
    d: number;
    h: number;
    offsetX: number;
    offsetZ: number;
  }

  const placed: DroppedShell[] = [];
  let cursorX = 0;
  let cursorZ = 0;
  let rowDepth = 0;
  let totalWidth = 0;

  for (const comp of source) {
    const posAttr = comp.geometry.getAttribute('position');
    let minX = Infinity,
      minY = Infinity,
      minZ = Infinity;
    let maxX = -Infinity,
      maxY = -Infinity,
      maxZ = -Infinity;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const w = Math.max(0.1, maxX - minX);
    const h = Math.max(0.1, maxY - minY);
    const d = Math.max(0.1, maxZ - minZ);
    const lcx = (minX + maxX) / 2;
    const lcz = (minZ + maxZ) / 2;

    const dropped = new Float32Array(posAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
      dropped[i * 3] = posAttr.getX(i) - lcx;
      dropped[i * 3 + 1] = posAttr.getY(i) - minY; // Drop flat to build plate Y=0!
      dropped[i * 3 + 2] = posAttr.getZ(i) - lcz;
    }
    const centeredGeom = new THREE.BufferGeometry();
    centeredGeom.setAttribute('position', new THREE.BufferAttribute(dropped, 3));
    centeredGeom.computeVertexNormals();
    centeredGeom.computeBoundingBox();
    centeredGeom.computeBoundingSphere();

    if (cursorX > 0 && cursorX + w > maxRowWidthMm) {
      cursorX = 0;
      cursorZ += rowDepth + gapMm;
      rowDepth = 0;
    }
    placed.push({
      comp,
      centeredGeom,
      w,
      d,
      h,
      offsetX: cursorX + w / 2,
      offsetZ: cursorZ + d / 2,
    });
    cursorX += w + gapMm;
    rowDepth = Math.max(rowDepth, d);
    totalWidth = Math.max(totalWidth, cursorX - gapMm);
  }

  const totalDepth = cursorZ + rowDepth;
  const shiftX = totalWidth / 2;
  const shiftZ = totalDepth / 2;

  let totalFloats = 0;
  let maxZHeight = 0;
  for (const p of placed) {
    totalFloats += p.centeredGeom.getAttribute('position').count * 3;
    maxZHeight = Math.max(maxZHeight, p.h);
  }

  const mergedPositions = new Float32Array(totalFloats);
  const nextComponents: ModelComponent[] = [];
  let writeIdx = 0;

  placed.forEach((p, idx) => {
    const dx = p.offsetX - shiftX;
    const dz = p.offsetZ - shiftZ;
    const posAttr = p.centeredGeom.getAttribute('position');
    for (let i = 0; i < posAttr.count; i++) {
      mergedPositions[writeIdx++] = posAttr.getX(i) + dx;
      mergedPositions[writeIdx++] = posAttr.getY(i);
      mergedPositions[writeIdx++] = posAttr.getZ(i) + dz;
    }
    nextComponents.push({
      ...p.comp,
      id: `obj-${idx + 1}`,
      name: p.comp.name.replace(/^Part\b/, 'Object'),
      geometry: shiftGeometryXZ(p.centeredGeom, dx, dz),
      dimensionsMm: {
        x: Math.round(p.w * 10) / 10,
        y: Math.round(p.d * 10) / 10,
        z: Math.round(p.h * 10) / 10,
      },
      zRangeMm: { min: 0, max: Math.round(p.h * 10) / 10 },
    });
  });

  const mergedGeom = new THREE.BufferGeometry();
  mergedGeom.setAttribute('position', new THREE.BufferAttribute(mergedPositions, 3));
  mergedGeom.computeVertexNormals();
  mergedGeom.computeBoundingBox();
  mergedGeom.computeBoundingSphere();

  return {
    ...model,
    geometry: mergedGeom,
    dimensionsMm: {
      x: Math.round(totalWidth * 10) / 10,
      y: Math.round(totalDepth * 10) / 10,
      z: Math.round(maxZHeight * 10) / 10,
    },
    componentHierarchy: 'objects',
    components: nextComponents,
    detectedShells: source,
    originalAssembled,
  };
}

/**
 * Restores a split model back to 1 Single Object (with detectedShells preserved).
 */
export function mergeModelToSingle(model: ParsedModel): ParsedModel {
  const restoredGeom = model.originalAssembled?.geometry || model.geometry;
  const restoredDims = model.originalAssembled?.dimensionsMm || model.dimensionsMm;
  return {
    ...model,
    geometry: restoredGeom,
    dimensionsMm: restoredDims,
    componentHierarchy: 'single',
    components: undefined,
  };
}

export interface PartSwapTransition {
  fromFilamentId: string;
  toFilamentId: string;
  count: number;
}

/**
 * Simulates Bambu Studio's layer-by-layer AMS filament swap count across Parts inside ONE Object,
 * based on each Part's Z height range [minZ..maxZ] and optimal filament ordering per layer.
 */
export function estimatePartLayerSwaps(
  components: ModelComponent[],
  filamentIdByCompId: Record<string, string>,
  scalePercent: number,
  layerHeightMm: number,
  options: { groundAll?: boolean } = {}
): {
  totalSwaps: number;
  overlappingLayers: number;
  totalLayers: number;
  /** Exact Z height (mm) of the last layer that had a filament swap (prime tower stops here) */
  lastSwapHeightMm: number;
  transitions: PartSwapTransition[];
} {
  const scale = Math.max(0.1, scalePercent / 100);
  const lh = Math.max(0.08, layerHeightMm || 0.2);

  let maxZ = 0;
  const ranges = components.map((c) => {
    const height = c.dimensionsMm?.z ?? 10;
    const zMin = options.groundAll ? 0 : (c.zRangeMm?.min ?? 0) * scale;
    const zMax = options.groundAll
      ? height * scale
      : (c.zRangeMm?.max ?? height) * scale;
    if (zMax > maxZ) maxZ = zMax;
    return {
      filId: filamentIdByCompId[c.id] || '',
      zMin,
      zMax,
    };
  });

  // Stable AMS order (first appearance) so each layer prints colors in a consistent sequence
  const order: string[] = [];
  for (const r of ranges) {
    if (r.filId && !order.includes(r.filId)) order.push(r.filId);
  }

  const totalLayers = Math.max(1, Math.ceil(maxZ / lh));
  let totalSwaps = 0;
  let overlappingLayers = 0;
  let lastSwapHeightMm = 0;
  let currentFilament: string | null = null;
  const pairCounts = new Map<string, number>();

  const recordSwap = (from: string, to: string, zTopMm: number) => {
    totalSwaps++;
    if (zTopMm > lastSwapHeightMm) lastSwapHeightMm = zTopMm;
    const key = `${from}\u0000${to}`;
    pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
  };

  for (let layer = 0; layer < totalLayers; layer++) {
    const zMid = (layer + 0.5) * lh;
    const zTop = (layer + 1) * lh;
    const activeSet = new Set<string>();
    for (const r of ranges) {
      if (r.filId && zMid >= r.zMin && zMid <= r.zMax) activeSet.add(r.filId);
    }
    if (activeSet.size === 0) continue;
    if (activeSet.size >= 2) overlappingLayers++;

    // Bambu keeps the currently loaded filament first on a new layer to save one swap
    const sequence = order.filter((id) => activeSet.has(id));
    if (currentFilament && activeSet.has(currentFilament)) {
      sequence.splice(sequence.indexOf(currentFilament), 1);
      sequence.unshift(currentFilament);
    }

    for (const fil of sequence) {
      if (currentFilament === null) {
        currentFilament = fil;
        continue;
      }
      if (fil !== currentFilament) {
        recordSwap(currentFilament, fil, zTop);
        currentFilament = fil;
      }
    }
  }

  const transitions: PartSwapTransition[] = [];
  for (const [key, count] of pairCounts.entries()) {
    const [fromFilamentId, toFilamentId] = key.split('\u0000');
    transitions.push({ fromFilamentId, toFilamentId, count });
  }

  return {
    totalSwaps,
    overlappingLayers,
    totalLayers,
    lastSwapHeightMm: Math.round(lastSwapHeightMm * 10) / 10,
    transitions,
  };
}

/** Bambu A1 2D shelf bed-packing check: how many plates are needed for these object footprints. */
export function estimatePlatesNeeded(
  footprintsMm: Array<{ x: number; y: number; z?: number }>,
  bedXMm: number,
  bedYMm: number,
  bedZMm = 256,
  options: Partial<PlatePackingOptions> = {}
): number {
  return packObjectsOntoPlates(
    footprintsMm,
    { x: bedXMm, y: bedYMm, z: bedZMm },
    {
      printSequence: options.printSequence || 'by_layer',
      supports: options.supports || 'none',
      primeTowerMm: options.primeTowerMm,
    }
  );
}

async function parseZipBuffer(
  buffer: ArrayBuffer,
  archiveName: string
): Promise<ParsedModel> {
  const zip = await JSZip.loadAsync(buffer);
  const candidateEntries = Object.values(zip.files)
    .filter((entry) => {
      if (entry.dir) return false;
      const lower = entry.name.toLowerCase();
      if (lower.includes('__macosx/') || lower.split('/').pop()?.startsWith('._')) {
        return false;
      }
      return (
        lower.endsWith('.3mf') ||
        lower.endsWith('.stl') ||
        lower.endsWith('.obj')
      );
    })
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 25);

  if (candidateEntries.length === 0) {
    throw new Error(
      'No .STL, .3MF, or .OBJ 3D model files were found inside this .ZIP archive.'
    );
  }

  const parsedParts: ZipPartOption[] = [];
  for (const entry of candidateEntries) {
    const baseName = entry.name.split('/').pop() || entry.name;
    const ext = baseName.split('.').pop()?.toLowerCase() || '';
    try {
      let partModel: ParsedModel;
      if (ext === '3mf') {
        const partBuf = await entry.async('arraybuffer');
        partModel = await parse3mfBuffer(partBuf, baseName);
      } else if (ext === 'stl') {
        const partBuf = await entry.async('arraybuffer');
        partModel = parseStlBuffer(partBuf, baseName);
      } else {
        const partText = await entry.async('text');
        partModel = parseObjText(partText, baseName);
      }
      parsedParts.push({
        id: entry.name,
        label: baseName,
        model: partModel,
      });
    } catch {
      // Skip corrupted or empty individual entry inside ZIP
    }
  }

  if (parsedParts.length === 0) {
    throw new Error(
      'Found 3D files inside the .ZIP archive, but none contained valid mesh geometry.'
    );
  }

  if (parsedParts.length === 1) {
    const single = parsedParts[0];
    return {
      ...single.model,
      fileName: `${archiveName} / ${single.label}`,
    };
  }

  const combinedModel = combineModelsOnPlate(
    parsedParts.map((p) => p.model),
    archiveName,
    'ZIP'
  );
  const allOption: ZipPartOption = {
    id: '__ALL__',
    label: `All parts combined (${parsedParts.length})`,
    model: combinedModel,
  };

  const partsList: ZipPartOption[] = [allOption, ...parsedParts];

  // Prefer a Bambu .3mf with exact slicer metadata if present; otherwise default to all parts combined
  const bambu3mfPart = parsedParts.find((p) => Boolean(p.model.slicerMetadata));
  const defaultPart = bambu3mfPart || allOption;

  const zipContext: ZipArchiveContext = {
    archiveName,
    parts: partsList,
    activePartId: defaultPart.id,
  };

  return {
    ...defaultPart.model,
    zipContext,
  };
}

export function selectZipPart(
  currentModel: ParsedModel,
  partId: string
): ParsedModel {
  const ctx = currentModel.zipContext;
  if (!ctx) return currentModel;
  const chosen = ctx.parts.find((p) => p.id === partId);
  if (!chosen) return currentModel;
  return {
    ...chosen.model,
    zipContext: {
      ...ctx,
      activePartId: chosen.id,
    },
  };
}

export async function parseModelFile(file: File): Promise<ParsedModel> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'stl') {
    const buf = await file.arrayBuffer();
    return parseStlBuffer(buf, file.name);
  }
  if (ext === 'obj') {
    const text = await file.text();
    return parseObjText(text, file.name);
  }
  if (ext === '3mf') {
    const buf = await file.arrayBuffer();
    return parse3mfBuffer(buf, file.name);
  }
  if (ext === 'zip') {
    const buf = await file.arrayBuffer();
    return parseZipBuffer(buf, file.name);
  }
  throw new Error(
    'Unsupported file format. Please upload .STL, .3MF, .OBJ, or .ZIP.'
  );
}

/**
 * Parses one or multiple uploaded 3D files and arranges them on the build plate
 * as individually colorable objects.
 */
export async function parseModelFiles(files: File[]): Promise<ParsedModel> {
  if (files.length === 0) {
    throw new Error('No 3D files selected.');
  }
  if (files.length === 1) {
    return parseModelFile(files[0]);
  }
  const parsed: ParsedModel[] = [];
  for (const file of files.slice(0, 20)) {
    parsed.push(await parseModelFile(file));
  }
  return combineModelsOnPlate(parsed, 'Multi-Object Plate', parsed[0].format);
}

/**
 * Appends one or more new 3D files onto an existing build plate as additional colorable objects.
 */
export async function appendModelFiles(
  existing: ParsedModel,
  newFiles: File[]
): Promise<ParsedModel> {
  if (newFiles.length === 0) return existing;
  const added: ParsedModel[] = [];
  for (const file of newFiles.slice(0, 20)) {
    added.push(await parseModelFile(file));
  }
  return combineModelsOnPlate(
    [existing, ...added],
    'Multi-Object Plate',
    existing.format
  );
}

/**
 * Generates realistic built-in sample 3D models so visitors can test the
 * estimator immediately with one click.
 */
export function createSampleModel(
  kind: 'planter' | 'bracket'
): ParsedModel {
  if (kind === 'planter') {
    // Fluted architectural desk planter (~78 x 78 x 86 mm) with 2 distinct components
    const radialSegs = 64;
    const heightSegs = 28;
    const height = 86;
    const baseR = 32;
    const topR = 39;

    const ringPoints = (z: number, radiusScale = 1) => {
      const t = z / height;
      const profileR = (baseR + (topR - baseR) * Math.pow(t, 0.75)) * radiusScale;
      const pts: Array<[number, number, number]> = [];
      for (let i = 0; i < radialSegs; i++) {
        const angle = (i / radialSegs) * Math.PI * 2;
        const flute = 1 + 0.055 * Math.sin(angle * 16 + t * 1.4);
        const r = profileR * flute;
        pts.push([Math.cos(angle) * r, Math.sin(angle) * r, z]);
      }
      return pts;
    };

    const positions: number[] = [];
    const outerShellPositions: number[] = [];
    const innerLinerPositions: number[] = [];

    const pushTri = (
      target: number[],
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number]
    ) => {
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      target.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    };

    const outerRings: Array<Array<[number, number, number]>> = [];
    const innerRings: Array<Array<[number, number, number]>> = [];
    for (let h = 0; h <= heightSegs; h++) {
      const z = (h / heightSegs) * height;
      outerRings.push(ringPoints(z, 1));
      if (z >= 6) {
        innerRings.push(ringPoints(z, 0.84));
      }
    }

    // Component 1: Outer fluted wall + bottom cap
    for (let h = 0; h < heightSegs; h++) {
      const r0 = outerRings[h];
      const r1 = outerRings[h + 1];
      for (let i = 0; i < radialSegs; i++) {
        const next = (i + 1) % radialSegs;
        pushTri(outerShellPositions, r0[i], r0[next], r1[next]);
        pushTri(outerShellPositions, r0[i], r1[next], r1[i]);
      }
    }

    const bottomCenter: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < radialSegs; i++) {
      const next = (i + 1) % radialSegs;
      pushTri(outerShellPositions, bottomCenter, outerRings[0][next], outerRings[0][i]);
    }

    // Component 2: Inner liner wall + floor + top rim
    for (let h = 0; h < innerRings.length - 1; h++) {
      const r0 = innerRings[h];
      const r1 = innerRings[h + 1];
      for (let i = 0; i < radialSegs; i++) {
        const next = (i + 1) % radialSegs;
        pushTri(innerLinerPositions, r0[i], r1[next], r0[next]);
        pushTri(innerLinerPositions, r0[i], r1[i], r1[next]);
      }
    }

    const innerFloorCenter: [number, number, number] = [0, 0, innerRings[0][0][2]];
    for (let i = 0; i < radialSegs; i++) {
      const next = (i + 1) % radialSegs;
      pushTri(innerLinerPositions, innerFloorCenter, innerRings[0][i], innerRings[0][next]);
    }

    const outerTop = outerRings[outerRings.length - 1];
    const innerTop = innerRings[innerRings.length - 1];
    for (let i = 0; i < radialSegs; i++) {
      const next = (i + 1) % radialSegs;
      pushTri(innerLinerPositions, outerTop[i], outerTop[next], innerTop[next]);
      pushTri(innerLinerPositions, outerTop[i], innerTop[next], innerTop[i]);
    }

    return finalizeGeometry(
      new Float32Array(positions),
      'studio-fluted-planter.3mf',
      'SAMPLE',
      [
        {
          id: 'planter-shell',
          name: 'Outer Fluted Shell',
          positions: outerShellPositions,
        },
        {
          id: 'planter-liner',
          name: 'Inner Liner & Rim',
          positions: innerLinerPositions,
        },
      ]
    );
  }

  // Mechanical L-Bracket / Headphone Desk Mount (~96 x 42 x 58 mm) with 3 distinct components
  const positions: number[] = [];
  const basePlatePos: number[] = [];
  const spineHookPos: number[] = [];
  const ribsPos: number[] = [];

  const addBox = (
    target: number[],
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number
  ) => {
    const p: Array<[number, number, number]> = [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ];
    const faces = [
      [0, 2, 1],
      [0, 3, 2],
      [4, 5, 6],
      [4, 6, 7],
      [0, 1, 5],
      [0, 5, 4],
      [2, 3, 7],
      [2, 7, 6],
      [1, 2, 6],
      [1, 6, 5],
      [3, 0, 4],
      [3, 4, 7],
    ];
    for (const [a, b, c] of faces) {
      positions.push(...p[a], ...p[b], ...p[c]);
      target.push(...p[a], ...p[b], ...p[c]);
    }
  };

  // Component 1: Base plate
  addBox(basePlatePos, 0, 0, 0, 96, 42, 10);
  // Component 2: Vertical spine & top hook
  addBox(spineHookPos, 0, 0, 10, 12, 42, 58);
  addBox(spineHookPos, 12, 0, 48, 52, 42, 58);
  // Component 3: Side reinforcing gusset ribs
  addBox(ribsPos, 12, 0, 10, 44, 6, 30);
  addBox(ribsPos, 12, 36, 10, 44, 42, 30);

  return finalizeGeometry(
    new Float32Array(positions),
    'desk-mount-bracket.3mf',
    'SAMPLE',
    [
      { id: 'bracket-base', name: 'Base Plate', positions: basePlatePos },
      { id: 'bracket-spine', name: 'Vertical Spine & Hook', positions: spineHookPos },
      { id: 'bracket-ribs', name: 'Reinforcing Ribs', positions: ribsPos },
    ]
  );
}
