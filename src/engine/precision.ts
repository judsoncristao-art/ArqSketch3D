import * as THREE from 'three';
import type {
  AxisLock,
  BoxCadElement,
  CadElement,
  CylinderCadElement,
  GuideLine,
  MaterialId,
  SnapKind,
} from '../types/cad';

export interface SnapSegment {
  a: THREE.Vector3;
  b: THREE.Vector3;
}

export interface SnapFeatures {
  endpoints: THREE.Vector3[];
  midpoints: THREE.Vector3[];
  intersections: THREE.Vector3[];
}

export function parseVcbDimensions(raw: string): number[] {
  const trimmed = raw.trim().replace(/m/gi, '');
  if (!trimmed) return [];

  // Explicit list separators: semicolon, 'x', or comma followed by space, or comma when dot decimals exist
  const hasExplicitSep =
    trimmed.includes(';') ||
    /[xX]/.test(trimmed) ||
    trimmed.includes(', ') ||
    (trimmed.includes(',') && trimmed.includes('.')) ||
    (trimmed.split(',').length > 2) ||
    /\s+/.test(trimmed);

  if (hasExplicitSep) {
    // Normalize: if string has both '.' and ',' then ',' is list separator; otherwise replace ',' with '.' if single decimal
    const parts = trimmed
      .split(/[;xX\s]+|,\s*/)
      .map((token) => token.trim())
      .filter(Boolean)
      .map((token) => parseFloat(token.replace(',', '.')))
      .filter((n) => !Number.isNaN(n));
    return parts;
  }

  // Handle "3.50,4.20" (two dot-decimals separated by comma without space)
  if (trimmed.includes(',') && trimmed.includes('.')) {
    return trimmed
      .split(',')
      .map((t) => parseFloat(t.trim()))
      .filter((n) => !Number.isNaN(n));
  }

  // Single number: "2.80" or "2,80" or "-0.45"
  const single = parseFloat(trimmed.replace(',', '.'));
  return Number.isNaN(single) ? [] : [single];
}

function segmentIntersectXZ(
  a1: THREE.Vector3,
  a2: THREE.Vector3,
  b1: THREE.Vector3,
  b2: THREE.Vector3
): THREE.Vector3 | null {
  if (Math.abs((a1.y + a2.y) * 0.5 - (b1.y + b2.y) * 0.5) > 0.25) {
    return null;
  }
  const dx1 = a2.x - a1.x;
  const dz1 = a2.z - a1.z;
  const dx2 = b2.x - b1.x;
  const dz2 = b2.z - b1.z;

  const denom = dx1 * dz2 - dz1 * dx2;
  if (Math.abs(denom) < 1e-5) return null;

  const t = ((b1.x - a1.x) * dz2 - (b1.z - a1.z) * dx2) / denom;
  const u = ((b1.x - a1.x) * dz1 - (b1.z - a1.z) * dx1) / denom;

  // Exclude pure endpoint-to-endpoint touches (those are endpoints, not crossing intersections)
  if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) {
    return new THREE.Vector3(
      a1.x + t * dx1,
      (a1.y + b1.y) * 0.5,
      a1.z + t * dz1
    );
  }
  if (
    ((t > 0.02 && t < 0.98) && (u >= -0.001 && u <= 1.001)) ||
    ((u > 0.02 && u < 0.98) && (t >= -0.001 && t <= 1.001))
  ) {
    return new THREE.Vector3(
      a1.x + t * dx1,
      (a1.y + b1.y) * 0.5,
      a1.z + t * dz1
    );
  }
  return null;
}

export function collectSceneSnapFeatures(
  elements: CadElement[],
  guides: GuideLine[]
): SnapFeatures {
  const endpoints: THREE.Vector3[] = [];
  const midpoints: THREE.Vector3[] = [];
  const segments: SnapSegment[] = [];

  for (const el of elements) {
    if (
      el.kind === 'box' ||
      el.kind === 'gableRoof' ||
      el.kind === 'roof' ||
      el.kind === 'garageGate'
    ) {
      const eave = el.kind === 'roof' ? el.eaveOverhang : 0;
      const [bw, bh, bd] = el.size;
      const w = bw + 2 * eave;
      const d = bd + 2 * eave;
      const h =
        el.kind === 'roof'
          ? bh +
            (el.roofType === 'flat'
              ? Math.max(0.42, el.thickness + 0.34)
              : (Math.min(w, d) / 2) * (el.slopePercent / 100) + el.thickness)
          : bh;
      const hw = w / 2;
      const hd = d / 2;
      const cos = Math.cos(el.rotationY);
      const sin = Math.sin(el.rotationY);
      const toWorld = (lx: number, ly: number, lz: number) =>
        new THREE.Vector3(
          el.position[0] + lx * cos + lz * sin,
          el.position[1] + ly,
          el.position[2] - lx * sin + lz * cos
        );

      const bot = [
        toWorld(-hw, 0, -hd),
        toWorld(hw, 0, -hd),
        toWorld(hw, 0, hd),
        toWorld(-hw, 0, hd),
      ];
      const top = [
        toWorld(-hw, h, -hd),
        toWorld(hw, h, -hd),
        toWorld(hw, h, hd),
        toWorld(-hw, h, hd),
      ];

      endpoints.push(...bot, ...top);

      for (let i = 0; i < 4; i++) {
        const next = (i + 1) % 4;
        // Bottom & top edge midpoints + segments
        midpoints.push(bot[i].clone().add(bot[next]).multiplyScalar(0.5));
        midpoints.push(top[i].clone().add(top[next]).multiplyScalar(0.5));
        // Vertical edge midpoint
        midpoints.push(bot[i].clone().add(top[i]).multiplyScalar(0.5));

        segments.push({ a: bot[i], b: bot[next] });
        segments.push({ a: top[i], b: top[next] });
      }
      // Face centers
      midpoints.push(toWorld(0, 0, 0), toWorld(0, h, 0));
    } else if (el.kind === 'cylinder') {
      const [px, py, pz] = el.position;
      const r = el.radius;
      const h = el.height;
      endpoints.push(
        new THREE.Vector3(px, py, pz),
        new THREE.Vector3(px, py + h, pz),
        new THREE.Vector3(px + r, py + h, pz),
        new THREE.Vector3(px - r, py + h, pz),
        new THREE.Vector3(px, py + h, pz + r),
        new THREE.Vector3(px, py + h, pz - r)
      );
      midpoints.push(new THREE.Vector3(px, py + h / 2, pz));
    }
  }

  for (const g of guides) {
    const a = new THREE.Vector3(...g.start);
    const b = new THREE.Vector3(...g.end);
    endpoints.push(a, b);
    midpoints.push(a.clone().add(b).multiplyScalar(0.5));
    segments.push({ a, b });
  }

  // Compute segment intersections (cap check at 160 segments for 60fps interaction)
  const intersections: THREE.Vector3[] = [];
  const cap = Math.min(segments.length, 160);
  for (let i = 0; i < cap; i++) {
    for (let j = i + 1; j < cap; j++) {
      const hit = segmentIntersectXZ(
        segments[i].a,
        segments[i].b,
        segments[j].a,
        segments[j].b
      );
      if (hit) intersections.push(hit);
    }
  }

  return { endpoints, midpoints, intersections };
}

export function snapVal(v: number, step: number): number {
  if (step <= 0) return v;
  return Math.round(v / step) * step;
}

export function resolveSnapPoint(
  raw: THREE.Vector3,
  features: SnapFeatures,
  snapStep: number,
  axisLock: AxisLock,
  shiftHeld: boolean,
  anchor?: THREE.Vector3
): { point: THREE.Vector3; snapKind: SnapKind; inferredAxis: AxisLock } {
  const out = new THREE.Vector3(
    snapVal(raw.x, snapStep),
    snapVal(raw.y, snapStep),
    snapVal(raw.z, snapStep)
  );
  let snapKind: SnapKind = 'grid';
  let inferredAxis: AxisLock = 'none';

  // Priority search against intersections -> endpoints -> midpoints
  const radius = 0.42;
  let bestDist = radius;

  const checkList = (list: THREE.Vector3[], kind: SnapKind) => {
    for (const pt of list) {
      const dist =
        anchor && axisLock !== 'none'
          ? axisLock === 'x'
            ? Math.abs(raw.x - pt.x)
            : axisLock === 'y'
            ? Math.abs(raw.y - pt.y)
            : Math.abs(raw.z - pt.z)
          : raw.distanceTo(pt);
      if (dist < bestDist) {
        bestDist = dist;
        if (anchor && axisLock !== 'none') {
          if (axisLock === 'x') out.x = pt.x;
          else if (axisLock === 'y') out.y = pt.y;
          else out.z = pt.z;
        } else {
          out.copy(pt);
        }
        snapKind = kind;
      }
    }
  };

  checkList(features.intersections, 'intersection');
  if (snapKind === 'grid') {
    bestDist = radius;
    checkList(features.endpoints, 'endpoint');
  }
  if (snapKind === 'grid') {
    bestDist = radius;
    checkList(features.midpoints, 'midpoint');
  }

  if (anchor) {
    let activeAxis = axisLock;
    if (activeAxis === 'none' && shiftHeld) {
      const dx = Math.abs(out.x - anchor.x);
      const dy = Math.abs(out.y - anchor.y);
      const dz = Math.abs(out.z - anchor.z);
      if (dy > dx && dy > dz && dy > 0.1) activeAxis = 'y';
      else if (dx >= dz) activeAxis = 'x';
      else activeAxis = 'z';
    }

    if (activeAxis === 'x') {
      out.y = anchor.y;
      out.z = anchor.z;
      inferredAxis = 'x';
    } else if (activeAxis === 'z') {
      out.x = anchor.x;
      out.y = anchor.y;
      inferredAxis = 'z';
    } else if (activeAxis === 'y') {
      out.x = anchor.x;
      out.z = anchor.z;
      out.y = Math.max(0, out.y);
      inferredAxis = 'y';
    } else {
      // Natural SketchUp-style axis inference near axis lines
      const dx = Math.abs(out.x - anchor.x);
      const dy = Math.abs(out.y - anchor.y);
      const dz = Math.abs(out.z - anchor.z);
      if (dy < 0.08 && dz < 0.14 && dx > 0.15) {
        out.z = anchor.z;
        inferredAxis = 'x';
      } else if (dy < 0.08 && dx < 0.14 && dz > 0.15) {
        out.x = anchor.x;
        inferredAxis = 'z';
      } else if (dx < 0.14 && dz < 0.14 && dy > 0.15) {
        out.x = anchor.x;
        out.z = anchor.z;
        inferredAxis = 'y';
      }
    }
  }

  return { point: out, snapKind, inferredAxis };
}

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createOffsetElements(
  target: BoxCadElement | CylinderCadElement,
  faceNormalLocal: THREE.Vector3,
  offsetDist: number, // negative = inward (inset), positive = outward (outset)
  materialId: MaterialId
): CadElement[] {
  const absOff = Math.abs(offsetDist);
  if (absOff < 0.05) return [];

  if (target.kind === 'cylinder') {
    const newR = Math.max(0.15, target.radius + offsetDist);
    return [
      {
        id: uid('offset'),
        kind: 'cylinder',
        name: `${target.name} (Offset)`,
        position: [
          target.position[0],
          target.position[1] + target.height,
          target.position[2],
        ],
        radius: newR,
        height: 0.22,
        segments: target.segments,
        rotationY: target.rotationY,
        materialId,
      },
    ];
  }

  const [w, h, d] = target.size;
  const [px, py, pz] = target.position;
  const cos = Math.cos(target.rotationY);
  const sin = Math.sin(target.rotationY);
  const toWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
    px + lx * cos + lz * sin,
    py + ly,
    pz - lx * sin + lz * cos,
  ];

  // Top face (+Y): inward creates 4-wall architectural parapet frame; outward creates parallel eave/slab
  if (faceNormalLocal.y > 0.8) {
    if (offsetDist < 0) {
      const t = Math.min(absOff, Math.min(w, d) * 0.42);
      const wallH = 0.28;
      const innerD = Math.max(0.1, d - 2 * t);
      return [
        {
          id: uid('offset_n'),
          kind: 'box',
          name: 'Contorno Offset N',
          position: toWorld(0, h, -d / 2 + t / 2),
          size: [w, wallH, t],
          rotationY: target.rotationY,
          materialId,
        },
        {
          id: uid('offset_s'),
          kind: 'box',
          name: 'Contorno Offset S',
          position: toWorld(0, h, d / 2 - t / 2),
          size: [w, wallH, t],
          rotationY: target.rotationY,
          materialId,
        },
        {
          id: uid('offset_o'),
          kind: 'box',
          name: 'Contorno Offset O',
          position: toWorld(-w / 2 + t / 2, h, 0),
          size: [t, wallH, innerD],
          rotationY: target.rotationY,
          materialId,
        },
        {
          id: uid('offset_l'),
          kind: 'box',
          name: 'Contorno Offset L',
          position: toWorld(w / 2 - t / 2, h, 0),
          size: [t, wallH, innerD],
          rotationY: target.rotationY,
          materialId,
        },
      ];
    } else {
      return [
        {
          id: uid('offset_ext'),
          kind: 'box',
          name: `${target.name} (Beiral Offset)`,
          position: [px, py + h, pz],
          size: [w + 2 * absOff, 0.22, d + 2 * absOff],
          rotationY: target.rotationY,
          materialId,
        },
      ];
    }
  }

  // Side faces (±X or ±Z): creates parallel architectural frame/panel centered on that face
  if (Math.abs(faceNormalLocal.z) > 0.8) {
    const sign = faceNormalLocal.z > 0 ? 1 : -1;
    const nw = Math.max(0.2, w + offsetDist * 2);
    const nh = Math.max(0.2, h + offsetDist * 2);
    const thickness = 0.14;
    const centerY = Math.max(0, py + (h - nh) / 2);
    const localZ = sign * (d / 2 + thickness / 2);
    return [
      {
        id: uid('offset_face'),
        kind: 'box',
        name: 'Painel Offset',
        position: [
          px + localZ * sin,
          centerY,
          pz + localZ * cos,
        ],
        size: [nw, nh, thickness],
        rotationY: target.rotationY,
        materialId,
      },
    ];
  }

  if (Math.abs(faceNormalLocal.x) > 0.8) {
    const sign = faceNormalLocal.x > 0 ? 1 : -1;
    const nd = Math.max(0.2, d + offsetDist * 2);
    const nh = Math.max(0.2, h + offsetDist * 2);
    const thickness = 0.14;
    const centerY = Math.max(0, py + (h - nh) / 2);
    const localX = sign * (w / 2 + thickness / 2);
    return [
      {
        id: uid('offset_face'),
        kind: 'box',
        name: 'Painel Offset',
        position: [
          px + localX * cos,
          centerY,
          pz - localX * sin,
        ],
        size: [thickness, nh, nd],
        rotationY: target.rotationY,
        materialId,
      },
    ];
  }

  return [];
}

export function computeFaceMeasurements(
  el: CadElement,
  localNormal: THREE.Vector3
): {
  faceLabel: string;
  areaM2: number;
  perimeterM: number;
  dimensionsText: string;
  canCutOpening: boolean;
} {
  if (el.kind === 'box') {
    const [w, h, d] = el.size;
    if (Math.abs(localNormal.y) > 0.8) {
      return {
        faceLabel: localNormal.y > 0 ? 'Topo (+Y)' : 'Base (-Y)',
        areaM2: w * d,
        perimeterM: 2 * (w + d),
        dimensionsText: `${w.toFixed(2).replace('.', ',')} × ${d.toFixed(2).replace('.', ',')} m`,
        canCutOpening: false,
      };
    }
    if (Math.abs(localNormal.x) > 0.8) {
      return {
        faceLabel: localNormal.x > 0 ? 'Face (+X)' : 'Face (-X)',
        areaM2: d * h,
        perimeterM: 2 * (d + h),
        dimensionsText: `${d.toFixed(2).replace('.', ',')} × ${h.toFixed(2).replace('.', ',')} m`,
        canCutOpening: w <= 0.6 && d >= 1.2 && h >= 1.8,
      };
    }
    return {
      faceLabel: localNormal.z > 0 ? 'Face (+Z)' : 'Face (-Z)',
      areaM2: w * h,
      perimeterM: 2 * (w + h),
      dimensionsText: `${w.toFixed(2).replace('.', ',')} × ${h.toFixed(2).replace('.', ',')} m`,
      canCutOpening: d <= 0.6 && w >= 1.2 && h >= 1.8,
    };
  }

  if (el.kind === 'cylinder') {
    const r = el.radius;
    const h = el.height;
    if (Math.abs(localNormal.y) > 0.8) {
      return {
        faceLabel: localNormal.y > 0 ? 'Topo Circular' : 'Base Circular',
        areaM2: Math.PI * r * r,
        perimeterM: 2 * Math.PI * r,
        dimensionsText: `R ${r.toFixed(2).replace('.', ',')} m`,
        canCutOpening: false,
      };
    }
    return {
      faceLabel: 'Superfície Cilíndrica',
      areaM2: 2 * Math.PI * r * h,
      perimeterM: 2 * Math.PI * r,
      dimensionsText: `C ${(2 * Math.PI * r).toFixed(2).replace('.', ',')} × ${h.toFixed(2).replace('.', ',')} m`,
      canCutOpening: false,
    };
  }

  if (el.kind === 'gableRoof') {
    const [w, h, d] = el.size;
    const slope = Math.hypot(w / 2, h);
    return {
      faceLabel: 'Água do Telhado',
      areaM2: slope * d,
      perimeterM: 2 * (slope + d),
      dimensionsText: `${slope.toFixed(2).replace('.', ',')} × ${d.toFixed(2).replace('.', ',')} m`,
      canCutOpening: false,
    };
  }

  if (el.kind === 'roof') {
    const [bw, , bd] = el.size;
    const W = bw + 2 * el.eaveOverhang;
    const D = bd + 2 * el.eaveOverhang;
    const slopeFactor =
      el.roofType === 'flat'
        ? 1
        : Math.hypot(1, el.slopePercent / 100);
    const areaM2 = W * D * slopeFactor;
    const typeNames: Record<string, string> = {
      single: 'Telhado Água Única',
      gable: 'Telhado Duas Águas',
      hip: 'Telhado Quatro Águas',
      flat: 'Laje / Platibanda',
    };
    return {
      faceLabel: typeNames[el.roofType] ?? 'Cobertura',
      areaM2,
      perimeterM: 2 * (W + D),
      dimensionsText: `${W.toFixed(2).replace('.', ',')} × ${D.toFixed(2).replace('.', ',')} m`,
      canCutOpening: false,
    };
  }

  if (el.kind === 'garageGate') {
    const [w, h] = el.size;
    return {
      faceLabel: `Portão ${el.isOpen ? '(Aberto)' : '(Fechado)'}`,
      areaM2: w * h,
      perimeterM: 2 * (w + h),
      dimensionsText: `${w.toFixed(2).replace('.', ',')} × ${h.toFixed(2).replace('.', ',')} m`,
      canCutOpening: false,
    };
  }

  return {
    faceLabel: el.name,
    areaM2: 0,
    perimeterM: 0,
    dimensionsText: '-',
    canCutOpening: false,
  };
}

export function computeWallOpeningPlacement(
  wall: BoxCadElement,
  worldHitPoint: THREE.Vector3,
  kind: 'door' | 'window'
): {
  opening: {
    id: string;
    offsetAlong: number;
    bottomY: number;
    width: number;
    height: number;
  };
  prefabPosition: [number, number, number];
  prefabRotationY: number;
} {
  const [w, h, d] = wall.size;
  const alongX = w >= d;
  const wallLen = alongX ? w : d;
  const openW = Math.min(kind === 'door' ? 1.12 : 1.82, Math.max(0.6, wallLen - 0.3));
  const openH = Math.min(kind === 'door' ? 2.22 : 1.36, Math.max(0.6, h - 0.15));
  const bottomY = kind === 'door' ? 0 : Math.min(0.9, Math.max(0.2, h - openH - 0.15));

  const dx = worldHitPoint.x - wall.position[0];
  const dz = worldHitPoint.z - wall.position[2];
  const cos = Math.cos(wall.rotationY);
  const sin = Math.sin(wall.rotationY);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;

  const rawAlong = alongX ? localX : localZ;
  const maxOffset = Math.max(0, wallLen / 2 - openW / 2 - 0.08);
  const offsetAlong = Math.max(-maxOffset, Math.min(maxOffset, rawAlong));

  const lx = alongX ? offsetAlong : 0;
  const lz = alongX ? 0 : offsetAlong;
  const wx = wall.position[0] + lx * cos + lz * sin;
  const wz = wall.position[2] - lx * sin + lz * cos;

  return {
    opening: {
      id: uid('vao'),
      offsetAlong,
      bottomY,
      width: openW,
      height: openH,
    },
    prefabPosition: [wx, wall.position[1] + bottomY, wz],
    prefabRotationY: alongX ? wall.rotationY : wall.rotationY + Math.PI / 2,
  };
}

export function computeGarageGateWallPlacement(
  wall: BoxCadElement,
  worldHitPoint: THREE.Vector3,
  gateWidth: number,
  gateHeight: number
): {
  opening: {
    id: string;
    offsetAlong: number;
    bottomY: number;
    width: number;
    height: number;
  };
  gatePosition: [number, number, number];
  gateRotationY: number;
  fittedWidth: number;
  fittedHeight: number;
} {
  const [w, h, d] = wall.size;
  const alongX = w >= d;
  const wallLen = alongX ? w : d;
  const fittedWidth = Math.min(gateWidth, Math.max(1.2, wallLen - 0.3));
  const fittedHeight = Math.min(gateHeight, Math.max(1.8, h - 0.15));

  const dx = worldHitPoint.x - wall.position[0];
  const dz = worldHitPoint.z - wall.position[2];
  const cos = Math.cos(wall.rotationY);
  const sin = Math.sin(wall.rotationY);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;

  const rawAlong = alongX ? localX : localZ;
  const maxOffset = Math.max(0, wallLen / 2 - fittedWidth / 2 - 0.12);
  const offsetAlong = Math.max(-maxOffset, Math.min(maxOffset, rawAlong));

  const lx = alongX ? offsetAlong : 0;
  const lz = alongX ? 0 : offsetAlong;
  const wx = wall.position[0] + lx * cos + lz * sin;
  const wz = wall.position[2] - lx * sin + lz * cos;

  return {
    opening: {
      id: uid('vao_portao'),
      offsetAlong,
      bottomY: 0,
      width: fittedWidth,
      height: fittedHeight,
    },
    gatePosition: [wx, wall.position[1], wz],
    gateRotationY: alongX ? wall.rotationY : wall.rotationY + Math.PI / 2,
    fittedWidth,
    fittedHeight,
  };
}


