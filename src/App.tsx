import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Camera,
  ChevronDown,
  ChevronUp,
  Circle,
  Compass,
  Copy,
  CopyPlus,
  Crosshair,
  DoorOpen,
  Eraser,
  Eye,
  EyeOff,
  FolderOpen,
  Footprints,
  Grid2x2,
  Hand,
  Home,
  Layers,
  MonitorDown,
  MousePointer2,
  Move,
  Orbit,
  PaintBucket,
  Palette,
  Pencil,
  Redo2,
  RotateCw,
  Ruler,
  Save,
  ScanLine,
  Scissors,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  Undo2,
  Warehouse,
  WifiOff,
} from 'lucide-react';
import {
  CadViewport,
  type CadViewportHandle,
  type PlacingBlockSpec,
} from './components/CadViewport';
import {
  WorkspaceSidebar,
  type SidebarTab,
} from './components/WorkspaceSidebar';
import { DownloadPCModal } from './components/DownloadPCModal';
import { ARCHITECTURAL_MATERIALS, type MaterialSpec } from './engine/materials';
import { exportProjectFile } from './engine/exporters';
import { loadDefaultHouseProject } from './engine/defaultHouseProject';
import {
  DEFAULT_GARAGE_GATE_CONFIG,
  GATE_COLOR_LABELS,
  GATE_STYLE_LABELS,
  GATE_TYPE_LABELS,
} from './engine/garageGateBuilder';
import {
  buildHouseRoof,
  DEFAULT_HOUSE_ROOF_ZONES,
  DEFAULT_ROOF_CONFIG,
  slopePercentToDegrees,
} from './engine/roofBuilder';
import {
  createEmptyProject,
  DEFAULT_LAYERS,
  inferElementLayerId,
  sunHourToAngles,
} from './engine/prefabs';
import { DEFAULT_TOUR_VIEWPOINTS } from './engine/navigation';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import type {
  AxisLock,
  BoxCadElement,
  CadElement,
  CadSceneState,
  CameraMode,
  CameraPreset,
  CameraTelemetry,
  FixedDimension,
  GarageGateCadElement,
  GarageGateColorId,
  GarageGateConfig,
  GarageGateStyle,
  GarageGateType,
  GuideLine,
  LayerTag,
  MaterialId,
  PrefabCadElement,
  ProjectionMode,
  RoofCadElement,
  RoofConfig,
  RoofType,
  SelectedFaceInfo,
  SnapKind,
  ToolType,
  TourViewpointId,
  ViewStyle,
} from './types/cad';

const STORAGE_KEY = 'arqsketch_autosave_v6';

const LAYER_COLORS = [
  '#0284c7',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#0d9488',
  '#4f46e5',
];

const TOOL_ITEMS: Array<{
  id: ToolType;
  label: string;
  shortcut: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'select',
    label: 'Selecionar',
    shortcut: 'Espaço',
    hint: 'Clique em faces para medir Área (m²) e Perímetro · Delete remove',
    icon: MousePointer2,
  },
  {
    id: 'line',
    label: 'Linha',
    shortcut: 'L',
    hint: 'Clique dois pontos para paredes/pilares · Setas ou Shift travam eixos X/Y/Z',
    icon: Pencil,
  },
  {
    id: 'rect',
    label: 'Retângulo',
    shortcut: 'R',
    hint: 'Clique dois cantos · Ou digite "3.50, 4.20" + Enter na caixa Medidas',
    icon: Square,
  },
  {
    id: 'circle',
    label: 'Círculo',
    shortcut: 'C',
    hint: 'Clique no centro e arraste o raio · Digite o raio + Enter',
    icon: Circle,
  },
  {
    id: 'pushpull',
    label: 'Empurrar/Puxar',
    shortcut: 'P',
    hint: 'Arraste qualquer face · Ou digite altura exata (ex: "2.80") + Enter',
    icon: ArrowUpDown,
  },
  {
    id: 'offset',
    label: 'Offset',
    shortcut: 'F',
    hint: 'Arraste sobre uma face para criar contorno paralelo · Digite distância + Enter',
    icon: CopyPlus,
  },
  {
    id: 'move',
    label: 'Mover',
    shortcut: 'M',
    hint: 'Arraste no plano · Setas travam X/Y/Z · Shift move em altura (Y)',
    icon: Move,
  },
  {
    id: 'rotate',
    label: 'Rotacionar',
    shortcut: 'Q',
    hint: 'Arraste horizontalmente sobre um objeto para girar em 15°',
    icon: RotateCw,
  },
  {
    id: 'tape',
    label: 'Fita Métrica',
    shortcut: 'T',
    hint: 'Clique dois pontos para criar guia tracejada de medição',
    icon: Ruler,
  },
  {
    id: 'dimension',
    label: 'Cota Fixa',
    shortcut: 'D',
    hint: 'Clique dois pontos para inserir cota arquitetônica permanente em metros',
    icon: ScanLine,
  },
  {
    id: 'paint',
    label: 'Pintar',
    shortcut: 'B',
    hint: 'Selecione um material na aba Materiais e clique no objeto',
    icon: PaintBucket,
  },
  {
    id: 'erase',
    label: 'Borracha',
    shortcut: 'E',
    hint: 'Clique em qualquer volume, linha-guia ou cota para apagar',
    icon: Eraser,
  },
  {
    id: 'orbit',
    label: 'Órbita',
    shortcut: 'O',
    hint: 'Arraste com o botão esquerdo para girar ao redor do modelo',
    icon: Orbit,
  },
  {
    id: 'pan',
    label: 'Pan',
    shortcut: 'H',
    hint: 'Arraste com o botão esquerdo para deslocar a câmera lateralmente',
    icon: Hand,
  },
  {
    id: 'roof',
    label: 'Telhado',
    shortcut: 'K',
    hint: 'Clique dois cantos sobre paredes/laje para gerar telhado · Configure na aba Telhado',
    icon: Home,
  },
];

type DockTab = 'tools' | 'roof' | 'gate' | 'materials' | 'props' | 'camera';
type MaterialFilter = 'Todos' | MaterialSpec['category'];

const ROOF_TYPE_OPTIONS: Array<{ id: RoofType; label: string }> = [
  { id: 'single', label: 'Água Única' },
  { id: 'gable', label: 'Duas Águas' },
  { id: 'hip', label: 'Quatro Águas' },
  { id: 'flat', label: 'Plano / Platibanda' },
];

const ROOF_MATERIAL_OPTIONS: Array<{ id: MaterialId; label: string }> = [
  { id: 'roofTile', label: 'Cerâmica / Barro' },
  { id: 'fiberCement', label: 'Fibrocimento' },
  { id: 'metalRoof', label: 'Metálica / Shingle' },
  { id: 'concrete', label: 'Laje / Concreto' },
];

function computeConnectedWallClusterBounds(
  seed: BoxCadElement,
  allElements: CadElement[]
): { minX: number; maxX: number; minZ: number; maxZ: number; topY: number } {
  const candidates = allElements.filter(
    (e): e is BoxCadElement =>
      e.kind === 'box' &&
      Math.abs(e.position[1] - seed.position[1]) < 0.35 &&
      e.size[1] >= 1.5
  );
  const getBoxBounds = (b: BoxCadElement) => {
    const hw = b.size[0] / 2;
    const hd = b.size[2] / 2;
    const c = Math.abs(Math.cos(b.rotationY));
    const s = Math.abs(Math.sin(b.rotationY));
    const rx = hw * c + hd * s;
    const rz = hw * s + hd * c;
    return {
      minX: b.position[0] - rx,
      maxX: b.position[0] + rx,
      minZ: b.position[2] - rz,
      maxZ: b.position[2] + rz,
    };
  };
  const visited = new Set<string>([seed.id]);
  const queue: BoxCadElement[] = [seed];
  const cluster: BoxCadElement[] = [seed];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const cb = getBoxBounds(cur);
    for (const other of candidates) {
      if (visited.has(other.id)) continue;
      const ob = getBoxBounds(other);
      const overlapX = cb.minX - 0.35 <= ob.maxX && cb.maxX + 0.35 >= ob.minX;
      const overlapZ = cb.minZ - 0.35 <= ob.maxZ && cb.maxZ + 0.35 >= ob.minZ;
      if (overlapX && overlapZ) {
        visited.add(other.id);
        queue.push(other);
        cluster.push(other);
      }
    }
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let topY = seed.position[1] + seed.size[1];
  for (const b of cluster) {
    const bb = getBoxBounds(b);
    minX = Math.min(minX, bb.minX);
    maxX = Math.max(maxX, bb.maxX);
    minZ = Math.min(minZ, bb.minZ);
    maxZ = Math.max(maxZ, bb.maxZ);
    topY = Math.max(topY, b.position[1] + b.size[1]);
  }
  return { minX, maxX, minZ, maxZ, topY };
}

function formatSolarHour(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  const hh = String(h).padStart(2, '0');
  const mm = String(m === 60 ? 0 : m).padStart(2, '0');
  return `${hh}:${mm}`;
}

function hydrateSceneState(raw: Partial<CadSceneState>): CadSceneState {
  const base = loadDefaultHouseProject();
  const elements = (raw.elements ?? []).map((el) => ({
    ...el,
    layerId: el.layerId ?? inferElementLayerId(el),
  }));
  const layers =
    Array.isArray(raw.layers) && raw.layers.length > 0
      ? raw.layers
      : DEFAULT_LAYERS.map((l) => ({ ...l }));

  return {
    ...base,
    ...raw,
    elements,
    layers,
    activeLayerId: raw.activeLayerId || layers[0]?.id || 'paredes',
    dimensions: raw.dimensions ?? [],
    guides: raw.guides ?? [],
    sunHour: raw.sunHour ?? base.sunHour,
    viewStyle: raw.viewStyle ?? 'textured',
    projectionMode: raw.projectionMode ?? 'perspective',
  };
}

function loadInitialScene(): CadSceneState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CadSceneState>;
      if (parsed && Array.isArray(parsed.elements)) {
        return hydrateSceneState(parsed);
      }
    }
  } catch {
    // fallback to default residential project
  }
  return loadDefaultHouseProject();
}

export default function App() {
  const viewportRef = useRef<CadViewportHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sceneState, setSceneState] = useState<CadSceneState>(loadInitialScene);
  const [history, setHistory] = useState<CadSceneState[]>([]);
  const [future, setFuture] = useState<CadSceneState[]>([]);

  const [activeTool, setActiveTool] = useState<ToolType>('select');
  const [activeMaterial, setActiveMaterial] = useState<MaterialId>('plaster');
  const [materialFilter, setMaterialFilter] = useState<MaterialFilter>('Todos');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedFace, setSelectedFace] = useState<SelectedFaceInfo | null>(
    null
  );
  const [axisLock, setAxisLock] = useState<AxisLock>('none');
  const [roofConfig, setRoofConfig] = useState<RoofConfig>(DEFAULT_ROOF_CONFIG);
  const [gateConfig, setGateConfig] = useState<GarageGateConfig>(
    DEFAULT_GARAGE_GATE_CONFIG
  );
  const [dockTab, setDockTab] = useState<DockTab>('tools');
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const [cameraMode, setCameraMode] = useState<CameraMode>('orbit');
  const [walkSpeed, setWalkSpeed] = useState<number>(2.4);
  const [activeTourId, setActiveTourId] = useState<TourViewpointId | null>(null);
  const [autoHideRoofOnEnter, setAutoHideRoofOnEnter] = useState<boolean>(true);
  const autoHiddenRoofRef = useRef<boolean>(false);
  const [sectionCutEnabled, setSectionCutEnabled] = useState<boolean>(false);
  const [sectionCutHeight, setSectionCutHeight] = useState<number>(2.15);
  const [cameraTelemetry, setCameraTelemetry] = useState<CameraTelemetry>({
    mode: 'orbit',
    heightM: 13.5,
    roomName: 'Vista Aérea Externa',
    isInsideHouse: false,
    pointerLocked: false,
  });

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('blocks');
  const [defaultBlockRotDeg, setDefaultBlockRotDeg] = useState(0);
  const [placingBlock, setPlacingBlock] = useState<PlacingBlockSpec | null>(
    null
  );

  const [liveMeasure, setLiveMeasure] = useState<{
    label: string;
    hint: string;
    snapKind?: SnapKind;
    inferredAxis?: AxisLock;
  } | null>(null);
  const [vcbValue, setVcbValue] = useState('');
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const isOnline = useOnlineStatus();
  const { isInstallable, install } = usePWAInstall();

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sceneState));
    } catch {
      // ignore storage quota
    }
  }, [sceneState]);

  const commitSceneChange = useCallback(
    (updater: (prev: CadSceneState) => CadSceneState) => {
      setSceneState((prev) => {
        const next = updater(prev);
        setHistory((h) => [...h.slice(-29), prev]);
        setFuture([]);
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setSceneState((cur) => {
        setFuture((f) => [cur, ...f.slice(0, 29)]);
        return previous;
      });
      return h.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setSceneState((cur) => {
        setHistory((h) => [...h.slice(-29), cur]);
        return next;
      });
      return f.slice(1);
    });
  }, []);

  const handleAddElements = useCallback(
    (els: CadElement[]) => {
      if (els.length === 0) return;
      commitSceneChange((prev) => ({
        ...prev,
        elements: [...prev.elements, ...els],
      }));
    },
    [commitSceneChange]
  );

  const dragSnapshotRef = useRef<CadSceneState | null>(null);

  const handleUpdateElement = useCallback(
    (id: string, patch: Partial<CadElement>, commitHistory = true) => {
      if (!commitHistory) {
        setSceneState((prev) => {
          if (!dragSnapshotRef.current) {
            dragSnapshotRef.current = prev;
          }
          return {
            ...prev,
            elements: prev.elements.map((el) =>
              el.id === id ? ({ ...el, ...patch } as CadElement) : el
            ),
          };
        });
      } else {
        setSceneState((prev) => {
          const snapshot = dragSnapshotRef.current ?? prev;
          dragSnapshotRef.current = null;
          setHistory((h) => [...h.slice(-29), snapshot]);
          setFuture([]);
          return {
            ...prev,
            elements: prev.elements.map((el) =>
              el.id === id ? ({ ...el, ...patch } as CadElement) : el
            ),
          };
        });
      }
    },
    []
  );

  const handlePlaceWithWallOpening = useCallback(
    (
      wallId: string,
      wallPatch: Partial<BoxCadElement>,
      newElement: PrefabCadElement | GarageGateCadElement
    ) => {
      commitSceneChange((prev) => ({
        ...prev,
        elements: [
          ...prev.elements.map((el) =>
            el.id === wallId ? ({ ...el, ...wallPatch } as CadElement) : el
          ),
          newElement,
        ],
      }));
      notify(`Vão recortado na parede e ${newElement.name} inserido`);
    },
    [commitSceneChange, notify]
  );

  const handleDeleteElement = useCallback(
    (id: string) => {
      commitSceneChange((prev) => ({
        ...prev,
        elements: prev.elements.filter((el) => el.id !== id),
      }));
      setSelectedId((cur) => (cur === id ? null : cur));
      setSelectedFace((f) => (f?.elementId === id ? null : f));
    },
    [commitSceneChange]
  );

  const handleAddGuide = useCallback(
    (guide: GuideLine) => {
      commitSceneChange((prev) => ({
        ...prev,
        guides: [...prev.guides, guide],
      }));
    },
    [commitSceneChange]
  );

  const handleDeleteGuide = useCallback(
    (id: string) => {
      commitSceneChange((prev) => ({
        ...prev,
        guides: prev.guides.filter((g) => g.id !== id),
      }));
    },
    [commitSceneChange]
  );

  const handleAddDimension = useCallback(
    (dim: FixedDimension) => {
      commitSceneChange((prev) => ({
        ...prev,
        dimensions: [...(prev.dimensions ?? []), dim],
      }));
      notify('Cota fixa inserida');
    },
    [commitSceneChange, notify]
  );

  const handleDeleteDimension = useCallback(
    (id: string) => {
      commitSceneChange((prev) => ({
        ...prev,
        dimensions: (prev.dimensions ?? []).filter((d) => d.id !== id),
      }));
    },
    [commitSceneChange]
  );

  // Layer Manager (Tags) Handlers
  const handleToggleLayerVisibility = useCallback((layerId: string) => {
    if (layerId === 'telhado') {
      autoHiddenRoofRef.current = false;
    }
    setSceneState((prev) => ({
      ...prev,
      layers: prev.layers.map((l) =>
        l.id === layerId ? { ...l, visible: !l.visible } : l
      ),
    }));
  }, []);

  const handleCameraTelemetry = useCallback(
    (info: CameraTelemetry) => {
      setCameraTelemetry(info);
      if (!autoHideRoofOnEnter) return;
      if (info.isInsideHouse) {
        setSceneState((prev) => {
          const roofLayer = prev.layers.find((l) => l.id === 'telhado');
          if (roofLayer && roofLayer.visible) {
            autoHiddenRoofRef.current = true;
            return {
              ...prev,
              layers: prev.layers.map((l) =>
                l.id === 'telhado' ? { ...l, visible: false } : l
              ),
            };
          }
          return prev;
        });
      } else if (autoHiddenRoofRef.current) {
        autoHiddenRoofRef.current = false;
        setSceneState((prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            l.id === 'telhado' ? { ...l, visible: true } : l
          ),
        }));
      }
    },
    [autoHideRoofOnEnter]
  );

  const handleToggleCameraMode = useCallback(
    (nextMode: CameraMode) => {
      if (nextMode === 'walk') {
        setPlacingBlock(null);
        setSceneState((s) =>
          s.projectionMode === 'orthographic'
            ? { ...s, projectionMode: 'perspective' }
            : s
        );
        notify('Modo Caminhar: W/A/S/D ou Setas · Arraste para olhar · Shift acelera');
      } else {
        viewportRef.current?.exitWalkPointerLock();
        notify('Modo Órbita CAD ativado');
      }
      setCameraMode(nextMode);
    },
    [notify]
  );

  const handleSelectTourViewpoint = useCallback(
    (id: TourViewpointId) => {
      const vp = DEFAULT_TOUR_VIEWPOINTS.find((v) => v.id === id);
      setActiveTourId(id);
      setSceneState((prev) => {
        let nextLayers = prev.layers;
        if (autoHideRoofOnEnter && vp) {
          const roofLayer = prev.layers.find((l) => l.id === 'telhado');
          if (vp.isInterior && roofLayer?.visible) {
            autoHiddenRoofRef.current = true;
            nextLayers = prev.layers.map((l) =>
              l.id === 'telhado' ? { ...l, visible: false } : l
            );
          } else if (!vp.isInterior && autoHiddenRoofRef.current) {
            autoHiddenRoofRef.current = false;
            nextLayers = prev.layers.map((l) =>
              l.id === 'telhado' ? { ...l, visible: true } : l
            );
          }
        }
        return {
          ...prev,
          projectionMode: 'perspective',
          layers: nextLayers,
        };
      });
      viewportRef.current?.goToTourViewpoint(id);
      if (vp) {
        notify(
          cameraMode === 'walk'
            ? `Tour: ${vp.label} · Use WASD para caminhar`
            : `Câmera posicionada: ${vp.label}`
        );
      }
    },
    [autoHideRoofOnEnter, cameraMode, notify]
  );

  const handleShowAllLayers = useCallback(() => {
    setSceneState((prev) => ({
      ...prev,
      layers: prev.layers.map((l) => ({ ...l, visible: true })),
    }));
    notify('Todas as camadas visíveis');
  }, [notify]);

  const handleAddLayer = useCallback(
    (name: string) => {
      const id = `tag_${name
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '_')}_${Math.random().toString(36).slice(2, 5)}`;
      const color = LAYER_COLORS[sceneState.layers.length % LAYER_COLORS.length];
      const newLayer: LayerTag = { id, name, color, visible: true };
      commitSceneChange((prev) => ({
        ...prev,
        layers: [...prev.layers, newLayer],
        activeLayerId: id,
      }));
      notify(`Camada "${name}" criada e ativada`);
    },
    [commitSceneChange, notify, sceneState.layers.length]
  );

  const handleAssignSelectedToLayer = useCallback(
    (layerId: string) => {
      if (!selectedId) return;
      const layer = sceneState.layers.find((l) => l.id === layerId);
      handleUpdateElement(selectedId, { layerId }, true);
      if (layer) notify(`Movido para camada "${layer.name}"`);
    },
    [selectedId, sceneState.layers, handleUpdateElement, notify]
  );

  const handleUpdateRoofSettings = useCallback(
    (patch: Partial<RoofConfig>, applyToAllRoofs = false) => {
      const nextCfg: RoofConfig = { ...roofConfig, ...patch };
      setRoofConfig(nextCfg);

      const sel = sceneState.elements.find((e) => e.id === selectedId);
      if (!applyToAllRoofs && sel && sel.kind === 'roof') {
        handleUpdateElement(
          sel.id,
          {
            roofType: nextCfg.roofType,
            slopePercent: nextCfg.slopePercent,
            eaveOverhang: nextCfg.eaveOverhang,
            thickness: nextCfg.thickness,
            materialId: nextCfg.materialId,
            includeStructure: nextCfg.includeStructure,
            ...(patch.ridgeAxis ? { ridgeAxis: patch.ridgeAxis } : {}),
          },
          true
        );
        return;
      }

      const hasRoofs = sceneState.elements.some((e) => e.kind === 'roof');
      if (hasRoofs) {
        commitSceneChange((prev) => ({
          ...prev,
          elements: prev.elements.map((el) =>
            el.kind === 'roof'
              ? {
                  ...el,
                  roofType: nextCfg.roofType,
                  slopePercent: nextCfg.slopePercent,
                  eaveOverhang: nextCfg.eaveOverhang,
                  thickness: nextCfg.thickness,
                  materialId: nextCfg.materialId,
                  includeStructure: nextCfg.includeStructure,
                  ...(patch.ridgeAxis ? { ridgeAxis: patch.ridgeAxis } : {}),
                }
              : el
          ),
        }));
      }
    },
    [roofConfig, sceneState.elements, selectedId, handleUpdateElement, commitSceneChange]
  );

  const handleRebuildHouseRoofs = useCallback(() => {
    const generated = buildHouseRoof(DEFAULT_HOUSE_ROOF_ZONES, roofConfig);
    commitSceneChange((prev) => ({
      ...prev,
      layers: prev.layers.map((l) =>
        l.id === 'telhado' ? { ...l, visible: true } : l
      ),
      elements: [
        ...prev.elements.filter(
          (el) => el.kind !== 'roof' && el.kind !== 'gableRoof'
        ),
        ...generated,
      ],
    }));
    notify('Telhado da edificação atualizado e visível');
  }, [roofConfig, commitSceneChange, notify]);

  const handleGenerateRoofOnSelected = useCallback(() => {
    const el = sceneState.elements.find((item) => item.id === selectedId);
    if (!el || el.kind !== 'box') {
      setActiveTool('roof');
      setDockTab('roof');
      notify('Clique dois cantos sobre paredes ou laje para criar o telhado');
      return;
    }

    const [w, h, d] = el.size;
    let cx = el.position[0];
    let cz = el.position[2];
    let topY = el.position[1] + h;
    let rw = w;
    let rd = d;
    let rotY = el.rotationY;

    if (Math.min(w, d) < 0.75 && h >= 1.5) {
      const cluster = computeConnectedWallClusterBounds(el, sceneState.elements);
      rw = Math.max(0.8, cluster.maxX - cluster.minX);
      rd = Math.max(0.8, cluster.maxZ - cluster.minZ);
      cx = (cluster.minX + cluster.maxX) / 2;
      cz = (cluster.minZ + cluster.maxZ) / 2;
      topY = cluster.topY;
      rotY = 0;
    }

    const newRoof: RoofCadElement = {
      id: `telhado_${Math.random().toString(36).slice(2, 8)}`,
      kind: 'roof',
      name: `Telhado (${el.name})`,
      layerId: 'telhado',
      position: [cx, topY, cz],
      size: [rw, 0.12, rd],
      rotationY: rotY,
      materialId: roofConfig.materialId,
      roofType: roofConfig.roofType,
      slopePercent: roofConfig.slopePercent,
      eaveOverhang: roofConfig.eaveOverhang,
      thickness: roofConfig.thickness,
      includeStructure: roofConfig.includeStructure,
      ridgeAxis: roofConfig.ridgeAxis ?? (rw >= rd ? 'x' : 'z'),
    };

    commitSceneChange((prev) => ({
      ...prev,
      layers: prev.layers.map((l) =>
        l.id === 'telhado' ? { ...l, visible: true } : l
      ),
      elements: [...prev.elements, newRoof],
    }));
    setSelectedId(newRoof.id);
    setDockTab('roof');
    notify('Telhado gerado sobre a face/contorno selecionado');
  }, [sceneState.elements, selectedId, roofConfig, commitSceneChange, notify]);

  const handleQuickCutOpeningOnWall = (kind: 'door' | 'window') => {
    const el = sceneState.elements.find((e) => e.id === selectedId);
    if (!el || el.kind !== 'box') return;
    const [w, h, d] = el.size;
    const alongX = w >= d;
    const wallLen = alongX ? w : d;
    const openW = Math.min(kind === 'door' ? 1.12 : 1.82, wallLen - 0.3);
    const openH = Math.min(kind === 'door' ? 2.22 : 1.36, h - 0.15);
    if (openW < 0.4 || openH < 0.4) {
      notify('Parede muito pequena para abrir vão');
      return;
    }
    const bottomY =
      kind === 'door' ? 0 : Math.min(0.9, Math.max(0.2, h - openH - 0.15));
    const existingCount = (el.openings ?? []).length;
    const offsetAlong =
      existingCount === 0
        ? 0
        : (existingCount % 2 === 1 ? 1 : -1) * Math.min(wallLen * 0.25, 1.8);
    const newOpening = {
      id: `vao_${Math.random().toString(36).slice(2, 8)}`,
      offsetAlong,
      bottomY,
      width: openW,
      height: openH,
    };
    const cos = Math.cos(el.rotationY);
    const sin = Math.sin(el.rotationY);
    const lx = alongX ? offsetAlong : 0;
    const lz = alongX ? 0 : offsetAlong;
    const newBlock: PrefabCadElement = {
      id: `${kind}_${Math.random().toString(36).slice(2, 8)}`,
      kind: 'prefab',
      prefabKind: kind,
      name: kind === 'door' ? 'Porta' : 'Janela',
      layerId: 'esquadrias',
      position: [
        el.position[0] + lx * cos + lz * sin,
        el.position[1] + bottomY,
        el.position[2] - lx * sin + lz * cos,
      ],
      rotationY: alongX ? el.rotationY : el.rotationY + Math.PI / 2,
      scale: 1,
      materialId: kind === 'door' ? 'wood' : 'glass',
    };
    handlePlaceWithWallOpening(
      el.id,
      { openings: [...(el.openings ?? []), newOpening] },
      newBlock
    );
  };

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedId) return;
    const found = sceneState.elements.find((e) => e.id === selectedId);
    if (!found) return;
    const copy: CadElement = {
      ...structuredClone(found),
      id: `dup_${Math.random().toString(36).slice(2, 8)}`,
      name: `${found.name} (Cópia)`,
      position: [
        found.position[0] + 1.0,
        found.position[1],
        found.position[2] + 1.0,
      ],
    };
    handleAddElements([copy]);
    setSelectedId(copy.id);
    notify('Elemento duplicado');
  }, [selectedId, sceneState.elements, handleAddElements, notify]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        exportProjectFile(sceneState);
        notify('Projeto salvo no PC (.json)');
        return;
      }

      if (isInput) return;

      if (e.key === 'Escape') {
        viewportRef.current?.cancelActiveAction();
        setVcbValue('');
        return;
      }

      if (cameraMode === 'walk') {
        if (e.key.toLowerCase() === 'g') {
          handleToggleCameraMode('orbit');
        }
        return;
      }

      if (e.key === 'Delete') {
        if (selectedId) {
          e.preventDefault();
          handleDeleteElement(selectedId);
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setAxisLock((prev) => (prev === 'x' ? 'none' : 'x'));
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setAxisLock((prev) => (prev === 'z' ? 'none' : 'z'));
        return;
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        setAxisLock((prev) => (prev === 'y' ? 'none' : 'y'));
        return;
      }

      if (placingBlock && e.key.toLowerCase() === 'q') {
        e.preventDefault();
        setPlacingBlock((p) =>
          p ? { ...p, rotationY: p.rotationY + Math.PI / 4 } : null
        );
        return;
      }

      if (/^[0-9.,;\-xX ]$/.test(e.key) && !(e.code === 'Space')) {
        setVcbValue((v) => v + e.key);
        return;
      }
      if (e.key === 'Backspace' && vcbValue.length > 0) {
        e.preventDefault();
        setVcbValue((v) => v.slice(0, -1));
        return;
      }
      if (e.key === 'Enter' && vcbValue.trim()) {
        e.preventDefault();
        const committed = viewportRef.current?.commitNumericInput(vcbValue);
        if (committed) {
          setVcbValue('');
          notify('Medida aplicada com precisão');
        }
        return;
      }

      const k = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        setPlacingBlock(null);
        setActiveTool('select');
      } else if (k === 'l') {
        setPlacingBlock(null);
        setActiveTool('line');
      } else if (k === 'r') {
        setPlacingBlock(null);
        setActiveTool('rect');
      } else if (k === 'c') {
        setPlacingBlock(null);
        setActiveTool('circle');
      } else if (k === 'p') {
        setPlacingBlock(null);
        setActiveTool('pushpull');
      } else if (k === 'f') {
        setPlacingBlock(null);
        setActiveTool('offset');
      } else if (k === 'm') {
        setPlacingBlock(null);
        setActiveTool('move');
      } else if (k === 'q') {
        setPlacingBlock(null);
        setActiveTool('rotate');
      } else if (k === 't') {
        setPlacingBlock(null);
        setActiveTool('tape');
      } else if (k === 'd') {
        setPlacingBlock(null);
        setActiveTool('dimension');
      } else if (k === 'b') {
        setPlacingBlock(null);
        setActiveTool('paint');
        setDockTab('materials');
      } else if (k === 'e') {
        setPlacingBlock(null);
        setActiveTool('erase');
      } else if (k === 'o') {
        setPlacingBlock(null);
        setActiveTool('orbit');
      } else if (k === 'h') {
        setPlacingBlock(null);
        setActiveTool('pan');
      } else if (k === 'k') {
        setPlacingBlock(null);
        setActiveTool('roof');
        setDockTab('roof');
      } else if (k === 'v') {
        setSceneState((s) => ({
          ...s,
          projectionMode:
            s.projectionMode === 'perspective' ? 'orthographic' : 'perspective',
        }));
      } else if (k === 'g') {
        handleToggleCameraMode('walk');
      } else if (k === '\\') {
        setDockCollapsed((c) => !c);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleDeleteElement,
    handleToggleCameraMode,
    cameraMode,
    selectedId,
    vcbValue,
    sceneState,
    placingBlock,
    notify,
  ]);

  const handleOpenProjectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const loaded: Partial<CadSceneState> = parsed.scene ? parsed.scene : parsed;
        if (loaded && Array.isArray(loaded.elements)) {
          const hydrated = hydrateSceneState(loaded);
          commitSceneChange(() => hydrated);
          setSelectedId(null);
          setSelectedFace(null);
          viewportRef.current?.setCameraPreset('fit');
          notify(`Projeto "${hydrated.projectName}" carregado`);
        } else {
          notify('Estrutura de projeto inválida no arquivo');
        }
      } catch {
        notify('Arquivo inválido. Selecione um projeto .json ou .arqsketch');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const selectedElement =
    sceneState.elements.find((e) => e.id === selectedId) ?? null;

  const activeGateTarget: GarageGateCadElement | null =
    selectedElement?.kind === 'garageGate'
      ? selectedElement
      : (sceneState.elements.find(
          (e): e is GarageGateCadElement =>
            e.kind === 'garageGate' && e.id === 'portao_garagem_principal'
        ) ??
        sceneState.elements.find(
          (e): e is GarageGateCadElement => e.kind === 'garageGate'
        ) ??
        null);

  const activeGateForUi: GarageGateConfig =
    selectedElement?.kind === 'garageGate'
      ? {
          gateType: selectedElement.gateType,
          gateStyle: selectedElement.gateStyle,
          gateColor: selectedElement.gateColor,
          width: selectedElement.size[0],
          height: selectedElement.size[1],
          depth: selectedElement.size[2],
          openOutward: selectedElement.openOutward,
        }
      : activeGateTarget && !placingBlock
      ? {
          gateType: activeGateTarget.gateType,
          gateStyle: activeGateTarget.gateStyle,
          gateColor: activeGateTarget.gateColor,
          width: activeGateTarget.size[0],
          height: activeGateTarget.size[1],
          depth: activeGateTarget.size[2],
          openOutward: activeGateTarget.openOutward,
        }
      : gateConfig;

  const handleToggleGarageGate = useCallback(
    (gateId?: string) => {
      const targetId = gateId ?? activeGateTarget?.id;
      if (!targetId) {
        notify('Nenhum portão de garagem na cena');
        return;
      }
      const gate = sceneState.elements.find(
        (e): e is GarageGateCadElement =>
          e.id === targetId && e.kind === 'garageGate'
      );
      if (!gate) return;
      const nextOpen = !gate.isOpen;
      handleUpdateElement(gate.id, { isOpen: nextOpen }, true);
      notify(
        nextOpen
          ? 'Portão aberto — passagem da garagem liberada'
          : 'Portão fechado'
      );
    },
    [activeGateTarget, sceneState.elements, handleUpdateElement, notify]
  );

  const handleUpdateGateSettings = useCallback(
    (patch: Partial<GarageGateConfig>) => {
      const nextCfg: GarageGateConfig = { ...gateConfig, ...patch };
      setGateConfig(nextCfg);
      if (placingBlock?.kind === 'garageGate') {
        setPlacingBlock((prev) =>
          prev ? { ...prev, gateConfig: nextCfg } : null
        );
        return;
      }
      const target =
        selectedElement?.kind === 'garageGate'
          ? selectedElement
          : activeGateTarget;
      if (target) {
        handleUpdateElement(
          target.id,
          {
            gateType: patch.gateType ?? target.gateType,
            gateStyle: patch.gateStyle ?? target.gateStyle,
            gateColor: patch.gateColor ?? target.gateColor,
            openOutward:
              patch.openOutward !== undefined
                ? patch.openOutward
                : target.openOutward,
            size: [
              patch.width ?? target.size[0],
              patch.height ?? target.size[1],
              patch.depth ?? target.size[2],
            ],
          },
          true
        );
      }
    },
    [gateConfig, placingBlock, selectedElement, activeGateTarget, handleUpdateElement]
  );

  const activeRoofForUi: RoofConfig =
    selectedElement?.kind === 'roof'
      ? {
          roofType: selectedElement.roofType,
          slopePercent: selectedElement.slopePercent,
          eaveOverhang: selectedElement.eaveOverhang,
          thickness: selectedElement.thickness,
          materialId: selectedElement.materialId,
          includeStructure: selectedElement.includeStructure,
          ridgeAxis: selectedElement.ridgeAxis,
        }
      : roofConfig;

  const roofLayerVisible =
    sceneState.layers.find((l) => l.id === 'telhado')?.visible ?? true;

  const activeToolInfo =
    TOOL_ITEMS.find((t) => t.id === activeTool) ?? TOOL_ITEMS[0];

  const handleVcbSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vcbValue.trim()) return;
    const ok = viewportRef.current?.commitNumericInput(vcbValue);
    if (ok) {
      setVcbValue('');
      notify('Medida aplicada');
    } else {
      notify(
        'Inicie um desenho, passe sobre uma face com P/F ou digite ex: "3.50, 4.20"'
      );
    }
  };

  const displayAxis =
    axisLock !== 'none'
      ? axisLock
      : liveMeasure?.inferredAxis && liveMeasure.inferredAxis !== 'none'
      ? liveMeasure.inferredAxis
      : 'none';

  const isSelectedWall =
    selectedElement?.kind === 'box' &&
    Math.min(selectedElement.size[0], selectedElement.size[2]) <= 0.65 &&
    Math.max(selectedElement.size[0], selectedElement.size[2]) >= 1.2 &&
    selectedElement.size[1] >= 1.8;

  const filteredMaterials =
    materialFilter === 'Todos'
      ? ARCHITECTURAL_MATERIALS
      : ARCHITECTURAL_MATERIALS.filter((m) => m.category === materialFilter);

  return (
    <div className="flex h-screen w-screen flex-col bg-slate-100 text-slate-900 overflow-hidden">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="z-30 flex h-12 shrink-0 items-center justify-between gap-8 border-b border-slate-200 bg-white px-5">
        <div className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          ArqSketch 3D
        </div>

        <nav
          aria-label="Ações do projeto"
          className="hidden md:flex items-center gap-5 text-xs font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={() => {
              commitSceneChange(() => createEmptyProject());
              setSelectedId(null);
              setSelectedFace(null);
              notify('Novo espaço em branco pronto');
            }}
            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Novo
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Abrir .JSON
          </button>

          <button
            type="button"
            onClick={() => {
              exportProjectFile(sceneState);
              notify('Projeto salvo em .json');
            }}
            className="inline-flex items-center gap-1.5 hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            <Save className="h-3.5 w-3.5" />
            Salvar .JSON
          </button>

          <button
            type="button"
            onClick={() => {
              commitSceneChange(() => loadDefaultHouseProject());
              setSelectedId(null);
              setSelectedFace(null);
              viewportRef.current?.setCameraPreset('iso');
              notify('Residência Térrea 3 Quartos carregada');
            }}
            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Carregar Projeto Modelo
          </button>

          <button
            type="button"
            onClick={handleUndo}
            disabled={history.length === 0}
            title="Desfazer (Ctrl+Z)"
            className="inline-flex items-center gap-1 hover:text-slate-900 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Desfazer
          </button>

          <button
            type="button"
            onClick={handleRedo}
            disabled={future.length === 0}
            title="Refazer (Ctrl+Y)"
            className="inline-flex items-center gap-1 hover:text-slate-900 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Redo2 className="h-3.5 w-3.5" />
            Refazer
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowDownloadModal(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <MonitorDown className="h-3.5 w-3.5" />
            Exportar & PC
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.arqsketch,application/json"
          onChange={handleOpenProjectFile}
          className="hidden"
        />
      </header>

      {/* Main 3D CAD Viewport */}
      <main className="relative flex-1 min-h-0">
        <CadViewport
          ref={viewportRef}
          sceneState={sceneState}
          activeTool={activeTool}
          activeMaterial={activeMaterial}
          activeRoofConfig={roofConfig}
          activeGateConfig={gateConfig}
          cameraMode={cameraMode}
          walkSpeed={walkSpeed}
          sectionCutEnabled={sectionCutEnabled}
          sectionCutHeight={sectionCutHeight}
          selectedId={selectedId}
          axisLock={axisLock}
          placingBlock={placingBlock}
          onFinishPlacing={() => setPlacingBlock(null)}
          onAxisLockChange={setAxisLock}
          onSelectElement={(id) => {
            setSelectedId(id);
            if (!id) setSelectedFace(null);
          }}
          onSelectFace={(face) => {
            setSelectedFace(face);
            if (face) setDockTab('props');
          }}
          onAddElements={handleAddElements}
          onUpdateElement={handleUpdateElement}
          onPlaceWithWallOpening={handlePlaceWithWallOpening}
          onDeleteElement={handleDeleteElement}
          onAddGuide={handleAddGuide}
          onDeleteGuide={handleDeleteGuide}
          onAddDimension={handleAddDimension}
          onDeleteDimension={handleDeleteDimension}
          onLiveMeasureChange={setLiveMeasure}
          onCameraTelemetry={handleCameraTelemetry}
        />

        {/* Collapsible Left Lateral Panel: 3D Blocks + Layers (Tags) */}
        <WorkspaceSidebar
          open={sidebarOpen}
          activeTab={sidebarTab}
          onTabChange={setSidebarTab}
          onToggle={() => setSidebarOpen((o) => !o)}
          placingBlock={placingBlock}
          defaultRotationDeg={defaultBlockRotDeg}
          onChangeDefaultRotation={(deg) => {
            setDefaultBlockRotDeg(deg);
            setPlacingBlock((p) =>
              p ? { ...p, rotationY: (deg * Math.PI) / 180 } : null
            );
          }}
          onSelectBlockToPlace={(spec) => {
            if (spec?.kind === 'garageGate') {
              setPlacingBlock({ ...spec, gateConfig });
              setDockTab('gate');
            } else {
              setPlacingBlock(spec);
            }
          }}
          onActivateRoofTool={() => {
            setPlacingBlock(null);
            setActiveTool('roof');
            setDockTab('roof');
            notify('Clique dois cantos sobre paredes/laje para gerar telhado');
          }}
          layers={sceneState.layers}
          activeLayerId={sceneState.activeLayerId}
          elements={sceneState.elements}
          selectedId={selectedId}
          onSelectActiveLayer={(layerId) =>
            setSceneState((s) => ({ ...s, activeLayerId: layerId }))
          }
          onToggleLayerVisibility={handleToggleLayerVisibility}
          onShowAllLayers={handleShowAllLayers}
          onAddLayer={handleAddLayer}
          onAssignSelectedToLayer={handleAssignSelectedToLayer}
        />

        {/* Single-line Top-Left Active Tool, Face Area & Axis Inference Status */}
        <div className="pointer-events-none absolute left-4 top-3 z-20 flex h-8 items-center gap-2 rounded-lg border border-slate-200/90 bg-white/95 px-3 text-xs text-slate-700 shadow-sm whitespace-nowrap overflow-hidden max-w-[calc(100vw-32px)] lg:max-w-[calc(100vw-780px)]">
          <span className="font-semibold text-slate-900 shrink-0">
            {cameraMode === 'walk'
              ? 'Caminhar (G)'
              : placingBlock
              ? `Inserir: ${placingBlock.name}`
              : `${activeToolInfo.label} (${activeToolInfo.shortcut})`}
          </span>
          <span aria-hidden="true" className="text-slate-300 shrink-0">
            ·
          </span>
          <span className="text-slate-600 truncate hidden sm:inline">
            {cameraMode === 'walk'
              ? 'WASD ou Setas movem · Arraste para olhar · Shift corre · G volta à Órbita'
              : placingBlock
              ? 'Clique sobre qualquer piso ou parede para encaixar (Q gira)'
              : liveMeasure
              ? liveMeasure.hint
              : activeToolInfo.hint}
          </span>
          {selectedFace && (
            <>
              <span aria-hidden="true" className="text-slate-300 shrink-0">
                ·
              </span>
              <span className="font-mono font-semibold text-sky-800 tabular-nums shrink-0">
                {selectedFace.faceLabel}:{' '}
                {selectedFace.areaM2.toFixed(2).replace('.', ',')} m² · P:{' '}
                {selectedFace.perimeterM.toFixed(2).replace('.', ',')} m
              </span>
            </>
          )}
          {displayAxis !== 'none' && (
            <>
              <span aria-hidden="true" className="text-slate-300 shrink-0">
                ·
              </span>
              <span
                className={`font-semibold shrink-0 ${
                  displayAxis === 'x'
                    ? 'text-red-600'
                    : displayAxis === 'y'
                    ? 'text-blue-600'
                    : 'text-green-600'
                }`}
              >
                Eixo {displayAxis.toUpperCase()}
              </span>
            </>
          )}
        </div>

        {/* Top-Right Camera Mode, Tour Selector, Quick Roof Toggle & View Style */}
        <div className="absolute right-4 top-3 z-20 hidden lg:flex items-center gap-2 rounded-lg border border-slate-300 bg-white/95 px-2.5 py-1 shadow-sm text-xs">
          <div className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => handleToggleCameraMode('orbit')}
              title="Modo Órbita CAD (Tecla G alterna)"
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                cameraMode === 'orbit'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Orbit className="h-3 w-3" />
              <span>Órbita</span>
            </button>
            <button
              type="button"
              onClick={() => handleToggleCameraMode('walk')}
              title="Modo Caminhar em 1ª Pessoa (Tecla G · WASD + Mouse)"
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                cameraMode === 'walk'
                  ? 'bg-sky-700 text-white shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Footprints className="h-3 w-3" />
              <span>Caminhar</span>
            </button>
          </div>

          <select
            aria-label="Pontos de Visita / Ambientes"
            value={activeTourId ?? ''}
            onChange={(e) => {
              const val = e.target.value as TourViewpointId;
              if (val) handleSelectTourViewpoint(val);
            }}
            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 focus:outline-none"
          >
            <option value="" disabled>
              Câmeras / Ambientes...
            </option>
            {DEFAULT_TOUR_VIEWPOINTS.map((vp) => (
              <option key={vp.id} value={vp.id}>
                {vp.label}
              </option>
            ))}
          </select>

          <span aria-hidden="true" className="text-slate-300">
            |
          </span>

          {activeGateTarget && (
            <button
              type="button"
              onClick={() => handleToggleGarageGate(activeGateTarget.id)}
              title="Abrir ou fechar o portão da garagem com animação"
              className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                activeGateTarget.isOpen
                  ? 'bg-emerald-50 text-emerald-900 border border-emerald-300 hover:bg-emerald-100'
                  : 'bg-sky-50 text-sky-900 border border-sky-300 hover:bg-sky-100'
              }`}
            >
              <Warehouse className="h-3.5 w-3.5" />
              <span>
                {activeGateTarget.isOpen ? 'Fechar Portão' : 'Abrir Portão'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleToggleLayerVisibility('telhado')}
            title="Alternar visibilidade do Telhado para inspecionar o interior"
            className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              roofLayerVisible
                ? 'bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100'
                : 'bg-slate-100 text-slate-600 border border-slate-200 hover:text-slate-900'
            }`}
          >
            {roofLayerVisible ? (
              <Eye className="h-3.5 w-3.5 text-amber-700" />
            ) : (
              <EyeOff className="h-3.5 w-3.5 text-slate-500" />
            )}
            <span>{roofLayerVisible ? 'Ocultar Telhado' : 'Mostrar Telhado'}</span>
          </button>

          <div className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5">
            {(
              [
                ['perspective', 'Perspectiva'],
                ['orthographic', 'Ortográfica'],
              ] as Array<[ProjectionMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  if (mode === 'orthographic' && cameraMode === 'walk') {
                    setCameraMode('orbit');
                  }
                  setSceneState((s) => ({ ...s, projectionMode: mode }));
                }}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  sceneState.projectionMode === mode
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            aria-label="Estilo de visualização"
            value={sceneState.viewStyle}
            onChange={(e) =>
              setSceneState((s) => ({
                ...s,
                viewStyle: e.target.value as ViewStyle,
              }))
            }
            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 focus:outline-none"
          >
            <option value="textured">Sombreado c/ Texturas</option>
            <option value="shaded">Sombreado Simples</option>
            <option value="hiddenLine">Arestas Ocultas</option>
            <option value="xray">Raio-X</option>
          </select>
        </div>

        {/* Discreet Navigation & Room Telemetry HUD (Top-Right below controls) */}
        <div className="absolute right-4 top-12 z-20 flex items-center gap-2 rounded-lg border border-slate-200/90 bg-white/95 px-2.5 py-1 text-[11px] text-slate-700 shadow-sm">
          <Compass className="h-3.5 w-3.5 text-sky-700 shrink-0" />
          <span className="font-semibold text-slate-900">
            {cameraTelemetry.mode === 'walk' ? 'Caminhar' : 'Órbita'}
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="font-mono tabular-nums text-slate-800">
            Alt: {cameraTelemetry.heightM.toFixed(2).replace('.', ',')} m
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="font-medium text-sky-900 truncate max-w-[170px]">
            {cameraTelemetry.roomName}
          </span>
          {sectionCutEnabled && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="font-mono font-semibold text-amber-800 tabular-nums">
                Corte {sectionCutHeight.toFixed(2).replace('.', ',')}m
              </span>
            </>
          )}
          {cameraMode === 'walk' && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                |
              </span>
              {cameraTelemetry.pointerLocked ? (
                <button
                  type="button"
                  onClick={() => viewportRef.current?.exitWalkPointerLock()}
                  className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 hover:bg-amber-200"
                >
                  Mouse Travado (ESC sai)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => viewportRef.current?.requestWalkPointerLock()}
                  title="Travar cursor do mouse estilo primeira pessoa (ESC libera)"
                  className="inline-flex items-center gap-1 rounded border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-900 hover:bg-sky-100"
                >
                  <Crosshair className="h-3 w-3" />
                  Mouse Livre (FPS)
                </button>
              )}
            </>
          )}
        </div>

        {!isOnline && (
          <div className="absolute left-4 bottom-24 z-20 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 shadow-sm">
            <WifiOff className="h-3.5 w-3.5" />
            Modo Offline — Modelos salvos localmente
          </div>
        )}

        {toastMsg && (
          <div className="pointer-events-none absolute right-4 top-14 z-30 rounded-lg border border-slate-300 bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-md">
            {toastMsg}
          </div>
        )}

        {/* Bottom-Right SketchUp VCB (Caixa de Medidas) */}
        <form
          onSubmit={handleVcbSubmit}
          className="absolute right-4 bottom-4 z-20 flex items-center gap-2 rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 shadow-sm"
        >
          <label
            htmlFor="vcb-input"
            className="text-xs font-medium text-slate-600 whitespace-nowrap"
          >
            Medidas
          </label>
          <input
            id="vcb-input"
            type="text"
            value={vcbValue}
            onChange={(e) => setVcbValue(e.target.value)}
            placeholder={liveMeasure?.label ?? 'ex: 3.50, 4.20'}
            className="w-32 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 tabular-nums focus:border-sky-600 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 transition-colors"
          >
            OK
          </button>
        </form>

        {/* Unified Collapsible Bottom CAD Dock */}
        <div
          style={{ maxWidth: 'min(1060px, 95vw)' }}
          className={`absolute bottom-4 left-1/2 z-20 -translate-x-1/2 transition-transform duration-200 ${
            dockCollapsed ? 'translate-y-[calc(100%+16px)]' : 'translate-y-0'
          }`}
        >
          <div className="flex justify-center mb-1.5">
            <button
              type="button"
              onClick={() => setDockCollapsed((c) => !c)}
              className={`inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-slate-300 bg-white/95 px-3 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 shadow-sm transition-transform ${
                dockCollapsed ? '-translate-y-9 rounded-b-lg border-b' : ''
              }`}
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  Mostrar Ferramentas
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  Ocultar Barra
                </>
              )}
            </button>
          </div>

          <div className="rounded-xl border border-slate-300 bg-white/95 shadow-lg">
            {/* Primary CAD Tool Strip */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 overflow-x-auto">
              <div className="flex items-center gap-1">
                {TOOL_ITEMS.map((tool) => {
                  const Icon = tool.icon;
                  const active = !placingBlock && activeTool === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => {
                        setPlacingBlock(null);
                        setActiveTool(tool.id);
                      }}
                      title={`${tool.label} (${tool.shortcut})`}
                      className={`flex h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-sky-700 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="hidden 2xl:inline">{tool.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1 border-l border-slate-200 pl-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setDockTab('tools')}
                  className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    dockTab === 'tools'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Precisão
                </button>
                <button
                  type="button"
                  onClick={() => setDockTab('roof')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    dockTab === 'roof'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Home className="h-3.5 w-3.5" />
                  Telhado
                </button>
                <button
                  type="button"
                  onClick={() => setDockTab('gate')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    dockTab === 'gate'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Warehouse className="h-3.5 w-3.5" />
                  Portão
                </button>
                <button
                  type="button"
                  onClick={() => setDockTab('materials')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    dockTab === 'materials'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Palette className="h-3.5 w-3.5" />
                  Materiais
                </button>
                <button
                  type="button"
                  onClick={() => setDockTab('props')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    dockTab === 'props'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Propriedades
                </button>
                <button
                  type="button"
                  onClick={() => setDockTab('camera')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    dockTab === 'camera'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" />
                  Câmera & Tour
                </button>
              </div>
            </div>

            {/* Contextual Tab Content */}
            <div className="px-3.5 py-2.5 text-xs">
              {dockTab === 'tools' && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-600 font-medium">Grade:</span>
                      <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5">
                        {[0.1, 0.25, 0.5, 1.0].map((step) => (
                          <button
                            key={step}
                            type="button"
                            onClick={() =>
                              setSceneState((s) => ({ ...s, snapStep: step }))
                            }
                            className={`rounded-md px-2 py-1 font-mono text-xs tabular-nums transition-colors ${
                              sceneState.snapStep === step
                                ? 'bg-white text-slate-900 shadow-sm font-semibold'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {step.toFixed(2).replace('.', ',')}m
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-600 font-medium">
                        Eixos:
                      </span>
                      <div className="flex items-center gap-1">
                        {(
                          [
                            ['x', 'X (→)', 'text-red-700 border-red-300 bg-red-50'],
                            ['y', 'Y (↑)', 'text-blue-700 border-blue-300 bg-blue-50'],
                            ['z', 'Z (←)', 'text-green-700 border-green-300 bg-green-50'],
                          ] as Array<[AxisLock, string, string]>
                        ).map(([ax, label, activeCls]) => (
                          <button
                            key={ax}
                            type="button"
                            onClick={() =>
                              setAxisLock((cur) => (cur === ax ? 'none' : ax))
                            }
                            className={`rounded border px-2 py-1 text-xs font-medium transition-colors ${
                              axisLock === ax
                                ? activeCls
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-3 text-[11px] text-slate-500">
                      <span>Verde: Extremidade</span>
                      <span>Ciano: Médio</span>
                      <span>Vermelho: Interseção</span>
                    </div>

                    {isInstallable && (
                      <button
                        type="button"
                        onClick={install}
                        className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1 text-xs font-semibold text-white hover:bg-sky-800"
                      >
                        <MonitorDown className="h-3.5 w-3.5" />
                        Instalar App
                      </button>
                    )}
                  </div>
                </div>
              )}

              {dockTab === 'roof' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
                      {ROOF_TYPE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleUpdateRoofSettings({ roofType: opt.id })}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                            activeRoofForUi.roofType === opt.id
                              ? 'bg-white text-slate-900 shadow-sm font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {selectedElement?.kind === 'box' && (
                        <button
                          type="button"
                          onClick={handleGenerateRoofOnSelected}
                          className="rounded-md bg-sky-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-800 transition-colors whitespace-nowrap"
                        >
                          Gerar Telhado na Seleção
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPlacingBlock(null);
                          setActiveTool('roof');
                          notify('Clique dois cantos para desenhar telhado no contorno');
                        }}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          activeTool === 'roof'
                            ? 'border-sky-700 bg-sky-50 text-sky-900 font-semibold'
                            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        Desenhar Contorno (K)
                      </button>
                      <button
                        type="button"
                        onClick={handleRebuildHouseRoofs}
                        className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        Aplicar na Casa
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-[11px]">
                    <label className="flex items-center gap-1.5 text-slate-700">
                      <span className="font-medium">Inclinação:</span>
                      <input
                        type="range"
                        min="10"
                        max="45"
                        step="1"
                        value={activeRoofForUi.slopePercent}
                        onChange={(e) =>
                          handleUpdateRoofSettings({
                            slopePercent: Number(e.target.value),
                          })
                        }
                        className="w-20 accent-sky-700"
                      />
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {activeRoofForUi.slopePercent}% (
                        {slopePercentToDegrees(activeRoofForUi.slopePercent)
                          .toFixed(1)
                          .replace('.', ',')}
                        °)
                      </span>
                    </label>

                    <label className="flex items-center gap-1.5 text-slate-700">
                      <span className="font-medium">Beiral:</span>
                      <input
                        type="range"
                        min="0"
                        max="1.2"
                        step="0.05"
                        value={activeRoofForUi.eaveOverhang}
                        onChange={(e) =>
                          handleUpdateRoofSettings({
                            eaveOverhang: Number(e.target.value),
                          })
                        }
                        className="w-20 accent-sky-700"
                      />
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {activeRoofForUi.eaveOverhang.toFixed(2).replace('.', ',')}m
                      </span>
                    </label>

                    <label className="flex items-center gap-1.5 text-slate-700">
                      <span className="font-medium">Espessura:</span>
                      <input
                        type="range"
                        min="0.1"
                        max="0.3"
                        step="0.02"
                        value={activeRoofForUi.thickness}
                        onChange={(e) =>
                          handleUpdateRoofSettings({
                            thickness: Number(e.target.value),
                          })
                        }
                        className="w-16 accent-sky-700"
                      />
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {activeRoofForUi.thickness.toFixed(2).replace('.', ',')}m
                      </span>
                    </label>

                    <label className="flex items-center gap-1.5 text-slate-700">
                      <span className="font-medium">Material:</span>
                      <select
                        value={activeRoofForUi.materialId}
                        onChange={(e) =>
                          handleUpdateRoofSettings({
                            materialId: e.target.value as MaterialId,
                          })
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800"
                      >
                        {ROOF_MATERIAL_OPTIONS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="inline-flex items-center gap-1 text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeRoofForUi.includeStructure}
                        onChange={(e) =>
                          handleUpdateRoofSettings({
                            includeStructure: e.target.checked,
                          })
                        }
                        className="accent-sky-700"
                      />
                      <span>Ripamento</span>
                    </label>
                  </div>
                </div>
              )}

              {dockTab === 'gate' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-0.5">
                      {(Object.keys(GATE_TYPE_LABELS) as GarageGateType[]).map(
                        (gt) => (
                          <button
                            key={gt}
                            type="button"
                            onClick={() =>
                              handleUpdateGateSettings({ gateType: gt })
                            }
                            className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                              activeGateForUi.gateType === gt
                                ? 'bg-white text-slate-900 shadow-sm font-semibold'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {GATE_TYPE_LABELS[gt]}
                          </button>
                        )
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {activeGateTarget && (
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleGarageGate(activeGateTarget.id)
                          }
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            activeGateTarget.isOpen
                              ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                              : 'bg-sky-700 text-white hover:bg-sky-800'
                          }`}
                        >
                          <Warehouse className="h-3.5 w-3.5" />
                          {activeGateTarget.isOpen
                            ? 'Fechar Portão'
                            : 'Abrir Portão'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPlacingBlock({
                            kind: 'garageGate',
                            name: 'Portão de Garagem',
                            defaultMaterial: 'steel',
                            rotationY: (defaultBlockRotDeg * Math.PI) / 180,
                            gateConfig: activeGateForUi,
                          });
                          notify(
                            'Clique em qualquer parede ou piso para inserir novo portão'
                          );
                        }}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          placingBlock?.kind === 'garageGate'
                            ? 'border-sky-700 bg-sky-50 text-sky-900'
                            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        Inserir Novo Portão
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    <label className="flex items-center gap-1.5 text-slate-700">
                      <span className="font-medium">Estilo:</span>
                      <select
                        value={activeGateForUi.gateStyle}
                        onChange={(e) =>
                          handleUpdateGateSettings({
                            gateStyle: e.target.value as GarageGateStyle,
                          })
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800"
                      >
                        {(
                          Object.keys(GATE_STYLE_LABELS) as GarageGateStyle[]
                        ).map((st) => (
                          <option key={st} value={st}>
                            {GATE_STYLE_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex items-center gap-1.5 text-slate-700">
                      <span className="font-medium">Cor / Material:</span>
                      <select
                        value={activeGateForUi.gateColor}
                        onChange={(e) =>
                          handleUpdateGateSettings({
                            gateColor: e.target.value as GarageGateColorId,
                          })
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800"
                      >
                        {(
                          Object.keys(GATE_COLOR_LABELS) as GarageGateColorId[]
                        ).map((c) => (
                          <option key={c} value={c}>
                            {GATE_COLOR_LABELS[c]}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="flex items-center gap-1 font-mono tabular-nums">
                      <label className="text-slate-600">L:</label>
                      <input
                        type="number"
                        step="0.1"
                        min="1.5"
                        max="8.0"
                        value={Number(activeGateForUi.width.toFixed(2))}
                        onChange={(e) =>
                          handleUpdateGateSettings({
                            width: Math.max(
                              1.5,
                              parseFloat(e.target.value) || 4.6
                            ),
                          })
                        }
                        className="w-14 rounded border border-slate-200 px-1.5 py-0.5 text-[11px]"
                      />
                      <label className="text-slate-600">A:</label>
                      <input
                        type="number"
                        step="0.05"
                        min="1.8"
                        max="4.0"
                        value={Number(activeGateForUi.height.toFixed(2))}
                        onChange={(e) =>
                          handleUpdateGateSettings({
                            height: Math.max(
                              1.8,
                              parseFloat(e.target.value) || 2.2
                            ),
                          })
                        }
                        className="w-14 rounded border border-slate-200 px-1.5 py-0.5 text-[11px]"
                      />
                      <label className="text-slate-600">P:</label>
                      <input
                        type="number"
                        step="0.02"
                        min="0.08"
                        max="0.35"
                        value={Number(activeGateForUi.depth.toFixed(2))}
                        onChange={(e) =>
                          handleUpdateGateSettings({
                            depth: Math.max(
                              0.08,
                              parseFloat(e.target.value) || 0.14
                            ),
                          })
                        }
                        className="w-14 rounded border border-slate-200 px-1.5 py-0.5 text-[11px]"
                      />
                    </div>

                    {(activeGateForUi.gateType === 'pivoting1' ||
                      activeGateForUi.gateType === 'pivoting2') && (
                      <label className="inline-flex items-center gap-1 text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(activeGateForUi.openOutward)}
                          onChange={(e) =>
                            handleUpdateGateSettings({
                              openOutward: e.target.checked,
                            })
                          }
                          className="accent-sky-700"
                        />
                        <span>Abrir p/ fora</span>
                      </label>
                    )}
                  </div>
                </div>
              )}

              {dockTab === 'materials' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 overflow-x-auto">
                      {(
                        [
                          'Todos',
                          'Alvenaria',
                          'Acabamento',
                          'Estrutura',
                          'Esquadria',
                          'Cobertura',
                          'Terreno',
                        ] as MaterialFilter[]
                      ).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setMaterialFilter(cat)}
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                            materialFilter === cat
                              ? 'bg-white text-slate-900 shadow-sm font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                    <span className="hidden sm:inline text-[11px] text-slate-500 whitespace-nowrap">
                      {selectedId
                        ? 'Clique em um material para aplicar no selecionado'
                        : 'Escolha o material e clique na superfície 3D'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                    {filteredMaterials.map((mat) => {
                      const active = activeMaterial === mat.id;
                      return (
                        <button
                          key={mat.id}
                          type="button"
                          onClick={() => {
                            setActiveMaterial(mat.id);
                            if (selectedId) {
                              handleUpdateElement(
                                selectedId,
                                { materialId: mat.id },
                                true
                              );
                              notify(`Material "${mat.name}" aplicado`);
                            } else {
                              setActiveTool('paint');
                            }
                          }}
                          className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors shrink-0 ${
                            active
                              ? 'border-sky-700 bg-sky-50 text-sky-900 font-semibold'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            style={{
                              background: mat.patternStyle,
                              backgroundSize:
                                mat.id === 'ceramic' ? '8px 8px' : 'auto',
                            }}
                            className="h-5 w-5 rounded border border-slate-300 shrink-0"
                          />
                          <span className="whitespace-nowrap">{mat.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {dockTab === 'props' && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {selectedElement ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <input
                          type="text"
                          value={selectedElement.name}
                          onChange={(e) =>
                            handleUpdateElement(
                              selectedElement.id,
                              { name: e.target.value },
                              true
                            )
                          }
                          aria-label="Nome do elemento"
                          className="w-32 rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-900"
                        />

                        <label className="flex items-center gap-1 text-slate-600">
                          <span>Camada:</span>
                          <select
                            aria-label="Camada do objeto"
                            value={inferElementLayerId(selectedElement)}
                            onChange={(e) =>
                              handleUpdateElement(
                                selectedElement.id,
                                { layerId: e.target.value },
                                true
                              )
                            }
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                          >
                            {sceneState.layers.map((layer) => (
                              <option key={layer.id} value={layer.id}>
                                {layer.name}
                              </option>
                            ))}
                          </select>
                        </label>

                        {(selectedElement.kind === 'box' ||
                          selectedElement.kind === 'gableRoof' ||
                          selectedElement.kind === 'garageGate') && (
                          <div className="flex items-center gap-1 font-mono tabular-nums">
                            <label className="text-slate-500">L:</label>
                            <input
                              type="number"
                              step="0.1"
                              min="0.1"
                              value={Number(selectedElement.size[0].toFixed(2))}
                              onChange={(e) => {
                                const v = Math.max(
                                  0.1,
                                  parseFloat(e.target.value) || 0.1
                                );
                                handleUpdateElement(
                                  selectedElement.id,
                                  {
                                    size: [
                                      v,
                                      selectedElement.size[1],
                                      selectedElement.size[2],
                                    ],
                                  },
                                  true
                                );
                              }}
                              className="w-14 rounded border border-slate-200 px-1.5 py-1 text-xs"
                            />
                            <label className="text-slate-500">A:</label>
                            <input
                              type="number"
                              step="0.1"
                              min="0.1"
                              value={Number(selectedElement.size[1].toFixed(2))}
                              onChange={(e) => {
                                const v = Math.max(
                                  0.1,
                                  parseFloat(e.target.value) || 0.1
                                );
                                handleUpdateElement(
                                  selectedElement.id,
                                  {
                                    size: [
                                      selectedElement.size[0],
                                      v,
                                      selectedElement.size[2],
                                    ],
                                  },
                                  true
                                );
                              }}
                              className="w-14 rounded border border-slate-200 px-1.5 py-1 text-xs"
                            />
                            <label className="text-slate-500">P:</label>
                            <input
                              type="number"
                              step="0.1"
                              min="0.1"
                              value={Number(selectedElement.size[2].toFixed(2))}
                              onChange={(e) => {
                                const v = Math.max(
                                  0.1,
                                  parseFloat(e.target.value) || 0.1
                                );
                                handleUpdateElement(
                                  selectedElement.id,
                                  {
                                    size: [
                                      selectedElement.size[0],
                                      selectedElement.size[1],
                                      v,
                                    ],
                                  },
                                  true
                                );
                              }}
                              className="w-14 rounded border border-slate-200 px-1.5 py-1 text-xs"
                            />
                          </div>
                        )}

                        {selectedElement.kind === 'cylinder' && (
                          <div className="flex items-center gap-1 font-mono tabular-nums">
                            <label className="text-slate-500">R:</label>
                            <input
                              type="number"
                              step="0.1"
                              min="0.1"
                              value={Number(selectedElement.radius.toFixed(2))}
                              onChange={(e) =>
                                handleUpdateElement(
                                  selectedElement.id,
                                  {
                                    radius: Math.max(
                                      0.1,
                                      parseFloat(e.target.value) || 0.1
                                    ),
                                  },
                                  true
                                )
                              }
                              className="w-14 rounded border border-slate-200 px-1.5 py-1 text-xs"
                            />
                            <label className="text-slate-500">H:</label>
                            <input
                              type="number"
                              step="0.1"
                              min="0.1"
                              value={Number(selectedElement.height.toFixed(2))}
                              onChange={(e) =>
                                handleUpdateElement(
                                  selectedElement.id,
                                  {
                                    height: Math.max(
                                      0.1,
                                      parseFloat(e.target.value) || 0.1
                                    ),
                                  },
                                  true
                                )
                              }
                              className="w-14 rounded border border-slate-200 px-1.5 py-1 text-xs"
                            />
                          </div>
                        )}

                        {selectedFace && (
                          <div className="flex items-center gap-2 rounded bg-sky-50 border border-sky-200 px-2.5 py-1 font-mono text-[11px] text-sky-900 tabular-nums">
                            <span>{selectedFace.faceLabel}</span>
                            <span>·</span>
                            <strong>
                              {selectedFace.areaM2.toFixed(2).replace('.', ',')} m²
                            </strong>
                            <span>·</span>
                            <span>
                              Perím:{' '}
                              {selectedFace.perimeterM
                                .toFixed(2)
                                .replace('.', ',')}{' '}
                              m
                            </span>
                          </div>
                        )}

                        {(isSelectedWall || selectedElement.kind === 'box') && (
                          <div className="flex items-center gap-1">
                            {isSelectedWall && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleQuickCutOpeningOnWall('door')}
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
                                >
                                  <DoorOpen className="h-3.5 w-3.5 text-sky-700" />
                                  + Vão Porta
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleQuickCutOpeningOnWall('window')
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
                                >
                                  <Grid2x2 className="h-3.5 w-3.5 text-sky-700" />
                                  + Vão Janela
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={handleGenerateRoofOnSelected}
                              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                            >
                              <Home className="h-3.5 w-3.5 text-amber-700" />
                              Gerar Telhado
                            </button>
                          </div>
                        )}

                        {selectedElement.kind === 'roof' && (
                          <button
                            type="button"
                            onClick={() => setDockTab('roof')}
                            className="inline-flex items-center gap-1 rounded border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-900 hover:bg-sky-100"
                          >
                            <Home className="h-3.5 w-3.5 text-sky-700" />
                            Editar Tipo / Beiral / Inclinação
                          </button>
                        )}

                        {selectedElement.kind === 'garageGate' && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleGarageGate(selectedElement.id)
                              }
                              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                                selectedElement.isOpen
                                  ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                                  : 'bg-sky-700 text-white hover:bg-sky-800'
                              }`}
                            >
                              <Warehouse className="h-3.5 w-3.5" />
                              {selectedElement.isOpen ? 'Fechar' : 'Abrir'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDockTab('gate')}
                              className="inline-flex items-center gap-1 rounded border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-900 hover:bg-sky-100"
                            >
                              Editar Tipo & Estilo
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleDuplicateSelected}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Duplicar
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDeleteElement(selectedElement.id)
                          }
                          className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remover
                        </button>
                      </div>
                    </>
                  ) : (
                    <span className="text-slate-500">
                      Clique em qualquer face do modelo 3D para medir Área (m²),
                      alterar a Camada (Tag), abrir vãos ou ajustar dimensões.
                    </span>
                  )}
                </div>
              )}

              {dockTab === 'camera' && (
                <div className="space-y-2">
                  {/* Row 1: Tour de Ambientes (Câmeras Pré-Definidas) */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap shrink-0">
                      Ambientes:
                    </span>
                    {DEFAULT_TOUR_VIEWPOINTS.map((vp) => (
                      <button
                        key={vp.id}
                        type="button"
                        onClick={() => handleSelectTourViewpoint(vp.id)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                          activeTourId === vp.id
                            ? 'border-sky-700 bg-sky-700 text-white shadow-sm'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {vp.shortLabel}
                      </button>
                    ))}
                  </div>

                  {/* Row 2: Modo Caminhar, Auto-Ocultar Telhado & Corte Horizontal (Section Cut) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5">
                        <button
                          type="button"
                          onClick={() => handleToggleCameraMode('orbit')}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                            cameraMode === 'orbit'
                              ? 'bg-white text-slate-900 shadow-sm font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Orbit className="h-3 w-3" />
                          Órbita CAD
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleCameraMode('walk')}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                            cameraMode === 'walk'
                              ? 'bg-sky-700 text-white shadow-sm font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Footprints className="h-3 w-3" />
                          Caminhar (1ª Pessoa)
                        </button>
                      </div>

                      {cameraMode === 'walk' && (
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <span className="text-slate-600 font-medium">Passo:</span>
                          <button
                            type="button"
                            onClick={() => setWalkSpeed(2.4)}
                            className={`rounded border px-2 py-0.5 font-medium ${
                              walkSpeed <= 2.5
                                ? 'border-sky-700 bg-sky-50 text-sky-900 font-semibold'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            Normal
                          </button>
                          <button
                            type="button"
                            onClick={() => setWalkSpeed(4.2)}
                            className={`rounded border px-2 py-0.5 font-medium ${
                              walkSpeed > 2.5
                                ? 'border-sky-700 bg-sky-50 text-sky-900 font-semibold'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            Rápido
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              cameraTelemetry.pointerLocked
                                ? viewportRef.current?.exitWalkPointerLock()
                                : viewportRef.current?.requestWalkPointerLock()
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-800 hover:bg-slate-50"
                          >
                            <Crosshair className="h-3 w-3 text-sky-700" />
                            {cameraTelemetry.pointerLocked
                              ? 'Sair Mouse Livre (ESC)'
                              : 'Mouse Livre (FPS)'}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setAutoHideRoofOnEnter((prev) => {
                            const next = !prev;
                            notify(
                              next
                                ? 'Auto-Ocultar Telhado ativado ao entrar na casa'
                                : 'Auto-Ocultar Telhado desativado'
                            );
                            return next;
                          })
                        }
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors ${
                          autoHideRoofOnEnter
                            ? 'border-amber-300 bg-amber-50 text-amber-900 font-semibold'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Layers className="h-3.5 w-3.5 text-amber-700" />
                        Auto-Ocultar Telhado ao Entrar
                      </button>

                      <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5">
                        <label className="inline-flex items-center gap-1 font-medium text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={sectionCutEnabled}
                            onChange={(e) => setSectionCutEnabled(e.target.checked)}
                            className="accent-sky-700"
                          />
                          <Scissors className="h-3.5 w-3.5 text-sky-700" />
                          <span>Corte / Altura</span>
                        </label>
                        <input
                          type="range"
                          min="0.5"
                          max="4.5"
                          step="0.05"
                          value={sectionCutHeight}
                          disabled={!sectionCutEnabled}
                          onChange={(e) => setSectionCutHeight(Number(e.target.value))}
                          className="w-20 accent-sky-700 disabled:opacity-40"
                        />
                        <span className="font-mono tabular-nums font-semibold text-slate-900 w-11 text-right">
                          {sectionCutHeight.toFixed(2).replace('.', ',')}m
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Row 3: Vistas CAD, Projeção, Sol & Exportação PNG */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          ['iso', 'Isométrica'],
                          ['top', 'Planta Topo'],
                          ['front', 'Frontal'],
                          ['right', 'Lateral'],
                          ['fit', 'Enquadrar'],
                        ] as Array<[CameraPreset, string]>
                      ).map(([preset, label]) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            if (cameraMode === 'walk') setCameraMode('orbit');
                            viewportRef.current?.setCameraPreset(preset);
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                        >
                          {label}
                        </button>
                      ))}

                      <button
                        type="button"
                        onClick={() => {
                          if (
                            sceneState.projectionMode === 'perspective' &&
                            cameraMode === 'walk'
                          ) {
                            setCameraMode('orbit');
                          }
                          setSceneState((s) => ({
                            ...s,
                            projectionMode:
                              s.projectionMode === 'perspective'
                                ? 'orthographic'
                                : 'perspective',
                          }));
                        }}
                        className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                          sceneState.projectionMode === 'orthographic'
                            ? 'border-sky-700 bg-sky-50 text-sky-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {sceneState.projectionMode === 'orthographic'
                          ? 'Ortográfica (V)'
                          : 'Perspectiva (V)'}
                      </button>

                      <select
                        aria-label="Estilo de exibição"
                        value={sceneState.viewStyle}
                        onChange={(e) =>
                          setSceneState((s) => ({
                            ...s,
                            viewStyle: e.target.value as ViewStyle,
                          }))
                        }
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-800"
                      >
                        <option value="textured">Sombreado c/ Texturas</option>
                        <option value="shaded">Sombreado Simples</option>
                        <option value="hiddenLine">Arestas Ocultas</option>
                        <option value="xray">Raio-X</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px]">
                      <label className="flex items-center gap-1.5 text-slate-700">
                        <Sun className="h-3.5 w-3.5 text-amber-600" />
                        <span className="font-mono tabular-nums font-semibold">
                          {formatSolarHour(sceneState.sunHour)}
                        </span>
                        <input
                          type="range"
                          min="6"
                          max="18.5"
                          step="0.25"
                          value={sceneState.sunHour}
                          onChange={(e) => {
                            const hour = Number(e.target.value);
                            const { azimuth, elevation } = sunHourToAngles(hour);
                            setSceneState((s) => ({
                              ...s,
                              sunHour: hour,
                              sunAzimuth: azimuth,
                              sunElevation: elevation,
                            }));
                          }}
                          className="w-20 accent-sky-700"
                        />
                      </label>

                      <label className="inline-flex items-center gap-1 text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sceneState.showShadows}
                          onChange={(e) =>
                            setSceneState((s) => ({
                              ...s,
                              showShadows: e.target.checked,
                            }))
                          }
                          className="accent-sky-700"
                        />
                        Sombras
                      </label>
                      <label className="inline-flex items-center gap-1 text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sceneState.showScaleFigure}
                          onChange={(e) =>
                            setSceneState((s) => ({
                              ...s,
                              showScaleFigure: e.target.checked,
                            }))
                          }
                          className="accent-sky-700"
                        />
                        Escala
                      </label>

                      <button
                        type="button"
                        onClick={() => {
                          viewportRef.current?.exportPNG();
                          notify('Captura limpa .PNG salva');
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
                      >
                        <Camera className="h-3.5 w-3.5 text-sky-700" />
                        Captura .PNG
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <DownloadPCModal
        open={showDownloadModal}
        projectName={sceneState.projectName}
        onClose={() => setShowDownloadModal(false)}
        onExportOBJ={() => {
          viewportRef.current?.exportOBJ();
          notify('Modelo .OBJ exportado');
        }}
        onExportGLTF={() => {
          viewportRef.current?.exportGLTF();
          notify('Cena .GLTF exportada');
        }}
        onExportProject={() => {
          exportProjectFile(sceneState);
          notify('Projeto .JSON salvo no PC');
        }}
        onExportPNG={() => {
          viewportRef.current?.exportPNG();
          notify('Captura limpa .PNG exportada');
        }}
      />
    </div>
  );
}
