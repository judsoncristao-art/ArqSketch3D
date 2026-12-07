export type ToolType =
  | 'select'
  | 'line'
  | 'rect'
  | 'circle'
  | 'pushpull'
  | 'offset'
  | 'move'
  | 'rotate'
  | 'tape'
  | 'dimension'
  | 'paint'
  | 'erase'
  | 'orbit'
  | 'pan'
  | 'roof';

export type AxisLock = 'none' | 'x' | 'y' | 'z';

export type SnapKind = 'none' | 'grid' | 'endpoint' | 'midpoint' | 'intersection';

export type ViewStyle = 'textured' | 'shaded' | 'hiddenLine' | 'xray';

export type ProjectionMode = 'perspective' | 'orthographic';

export type MaterialId =
  | 'plaster'
  | 'concrete'
  | 'brick'
  | 'wood'
  | 'ceramic'
  | 'coolTile'
  | 'glass'
  | 'steel'
  | 'travertine'
  | 'roofTile'
  | 'fiberCement'
  | 'metalRoof'
  | 'grass'
  | 'asphalt'
  | 'slate';

export type PrefabKind =
  | 'door'
  | 'doubleDoor'
  | 'window'
  | 'bed'
  | 'sofa'
  | 'table'
  | 'sink'
  | 'toilet'
  | 'barstool'
  | 'stove'
  | 'fridge'
  | 'showerBox'
  | 'laundryTub'
  | 'washer'
  | 'shrub'
  | 'curvedGarden'
  | 'stairs'
  | 'column'
  | 'tree'
  | 'pergola';

export interface LayerTag {
  id: string;
  name: string;
  color: string;
  visible: boolean;
}

export interface WallOpening {
  id: string;
  offsetAlong: number; // offset from wall center along its main horizontal axis
  bottomY: number; // height from bottom of wall
  width: number;
  height: number;
}

export interface BaseCadElement {
  id: string;
  name: string;
  position: [number, number, number];
  rotationY: number;
  materialId: MaterialId;
  layerId?: string;
}

export interface BoxCadElement extends BaseCadElement {
  kind: 'box';
  size: [number, number, number]; // [width X, height Y, depth Z]
  openings?: WallOpening[];
}

export interface CylinderCadElement extends BaseCadElement {
  kind: 'cylinder';
  radius: number;
  height: number;
  segments: number;
}

export type RoofType = 'single' | 'gable' | 'hip' | 'flat';

export interface RoofConfig {
  roofType: RoofType;
  slopePercent: number;
  eaveOverhang: number;
  thickness: number;
  materialId: MaterialId;
  includeStructure: boolean;
  ridgeAxis?: 'x' | 'z';
}

export interface GableRoofCadElement extends BaseCadElement {
  kind: 'gableRoof';
  size: [number, number, number]; // [width X, height Y, depth Z]
}

export interface RoofCadElement extends BaseCadElement {
  kind: 'roof';
  size: [number, number, number]; // [footprint width X, wall/base reference height, footprint depth Z]
  roofType: RoofType;
  slopePercent: number;
  eaveOverhang: number;
  thickness: number;
  includeStructure: boolean;
  ridgeAxis?: 'x' | 'z';
  houseSection?: 'main' | 'sala' | 'suite' | 'garage';
}

export type GarageGateType =
  | 'tilting'
  | 'sliding'
  | 'pivoting1'
  | 'pivoting2'
  | 'rolling';

export type GarageGateStyle =
  | 'slattedMetal'
  | 'solidPanel'
  | 'woodSlats'
  | 'mixedGlass';

export type GarageGateColorId = 'graphite' | 'black' | 'white' | 'wood';

export interface GarageGateConfig {
  gateType: GarageGateType;
  gateStyle: GarageGateStyle;
  gateColor: GarageGateColorId;
  width: number;
  height: number;
  depth: number;
  openOutward?: boolean;
}

export interface GarageGateCadElement extends BaseCadElement {
  kind: 'garageGate';
  size: [number, number, number]; // [width X, height Y, depth Z]
  gateType: GarageGateType;
  gateStyle: GarageGateStyle;
  gateColor: GarageGateColorId;
  isOpen: boolean;
  openOutward?: boolean;
}

export interface PrefabCadElement extends BaseCadElement {
  kind: 'prefab';
  prefabKind: PrefabKind;
  scale: number;
  dimensions?: [number, number, number];
}

export type CadElement =
  | BoxCadElement
  | CylinderCadElement
  | GableRoofCadElement
  | RoofCadElement
  | GarageGateCadElement
  | PrefabCadElement;

export interface GuideLine {
  id: string;
  start: [number, number, number];
  end: [number, number, number];
}

export interface FixedDimension {
  id: string;
  start: [number, number, number];
  end: [number, number, number];
}

export interface SelectedFaceInfo {
  elementId: string;
  faceLabel: string;
  areaM2: number;
  perimeterM: number;
  dimensionsText: string;
  canCutOpening: boolean;
}

export interface CadSceneState {
  projectName: string;
  elements: CadElement[];
  layers: LayerTag[];
  activeLayerId: string;
  guides: GuideLine[];
  dimensions: FixedDimension[];
  sunHour: number; // 6.0 to 18.5
  sunAzimuth: number;
  sunElevation: number;
  showShadows: boolean;
  showGrid: boolean;
  showEdges: boolean;
  showScaleFigure: boolean;
  viewStyle: ViewStyle;
  projectionMode: ProjectionMode;
  snapStep: number;
}

export type CameraPreset = 'iso' | 'top' | 'front' | 'right' | 'fit';

export type CameraMode = 'orbit' | 'walk';

export type TourViewpointId =
  | 'exterior'
  | 'garagem'
  | 'sala'
  | 'cozinha'
  | 'corredor'
  | 'quarto_casal'
  | 'quarto_1'
  | 'quarto_2'
  | 'area_servico';

export interface CameraTelemetry {
  mode: CameraMode;
  heightM: number;
  roomName: string;
  isInsideHouse: boolean;
  pointerLocked: boolean;
}

