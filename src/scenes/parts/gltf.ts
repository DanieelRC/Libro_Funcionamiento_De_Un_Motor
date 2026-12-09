// Sustitución futura de una pieza procedural por un modelo glTF, sin tocar la escena:
// el cuerpo de la pieza (PartHandle.body) se vacía y recibe el modelo; nombre, ID,
// llamada, leyenda y raycasting siguen funcionando porque viven en la pieza, no en la malla.
import type * as THREE from 'three';
import type { SceneBase } from '../SceneBase';

export async function replacePartWithGltf(scene: SceneBase, partId: string, url: string): Promise<void> {
  const part = scene.parts.get(partId);
  if (!part) throw new Error(`Pieza desconocida: ${partId}`);
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().loadAsync(url);
  const anchor = part.anchor;
  part.body.clear();
  part.body.add(anchor, gltf.scene);
  scene.kit.inkify(gltf.scene, part.outline);
  gltf.scene.traverse((o: THREE.Object3D) => {
    if ((o as THREE.Mesh).isMesh && !o.userData.noInk) o.userData.partId = partId;
  });
}
