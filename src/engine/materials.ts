import * as THREE from 'three';
import type { MaterialId, ViewStyle } from '../types/cad';

export interface MaterialSpec {
  id: MaterialId;
  name: string;
  category: 'Alvenaria' | 'Estrutura' | 'Acabamento' | 'Esquadria' | 'Cobertura' | 'Terreno';
  previewColor: string;
  patternStyle: string;
  roughness: number;
  metalness: number;
}

export const ARCHITECTURAL_MATERIALS: MaterialSpec[] = [
  {
    id: 'plaster',
    name: 'Reboco Branco',
    category: 'Alvenaria',
    previewColor: '#f3f1ec',
    patternStyle: 'radial-gradient(circle at 30% 30%, #faf9f6, #e8e5de)',
    roughness: 0.88,
    metalness: 0.02,
  },
  {
    id: 'concrete',
    name: 'Concreto Aparente',
    category: 'Estrutura',
    previewColor: '#a8adb3',
    patternStyle:
      'repeating-linear-gradient(0deg, #a8adb3 0px, #a8adb3 6px, #92989f 7px)',
    roughness: 0.82,
    metalness: 0.05,
  },
  {
    id: 'brick',
    name: 'Tijolo Aparente',
    category: 'Alvenaria',
    previewColor: '#b3563b',
    patternStyle:
      'repeating-linear-gradient(0deg, #b3563b 0px, #b3563b 4px, #d1c7ba 5px)',
    roughness: 0.86,
    metalness: 0.02,
  },
  {
    id: 'wood',
    name: 'Madeira Carvalho',
    category: 'Acabamento',
    previewColor: '#a67449',
    patternStyle:
      'repeating-linear-gradient(90deg, #a67449 0px, #94633a 4px, #b48256 6px)',
    roughness: 0.62,
    metalness: 0.04,
  },
  {
    id: 'ceramic',
    name: 'Cerâmica Clara',
    category: 'Acabamento',
    previewColor: '#ede8de',
    patternStyle:
      'linear-gradient(90deg, rgba(148,140,126,0.3) 1px, transparent 1px), linear-gradient(0deg, rgba(148,140,126,0.3) 1px, #f2ede4 1px)',
    roughness: 0.28,
    metalness: 0.03,
  },
  {
    id: 'coolTile',
    name: 'Azulejo / Piso Frio',
    category: 'Acabamento',
    previewColor: '#dce5ee',
    patternStyle:
      'linear-gradient(90deg, rgba(100,116,139,0.4) 1px, transparent 1px), linear-gradient(0deg, rgba(100,116,139,0.4) 1px, #e3ebf3 1px)',
    roughness: 0.2,
    metalness: 0.05,
  },
  {
    id: 'travertine',
    name: 'Mármore Travertino',
    category: 'Acabamento',
    previewColor: '#e4dccb',
    patternStyle:
      'repeating-linear-gradient(15deg, #e4dccb 0px, #dcd2be 5px, #ece6d9 8px)',
    roughness: 0.42,
    metalness: 0.05,
  },
  {
    id: 'glass',
    name: 'Vidro Transparente',
    category: 'Esquadria',
    previewColor: '#99d5ea',
    patternStyle:
      'linear-gradient(135deg, rgba(224,242,254,0.92) 0%, rgba(125,211,252,0.55) 50%, rgba(255,255,255,0.85) 100%)',
    roughness: 0.08,
    metalness: 0.1,
  },
  {
    id: 'roofTile',
    name: 'Telha Cerâmica (Barro)',
    category: 'Cobertura',
    previewColor: '#9c412c',
    patternStyle:
      'repeating-linear-gradient(90deg, #7d3120 0px, #b85139 4px, #7d3120 7px)',
    roughness: 0.72,
    metalness: 0.04,
  },
  {
    id: 'fiberCement',
    name: 'Fibrocimento Cinza',
    category: 'Cobertura',
    previewColor: '#8d949d',
    patternStyle:
      'repeating-linear-gradient(90deg, #7c838c 0px, #a0a7b0 5px, #7c838c 9px)',
    roughness: 0.84,
    metalness: 0.04,
  },
  {
    id: 'metalRoof',
    name: 'Telha Metálica / Shingle',
    category: 'Cobertura',
    previewColor: '#364152',
    patternStyle:
      'repeating-linear-gradient(90deg, #27303f 0px, #475569 6px, #27303f 8px)',
    roughness: 0.36,
    metalness: 0.62,
  },
  {
    id: 'steel',
    name: 'Aço Escovado',
    category: 'Estrutura',
    previewColor: '#7a8492',
    patternStyle:
      'repeating-linear-gradient(0deg, #8b95a3 0px, #747e8c 2px, #98a2b0 3px)',
    roughness: 0.28,
    metalness: 0.88,
  },
  {
    id: 'slate',
    name: 'Ardósia Grafite',
    category: 'Acabamento',
    previewColor: '#3f4650',
    patternStyle: 'linear-gradient(135deg, #4b535f 0%, #373d46 100%)',
    roughness: 0.68,
    metalness: 0.08,
  },
  {
    id: 'grass',
    name: 'Grama Paisagismo',
    category: 'Terreno',
    previewColor: '#5c8a47',
    patternStyle:
      'radial-gradient(circle at 25% 25%, #6da155, #4d7839)',
    roughness: 0.94,
    metalness: 0.0,
  },
  {
    id: 'asphalt',
    name: 'Asfalto Urbano',
    category: 'Terreno',
    previewColor: '#484d54',
    patternStyle: 'radial-gradient(circle at 50% 50%, #525860, #3f434a)',
    roughness: 0.9,
    metalness: 0.02,
  },
];

function seededNoise(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

function createProceduralTexture(
  id: MaterialId,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (id === 'plaster') {
    ctx.fillStyle = '#f3f1ec';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2400; i++) {
      const x = seededNoise(i, 1, 1) * size;
      const y = seededNoise(i, 2, 2) * size;
      const v = 232 + Math.floor(seededNoise(i, 3, 3) * 18);
      ctx.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
      ctx.fillRect(x, y, 2, 2);
    }
  } else if (id === 'concrete') {
    ctx.fillStyle = '#a8adb3';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 3600; i++) {
      const x = seededNoise(i, 4, 7) * size;
      const y = seededNoise(i, 5, 8) * size;
      const v = 144 + Math.floor(seededNoise(i, 6, 9) * 38);
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.38)`;
      ctx.fillRect(x, y, 3, 3);
    }
    ctx.strokeStyle = 'rgba(70,76,84,0.28)';
    ctx.lineWidth = 2;
    for (let y = 64; y < size; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(65,70,76,0.42)';
    for (const y of [32, 96, 160, 224]) {
      for (const x of [64, 192]) {
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (id === 'brick') {
    ctx.fillStyle = '#cbc2b4';
    ctx.fillRect(0, 0, size, size);
    const rows = 8;
    const cols = 4;
    const rh = size / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw / 2);
      for (let c = -1; c <= cols; c++) {
        const shade = Math.floor(seededNoise(r, c, 19) * 30 - 15);
        ctx.fillStyle = `rgb(${176 + shade},${82 + Math.floor(shade * 0.5)},${56 + Math.floor(shade * 0.4)})`;
        ctx.fillRect(c * cw + offset + 3, r * rh + 3, cw - 6, rh - 6);
      }
    }
  } else if (id === 'wood') {
    ctx.fillStyle = '#a67449';
    ctx.fillRect(0, 0, size, size);
    const planks = 4;
    const pw = size / planks;
    for (let p = 0; p < planks; p++) {
      const tone = Math.floor(seededNoise(p, 1, 21) * 18 - 9);
      ctx.fillStyle = `rgb(${166 + tone},${116 + tone},${73 + Math.floor(tone * 0.6)})`;
      ctx.fillRect(p * pw, 0, pw - 2, size);
      for (let g = 0; g < 22; g++) {
        const gx = p * pw + seededNoise(p, g, 31) * (pw - 4);
        ctx.strokeStyle = 'rgba(92,58,30,0.24)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.bezierCurveTo(gx + 3, size * 0.33, gx - 3, size * 0.66, gx, size);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(72,46,24,0.38)';
      ctx.fillRect((p + 1) * pw - 2, 0, 2, size);
    }
  } else if (id === 'ceramic') {
    ctx.fillStyle = '#d4cdc0';
    ctx.fillRect(0, 0, size, size);
    const grid = 4;
    const cell = size / grid;
    for (let r = 0; r < grid; r++) {
      for (let c = 0; c < grid; c++) {
        const x = c * cell + 2;
        const y = r * cell + 2;
        const w = cell - 4;
        const h = cell - 4;
        const shade = Math.floor(seededNoise(r, c, 63) * 8 - 4);
        ctx.fillStyle = `rgb(${240 + shade},${235 + shade},${225 + shade})`;
        ctx.fillRect(x, y, w, h);
      }
    }
  } else if (id === 'coolTile') {
    ctx.fillStyle = '#b9c6d4';
    ctx.fillRect(0, 0, size, size);
    const grid = 6;
    const cell = size / grid;
    for (let r = 0; r < grid; r++) {
      for (let c = 0; c < grid; c++) {
        const x = c * cell + 2;
        const y = r * cell + 2;
        const w = cell - 4;
        const h = cell - 4;
        const shade = Math.floor(seededNoise(r, c, 67) * 10 - 5);
        ctx.fillStyle = `rgb(${224 + shade},${234 + shade},${242 + shade})`;
        ctx.fillRect(x, y, w, h);
      }
    }
  } else if (id === 'travertine') {
    ctx.fillStyle = '#e5ddcd';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 6) {
      const alpha = 0.08 + seededNoise(y, 2, 44) * 0.12;
      ctx.fillStyle = `rgba(182,165,136,${alpha})`;
      ctx.fillRect(0, y, size, 3);
    }
    ctx.strokeStyle = 'rgba(160,145,120,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size / 2 - 2);
    ctx.strokeRect(1, size / 2 + 1, size - 2, size / 2 - 2);
  } else if (id === 'roofTile') {
    ctx.fillStyle = '#9c412c';
    ctx.fillRect(0, 0, size, size);
    const cols = 8;
    const cw = size / cols;
    for (let c = 0; c < cols; c++) {
      const grad = ctx.createLinearGradient(c * cw, 0, (c + 1) * cw, 0);
      grad.addColorStop(0, '#782e1d');
      grad.addColorStop(0.5, '#b64f37');
      grad.addColorStop(1, '#712b1b');
      ctx.fillStyle = grad;
      ctx.fillRect(c * cw, 0, cw, size);
    }
    ctx.strokeStyle = 'rgba(55,18,10,0.35)';
    ctx.lineWidth = 2;
    for (let y = 32; y < size; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  } else if (id === 'fiberCement') {
    ctx.fillStyle = '#8d949d';
    ctx.fillRect(0, 0, size, size);
    const waves = 10;
    const ww = size / waves;
    for (let w = 0; w < waves; w++) {
      const grad = ctx.createLinearGradient(w * ww, 0, (w + 1) * ww, 0);
      grad.addColorStop(0, '#727882');
      grad.addColorStop(0.5, '#a7aeb7');
      grad.addColorStop(1, '#727882');
      ctx.fillStyle = grad;
      ctx.fillRect(w * ww, 0, ww, size);
    }
    ctx.strokeStyle = 'rgba(40,45,52,0.22)';
    ctx.lineWidth = 1.5;
    for (let y = 64; y < size; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  } else if (id === 'metalRoof') {
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, size, size);
    const seams = 8;
    const sw = size / seams;
    for (let sIdx = 0; sIdx < seams; sIdx++) {
      const grad = ctx.createLinearGradient(sIdx * sw, 0, (sIdx + 1) * sw, 0);
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(0.15, '#475569');
      grad.addColorStop(0.85, '#334155');
      grad.addColorStop(1, '#1e293b');
      ctx.fillStyle = grad;
      ctx.fillRect(sIdx * sw, 0, sw, size);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(sIdx * sw, 0, 3, size);
    }
    ctx.strokeStyle = 'rgba(15,23,42,0.38)';
    ctx.lineWidth = 1.5;
    for (let y = 42; y < size; y += 42) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  } else if (id === 'steel') {
    ctx.fillStyle = '#8b95a3';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 2) {
      const v = 132 + Math.floor(seededNoise(y, 9, 55) * 28);
      ctx.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
      ctx.fillRect(0, y, size, 1);
    }
  } else if (id === 'slate') {
    ctx.fillStyle = '#3f4650';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 1600; i++) {
      const x = seededNoise(i, 1, 77) * size;
      const y = seededNoise(i, 2, 78) * size;
      const v = 54 + Math.floor(seededNoise(i, 3, 79) * 24);
      ctx.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
      ctx.fillRect(x, y, 4, 4);
    }
  } else if (id === 'grass') {
    ctx.fillStyle = '#5c8a47';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 3200; i++) {
      const x = seededNoise(i, 1, 91) * size;
      const y = seededNoise(i, 2, 92) * size;
      const g = 112 + Math.floor(seededNoise(i, 3, 93) * 46);
      ctx.fillStyle = `rgb(${Math.floor(g * 0.65)},${g},${Math.floor(g * 0.5)})`;
      ctx.fillRect(x, y, 2, 3);
    }
  } else if (id === 'asphalt') {
    ctx.fillStyle = '#484d54';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 3600; i++) {
      const x = seededNoise(i, 1, 101) * size;
      const y = seededNoise(i, 2, 102) * size;
      const v = 58 + Math.floor(seededNoise(i, 3, 103) * 32);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
      ctx.fillRect(x, y, 2, 2);
    }
  } else {
    // Glass subtle architectural reflection diagonal sheen
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#cfeff9');
    grad.addColorStop(0.45, '#9edcf0');
    grad.addColorStop(0.5, '#e8f8fd');
    grad.addColorStop(1, '#9cd8ee');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export interface MaterialLibrary {
  textured: Record<MaterialId, THREE.Material>;
  shaded: Record<MaterialId, THREE.Material>;
  hiddenLine: THREE.Material;
  xray: Record<MaterialId, THREE.Material>;
}

export function getStyledMaterial(
  library: MaterialLibrary,
  id: MaterialId,
  viewStyle: ViewStyle
): THREE.Material {
  if (viewStyle === 'hiddenLine') return library.hiddenLine;
  if (viewStyle === 'xray') return library.xray[id] || library.xray.plaster;
  if (viewStyle === 'shaded') return library.shaded[id] || library.shaded.plaster;
  return library.textured[id] || library.textured.plaster;
}

export function setMaterialLibrarySectionCut(
  library: MaterialLibrary,
  active: boolean
): void {
  const targetSide = active ? THREE.DoubleSide : THREE.FrontSide;
  if (library.hiddenLine.side !== targetSide) {
    library.hiddenLine.side = targetSide;
    library.hiddenLine.needsUpdate = true;
  }
  for (const mat of Object.values(library.textured)) {
    if (mat.side !== targetSide) {
      mat.side = targetSide;
      mat.needsUpdate = true;
    }
  }
  for (const mat of Object.values(library.shaded)) {
    if (mat.side !== targetSide) {
      mat.side = targetSide;
      mat.needsUpdate = true;
    }
  }
}

export function createMaterialLibrary(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean
): { library: MaterialLibrary; dispose: () => void } {
  const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  const textures: THREE.CanvasTexture[] = [];
  const materials: THREE.Material[] = [];

  const textured = {} as Record<MaterialId, THREE.Material>;
  const shaded = {} as Record<MaterialId, THREE.Material>;
  const xray = {} as Record<MaterialId, THREE.Material>;

  const hiddenLine = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  materials.push(hiddenLine);

  for (const spec of ARCHITECTURAL_MATERIALS) {
    // Shaded (flat color, no texture)
    const shadedMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.previewColor),
      roughness: spec.roughness,
      metalness: spec.metalness,
      transparent: spec.id === 'glass',
      opacity: spec.id === 'glass' ? 0.42 : 1.0,
      depthWrite: spec.id !== 'glass',
    });
    shaded[spec.id] = shadedMat;
    materials.push(shadedMat);

    // X-Ray translucent
    const xrayMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.previewColor),
      roughness: 0.7,
      metalness: 0.05,
      transparent: true,
      opacity: spec.id === 'glass' ? 0.2 : 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    xray[spec.id] = xrayMat;
    materials.push(xrayMat);

    // Textured PBR
    if (spec.id === 'glass') {
      const tex = createProceduralTexture('glass', maxAniso);
      textures.push(tex);
      const mat = new THREE.MeshPhysicalMaterial({
        map: tex,
        color: new THREE.Color('#c8eef9'),
        roughness: 0.08,
        metalness: 0.08,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.35,
      });
      textured[spec.id] = mat;
      materials.push(mat);
    } else if (spec.id === 'steel') {
      const tex = createProceduralTexture('steel', maxAniso);
      textures.push(tex);
      const mat = new THREE.MeshPhysicalMaterial({
        map: tex,
        roughness: spec.roughness,
        metalness: spec.metalness,
        anisotropy: isSoftwareGl ? 0 : 0.75,
      });
      textured[spec.id] = mat;
      materials.push(mat);
    } else {
      const tex = createProceduralTexture(spec.id, maxAniso);
      textures.push(tex);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: spec.roughness,
        metalness: spec.metalness,
      });
      textured[spec.id] = mat;
      materials.push(mat);
    }
  }

  return {
    library: { textured, shaded, hiddenLine, xray },
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
