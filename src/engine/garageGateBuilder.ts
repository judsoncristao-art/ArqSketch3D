import * as THREE from 'three';
import type {
  GarageGateCadElement,
  GarageGateColorId,
  GarageGateConfig,
  GarageGateStyle,
  GarageGateType,
  MaterialId,
  ViewStyle,
} from '../types/cad';
import { getStyledMaterial, type MaterialLibrary } from './materials';

export const DEFAULT_GARAGE_GATE_CONFIG: GarageGateConfig = {
  gateType: 'tilting',
  gateStyle: 'woodSlats',
  gateColor: 'graphite',
  width: 4.6,
  height: 2.2,
  depth: 0.14,
  openOutward: false,
};

export const GATE_TYPE_LABELS: Record<GarageGateType, string> = {
  tilting: 'Basculante',
  sliding: 'Deslizante / Correr',
  pivoting1: 'Pivotante (1 Folha)',
  pivoting2: 'Pivotante (2 Folhas)',
  rolling: 'De Enrolar',
};

export const GATE_STYLE_LABELS: Record<GarageGateStyle, string> = {
  slattedMetal: 'Grade / Metalon',
  solidPanel: 'Chapa / Lambri',
  woodSlats: 'Ripado Madeira',
  mixedGlass: 'Misto c/ Vidro',
};

export const GATE_COLOR_LABELS: Record<GarageGateColorId, string> = {
  graphite: 'Grafite',
  black: 'Preto Fosco',
  white: 'Branco',
  wood: 'Madeira',
};

const GATE_SWATCHES: Record<
  GarageGateColorId,
  { frameHex: number; panelHex: number; roughness: number; metalness: number }
> = {
  graphite: { frameHex: 0x374151, panelHex: 0x4b5563, roughness: 0.45, metalness: 0.58 },
  black: { frameHex: 0x18181b, panelHex: 0x27272a, roughness: 0.5, metalness: 0.52 },
  white: { frameHex: 0xe2e8f0, panelHex: 0xf1f5f9, roughness: 0.36, metalness: 0.25 },
  wood: { frameHex: 0x334155, panelHex: 0x9a683f, roughness: 0.65, metalness: 0.12 },
};

const GATE_SWING_ARC_MAT = new THREE.LineBasicMaterial({
  color: 0x0369a1,
  transparent: true,
  opacity: 0.85,
});

const gateMaterialCache = new Map<string, THREE.MeshStandardMaterial>();

function getGateFinishMaterial(
  colorId: GarageGateColorId,
  role: 'frame' | 'panel',
  viewStyle: ViewStyle,
  library: MaterialLibrary
): THREE.Material {
  if (viewStyle === 'hiddenLine') {
    return getStyledMaterial(library, 'plaster', 'hiddenLine');
  }
  if (viewStyle === 'xray') {
    return getStyledMaterial(library, 'steel', 'xray');
  }

  const key = `${colorId}_${role}_${viewStyle}`;
  const cached = gateMaterialCache.get(key);
  if (cached) return cached;

  const spec = GATE_SWATCHES[colorId];
  const mat = new THREE.MeshStandardMaterial({
    color: role === 'frame' ? spec.frameHex : spec.panelHex,
    roughness: viewStyle === 'shaded' ? Math.min(0.85, spec.roughness + 0.15) : spec.roughness,
    metalness: viewStyle === 'shaded' ? spec.metalness * 0.6 : spec.metalness,
  });
  gateMaterialCache.set(key, mat);
  return mat;
}

type AddEdgeLinesFn = (
  mesh: THREE.Mesh,
  isSelected: boolean,
  showEdges: boolean,
  viewStyle: ViewStyle
) => void;

function buildLeafContent(
  leafW: number,
  leafH: number,
  leafThick: number,
  style: GarageGateStyle,
  colorId: GarageGateColorId,
  library: MaterialLibrary,
  viewStyle: ViewStyle,
  isSelected: boolean,
  showEdges: boolean,
  elementId: string,
  addEdgeLines: AddEdgeLinesFn
): THREE.Group {
  const leafGroup = new THREE.Group();
  const frameMat = getGateFinishMaterial(colorId, 'frame', viewStyle, library);
  const panelMat =
    colorId === 'wood'
      ? getStyledMaterial(library, 'wood', viewStyle)
      : getGateFinishMaterial(colorId, 'panel', viewStyle, library);
  const woodSlatMat = getStyledMaterial(library, 'wood', viewStyle);
  const glassMat = getStyledMaterial(library, 'glass', viewStyle);
  const steelMat = getStyledMaterial(library, 'steel', viewStyle);

  const castShadow = viewStyle !== 'hiddenLine' && viewStyle !== 'xray';

  const addMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.userData.elementId = elementId;
    addEdgeLines(m, isSelected, showEdges, viewStyle);
    leafGroup.add(m);
    return m;
  };

  const stileW = 0.065;
  const innerW = Math.max(0.2, leafW - 2 * stileW);
  const innerH = Math.max(0.2, leafH - 2 * stileW);

  // Outer perimeter stiles & rails
  addMesh(new THREE.BoxGeometry(stileW, leafH, leafThick), frameMat, -leafW / 2 + stileW / 2, 0, 0);
  addMesh(new THREE.BoxGeometry(stileW, leafH, leafThick), frameMat, leafW / 2 - stileW / 2, 0, 0);
  addMesh(new THREE.BoxGeometry(innerW, stileW, leafThick), frameMat, 0, leafH / 2 - stileW / 2, 0);
  addMesh(new THREE.BoxGeometry(innerW, stileW, leafThick), frameMat, 0, -leafH / 2 + stileW / 2, 0);

  if (style === 'slattedMetal') {
    // Mid horizontal rail + evenly spaced vertical metalon bars
    addMesh(new THREE.BoxGeometry(innerW, 0.05, leafThick * 0.85), frameMat, 0, 0, 0);
    const spacing = 0.14;
    const count = Math.max(4, Math.floor(innerW / spacing));
    const step = innerW / count;
    const barGeo = new THREE.BoxGeometry(0.032, innerH, 0.032);
    for (let i = 1; i < count; i++) {
      const bx = -innerW / 2 + i * step;
      addMesh(barGeo, frameMat, bx, 0, 0);
    }
  } else if (style === 'solidPanel') {
    // Solid lambri sheet with recessed horizontal ribs
    addMesh(new THREE.BoxGeometry(innerW, innerH, leafThick * 0.38), panelMat, 0, 0, 0);
    const ribCount = Math.max(4, Math.round(innerH / 0.22));
    const ribH = innerH / ribCount;
    for (let i = 0; i < ribCount; i++) {
      const ry = -innerH / 2 + (i + 0.5) * ribH;
      addMesh(
        new THREE.BoxGeometry(innerW - 0.02, Math.max(0.05, ribH - 0.024), leafThick * 0.56),
        panelMat,
        0,
        ry,
        0
      );
    }
  } else if (style === 'woodSlats') {
    // Rear structural steel crossbars + horizontal warm wood slats
    addMesh(new THREE.BoxGeometry(0.04, innerH, 0.03), frameMat, -innerW * 0.25, 0, -0.018);
    addMesh(new THREE.BoxGeometry(0.04, innerH, 0.03), frameMat, innerW * 0.25, 0, -0.018);
    const slatPitch = 0.11;
    const count = Math.max(6, Math.round(innerH / slatPitch));
    const slatStep = innerH / count;
    const slatH = Math.max(0.05, slatStep - 0.018);
    for (let i = 0; i < count; i++) {
      const sy = -innerH / 2 + (i + 0.5) * slatStep;
      addMesh(
        new THREE.BoxGeometry(innerW - 0.01, slatH, leafThick * 0.55),
        woodSlatMat,
        0,
        sy,
        0.01
      );
    }
  } else if (style === 'mixedGlass') {
    // Lower solid grooved lambri + middle transom bar + upper glass band with mullions
    const glassBandH = Math.min(0.62, innerH * 0.34);
    const lowerH = Math.max(0.3, innerH - glassBandH - 0.05);
    const lowerCenterY = -innerH / 2 + lowerH / 2;
    const transomY = -innerH / 2 + lowerH + 0.025;
    const glassCenterY = innerH / 2 - glassBandH / 2;

    addMesh(new THREE.BoxGeometry(innerW, lowerH, leafThick * 0.52), panelMat, 0, lowerCenterY, 0);
    const ribCount = Math.max(3, Math.round(lowerH / 0.22));
    const ribStep = lowerH / ribCount;
    for (let i = 0; i < ribCount; i++) {
      const ry = -innerH / 2 + (i + 0.5) * ribStep;
      addMesh(
        new THREE.BoxGeometry(innerW - 0.02, Math.max(0.05, ribStep - 0.022), leafThick * 0.64),
        panelMat,
        0,
        ry,
        0
      );
    }

    addMesh(new THREE.BoxGeometry(innerW, 0.05, leafThick * 0.85), frameMat, 0, transomY, 0);
    addMesh(new THREE.BoxGeometry(innerW, glassBandH, 0.025), glassMat, 0, glassCenterY, 0);

    const panes = Math.max(3, Math.round(innerW / 0.75));
    for (let p = 1; p < panes; p++) {
      const mx = -innerW / 2 + (p / panes) * innerW;
      addMesh(new THREE.BoxGeometry(0.035, glassBandH, leafThick * 0.72), frameMat, mx, glassCenterY, 0);
    }
  }

  // Subtle metallic handle/lock plate near center or bottom
  addMesh(new THREE.BoxGeometry(0.04, 0.16, leafThick + 0.024), steelMat, leafW * 0.36, -leafH * 0.14, 0);

  return leafGroup;
}

export function buildGarageGateObject3D(
  el: GarageGateCadElement,
  library: MaterialLibrary,
  isSelected: boolean,
  showEdges: boolean,
  viewStyle: ViewStyle,
  addEdgeLines: AddEdgeLinesFn,
  initialProgress?: number
): THREE.Group {
  const group = new THREE.Group();
  const [w, h, d] = el.size;
  const castShadow = viewStyle !== 'hiddenLine' && viewStyle !== 'xray';

  const frameMat = getGateFinishMaterial(el.gateColor, 'frame', viewStyle, library);
  const railMat = getStyledMaterial(library, 'steel', viewStyle);
  const boxMat = getGateFinishMaterial(el.gateColor, 'panel', viewStyle, library);

  const addStaticPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rot: [number, number, number] = [0, 0, 0]
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.userData.elementId = el.id;
    addEdgeLines(m, isSelected, showEdges, viewStyle);
    group.add(m);
    return m;
  };

  const postW = 0.075;
  const postD = Math.max(0.09, d);

  // Side guide columns/jambs
  addStaticPart(new THREE.BoxGeometry(postW, h, postD), frameMat, -w / 2 + postW / 2, h / 2, 0);
  addStaticPart(new THREE.BoxGeometry(postW, h, postD), frameMat, w / 2 - postW / 2, h / 2, 0);

  // Top lintel frame or rolling housing box
  if (el.gateType === 'rolling') {
    const drumBoxH = 0.28;
    const drumBoxD = Math.max(0.32, d + 0.16);
    addStaticPart(
      new THREE.BoxGeometry(w, drumBoxH, drumBoxD),
      boxMat,
      0,
      h - drumBoxH / 2,
      -0.04
    );
  } else {
    addStaticPart(new THREE.BoxGeometry(w, 0.07, postD), frameMat, 0, h - 0.035, 0);
  }

  // Type-specific hardware tracks
  if (el.gateType === 'tilting') {
    // Counterweight side vertical boxes + ceiling suspension track inside garage
    addStaticPart(new THREE.BoxGeometry(0.055, h, 0.11), railMat, -w / 2 + postW + 0.025, h / 2, -0.06);
    addStaticPart(new THREE.BoxGeometry(0.055, h, 0.11), railMat, w / 2 - postW - 0.025, h / 2, -0.06);
    addStaticPart(new THREE.BoxGeometry(0.05, 0.04, 1.9), railMat, -w / 2 + postW + 0.03, h - 0.06, -1.0);
    addStaticPart(new THREE.BoxGeometry(0.05, 0.04, 1.9), railMat, w / 2 - postW - 0.03, h - 0.06, -1.0);
    // Central ceiling motor rail
    addStaticPart(new THREE.BoxGeometry(0.08, 0.05, 2.2), railMat, 0, h - 0.04, -1.12);
  } else if (el.gateType === 'sliding') {
    const extLen = w * 0.96;
    // Top and floor lateral track extending +X
    addStaticPart(new THREE.BoxGeometry(w + extLen, 0.045, 0.07), railMat, extLen / 2, h - 0.03, -d * 0.35);
    addStaticPart(new THREE.BoxGeometry(w + extLen, 0.022, 0.045), railMat, extLen / 2, 0.011, -d * 0.35);
  } else if (el.gateType === 'pivoting1' || el.gateType === 'pivoting2') {
    const dir = el.openOutward ? -1 : 1;
    const clearW = Math.max(0.6, w - 2 * postW - 0.02);
    if (el.gateType === 'pivoting1') {
      const pts: THREE.Vector3[] = [new THREE.Vector3(-clearW / 2, 0.02, 0)];
      for (let i = 0; i <= 16; i++) {
        const a = (i / 16) * (Math.PI / 2);
        pts.push(
          new THREE.Vector3(
            -clearW / 2 + Math.cos(a) * clearW,
            0.02,
            -dir * Math.sin(a) * clearW
          )
        );
      }
      const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), GATE_SWING_ARC_MAT);
      arc.raycast = () => {};
      group.add(arc);
    } else {
      const halfLeaf = clearW / 2;
      for (const side of [-1, 1]) {
        const hx = side * (clearW / 2);
        const pts: THREE.Vector3[] = [new THREE.Vector3(hx, 0.02, 0)];
        for (let i = 0; i <= 12; i++) {
          const a = (i / 12) * (Math.PI / 2);
          pts.push(
            new THREE.Vector3(
              hx + (side < 0 ? 1 : -1) * Math.cos(a) * halfLeaf,
              0.02,
              -dir * Math.sin(a) * halfLeaf
            )
          );
        }
        const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), GATE_SWING_ARC_MAT);
        arc.raycast = () => {};
        group.add(arc);
      }
    }
  }

  // Movable Gate Leaf(s)
  const leafClearW = Math.max(0.5, w - 2 * postW - 0.04);
  const leafClearH =
    el.gateType === 'rolling'
      ? Math.max(0.5, h - 0.28)
      : Math.max(0.5, h - 0.09);
  const leafThick = Math.min(0.08, Math.max(0.045, d * 0.55));

  group.userData.elementId = el.id;
  group.userData.isGarageGate = true;
  group.userData.gateType = el.gateType;
  group.userData.gateDims = [w, h, d, leafClearW, leafClearH];
  group.userData.openOutward = Boolean(el.openOutward);

  if (el.gateType === 'tilting') {
    const leaf = buildLeafContent(
      leafClearW,
      leafClearH,
      leafThick,
      el.gateStyle,
      el.gateColor,
      library,
      viewStyle,
      isSelected,
      showEdges,
      el.id,
      addEdgeLines
    );
    leaf.position.set(0, leafClearH / 2 + 0.02, 0);
    group.add(leaf);
    group.userData.tiltingLeaf = leaf;
  } else if (el.gateType === 'sliding') {
    const leaf = buildLeafContent(
      leafClearW,
      leafClearH,
      leafThick,
      el.gateStyle,
      el.gateColor,
      library,
      viewStyle,
      isSelected,
      showEdges,
      el.id,
      addEdgeLines
    );
    leaf.position.set(0, leafClearH / 2 + 0.02, -d * 0.2);
    group.add(leaf);
    group.userData.slidingLeaf = leaf;
  } else if (el.gateType === 'pivoting1') {
    const pivotLeft = new THREE.Group();
    pivotLeft.position.set(-leafClearW / 2, 0, 0);
    const leaf = buildLeafContent(
      leafClearW,
      leafClearH,
      leafThick,
      el.gateStyle,
      el.gateColor,
      library,
      viewStyle,
      isSelected,
      showEdges,
      el.id,
      addEdgeLines
    );
    leaf.position.set(leafClearW / 2, leafClearH / 2 + 0.02, 0);
    pivotLeft.add(leaf);
    group.add(pivotLeft);
    group.userData.pivotLeft = pivotLeft;
  } else if (el.gateType === 'pivoting2') {
    const halfW = (leafClearW - 0.02) / 2;
    const pivotLeft = new THREE.Group();
    pivotLeft.position.set(-leafClearW / 2, 0, 0);
    const leftLeaf = buildLeafContent(
      halfW,
      leafClearH,
      leafThick,
      el.gateStyle,
      el.gateColor,
      library,
      viewStyle,
      isSelected,
      showEdges,
      el.id,
      addEdgeLines
    );
    leftLeaf.position.set(halfW / 2, leafClearH / 2 + 0.02, 0);
    pivotLeft.add(leftLeaf);

    const pivotRight = new THREE.Group();
    pivotRight.position.set(leafClearW / 2, 0, 0);
    const rightLeaf = buildLeafContent(
      halfW,
      leafClearH,
      leafThick,
      el.gateStyle,
      el.gateColor,
      library,
      viewStyle,
      isSelected,
      showEdges,
      el.id,
      addEdgeLines
    );
    rightLeaf.position.set(-halfW / 2, leafClearH / 2 + 0.02, 0);
    pivotRight.add(rightLeaf);

    group.add(pivotLeft);
    group.add(pivotRight);
    group.userData.pivotLeft = pivotLeft;
    group.userData.pivotRight = pivotRight;
  } else if (el.gateType === 'rolling') {
    const slatCount = 12;
    const slatH = leafClearH / slatCount;
    const slatMat =
      el.gateStyle === 'woodSlats'
        ? getStyledMaterial(library, 'wood', viewStyle)
        : el.gateStyle === 'slattedMetal'
        ? frameMat
        : getGateFinishMaterial(el.gateColor, 'panel', viewStyle, library);
    const slats: Array<{ mesh: THREE.Mesh; baseY: number }> = [];
    for (let i = 0; i < slatCount; i++) {
      const baseY = (i + 0.5) * slatH + 0.015;
      const geo = new THREE.BoxGeometry(leafClearW, Math.max(0.04, slatH - 0.008), 0.036);
      const m = new THREE.Mesh(geo, slatMat);
      m.position.set(0, baseY, 0);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      m.userData.elementId = el.id;
      addEdgeLines(m, isSelected, showEdges, viewStyle);
      group.add(m);
      slats.push({ mesh: m, baseY });
    }
    group.userData.rollingSlats = slats;
  }

  group.position.set(el.position[0], el.position[1], el.position[2]);
  group.rotation.y = el.rotationY;

  const t = initialProgress ?? (el.isOpen ? 1 : 0);
  applyGarageGateAnimation(group, t);

  return group;
}

export function applyGarageGateAnimation(group: THREE.Object3D, progress: number) {
  const t = THREE.MathUtils.clamp(progress, 0, 1);
  const gateType = group.userData.gateType as GarageGateType | undefined;
  const dims = group.userData.gateDims as
    | [number, number, number, number, number]
    | undefined;
  if (!gateType || !dims) return;

  const [, h, d, leafW, leafH] = dims;
  const openOutward = Boolean(group.userData.openOutward);

  if (gateType === 'tilting') {
    const leaf = group.userData.tiltingLeaf as THREE.Object3D | undefined;
    if (!leaf) return;
    // Articulated tilting/counterweight track motion:
    // Top edge slides inward (-Z) along ceiling rails; leaf tilts smoothly up to horizontal
    const alpha = t * 1.48; // ~85 deg
    const yTop = h - 0.09;
    const zTop = -t * leafH * 0.88;
    leaf.rotation.x = -alpha;
    leaf.position.y = yTop - (leafH / 2) * Math.cos(alpha);
    leaf.position.z = zTop + (leafH / 2) * Math.sin(alpha);
  } else if (gateType === 'sliding') {
    const leaf = group.userData.slidingLeaf as THREE.Object3D | undefined;
    if (!leaf) return;
    leaf.position.x = t * (leafW * 0.96);
    leaf.position.z = -d * 0.2;
  } else if (gateType === 'pivoting1') {
    const pivotLeft = group.userData.pivotLeft as THREE.Object3D | undefined;
    if (!pivotLeft) return;
    const dir = openOutward ? -1 : 1;
    pivotLeft.rotation.y = dir * t * 1.54;
  } else if (gateType === 'pivoting2') {
    const pivotLeft = group.userData.pivotLeft as THREE.Object3D | undefined;
    const pivotRight = group.userData.pivotRight as THREE.Object3D | undefined;
    const dir = openOutward ? -1 : 1;
    if (pivotLeft) pivotLeft.rotation.y = dir * t * 1.54;
    if (pivotRight) pivotRight.rotation.y = -dir * t * 1.54;
  } else if (gateType === 'rolling') {
    const slats = group.userData.rollingSlats as
      | Array<{ mesh: THREE.Mesh; baseY: number }>
      | undefined;
    if (!slats) return;
    const travel = leafH - 0.06;
    const drumY = h - 0.26;
    for (const item of slats) {
      const curY = item.baseY + t * travel;
      if (curY >= drumY) {
        item.mesh.visible = false;
      } else {
        item.mesh.visible = true;
        item.mesh.position.y = curY;
      }
    }
  }
}

export function getGateDefaultMaterialId(color: GarageGateColorId): MaterialId {
  return color === 'wood' ? 'wood' : 'steel';
}
