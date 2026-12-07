import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createMaterialLibrary,
  setMaterialLibrarySectionCut,
  type MaterialLibrary,
} from '../engine/materials';
import {
  buildWalkColliders,
  buildWalkFloors,
  detectCameraLocation,
  EYE_HEIGHT_ABOVE_FLOOR,
  resolveTourViewpoint,
  resolveWalkCollision,
  sampleFloorHeight,
  WALK_PLAYER_RADIUS,
  type WalkColliderBox,
  type WalkFloorSurface,
} from '../engine/navigation';
import {
  buildElementObject3D,
  createScaleFigure,
  disposeObject3D,
  inferElementLayerId,
} from '../engine/prefabs';
import {
  applyGarageGateAnimation,
  DEFAULT_GARAGE_GATE_CONFIG,
} from '../engine/garageGateBuilder';
import {
  collectSceneSnapFeatures,
  computeFaceMeasurements,
  computeGarageGateWallPlacement,
  computeWallOpeningPlacement,
  createOffsetElements,
  parseVcbDimensions,
  resolveSnapPoint,
  snapVal,
  type SnapFeatures,
} from '../engine/precision';
import {
  exportModelGLTF,
  exportModelOBJ,
  exportRenderPNG,
} from '../engine/exporters';
import type {
  AxisLock,
  BoxCadElement,
  CadElement,
  CadSceneState,
  CameraMode,
  CameraPreset,
  CameraTelemetry,
  CylinderCadElement,
  FixedDimension,
  GarageGateCadElement,
  GarageGateConfig,
  GuideLine,
  MaterialId,
  PrefabCadElement,
  PrefabKind,
  RoofCadElement,
  RoofConfig,
  SelectedFaceInfo,
  SnapKind,
  ToolType,
  TourViewpointId,
} from '../types/cad';

export interface PlacingBlockSpec {
  kind: PrefabKind | 'garageGate';
  name: string;
  defaultMaterial: MaterialId;
  rotationY: number;
  gateConfig?: GarageGateConfig;
}

export interface CadViewportHandle {
  setCameraPreset: (preset: CameraPreset) => void;
  goToTourViewpoint: (id: TourViewpointId) => void;
  requestWalkPointerLock: () => void;
  exitWalkPointerLock: () => void;
  exportOBJ: () => void;
  exportGLTF: () => void;
  exportPNG: () => void;
  commitNumericInput: (raw: string) => boolean;
  cancelActiveAction: () => void;
}

interface FloatingDimLabel {
  id: string;
  x: number;
  y: number;
  text: string;
  kind: 'guide' | 'dimension';
}

interface CadViewportProps {
  sceneState: CadSceneState;
  activeTool: ToolType;
  activeMaterial: MaterialId;
  activeRoofConfig: RoofConfig;
  activeGateConfig: GarageGateConfig;
  cameraMode: CameraMode;
  walkSpeed: number;
  sectionCutEnabled: boolean;
  sectionCutHeight: number;
  selectedId: string | null;
  axisLock: AxisLock;
  placingBlock: PlacingBlockSpec | null;
  onFinishPlacing: () => void;
  onAxisLockChange: (axis: AxisLock) => void;
  onSelectElement: (id: string | null) => void;
  onSelectFace: (face: SelectedFaceInfo | null) => void;
  onAddElements: (els: CadElement[]) => void;
  onUpdateElement: (
    id: string,
    patch: Partial<CadElement>,
    commitHistory?: boolean
  ) => void;
  onPlaceWithWallOpening: (
    wallId: string,
    wallPatch: Partial<BoxCadElement>,
    newElement: PrefabCadElement | GarageGateCadElement
  ) => void;
  onDeleteElement: (id: string) => void;
  onAddGuide: (guide: GuideLine) => void;
  onDeleteGuide: (id: string) => void;
  onAddDimension: (dim: FixedDimension) => void;
  onDeleteDimension: (id: string) => void;
  onLiveMeasureChange: (
    info: {
      label: string;
      hint: string;
      snapKind?: SnapKind;
      inferredAxis?: AxisLock;
    } | null
  ) => void;
  onCameraTelemetry?: (info: CameraTelemetry) => void;
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _plane = new THREE.Plane();
const _raycaster = new THREE.Raycaster();
const _mouse = new THREE.Vector2();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _walkEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _walkFwd = new THREE.Vector3();
const _walkRight = new THREE.Vector3();
const _walkDir = new THREE.Vector3();

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function formatMeters(m: number): string {
  return `${m.toFixed(2).replace('.', ',')} m`;
}

const SNAP_COLORS: Record<SnapKind, number> = {
  none: 0x64748b,
  grid: 0x64748b,
  endpoint: 0x16a34a,
  midpoint: 0x06b6d4,
  intersection: 0xdc2626,
};

const SNAP_TEXT: Record<SnapKind, string> = {
  none: '',
  grid: '',
  endpoint: 'Extremidade',
  midpoint: 'Ponto Médio',
  intersection: 'Interseção',
};

const AXIS_COLORS: Record<AxisLock, number> = {
  none: 0x0f172a,
  x: 0xdc2626,
  y: 0x2563eb,
  z: 0x16a34a,
};

export const CadViewport = React.forwardRef<CadViewportHandle, CadViewportProps>(
  function CadViewport(
    {
      sceneState,
      activeTool,
      activeMaterial,
      activeRoofConfig,
      activeGateConfig,
      cameraMode,
      walkSpeed,
      sectionCutEnabled,
      sectionCutHeight,
      selectedId,
      axisLock,
      placingBlock,
      onFinishPlacing,
      onAxisLockChange,
      onSelectElement,
      onSelectFace,
      onAddElements,
      onUpdateElement,
      onPlaceWithWallOpening,
      onDeleteElement,
      onAddGuide,
      onDeleteGuide,
      onAddDimension,
      onDeleteDimension,
      onLiveMeasureChange,
      onCameraTelemetry,
    },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [webglError, setWebglError] = useState<string | null>(null);
    const [floatingLabels, setFloatingLabels] = useState<FloatingDimLabel[]>([]);
    const [cursorLabel, setCursorLabel] = useState<{
      x: number;
      y: number;
      text: string;
      snapKind: SnapKind;
    } | null>(null);

    const propsRef = useRef({
      sceneState,
      activeTool,
      activeMaterial,
      activeRoofConfig,
      activeGateConfig,
      cameraMode,
      walkSpeed,
      sectionCutEnabled,
      sectionCutHeight,
      selectedId,
      axisLock,
      placingBlock,
      onFinishPlacing,
      onAxisLockChange,
      onSelectElement,
      onSelectFace,
      onAddElements,
      onUpdateElement,
      onPlaceWithWallOpening,
      onDeleteElement,
      onAddGuide,
      onDeleteGuide,
      onAddDimension,
      onDeleteDimension,
      onLiveMeasureChange,
      onCameraTelemetry,
    });
    propsRef.current = {
      sceneState,
      activeTool,
      activeMaterial,
      activeRoofConfig,
      activeGateConfig,
      cameraMode,
      walkSpeed,
      sectionCutEnabled,
      sectionCutHeight,
      selectedId,
      axisLock,
      placingBlock,
      onFinishPlacing,
      onAxisLockChange,
      onSelectElement,
      onSelectFace,
      onAddElements,
      onUpdateElement,
      onPlaceWithWallOpening,
      onDeleteElement,
      onAddGuide,
      onDeleteGuide,
      onAddDimension,
      onDeleteDimension,
      onLiveMeasureChange,
      onCameraTelemetry,
    };

    const snapFeaturesRef = useRef<SnapFeatures>({
      endpoints: [],
      midpoints: [],
      intersections: [],
    });
    const walkCollidersRef = useRef<WalkColliderBox[]>([]);
    const walkFloorsRef = useRef<WalkFloorSurface[]>([]);
    const gateAnimMapRef = useRef<Map<string, number>>(new Map());

    const engineRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      perspCamera: THREE.PerspectiveCamera;
      orthoCamera: THREE.OrthographicCamera;
      activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
      controls: OrbitControls;
      modelGroup: THREE.Group;
      guidesGroup: THREE.Group;
      dimensionsGroup: THREE.Group;
      previewGroup: THREE.Group;
      faceHighlight: THREE.Mesh;
      snapMarker: THREE.Mesh;
      axisGuideLine: THREE.Line;
      gridHelper: THREE.GridHelper;
      groundMat: THREE.MeshStandardMaterial;
      sunLight: THREE.DirectionalLight;
      scaleFigure: THREE.Group;
      materialLib: MaterialLibrary;
      requestRender: () => void;
      animateCameraTo: (pos: THREE.Vector3, target: THREE.Vector3) => void;
      syncWalkFromCamera: (lookTarget?: THREE.Vector3) => void;
      enterWalkMode: () => void;
      exitWalkMode: () => void;
      applySectionCut: (enabled: boolean, height: number) => void;
      updateFloatingLabels: () => void;
      orthoHalfHeight: number;
      lastFaceContext: {
        targetId: string;
        faceNormalLocal: THREE.Vector3;
        baseElement: BoxCadElement | CylinderCadElement;
        isOffset?: boolean;
        offsetSign?: number;
      } | null;
      activeOp: {
        kind:
          | 'idle'
          | 'line'
          | 'rect'
          | 'circle'
          | 'roof'
          | 'tape'
          | 'dimension'
          | 'pushpull'
          | 'offset'
          | 'move'
          | 'rotate';
        startPoint?: THREE.Vector3;
        currentPoint?: THREE.Vector3;
        surfaceY?: number;
        targetId?: string;
        faceNormalLocal?: THREE.Vector3;
        startElement?: CadElement;
        dragPlane?: THREE.Plane;
        dragStartHit?: THREE.Vector3;
        faceCenterWorld?: THREE.Vector3;
        offsetDist?: number;
        startScreenX?: number;
      };
    } | null>(null);

    // Sync scene elements, guides, dimensions, viewStyle, sunHour, and projectionMode
    useEffect(() => {
      const hiddenLayers = new Set(
        (sceneState.layers ?? [])
          .filter((l) => !l.visible)
          .map((l) => l.id)
      );
      const visibleElements = sceneState.elements.filter(
        (el) => !hiddenLayers.has(inferElementLayerId(el))
      );

      snapFeaturesRef.current = collectSceneSnapFeatures(
        visibleElements,
        sceneState.guides
      );
      walkCollidersRef.current = buildWalkColliders(visibleElements);
      walkFloorsRef.current = buildWalkFloors(visibleElements);

      const eng = engineRef.current;
      if (!eng) return;

      // Sync Projection Mode (Perspective <-> Orthographic)
      const wantOrtho = sceneState.projectionMode === 'orthographic';
      const isOrtho = eng.activeCamera === eng.orthoCamera;
      if (wantOrtho !== isOrtho) {
        const container = mountRef.current;
        const aspect = container
          ? container.clientWidth / Math.max(container.clientHeight, 1)
          : 16 / 9;

        if (wantOrtho) {
          const dist = eng.perspCamera.position.distanceTo(eng.controls.target);
          const halfH = Math.max(
            2,
            dist * Math.tan(THREE.MathUtils.degToRad(eng.perspCamera.fov / 2))
          );
          eng.orthoHalfHeight = halfH;
          eng.orthoCamera.left = -halfH * aspect;
          eng.orthoCamera.right = halfH * aspect;
          eng.orthoCamera.top = halfH;
          eng.orthoCamera.bottom = -halfH;
          eng.orthoCamera.zoom = 1;
          eng.orthoCamera.position.copy(eng.perspCamera.position);
          eng.orthoCamera.quaternion.copy(eng.perspCamera.quaternion);
          eng.orthoCamera.updateProjectionMatrix();
          eng.activeCamera = eng.orthoCamera;
        } else {
          const halfH = eng.orthoHalfHeight / Math.max(eng.orthoCamera.zoom, 0.1);
          const dist =
            halfH / Math.tan(THREE.MathUtils.degToRad(eng.perspCamera.fov / 2));
          const dir = eng.orthoCamera.position
            .clone()
            .sub(eng.controls.target)
            .normalize();
          eng.perspCamera.position
            .copy(eng.controls.target)
            .addScaledVector(dir, Math.max(3, dist));
          eng.perspCamera.quaternion.copy(eng.orthoCamera.quaternion);
          eng.perspCamera.updateProjectionMatrix();
          eng.activeCamera = eng.perspCamera;
        }
        eng.controls.object = eng.activeCamera;
        eng.controls.update();
      }

      // Sync View Style background/ground
      if (sceneState.viewStyle === 'hiddenLine') {
        eng.scene.background = new THREE.Color('#f8fafc');
        eng.scene.fog = new THREE.Fog('#f8fafc', 45, 130);
        eng.groundMat.color.setHex(0xffffff);
      } else {
        eng.scene.background = new THREE.Color('#eaf1f7');
        eng.scene.fog = new THREE.Fog('#eaf1f7', 38, 120);
        eng.groundMat.color.setHex(0xe6edf3);
      }

      // Rebuild model meshes with active viewStyle
      while (eng.modelGroup.children.length > 0) {
        const child = eng.modelGroup.children[0];
        eng.modelGroup.remove(child);
        disposeObject3D(child);
      }
      const activeGateIds = new Set<string>();
      for (const el of visibleElements) {
        const obj = buildElementObject3D(
          el,
          eng.materialLib,
          el.id === selectedId,
          sceneState.showEdges,
          sceneState.viewStyle
        );
        if (el.kind === 'garageGate') {
          activeGateIds.add(el.id);
          const stored = gateAnimMapRef.current.get(el.id);
          const curProgress = stored ?? (el.isOpen ? 1 : 0);
          if (stored === undefined) {
            gateAnimMapRef.current.set(el.id, curProgress);
          }
          applyGarageGateAnimation(obj, curProgress);
        }
        if (
          propsRef.current.sectionCutEnabled &&
          propsRef.current.sectionCutHeight < 3.1 &&
          inferElementLayerId(el) === 'telhado'
        ) {
          obj.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              child.castShadow = false;
            }
          });
        }
        eng.modelGroup.add(obj);
      }
      gateAnimMapRef.current.forEach((_val, id) => {
        if (!activeGateIds.has(id)) {
          gateAnimMapRef.current.delete(id);
        }
      });

      // Rebuild dashed Tape Measure guides
      while (eng.guidesGroup.children.length > 0) {
        const child = eng.guidesGroup.children[0];
        eng.guidesGroup.remove(child);
        disposeObject3D(child);
      }
      const guideMat = new THREE.LineDashedMaterial({
        color: 0x0369a1,
        dashSize: 0.2,
        gapSize: 0.1,
      });
      for (const g of sceneState.guides) {
        const pts = [
          new THREE.Vector3(...g.start),
          new THREE.Vector3(...g.end),
        ];
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(geo, guideMat);
        line.computeLineDistances();
        line.userData.guideId = g.id;
        eng.guidesGroup.add(line);
      }

      // Rebuild architectural Fixed Dimensions with end witness ticks
      while (eng.dimensionsGroup.children.length > 0) {
        const child = eng.dimensionsGroup.children[0];
        eng.dimensionsGroup.remove(child);
        disposeObject3D(child);
      }
      const dimMat = new THREE.LineBasicMaterial({ color: 0x0f172a });
      for (const dim of sceneState.dimensions ?? []) {
        const p1 = new THREE.Vector3(...dim.start);
        const p2 = new THREE.Vector3(...dim.end);
        const dir = new THREE.Vector3().subVectors(p2, p1);
        const len = dir.length();
        if (len < 0.01) continue;
        dir.normalize();
        const perp = new THREE.Vector3(-dir.z, 0, dir.x);
        if (perp.lengthSq() < 0.01) perp.set(1, 0, 0);
        perp.normalize().multiplyScalar(0.18);

        const segs = new Float32Array([
          p1.x, p1.y, p1.z, p2.x, p2.y, p2.z,
          p1.x - perp.x, p1.y - perp.y, p1.z - perp.z,
          p1.x + perp.x, p1.y + perp.y, p1.z + perp.z,
          p2.x - perp.x, p2.y - perp.y, p2.z - perp.z,
          p2.x + perp.x, p2.y + perp.y, p2.z + perp.z,
        ]);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(segs, 3));
        const lines = new THREE.LineSegments(geo, dimMat);
        lines.userData.dimensionId = dim.id;
        eng.dimensionsGroup.add(lines);
      }

      // Solar time position + warm/cool color temperature
      const az = THREE.MathUtils.degToRad(sceneState.sunAzimuth);
      const elv = THREE.MathUtils.degToRad(sceneState.sunElevation);
      const dist = 28;
      const tx = eng.sunLight.target.position.x;
      const ty = eng.sunLight.target.position.y;
      const tz = eng.sunLight.target.position.z;
      eng.sunLight.position.set(
        tx + Math.cos(elv) * Math.sin(az) * dist,
        ty + Math.sin(elv) * dist,
        tz + Math.cos(elv) * Math.cos(az) * dist
      );
      const lowSun = Math.max(0, 1 - sceneState.sunElevation / 35);
      eng.sunLight.color.setRGB(
        1.0,
        0.96 - lowSun * 0.14,
        0.91 - lowSun * 0.25
      );
      eng.sunLight.intensity = 1.65 + (1 - lowSun) * 0.65;
      eng.sunLight.castShadow =
        sceneState.showShadows &&
        sceneState.viewStyle !== 'hiddenLine' &&
        sceneState.viewStyle !== 'xray' &&
        eng.renderer.shadowMap.enabled;

      eng.gridHelper.visible = sceneState.showGrid;
      eng.scaleFigure.visible =
        sceneState.showScaleFigure && sceneState.viewStyle !== 'hiddenLine';

      eng.updateFloatingLabels();
      eng.requestRender();
    }, [sceneState, selectedId]);

    // Update OrbitControls left button and clear preview on tool/placingBlock change
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;

      if (cameraMode === 'walk') {
        eng.controls.mouseButtons.LEFT = null as unknown as THREE.MOUSE;
      } else if (!placingBlock && activeTool === 'orbit') {
        eng.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
      } else if (!placingBlock && activeTool === 'pan') {
        eng.controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
      } else {
        eng.controls.mouseButtons.LEFT = null as unknown as THREE.MOUSE;
      }
      if (cameraMode === 'orbit') {
        eng.controls.update();
      }

      eng.activeOp = { kind: 'idle' };
      eng.faceHighlight.visible = false;
      eng.snapMarker.visible = false;
      eng.axisGuideLine.visible = false;
      while (eng.previewGroup.children.length > 0) {
        const c = eng.previewGroup.children[0];
        eng.previewGroup.remove(c);
        disposeObject3D(c);
      }
      setCursorLabel(null);
      propsRef.current.onLiveMeasureChange(null);
      eng.requestRender();
    }, [activeTool, placingBlock, cameraMode]);

    // Sync Orbit vs Walk mode
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      if (cameraMode === 'walk') {
        eng.enterWalkMode();
      } else {
        eng.exitWalkMode();
      }
    }, [cameraMode]);

    // Sync Horizontal Section Cut plane & roof shadows
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.applySectionCut(sectionCutEnabled, sectionCutHeight);
    }, [sectionCutEnabled, sectionCutHeight, sceneState.elements, sceneState.layers, sceneState.viewStyle, sceneState.showShadows]);

    useImperativeHandle(ref, () => ({
      setCameraPreset(preset: CameraPreset) {
        const eng = engineRef.current;
        if (!eng) return;

        const box = new THREE.Box3().setFromObject(eng.modelGroup);
        const center = new THREE.Vector3(6.0, 1.0, -9.8);
        const size = new THREE.Vector3(12, 3, 20);
        if (!box.isEmpty()) {
          box.getCenter(center);
          box.getSize(size);
        }
        const maxDim = Math.max(size.x, size.y, size.z, 8);
        const target = center.clone();
        let pos = new THREE.Vector3(
          center.x + maxDim * 0.62,
          Math.max(10, center.y + maxDim * 0.58),
          center.z + maxDim * 0.92
        );

        if (preset === 'iso') {
          target.set(center.x, Math.min(center.y, 1.1), center.z);
        } else if (preset === 'top') {
          target.set(center.x, 0, center.z);
          pos = new THREE.Vector3(center.x, Math.max(24, maxDim * 1.35), center.z + 0.01);
        } else if (preset === 'front') {
          const zFront = box.isEmpty() ? 16 : box.max.z + Math.max(11, size.x * 1.05);
          pos = new THREE.Vector3(center.x, center.y + 2.0, zFront);
        } else if (preset === 'right') {
          const xRight = box.isEmpty() ? 22 : box.max.x + Math.max(14, size.z * 0.95);
          pos = new THREE.Vector3(xRight, center.y + 2.2, center.z);
        } else if (preset === 'fit') {
          pos = new THREE.Vector3(
            center.x + maxDim * 0.8,
            center.y + maxDim * 0.65,
            center.z + maxDim * 0.95
          );
        }

        if (eng.activeCamera === eng.orthoCamera) {
          eng.orthoCamera.zoom = 1;
          eng.orthoCamera.updateProjectionMatrix();
        }
        eng.animateCameraTo(pos, target);
      },
      goToTourViewpoint(id: TourViewpointId) {
        const eng = engineRef.current;
        if (!eng) return;
        const vp = resolveTourViewpoint(
          id,
          propsRef.current.sceneState.elements
        );
        const pos = new THREE.Vector3(...vp.position);
        const target = new THREE.Vector3(...vp.lookAt);
        if (eng.activeCamera === eng.orthoCamera) {
          eng.orthoCamera.zoom = 1;
          eng.orthoCamera.updateProjectionMatrix();
        }
        eng.animateCameraTo(pos, target);
      },
      requestWalkPointerLock() {
        const eng = engineRef.current;
        if (!eng) return;
        try {
          eng.renderer.domElement.requestPointerLock?.();
        } catch {
          // ignore if blocked by iframe/browser policy
        }
      },
      exitWalkPointerLock() {
        try {
          if (document.pointerLockElement) {
            document.exitPointerLock?.();
          }
        } catch {
          // ignore
        }
      },
      exportOBJ() {
        const eng = engineRef.current;
        if (!eng) return;
        exportModelOBJ(eng.modelGroup, propsRef.current.sceneState.projectName);
      },
      exportGLTF() {
        const eng = engineRef.current;
        if (!eng) return;
        exportModelGLTF(eng.modelGroup, propsRef.current.sceneState.projectName);
      },
      exportPNG() {
        const eng = engineRef.current;
        if (!eng) return;
        exportRenderPNG(
          eng.renderer,
          eng.scene,
          eng.activeCamera,
          propsRef.current.sceneState.projectName,
          [
            eng.faceHighlight,
            eng.snapMarker,
            eng.axisGuideLine,
            eng.previewGroup,
          ]
        );
      },
      cancelActiveAction() {
        const eng = engineRef.current;
        if (!eng) return;
        eng.activeOp = { kind: 'idle' };
        eng.faceHighlight.visible = false;
        eng.axisGuideLine.visible = false;
        while (eng.previewGroup.children.length > 0) {
          const c = eng.previewGroup.children[0];
          eng.previewGroup.remove(c);
          disposeObject3D(c);
        }
        setCursorLabel(null);
        propsRef.current.onLiveMeasureChange(null);
        propsRef.current.onAxisLockChange('none');
        propsRef.current.onFinishPlacing();
        eng.requestRender();
      },
      commitNumericInput(raw: string): boolean {
        const eng = engineRef.current;
        if (!eng) return false;
        const parts = parseVcbDimensions(raw);
        if (parts.length === 0) return false;

        const op = eng.activeOp;
        const tool = propsRef.current.activeTool;

        if (op.kind === 'line' && op.startPoint && op.currentPoint) {
          const len = Math.abs(parts[0]);
          if (len < 0.05) return false;
          const dir = _v1.subVectors(op.currentPoint, op.startPoint);
          if (
            propsRef.current.axisLock === 'y' ||
            Math.abs(dir.y) > Math.hypot(dir.x, dir.z)
          ) {
            const signY = dir.y < 0 ? -1 : 1;
            const col: BoxCadElement = {
              id: uid('pilar'),
              kind: 'box',
              name: 'Pilar Vertical',
              layerId: propsRef.current.sceneState.activeLayerId || 'paredes',
              position: [
                op.startPoint.x,
                Math.min(op.startPoint.y, op.startPoint.y + signY * len),
                op.startPoint.z,
              ],
              size: [0.25, len, 0.25],
              rotationY: 0,
              materialId: propsRef.current.activeMaterial,
            };
            propsRef.current.onAddElements([col]);
            propsRef.current.onSelectElement(col.id);
            op.startPoint = op.startPoint
              .clone()
              .add(new THREE.Vector3(0, signY * len, 0));
            op.currentPoint = op.startPoint.clone();
            eng.requestRender();
            return true;
          }

          if (dir.lengthSq() < 1e-6) {
            if (propsRef.current.axisLock === 'z') dir.set(0, 0, 1);
            else dir.set(1, 0, 0);
          }
          dir.y = 0;
          dir.normalize();
          const end = op.startPoint.clone().addScaledVector(dir, len);
          const mid = op.startPoint.clone().add(end).multiplyScalar(0.5);
          const angle = -Math.atan2(dir.z, dir.x);
          const wall: BoxCadElement = {
            id: uid('parede'),
            kind: 'box',
            name: 'Parede',
            layerId: propsRef.current.sceneState.activeLayerId || 'paredes',
            position: [mid.x, op.surfaceY ?? op.startPoint.y, mid.z],
            size: [len, 2.8, 0.22],
            rotationY: angle,
            materialId: propsRef.current.activeMaterial,
          };
          propsRef.current.onAddElements([wall]);
          propsRef.current.onSelectElement(wall.id);
          op.startPoint = end;
          op.currentPoint = end.clone();
          eng.requestRender();
          return true;
        }

        if (op.kind === 'roof' && op.startPoint) {
          const w = Math.abs(parts[0]);
          const d = parts.length > 1 ? Math.abs(parts[1]) : w;
          if (w < 0.3 || d < 0.3) return false;
          const dirX =
            op.currentPoint && op.currentPoint.x < op.startPoint.x ? -1 : 1;
          const dirZ =
            op.currentPoint && op.currentPoint.z < op.startPoint.z ? -1 : 1;
          const cx = op.startPoint.x + (dirX * w) / 2;
          const cz = op.startPoint.z + (dirZ * d) / 2;
          const cfg = propsRef.current.activeRoofConfig;
          const newRoof: RoofCadElement = {
            id: uid('telhado'),
            kind: 'roof',
            name: 'Telhado Personalizado',
            layerId: 'telhado',
            position: [cx, op.surfaceY ?? op.startPoint.y, cz],
            size: [w, 0.12, d],
            rotationY: 0,
            materialId: cfg.materialId,
            roofType: cfg.roofType,
            slopePercent: cfg.slopePercent,
            eaveOverhang: cfg.eaveOverhang,
            thickness: cfg.thickness,
            includeStructure: cfg.includeStructure,
            ridgeAxis: cfg.ridgeAxis ?? (w >= d ? 'x' : 'z'),
          };
          propsRef.current.onAddElements([newRoof]);
          propsRef.current.onSelectElement(newRoof.id);
          eng.activeOp = { kind: 'idle' };
          eng.axisGuideLine.visible = false;
          while (eng.previewGroup.children.length > 0) {
            const c = eng.previewGroup.children[0];
            eng.previewGroup.remove(c);
            disposeObject3D(c);
          }
          setCursorLabel(null);
          propsRef.current.onLiveMeasureChange(null);
          return true;
        }

        if (op.kind === 'rect' && op.startPoint) {
          const w = Math.abs(parts[0]);
          const d = parts.length > 1 ? Math.abs(parts[1]) : w;
          if (w < 0.05 || d < 0.05) return false;
          const dirX =
            op.currentPoint && op.currentPoint.x < op.startPoint.x ? -1 : 1;
          const dirZ =
            op.currentPoint && op.currentPoint.z < op.startPoint.z ? -1 : 1;
          const cx = op.startPoint.x + (dirX * w) / 2;
          const cz = op.startPoint.z + (dirZ * d) / 2;
          const slab: BoxCadElement = {
            id: uid('bloco'),
            kind: 'box',
            name: 'Volume Retangular',
            layerId: propsRef.current.sceneState.activeLayerId || 'piso',
            position: [cx, op.surfaceY ?? op.startPoint.y, cz],
            size: [w, 0.3, d],
            rotationY: 0,
            materialId: propsRef.current.activeMaterial,
          };
          propsRef.current.onAddElements([slab]);
          propsRef.current.onSelectElement(slab.id);
          eng.activeOp = { kind: 'idle' };
          eng.axisGuideLine.visible = false;
          while (eng.previewGroup.children.length > 0) {
            const c = eng.previewGroup.children[0];
            eng.previewGroup.remove(c);
            disposeObject3D(c);
          }
          setCursorLabel(null);
          propsRef.current.onLiveMeasureChange(null);
          return true;
        }

        if (op.kind === 'circle' && op.startPoint) {
          const r = Math.abs(parts[0]);
          if (r < 0.05) return false;
          const cyl: CylinderCadElement = {
            id: uid('cilindro'),
            kind: 'cylinder',
            name: 'Cilindro',
            layerId: propsRef.current.sceneState.activeLayerId || 'paredes',
            position: [
              op.startPoint.x,
              op.surfaceY ?? op.startPoint.y,
              op.startPoint.z,
            ],
            radius: r,
            height: 0.3,
            segments: 28,
            rotationY: 0,
            materialId: propsRef.current.activeMaterial,
          };
          propsRef.current.onAddElements([cyl]);
          propsRef.current.onSelectElement(cyl.id);
          eng.activeOp = { kind: 'idle' };
          eng.axisGuideLine.visible = false;
          while (eng.previewGroup.children.length > 0) {
            const c = eng.previewGroup.children[0];
            eng.previewGroup.remove(c);
            disposeObject3D(c);
          }
          setCursorLabel(null);
          propsRef.current.onLiveMeasureChange(null);
          return true;
        }

        if (
          (op.kind === 'tape' || op.kind === 'dimension') &&
          op.startPoint &&
          op.currentPoint
        ) {
          const len = Math.abs(parts[0]);
          if (len < 0.05) return false;
          const dir = _v1.subVectors(op.currentPoint, op.startPoint);
          if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
          dir.normalize();
          const end = op.startPoint.clone().addScaledVector(dir, len);
          if (op.kind === 'tape') {
            propsRef.current.onAddGuide({
              id: uid('cota_guia'),
              start: [op.startPoint.x, op.startPoint.y + 0.02, op.startPoint.z],
              end: [end.x, end.y + 0.02, end.z],
            });
          } else {
            propsRef.current.onAddDimension({
              id: uid('dim'),
              start: [op.startPoint.x, op.startPoint.y + 0.04, op.startPoint.z],
              end: [end.x, end.y + 0.04, end.z],
            });
          }
          eng.activeOp = { kind: 'idle' };
          eng.axisGuideLine.visible = false;
          while (eng.previewGroup.children.length > 0) {
            const c = eng.previewGroup.children[0];
            eng.previewGroup.remove(c);
            disposeObject3D(c);
          }
          setCursorLabel(null);
          propsRef.current.onLiveMeasureChange(null);
          return true;
        }

        if (tool === 'offset' && eng.lastFaceContext) {
          const dist = parts[0];
          const sign = dist < 0 ? -1 : eng.lastFaceContext.offsetSign ?? -1;
          const finalOff = sign * Math.abs(dist);
          const created = createOffsetElements(
            eng.lastFaceContext.baseElement,
            eng.lastFaceContext.faceNormalLocal,
            finalOff,
            propsRef.current.activeMaterial
          );
          if (created.length > 0) {
            propsRef.current.onAddElements(created);
            propsRef.current.onSelectElement(created[0].id);
            return true;
          }
        }

        if (tool === 'pushpull') {
          const val = parts[0];
          const ctx = eng.lastFaceContext;
          if (ctx) {
            const el = propsRef.current.sceneState.elements.find(
              (e) => e.id === ctx.targetId
            );
            if (el && el.kind === 'box') {
              const ln = ctx.faceNormalLocal;
              const [w, h, d] = el.size;
              const [px, py, pz] = el.position;
              if (Math.abs(ln.y) > 0.8) {
                propsRef.current.onUpdateElement(
                  el.id,
                  { size: [w, Math.max(0.1, val), d] },
                  true
                );
                return true;
              }
              if (Math.abs(ln.x) > 0.8) {
                const nextW = Math.max(0.1, val);
                const shift = (ln.x > 0 ? 1 : -1) * ((nextW - w) / 2);
                propsRef.current.onUpdateElement(
                  el.id,
                  {
                    size: [nextW, h, d],
                    position: [
                      px + Math.cos(el.rotationY) * shift,
                      py,
                      pz - Math.sin(el.rotationY) * shift,
                    ],
                  },
                  true
                );
                return true;
              }
              const nextD = Math.max(0.1, val);
              const shift = (ln.z > 0 ? 1 : -1) * ((nextD - d) / 2);
              propsRef.current.onUpdateElement(
                el.id,
                {
                  size: [w, h, nextD],
                  position: [
                    px + Math.sin(el.rotationY) * shift,
                    py,
                    pz + Math.cos(el.rotationY) * shift,
                  ],
                },
                true
              );
              return true;
            }
            if (el && el.kind === 'cylinder') {
              propsRef.current.onUpdateElement(
                el.id,
                { height: Math.max(0.1, val) },
                true
              );
              return true;
            }
          }
        }

        return false;
      },
    }));

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = (() => {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
        });
      } catch {
        setWebglError('WebGL indisponível neste navegador.');
        return;
      }

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
      );
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.localClippingEnabled = true;
      renderer.setSize(container.clientWidth, container.clientHeight);
      container.appendChild(renderer.domElement);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setWebglError('Contexto 3D suspenso temporariamente.');
      };
      const handleContextRestored = () => {
        setWebglError(null);
        requestRender();
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener(
        'webglcontextrestored',
        handleContextRestored
      );

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#eaf1f7');
      scene.fog = new THREE.Fog('#eaf1f7', 38, 120);

      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();

      const aspect = container.clientWidth / Math.max(container.clientHeight, 1);
      const perspCamera = new THREE.PerspectiveCamera(45, aspect, 0.1, 240);
      perspCamera.position.set(18.5, 13.5, 8.5);

      const initHalfH = 11;
      const orthoCamera = new THREE.OrthographicCamera(
        -initHalfH * aspect,
        initHalfH * aspect,
        initHalfH,
        -initHalfH,
        0.1,
        240
      );
      orthoCamera.position.copy(perspCamera.position);

      const controls = new OrbitControls(perspCamera, renderer.domElement);
      controls.target.set(6.0, 1.0, -9.8);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.maxPolarAngle = Math.PI * 0.495;
      controls.minDistance = 2.5;
      controls.maxDistance = 85;
      controls.mouseButtons = {
        LEFT: null as unknown as THREE.MOUSE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
      controls.update();

      const hemi = new THREE.HemisphereLight(0xdbeafe, 0x94a3b8, 0.78);
      scene.add(hemi);

      const sunLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
      sunLight.target.position.set(6, 0, -10);
      scene.add(sunLight.target);
      sunLight.position.set(20, 22, 4);
      sunLight.castShadow = !isSoftwareGl;
      sunLight.shadow.mapSize.width = 2048;
      sunLight.shadow.mapSize.height = 2048;
      sunLight.shadow.camera.near = 1;
      sunLight.shadow.camera.far = 75;
      const d = 19;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.0004;
      sunLight.shadow.normalBias = 0.02;
      scene.add(sunLight);

      const rimLight = new THREE.DirectionalLight(0xe0f2fe, 0.55);
      rimLight.position.set(-14, 9, -12);
      scene.add(rimLight);

      const groundMat = new THREE.MeshStandardMaterial({
        color: 0xe6edf3,
        roughness: 0.96,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(160, 160),
        groundMat
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.004;
      ground.receiveShadow = true;
      ground.name = 'GroundPlane';
      scene.add(ground);

      const gridHelper = new THREE.GridHelper(60, 60, 0x94a3b8, 0xcbd5e1);
      gridHelper.position.y = 0.002;
      scene.add(gridHelper);

      const makeAxis = (
        from: [number, number, number],
        to: [number, number, number],
        color: number
      ) => {
        const g = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(...from),
          new THREE.Vector3(...to),
        ]);
        const m = new THREE.LineBasicMaterial({ color });
        return new THREE.Line(g, m);
      };
      scene.add(makeAxis([0, 0.01, 0], [30, 0.01, 0], 0xdc2626));
      scene.add(makeAxis([0, 0.01, 0], [0, 12, 0], 0x2563eb));
      scene.add(makeAxis([0, 0.01, 0], [0, 0.01, 30], 0x16a34a));

      const { library: materialLib, dispose: disposeMaterials } =
        createMaterialLibrary(renderer, isSoftwareGl);

      const modelGroup = new THREE.Group();
      scene.add(modelGroup);

      const guidesGroup = new THREE.Group();
      scene.add(guidesGroup);

      const dimensionsGroup = new THREE.Group();
      scene.add(dimensionsGroup);

      const previewGroup = new THREE.Group();
      scene.add(previewGroup);

      const scaleFigure = createScaleFigure();
      scene.add(scaleFigure);

      const faceHighlight = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          color: 0x0284c7,
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        })
      );
      faceHighlight.visible = false;
      scene.add(faceHighlight);

      const snapMarkerMat = new THREE.MeshBasicMaterial({ color: 0x16a34a });
      const snapMarker = new THREE.Mesh(
        new THREE.SphereGeometry(0.095, 14, 12),
        snapMarkerMat
      );
      snapMarker.visible = false;
      scene.add(snapMarker);

      const axisGuideMat = new THREE.LineDashedMaterial({
        color: 0xdc2626,
        dashSize: 0.25,
        gapSize: 0.12,
      });
      const axisGuideGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-40, 0, 0),
        new THREE.Vector3(40, 0, 0),
      ]);
      const axisGuideLine = new THREE.Line(axisGuideGeo, axisGuideMat);
      axisGuideLine.visible = false;
      scene.add(axisGuideLine);

      const sectionPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 4.5);

      const walkKeys = new Set<string>();
      const walkState = {
        yaw: 0,
        pitch: 0,
        dragging: false,
        lastX: 0,
        lastY: 0,
        pointerLocked: false,
      };

      let lastTelemetryAt = 0;
      let lastTelemetryKey = '';
      const emitTelemetry = (force = false) => {
        const cb = propsRef.current.onCameraTelemetry;
        if (!cb) return;
        const now = performance.now();
        if (!force && now - lastTelemetryAt < 90) return;
        const eng = engineRef.current;
        const cam = eng ? eng.activeCamera : perspCamera;
        const mode = propsRef.current.cameraMode;
        const loc = detectCameraLocation(
          cam.position.x,
          cam.position.y,
          cam.position.z,
          propsRef.current.sceneState.elements
        );
        const roundedH = Math.round(cam.position.y * 100) / 100;
        const key = `${mode}|${roundedH}|${loc.roomName}|${loc.isInsideHouse}|${walkState.pointerLocked}`;
        if (!force && key === lastTelemetryKey) return;
        lastTelemetryAt = now;
        lastTelemetryKey = key;
        cb({
          mode,
          heightM: roundedH,
          roomName: loc.roomName,
          isInsideHouse: loc.isInsideHouse,
          pointerLocked: walkState.pointerLocked,
        });
      };

      const syncWalkFromCamera = (lookTarget?: THREE.Vector3) => {
        const cam = engineRef.current ? engineRef.current.activeCamera : perspCamera;
        if (lookTarget) {
          _walkDir.subVectors(lookTarget, cam.position);
        } else {
          cam.getWorldDirection(_walkDir);
        }
        if (_walkDir.lengthSq() > 1e-6) {
          _walkDir.normalize();
          walkState.yaw = Math.atan2(-_walkDir.x, -_walkDir.z);
          walkState.pitch = THREE.MathUtils.clamp(
            Math.asin(THREE.MathUtils.clamp(_walkDir.y, -0.98, 0.98)),
            -1.35,
            1.35
          );
        }
      };

      let camAnim: {
        active: boolean;
        targetPos: THREE.Vector3;
        targetLook: THREE.Vector3;
      } = {
        active: false,
        targetPos: new THREE.Vector3(),
        targetLook: new THREE.Vector3(),
      };

      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let lastTime = performance.now();

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      const updateFloatingLabels = () => {
        const eng = engineRef.current;
        if (!eng) return;
        const guides = propsRef.current.sceneState.guides;
        const dims = propsRef.current.sceneState.dimensions ?? [];
        if (guides.length === 0 && dims.length === 0) {
          setFloatingLabels([]);
          return;
        }
        const w = container.clientWidth;
        const h = container.clientHeight;
        const cam = eng.activeCamera;
        const labels: FloatingDimLabel[] = [];

        for (const g of guides) {
          const s = _v1.set(...g.start);
          const e = _v2.set(...g.end);
          const dist = s.distanceTo(e);
          const mid = _v3.addVectors(s, e).multiplyScalar(0.5);
          mid.project(cam);
          if (mid.z < 1) {
            labels.push({
              id: g.id,
              x: ((mid.x + 1) / 2) * w,
              y: (-(mid.y - 1) / 2) * h,
              text: formatMeters(dist),
              kind: 'guide',
            });
          }
        }
        for (const dm of dims) {
          const s = _v1.set(...dm.start);
          const e = _v2.set(...dm.end);
          const dist = s.distanceTo(e);
          const mid = _v3.addVectors(s, e).multiplyScalar(0.5);
          mid.project(cam);
          if (mid.z < 1) {
            labels.push({
              id: dm.id,
              x: ((mid.x + 1) / 2) * w,
              y: (-(mid.y - 1) / 2) * h,
              text: formatMeters(dist),
              kind: 'dimension',
            });
          }
        }
        setFloatingLabels(labels);
      };

      function requestRender() {
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame((now) => {
          const eng = engineRef.current;
          const dt = Math.min((now - lastTime) / 1000, 0.05);
          lastTime = now;
          renderDirty = false;

          const camMode = propsRef.current.cameraMode;
          const cam = eng ? eng.activeCamera : perspCamera;

          if (camAnim.active) {
            cam.position.x = THREE.MathUtils.damp(
              cam.position.x,
              camAnim.targetPos.x,
              8,
              dt
            );
            cam.position.y = THREE.MathUtils.damp(
              cam.position.y,
              camAnim.targetPos.y,
              8,
              dt
            );
            cam.position.z = THREE.MathUtils.damp(
              cam.position.z,
              camAnim.targetPos.z,
              8,
              dt
            );
            controls.target.x = THREE.MathUtils.damp(
              controls.target.x,
              camAnim.targetLook.x,
              8,
              dt
            );
            controls.target.y = THREE.MathUtils.damp(
              controls.target.y,
              camAnim.targetLook.y,
              8,
              dt
            );
            controls.target.z = THREE.MathUtils.damp(
              controls.target.z,
              camAnim.targetLook.z,
              8,
              dt
            );
            if (camMode === 'walk') {
              cam.lookAt(controls.target);
              syncWalkFromCamera(controls.target);
            }
            if (
              cam.position.distanceTo(camAnim.targetPos) < 0.03 &&
              controls.target.distanceTo(camAnim.targetLook) < 0.03
            ) {
              cam.position.copy(camAnim.targetPos);
              controls.target.copy(camAnim.targetLook);
              if (camMode === 'walk') {
                cam.lookAt(controls.target);
                syncWalkFromCamera(controls.target);
              }
              camAnim.active = false;
            } else {
              renderDirty = true;
            }
          } else if (camMode === 'walk') {
            _walkEuler.set(walkState.pitch, walkState.yaw, 0, 'YXZ');
            cam.quaternion.setFromEuler(_walkEuler);

            const fwdInput =
              (walkKeys.has('KeyW') || walkKeys.has('ArrowUp') ? 1 : 0) -
              (walkKeys.has('KeyS') || walkKeys.has('ArrowDown') ? 1 : 0);
            const strafeInput =
              (walkKeys.has('KeyD') || walkKeys.has('ArrowRight') ? 1 : 0) -
              (walkKeys.has('KeyA') || walkKeys.has('ArrowLeft') ? 1 : 0);

            _walkFwd.set(-Math.sin(walkState.yaw), 0, -Math.cos(walkState.yaw));
            _walkRight.set(Math.cos(walkState.yaw), 0, -Math.sin(walkState.yaw));
            _walkDir
              .set(0, 0, 0)
              .addScaledVector(_walkFwd, fwdInput)
              .addScaledVector(_walkRight, strafeInput);

            if (_walkDir.lengthSq() > 0) {
              _walkDir.normalize();
              const sprintMult =
                walkKeys.has('ShiftLeft') || walkKeys.has('ShiftRight') ? 2.0 : 1.0;
              const moveDist = propsRef.current.walkSpeed * sprintMult * dt;
              const curFloorY = sampleFloorHeight(
                cam.position.x,
                cam.position.z,
                cam.position.y - EYE_HEIGHT_ABOVE_FLOOR,
                walkFloorsRef.current
              );
              const resolved = resolveWalkCollision(
                cam.position.x + _walkDir.x * moveDist,
                cam.position.z + _walkDir.z * moveDist,
                curFloorY,
                WALK_PLAYER_RADIUS,
                walkCollidersRef.current
              );
              cam.position.x = resolved.x;
              cam.position.z = resolved.z;
              renderDirty = true;
            }

            const targetFloorY = sampleFloorHeight(
              cam.position.x,
              cam.position.z,
              cam.position.y - EYE_HEIGHT_ABOVE_FLOOR + 0.15,
              walkFloorsRef.current
            );
            const targetEyeY = targetFloorY + EYE_HEIGHT_ABOVE_FLOOR;
            if (Math.abs(cam.position.y - targetEyeY) > 0.004) {
              cam.position.y = THREE.MathUtils.damp(
                cam.position.y,
                targetEyeY,
                14,
                dt
              );
              renderDirty = true;
            } else {
              cam.position.y = targetEyeY;
            }

            _walkDir.set(0, 0, -1).applyEuler(_walkEuler);
            controls.target.copy(cam.position).addScaledVector(_walkDir, 3.5);
            controls.target.y = Math.max(0.2, controls.target.y);
          }

          if (camMode === 'orbit') {
            const changed = controls.update();
            if (changed && !isSoftwareGl && controls.enableDamping) {
              renderDirty = true;
            }
          }

          // Smooth kinematic open/close animation for garage gates without rebuilding geometry
          if (eng) {
            const stepDt = Math.max(dt, 0.016);
            const elements = propsRef.current.sceneState.elements;
            for (const obj of eng.modelGroup.children) {
              if (!obj.userData.isGarageGate) continue;
              const gateId = obj.userData.elementId as string;
              const gateEl = elements.find((item) => item.id === gateId);
              if (!gateEl || gateEl.kind !== 'garageGate') continue;
              const targetT = gateEl.isOpen ? 1 : 0;
              const curT = gateAnimMapRef.current.get(gateId) ?? targetT;
              if (Math.abs(curT - targetT) > 0.002) {
                const nextT = THREE.MathUtils.damp(curT, targetT, 5.2, stepDt);
                gateAnimMapRef.current.set(gateId, nextT);
                applyGarageGateAnimation(obj, nextT);
                renderDirty = true;
              } else if (curT !== targetT) {
                gateAnimMapRef.current.set(gateId, targetT);
                applyGarageGateAnimation(obj, targetT);
              }
            }
          }

          renderer.render(scene, cam);
          updateFloatingLabels();
          emitTelemetry();

          const done = () => {
            renderBusy = false;
            if (renderDirty) requestRender();
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      }

      controls.addEventListener('start', () => {
        camAnim.active = false;
      });
      controls.addEventListener('change', () => {
        if (propsRef.current.cameraMode === 'orbit') {
          emitTelemetry();
          requestRender();
        }
      });

      const animateCameraTo = (pos: THREE.Vector3, target: THREE.Vector3) => {
        const eng = engineRef.current;
        const cam = eng ? eng.activeCamera : perspCamera;
        if (isSoftwareGl) {
          cam.position.copy(pos);
          controls.target.copy(target);
          if (propsRef.current.cameraMode === 'walk') {
            cam.lookAt(target);
            syncWalkFromCamera(target);
          } else {
            controls.update();
          }
          emitTelemetry(true);
          requestRender();
        } else {
          camAnim = {
            active: true,
            targetPos: pos.clone(),
            targetLook: target.clone(),
          };
          requestRender();
        }
      };

      const enterWalkMode = () => {
        const eng = engineRef.current;
        if (!eng) return;
        camAnim.active = false;
        controls.enabled = false;
        eng.activeOp = { kind: 'idle' };

        if (eng.activeCamera === orthoCamera) {
          perspCamera.position.copy(orthoCamera.position);
          perspCamera.quaternion.copy(orthoCamera.quaternion);
          eng.activeCamera = perspCamera;
          controls.object = perspCamera;
        }

        const p = perspCamera.position;
        const distFromHouse = Math.hypot(p.x - 6, p.z + 10);
        if (p.y > 3.6 || distFromHouse > 22) {
          const entryPos = new THREE.Vector3(6.1, 0.16 + EYE_HEIGHT_ABOVE_FLOOR, -2.4);
          const entryLook = new THREE.Vector3(7.6, 1.5, -8.2);
          animateCameraTo(entryPos, entryLook);
        } else {
          syncWalkFromCamera(controls.target);
          requestRender();
        }
        emitTelemetry(true);
      };

      const exitWalkMode = () => {
        const eng = engineRef.current;
        if (!eng) return;
        walkKeys.clear();
        walkState.dragging = false;
        if (document.pointerLockElement === renderer.domElement) {
          document.exitPointerLock?.();
        }
        controls.enabled = true;
        _walkDir.set(0, 0, -1).applyQuaternion(perspCamera.quaternion);
        controls.target.copy(perspCamera.position).addScaledVector(_walkDir, 4.0);
        controls.target.y = Math.max(0.2, controls.target.y);
        controls.update();
        emitTelemetry(true);
        requestRender();
      };

      const applySectionCut = (enabled: boolean, height: number) => {
        sectionPlane.constant = height;
        renderer.clippingPlanes = enabled ? [sectionPlane] : [];
        setMaterialLibrarySectionCut(materialLib, enabled);
        const suppressRoofShadow = enabled && height < 3.1;
        const { elements, showShadows, viewStyle } = propsRef.current.sceneState;
        const baseShadowAllowed =
          showShadows && viewStyle !== 'hiddenLine' && viewStyle !== 'xray';
        modelGroup.children.forEach((obj) => {
          const elId = obj.userData.elementId as string | undefined;
          const el = elements.find((item) => item.id === elId);
          const isRoof = el ? inferElementLayerId(el) === 'telhado' : false;
          if (isRoof) {
            obj.traverse((child) => {
              if ((child as THREE.Mesh).isMesh) {
                child.castShadow = baseShadowAllowed && !suppressRoofShadow;
              }
            });
          }
        });
        requestRender();
      };

      if (!isSoftwareGl) {
        renderer.compile(scene, perspCamera);
      }

      engineRef.current = {
        renderer,
        scene,
        perspCamera,
        orthoCamera,
        activeCamera: perspCamera,
        controls,
        modelGroup,
        guidesGroup,
        dimensionsGroup,
        previewGroup,
        faceHighlight,
        snapMarker,
        axisGuideLine,
        gridHelper,
        groundMat,
        sunLight,
        scaleFigure,
        materialLib,
        requestRender,
        animateCameraTo,
        syncWalkFromCamera,
        enterWalkMode,
        exitWalkMode,
        applySectionCut,
        updateFloatingLabels,
        orthoHalfHeight: initHalfH,
        lastFaceContext: null,
        activeOp: { kind: 'idle' },
      };

      const initHidden = new Set(
        (propsRef.current.sceneState.layers ?? [])
          .filter((l) => !l.visible)
          .map((l) => l.id)
      );
      for (const el of propsRef.current.sceneState.elements) {
        if (initHidden.has(inferElementLayerId(el))) continue;
        const obj = buildElementObject3D(
          el,
          materialLib,
          el.id === propsRef.current.selectedId,
          propsRef.current.sceneState.showEdges,
          propsRef.current.sceneState.viewStyle
        );
        modelGroup.add(obj);
      }
      requestRender();

      const updateRay = (e: PointerEvent) => {
        const eng = engineRef.current;
        const rect = renderer.domElement.getBoundingClientRect();
        _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        _raycaster.setFromCamera(_mouse, eng ? eng.activeCamera : perspCamera);
      };

      const showAxisInferenceLine = (anchor: THREE.Vector3, axis: AxisLock) => {
        if (axis === 'none') {
          axisGuideLine.visible = false;
          return;
        }
        const dir =
          axis === 'x'
            ? new THREE.Vector3(1, 0, 0)
            : axis === 'y'
            ? new THREE.Vector3(0, 1, 0)
            : new THREE.Vector3(0, 0, 1);
        const p1 = anchor.clone().addScaledVector(dir, -30);
        const p2 = anchor.clone().addScaledVector(dir, 30);
        axisGuideLine.geometry.setFromPoints([p1, p2]);
        axisGuideLine.computeLineDistances();
        axisGuideMat.color.setHex(AXIS_COLORS[axis]);
        axisGuideLine.visible = true;
      };

      const applySnapMarkerVisual = (point: THREE.Vector3, snapKind: SnapKind) => {
        snapMarker.position.copy(point);
        snapMarkerMat.color.setHex(SNAP_COLORS[snapKind]);
        snapMarker.scale.setScalar(snapKind === 'grid' ? 0.6 : 1.05);
        snapMarker.visible = true;
      };

      const pickPreferredHit = (
        hits: THREE.Intersection[]
      ): THREE.Intersection | undefined => {
        if (hits.length === 0) return undefined;
        if (propsRef.current.sceneState.viewStyle === 'xray') {
          const interiorHit = hits.find((h) => {
            const id = h.object.userData.elementId as string | undefined;
            const el = propsRef.current.sceneState.elements.find(
              (item) => item.id === id
            );
            return el ? inferElementLayerId(el) !== 'telhado' : true;
          });
          if (interiorHit) return interiorHit;
        }
        return hits[0];
      };

      const pickDrawingSurface = (
        e: PointerEvent,
        anchor?: THREE.Vector3
      ): {
        point: THREE.Vector3;
        snapKind: SnapKind;
        inferredAxis: AxisLock;
      } | null => {
        updateRay(e);
        const eng = engineRef.current;
        const cam = eng ? eng.activeCamera : perspCamera;
        const lock = propsRef.current.axisLock;
        let rawPoint: THREE.Vector3 | null = null;

        if (anchor && lock === 'y') {
          const camDir = new THREE.Vector3(
            cam.position.x - anchor.x,
            0,
            cam.position.z - anchor.z
          ).normalize();
          if (camDir.lengthSq() < 0.01) camDir.set(0, 0, 1);
          _plane.setFromNormalAndCoplanarPoint(camDir, anchor);
          const out = new THREE.Vector3();
          if (_raycaster.ray.intersectPlane(_plane, out)) {
            rawPoint = out;
          }
        } else {
          const rawHits = _raycaster.intersectObjects(modelGroup.children, true);
          const hits =
            propsRef.current.sceneState.viewStyle === 'xray'
              ? rawHits.filter((h) => {
                  const id = h.object.userData.elementId as string | undefined;
                  const el = propsRef.current.sceneState.elements.find(
                    (item) => item.id === id
                  );
                  return el ? inferElementLayerId(el) !== 'telhado' : true;
                })
              : rawHits;
          for (const hit of hits) {
            if (hit.face) {
              _normal
                .copy(hit.face.normal)
                .transformDirection(hit.object.matrixWorld);
              if (_normal.y > 0.7 || lock !== 'none') {
                rawPoint = hit.point.clone();
                break;
              }
            }
          }
          if (!rawPoint) {
            const targetY = anchor ? anchor.y : 0;
            _plane.set(new THREE.Vector3(0, 1, 0), -targetY);
            const out = new THREE.Vector3();
            if (_raycaster.ray.intersectPlane(_plane, out)) {
              rawPoint = out;
            }
          }
        }

        if (!rawPoint) return null;
        return resolveSnapPoint(
          rawPoint,
          snapFeaturesRef.current,
          propsRef.current.sceneState.snapStep,
          lock,
          e.shiftKey,
          anchor
        );
      };

      const clearPreview = () => {
        while (previewGroup.children.length > 0) {
          const c = previewGroup.children[0];
          previewGroup.remove(c);
          disposeObject3D(c);
        }
      };

      const updateFaceHighlight = (hit: THREE.Intersection) => {
        const elId = hit.object.userData.elementId as string | undefined;
        const el = propsRef.current.sceneState.elements.find(
          (item) => item.id === elId
        );
        if (!el || !hit.face || (el.kind !== 'box' && el.kind !== 'cylinder')) {
          faceHighlight.visible = false;
          return;
        }
        const localN = hit.face.normal.clone().normalize();
        const worldN = localN
          .clone()
          .transformDirection(hit.object.matrixWorld)
          .normalize();

        if (el.kind === 'box') {
          const [w, h, d] = el.size;
          const center = new THREE.Vector3(
            el.position[0],
            el.position[1] + h / 2,
            el.position[2]
          );
          let fw = w;
          let fh = h;
          let offset = 0;
          if (Math.abs(localN.y) > 0.8) {
            fw = w;
            fh = d;
            offset = h / 2 + 0.012;
          } else if (Math.abs(localN.x) > 0.8) {
            fw = d;
            fh = h;
            offset = w / 2 + 0.012;
          } else {
            fw = w;
            fh = h;
            offset = d / 2 + 0.012;
          }
          faceHighlight.scale.set(fw, fh, 1);
          faceHighlight.position.copy(center).addScaledVector(worldN, offset);
          faceHighlight.lookAt(faceHighlight.position.clone().add(worldN));
          faceHighlight.visible = true;
          if (engineRef.current) {
            engineRef.current.lastFaceContext = {
              targetId: el.id,
              faceNormalLocal: localN,
              baseElement: el,
            };
          }
        } else {
          const center = new THREE.Vector3(
            el.position[0],
            el.position[1] + el.height / 2,
            el.position[2]
          );
          if (Math.abs(localN.y) > 0.8) {
            faceHighlight.scale.set(el.radius * 2, el.radius * 2, 1);
            faceHighlight.position
              .copy(center)
              .addScaledVector(worldN, el.height / 2 + 0.012);
            faceHighlight.lookAt(faceHighlight.position.clone().add(worldN));
            faceHighlight.visible = true;
            if (engineRef.current) {
              engineRef.current.lastFaceContext = {
                targetId: el.id,
                faceNormalLocal: localN,
                baseElement: el,
              };
            }
          } else {
            faceHighlight.visible = false;
          }
        }
      };

      const renderDrawPreview = (
        kind: 'line' | 'rect' | 'circle' | 'roof' | 'tape' | 'dimension',
        start: THREE.Vector3,
        end: THREE.Vector3,
        inferredAxis: AxisLock
      ) => {
        clearPreview();

        if (kind === 'line' || kind === 'tape' || kind === 'dimension') {
          const lineColor =
            inferredAxis !== 'none'
              ? AXIS_COLORS[inferredAxis]
              : kind === 'tape'
              ? 0x0369a1
              : 0x0f172a;

          const lGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(start.x, start.y + 0.03, start.z),
            new THREE.Vector3(end.x, end.y + 0.03, end.z),
          ]);
          const lMat = new THREE.LineBasicMaterial({ color: lineColor });
          previewGroup.add(new THREE.Line(lGeo, lMat));

          const dx = end.x - start.x;
          const dy = end.y - start.y;
          const dz = end.z - start.z;
          const len = Math.hypot(dx, dy, dz);

          if (kind === 'line' && len > 0.1) {
            if (inferredAxis === 'y' || Math.abs(dy) > Math.hypot(dx, dz)) {
              const colGeo = new THREE.BoxGeometry(
                0.25,
                Math.max(0.1, Math.abs(dy)),
                0.25
              );
              const colMat = new THREE.MeshBasicMaterial({
                color: 0x2563eb,
                transparent: true,
                opacity: 0.3,
              });
              const m = new THREE.Mesh(colGeo, colMat);
              m.position.set(start.x, (start.y + end.y) / 2, start.z);
              previewGroup.add(m);
            } else {
              const hLen = Math.hypot(dx, dz);
              const wallGeo = new THREE.BoxGeometry(hLen, 2.8, 0.22);
              const wallMat = new THREE.MeshBasicMaterial({
                color: 0x0284c7,
                transparent: true,
                opacity: 0.28,
              });
              const wallMesh = new THREE.Mesh(wallGeo, wallMat);
              wallMesh.position.set(
                (start.x + end.x) / 2,
                start.y + 1.4,
                (start.z + end.z) / 2
              );
              wallMesh.rotation.y = -Math.atan2(dz, dx);
              previewGroup.add(wallMesh);
            }
          }
        } else if (kind === 'rect') {
          const w = Math.max(0.05, Math.abs(end.x - start.x));
          const d = Math.max(0.05, Math.abs(end.z - start.z));
          const cx = (start.x + end.x) / 2;
          const cz = (start.z + end.z) / 2;
          const boxGeo = new THREE.BoxGeometry(w, 0.3, d);
          const boxMat = new THREE.MeshBasicMaterial({
            color: 0x0284c7,
            transparent: true,
            opacity: 0.32,
          });
          const m = new THREE.Mesh(boxGeo, boxMat);
          m.position.set(cx, start.y + 0.15, cz);
          const edges = new THREE.LineSegments(
            new THREE.EdgesGeometry(boxGeo),
            new THREE.LineBasicMaterial({ color: 0x0369a1 })
          );
          m.add(edges);
          previewGroup.add(m);
        } else if (kind === 'circle') {
          const r = Math.max(0.1, Math.hypot(end.x - start.x, end.z - start.z));
          const cylGeo = new THREE.CylinderGeometry(r, r, 0.3, 28);
          const cylMat = new THREE.MeshBasicMaterial({
            color: 0x0284c7,
            transparent: true,
            opacity: 0.32,
          });
          const m = new THREE.Mesh(cylGeo, cylMat);
          m.position.set(start.x, start.y + 0.15, start.z);
          previewGroup.add(m);
        } else if (kind === 'roof') {
          const w = Math.max(0.4, Math.abs(end.x - start.x));
          const d = Math.max(0.4, Math.abs(end.z - start.z));
          const cx = (start.x + end.x) / 2;
          const cz = (start.z + end.z) / 2;
          const cfg = propsRef.current.activeRoofConfig;
          const previewRoof: RoofCadElement = {
            id: 'roof_preview',
            kind: 'roof',
            name: 'Preview Telhado',
            layerId: 'telhado',
            position: [cx, start.y, cz],
            size: [w, 0.12, d],
            rotationY: 0,
            materialId: cfg.materialId,
            roofType: cfg.roofType,
            slopePercent: cfg.slopePercent,
            eaveOverhang: cfg.eaveOverhang,
            thickness: cfg.thickness,
            includeStructure: cfg.includeStructure,
            ridgeAxis: cfg.ridgeAxis ?? (w >= d ? 'x' : 'z'),
          };
          previewGroup.add(
            buildElementObject3D(previewRoof, materialLib, true, true, 'xray')
          );
        }
      };

      const renderOffsetPreview = (
        target: BoxCadElement | CylinderCadElement,
        faceNormalLocal: THREE.Vector3,
        offsetDist: number
      ) => {
        clearPreview();
        const previewEls = createOffsetElements(
          target,
          faceNormalLocal,
          offsetDist,
          propsRef.current.activeMaterial
        );
        const previewMat = new THREE.MeshBasicMaterial({
          color: offsetDist < 0 ? 0x0284c7 : 0x16a34a,
          transparent: true,
          opacity: 0.45,
        });
        for (const pe of previewEls) {
          if (pe.kind === 'box') {
            const g = new THREE.BoxGeometry(...pe.size);
            const m = new THREE.Mesh(g, previewMat);
            m.position.set(
              pe.position[0],
              pe.position[1] + pe.size[1] / 2,
              pe.position[2]
            );
            m.rotation.y = pe.rotationY;
            previewGroup.add(m);
          } else if (pe.kind === 'cylinder') {
            const g = new THREE.CylinderGeometry(
              pe.radius,
              pe.radius,
              pe.height,
              pe.segments
            );
            const m = new THREE.Mesh(g, previewMat);
            m.position.set(
              pe.position[0],
              pe.position[1] + pe.height / 2,
              pe.position[2]
            );
            previewGroup.add(m);
          }
        }
      };

      const previewBlockPlacement = (e: PointerEvent) => {
        const placing = propsRef.current.placingBlock;
        if (!placing) return;
        clearPreview();
        updateRay(e);
        const hits = _raycaster.intersectObjects(modelGroup.children, true);
        const hit = pickPreferredHit(hits);

        let pos: [number, number, number] = [0, 0, 0];
        let rotY = placing.rotationY;
        let snappingWall = false;
        const gateCfg = placing.gateConfig ?? propsRef.current.activeGateConfig ?? DEFAULT_GARAGE_GATE_CONFIG;
        let previewW = gateCfg.width;
        let previewH = gateCfg.height;

        if (hit && hit.face) {
          const elId = hit.object.userData.elementId as string | undefined;
          const el = propsRef.current.sceneState.elements.find(
            (item) => item.id === elId
          );
          const worldN = hit.face.normal
            .clone()
            .transformDirection(hit.object.matrixWorld)
            .normalize();

          if (
            el &&
            el.kind === 'box' &&
            placing.kind === 'garageGate' &&
            Math.abs(worldN.y) < 0.4 &&
            Math.min(el.size[0], el.size[2]) <= 0.65 &&
            Math.max(el.size[0], el.size[2]) >= 1.6 &&
            el.size[1] >= 2.0
          ) {
            const placement = computeGarageGateWallPlacement(
              el,
              hit.point,
              gateCfg.width,
              gateCfg.height
            );
            pos = placement.gatePosition;
            rotY = placement.gateRotationY;
            previewW = placement.fittedWidth;
            previewH = placement.fittedHeight;
            snappingWall = true;
          } else if (
            el &&
            el.kind === 'box' &&
            (placing.kind === 'door' || placing.kind === 'window') &&
            Math.abs(worldN.y) < 0.4 &&
            Math.min(el.size[0], el.size[2]) <= 0.65
          ) {
            const placement = computeWallOpeningPlacement(
              el,
              hit.point,
              placing.kind
            );
            pos = placement.prefabPosition;
            rotY = placement.prefabRotationY;
            snappingWall = true;
          } else {
            const step = propsRef.current.sceneState.snapStep;
            pos = [
              snapVal(hit.point.x, step),
              Math.max(0, hit.point.y),
              snapVal(hit.point.z, step),
            ];
          }
        } else {
          _plane.set(new THREE.Vector3(0, 1, 0), 0);
          const out = new THREE.Vector3();
          if (_raycaster.ray.intersectPlane(_plane, out)) {
            const step = propsRef.current.sceneState.snapStep;
            pos = [snapVal(out.x, step), 0, snapVal(out.z, step)];
          }
        }

        const ghostEl: CadElement =
          placing.kind === 'garageGate'
            ? ({
                id: 'ghost_preview',
                kind: 'garageGate',
                name: placing.name,
                position: pos,
                size: [previewW, previewH, gateCfg.depth],
                rotationY: rotY,
                materialId: 'steel',
                gateType: gateCfg.gateType,
                gateStyle: gateCfg.gateStyle,
                gateColor: gateCfg.gateColor,
                isOpen: false,
                openOutward: gateCfg.openOutward,
              } satisfies GarageGateCadElement)
            : ({
                id: 'ghost_preview',
                kind: 'prefab',
                prefabKind: placing.kind,
                name: placing.name,
                position: pos,
                rotationY: rotY,
                scale: 1,
                materialId: placing.defaultMaterial,
              } satisfies PrefabCadElement);

        const ghostObj = buildElementObject3D(
          ghostEl,
          materialLib,
          true,
          true,
          'xray'
        );
        previewGroup.add(ghostObj);

        const rect = renderer.domElement.getBoundingClientRect();
        setCursorLabel({
          x: e.clientX - rect.left + 14,
          y: e.clientY - rect.top - 14,
          text: snappingWall
            ? `Encaixar e abrir vão na parede`
            : `Clique para inserir ${placing.name} (Q gira)`,
          snapKind: snappingWall ? 'intersection' : 'endpoint',
        });
        requestRender();
      };

      let lastMoveCheck = 0;

      const onPointerMove = (e: PointerEvent) => {
        const eng = engineRef.current;
        if (!eng) return;

        if (propsRef.current.cameraMode === 'walk') {
          return;
        }

        if (propsRef.current.placingBlock) {
          const now = performance.now();
          if (now - lastMoveCheck >= 28) {
            lastMoveCheck = now;
            previewBlockPlacement(e);
          }
          return;
        }

        const tool = propsRef.current.activeTool;
        const op = eng.activeOp;

        if (tool === 'orbit' || tool === 'pan') return;

        if (
          op.kind === 'pushpull' &&
          op.targetId &&
          op.startElement &&
          op.dragPlane &&
          op.dragStartHit
        ) {
          updateRay(e);
          const curHit = new THREE.Vector3();
          if (_raycaster.ray.intersectPlane(op.dragPlane, curHit)) {
            const deltaVec = _v1.subVectors(curHit, op.dragStartHit);
            const worldNormal = op.faceNormalLocal!
              .clone()
              .applyAxisAngle(_yAxis, op.startElement.rotationY);
            const rawDelta = deltaVec.dot(worldNormal);
            const delta = snapVal(rawDelta, 0.05);

            if (op.startElement.kind === 'box') {
              const s = op.startElement;
              const [w, h, d] = s.size;
              const [px, py, pz] = s.position;
              const ln = op.faceNormalLocal!;

              if (ln.y > 0.8) {
                const newH = Math.max(0.1, h + delta);
                propsRef.current.onUpdateElement(
                  s.id,
                  { size: [w, newH, d] },
                  false
                );
                propsRef.current.onLiveMeasureChange({
                  label: formatMeters(newH),
                  hint: `Altura (${delta >= 0 ? '+' : ''}${formatMeters(delta)}) · Digite ex: 2.80 + Enter`,
                });
              } else if (ln.y < -0.8) {
                const newH = Math.max(0.1, h + delta);
                const dy = h - newH;
                propsRef.current.onUpdateElement(
                  s.id,
                  {
                    size: [w, newH, d],
                    position: [px, Math.max(0, py + dy), pz],
                  },
                  false
                );
                propsRef.current.onLiveMeasureChange({
                  label: formatMeters(newH),
                  hint: 'Altura da base · Digite valor + Enter',
                });
              } else if (Math.abs(ln.x) > 0.8) {
                const newW = Math.max(0.1, w + delta);
                const actualDelta = newW - w;
                const shiftLocal = (ln.x > 0 ? 1 : -1) * (actualDelta / 2);
                const wx = Math.cos(s.rotationY) * shiftLocal;
                const wz = -Math.sin(s.rotationY) * shiftLocal;
                propsRef.current.onUpdateElement(
                  s.id,
                  {
                    size: [newW, h, d],
                    position: [px + wx, py, pz + wz],
                  },
                  false
                );
                propsRef.current.onLiveMeasureChange({
                  label: formatMeters(newW),
                  hint: `Largura (${actualDelta >= 0 ? '+' : ''}${formatMeters(actualDelta)})`,
                });
              } else {
                const newD = Math.max(0.1, d + delta);
                const actualDelta = newD - d;
                const shiftLocal = (ln.z > 0 ? 1 : -1) * (actualDelta / 2);
                const wx = Math.sin(s.rotationY) * shiftLocal;
                const wz = Math.cos(s.rotationY) * shiftLocal;
                propsRef.current.onUpdateElement(
                  s.id,
                  {
                    size: [w, h, newD],
                    position: [px + wx, py, pz + wz],
                  },
                  false
                );
                propsRef.current.onLiveMeasureChange({
                  label: formatMeters(newD),
                  hint: `Profundidade (${actualDelta >= 0 ? '+' : ''}${formatMeters(actualDelta)})`,
                });
              }
            } else if (op.startElement.kind === 'cylinder') {
              const c = op.startElement;
              const ln = op.faceNormalLocal!;
              if (ln.y > 0.8) {
                const newH = Math.max(0.1, c.height + delta);
                propsRef.current.onUpdateElement(c.id, { height: newH }, false);
                propsRef.current.onLiveMeasureChange({
                  label: formatMeters(newH),
                  hint: 'Altura do cilindro',
                });
              } else {
                const newR = Math.max(0.1, c.radius + delta);
                propsRef.current.onUpdateElement(c.id, { radius: newR }, false);
                propsRef.current.onLiveMeasureChange({
                  label: formatMeters(newR),
                  hint: 'Raio do cilindro',
                });
              }
            }
          }
          return;
        }

        if (
          op.kind === 'offset' &&
          op.startElement &&
          op.dragPlane &&
          op.dragStartHit &&
          op.faceCenterWorld &&
          op.faceNormalLocal
        ) {
          updateRay(e);
          const curHit = new THREE.Vector3();
          if (_raycaster.ray.intersectPlane(op.dragPlane, curHit)) {
            const startR = op.dragStartHit.distanceTo(op.faceCenterWorld);
            const curR = curHit.distanceTo(op.faceCenterWorld);
            const rawOff = snapVal(curR - startR, 0.05);
            const off = Math.abs(rawOff) < 0.08 ? -0.25 : rawOff;
            op.offsetDist = off;
            if (eng.lastFaceContext) {
              eng.lastFaceContext.offsetSign = off < 0 ? -1 : 1;
            }
            renderOffsetPreview(
              op.startElement as BoxCadElement | CylinderCadElement,
              op.faceNormalLocal,
              off
            );
            const rect = renderer.domElement.getBoundingClientRect();
            setCursorLabel({
              x: e.clientX - rect.left + 14,
              y: e.clientY - rect.top - 14,
              text: `${off < 0 ? 'Interno' : 'Externo'} ${formatMeters(Math.abs(off))}`,
              snapKind: 'none',
            });
            propsRef.current.onLiveMeasureChange({
              label: formatMeters(Math.abs(off)),
              hint: `Equidistância ${off < 0 ? 'interna' : 'externa'} · Digite distância + Enter`,
            });
            requestRender();
          }
          return;
        }

        if (
          op.kind === 'move' &&
          op.targetId &&
          op.startElement &&
          op.dragPlane &&
          op.dragStartHit
        ) {
          updateRay(e);
          const curHit = new THREE.Vector3();
          if (_raycaster.ray.intersectPlane(op.dragPlane, curHit)) {
            const step = propsRef.current.sceneState.snapStep;
            const lock = propsRef.current.axisLock;
            let dx = snapVal(curHit.x - op.dragStartHit.x, step);
            let dy =
              e.shiftKey || lock === 'y'
                ? snapVal(curHit.y - op.dragStartHit.y, step)
                : 0;
            let dz = snapVal(curHit.z - op.dragStartHit.z, step);

            if (lock === 'x') {
              dy = 0;
              dz = 0;
            } else if (lock === 'z') {
              dx = 0;
              dy = 0;
            } else if (lock === 'y') {
              dx = 0;
              dz = 0;
            }

            const sp = op.startElement.position;
            const nextPos: [number, number, number] = [
              sp[0] + dx,
              Math.max(0, sp[1] + dy),
              sp[2] + dz,
            ];
            propsRef.current.onUpdateElement(
              op.targetId,
              { position: nextPos },
              false
            );
            showAxisInferenceLine(
              new THREE.Vector3(...sp),
              lock !== 'none' ? lock : e.shiftKey ? 'y' : 'none'
            );
            propsRef.current.onLiveMeasureChange({
              label: `${formatMeters(Math.hypot(dx, dy, dz))}`,
              hint:
                lock !== 'none'
                  ? `Travado no Eixo ${lock.toUpperCase()}`
                  : 'Setas travam X/Y/Z · Shift move em altura',
              inferredAxis: lock,
            });
            requestRender();
          }
          return;
        }

        if (
          op.kind === 'rotate' &&
          op.targetId &&
          op.startElement &&
          op.startScreenX !== undefined
        ) {
          const dxPx = e.clientX - op.startScreenX;
          const degStep = e.shiftKey ? 1 : 15;
          const deg = Math.round((dxPx * 0.6) / degStep) * degStep;
          const rad = op.startElement.rotationY + THREE.MathUtils.degToRad(deg);
          propsRef.current.onUpdateElement(
            op.targetId,
            { rotationY: rad },
            false
          );
          propsRef.current.onLiveMeasureChange({
            label: `${deg}°`,
            hint: 'Ângulo de rotação',
          });
          return;
        }

        if (
          (op.kind === 'line' ||
            op.kind === 'rect' ||
            op.kind === 'circle' ||
            op.kind === 'roof' ||
            op.kind === 'tape' ||
            op.kind === 'dimension') &&
          op.startPoint
        ) {
          const picked = pickDrawingSurface(e, op.startPoint);
          if (picked) {
            if (op.kind === 'rect' || op.kind === 'circle' || op.kind === 'roof') {
              picked.point.y = op.startPoint.y;
            }
            op.currentPoint = picked.point;
            applySnapMarkerVisual(picked.point, picked.snapKind);
            showAxisInferenceLine(op.startPoint, picked.inferredAxis);
            renderDrawPreview(
              op.kind,
              op.startPoint,
              picked.point,
              picked.inferredAxis
            );

            const rect = renderer.domElement.getBoundingClientRect();
            const sx = e.clientX - rect.left + 14;
            const sy = e.clientY - rect.top - 14;
            const snapTag = SNAP_TEXT[picked.snapKind];

            if (
              op.kind === 'line' ||
              op.kind === 'tape' ||
              op.kind === 'dimension'
            ) {
              const len = op.startPoint.distanceTo(picked.point);
              const txt = formatMeters(len);
              setCursorLabel({
                x: sx,
                y: sy,
                text: snapTag ? `${txt} · ${snapTag}` : txt,
                snapKind: picked.snapKind,
              });
              propsRef.current.onLiveMeasureChange({
                label: txt,
                hint:
                  op.kind === 'line'
                    ? 'Digite medida + Enter · Setas/Shift travam X/Y/Z'
                    : op.kind === 'dimension'
                    ? 'Clique para fixar cota permanente em metros'
                    : 'Clique para fixar linha-guia · Setas travam X/Y/Z',
                snapKind: picked.snapKind,
                inferredAxis: picked.inferredAxis,
              });
            } else if (op.kind === 'rect' || op.kind === 'roof') {
              const w = Math.abs(picked.point.x - op.startPoint.x);
              const d = Math.abs(picked.point.z - op.startPoint.z);
              const txt = `${w.toFixed(2).replace('.', ',')} × ${d
                .toFixed(2)
                .replace('.', ',')} m`;
              setCursorLabel({
                x: sx,
                y: sy,
                text: snapTag ? `${txt} · ${snapTag}` : txt,
                snapKind: picked.snapKind,
              });
              propsRef.current.onLiveMeasureChange({
                label: txt,
                hint:
                  op.kind === 'roof'
                    ? 'Clique no canto oposto para gerar telhado · Ou digite ex: 6.00, 4.50 + Enter'
                    : 'Digite ex: 3.50, 4.20 + Enter',
                snapKind: picked.snapKind,
              });
            } else if (op.kind === 'circle') {
              const r = op.startPoint.distanceTo(picked.point);
              const txt = `R ${formatMeters(r)}`;
              setCursorLabel({
                x: sx,
                y: sy,
                text: snapTag ? `${txt} · ${snapTag}` : txt,
                snapKind: picked.snapKind,
              });
              propsRef.current.onLiveMeasureChange({
                label: txt,
                hint: 'Digite o raio + Enter',
                snapKind: picked.snapKind,
              });
            }
            requestRender();
          }
          return;
        }

        const now = performance.now();
        if (now - lastMoveCheck < 32) return;
        lastMoveCheck = now;

        if (tool === 'pushpull' || tool === 'offset') {
          updateRay(e);
          const hits = _raycaster.intersectObjects(modelGroup.children, true);
          const hit = pickPreferredHit(hits);
          if (hit) {
            updateFaceHighlight(hit);
          } else {
            faceHighlight.visible = false;
          }
          requestRender();
        } else if (
          tool === 'line' ||
          tool === 'rect' ||
          tool === 'circle' ||
          tool === 'roof' ||
          tool === 'tape' ||
          tool === 'dimension'
        ) {
          const picked = pickDrawingSurface(e);
          if (picked) {
            applySnapMarkerVisual(picked.point, picked.snapKind);
            const rect = renderer.domElement.getBoundingClientRect();
            const snapTag = SNAP_TEXT[picked.snapKind];
            if (snapTag) {
              setCursorLabel({
                x: e.clientX - rect.left + 14,
                y: e.clientY - rect.top - 14,
                text: snapTag,
                snapKind: picked.snapKind,
              });
            } else {
              setCursorLabel(null);
            }
            requestRender();
          }
        }
      };

      const onPointerDown = (e: PointerEvent) => {
        if (propsRef.current.cameraMode === 'walk') {
          if (e.button === 0 || e.button === 2) {
            camAnim.active = false;
            walkState.dragging = true;
            walkState.lastX = e.clientX;
            walkState.lastY = e.clientY;
          }
          return;
        }
        if (e.button !== 0 || e.altKey) return;
        const eng = engineRef.current;
        if (!eng) return;

        // Interactive Block Placement onto Faces (or Wall Cutout for Doors/Windows/Gates)
        if (propsRef.current.placingBlock) {
          const placing = propsRef.current.placingBlock;
          const gateCfg =
            placing.gateConfig ??
            propsRef.current.activeGateConfig ??
            DEFAULT_GARAGE_GATE_CONFIG;
          updateRay(e);
          const hits = _raycaster.intersectObjects(modelGroup.children, true);
          const hit = pickPreferredHit(hits);

          const buildGateEl = (
            position: [number, number, number],
            rotationY: number,
            w = gateCfg.width,
            h = gateCfg.height
          ): GarageGateCadElement => ({
            id: uid('portao'),
            kind: 'garageGate',
            name: placing.name,
            layerId: 'esquadrias',
            position,
            size: [w, h, gateCfg.depth],
            rotationY,
            materialId: 'steel',
            gateType: gateCfg.gateType,
            gateStyle: gateCfg.gateStyle,
            gateColor: gateCfg.gateColor,
            isOpen: false,
            openOutward: gateCfg.openOutward,
          });

          if (hit && hit.face) {
            const elId = hit.object.userData.elementId as string | undefined;
            const el = propsRef.current.sceneState.elements.find(
              (item) => item.id === elId
            );
            const worldN = hit.face.normal
              .clone()
              .transformDirection(hit.object.matrixWorld)
              .normalize();

            if (
              el &&
              el.kind === 'box' &&
              placing.kind === 'garageGate' &&
              Math.abs(worldN.y) < 0.4 &&
              Math.min(el.size[0], el.size[2]) <= 0.65 &&
              Math.max(el.size[0], el.size[2]) >= 1.6 &&
              el.size[1] >= 2.0
            ) {
              const placement = computeGarageGateWallPlacement(
                el,
                hit.point,
                gateCfg.width,
                gateCfg.height
              );
              const newGate = buildGateEl(
                placement.gatePosition,
                placement.gateRotationY,
                placement.fittedWidth,
                placement.fittedHeight
              );
              const nextOpenings = [...(el.openings ?? []), placement.opening];
              propsRef.current.onPlaceWithWallOpening(
                el.id,
                { openings: nextOpenings },
                newGate
              );
              propsRef.current.onSelectElement(newGate.id);
              clearPreview();
              setCursorLabel(null);
              propsRef.current.onFinishPlacing();
              return;
            }

            if (
              el &&
              el.kind === 'box' &&
              (placing.kind === 'door' || placing.kind === 'window') &&
              Math.abs(worldN.y) < 0.4 &&
              Math.min(el.size[0], el.size[2]) <= 0.65
            ) {
              const placement = computeWallOpeningPlacement(
                el,
                hit.point,
                placing.kind
              );
              const newBlock: PrefabCadElement = {
                id: uid(placing.kind),
                kind: 'prefab',
                prefabKind: placing.kind,
                name: placing.name,
                layerId: 'esquadrias',
                position: placement.prefabPosition,
                rotationY: placement.prefabRotationY,
                scale: 1,
                materialId: placing.defaultMaterial,
              };
              const nextOpenings = [...(el.openings ?? []), placement.opening];
              propsRef.current.onPlaceWithWallOpening(
                el.id,
                { openings: nextOpenings },
                newBlock
              );
              propsRef.current.onSelectElement(newBlock.id);
              clearPreview();
              setCursorLabel(null);
              propsRef.current.onFinishPlacing();
              return;
            }

            const step = propsRef.current.sceneState.snapStep;
            const snapPos: [number, number, number] = [
              snapVal(hit.point.x, step),
              Math.max(0, hit.point.y),
              snapVal(hit.point.z, step),
            ];
            if (placing.kind === 'garageGate') {
              const newGate = buildGateEl(snapPos, placing.rotationY);
              propsRef.current.onAddElements([newGate]);
              propsRef.current.onSelectElement(newGate.id);
              clearPreview();
              setCursorLabel(null);
              propsRef.current.onFinishPlacing();
              return;
            }

            const draftBlock: PrefabCadElement = {
              id: uid(placing.kind),
              kind: 'prefab',
              prefabKind: placing.kind,
              name: placing.name,
              position: snapPos,
              rotationY: placing.rotationY,
              scale: 1,
              materialId: placing.defaultMaterial,
            };
            const newBlock: PrefabCadElement = {
              ...draftBlock,
              layerId: inferElementLayerId(draftBlock),
            };
            propsRef.current.onAddElements([newBlock]);
            propsRef.current.onSelectElement(newBlock.id);
            clearPreview();
            setCursorLabel(null);
            propsRef.current.onFinishPlacing();
            return;
          }

          _plane.set(new THREE.Vector3(0, 1, 0), 0);
          const out = new THREE.Vector3();
          if (_raycaster.ray.intersectPlane(_plane, out)) {
            const step = propsRef.current.sceneState.snapStep;
            const snapPos: [number, number, number] = [
              snapVal(out.x, step),
              0,
              snapVal(out.z, step),
            ];
            if (placing.kind === 'garageGate') {
              const newGate = buildGateEl(snapPos, placing.rotationY);
              propsRef.current.onAddElements([newGate]);
              propsRef.current.onSelectElement(newGate.id);
              clearPreview();
              setCursorLabel(null);
              propsRef.current.onFinishPlacing();
              return;
            }
            const draftBlock: PrefabCadElement = {
              id: uid(placing.kind),
              kind: 'prefab',
              prefabKind: placing.kind,
              name: placing.name,
              position: snapPos,
              rotationY: placing.rotationY,
              scale: 1,
              materialId: placing.defaultMaterial,
            };
            const newBlock: PrefabCadElement = {
              ...draftBlock,
              layerId: inferElementLayerId(draftBlock),
            };
            propsRef.current.onAddElements([newBlock]);
            propsRef.current.onSelectElement(newBlock.id);
            clearPreview();
            setCursorLabel(null);
            propsRef.current.onFinishPlacing();
          }
          return;
        }

        const tool = propsRef.current.activeTool;
        const op = eng.activeOp;

        if (tool === 'orbit' || tool === 'pan') return;

        if (tool === 'select' || tool === 'paint' || tool === 'erase') {
          updateRay(e);
          if (tool === 'erase') {
            const gHits = _raycaster.intersectObjects(
              guidesGroup.children,
              true
            );
            if (gHits.length > 0 && gHits[0].object.userData.guideId) {
              propsRef.current.onDeleteGuide(
                gHits[0].object.userData.guideId as string
              );
              return;
            }
            const dHits = _raycaster.intersectObjects(
              dimensionsGroup.children,
              true
            );
            if (dHits.length > 0 && dHits[0].object.userData.dimensionId) {
              propsRef.current.onDeleteDimension(
                dHits[0].object.userData.dimensionId as string
              );
              return;
            }
          }
          const hits = _raycaster.intersectObjects(modelGroup.children, true);
          const hit = pickPreferredHit(hits);
          const hitElId = hit
            ? (hit.object.userData.elementId as string | undefined)
            : undefined;

          if (tool === 'select') {
            propsRef.current.onSelectElement(hitElId ?? null);
            if (hit && hit.face && hitElId) {
              const el = propsRef.current.sceneState.elements.find(
                (item) => item.id === hitElId
              );
              if (el) {
                const localN = hit.face.normal.clone().normalize();
                const metrics = computeFaceMeasurements(el, localN);
                propsRef.current.onSelectFace({
                  elementId: el.id,
                  ...metrics,
                });
                updateFaceHighlight(hit);
                requestRender();
              } else {
                propsRef.current.onSelectFace(null);
              }
            } else {
              propsRef.current.onSelectFace(null);
              faceHighlight.visible = false;
              requestRender();
            }
          } else if (tool === 'paint' && hitElId) {
            propsRef.current.onUpdateElement(
              hitElId,
              { materialId: propsRef.current.activeMaterial },
              true
            );
            propsRef.current.onSelectElement(hitElId);
          } else if (tool === 'erase' && hitElId) {
            propsRef.current.onDeleteElement(hitElId);
            propsRef.current.onSelectFace(null);
          }
          return;
        }

        if (tool === 'pushpull') {
          updateRay(e);
          const hits = _raycaster.intersectObjects(modelGroup.children, true);
          const hit = pickPreferredHit(hits);
          if (hit && hit.face) {
            const elId = hit.object.userData.elementId as string | undefined;
            const el = propsRef.current.sceneState.elements.find(
              (item) => item.id === elId
            );
            if (el && (el.kind === 'box' || el.kind === 'cylinder')) {
              propsRef.current.onSelectElement(el.id);
              const localN = hit.face.normal.clone().normalize();
              const metrics = computeFaceMeasurements(el, localN);
              propsRef.current.onSelectFace({ elementId: el.id, ...metrics });
              const worldN = localN
                .clone()
                .transformDirection(hit.object.matrixWorld)
                .normalize();
              const cam = eng.activeCamera;
              const camDir = _v2
                .subVectors(cam.position, hit.point)
                .normalize();
              const tangent = _v3.crossVectors(worldN, camDir).normalize();
              const planeNormal = new THREE.Vector3()
                .crossVectors(tangent, worldN)
                .normalize();
              if (planeNormal.lengthSq() < 0.01) {
                planeNormal.copy(camDir);
              }
              const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
                planeNormal,
                hit.point
              );
              controls.enabled = false;
              eng.lastFaceContext = {
                targetId: el.id,
                faceNormalLocal: localN,
                baseElement: structuredClone(el),
              };
              eng.activeOp = {
                kind: 'pushpull',
                targetId: el.id,
                faceNormalLocal: localN,
                startElement: structuredClone(el),
                dragPlane,
                dragStartHit: hit.point.clone(),
              };
            }
          }
          return;
        }

        if (tool === 'offset') {
          updateRay(e);
          const hits = _raycaster.intersectObjects(modelGroup.children, true);
          const hit = pickPreferredHit(hits);
          if (hit && hit.face) {
            const elId = hit.object.userData.elementId as string | undefined;
            const el = propsRef.current.sceneState.elements.find(
              (item) => item.id === elId
            );
            if (el && (el.kind === 'box' || el.kind === 'cylinder')) {
              propsRef.current.onSelectElement(el.id);
              const localN = hit.face.normal.clone().normalize();
              const worldN = localN
                .clone()
                .transformDirection(hit.object.matrixWorld)
                .normalize();
              const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
                worldN,
                hit.point
              );
              const h = el.kind === 'box' ? el.size[1] : el.height;
              const faceCenterWorld = new THREE.Vector3(
                el.position[0],
                el.position[1] +
                  (localN.y > 0.8 ? h : localN.y < -0.8 ? 0 : h / 2),
                el.position[2]
              );
              controls.enabled = false;
              eng.lastFaceContext = {
                targetId: el.id,
                faceNormalLocal: localN,
                baseElement: structuredClone(el),
                isOffset: true,
                offsetSign: -1,
              };
              eng.activeOp = {
                kind: 'offset',
                targetId: el.id,
                faceNormalLocal: localN,
                startElement: structuredClone(el),
                dragPlane,
                dragStartHit: hit.point.clone(),
                faceCenterWorld,
                offsetDist: -0.25,
              };
              renderOffsetPreview(el, localN, -0.25);
              requestRender();
            }
          }
          return;
        }

        if (tool === 'move') {
          updateRay(e);
          const hits = _raycaster.intersectObjects(modelGroup.children, true);
          const hit = pickPreferredHit(hits);
          if (hit) {
            const elId = hit.object.userData.elementId as string | undefined;
            const el = propsRef.current.sceneState.elements.find(
              (item) => item.id === elId
            );
            if (el) {
              propsRef.current.onSelectElement(el.id);
              const cam = eng.activeCamera;
              const lockY = e.shiftKey || propsRef.current.axisLock === 'y';
              const planeN = lockY
                ? new THREE.Vector3(
                    cam.position.x - hit.point.x,
                    0,
                    cam.position.z - hit.point.z
                  ).normalize()
                : new THREE.Vector3(0, 1, 0);
              const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
                planeN,
                hit.point
              );
              controls.enabled = false;
              eng.activeOp = {
                kind: 'move',
                targetId: el.id,
                startElement: structuredClone(el),
                dragPlane,
                dragStartHit: hit.point.clone(),
              };
            }
          }
          return;
        }

        if (tool === 'rotate') {
          updateRay(e);
          const hits = _raycaster.intersectObjects(modelGroup.children, true);
          const hit = pickPreferredHit(hits);
          if (hit) {
            const elId = hit.object.userData.elementId as string | undefined;
            const el = propsRef.current.sceneState.elements.find(
              (item) => item.id === elId
            );
            if (el) {
              propsRef.current.onSelectElement(el.id);
              controls.enabled = false;
              eng.activeOp = {
                kind: 'rotate',
                targetId: el.id,
                startElement: structuredClone(el),
                startScreenX: e.clientX,
              };
            }
          }
          return;
        }

        if (
          tool === 'line' ||
          tool === 'rect' ||
          tool === 'circle' ||
          tool === 'roof' ||
          tool === 'tape' ||
          tool === 'dimension'
        ) {
          if (op.kind === 'idle') {
            const picked = pickDrawingSurface(e);
            if (!picked) return;
            eng.activeOp = {
              kind: tool,
              startPoint: picked.point.clone(),
              currentPoint: picked.point.clone(),
              surfaceY: picked.point.y,
            };
          } else if (op.startPoint && op.currentPoint) {
            const end = op.currentPoint.clone();
            const len = op.startPoint.distanceTo(end);

            if (tool === 'line') {
              if (len >= 0.15) {
                const dx = end.x - op.startPoint.x;
                const dy = end.y - op.startPoint.y;
                const dz = end.z - op.startPoint.z;
                if (
                  propsRef.current.axisLock === 'y' ||
                  Math.abs(dy) > Math.hypot(dx, dz)
                ) {
                  const col: BoxCadElement = {
                    id: uid('pilar'),
                    kind: 'box',
                    name: 'Pilar Vertical',
                    layerId: propsRef.current.sceneState.activeLayerId || 'paredes',
                    position: [
                      op.startPoint.x,
                      Math.min(op.startPoint.y, end.y),
                      op.startPoint.z,
                    ],
                    size: [0.25, Math.max(0.2, Math.abs(dy)), 0.25],
                    rotationY: 0,
                    materialId: propsRef.current.activeMaterial,
                  };
                  propsRef.current.onAddElements([col]);
                  propsRef.current.onSelectElement(col.id);
                } else {
                  const hLen = Math.hypot(dx, dz);
                  const wall: BoxCadElement = {
                    id: uid('parede'),
                    kind: 'box',
                    name: 'Parede',
                    layerId: propsRef.current.sceneState.activeLayerId || 'paredes',
                    position: [
                      (op.startPoint.x + end.x) / 2,
                      op.surfaceY ?? op.startPoint.y,
                      (op.startPoint.z + end.z) / 2,
                    ],
                    size: [hLen, 2.8, 0.22],
                    rotationY: -Math.atan2(dz, dx),
                    materialId: propsRef.current.activeMaterial,
                  };
                  propsRef.current.onAddElements([wall]);
                  propsRef.current.onSelectElement(wall.id);
                }
                op.startPoint = end;
                op.currentPoint = end.clone();
                op.surfaceY = end.y;
                clearPreview();
              }
            } else if (tool === 'rect') {
              const w = Math.abs(end.x - op.startPoint.x);
              const d = Math.abs(end.z - op.startPoint.z);
              if (w >= 0.15 && d >= 0.15) {
                const slab: BoxCadElement = {
                  id: uid('bloco'),
                  kind: 'box',
                  name: 'Volume Retangular',
                  layerId: propsRef.current.sceneState.activeLayerId || 'piso',
                  position: [
                    (op.startPoint.x + end.x) / 2,
                    op.surfaceY ?? op.startPoint.y,
                    (op.startPoint.z + end.z) / 2,
                  ],
                  size: [w, 0.3, d],
                  rotationY: 0,
                  materialId: propsRef.current.activeMaterial,
                };
                propsRef.current.onAddElements([slab]);
                propsRef.current.onSelectElement(slab.id);
              }
              eng.activeOp = { kind: 'idle' };
              eng.axisGuideLine.visible = false;
              clearPreview();
              setCursorLabel(null);
              propsRef.current.onLiveMeasureChange(null);
            } else if (tool === 'roof') {
              const w = Math.abs(end.x - op.startPoint.x);
              const d = Math.abs(end.z - op.startPoint.z);
              if (w >= 0.4 && d >= 0.4) {
                const cfg = propsRef.current.activeRoofConfig;
                const roofEl: RoofCadElement = {
                  id: uid('telhado'),
                  kind: 'roof',
                  name: 'Telhado Contorno',
                  layerId: 'telhado',
                  position: [
                    (op.startPoint.x + end.x) / 2,
                    op.surfaceY ?? op.startPoint.y,
                    (op.startPoint.z + end.z) / 2,
                  ],
                  size: [w, 0.12, d],
                  rotationY: 0,
                  materialId: cfg.materialId,
                  roofType: cfg.roofType,
                  slopePercent: cfg.slopePercent,
                  eaveOverhang: cfg.eaveOverhang,
                  thickness: cfg.thickness,
                  includeStructure: cfg.includeStructure,
                  ridgeAxis: cfg.ridgeAxis ?? (w >= d ? 'x' : 'z'),
                };
                propsRef.current.onAddElements([roofEl]);
                propsRef.current.onSelectElement(roofEl.id);
              }
              eng.activeOp = { kind: 'idle' };
              eng.axisGuideLine.visible = false;
              clearPreview();
              setCursorLabel(null);
              propsRef.current.onLiveMeasureChange(null);
            } else if (tool === 'circle') {
              const r = len;
              if (r >= 0.15) {
                const cyl: CylinderCadElement = {
                  id: uid('cilindro'),
                  kind: 'cylinder',
                  name: 'Cilindro',
                  layerId: propsRef.current.sceneState.activeLayerId || 'paredes',
                  position: [
                    op.startPoint.x,
                    op.surfaceY ?? op.startPoint.y,
                    op.startPoint.z,
                  ],
                  radius: r,
                  height: 0.3,
                  segments: 28,
                  rotationY: 0,
                  materialId: propsRef.current.activeMaterial,
                };
                propsRef.current.onAddElements([cyl]);
                propsRef.current.onSelectElement(cyl.id);
              }
              eng.activeOp = { kind: 'idle' };
              eng.axisGuideLine.visible = false;
              clearPreview();
              setCursorLabel(null);
              propsRef.current.onLiveMeasureChange(null);
            } else if (tool === 'tape') {
              if (len >= 0.1) {
                propsRef.current.onAddGuide({
                  id: uid('cota_guia'),
                  start: [
                    op.startPoint.x,
                    op.startPoint.y + 0.02,
                    op.startPoint.z,
                  ],
                  end: [end.x, end.y + 0.02, end.z],
                });
              }
              eng.activeOp = { kind: 'idle' };
              eng.axisGuideLine.visible = false;
              clearPreview();
              setCursorLabel(null);
              propsRef.current.onLiveMeasureChange(null);
            } else if (tool === 'dimension') {
              if (len >= 0.1) {
                propsRef.current.onAddDimension({
                  id: uid('dim'),
                  start: [
                    op.startPoint.x,
                    op.startPoint.y + 0.04,
                    op.startPoint.z,
                  ],
                  end: [end.x, end.y + 0.04, end.z],
                });
              }
              eng.activeOp = { kind: 'idle' };
              eng.axisGuideLine.visible = false;
              clearPreview();
              setCursorLabel(null);
              propsRef.current.onLiveMeasureChange(null);
            }
            requestRender();
          }
        }
      };

      const onPointerUp = () => {
        walkState.dragging = false;
        const eng = engineRef.current;
        if (!eng) return;
        const op = eng.activeOp;
        if (
          op.kind === 'pushpull' ||
          op.kind === 'move' ||
          op.kind === 'rotate'
        ) {
          controls.enabled = true;
          eng.axisGuideLine.visible = false;
          if (op.targetId) {
            const current = propsRef.current.sceneState.elements.find(
              (el) => el.id === op.targetId
            );
            if (current) {
              propsRef.current.onUpdateElement(op.targetId, current, true);
            }
          }
          eng.activeOp = { kind: 'idle' };
          propsRef.current.onLiveMeasureChange(null);
          requestRender();
        } else if (op.kind === 'offset') {
          controls.enabled = true;
          clearPreview();
          setCursorLabel(null);
          if (op.startElement && op.faceNormalLocal && op.offsetDist) {
            const created = createOffsetElements(
              op.startElement as BoxCadElement | CylinderCadElement,
              op.faceNormalLocal,
              op.offsetDist,
              propsRef.current.activeMaterial
            );
            if (created.length > 0) {
              propsRef.current.onAddElements(created);
              propsRef.current.onSelectElement(created[0].id);
            }
          }
          eng.activeOp = { kind: 'idle' };
          propsRef.current.onLiveMeasureChange(null);
          requestRender();
        }
      };

      const onDoubleClick = (e: MouseEvent) => {
        const eng = engineRef.current;
        if (!eng) return;
        if (eng.activeOp.kind === 'line') {
          eng.activeOp = { kind: 'idle' };
          eng.axisGuideLine.visible = false;
          clearPreview();
          setCursorLabel(null);
          propsRef.current.onLiveMeasureChange(null);
          requestRender();
          return;
        }
        if (propsRef.current.activeTool === 'select') {
          const rect = renderer.domElement.getBoundingClientRect();
          _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          _raycaster.setFromCamera(_mouse, eng.activeCamera);
          const hits = _raycaster.intersectObjects(modelGroup.children, true);
          const hit = pickPreferredHit(hits);
          if (hit) {
            const elId = hit.object.userData.elementId as string | undefined;
            const hitEl = propsRef.current.sceneState.elements.find(
              (item) => item.id === elId
            );
            if (hitEl && hitEl.kind === 'garageGate') {
              propsRef.current.onUpdateElement(
                hitEl.id,
                { isOpen: !hitEl.isOpen },
                true
              );
              propsRef.current.onSelectElement(hitEl.id);
              return;
            }
            const box = new THREE.Box3().setFromObject(hit.object);
            const center = new THREE.Vector3();
            box.getCenter(center);
            const offset = eng.activeCamera.position
              .clone()
              .sub(controls.target);
            animateCameraTo(center.clone().add(offset), center);
          }
        }
      };

      const onContextMenu = (e: MouseEvent) => {
        e.preventDefault();
      };

      const dom = renderer.domElement;

      const onWindowPointerMove = (e: PointerEvent) => {
        if (propsRef.current.cameraMode !== 'walk') return;
        if (walkState.pointerLocked) {
          camAnim.active = false;
          walkState.yaw -= e.movementX * 0.0022;
          walkState.pitch = THREE.MathUtils.clamp(
            walkState.pitch - e.movementY * 0.0022,
            -1.35,
            1.35
          );
          requestRender();
        } else if (walkState.dragging) {
          camAnim.active = false;
          const dx = e.clientX - walkState.lastX;
          const dy = e.clientY - walkState.lastY;
          walkState.lastX = e.clientX;
          walkState.lastY = e.clientY;
          walkState.yaw -= dx * 0.0038;
          walkState.pitch = THREE.MathUtils.clamp(
            walkState.pitch - dy * 0.0038,
            -1.35,
            1.35
          );
          requestRender();
        }
      };

      const onPointerLockChange = () => {
        walkState.pointerLocked = document.pointerLockElement === dom;
        emitTelemetry(true);
        requestRender();
      };

      const WALK_KEY_CODES = new Set([
        'KeyW',
        'KeyA',
        'KeyS',
        'KeyD',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'ShiftLeft',
        'ShiftRight',
      ]);

      const onWalkKeyDown = (e: KeyboardEvent) => {
        if (propsRef.current.cameraMode !== 'walk') return;
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
        ) {
          return;
        }
        if (WALK_KEY_CODES.has(e.code)) {
          if (e.code.startsWith('Arrow')) e.preventDefault();
          if (!walkKeys.has(e.code)) {
            walkKeys.add(e.code);
            camAnim.active = false;
            requestRender();
          }
        }
      };

      const onWalkKeyUp = (e: KeyboardEvent) => {
        if (walkKeys.has(e.code)) {
          walkKeys.delete(e.code);
        }
      };

      const onWindowBlur = () => {
        walkKeys.clear();
        walkState.dragging = false;
      };

      dom.addEventListener('pointermove', onPointerMove);
      dom.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onWindowPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      document.addEventListener('pointerlockchange', onPointerLockChange);
      window.addEventListener('keydown', onWalkKeyDown);
      window.addEventListener('keyup', onWalkKeyUp);
      window.addEventListener('blur', onWindowBlur);
      dom.addEventListener('dblclick', onDoubleClick);
      dom.addEventListener('contextmenu', onContextMenu);

      emitTelemetry(true);

      const handleResize = () => {
        if (!container) return;
        const w = container.clientWidth;
        const h = Math.max(container.clientHeight, 1);
        const asp = w / h;
        perspCamera.aspect = asp;
        perspCamera.updateProjectionMatrix();

        const hh = engineRef.current?.orthoHalfHeight ?? initHalfH;
        orthoCamera.left = -hh * asp;
        orthoCamera.right = hh * asp;
        orthoCamera.top = hh;
        orthoCamera.bottom = -hh;
        orthoCamera.updateProjectionMatrix();

        renderer.setSize(w, h);
        requestRender();
      };
      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);

      return () => {
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        dom.removeEventListener('pointermove', onPointerMove);
        dom.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onWindowPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        document.removeEventListener('pointerlockchange', onPointerLockChange);
        window.removeEventListener('keydown', onWalkKeyDown);
        window.removeEventListener('keyup', onWalkKeyUp);
        window.removeEventListener('blur', onWindowBlur);
        dom.removeEventListener('dblclick', onDoubleClick);
        dom.removeEventListener('contextmenu', onContextMenu);
        dom.removeEventListener('webglcontextlost', handleContextLost);
        dom.removeEventListener('webglcontextrestored', handleContextRestored);

        controls.dispose();
        disposeObject3D(modelGroup);
        disposeObject3D(guidesGroup);
        disposeObject3D(dimensionsGroup);
        disposeObject3D(previewGroup);
        disposeObject3D(scaleFigure);
        groundMat.dispose();
        ground.geometry.dispose();
        faceHighlight.geometry.dispose();
        (faceHighlight.material as THREE.Material).dispose();
        snapMarker.geometry.dispose();
        snapMarkerMat.dispose();
        axisGuideGeo.dispose();
        axisGuideMat.dispose();
        disposeMaterials();
        renderer.dispose();
        if (dom.parentElement === container) {
          container.removeChild(dom);
        }
        engineRef.current = null;
      };
    }, []);

    const cursorClass =
      cameraMode === 'walk'
        ? 'cursor-grab active:cursor-grabbing'
        : placingBlock
        ? 'cursor-crosshair'
        : activeTool === 'select'
        ? 'cursor-default'
        : activeTool === 'orbit' || activeTool === 'pan'
        ? 'cursor-grab active:cursor-grabbing'
        : activeTool === 'pushpull'
        ? 'cursor-ns-resize'
        : activeTool === 'move'
        ? 'cursor-move'
        : activeTool === 'erase'
        ? 'cursor-not-allowed'
        : 'cursor-crosshair';

    const snapDotColor =
      cursorLabel?.snapKind === 'endpoint'
        ? 'bg-green-500'
        : cursorLabel?.snapKind === 'midpoint'
        ? 'bg-cyan-400'
        : cursorLabel?.snapKind === 'intersection'
        ? 'bg-red-500'
        : null;

    return (
      <div className={`relative w-full h-full overflow-hidden ${cursorClass}`}>
        <div ref={mountRef} className="w-full h-full" />

        {webglError && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-100 p-6">
            <div className="max-w-md rounded-xl border border-slate-300 bg-white p-6 text-center shadow-sm">
              <p className="text-base font-semibold text-slate-900">
                Visualizador 3D indisponível
              </p>
              <p className="mt-2 text-sm text-slate-600">{webglError}</p>
            </div>
          </div>
        )}

        {floatingLabels.map((lbl) => (
          <div
            key={lbl.id}
            style={{
              transform: `translate3d(${lbl.x}px, ${lbl.y}px, 0) translate(-50%, -120%)`,
            }}
            className={
              lbl.kind === 'dimension'
                ? 'pointer-events-none absolute left-0 top-0 z-10 rounded border border-slate-900 bg-white px-2 py-0.5 font-mono text-xs font-semibold text-slate-900 tabular-nums shadow-sm'
                : 'pointer-events-none absolute left-0 top-0 z-10 rounded border border-sky-700/30 bg-white/95 px-2 py-0.5 font-mono text-xs font-medium text-sky-900 tabular-nums shadow-sm'
            }
          >
            {lbl.text}
          </div>
        ))}

        {cursorLabel && (
          <div
            style={{
              transform: `translate3d(${cursorLabel.x}px, ${cursorLabel.y}px, 0)`,
            }}
            className="pointer-events-none absolute left-0 top-0 z-10 flex items-center gap-1.5 rounded border border-slate-300 bg-slate-900 px-2 py-0.5 font-mono text-xs font-medium text-white tabular-nums shadow-sm"
          >
            {snapDotColor && (
              <span className={`h-2 w-2 rounded-full ${snapDotColor}`} />
            )}
            <span>{cursorLabel.text}</span>
          </div>
        )}
      </div>
    );
  }
);
