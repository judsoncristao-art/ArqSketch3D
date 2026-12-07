import React, { useState } from 'react';
import {
  Armchair,
  Bath,
  BedDouble,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Eye,
  EyeOff,
  FolderInput,
  Grid2x2,
  Home,
  Layers,
  Plus,
  RotateCw,
  Table2,
  Tags,
  Trees,
  Warehouse,
  X,
} from 'lucide-react';
import { inferElementLayerId, PREFAB_CATALOG } from '../engine/prefabs';
import type { PlacingBlockSpec } from './CadViewport';
import type { CadElement, LayerTag, PrefabKind } from '../types/cad';

export type SidebarTab = 'blocks' | 'layers';

interface WorkspaceSidebarProps {
  open: boolean;
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  onToggle: () => void;
  placingBlock: PlacingBlockSpec | null;
  defaultRotationDeg: number;
  onChangeDefaultRotation: (deg: number) => void;
  onSelectBlockToPlace: (spec: PlacingBlockSpec | null) => void;
  onActivateRoofTool: () => void;
  layers: LayerTag[];
  activeLayerId: string;
  elements: CadElement[];
  selectedId: string | null;
  onSelectActiveLayer: (layerId: string) => void;
  onToggleLayerVisibility: (layerId: string) => void;
  onShowAllLayers: () => void;
  onAddLayer: (name: string) => void;
  onAssignSelectedToLayer: (layerId: string) => void;
}

const PREFAB_ICONS: Record<PrefabKind, React.ComponentType<{ className?: string }>> = {
  door: DoorOpen,
  doubleDoor: DoorOpen,
  window: Grid2x2,
  bed: BedDouble,
  sofa: Armchair,
  table: Table2,
  sink: Bath,
  toilet: Bath,
  barstool: Armchair,
  stove: Grid2x2,
  fridge: Layers,
  showerBox: Bath,
  laundryTub: Bath,
  washer: Layers,
  shrub: Trees,
  curvedGarden: Trees,
  stairs: Layers,
  column: Layers,
  pergola: Layers,
  tree: Trees,
};

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  open,
  activeTab,
  onTabChange,
  onToggle,
  placingBlock,
  defaultRotationDeg,
  onChangeDefaultRotation,
  onSelectBlockToPlace,
  onActivateRoofTool,
  layers,
  activeLayerId,
  elements,
  selectedId,
  onSelectActiveLayer,
  onToggleLayerVisibility,
  onShowAllLayers,
  onAddLayer,
  onAssignSelectedToLayer,
}) => {
  const [newLayerName, setNewLayerName] = useState('');
  const categories: Array<'Aberturas' | 'Mobiliário' | 'Estrutura'> = [
    'Aberturas',
    'Mobiliário',
    'Estrutura',
  ];

  const handleCreateLayer = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newLayerName.trim();
    if (!trimmed) return;
    onAddLayer(trimmed);
    setNewLayerName('');
  };

  return (
    <>
      {!open && (
        <div className="absolute left-4 top-14 z-20 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onTabChange('blocks');
              onToggle();
            }}
            title="Abrir Biblioteca de Blocos 3D"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-800 shadow-sm hover:bg-slate-50 transition-colors"
          >
            <Layers className="h-3.5 w-3.5 text-sky-700" />
            <span>Blocos 3D</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onTabChange('layers');
              onToggle();
            }}
            title="Abrir Gerenciador de Camadas (Tags)"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-800 shadow-sm hover:bg-slate-50 transition-colors"
          >
            <Tags className="h-3.5 w-3.5 text-sky-700" />
            <span>Camadas</span>
            <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
          </button>
        </div>
      )}

      {open && (
        <aside className="absolute left-3 top-14 bottom-24 z-20 flex w-64 flex-col rounded-xl border border-slate-300 bg-white/95 shadow-lg overflow-hidden">
          {/* Header with Tabs + Collapse */}
          <div className="flex items-center justify-between border-b border-slate-200 px-2.5 py-2 gap-1.5">
            <div className="flex flex-1 items-center gap-1 rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => onTabChange('blocks')}
                className={`flex-1 inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'blocks'
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="h-3.5 w-3.5 text-sky-700" />
                Blocos 3D
              </button>
              <button
                type="button"
                onClick={() => onTabChange('layers')}
                className={`flex-1 inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'layers'
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Tags className="h-3.5 w-3.5 text-sky-700" />
                Camadas
              </button>
            </div>
            <button
              type="button"
              onClick={onToggle}
              aria-label="Recolher painel lateral"
              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>

          {activeTab === 'blocks' && (
            <>
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
                <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                  <RotateCw className="h-3.5 w-3.5" />
                  Ângulo:
                </span>
                <div className="flex items-center gap-1">
                  {[0, 90, 180, 270].map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onClick={() => onChangeDefaultRotation(deg)}
                      className={`rounded px-1.5 py-0.5 font-mono text-[11px] tabular-nums transition-colors ${
                        defaultRotationDeg === deg
                          ? 'bg-slate-900 text-white font-semibold'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {deg}°
                    </button>
                  ))}
                </div>
              </div>

              {placingBlock && (
                <div className="flex items-center justify-between border-b border-sky-200 bg-sky-50 px-3.5 py-2 text-xs text-sky-900">
                  <span className="truncate font-medium">
                    Inserindo: {placingBlock.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectBlockToPlace(null)}
                    aria-label="Cancelar inserção"
                    className="rounded p-0.5 text-sky-700 hover:bg-sky-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-3 space-y-4">
                {categories.map((cat) => {
                  const items = PREFAB_CATALOG.filter((p) => p.category === cat);
                  return (
                    <div key={cat}>
                      <div className="mb-1.5 text-[11px] font-semibold text-slate-500">
                        {cat}
                      </div>
                      <div className="space-y-1.5">
                        {items.map((item) => {
                          const Icon = PREFAB_ICONS[item.kind] ?? Layers;
                          const isPlacing = placingBlock?.kind === item.kind;
                          return (
                            <button
                              key={item.kind}
                              type="button"
                              onClick={() =>
                                onSelectBlockToPlace(
                                  isPlacing
                                    ? null
                                    : {
                                        kind: item.kind,
                                        name: item.name,
                                        defaultMaterial: item.defaultMaterial,
                                        rotationY:
                                          (defaultRotationDeg * Math.PI) / 180,
                                      }
                                )
                              }
                              className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                                isPlacing
                                  ? 'border-sky-700 bg-sky-50 text-sky-900 font-semibold'
                                  : 'border-slate-200 bg-white text-slate-800 hover:border-sky-600 hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Icon className="h-4 w-4 shrink-0 text-sky-700" />
                                <span className="truncate">{item.name}</span>
                              </div>
                              <span className="ml-2 shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                                {item.dimensionsLabel}
                              </span>
                            </button>
                          );
                        })}

                        {cat === 'Aberturas' && (
                          <button
                            type="button"
                            onClick={() =>
                              onSelectBlockToPlace(
                                placingBlock?.kind === 'garageGate'
                                  ? null
                                  : {
                                      kind: 'garageGate',
                                      name: 'Portão de Garagem',
                                      defaultMaterial: 'steel',
                                      rotationY:
                                        (defaultRotationDeg * Math.PI) / 180,
                                    }
                              )
                            }
                            className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                              placingBlock?.kind === 'garageGate'
                                ? 'border-sky-700 bg-sky-50 text-sky-900 font-semibold'
                                : 'border-slate-200 bg-white text-slate-800 hover:border-sky-600 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Warehouse className="h-4 w-4 shrink-0 text-sky-700" />
                              <span className="truncate">Portão de Garagem</span>
                            </div>
                            <span className="ml-2 shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                              4,6 × 2,2 m
                            </span>
                          </button>
                        )}

                        {cat === 'Estrutura' && (
                          <button
                            type="button"
                            onClick={onActivateRoofTool}
                            className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left text-xs text-slate-800 hover:border-sky-600 hover:bg-slate-50 transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Home className="h-4 w-4 shrink-0 text-amber-700" />
                              <span className="truncate">Criar Telhado (Contorno)</span>
                            </div>
                            <span className="ml-2 shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                              Tecla K
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-600 leading-snug">
                Clique em um bloco e depois em qualquer face ou parede. Portas e janelas abrem vãos automaticamente.
              </div>
            </>
          )}

          {activeTab === 'layers' && (
            <>
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
                <span className="font-medium text-slate-600">
                  Tags do Projeto
                </span>
                <button
                  type="button"
                  onClick={onShowAllLayers}
                  className="text-[11px] font-semibold text-sky-700 hover:underline"
                >
                  Mostrar todas
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
                {layers.map((layer) => {
                  const count = elements.filter(
                    (el) => inferElementLayerId(el) === layer.id
                  ).length;
                  const isActive = activeLayerId === layer.id;

                  return (
                    <div
                      key={layer.id}
                      className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                        isActive
                          ? 'border-sky-600 bg-sky-50/70'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectActiveLayer(layer.id)}
                        title="Definir como camada ativa para novos desenhos"
                        className="flex flex-1 items-center gap-2 min-w-0 text-left"
                      >
                        <span
                          style={{ backgroundColor: layer.color }}
                          className="h-2.5 w-2.5 rounded-sm shrink-0"
                        />
                        <span
                          className={`truncate ${
                            layer.visible
                              ? 'text-slate-900 font-medium'
                              : 'text-slate-400 line-through'
                          }`}
                        >
                          {layer.name}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                          ({count})
                        </span>
                      </button>

                      <div className="flex items-center gap-1 ml-1.5 shrink-0">
                        {selectedId && (
                          <button
                            type="button"
                            onClick={() => onAssignSelectedToLayer(layer.id)}
                            title="Mover objeto selecionado para esta camada"
                            className="rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-sky-700 transition-colors"
                          >
                            <FolderInput className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleLayerVisibility(layer.id)}
                          aria-label={
                            layer.visible
                              ? `Ocultar camada ${layer.name}`
                              : `Mostrar camada ${layer.name}`
                          }
                          title={
                            layer.visible ? 'Ocultar camada' : 'Exibir camada'
                          }
                          className={`rounded p-1 transition-colors ${
                            layer.visible
                              ? 'text-slate-700 hover:bg-slate-200/70'
                              : 'text-slate-400 hover:bg-slate-200/70 hover:text-slate-700'
                          }`}
                        >
                          {layer.visible ? (
                            <Eye className="h-3.5 w-3.5" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={handleCreateLayer}
                className="flex items-center gap-1.5 border-t border-slate-200 bg-slate-50 px-3 py-2"
              >
                <input
                  type="text"
                  value={newLayerName}
                  onChange={(e) => setNewLayerName(e.target.value)}
                  placeholder="Nova camada (ex: Hidráulica)"
                  className="flex-1 min-w-0 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Criar camada"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded bg-slate-900 text-white hover:bg-slate-800 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </form>
            </>
          )}
        </aside>
      )}
    </>
  );
};
