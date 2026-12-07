import * as THREE from 'three';
import type {
  BoxCadElement,
  CadElement,
  CadSceneState,
  LayerTag,
  MaterialId,
  PrefabKind,
  ViewStyle,
  WallOpening,
} from '../types/cad';
import { getStyledMaterial, type MaterialLibrary } from './materials';
import { buildRoofObject3D } from './roofBuilder';
import { buildGarageGateObject3D } from './garageGateBuilder';

const EDGE_MATERIAL = new THREE.LineBasicMaterial({
  color: 0x1e293b,
  transparent: true,
  opacity: 0.78,
});

const HIDDEN_LINE_EDGE_MATERIAL = new THREE.LineBasicMaterial({
  color: 0x0f172a,
  transparent: false,
  opacity: 1.0,
});

const SELECTED_EDGE_MATERIAL = new THREE.LineBasicMaterial({
  color: 0x0284c7,
  transparent: true,
  opacity: 1.0,
});

const SWING_ARC_MATERIAL = new THREE.LineBasicMaterial({
  color: 0x0369a1,
  transparent: true,
  opacity: 0.9,
});

function addEdgeLines(
  mesh: THREE.Mesh,
  isSelected: boolean,
  showEdges: boolean,
  viewStyle: ViewStyle
) {
  const forceEdges =
    isSelected || viewStyle === 'hiddenLine' || viewStyle === 'xray';
  if (!showEdges && !forceEdges) return;
  const edges = new THREE.EdgesGeometry(mesh.geometry, 22);
  const mat = isSelected
    ? SELECTED_EDGE_MATERIAL
    : viewStyle === 'hiddenLine'
    ? HIDDEN_LINE_EDGE_MATERIAL
    : EDGE_MATERIAL;
  const line = new THREE.LineSegments(edges, mat);
  line.raycast = () => {};
  mesh.add(line);
}

function createGableRoofGeometry(
  width: number,
  height: number,
  depth: number
): THREE.BufferGeometry {
  const hw = width / 2;
  const hd = depth / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(0, height);
  shape.closePath();

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    steps: 1,
  });
  extrudeGeo.translate(0, 0, -hd);
  extrudeGeo.computeVertexNormals();
  return extrudeGeo;
}

function createBoxWithOpeningsGroup(
  el: BoxCadElement,
  mat: THREE.Material,
  isSelected: boolean,
  showEdges: boolean,
  viewStyle: ViewStyle
): THREE.Group {
  const group = new THREE.Group();
  const [w, h, d] = el.size;
  const openings = el.openings ?? [];
  const alongX = w >= d;
  const wallLen = alongX ? w : d;
  const wallThick = alongX ? d : w;

  // Sort openings along main axis and clamp inside wall bounds
  const sorted: WallOpening[] = [...openings]
    .map((o) => ({
      ...o,
      width: Math.min(o.width, Math.max(0.4, wallLen - 0.3)),
      height: Math.min(o.height, Math.max(0.4, h - 0.15)),
    }))
    .sort((a, b) => a.offsetAlong - b.offsetAlong);

  const addSeg = (
    segCenterAlong: number,
    segLen: number,
    segBottomY: number,
    segHeight: number
  ) => {
    if (segLen < 0.03 || segHeight < 0.03) return;
    const gx = alongX ? segLen : wallThick;
    const gz = alongX ? wallThick : segLen;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(gx, segHeight, gz), mat);
    mesh.position.set(
      alongX ? segCenterAlong : 0,
      segBottomY + segHeight / 2,
      alongX ? 0 : segCenterAlong
    );
    mesh.castShadow = viewStyle !== 'hiddenLine' && viewStyle !== 'xray';
    mesh.receiveShadow = true;
    mesh.userData.elementId = el.id;
    addEdgeLines(mesh, isSelected, showEdges, viewStyle);
    group.add(mesh);
  };

  let cursor = -wallLen / 2;
  for (const op of sorted) {
    const start = Math.max(-wallLen / 2 + 0.05, op.offsetAlong - op.width / 2);
    const end = Math.min(wallLen / 2 - 0.05, op.offsetAlong + op.width / 2);
    if (end <= start) continue;

    // Solid pier before opening
    if (start > cursor + 0.03) {
      addSeg((cursor + start) / 2, start - cursor, 0, h);
    }
    // Sill below opening (for windows)
    if (op.bottomY > 0.03) {
      addSeg((start + end) / 2, end - start, 0, op.bottomY);
    }
    // Lintel above opening
    const topOpening = op.bottomY + op.height;
    if (topOpening < h - 0.03) {
      addSeg((start + end) / 2, end - start, topOpening, h - topOpening);
    }
    cursor = end;
  }

  // Remaining solid pier after last opening
  if (cursor < wallLen / 2 - 0.03) {
    addSeg((cursor + wallLen / 2) / 2, wallLen / 2 - cursor, 0, h);
  }

  group.position.set(el.position[0], el.position[1], el.position[2]);
  group.rotation.y = el.rotationY;
  group.userData.elementId = el.id;
  return group;
}

function createPrefabGroup(
  prefabKind: PrefabKind,
  primaryMaterial: THREE.Material,
  library: MaterialLibrary,
  viewStyle: ViewStyle,
  isSelected: boolean,
  showEdges: boolean,
  elementId: string,
  dimensions?: [number, number, number]
): THREE.Group {
  const group = new THREE.Group();
  const s = (id: MaterialId) => getStyledMaterial(library, id, viewStyle);

  const addPart = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0]
  ) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = viewStyle !== 'hiddenLine' && viewStyle !== 'xray';
    m.receiveShadow = true;
    m.userData.elementId = elementId;
    addEdgeLines(m, isSelected, showEdges, viewStyle);
    group.add(m);
  };

  if (prefabKind === 'door') {
    const w = dimensions?.[0] ?? 0.9;
    const h = dimensions?.[1] ?? 2.15;
    const t = dimensions?.[2] ?? 0.2;
    const leafW = Math.max(0.5, w - 0.12);
    const leafH = h - 0.06;
    const hingeX = -leafW / 2;

    addPart(new THREE.BoxGeometry(w + 0.04, 0.025, t + 0.04), s('travertine'), [0, 0.0125, 0]);
    addPart(new THREE.BoxGeometry(0.06, h, t + 0.02), s('slate'), [-w / 2 + 0.03, h / 2, 0]);
    addPart(new THREE.BoxGeometry(0.06, h, t + 0.02), s('slate'), [w / 2 - 0.03, h / 2, 0]);
    addPart(new THREE.BoxGeometry(w, 0.06, t + 0.02), s('slate'), [0, h - 0.03, 0]);

    const openAngle = 0.68;
    addPart(
      new THREE.BoxGeometry(leafW, leafH, 0.048),
      primaryMaterial,
      [hingeX + (leafW / 2) * Math.cos(openAngle), leafH / 2 + 0.02, (leafW / 2) * Math.sin(openAngle)],
      [0, -openAngle, 0]
    );
    addPart(
      new THREE.BoxGeometry(0.12, 0.03, 0.1),
      s('steel'),
      [hingeX + leafW * 0.84 * Math.cos(openAngle), 1.02, leafW * 0.84 * Math.sin(openAngle)],
      [0, -openAngle, 0]
    );
    const arcPts: THREE.Vector3[] = [new THREE.Vector3(hingeX, 0.02, 0)];
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * (Math.PI / 2);
      arcPts.push(new THREE.Vector3(hingeX + Math.cos(a) * leafW, 0.02, Math.sin(a) * leafW));
    }
    arcPts.push(new THREE.Vector3(hingeX, 0.02, 0));
    const arcLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(arcPts), SWING_ARC_MATERIAL);
    arcLine.raycast = () => {};
    group.add(arcLine);
  } else if (prefabKind === 'doubleDoor') {
    const w = dimensions?.[0] ?? 1.6;
    const h = dimensions?.[1] ?? 2.2;
    const t = dimensions?.[2] ?? 0.22;
    const leafW = (w - 0.14) / 2;
    const leafH = h - 0.06;

    addPart(new THREE.BoxGeometry(w + 0.04, 0.025, t + 0.04), s('travertine'), [0, 0.0125, 0]);
    addPart(new THREE.BoxGeometry(0.06, h, t + 0.02), s('slate'), [-w / 2 + 0.03, h / 2, 0]);
    addPart(new THREE.BoxGeometry(0.06, h, t + 0.02), s('slate'), [w / 2 - 0.03, h / 2, 0]);
    addPart(new THREE.BoxGeometry(w, 0.06, t + 0.02), s('slate'), [0, h - 0.03, 0]);

    const openAngle = 0.55;
    const leftHinge = -w / 2 + 0.06;
    const rightHinge = w / 2 - 0.06;
    addPart(
      new THREE.BoxGeometry(leafW, leafH, 0.048),
      primaryMaterial,
      [leftHinge + (leafW / 2) * Math.cos(openAngle), leafH / 2 + 0.02, (leafW / 2) * Math.sin(openAngle)],
      [0, -openAngle, 0]
    );
    addPart(
      new THREE.BoxGeometry(leafW, leafH, 0.048),
      primaryMaterial,
      [rightHinge - (leafW / 2) * Math.cos(openAngle), leafH / 2 + 0.02, (leafW / 2) * Math.sin(openAngle)],
      [0, openAngle, 0]
    );
    for (const dir of [-1, 1]) {
      const hx = dir < 0 ? leftHinge : rightHinge;
      const pts: THREE.Vector3[] = [new THREE.Vector3(hx, 0.02, 0)];
      for (let i = 0; i <= 14; i++) {
        const a = (i / 14) * (Math.PI / 2);
        pts.push(new THREE.Vector3(hx + (dir < 0 ? 1 : -1) * Math.cos(a) * leafW, 0.02, Math.sin(a) * leafW));
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), SWING_ARC_MATERIAL);
      line.raycast = () => {};
      group.add(line);
    }
  } else if (prefabKind === 'window') {
    const w = dimensions?.[0] ?? 1.6;
    const h = dimensions?.[1] ?? 1.3;
    const t = dimensions?.[2] ?? 0.2;
    addPart(new THREE.BoxGeometry(w + 0.04, 0.05, t + 0.04), s('travertine'), [0, 0.025, 0]);
    addPart(new THREE.BoxGeometry(w, 0.06, t + 0.02), s('slate'), [0, h - 0.03, 0]);
    addPart(new THREE.BoxGeometry(0.06, h, t + 0.02), s('slate'), [-w / 2 + 0.03, h / 2, 0]);
    addPart(new THREE.BoxGeometry(0.06, h, t + 0.02), s('slate'), [w / 2 - 0.03, h / 2, 0]);
    if (w >= 1.2) {
      addPart(new THREE.BoxGeometry(0.045, h - 0.06, t - 0.02), s('slate'), [0, h / 2, 0]);
    }
    addPart(new THREE.BoxGeometry(w - 0.08, h - 0.08, 0.035), s('glass'), [0, h / 2, 0]);
  } else if (prefabKind === 'bed') {
    const bw = dimensions?.[0] ?? 1.55;
    const bd = dimensions?.[2] ?? 2.0;
    addPart(new THREE.BoxGeometry(bw, 0.2, bd), primaryMaterial, [0, 0.16, 0]);
    addPart(new THREE.BoxGeometry(bw, 1.0, 0.09), primaryMaterial, [0, 0.5, -bd / 2 + 0.05]);
    for (const [lx, lz] of [
      [-bw / 2 + 0.08, -bd / 2 + 0.08],
      [bw / 2 - 0.08, -bd / 2 + 0.08],
      [-bw / 2 + 0.08, bd / 2 - 0.08],
      [bw / 2 - 0.08, bd / 2 - 0.08],
    ]) {
      addPart(new THREE.CylinderGeometry(0.03, 0.025, 0.12, 8), s('slate'), [lx, 0.06, lz]);
    }
    addPart(new THREE.BoxGeometry(bw - 0.08, 0.2, bd - 0.14), s('plaster'), [0, 0.36, 0.03]);
    addPart(new THREE.BoxGeometry(bw - 0.04, 0.055, bd * 0.6), s('coolTile'), [0, 0.47, bd * 0.18]);
    if (bw >= 1.3) {
      addPart(new THREE.BoxGeometry(0.54, 0.1, 0.34), s('travertine'), [-bw * 0.24, 0.5, -bd * 0.33]);
      addPart(new THREE.BoxGeometry(0.54, 0.1, 0.34), s('travertine'), [bw * 0.24, 0.5, -bd * 0.33]);
    } else {
      addPart(new THREE.BoxGeometry(0.54, 0.1, 0.34), s('travertine'), [0, 0.5, -bd * 0.33]);
    }
  } else if (prefabKind === 'sofa') {
    addPart(new THREE.BoxGeometry(2.16, 0.14, 0.86), s('wood'), [0, 0.13, 0]);
    for (const [lx, lz] of [[-1.0, -0.36], [1.0, -0.36], [-1.0, 0.36], [1.0, 0.36]]) {
      addPart(new THREE.CylinderGeometry(0.03, 0.022, 0.08, 8), s('steel'), [lx, 0.04, lz]);
    }
    addPart(new THREE.BoxGeometry(0.22, 0.56, 0.88), primaryMaterial, [-0.99, 0.41, 0]);
    addPart(new THREE.BoxGeometry(0.22, 0.56, 0.88), primaryMaterial, [0.99, 0.41, 0]);
    addPart(new THREE.BoxGeometry(1.78, 0.64, 0.18), primaryMaterial, [0, 0.5, -0.35]);
    for (const cx of [-0.58, 0, 0.58]) {
      addPart(new THREE.BoxGeometry(0.56, 0.18, 0.68), primaryMaterial, [cx, 0.29, 0.08]);
      addPart(new THREE.BoxGeometry(0.54, 0.34, 0.16), primaryMaterial, [cx, 0.56, -0.18], [-0.14, 0, 0]);
    }
  } else if (prefabKind === 'table') {
    const tw = dimensions?.[0] ?? 1.5;
    const th = dimensions?.[1] ?? 0.74;
    const td = dimensions?.[2] ?? 0.85;
    addPart(new THREE.BoxGeometry(tw, 0.05, td), primaryMaterial, [0, th - 0.025, 0]);
    addPart(new THREE.BoxGeometry(tw * 0.88, 0.06, td * 0.82), primaryMaterial, [0, th - 0.075, 0]);
    for (const [lx, lz] of [
      [-tw / 2 + 0.08, -td / 2 + 0.08],
      [tw / 2 - 0.08, -td / 2 + 0.08],
      [-tw / 2 + 0.08, td / 2 - 0.08],
      [tw / 2 - 0.08, td / 2 - 0.08],
    ]) {
      addPart(new THREE.BoxGeometry(0.055, th - 0.04, 0.055), s('slate'), [lx, (th - 0.04) / 2, lz]);
    }
  } else if (prefabKind === 'sink') {
    const sw = dimensions?.[0] ?? 0.95;
    const sd = dimensions?.[2] ?? 0.54;
    addPart(new THREE.BoxGeometry(sw - 0.04, 0.78, sd - 0.04), primaryMaterial, [0, 0.39, 0]);
    addPart(new THREE.BoxGeometry(sw, 0.05, sd), s('travertine'), [0, 0.805, 0]);
    addPart(new THREE.CylinderGeometry(0.2, 0.16, 0.1, 16), s('plaster'), [0, 0.85, 0.02]);
    addPart(new THREE.CylinderGeometry(0.018, 0.022, 0.22, 10), s('steel'), [0, 0.93, -sd / 2 + 0.08]);
    addPart(new THREE.BoxGeometry(0.03, 0.03, 0.13), s('steel'), [0, 1.03, -sd / 2 + 0.14]);
  } else if (prefabKind === 'toilet') {
    addPart(new THREE.CylinderGeometry(0.15, 0.18, 0.34, 16), primaryMaterial, [0, 0.17, 0.06]);
    addPart(new THREE.CylinderGeometry(0.19, 0.15, 0.12, 18), primaryMaterial, [0, 0.36, 0.08]);
    addPart(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 18), s('travertine'), [0, 0.435, 0.08]);
    addPart(new THREE.BoxGeometry(0.36, 0.42, 0.17), primaryMaterial, [0, 0.55, -0.21]);
    addPart(new THREE.CylinderGeometry(0.02, 0.02, 0.02, 10), s('steel'), [0, 0.77, -0.21]);
  } else if (prefabKind === 'barstool') {
    addPart(new THREE.CylinderGeometry(0.18, 0.2, 0.025, 16), s('steel'), [0, 0.0125, 0]);
    addPart(new THREE.CylinderGeometry(0.028, 0.028, 0.68, 12), s('steel'), [0, 0.36, 0]);
    addPart(new THREE.TorusGeometry(0.14, 0.012, 8, 18), s('steel'), [0, 0.26, 0], [Math.PI / 2, 0, 0]);
    addPart(new THREE.CylinderGeometry(0.19, 0.18, 0.07, 18), primaryMaterial, [0, 0.73, 0]);
  } else if (prefabKind === 'stove') {
    addPart(new THREE.BoxGeometry(0.74, 0.84, 0.62), primaryMaterial, [0, 0.42, 0]);
    addPart(new THREE.BoxGeometry(0.76, 0.04, 0.64), s('steel'), [0, 0.86, 0]);
    for (const [bx, bz] of [[-0.18, -0.14], [0.18, -0.14], [-0.18, 0.14], [0.18, 0.14]]) {
      addPart(new THREE.CylinderGeometry(0.065, 0.075, 0.02, 14), s('slate'), [bx, 0.89, bz]);
    }
    addPart(new THREE.BoxGeometry(0.58, 0.44, 0.03), s('glass'), [0, 0.42, 0.31]);
    addPart(new THREE.BoxGeometry(0.72, 0.09, 0.04), s('slate'), [0, 0.76, 0.31]);
  } else if (prefabKind === 'fridge') {
    addPart(new THREE.BoxGeometry(0.72, 1.82, 0.7), primaryMaterial, [0, 0.91, 0]);
    addPart(new THREE.BoxGeometry(0.68, 0.52, 0.04), s('steel'), [0, 0.32, 0.36]);
    addPart(new THREE.BoxGeometry(0.68, 1.15, 0.04), s('steel'), [0, 1.21, 0.36]);
    addPart(new THREE.BoxGeometry(0.025, 0.38, 0.04), s('slate'), [0.24, 1.16, 0.39]);
    addPart(new THREE.BoxGeometry(0.025, 0.24, 0.04), s('slate'), [0.24, 0.34, 0.39]);
  } else if (prefabKind === 'showerBox') {
    const bw = dimensions?.[0] ?? 0.85;
    const bd = dimensions?.[2] ?? 0.85;
    addPart(new THREE.BoxGeometry(bw, 0.04, bd), s('travertine'), [0, 0.02, 0]);
    addPart(new THREE.BoxGeometry(0.04, 2.05, bd), s('glass'), [bw / 2 - 0.02, 1.045, 0]);
    addPart(new THREE.BoxGeometry(bw, 0.04, 0.04), s('steel'), [0, 2.07, -bd / 2 + 0.02]);
    addPart(new THREE.BoxGeometry(0.04, 0.04, bd), s('steel'), [bw / 2 - 0.02, 2.07, 0]);
    addPart(new THREE.CylinderGeometry(0.015, 0.015, 0.35, 8), s('steel'), [-bw / 2 + 0.18, 2.05, 0], [0, 0, Math.PI / 2]);
    addPart(new THREE.CylinderGeometry(0.09, 0.06, 0.04, 14), s('steel'), [-bw / 2 + 0.34, 2.01, 0]);
  } else if (prefabKind === 'laundryTub') {
    addPart(new THREE.BoxGeometry(0.1, 0.74, 0.5), s('concrete'), [-0.25, 0.37, 0]);
    addPart(new THREE.BoxGeometry(0.1, 0.74, 0.5), s('concrete'), [0.25, 0.37, 0]);
    addPart(new THREE.BoxGeometry(0.64, 0.16, 0.56), primaryMaterial, [0, 0.79, 0]);
    addPart(new THREE.BoxGeometry(0.56, 0.05, 0.18), s('slate'), [0, 0.88, -0.17]);
    addPart(new THREE.CylinderGeometry(0.016, 0.018, 0.2, 10), s('steel'), [0, 0.96, -0.2]);
  } else if (prefabKind === 'washer') {
    addPart(new THREE.BoxGeometry(0.62, 0.85, 0.6), primaryMaterial, [0, 0.425, 0]);
    addPart(new THREE.BoxGeometry(0.6, 0.12, 0.03), s('slate'), [0, 0.77, 0.305]);
    addPart(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 18), s('steel'), [0, 0.4, 0.305], [Math.PI / 2, 0, 0]);
    addPart(new THREE.CylinderGeometry(0.15, 0.15, 0.045, 16), s('glass'), [0, 0.4, 0.31], [Math.PI / 2, 0, 0]);
  } else if (prefabKind === 'shrub') {
    addPart(new THREE.DodecahedronGeometry(0.32, 1), primaryMaterial, [0, 0.28, 0]);
    addPart(new THREE.DodecahedronGeometry(0.24, 1), primaryMaterial, [-0.22, 0.22, 0.12]);
    addPart(new THREE.DodecahedronGeometry(0.22, 1), primaryMaterial, [0.22, 0.2, -0.1]);
  } else if (prefabKind === 'curvedGarden') {
    // Organic S-curved front garden bed matching floor plan (5.20m wide x 5.45m deep)
    const gw = dimensions?.[0] ?? 5.2;
    const gd = dimensions?.[2] ?? 5.45;
    const shape = new THREE.Shape();
    shape.moveTo(0.2, 0);
    shape.lineTo(gw, 0);
    shape.lineTo(gw, gd);
    shape.lineTo(1.75, gd);
    shape.bezierCurveTo(1.5, gd * 0.68, 0.85, gd * 0.45, 0.45, gd * 0.28);
    shape.bezierCurveTo(0.12, gd * 0.14, 0.05, gd * 0.04, 0.2, 0);
    shape.closePath();

    const grassGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.095, bevelEnabled: false });
    grassGeo.rotateX(-Math.PI / 2);
    addPart(grassGeo, primaryMaterial, [0, 0.015, 0]);

    const borderGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.04, bevelSegments: 1 });
    borderGeo.rotateX(-Math.PI / 2);
    addPart(borderGeo, s('travertine'), [0, 0.01, 0]);
  } else if (prefabKind === 'stairs') {
    const steps = 8;
    const stepH = 0.22;
    const stepD = 0.32;
    for (let i = 0; i < steps; i++) {
      addPart(
        new THREE.BoxGeometry(1.2, stepH, stepD),
        primaryMaterial,
        [0, stepH * 0.5 + i * stepH, -1.12 + i * stepD]
      );
    }
    addPart(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 12), s('steel'), [0.56, 0.55, -1.1]);
    addPart(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 12), s('steel'), [0.56, 2.08, 1.1]);
    addPart(
      new THREE.BoxGeometry(0.045, 0.045, 2.75),
      s('steel'),
      [0.56, 1.78, 0],
      [-0.59, 0, 0]
    );
  } else if (prefabKind === 'column') {
    addPart(new THREE.BoxGeometry(0.64, 0.18, 0.64), primaryMaterial, [0, 0.09, 0]);
    addPart(new THREE.CylinderGeometry(0.24, 0.27, 0.12, 20), primaryMaterial, [0, 0.24, 0]);
    addPart(new THREE.CylinderGeometry(0.19, 0.22, 2.42, 20), primaryMaterial, [0, 1.51, 0]);
    addPart(new THREE.CylinderGeometry(0.25, 0.2, 0.14, 20), primaryMaterial, [0, 2.79, 0]);
    addPart(new THREE.BoxGeometry(0.62, 0.14, 0.62), primaryMaterial, [0, 2.93, 0]);
  } else if (prefabKind === 'tree') {
    addPart(new THREE.CylinderGeometry(0.16, 0.24, 0.28, 10), s('wood'), [0, 0.14, 0]);
    addPart(new THREE.CylinderGeometry(0.11, 0.16, 1.35, 10), s('wood'), [0, 0.82, 0]);
    addPart(new THREE.DodecahedronGeometry(0.85, 1), s('grass'), [0, 2.25, 0]);
    addPart(new THREE.DodecahedronGeometry(0.68, 1), s('grass'), [-0.48, 2.05, 0.3]);
    addPart(new THREE.DodecahedronGeometry(0.65, 1), s('grass'), [0.48, 2.1, -0.25]);
    addPart(new THREE.DodecahedronGeometry(0.6, 1), s('grass'), [0.08, 2.9, 0.08]);
  } else if (prefabKind === 'pergola') {
    const postGeo = new THREE.BoxGeometry(0.16, 2.6, 0.16);
    addPart(postGeo, primaryMaterial, [-1.85, 1.3, -1.35]);
    addPart(postGeo, primaryMaterial, [1.85, 1.3, -1.35]);
    addPart(postGeo, primaryMaterial, [-1.85, 1.3, 1.35]);
    addPart(postGeo, primaryMaterial, [1.85, 1.3, 1.35]);
    addPart(new THREE.BoxGeometry(4.1, 0.18, 0.16), primaryMaterial, [0, 2.65, -1.35]);
    addPart(new THREE.BoxGeometry(4.1, 0.18, 0.16), primaryMaterial, [0, 2.65, 1.35]);
    for (let i = -2; i <= 2; i++) {
      addPart(new THREE.BoxGeometry(0.1, 0.16, 3.2), primaryMaterial, [i * 0.82, 2.78, 0]);
    }
  }

  return group;
}

export function buildElementObject3D(
  el: CadElement,
  library: MaterialLibrary,
  isSelected: boolean,
  showEdges: boolean,
  viewStyle: ViewStyle = 'textured'
): THREE.Object3D {
  const mat = getStyledMaterial(library, el.materialId, viewStyle);

  if (el.kind === 'box') {
    if (el.openings && el.openings.length > 0) {
      return createBoxWithOpeningsGroup(el, mat, isSelected, showEdges, viewStyle);
    }
    const [w, h, d] = el.size;
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(el.position[0], el.position[1] + h / 2, el.position[2]);
    mesh.rotation.y = el.rotationY;
    mesh.castShadow = viewStyle !== 'hiddenLine' && viewStyle !== 'xray';
    mesh.receiveShadow = true;
    mesh.userData.elementId = el.id;
    addEdgeLines(mesh, isSelected, showEdges, viewStyle);
    return mesh;
  }

  if (el.kind === 'cylinder') {
    const geo = new THREE.CylinderGeometry(
      el.radius,
      el.radius,
      el.height,
      el.segments
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(
      el.position[0],
      el.position[1] + el.height / 2,
      el.position[2]
    );
    mesh.rotation.y = el.rotationY;
    mesh.castShadow = viewStyle !== 'hiddenLine' && viewStyle !== 'xray';
    mesh.receiveShadow = true;
    mesh.userData.elementId = el.id;
    addEdgeLines(mesh, isSelected, showEdges, viewStyle);
    return mesh;
  }

  if (el.kind === 'roof') {
    return buildRoofObject3D(
      el,
      mat,
      library,
      viewStyle,
      isSelected,
      showEdges,
      addEdgeLines
    );
  }

  if (el.kind === 'gableRoof') {
    const [w, h, d] = el.size;
    const geo = createGableRoofGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(el.position[0], el.position[1], el.position[2]);
    mesh.rotation.y = el.rotationY;
    mesh.castShadow = viewStyle !== 'hiddenLine' && viewStyle !== 'xray';
    mesh.receiveShadow = true;
    mesh.userData.elementId = el.id;
    addEdgeLines(mesh, isSelected, showEdges, viewStyle);
    return mesh;
  }

  if (el.kind === 'garageGate') {
    return buildGarageGateObject3D(
      el,
      library,
      isSelected,
      showEdges,
      viewStyle,
      addEdgeLines
    );
  }

  const group = createPrefabGroup(
    el.prefabKind,
    mat,
    library,
    viewStyle,
    isSelected,
    showEdges,
    el.id,
    el.dimensions
  );
  group.position.set(el.position[0], el.position[1], el.position[2]);
  group.rotation.y = el.rotationY;
  group.scale.setScalar(el.scale);
  group.userData.elementId = el.id;
  return group;
}

export function createScaleFigure(): THREE.Group {
  const group = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.78,
    metalness: 0.05,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe2b89b,
    roughness: 0.65,
    metalness: 0.0,
  });
  const trouserMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    metalness: 0.02,
  });

  const parts: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; pos: [number, number, number] }> = [
    { geo: new THREE.BoxGeometry(0.14, 0.78, 0.16), mat: trouserMat, pos: [-0.1, 0.39, 0] },
    { geo: new THREE.BoxGeometry(0.14, 0.78, 0.16), mat: trouserMat, pos: [0.1, 0.39, 0] },
    { geo: new THREE.BoxGeometry(0.38, 0.64, 0.22), mat: coatMat, pos: [0, 1.1, 0] },
    { geo: new THREE.BoxGeometry(0.11, 0.56, 0.12), mat: coatMat, pos: [-0.26, 1.12, 0] },
    { geo: new THREE.BoxGeometry(0.11, 0.56, 0.12), mat: coatMat, pos: [0.26, 1.12, 0] },
    { geo: new THREE.SphereGeometry(0.125, 16, 14), mat: skinMat, pos: [0, 1.56, 0] },
  ];

  for (const p of parts) {
    const m = new THREE.Mesh(p.geo, p.mat);
    m.position.set(p.pos[0], p.pos[1], p.pos[2]);
    m.castShadow = true;
    m.receiveShadow = true;
    addEdgeLines(m, false, true, 'textured');
    group.add(m);
  }
  group.position.set(4.5, 0.16, -2.0);
  group.name = 'EscalaHumana';
  return group;
}

export function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const line = obj as THREE.LineSegments;
    if (line.geometry) {
      line.geometry.dispose();
    }
  });
}

export const PREFAB_CATALOG: Array<{
  kind: PrefabKind;
  name: string;
  category: 'Aberturas' | 'Mobiliário' | 'Estrutura';
  defaultMaterial: MaterialId;
  dimensionsLabel: string;
}> = [
  {
    kind: 'door',
    name: 'Porta c/ Abertura',
    category: 'Aberturas',
    defaultMaterial: 'wood',
    dimensionsLabel: '0,9 × 2,1 m',
  },
  {
    kind: 'doubleDoor',
    name: 'Porta Dupla',
    category: 'Aberturas',
    defaultMaterial: 'wood',
    dimensionsLabel: '1,6 × 2,2 m',
  },
  {
    kind: 'window',
    name: 'Janela',
    category: 'Aberturas',
    defaultMaterial: 'glass',
    dimensionsLabel: '1,6 × 1,3 m',
  },
  {
    kind: 'bed',
    name: 'Cama Casal',
    category: 'Mobiliário',
    defaultMaterial: 'wood',
    dimensionsLabel: '1,6 × 2,0 m',
  },
  {
    kind: 'sofa',
    name: 'Sofá 3 Lugares',
    category: 'Mobiliário',
    defaultMaterial: 'concrete',
    dimensionsLabel: '2,2 × 0,9 m',
  },
  {
    kind: 'table',
    name: 'Mesa',
    category: 'Mobiliário',
    defaultMaterial: 'wood',
    dimensionsLabel: '1,5 × 0,9 m',
  },
  {
    kind: 'barstool',
    name: 'Banqueta Alta',
    category: 'Mobiliário',
    defaultMaterial: 'wood',
    dimensionsLabel: '0,4 × 0,7 m',
  },
  {
    kind: 'stove',
    name: 'Fogão 4 Bocas',
    category: 'Mobiliário',
    defaultMaterial: 'plaster',
    dimensionsLabel: '0,7 × 0,6 m',
  },
  {
    kind: 'fridge',
    name: 'Geladeira Inox',
    category: 'Mobiliário',
    defaultMaterial: 'steel',
    dimensionsLabel: '0,7 × 1,8 m',
  },
  {
    kind: 'sink',
    name: 'Pia / Bancada',
    category: 'Mobiliário',
    defaultMaterial: 'wood',
    dimensionsLabel: '1,0 × 0,5 m',
  },
  {
    kind: 'toilet',
    name: 'Vaso Sanitário',
    category: 'Mobiliário',
    defaultMaterial: 'plaster',
    dimensionsLabel: '0,4 × 0,7 m',
  },
  {
    kind: 'showerBox',
    name: 'Box Chuveiro',
    category: 'Mobiliário',
    defaultMaterial: 'glass',
    dimensionsLabel: '0,8 × 2,1 m',
  },
  {
    kind: 'laundryTub',
    name: 'Tanque Lavar',
    category: 'Mobiliário',
    defaultMaterial: 'plaster',
    dimensionsLabel: '0,6 × 0,6 m',
  },
  {
    kind: 'washer',
    name: 'Máquina de Lavar',
    category: 'Mobiliário',
    defaultMaterial: 'plaster',
    dimensionsLabel: '0,6 × 0,6 m',
  },
  {
    kind: 'stairs',
    name: 'Escada Reta',
    category: 'Estrutura',
    defaultMaterial: 'travertine',
    dimensionsLabel: '1,2 × 2,0 m',
  },
  {
    kind: 'column',
    name: 'Pilar Clássico',
    category: 'Estrutura',
    defaultMaterial: 'travertine',
    dimensionsLabel: '0,6 × 3,0 m',
  },
  {
    kind: 'pergola',
    name: 'Pérgola Madeira',
    category: 'Estrutura',
    defaultMaterial: 'wood',
    dimensionsLabel: '4,0 × 2,8 m',
  },
  {
    kind: 'shrub',
    name: 'Arbusto Jardim',
    category: 'Estrutura',
    defaultMaterial: 'grass',
    dimensionsLabel: '0,7 × 0,6 m',
  },
  {
    kind: 'tree',
    name: 'Árvore Paisagismo',
    category: 'Estrutura',
    defaultMaterial: 'grass',
    dimensionsLabel: '1,8 × 3,5 m',
  },
];

export function sunHourToAngles(hour: number): {
  azimuth: number;
  elevation: number;
} {
  // 6:00 (East, low) -> 12:15 (North/overhead high) -> 18:30 (West, low)
  const clamped = Math.max(6, Math.min(18.5, hour));
  const t = (clamped - 6) / 12.5; // 0..1
  const azimuth = 90 - t * 180; // +90° (East) to -90° (West)
  const elevation = Math.max(8, Math.sin(t * Math.PI) * 72);
  return { azimuth, elevation };
}

export const DEFAULT_LAYERS: LayerTag[] = [
  { id: 'paredes', name: 'Paredes', color: '#dc2626', visible: true },
  { id: 'piso', name: 'Piso e Calçadas', color: '#0284c7', visible: true },
  { id: 'esquadrias', name: 'Esquadrias & Portões', color: '#0891b2', visible: true },
  { id: 'mobiliario', name: 'Mobiliário', color: '#7c3aed', visible: true },
  { id: 'telhado', name: 'Telhado', color: '#b45309', visible: true },
  { id: 'paisagismo', name: 'Jardim & Área Externa', color: '#15803d', visible: true },
];

export function inferElementLayerId(el: CadElement): string {
  if (el.layerId) return el.layerId;
  if (el.kind === 'gableRoof' || el.kind === 'roof') return 'telhado';
  if (el.kind === 'garageGate') return 'esquadrias';
  if (el.kind === 'prefab') {
    if (el.prefabKind === 'door' || el.prefabKind === 'doubleDoor' || el.prefabKind === 'window') {
      return 'esquadrias';
    }
    if (
      el.prefabKind === 'tree' ||
      el.prefabKind === 'pergola' ||
      el.prefabKind === 'shrub' ||
      el.prefabKind === 'curvedGarden'
    ) {
      return 'paisagismo';
    }
    if (el.prefabKind === 'column' || el.prefabKind === 'stairs') return 'paredes';
    return 'mobiliario';
  }
  if (el.kind === 'box') {
    if (el.materialId === 'grass' || el.materialId === 'asphalt') return 'paisagismo';
    if (el.materialId === 'glass') return 'esquadrias';
    if (el.size[1] <= 0.45 && Math.min(el.size[0], el.size[2]) > 0.4) return 'piso';
    return 'paredes';
  }
  return 'paredes';
}

export function createModernVillaPreset(): CadSceneState {
  const { azimuth, elevation } = sunHourToAngles(14.5);
  return {
    projectName: 'Pavilhão Residencial Moderno',
    layers: DEFAULT_LAYERS.map((l) => ({ ...l })),
    activeLayerId: 'paredes',
    sunHour: 14.5,
    sunAzimuth: azimuth,
    sunElevation: elevation,
    showShadows: true,
    showGrid: true,
    showEdges: true,
    showScaleFigure: true,
    viewStyle: 'textured',
    projectionMode: 'perspective',
    snapStep: 0.25,
    elements: [
      {
        id: 'el_terreno',
        kind: 'box',
        name: 'Terreno Gramado',
        layerId: 'paisagismo',
        position: [0, 0, 0],
        size: [14, 0.12, 12],
        rotationY: 0,
        materialId: 'grass',
      },
      {
        id: 'el_radier',
        kind: 'box',
        name: 'Base Travertino',
        layerId: 'piso',
        position: [0, 0.12, 0],
        size: [9.5, 0.22, 7.5],
        rotationY: 0,
        materialId: 'travertine',
      },
      {
        id: 'el_parede_fundo',
        kind: 'box',
        name: 'Parede Principal',
        layerId: 'paredes',
        position: [0, 0.34, -3.2],
        size: [8.8, 3.0, 0.28],
        rotationY: 0,
        materialId: 'plaster',
        openings: [
          {
            id: 'vao_janela_fundo',
            offsetAlong: -1.8,
            bottomY: 0.9,
            width: 1.82,
            height: 1.36,
          },
        ],
      },
      {
        id: 'el_janela_fundo',
        kind: 'prefab',
        prefabKind: 'window',
        name: 'Janela Fundo',
        layerId: 'esquadrias',
        position: [-1.8, 1.24, -3.2],
        rotationY: 0,
        scale: 1,
        materialId: 'glass',
      },
      {
        id: 'el_parede_esq',
        kind: 'box',
        name: 'Parede Lateral',
        layerId: 'paredes',
        position: [-4.26, 0.34, -0.2],
        size: [0.28, 3.0, 6.28],
        rotationY: 0,
        materialId: 'concrete',
      },
      {
        id: 'el_parede_tijolo',
        kind: 'box',
        name: 'Parede Entrada',
        layerId: 'paredes',
        position: [2.6, 0.34, 0.7],
        size: [3.2, 3.4, 0.28],
        rotationY: 0,
        materialId: 'brick',
        openings: [
          {
            id: 'vao_porta_entrada',
            offsetAlong: 0,
            bottomY: 0,
            width: 1.12,
            height: 2.22,
          },
        ],
      },
      {
        id: 'el_parede_dir',
        kind: 'box',
        name: 'Parede Direita',
        layerId: 'paredes',
        position: [4.06, 0.34, -1.2],
        size: [0.28, 3.4, 4.08],
        rotationY: 0,
        materialId: 'brick',
      },
      {
        id: 'el_laje_teto',
        kind: 'box',
        name: 'Laje Superior',
        layerId: 'piso',
        position: [-1.2, 3.34, -0.4],
        size: [7.2, 0.28, 6.4],
        rotationY: 0,
        materialId: 'concrete',
      },
      {
        id: 'el_telhado',
        kind: 'gableRoof',
        name: 'Cobertura Duas Águas',
        layerId: 'telhado',
        position: [2.6, 3.74, -1.2],
        size: [3.6, 1.35, 4.1],
        rotationY: 0,
        materialId: 'roofTile',
      },
      {
        id: 'el_vidro_fachada',
        kind: 'box',
        name: 'Pele de Vidro',
        layerId: 'esquadrias',
        position: [-1.4, 0.34, 2.55],
        size: [5.4, 3.0, 0.08],
        rotationY: 0,
        materialId: 'glass',
      },
      {
        id: 'el_porta',
        kind: 'prefab',
        prefabKind: 'door',
        name: 'Porta Entrada',
        layerId: 'esquadrias',
        position: [2.6, 0.34, 0.7],
        rotationY: 0,
        scale: 1,
        materialId: 'wood',
      },
      {
        id: 'el_sofa',
        kind: 'prefab',
        prefabKind: 'sofa',
        name: 'Sofá Sala',
        layerId: 'mobiliario',
        position: [-1.5, 0.34, -0.8],
        rotationY: 0,
        scale: 1,
        materialId: 'concrete',
      },
      {
        id: 'el_mesa',
        kind: 'prefab',
        prefabKind: 'table',
        name: 'Mesa Jantar',
        layerId: 'mobiliario',
        position: [-1.5, 0.34, 1.1],
        rotationY: 0,
        scale: 1,
        materialId: 'wood',
      },
      {
        id: 'el_pergola',
        kind: 'prefab',
        prefabKind: 'pergola',
        name: 'Pérgola Varanda',
        layerId: 'paisagismo',
        position: [-1.5, 0.34, 4.3],
        rotationY: 0,
        scale: 1,
        materialId: 'wood',
      },
      {
        id: 'el_arvore',
        kind: 'prefab',
        prefabKind: 'tree',
        name: 'Árvore Jardim',
        layerId: 'paisagismo',
        position: [5.4, 0.12, 3.6],
        rotationY: 0.4,
        scale: 1.05,
        materialId: 'grass',
      },
    ],
    guides: [],
    dimensions: [
      {
        id: 'dim_1',
        start: [-4.75, 0.36, 3.75],
        end: [4.75, 0.36, 3.75],
      },
    ],
  };
}

export function createEmptyProject(): CadSceneState {
  const { azimuth, elevation } = sunHourToAngles(14.5);
  return {
    projectName: 'Novo Projeto 3D',
    layers: DEFAULT_LAYERS.map((l) => ({ ...l })),
    activeLayerId: 'paredes',
    sunHour: 14.5,
    sunAzimuth: azimuth,
    sunElevation: elevation,
    showShadows: true,
    showGrid: true,
    showEdges: true,
    showScaleFigure: true,
    viewStyle: 'textured',
    projectionMode: 'perspective',
    snapStep: 0.25,
    elements: [],
    guides: [],
    dimensions: [],
  };
}
