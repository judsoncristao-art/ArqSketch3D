import * as THREE from 'three';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { CadSceneState } from '../types/cad';

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeFileBase(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/gi, '_')
      .replace(/^_+|_+$/g, '') || 'projeto_arqsketch'
  );
}

export function exportModelOBJ(modelGroup: THREE.Group, projectName: string) {
  const exporter = new OBJExporter();
  const exportClone = new THREE.Group();
  modelGroup.children.forEach((child) => {
    const cloned = child.clone();
    const toRemove: THREE.Object3D[] = [];
    cloned.traverse((obj) => {
      if ((obj as THREE.LineSegments).isLineSegments || (obj as THREE.Line).isLine) {
        toRemove.push(obj);
      }
    });
    toRemove.forEach((o) => o.parent?.remove(o));
    exportClone.add(cloned);
  });
  const result = exporter.parse(exportClone);
  const blob = new Blob([result], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFileBase(projectName)}.obj`);
}

export function exportModelGLTF(modelGroup: THREE.Group, projectName: string) {
  const exporter = new GLTFExporter();
  const exportClone = new THREE.Group();
  modelGroup.children.forEach((child) => {
    const cloned = child.clone();
    const toRemove: THREE.Object3D[] = [];
    cloned.traverse((obj) => {
      if ((obj as THREE.LineSegments).isLineSegments || (obj as THREE.Line).isLine) {
        toRemove.push(obj);
      }
    });
    toRemove.forEach((o) => o.parent?.remove(o));
    exportClone.add(cloned);
  });
  exporter.parse(
    exportClone,
    (gltf) => {
      const json = JSON.stringify(gltf, null, 2);
      const blob = new Blob([json], { type: 'model/gltf+json' });
      triggerBlobDownload(blob, `${sanitizeFileBase(projectName)}.gltf`);
    },
    (err) => {
      console.error('Erro ao exportar GLTF:', err);
    },
    { binary: false }
  );
}

export function exportProjectFile(state: CadSceneState) {
  const payload = JSON.stringify(
    {
      format: 'arqsketch-v2',
      exportedAt: new Date().toISOString(),
      scene: state,
    },
    null,
    2
  );
  const blob = new Blob([payload], { type: 'application/json' });
  triggerBlobDownload(blob, `${sanitizeFileBase(state.projectName)}.json`);
}

export function exportRenderPNG(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  projectName: string,
  helperObjects: THREE.Object3D[] = []
) {
  const prevVis = helperObjects.map((obj) => obj.visible);
  helperObjects.forEach((obj) => {
    obj.visible = false;
  });

  renderer.render(scene, camera);
  renderer.domElement.toBlob((blob) => {
    helperObjects.forEach((obj, idx) => {
      obj.visible = prevVis[idx];
    });
    renderer.render(scene, camera);
    if (blob) {
      triggerBlobDownload(blob, `${sanitizeFileBase(projectName)}_captura.png`);
    }
  }, 'image/png');
}
