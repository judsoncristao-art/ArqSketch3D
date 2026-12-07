import * as THREE from 'three';
import type {
  MaterialId,
  RoofCadElement,
  RoofConfig,
  RoofType,
  ViewStyle,
} from '../types/cad';
import { getStyledMaterial, type MaterialLibrary } from './materials';

export const DEFAULT_ROOF_CONFIG: RoofConfig = {
  roofType: 'gable',
  slopePercent: 28,
  eaveOverhang: 0.4,
  thickness: 0.16,
  materialId: 'roofTile',
  includeStructure: true,
};

export interface HouseRoofZone {
  id: string;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseY: number; // Wall top (e.g. 0.18 + 2.80 = 2.98m)
  slabThickness: number; // Tie-beam / ceiling slab above wall top
  ridgeAxis?: 'x' | 'z';
  roofTypeOverride?: RoofType;
  houseSection: 'main' | 'sala' | 'suite' | 'garage';
}

export const DEFAULT_HOUSE_ROOF_ZONES: HouseRoofZone[] = [
  {
    id: 'telhado_principal',
    name: 'Telhado Corpo Principal',
    minX: 1.2,
    maxX: 11.7,
    minZ: -16.0,
    maxZ: -9.8,
    baseY: 2.98,
    slabThickness: 0.12,
    ridgeAxis: 'x',
    houseSection: 'main',
  },
  {
    id: 'telhado_sala',
    name: 'Telhado Sala de Estar',
    minX: 6.7,
    maxX: 11.7,
    minZ: -10.2,
    maxZ: -5.5,
    baseY: 2.98,
    slabThickness: 0.12,
    ridgeAxis: 'z',
    houseSection: 'sala',
  },
  {
    id: 'telhado_suite',
    name: 'Telhado Suíte Casal',
    minX: 1.2,
    maxX: 5.4,
    minZ: -20.3,
    maxZ: -15.8,
    baseY: 2.98,
    slabThickness: 0.12,
    ridgeAxis: 'z',
    houseSection: 'suite',
  },
  {
    id: 'telhado_garagem',
    name: 'Telhado Garagem',
    minX: 0.0,
    maxX: 5.4,
    minZ: -9.9,
    maxZ: -4.5,
    baseY: 2.98,
    slabThickness: 0.1,
    ridgeAxis: 'x',
    houseSection: 'garage',
  },
];

export function slopePercentToDegrees(slopePercent: number): number {
  return THREE.MathUtils.radToDeg(Math.atan(slopePercent / 100));
}

export function buildHouseRoof(
  houseBoundsOrRooms: HouseRoofZone[] | { minX: number; maxX: number; minZ: number; maxZ: number; baseY: number; slabThickness?: number },
  roofConfig: RoofConfig
): RoofCadElement[] {
  const zones: HouseRoofZone[] = Array.isArray(houseBoundsOrRooms)
    ? houseBoundsOrRooms
    : [
        {
          id: 'telhado_edificacao',
          name: 'Telhado da Edificação',
          minX: houseBoundsOrRooms.minX,
          maxX: houseBoundsOrRooms.maxX,
          minZ: houseBoundsOrRooms.minZ,
          maxZ: houseBoundsOrRooms.maxZ,
          baseY: houseBoundsOrRooms.baseY,
          slabThickness: houseBoundsOrRooms.slabThickness ?? 0.12,
          houseSection: 'main',
        },
      ];

  return zones.map((zone) => {
    const w = Math.max(0.6, zone.maxX - zone.minX);
    const d = Math.max(0.6, zone.maxZ - zone.minZ);
    const cx = (zone.minX + zone.maxX) / 2;
    const cz = (zone.minZ + zone.maxZ) / 2;
    return {
      id: zone.id,
      kind: 'roof',
      name: zone.name,
      layerId: 'telhado',
      position: [cx, zone.baseY, cz],
      size: [w, zone.slabThickness, d],
      rotationY: 0,
      materialId: roofConfig.materialId,
      roofType: zone.roofTypeOverride ?? roofConfig.roofType,
      slopePercent: roofConfig.slopePercent,
      eaveOverhang: roofConfig.eaveOverhang,
      thickness: roofConfig.thickness,
      includeStructure: roofConfig.includeStructure,
      ridgeAxis: zone.ridgeAxis ?? roofConfig.ridgeAxis ?? (w >= d ? 'x' : 'z'),
      houseSection: zone.houseSection,
    };
  });
}

type Vec3Tuple = [number, number, number];

function buildFacetedGeometry(
  quads: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple, Vec3Tuple]>,
  tris: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple]>,
  uvScale = 0.42
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();

  const pushTri = (p1: Vec3Tuple, p2: Vec3Tuple, p3: Vec3Tuple) => {
    a.set(p1[0], p1[1], p1[2]);
    b.set(p2[0], p2[1], p2[2]);
    c.set(p3[0], p3[1], p3[2]);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac);
    if (n.lengthSq() < 1e-10) return;
    n.normalize();

    positions.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
    normals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);

    if (Math.abs(n.y) > 0.35) {
      uvs.push(
        p1[0] * uvScale,
        p1[2] * uvScale,
        p2[0] * uvScale,
        p2[2] * uvScale,
        p3[0] * uvScale,
        p3[2] * uvScale
      );
    } else if (Math.abs(n.x) > Math.abs(n.z)) {
      uvs.push(
        p1[2] * uvScale,
        p1[1] * uvScale,
        p2[2] * uvScale,
        p2[1] * uvScale,
        p3[2] * uvScale,
        p3[1] * uvScale
      );
    } else {
      uvs.push(
        p1[0] * uvScale,
        p1[1] * uvScale,
        p2[0] * uvScale,
        p2[1] * uvScale,
        p3[0] * uvScale,
        p3[1] * uvScale
      );
    }
  };

  for (const [q0, q1, q2, q3] of quads) {
    pushTri(q0, q1, q2);
    pushTri(q0, q2, q3);
  }
  for (const [t0, t1, t2] of tris) {
    pushTri(t0, t1, t2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function buildRoofObject3D(
  el: RoofCadElement,
  primaryMaterial: THREE.Material,
  library: MaterialLibrary,
  viewStyle: ViewStyle,
  isSelected: boolean,
  showEdges: boolean,
  addEdgeLines: (
    mesh: THREE.Mesh,
    isSelected: boolean,
    showEdges: boolean,
    viewStyle: ViewStyle
  ) => void
): THREE.Group {
  const group = new THREE.Group();
  const [footW, slabH, footD] = el.size;
  const eave = Math.max(0, Math.min(1.5, el.eaveOverhang ?? 0.4));
  const thick = Math.max(0.08, Math.min(0.4, el.thickness ?? 0.16));
  const slopeRatio = Math.max(0.05, Math.min(0.8, (el.slopePercent ?? 28) / 100));
  const roofType: RoofType = el.roofType ?? 'gable';
  const ridgeAxis: 'x' | 'z' = el.ridgeAxis ?? (footW >= footD ? 'x' : 'z');

  const s = (id: MaterialId) => getStyledMaterial(library, id, viewStyle);
  const castShadow = viewStyle !== 'hiddenLine' && viewStyle !== 'xray';

  const addMesh = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    pos: Vec3Tuple = [0, 0, 0],
    rot: Vec3Tuple = [0, 0, 0]
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.userData.elementId = el.id;
    addEdgeLines(mesh, isSelected, showEdges, viewStyle);
    group.add(mesh);
  };

  // Base tie-beam / ceiling slab sitting cleanly over walls (respects 2.80m ceiling + slab)
  const collarH = Math.max(0.06, slabH || 0.12);
  addMesh(
    new THREE.BoxGeometry(footW, collarH, footD),
    s('concrete'),
    [0, collarH / 2, 0]
  );

  const roofBaseY = collarH;
  const W = footW + 2 * eave;
  const D = footD + 2 * eave;
  const hw = W / 2;
  const hd = D / 2;

  if (roofType === 'flat') {
    const platW = footW;
    const platD = footD;
    const parapetWallT = 0.16;
    const parapetH = Math.max(0.42, thick + 0.34);

    // Optional cornice / eave overhang slab
    if (eave > 0.04) {
      addMesh(
        new THREE.BoxGeometry(W, Math.max(0.1, thick * 0.8), D),
        s('plaster'),
        [0, roofBaseY + Math.max(0.1, thick * 0.8) / 2, 0]
      );
    }

    // Impermeabilized flat roof deck
    addMesh(
      new THREE.BoxGeometry(Math.max(0.2, platW - 0.16), thick, Math.max(0.2, platD - 0.16)),
      primaryMaterial,
      [0, roofBaseY + thick / 2, 0]
    );

    // 4 Perimeter Platibanda Walls
    const pMat = s('plaster');
    const innerD = Math.max(0.1, platD - 2 * parapetWallT);
    addMesh(new THREE.BoxGeometry(platW, parapetH, parapetWallT), pMat, [0, roofBaseY + parapetH / 2, -platD / 2 + parapetWallT / 2]);
    addMesh(new THREE.BoxGeometry(platW, parapetH, parapetWallT), pMat, [0, roofBaseY + parapetH / 2, platD / 2 - parapetWallT / 2]);
    addMesh(new THREE.BoxGeometry(parapetWallT, parapetH, innerD), pMat, [-platW / 2 + parapetWallT / 2, roofBaseY + parapetH / 2, 0]);
    addMesh(new THREE.BoxGeometry(parapetWallT, parapetH, innerD), pMat, [platW / 2 - parapetWallT / 2, roofBaseY + parapetH / 2, 0]);

    // Metallic coping / Rufo cap on top of Platibanda
    const capH = 0.05;
    const capMat = s('slate');
    addMesh(new THREE.BoxGeometry(platW + 0.06, capH, parapetWallT + 0.06), capMat, [0, roofBaseY + parapetH + capH / 2, -platD / 2 + parapetWallT / 2]);
    addMesh(new THREE.BoxGeometry(platW + 0.06, capH, parapetWallT + 0.06), capMat, [0, roofBaseY + parapetH + capH / 2, platD / 2 - parapetWallT / 2]);
    addMesh(new THREE.BoxGeometry(parapetWallT + 0.06, capH, innerD), capMat, [-platW / 2 + parapetWallT / 2, roofBaseY + parapetH + capH / 2, 0]);
    addMesh(new THREE.BoxGeometry(parapetWallT + 0.06, capH, innerD), capMat, [platW / 2 - parapetWallT / 2, roofBaseY + parapetH + capH / 2, 0]);
  } else if (roofType === 'single') {
    const quads: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple, Vec3Tuple]> = [];
    const tris: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple]> = [];

    if (ridgeAxis === 'x') {
      // Slopes downward from -Z (high) to +Z (low)
      const rise = D * slopeRatio;
      const fl: Vec3Tuple = [-hw, roofBaseY, hd];
      const fr: Vec3Tuple = [hw, roofBaseY, hd];
      const br: Vec3Tuple = [hw, roofBaseY + rise, -hd];
      const bl: Vec3Tuple = [-hw, roofBaseY + rise, -hd];

      const flt: Vec3Tuple = [-hw, roofBaseY + thick, hd];
      const frt: Vec3Tuple = [hw, roofBaseY + thick, hd];
      const brt: Vec3Tuple = [hw, roofBaseY + rise + thick, -hd];
      const blt: Vec3Tuple = [-hw, roofBaseY + rise + thick, -hd];

      quads.push(
        [flt, frt, brt, blt], // Top sloped deck
        [fl, bl, br, fr],     // Soffit
        [fl, fr, frt, flt],   // Front fascia (+Z)
        [fr, br, brt, frt],   // Right fascia (+X)
        [br, bl, blt, brt],   // Back fascia (-Z)
        [bl, fl, flt, blt]    // Left fascia (-X)
      );
      addMesh(buildFacetedGeometry(quads, tris), primaryMaterial);

      // Triangular side infill above wall footprint so high back wall meets slab cleanly
      const wallRise = Math.max(0.05, footD * slopeRatio);
      const ihw = footW / 2;
      const ihd = footD / 2;
      const infillQuads: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple, Vec3Tuple]> = [
        [[ihw, roofBaseY, -ihd], [-ihw, roofBaseY, -ihd], [-ihw, roofBaseY + wallRise, -ihd], [ihw, roofBaseY + wallRise, -ihd]],
      ];
      const infillTris: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple]> = [
        [[-ihw, roofBaseY, -ihd], [-ihw, roofBaseY, ihd], [-ihw, roofBaseY + wallRise, -ihd]],
        [[ihw, roofBaseY, ihd], [ihw, roofBaseY, -ihd], [ihw, roofBaseY + wallRise, -ihd]],
      ];
      addMesh(buildFacetedGeometry(infillQuads, infillTris), s('plaster'));

      if (el.includeStructure) {
        const rafterCount = Math.max(3, Math.floor(W / 1.1));
        const pitchLen = Math.hypot(D, rise);
        const angleX = Math.atan2(rise, D);
        for (let i = 0; i <= rafterCount; i++) {
          const rx = -hw + 0.14 + (i / rafterCount) * (W - 0.28);
          addMesh(
            new THREE.BoxGeometry(0.06, 0.08, pitchLen - 0.06),
            s('wood'),
            [rx, roofBaseY + rise * 0.5 - 0.04, 0],
            [angleX, 0, 0]
          );
        }
      }
    } else {
      // Slopes downward from -X (high) to +X (low)
      const rise = W * slopeRatio;
      const fl: Vec3Tuple = [-hw, roofBaseY + rise, hd];
      const fr: Vec3Tuple = [hw, roofBaseY, hd];
      const br: Vec3Tuple = [hw, roofBaseY, -hd];
      const bl: Vec3Tuple = [-hw, roofBaseY + rise, -hd];

      const flt: Vec3Tuple = [-hw, roofBaseY + rise + thick, hd];
      const frt: Vec3Tuple = [hw, roofBaseY + thick, hd];
      const brt: Vec3Tuple = [hw, roofBaseY + thick, -hd];
      const blt: Vec3Tuple = [-hw, roofBaseY + rise + thick, -hd];

      quads.push(
        [flt, frt, brt, blt],
        [fl, bl, br, fr],
        [fl, fr, frt, flt],
        [fr, br, brt, frt],
        [br, bl, blt, brt],
        [bl, fl, flt, blt]
      );
      addMesh(buildFacetedGeometry(quads, tris), primaryMaterial);

      const wallRise = Math.max(0.05, footW * slopeRatio);
      const ihw = footW / 2;
      const ihd = footD / 2;
      const infillQuads: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple, Vec3Tuple]> = [
        [[-ihw, roofBaseY, -ihd], [-ihw, roofBaseY, ihd], [-ihw, roofBaseY + wallRise, ihd], [-ihw, roofBaseY + wallRise, -ihd]],
      ];
      const infillTris: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple]> = [
        [[-ihw, roofBaseY, ihd], [ihw, roofBaseY, ihd], [-ihw, roofBaseY + wallRise, ihd]],
        [[ihw, roofBaseY, -ihd], [-ihw, roofBaseY, -ihd], [-ihw, roofBaseY + wallRise, -ihd]],
      ];
      addMesh(buildFacetedGeometry(infillQuads, infillTris), s('plaster'));

      if (el.includeStructure) {
        const rafterCount = Math.max(3, Math.floor(D / 1.1));
        const pitchLen = Math.hypot(W, rise);
        const angleZ = -Math.atan2(rise, W);
        for (let i = 0; i <= rafterCount; i++) {
          const rz = -hd + 0.14 + (i / rafterCount) * (D - 0.28);
          addMesh(
            new THREE.BoxGeometry(pitchLen - 0.06, 0.08, 0.06),
            s('wood'),
            [0, roofBaseY + rise * 0.5 - 0.04, rz],
            [0, 0, angleZ]
          );
        }
      }
    }
  } else if (roofType === 'gable') {
    const quads: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple, Vec3Tuple]> = [];
    const tris: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple]> = [];
    const ihw = footW / 2;
    const ihd = footD / 2;

    if (ridgeAxis === 'x') {
      const rise = hd * slopeRatio;
      const wallRise = Math.max(0.05, ihd * slopeRatio);

      const fl: Vec3Tuple = [-hw, roofBaseY, hd];
      const fr: Vec3Tuple = [hw, roofBaseY, hd];
      const br: Vec3Tuple = [hw, roofBaseY, -hd];
      const bl: Vec3Tuple = [-hw, roofBaseY, -hd];
      const rl: Vec3Tuple = [-hw, roofBaseY + rise, 0];
      const rr: Vec3Tuple = [hw, roofBaseY + rise, 0];

      const flt: Vec3Tuple = [-hw, roofBaseY + thick, hd];
      const frt: Vec3Tuple = [hw, roofBaseY + thick, hd];
      const brt: Vec3Tuple = [hw, roofBaseY + thick, -hd];
      const blt: Vec3Tuple = [-hw, roofBaseY + thick, -hd];
      const rlt: Vec3Tuple = [-hw, roofBaseY + rise + thick, 0];
      const rrt: Vec3Tuple = [hw, roofBaseY + rise + thick, 0];

      quads.push(
        [flt, frt, rrt, rlt], // Front slope top
        [brt, blt, rlt, rrt], // Back slope top
        [fl, rl, rr, fr],     // Front slope soffit
        [br, rr, rl, bl],     // Back slope soffit
        [fl, fr, frt, flt],   // Front eave fascia
        [br, bl, blt, brt],   // Back eave fascia
        [fr, rr, rrt, frt],   // Right front rake
        [rr, br, brt, rrt],   // Right back rake
        [rl, fl, flt, rlt],   // Left front rake
        [bl, rl, rlt, blt]    // Left back rake
      );
      addMesh(buildFacetedGeometry(quads, tris), primaryMaterial);

      // Ridge cap (Cumeeira)
      addMesh(
        new THREE.BoxGeometry(W + 0.04, 0.08, 0.2),
        primaryMaterial,
        [0, roofBaseY + rise + thick + 0.02, 0]
      );

      // Triangular masonry gable end walls (Empenas)
      const gableTris: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple]> = [
        [[-ihw, roofBaseY, -ihd], [-ihw, roofBaseY, ihd], [-ihw, roofBaseY + wallRise, 0]],
        [[ihw, roofBaseY, ihd], [ihw, roofBaseY, -ihd], [ihw, roofBaseY + wallRise, 0]],
      ];
      addMesh(buildFacetedGeometry([], gableTris), s('plaster'));

      if (el.includeStructure) {
        const rafterCount = Math.max(3, Math.floor(W / 1.15));
        const slopeLen = Math.hypot(hd, rise);
        const angX = Math.atan2(rise, hd);
        for (let i = 0; i <= rafterCount; i++) {
          const rx = -hw + 0.14 + (i / rafterCount) * (W - 0.28);
          addMesh(new THREE.BoxGeometry(0.06, 0.075, slopeLen), s('wood'), [rx, roofBaseY + rise * 0.5 - 0.035, hd * 0.5], [angX, 0, 0]);
          addMesh(new THREE.BoxGeometry(0.06, 0.075, slopeLen), s('wood'), [rx, roofBaseY + rise * 0.5 - 0.035, -hd * 0.5], [-angX, 0, 0]);
        }
      }
    } else {
      // Ridge along Z
      const rise = hw * slopeRatio;
      const wallRise = Math.max(0.05, ihw * slopeRatio);

      const fl: Vec3Tuple = [-hw, roofBaseY, hd];
      const fr: Vec3Tuple = [hw, roofBaseY, hd];
      const br: Vec3Tuple = [hw, roofBaseY, -hd];
      const bl: Vec3Tuple = [-hw, roofBaseY, -hd];
      const rf: Vec3Tuple = [0, roofBaseY + rise, hd];
      const rb: Vec3Tuple = [0, roofBaseY + rise, -hd];

      const flt: Vec3Tuple = [-hw, roofBaseY + thick, hd];
      const frt: Vec3Tuple = [hw, roofBaseY + thick, hd];
      const brt: Vec3Tuple = [hw, roofBaseY + thick, -hd];
      const blt: Vec3Tuple = [-hw, roofBaseY + thick, -hd];
      const rft: Vec3Tuple = [0, roofBaseY + rise + thick, hd];
      const rbt: Vec3Tuple = [0, roofBaseY + rise + thick, -hd];

      quads.push(
        [blt, flt, rft, rbt], // Left slope top
        [frt, brt, rbt, rft], // Right slope top
        [bl, rb, rf, fl],     // Left soffit
        [fr, rf, rb, br],     // Right soffit
        [bl, fl, flt, blt],   // Left eave fascia
        [fr, br, brt, frt],   // Right eave fascia
        [fl, rf, rft, flt],   // Front left rake
        [rf, fr, frt, rft],   // Front right rake
        [rb, bl, blt, rbt],   // Back left rake
        [br, rb, rbt, brt]    // Back right rake
      );
      addMesh(buildFacetedGeometry(quads, tris), primaryMaterial);

      // Ridge cap along Z
      addMesh(
        new THREE.BoxGeometry(0.2, 0.08, D + 0.04),
        primaryMaterial,
        [0, roofBaseY + rise + thick + 0.02, 0]
      );

      // Triangular masonry gable end walls at ±Z
      const gableTris: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple]> = [
        [[-ihw, roofBaseY, ihd], [ihw, roofBaseY, ihd], [0, roofBaseY + wallRise, ihd]],
        [[ihw, roofBaseY, -ihd], [-ihw, roofBaseY, -ihd], [0, roofBaseY + wallRise, -ihd]],
      ];
      addMesh(buildFacetedGeometry([], gableTris), s('plaster'));

      if (el.includeStructure) {
        const rafterCount = Math.max(3, Math.floor(D / 1.15));
        const slopeLen = Math.hypot(hw, rise);
        const angZ = Math.atan2(rise, hw);
        for (let i = 0; i <= rafterCount; i++) {
          const rz = -hd + 0.14 + (i / rafterCount) * (D - 0.28);
          addMesh(new THREE.BoxGeometry(slopeLen, 0.075, 0.06), s('wood'), [-hw * 0.5, roofBaseY + rise * 0.5 - 0.035, rz], [0, 0, angZ]);
          addMesh(new THREE.BoxGeometry(slopeLen, 0.075, 0.06), s('wood'), [hw * 0.5, roofBaseY + rise * 0.5 - 0.035, rz], [0, 0, -angZ]);
        }
      }
    }
  } else {
    // 'hip' — Quatro águas / Piramidal / Água furtada
    const quads: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple, Vec3Tuple]> = [];
    const tris: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple]> = [];
    const minHalf = Math.min(hw, hd);
    const rise = minHalf * slopeRatio;

    const fl: Vec3Tuple = [-hw, roofBaseY, hd];
    const fr: Vec3Tuple = [hw, roofBaseY, hd];
    const br: Vec3Tuple = [hw, roofBaseY, -hd];
    const bl: Vec3Tuple = [-hw, roofBaseY, -hd];

    const flt: Vec3Tuple = [-hw, roofBaseY + thick, hd];
    const frt: Vec3Tuple = [hw, roofBaseY + thick, hd];
    const brt: Vec3Tuple = [hw, roofBaseY + thick, -hd];
    const blt: Vec3Tuple = [-hw, roofBaseY + thick, -hd];

    // Perimeter vertical fascia
    quads.push(
      [fl, fr, frt, flt],
      [fr, br, brt, frt],
      [br, bl, blt, brt],
      [bl, fl, flt, blt]
    );

    if (Math.abs(hw - hd) < 0.08) {
      // Pyramidal roof (single apex at center)
      const apex: Vec3Tuple = [0, roofBaseY + rise, 0];
      const apexT: Vec3Tuple = [0, roofBaseY + rise + thick, 0];
      tris.push(
        [flt, frt, apexT],
        [frt, brt, apexT],
        [brt, blt, apexT],
        [blt, flt, apexT],
        [fl, apex, fr],
        [fr, apex, br],
        [br, apex, bl],
        [bl, apex, fl]
      );
      addMesh(buildFacetedGeometry(quads, tris), primaryMaterial);
    } else if (hw > hd) {
      // Ridge runs along X
      const rh = hw - hd;
      const rl: Vec3Tuple = [-rh, roofBaseY + rise, 0];
      const rr: Vec3Tuple = [rh, roofBaseY + rise, 0];
      const rlt: Vec3Tuple = [-rh, roofBaseY + rise + thick, 0];
      const rrt: Vec3Tuple = [rh, roofBaseY + rise + thick, 0];

      quads.push(
        [flt, frt, rrt, rlt], // Front hip slope
        [brt, blt, rlt, rrt], // Back hip slope
        [fl, rl, rr, fr],     // Front soffit
        [br, rr, rl, bl]      // Back soffit
      );
      tris.push(
        [blt, flt, rlt], // Left hip triangle
        [frt, brt, rrt], // Right hip triangle
        [bl, rl, fl],
        [fr, rr, br]
      );
      addMesh(buildFacetedGeometry(quads, tris), primaryMaterial);
      addMesh(
        new THREE.BoxGeometry(rh * 2 + 0.14, 0.075, 0.18),
        primaryMaterial,
        [0, roofBaseY + rise + thick + 0.02, 0]
      );
    } else {
      // Ridge runs along Z
      const rh = hd - hw;
      const rf: Vec3Tuple = [0, roofBaseY + rise, rh];
      const rb: Vec3Tuple = [0, roofBaseY + rise, -rh];
      const rft: Vec3Tuple = [0, roofBaseY + rise + thick, rh];
      const rbt: Vec3Tuple = [0, roofBaseY + rise + thick, -rh];

      quads.push(
        [blt, flt, rft, rbt], // Left hip slope
        [frt, brt, rbt, rft], // Right hip slope
        [bl, rb, rf, fl],     // Left soffit
        [fr, rf, rb, br]      // Right soffit
      );
      tris.push(
        [flt, frt, rft], // Front hip triangle
        [brt, blt, rbt], // Back hip triangle
        [fl, rf, fr],
        [br, rb, bl]
      );
      addMesh(buildFacetedGeometry(quads, tris), primaryMaterial);
      addMesh(
        new THREE.BoxGeometry(0.18, 0.075, rh * 2 + 0.14),
        primaryMaterial,
        [0, roofBaseY + rise + thick + 0.02, 0]
      );
    }

    if (el.includeStructure && eave > 0.08) {
      // Exposed timber eave frieze ring under eaves
      addMesh(
        new THREE.BoxGeometry(W - 0.12, 0.055, D - 0.12),
        s('wood'),
        [0, roofBaseY - 0.02, 0]
      );
    }
  }

  group.position.set(el.position[0], el.position[1], el.position[2]);
  group.rotation.y = el.rotationY;
  group.userData.elementId = el.id;
  return group;
}
