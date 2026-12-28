import * as THREE from 'three';
import { HERO_IDS, HERO_MODELS, type HeroId } from './variants';

/** Render the cards once, using the existing WebGL context and a transparent render target. */
export function renderHeroPortraits(renderer: THREE.WebGLRenderer): Map<HeroId, string> {
  return renderPortraits(renderer, HERO_IDS.map(id => [id, HERO_MODELS[id]]));
}

export function renderPortraits<K>(
  renderer: THREE.WebGLRenderer, models: ReadonlyArray<readonly [K, () => THREE.Object3D]>, width = 256, height = 384,
): Map<K, string> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(width, height);
  const pixels = new Uint8Array(image.data.length);
  const target = new THREE.WebGLRenderTarget(width, height, { colorSpace: THREE.SRGBColorSpace });
  const oldTarget = renderer.getRenderTarget();
  const oldColor = renderer.getClearColor(new THREE.Color());
  const oldAlpha = renderer.getClearAlpha();

  const scene = new THREE.Scene();
  const sky = new THREE.HemisphereLight(0xfffbeb, 0xffe0c4, 2.2);
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.position.set(-3, 5, 4);
  scene.add(sky, sun);
  const camera = new THREE.OrthographicCamera(-0.76, 0.76, 1.14, -1.14, 0.1, 20);
  camera.position.set(2.15, 1.65, 6);
  camera.lookAt(0, 1, 0);

  const portraits = new Map<K, string>();
  try {
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    for (const [id, make] of models) {
      const model = make();
      scene.add(model);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
      for (let y = 0; y < height; y++) {
        const row = (height - 1 - y) * width * 4;
        image.data.set(pixels.subarray(row, row + width * 4), y * width * 4);
      }
      ctx.putImageData(image, 0, 0);
      portraits.set(id, canvas.toDataURL());
      scene.remove(model);
    }
  } finally {
    renderer.setRenderTarget(oldTarget);
    renderer.setClearColor(oldColor, oldAlpha);
    target.dispose();
  }
  return portraits;
}
