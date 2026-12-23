import {
  BoxGeometry, Color, DirectionalLight, HemisphereLight, InstancedMesh, Matrix4, MeshLambertMaterial, PerspectiveCamera, Scene, WebGLRenderer,
} from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { CITY_SIDE, RECT_SIZE } from './layout.ts';
import type { Model } from './model.ts';

export type City = { camera: PerspectiveCamera; instances: number; frameMs: number[]; requestRender(): void };

const BUILDING_HEIGHT = 6;
const FOOTPRINT = 0.9;
const MAX_FRAMES = 120;

export function createCity(canvas: HTMLCanvasElement, model: Model, rects: Float32Array): City {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const styles = getComputedStyle(document.documentElement);
  const token = (name: string) => new Color(styles.getPropertyValue(name).trim());

  const scene = new Scene();
  scene.background = token('--ground-b');
  const sun = new DirectionalLight(0xffffff, 2);
  sun.position.set(0.5, 1, 0.8);
  const buildings = createBuildings(model, rects, token('--heat-2'));
  scene.add(new HemisphereLight(0xffffff, 0x888888, 2), sun, buildings);

  const camera = new PerspectiveCamera(45, 1, 1, CITY_SIDE * 10);
  camera.position.set(0, CITY_SIDE * 0.95, CITY_SIDE * 0.85);
  const controls = new MapControls(camera, canvas);
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minDistance = 10;
  controls.maxDistance = CITY_SIDE * 3;
  controls.enableDamping = !matchMedia('(prefers-reduced-motion: reduce)').matches;

  const frameMs: number[] = [];
  let isScheduled = false;
  let previousFrame = 0;

  const requestRender = (): void => {
    if (!isScheduled) {
      isScheduled = true;
      requestAnimationFrame(renderFrame);
    }
  };
  const renderFrame = (now: number): void => {
    isScheduled = false;
    controls.update();
    renderer.render(scene, camera);
    if (previousFrame > 0) {
      frameMs.push(now - previousFrame);
      frameMs.splice(0, frameMs.length - MAX_FRAMES);
    }
    previousFrame = isScheduled ? now : 0;
  };

  controls.addEventListener('change', requestRender);
  new ResizeObserver(() => {
    const { clientWidth, clientHeight } = canvas;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / Math.max(1, clientHeight);
    camera.updateProjectionMatrix();
    requestRender();
  }).observe(canvas);

  return { camera, instances: buildings.count, frameMs, requestRender };
}

function createBuildings(model: Model, rects: Float32Array, color: Color): InstancedMesh {
  const files: number[] = [];
  model.atlas.nodes.forEach((node, index) => {
    if (!node.dir) {
      files.push(index);
    }
  });
  const buildings = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial({ color }), files.length);
  const matrix = new Matrix4();
  files.forEach((node, instance) => {
    const [x, z, width, depth, ground] = rects.subarray(node * RECT_SIZE, (node + 1) * RECT_SIZE);
    matrix.makeScale(width * FOOTPRINT, BUILDING_HEIGHT, depth * FOOTPRINT);
    matrix.setPosition(x + width / 2, ground + BUILDING_HEIGHT / 2, z + depth / 2);
    buildings.setMatrixAt(instance, matrix);
  });
  return buildings;
}
