import type {
  BoxCadElement,
  CadElement,
  TourViewpointId,
  WallOpening,
} from '../types/cad';
import { inferElementLayerId } from './prefabs';

export const EYE_HEIGHT_ABOVE_FLOOR = 1.65;
export const WALK_PLAYER_RADIUS = 0.22;

export interface TourViewpoint {
  id: TourViewpointId;
  label: string;
  shortLabel: string;
  isInterior: boolean;
  position: [number, number, number];
  lookAt: [number, number, number];
}

export const DEFAULT_TOUR_VIEWPOINTS: TourViewpoint[] = [
  {
    id: 'exterior',
    label: 'Vista Geral Externa',
    shortLabel: 'Geral Externa',
    isInterior: false,
    position: [15.5, 4.4, 7.2],
    lookAt: [6.0, 1.35, -9.2],
  },
  {
    id: 'garagem',
    label: 'Garagem',
    shortLabel: 'Garagem',
    isInterior: true,
    position: [2.7, 1.81, -5.5],
    lookAt: [2.7, 1.5, -9.4],
  },
  {
    id: 'sala',
    label: 'Sala de Estar',
    shortLabel: 'Sala de Estar',
    isInterior: true,
    position: [8.3, 1.83, -6.5],
    lookAt: [9.8, 1.4, -12.6],
  },
  {
    id: 'cozinha',
    label: 'Cozinha Americana',
    shortLabel: 'Cozinha',
    isInterior: true,
    position: [10.05, 1.83, -12.55],
    lookAt: [9.9, 1.35, -15.4],
  },
  {
    id: 'corredor',
    label: 'Corredor Íntimo',
    shortLabel: 'Corredor',
    isInterior: true,
    position: [4.75, 1.83, -10.5],
    lookAt: [4.75, 1.5, -15.8],
  },
  {
    id: 'quarto_casal',
    label: 'Quarto Casal / Suíte',
    shortLabel: 'Quarto Casal',
    isInterior: true,
    position: [4.45, 1.83, -16.75],
    lookAt: [2.7, 1.3, -19.0],
  },
  {
    id: 'quarto_1',
    label: 'Quarto 1',
    shortLabel: 'Quarto 1',
    isInterior: true,
    position: [3.65, 1.83, -13.5],
    lookAt: [2.05, 1.3, -12.5],
  },
  {
    id: 'quarto_2',
    label: 'Quarto 2',
    shortLabel: 'Quarto 2',
    isInterior: true,
    position: [5.9, 1.83, -12.25],
    lookAt: [7.2, 1.3, -14.7],
  },
  {
    id: 'area_servico',
    label: 'Área de Serviço',
    shortLabel: 'Área Serviço',
    isInterior: false,
    position: [7.2, 1.81, -16.75],
    lookAt: [10.0, 1.3, -16.3],
  },
];

interface RoomZone {
  name: string;
  insideHouse: boolean;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const HOUSE_ROOM_ZONES: RoomZone[] = [
  { name: 'Quarto Casal / Suíte', insideHouse: true, minX: 1.2, maxX: 5.4, minZ: -20.3, maxZ: -15.8 },
  { name: 'Banho Casal / Suíte', insideHouse: true, minX: 1.2, maxX: 4.2, minZ: -15.8, maxZ: -14.25 },
  { name: 'Quarto 1', insideHouse: true, minX: 1.2, maxX: 4.2, minZ: -14.25, maxZ: -11.3 },
  { name: 'Banho Social', insideHouse: true, minX: 1.2, maxX: 4.2, minZ: -11.3, maxZ: -9.8 },
  { name: 'Corredor Íntimo', insideHouse: true, minX: 4.2, maxX: 5.4, minZ: -15.8, maxZ: -9.8 },
  { name: 'Despensa', insideHouse: true, minX: 5.3, maxX: 6.9, minZ: -11.45, maxZ: -9.95 },
  { name: 'Quarto 2', insideHouse: true, minX: 5.4, maxX: 8.6, minZ: -15.8, maxZ: -11.3 },
  { name: 'Cozinha Americana', insideHouse: true, minX: 8.5, maxX: 11.7, minZ: -15.9, maxZ: -11.3 },
  { name: 'Sala de Estar', insideHouse: true, minX: 6.7, maxX: 11.7, minZ: -11.3, maxZ: -5.5 },
  { name: 'Garagem', insideHouse: true, minX: 0.0, maxX: 5.4, minZ: -9.8, maxZ: -4.5 },
  { name: 'Área de Serviço', insideHouse: false, minX: 5.4, maxX: 11.7, minZ: -17.6, maxZ: -15.9 },
  { name: 'Passarela / Jardim', insideHouse: false, minX: -0.4, maxX: 12.2, minZ: -5.5, maxZ: 0.2 },
];

export interface WalkColliderBox {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cos: number;
  sin: number;
  minY: number;
  maxY: number;
}

export interface WalkFloorSurface {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cos: number;
  sin: number;
  topY: number;
}

export function buildWalkColliders(elements: CadElement[]): WalkColliderBox[] {
  const colliders: WalkColliderBox[] = [];

  for (const el of elements) {
    if (el.kind === 'garageGate') {
      if (!el.isOpen) {
        const [w, h, d] = el.size;
        colliders.push({
          cx: el.position[0],
          cz: el.position[2],
          halfW: w / 2,
          halfD: Math.max(0.1, d / 2),
          cos: Math.cos(el.rotationY),
          sin: Math.sin(el.rotationY),
          minY: el.position[1],
          maxY: el.position[1] + h,
        });
      }
      continue;
    }

    const layerId = inferElementLayerId(el);
    if (
      layerId === 'piso' ||
      layerId === 'telhado' ||
      layerId === 'paisagismo' ||
      layerId === 'esquadrias'
    ) {
      continue;
    }

    if (el.kind === 'box') {
      const [w, h, d] = el.size;
      if (h < 0.5) continue;

      const cos = Math.cos(el.rotationY);
      const sin = Math.sin(el.rotationY);
      const baseY = el.position[1];
      const openings = el.openings ?? [];

      if (openings.length === 0) {
        colliders.push({
          cx: el.position[0],
          cz: el.position[2],
          halfW: w / 2,
          halfD: d / 2,
          cos,
          sin,
          minY: baseY,
          maxY: baseY + h,
        });
        continue;
      }

      const alongX = w >= d;
      const wallLen = alongX ? w : d;
      const wallThick = alongX ? d : w;

      const sorted: WallOpening[] = [...openings]
        .map((o) => ({
          ...o,
          width: Math.min(o.width, Math.max(0.4, wallLen - 0.3)),
          height: Math.min(o.height, Math.max(0.4, h - 0.15)),
        }))
        .sort((a, b) => a.offsetAlong - b.offsetAlong);

      const pushSegment = (
        segCenterAlong: number,
        segLen: number,
        segBottomY: number,
        segHeight: number
      ) => {
        if (segLen < 0.04 || segHeight < 0.04) return;
        const lx = alongX ? segCenterAlong : 0;
        const lz = alongX ? 0 : segCenterAlong;
        colliders.push({
          cx: el.position[0] + lx * cos + lz * sin,
          cz: el.position[2] - lx * sin + lz * cos,
          halfW: (alongX ? segLen : wallThick) / 2,
          halfD: (alongX ? wallThick : segLen) / 2,
          cos,
          sin,
          minY: baseY + segBottomY,
          maxY: baseY + segBottomY + segHeight,
        });
      };

      let cursor = -wallLen / 2;
      for (const op of sorted) {
        const start = Math.max(-wallLen / 2 + 0.05, op.offsetAlong - op.width / 2);
        const end = Math.min(wallLen / 2 - 0.05, op.offsetAlong + op.width / 2);
        if (end <= start) continue;

        if (start > cursor + 0.03) {
          pushSegment((cursor + start) / 2, start - cursor, 0, h);
        }
        // Only add sill collider if tall enough to block walking (e.g., window sill > 0.45m)
        if (op.bottomY > 0.45) {
          pushSegment((start + end) / 2, end - start, 0, op.bottomY);
        }
        cursor = end;
      }

      if (cursor < wallLen / 2 - 0.03) {
        pushSegment((cursor + wallLen / 2) / 2, wallLen / 2 - cursor, 0, h);
      }
    } else if (el.kind === 'cylinder') {
      if (el.height < 0.5) continue;
      colliders.push({
        cx: el.position[0],
        cz: el.position[2],
        halfW: el.radius,
        halfD: el.radius,
        cos: 1,
        sin: 0,
        minY: el.position[1],
        maxY: el.position[1] + el.height,
      });
    } else if (el.kind === 'prefab') {
      if (el.prefabKind === 'column' || el.prefabKind === 'showerBox') {
        const dims = el.dimensions ?? [0.35, 2.5, 0.35];
        colliders.push({
          cx: el.position[0],
          cz: el.position[2],
          halfW: dims[0] / 2,
          halfD: dims[2] / 2,
          cos: Math.cos(el.rotationY),
          sin: Math.sin(el.rotationY),
          minY: el.position[1],
          maxY: el.position[1] + dims[1],
        });
      }
    }
  }

  return colliders;
}

export function buildWalkFloors(elements: CadElement[]): WalkFloorSurface[] {
  const floors: WalkFloorSurface[] = [];
  for (const el of elements) {
    if (el.kind !== 'box') continue;
    const layerId = inferElementLayerId(el);
    if (layerId !== 'piso' && layerId !== 'paisagismo') {
      // Allow stepping onto low horizontal slabs too (h <= 0.35)
      if (el.size[1] > 0.35) continue;
    }
    if (el.size[0] < 0.3 || el.size[2] < 0.3) continue;
    floors.push({
      cx: el.position[0],
      cz: el.position[2],
      halfW: el.size[0] / 2,
      halfD: el.size[2] / 2,
      cos: Math.cos(el.rotationY),
      sin: Math.sin(el.rotationY),
      topY: el.position[1] + el.size[1],
    });
  }
  return floors;
}

export function sampleFloorHeight(
  x: number,
  z: number,
  currentFootY: number,
  floors: WalkFloorSurface[]
): number {
  let bestY = 0;
  for (const f of floors) {
    // Only step onto floors within realistic step height above feet
    if (f.topY > currentFootY + 0.55) continue;
    const dx = x - f.cx;
    const dz = z - f.cz;
    const lx = dx * f.cos - dz * f.sin;
    const lz = dx * f.sin + dz * f.cos;
    if (Math.abs(lx) <= f.halfW + 0.04 && Math.abs(lz) <= f.halfD + 0.04) {
      if (f.topY > bestY) {
        bestY = f.topY;
      }
    }
  }
  return bestY;
}

export function resolveWalkCollision(
  nextX: number,
  nextZ: number,
  footY: number,
  radius: number,
  colliders: WalkColliderBox[]
): { x: number; z: number } {
  let x = nextX;
  let z = nextZ;
  const bodyMinY = footY + 0.35;
  const bodyMaxY = footY + 1.75;

  // Two passes resolve corner slides cleanly
  for (let pass = 0; pass < 2; pass++) {
    for (const c of colliders) {
      if (c.maxY <= bodyMinY || c.minY >= bodyMaxY) continue;

      const dx = x - c.cx;
      const dz = z - c.cz;
      // World -> box local
      const lx = dx * c.cos - dz * c.sin;
      const lz = dx * c.sin + dz * c.cos;

      const clampedX = Math.max(-c.halfW, Math.min(c.halfW, lx));
      const clampedZ = Math.max(-c.halfD, Math.min(c.halfD, lz));

      const distX = lx - clampedX;
      const distZ = lz - clampedZ;
      const distSq = distX * distX + distZ * distZ;

      if (distSq >= radius * radius) continue;

      let pushLX = 0;
      let pushLZ = 0;
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const overlap = radius - dist;
        pushLX = (distX / dist) * overlap;
        pushLZ = (distZ / dist) * overlap;
      } else {
        // Center is inside box; push out along nearest face
        const penX = c.halfW - Math.abs(lx);
        const penZ = c.halfD - Math.abs(lz);
        if (penX < penZ) {
          pushLX = (lx >= 0 ? 1 : -1) * (penX + radius);
        } else {
          pushLZ = (lz >= 0 ? 1 : -1) * (penZ + radius);
        }
      }

      // Box local -> world
      x += pushLX * c.cos + pushLZ * c.sin;
      z += -pushLX * c.sin + pushLZ * c.cos;
    }
  }

  // Soft outer lot boundary so user never walks off into infinite void
  x = Math.max(-18, Math.min(28, x));
  z = Math.max(-34, Math.min(18, z));
  return { x, z };
}

export function detectCameraLocation(
  x: number,
  y: number,
  z: number,
  elements: CadElement[]
): { roomName: string; isInsideHouse: boolean } {
  const hasDefaultHouse = elements.some(
    (e) => e.id === 'piso_sala' || e.id === 'par_garagem_esq'
  );

  // Above ceiling/roof plane is considered exterior aerial view
  if (y > 3.15) {
    return {
      roomName: y > 7 ? 'Vista Aérea Externa' : 'Cobertura / Externa',
      isInsideHouse: false,
    };
  }

  if (hasDefaultHouse) {
    for (const zone of HOUSE_ROOM_ZONES) {
      if (
        x >= zone.minX &&
        x <= zone.maxX &&
        z >= zone.minZ &&
        z <= zone.maxZ
      ) {
        return {
          roomName: zone.name,
          isInsideHouse: zone.insideHouse && y <= 3.05,
        };
      }
    }
    return { roomName: 'Área Externa', isInsideHouse: false };
  }

  // Generic detection for user-created scenes: inside any floor slab or under a roof below 3.05m
  for (const el of elements) {
    const layer = inferElementLayerId(el);
    if (el.kind === 'roof' || (el.kind === 'box' && layer === 'piso')) {
      const [w, , d] = el.size;
      const dx = Math.abs(x - el.position[0]);
      const dz = Math.abs(z - el.position[2]);
      if (dx <= w / 2 && dz <= d / 2 && y <= 3.05) {
        return { roomName: 'Ambiente Interno', isInsideHouse: true };
      }
    }
  }

  return { roomName: 'Área Externa', isInsideHouse: false };
}

export function resolveTourViewpoint(
  id: TourViewpointId,
  elements: CadElement[]
): TourViewpoint {
  const preset =
    DEFAULT_TOUR_VIEWPOINTS.find((v) => v.id === id) ??
    DEFAULT_TOUR_VIEWPOINTS[0];
  const hasDefaultHouse = elements.some(
    (e) => e.id === 'piso_sala' || e.id === 'par_garagem_esq'
  );
  if (hasDefaultHouse || elements.length === 0) {
    return preset;
  }

  // Fallback framing for custom projects
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const el of elements) {
    if (el.kind === 'box' || el.kind === 'roof') {
      const boxEl = el as BoxCadElement;
      minX = Math.min(minX, boxEl.position[0] - boxEl.size[0] / 2);
      maxX = Math.max(maxX, boxEl.position[0] + boxEl.size[0] / 2);
      minZ = Math.min(minZ, boxEl.position[2] - boxEl.size[2] / 2);
      maxZ = Math.max(maxZ, boxEl.position[2] + boxEl.size[2] / 2);
    }
  }
  if (!Number.isFinite(minX)) return preset;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  if (id === 'exterior') {
    return {
      ...preset,
      position: [maxX + 6, 4.2, maxZ + 6],
      lookAt: [cx, 1.3, cz],
    };
  }
  return {
    ...preset,
    position: [cx, 1.83, cz + 1.2],
    lookAt: [cx, 1.4, cz - 1.5],
  };
}
