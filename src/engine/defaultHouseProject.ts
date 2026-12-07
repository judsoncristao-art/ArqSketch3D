import type {
  BoxCadElement,
  CadElement,
  CadSceneState,
  GarageGateCadElement,
  MaterialId,
  PrefabCadElement,
  PrefabKind,
  RoofConfig,
  WallOpening,
} from '../types/cad';
import { DEFAULT_LAYERS, sunHourToAngles } from './prefabs';
import {
  buildHouseRoof,
  DEFAULT_HOUSE_ROOF_ZONES,
  DEFAULT_ROOF_CONFIG,
} from './roofBuilder';

const WALL_H = 2.8;
const FLOOR_Y = 0.18;

function box(
  id: string,
  name: string,
  layerId: string,
  x1: number,
  x2: number,
  z1: number,
  z2: number,
  y: number,
  h: number,
  materialId: MaterialId,
  openings?: WallOpening[]
): BoxCadElement {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minZ = Math.min(z1, z2);
  const maxZ = Math.max(z1, z2);
  return {
    id,
    kind: 'box',
    name,
    layerId,
    position: [(minX + maxX) / 2, y, (minZ + maxZ) / 2],
    size: [maxX - minX, h, maxZ - minZ],
    rotationY: 0,
    materialId,
    openings,
  };
}

function prefab(
  id: string,
  name: string,
  prefabKind: PrefabKind,
  layerId: string,
  position: [number, number, number],
  rotationY: number,
  materialId: MaterialId,
  dimensions?: [number, number, number]
): PrefabCadElement {
  return {
    id,
    kind: 'prefab',
    prefabKind,
    name,
    layerId,
    position,
    rotationY,
    scale: 1,
    materialId,
    dimensions,
  };
}

export function loadDefaultHouseProject(
  roofConfig: RoofConfig = DEFAULT_ROOF_CONFIG
): CadSceneState {
  const { azimuth, elevation } = sunHourToAngles(14.5);

  const elements: CadElement[] = [
    // 1. Terreno Base, Garagem, Passarela e Áreas Externas (Y = 0..0.18)
    box('lot_base', 'Base do Terreno', 'paisagismo', -0.4, 12.2, 0.2, -21.0, 0, 0.08, 'concrete'),
    box('piso_garagem_calçada', 'Calçada e Garagem Concreto', 'piso', 0.0, 5.4, 0.0, -9.8, 0.08, 0.08, 'concrete'),
    box('piso_passarela', 'Corredor Externo Entrada', 'piso', 5.4, 6.75, 0.0, -10.0, 0.08, 0.07, 'travertine'),
    box('piso_area_servico', 'Calçada Área de Serviço', 'piso', 5.4, 11.7, -15.9, -17.5, 0.08, 0.08, 'concrete'),

    // Passarela de Entrada: 6 pisadas de concreto 0,90m x 0,50m
    ...[0, 1, 2, 3, 4, 5].map((idx) =>
      box(
        `pisada_${idx + 1}`,
        `Pisada Passarela ${idx + 1}`,
        'piso',
        5.62,
        6.52,
        -0.4 - idx * 0.84,
        -0.9 - idx * 0.84,
        0.15,
        0.04,
        'concrete'
      )
    ),

    // Pisos Internos (Y = 0.08..0.18)
    box('piso_sala', 'Piso Sala de Estar', 'piso', 6.85, 11.55, -5.65, -11.35, 0.08, 0.1, 'ceramic'),
    box('piso_cozinha', 'Piso Frio Cozinha', 'piso', 8.55, 11.55, -11.35, -15.85, 0.08, 0.1, 'coolTile'),
    box('piso_despensa', 'Piso Despensa', 'piso', 5.4, 6.85, -10.1, -11.35, 0.08, 0.1, 'coolTile'),
    box('piso_corredor', 'Piso Corredor Íntimo', 'piso', 4.15, 5.35, -9.85, -15.85, 0.08, 0.1, 'ceramic'),
    box('piso_banho_social', 'Piso Frio Banho Social', 'piso', 1.35, 4.1, -9.85, -11.35, 0.08, 0.1, 'coolTile'),
    box('piso_quarto1', 'Piso Quarto 1', 'piso', 1.35, 4.1, -11.4, -14.3, 0.08, 0.1, 'ceramic'),
    box('piso_banho_casal', 'Piso Frio Banho Casal', 'piso', 1.35, 4.1, -14.35, -15.85, 0.08, 0.1, 'coolTile'),
    box('piso_quarto_casal', 'Piso Quarto Casal', 'piso', 1.35, 5.25, -15.95, -20.15, 0.08, 0.1, 'ceramic'),
    box('piso_quarto2', 'Piso Quarto 2', 'piso', 5.4, 8.5, -11.45, -15.85, 0.08, 0.1, 'ceramic'),

    // 2. Paredes Externas (0,20m) e Internas (0,15m) — Pé-direito 2,80m
    // Garagem (vão frontal 4,60m x 2,20m + verga superior até 2,80m)
    box('par_garagem_esq', 'Parede Garagem Esquerda', 'paredes', 0.0, 0.2, -4.5, -9.9, FLOOR_Y, WALL_H, 'plaster'),
    box('par_garagem_frente_esq', 'Pilar Garagem Esq.', 'paredes', 0.0, 0.4, -4.5, -4.7, FLOOR_Y, WALL_H, 'plaster'),
    box('par_garagem_frente_dir', 'Pilar Garagem Dir.', 'paredes', 5.0, 5.4, -4.5, -4.7, FLOOR_Y, WALL_H, 'plaster'),
    box('viga_garagem_frente', 'Verga Frontal Garagem', 'paredes', 0.4, 5.0, -4.5, -4.7, 2.36, 0.62, 'plaster'),
    box('par_garagem_dir', 'Parede Garagem Direita', 'paredes', 5.2, 5.4, -4.5, -9.9, FLOOR_Y, WALL_H, 'plaster'),
    box('par_garagem_fundos', 'Parede Fundos Garagem', 'paredes', 0.0, 5.4, -9.7, -9.9, FLOOR_Y, WALL_H, 'plaster', [
      { id: 'vao_garagem_ext', offsetAlong: -2.0, bottomY: 0, width: 0.86, height: 2.15 },
      { id: 'vao_garagem_int', offsetAlong: 2.05, bottomY: 0, width: 0.9, height: 2.15 },
    ]),

    // Sala de Estar & Cozinha Paredes Externas
    box('par_sala_frente', 'Parede Frontal Sala', 'paredes', 6.7, 11.7, -5.5, -5.7, FLOOR_Y, WALL_H, 'plaster', [
      { id: 'vao_jan_sala', offsetAlong: 0.0, bottomY: 0.55, width: 2.4, height: 1.65 },
    ]),
    box('par_dir_ext', 'Parede Externa Direita', 'paredes', 11.5, 11.7, -5.5, -16.0, FLOOR_Y, WALL_H, 'plaster'),
    box('par_sala_esq', 'Parede Entrada Sala', 'paredes', 6.7, 6.9, -5.5, -10.15, FLOOR_Y, WALL_H, 'plaster', [
      { id: 'vao_porta_dupla_sala', offsetAlong: 0.52, bottomY: 0, width: 1.6, height: 2.2 },
    ]),

    // Despensa (Centro)
    box('par_despensa_sul', 'Parede Despensa Frente', 'paredes', 5.3, 6.9, -9.95, -10.15, FLOOR_Y, WALL_H, 'plaster'),
    box('par_despensa_esq', 'Parede Despensa Corredor', 'paredes', 5.3, 5.45, -9.95, -11.45, FLOOR_Y, WALL_H, 'plaster'),
    box('par_despensa_dir', 'Parede Despensa Sala', 'paredes', 6.75, 6.9, -10.15, -11.45, FLOOR_Y, WALL_H, 'plaster', [
      { id: 'vao_porta_despensa', offsetAlong: 0.05, bottomY: 0, width: 0.78, height: 2.15 },
    ]),
    box('par_despensa_norte', 'Parede Despensa / Quarto 2', 'paredes', 5.45, 8.6, -11.3, -11.45, FLOOR_Y, WALL_H, 'plaster'),

    // Ala Esquerda (Banho Social, Quarto 1, Banho Casal, Quarto Casal)
    box('par_ala_esq_ext', 'Parede Ext. Banho/Quarto 1', 'paredes', 1.2, 1.4, -9.9, -15.8, FLOOR_Y, WALL_H, 'plaster', [
      { id: 'vao_jan_banho_soc', offsetAlong: 2.25, bottomY: 1.55, width: 0.8, height: 0.65 },
      { id: 'vao_jan_quarto1', offsetAlong: 0.0, bottomY: 0.9, width: 1.4, height: 1.3 },
      { id: 'vao_jan_banho_casal', offsetAlong: -2.25, bottomY: 1.55, width: 0.8, height: 0.65 },
    ]),
    box('par_corredor_esq', 'Parede Corredor Esquerda', 'paredes', 4.05, 4.2, -9.9, -15.8, FLOOR_Y, WALL_H, 'plaster', [
      { id: 'vao_porta_banho_soc', offsetAlong: 2.25, bottomY: 0, width: 0.75, height: 2.15 },
      { id: 'vao_porta_quarto1', offsetAlong: -0.75, bottomY: 0, width: 0.82, height: 2.15 },
      { id: 'vao_porta_banho_casal', offsetAlong: -2.25, bottomY: 0, width: 0.75, height: 2.15 },
    ]),
    box('par_banho_soc_q1', 'Divisória Banho Social / Quarto 1', 'paredes', 1.4, 4.05, -11.3, -11.45, FLOOR_Y, WALL_H, 'plaster'),
    box('par_q1_banho_casal', 'Divisória Quarto 1 / Banho Casal', 'paredes', 1.4, 4.05, -14.25, -14.4, FLOOR_Y, WALL_H, 'plaster'),

    // Quarto 2 & Cozinha Divisor + Parede Contínua Fundos (Z = -15.80..-16.00)
    box('par_corredor_q2', 'Parede Corredor / Quarto 2', 'paredes', 5.3, 5.45, -11.45, -15.8, FLOOR_Y, WALL_H, 'plaster', [
      { id: 'vao_porta_quarto2', offsetAlong: 1.42, bottomY: 0, width: 0.82, height: 2.15 },
    ]),
    box('par_q2_cozinha', 'Divisória Quarto 2 / Cozinha', 'paredes', 8.45, 8.6, -11.3, -15.8, FLOOR_Y, WALL_H, 'plaster'),
    box('par_qcasal_sul', 'Divisória Banho Casal / Suíte', 'paredes', 1.2, 4.2, -15.8, -16.0, FLOOR_Y, WALL_H, 'plaster'),
    box('par_corredor_qcasal', 'Parede Acesso Quarto Casal', 'paredes', 4.2, 5.45, -15.8, -16.0, FLOOR_Y, WALL_H, 'plaster', [
      { id: 'vao_porta_qcasal', offsetAlong: -0.05, bottomY: 0, width: 0.88, height: 2.15 },
    ]),
    box('par_fundos_q2', 'Parede Fundos Quarto 2', 'paredes', 5.45, 8.6, -15.8, -16.0, FLOOR_Y, WALL_H, 'plaster', [
      { id: 'vao_jan_q2', offsetAlong: 0.0, bottomY: 0.9, width: 1.5, height: 1.3 },
    ]),
    box('par_fundos_cozinha', 'Parede Fundos Cozinha', 'paredes', 8.6, 11.7, -15.8, -16.0, FLOOR_Y, WALL_H, 'plaster', [
      { id: 'vao_porta_cozinha', offsetAlong: 0.85, bottomY: 0, width: 0.85, height: 2.15 },
    ]),

    // Quarto Casal (Fundos Esquerda)
    box('par_qcasal_esq', 'Parede Esq. Quarto Casal', 'paredes', 1.2, 1.4, -16.0, -20.3, FLOOR_Y, WALL_H, 'plaster'),
    box('par_qcasal_dir', 'Parede Dir. Quarto Casal', 'paredes', 5.2, 5.4, -16.0, -20.3, FLOOR_Y, WALL_H, 'plaster'),
    box('par_qcasal_fundos', 'Parede Fundos Quarto Casal', 'paredes', 1.2, 5.4, -20.1, -20.3, FLOOR_Y, WALL_H, 'plaster', [
      { id: 'vao_jan_qcasal', offsetAlong: 0.0, bottomY: 0.9, width: 1.8, height: 1.3 },
    ]),

    // 3. Esquadrias Reais & Portão Principal da Garagem
    {
      id: 'portao_garagem_principal',
      kind: 'garageGate',
      name: 'Portão Principal Garagem',
      layerId: 'esquadrias',
      position: [2.7, 0.16, -4.6],
      size: [4.6, 2.2, 0.14],
      rotationY: 0,
      materialId: 'steel',
      gateType: 'tilting',
      gateStyle: 'woodSlats',
      gateColor: 'graphite',
      isOpen: false,
      openOutward: false,
    } satisfies GarageGateCadElement,
    prefab('esq_porta_garagem_ext', 'Porta Garagem Externa', 'door', 'esquadrias', [0.7, FLOOR_Y, -9.8], Math.PI, 'wood', [0.86, 2.15, 0.2]),
    prefab('esq_porta_garagem_int', 'Porta Garagem / Corredor', 'door', 'esquadrias', [4.75, FLOOR_Y, -9.8], Math.PI, 'wood', [0.9, 2.15, 0.2]),
    prefab('esq_porta_dupla_sala', 'Porta Dupla Entrada Sala', 'doubleDoor', 'esquadrias', [6.8, FLOOR_Y, -7.3], Math.PI / 2, 'wood', [1.6, 2.2, 0.2]),
    prefab('esq_porta_despensa', 'Porta Despensa', 'door', 'esquadrias', [6.825, FLOOR_Y, -10.75], Math.PI / 2, 'wood', [0.78, 2.15, 0.16]),
    prefab('esq_porta_banho_soc', 'Porta Banho Social', 'door', 'esquadrias', [4.125, FLOOR_Y, -10.6], -Math.PI / 2, 'wood', [0.75, 2.15, 0.16]),
    prefab('esq_porta_quarto1', 'Porta Quarto 1', 'door', 'esquadrias', [4.125, FLOOR_Y, -13.6], -Math.PI / 2, 'wood', [0.82, 2.15, 0.16]),
    prefab('esq_porta_banho_casal', 'Porta Banho Casal', 'door', 'esquadrias', [4.125, FLOOR_Y, -15.1], -Math.PI / 2, 'wood', [0.75, 2.15, 0.16]),
    prefab('esq_porta_qcasal', 'Porta Quarto Casal', 'door', 'esquadrias', [4.775, FLOOR_Y, -15.9], Math.PI, 'wood', [0.88, 2.15, 0.2]),
    prefab('esq_porta_quarto2', 'Porta Quarto 2', 'door', 'esquadrias', [5.375, FLOOR_Y, -12.2], Math.PI / 2, 'wood', [0.82, 2.15, 0.16]),
    prefab('esq_porta_cozinha', 'Porta Cozinha / Serviço', 'door', 'esquadrias', [11.0, FLOOR_Y, -15.9], Math.PI, 'wood', [0.85, 2.15, 0.2]),

    prefab('esq_jan_sala', 'Janela Frontal Sala', 'window', 'esquadrias', [9.2, FLOOR_Y + 0.55, -5.6], 0, 'glass', [2.4, 1.65, 0.2]),
    prefab('esq_jan_banho_soc', 'Janela Alta Banho Social', 'window', 'esquadrias', [1.3, FLOOR_Y + 1.55, -10.6], Math.PI / 2, 'glass', [0.8, 0.65, 0.2]),
    prefab('esq_jan_quarto1', 'Janela Quarto 1', 'window', 'esquadrias', [1.3, FLOOR_Y + 0.9, -12.85], Math.PI / 2, 'glass', [1.4, 1.3, 0.2]),
    prefab('esq_jan_banho_casal', 'Janela Alta Banho Casal', 'window', 'esquadrias', [1.3, FLOOR_Y + 1.55, -15.1], Math.PI / 2, 'glass', [0.8, 0.65, 0.2]),
    prefab('esq_jan_qcasal', 'Janela Ampla Quarto Casal', 'window', 'esquadrias', [3.3, FLOOR_Y + 0.9, -20.2], 0, 'glass', [1.8, 1.3, 0.2]),
    prefab('esq_jan_q2', 'Janela Quarto 2', 'window', 'esquadrias', [7.025, FLOOR_Y + 0.9, -15.9], 0, 'glass', [1.5, 1.3, 0.2]),

    // 4. Mobiliário Completo da Planta
    // Sala de Estar
    prefab('mob_sofa_sala', 'Sofá Sala de Estar', 'sofa', 'mobiliario', [10.1, FLOOR_Y, -8.3], -Math.PI / 2, 'concrete'),
    prefab('mob_mesa_centro', 'Mesa de Centro', 'table', 'mobiliario', [8.6, FLOOR_Y, -8.3], Math.PI / 2, 'wood', [1.1, 0.42, 0.65]),

    // Cozinha Americana: Ilha 1,80m x 0,60m + 3 Banquetas + Fogão + Pia + 2 Geladeiras
    box('mob_bancada_ilha', 'Bancada Ilha Cozinha (1,80x0,60)', 'mobiliario', 9.2, 11.0, -11.3, -11.9, FLOOR_Y, 0.94, 'travertine'),
    prefab('mob_banqueta_1', 'Banqueta Alta 1', 'barstool', 'mobiliario', [9.5, FLOOR_Y, -10.95], 0, 'wood'),
    prefab('mob_banqueta_2', 'Banqueta Alta 2', 'barstool', 'mobiliario', [10.1, FLOOR_Y, -10.95], 0, 'wood'),
    prefab('mob_banqueta_3', 'Banqueta Alta 3', 'barstool', 'mobiliario', [10.7, FLOOR_Y, -10.95], 0, 'wood'),
    prefab('mob_pia_cozinha', 'Pia e Bancada Cozinha', 'sink', 'mobiliario', [9.55, FLOOR_Y, -15.48], 0, 'wood', [1.5, 0.9, 0.6]),
    prefab('mob_fogao', 'Fogão Cozinha', 'stove', 'mobiliario', [11.12, FLOOR_Y, -13.65], -Math.PI / 2, 'plaster'),
    prefab('mob_geladeira_1', 'Geladeira Inox', 'fridge', 'mobiliario', [8.98, FLOOR_Y, -13.45], Math.PI / 2, 'steel'),
    prefab('mob_geladeira_2', 'Freezer / Eletro Inox', 'fridge', 'mobiliario', [8.98, FLOOR_Y, -14.28], Math.PI / 2, 'steel'),

    // Banho Social
    prefab('mob_box_soc', 'Box Chuveiro Social', 'showerBox', 'mobiliario', [1.85, FLOOR_Y, -10.6], 0, 'glass', [0.88, 2.1, 1.35]),
    prefab('mob_vaso_soc', 'Vaso Sanitário Social', 'toilet', 'mobiliario', [2.65, FLOOR_Y, -10.95], Math.PI, 'plaster'),
    prefab('mob_pia_soc', 'Bancada Pia Social', 'sink', 'mobiliario', [3.35, FLOOR_Y, -10.2], 0, 'wood', [0.85, 0.85, 0.48]),

    // Banho Casal / Suíte
    prefab('mob_box_casal', 'Box Chuveiro Suíte', 'showerBox', 'mobiliario', [1.85, FLOOR_Y, -15.1], 0, 'glass', [0.88, 2.1, 1.35]),
    prefab('mob_vaso_casal', 'Vaso Sanitário Suíte', 'toilet', 'mobiliario', [2.65, FLOOR_Y, -15.45], Math.PI, 'plaster'),
    prefab('mob_pia_casal', 'Bancada Pia Suíte', 'sink', 'mobiliario', [3.35, FLOOR_Y, -14.7], 0, 'wood', [0.85, 0.85, 0.48]),

    // Quartos
    prefab('mob_cama_quarto1', 'Cama Quarto 1', 'bed', 'mobiliario', [2.45, FLOOR_Y, -12.6], Math.PI / 2, 'wood', [1.3, 0.9, 1.92]),
    prefab('mob_cama_quarto2', 'Cama Quarto 2', 'bed', 'mobiliario', [7.0, FLOOR_Y, -14.5], 0, 'wood', [1.35, 0.9, 1.95]),
    prefab('mob_cama_casal', 'Cama Casal Suíte', 'bed', 'mobiliario', [2.9, FLOOR_Y, -18.8], Math.PI / 2, 'wood', [1.6, 1.0, 2.02]),

    // Área de Serviço Externa (Fundos Direita)
    prefab('mob_maquina_lavar', 'Máquina de Lavar', 'washer', 'mobiliario', [9.35, 0.16, -16.32], Math.PI, 'plaster'),
    prefab('mob_tanque', 'Tanque de Lavar Roupas', 'laundryTub', 'mobiliario', [10.08, 0.16, -16.3], Math.PI, 'plaster'),

    // 5. Paisagismo e Jardim Frontal Orgânico
    prefab('jardim_curvo_frontal', 'Jardim Frontal Curvo', 'curvedGarden', 'paisagismo', [6.75, 0.08, -0.05], 0, 'grass', [5.15, 0.1, 5.45]),
    prefab('jardim_arbusto_jan_1', 'Arbusto Sob Janela 1', 'shrub', 'paisagismo', [8.35, 0.18, -5.05], 0, 'grass'),
    prefab('jardim_arbusto_jan_2', 'Arbusto Sob Janela 2', 'shrub', 'paisagismo', [9.2, 0.18, -5.05], 0.8, 'grass'),
    prefab('jardim_arbusto_jan_3', 'Arbusto Sob Janela 3', 'shrub', 'paisagismo', [10.05, 0.18, -5.05], 1.6, 'grass'),
    prefab('jardim_arbusto_dir_1', 'Planta Ornamental Centro', 'shrub', 'paisagismo', [10.7, 0.18, -2.8], 0.4, 'grass'),
    prefab('jardim_arvore_frente', 'Árvore Ornamental Jardim', 'tree', 'paisagismo', [10.9, 0.18, -1.2], 0.5, 'grass'),
    prefab('jardim_arbusto_esq_1', 'Cerca Viva Esq. 1', 'shrub', 'paisagismo', [0.45, 0.16, -1.5], 0.3, 'grass'),
    prefab('jardim_arbusto_esq_2', 'Cerca Viva Esq. 2', 'shrub', 'paisagismo', [0.45, 0.16, -2.5], 1.1, 'grass'),

    // 6. Cobertura Completa via buildHouseRoof (visível por padrão na camada Telhado)
    ...buildHouseRoof(DEFAULT_HOUSE_ROOF_ZONES, roofConfig),
  ];

  return {
    projectName: 'Residência Térrea 3 Quartos',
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
    elements,
    guides: [],
    dimensions: [
      { id: 'dim_garagem_w', start: [0.2, 0.22, -4.4], end: [5.2, 0.22, -4.4] },
      { id: 'dim_sala_w', start: [6.9, 0.22, -5.4], end: [11.5, 0.22, -5.4] },
    ],
  };
}
