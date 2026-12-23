import {
  BoxGeometry, Color, CylinderGeometry, DirectionalLight, EdgesGeometry, Group, HemisphereLight, InstancedMesh, LineBasicMaterial, LineSegments,
  Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Raycaster, Scene, SphereGeometry, Vector2, Vector3, type WebGLProgramParametersWithUniforms, WebGLRenderer,
} from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { CITY_SIDE, GROUND_STEP, isMerged, RECT_SIZE } from './layout.ts';
import type { Model } from './model.ts';
import { type ColorMode, recencyStops, topLangs } from './scales.ts';

export type City = {
  scene: Scene;
  camera: PerspectiveCamera;
  controls: MapControls;
  instances: number;
  frameMs: number[];
  pinHead: Vector3;
  setColorMode(mode: ColorMode): void;
  repaint(): void;
  pick(clientX: number, clientY: number): number;
  highlight(node: number): void;
  requestRender(): void;
};

const MAX_FRAMES = 120;
const MAX_GAP = 0.8;
const PIN_HEIGHT = 125;
const PIN_SCALE = 0.007;
const FIELD_OF_VIEW = 40;
const HOME_DIRECTION = new Vector3(0, 0.82, 0.57).normalize();
const HOME_ASPECT = 1.15;
const HOME_DISTANCE = CITY_SIDE * 1.5;
const HOME_TARGET = new Vector3(0, 0, 80);
// Quanto da altura do mapa a borda da frente da cidade ocupa na largura, na distância inicial.
const HOME_FRONT = 1.11;
const SUN_DIRECTION = new Vector3(0.5, 1, 0.8).normalize();
const SUN_LIGHT = 2;
// Sol e céu somam PI no telhado: a cor de cima do prédio sai igual à do token e à da legenda.
const SKY_LIGHT = Math.PI - SUN_LIGHT * SUN_DIRECTION.y;

export function createCity(
  canvas: HTMLCanvasElement, model: Model, rects: Float32Array, heights: Float32Array, legendRoom: number, onRender: (camera: PerspectiveCamera) => void,
): City {
  const { nodes } = model.repoMap;
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const files = [...nodes.keys()].filter((node) => !nodes[node].dir);
  const plates = [...nodes.keys()].filter((node) => nodes[node].dir && !isMerged(model, node));
  const edgeColor = { value: new Color() };
  const buildings = createBoxes(files.length);
  const grounds = createBoxes(plates.length);
  buildings.material.onBeforeCompile = (shader) => drawEdges(shader, edgeColor);
  const matrix = new Matrix4();
  files.forEach((node, instance) => {
    const [x, z, width, depth, ground] = rectOf(node);
    const gap = Math.min(MAX_GAP, Math.min(width, depth) * 0.1);
    matrix.makeScale(width - gap, heights[node], depth - gap);
    matrix.setPosition(x + width / 2, ground + heights[node] / 2, z + depth / 2);
    buildings.setMatrixAt(instance, matrix);
  });
  plates.forEach((node, instance) => {
    const [x, z, width, depth, ground] = rectOf(node);
    matrix.makeScale(width, GROUND_STEP, depth);
    matrix.setPosition(x + width / 2, ground - GROUND_STEP / 2, z + depth / 2);
    grounds.setMatrixAt(instance, matrix);
  });

  const sun = new DirectionalLight(0xffffff, SUN_LIGHT);
  sun.position.copy(SUN_DIRECTION);
  const marker = createMarker();
  const scene = new Scene();
  scene.add(new HemisphereLight(0xffffff, 0x808080, SKY_LIGHT), sun, grounds, buildings, marker.group);

  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 4, CITY_SIDE * 12);
  const controls = new MapControls(camera, canvas);
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minDistance = 20;
  controls.maxDistance = CITY_SIDE * 5;
  controls.enableDamping = !matchMedia('(prefers-reduced-motion: reduce)').matches;

  const heat = recencyStops(model);
  const langSlots = new Map(topLangs(model).map((lang, slot) => [lang, slot + 1]));
  const frameMs: number[] = [];
  let colorMode: ColorMode = 'recencia';
  let isScheduled = false;
  let isPlaced = false;
  let previousFrame = 0;

  function rectOf(node: number): Float32Array {
    return rects.subarray(node * RECT_SIZE, (node + 1) * RECT_SIZE);
  }

  function requestRender(): void {
    if (!isScheduled) {
      isScheduled = true;
      requestAnimationFrame(renderFrame);
    }
  }

  function renderFrame(now: number): void {
    isScheduled = false;
    controls.update();
    marker.keepSize(camera);
    renderer.render(scene, camera);
    onRender(camera);
    if (previousFrame > 0) {
      frameMs.push(now - previousFrame);
      frameMs.splice(0, frameMs.length - MAX_FRAMES);
    }
    previousFrame = isScheduled ? now : 0;
  }

  function repaint(): void {
    const styles = getComputedStyle(document.documentElement);
    const token = (name: string) => new Color(styles.getPropertyValue(name).trim());
    const groundColors = [token('--ground-a'), token('--ground-b')];
    const heatColors = [1, 2, 3, 4, 5].map((step) => token(`--heat-${step}`));
    const langColors = [token('--lang-other'), ...[1, 2, 3, 4, 5, 6, 7].map((slot) => token(`--lang-${slot}`))];
    scene.background = token('--paper');
    edgeColor.value = token('--paper');
    plates.forEach((node, instance) => grounds.setColorAt(instance, groundColors[(rectOf(node)[4] / GROUND_STEP) % 2]));
    files.forEach((node, instance) => {
      const color = colorMode === 'recencia' ? heatColors[heat[node]] : langColors[langSlots.get(nodes[node].lang) ?? 0];
      buildings.setColorAt(instance, color);
    });
    grounds.instanceColor!.needsUpdate = true;
    buildings.instanceColor!.needsUpdate = true;
    marker.paint(token('--ink'), token('--accent'), token('--paper'));
    requestRender();
  }

  function setColorMode(mode: ColorMode): void {
    colorMode = mode;
    repaint();
  }

  function pick(clientX: number, clientY: number): number {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    const raycaster = new Raycaster();
    raycaster.setFromCamera(new Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2), camera);
    const [hit] = raycaster.intersectObjects([buildings, grounds]);
    if (hit?.instanceId === undefined) {
      return -1;
    }
    return hit.object === buildings ? files[hit.instanceId] : plates[hit.instanceId];
  }

  function highlight(node: number): void {
    marker.group.visible = node >= 0;
    if (node >= 0) {
      const tallest = heights.subarray(node, model.end[node] + 1).reduce((max, height) => Math.max(max, height), 0);
      marker.place(rectOf(node), tallest);
    }
    requestRender();
  }

  controls.addEventListener('change', requestRender);
  function resize(): void {
    const { clientWidth, clientHeight } = canvas;
    if (clientWidth === 0 || clientHeight === 0) {
      return;
    }
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    if (!isPlaced) {
      isPlaced = true;
      // Com a legenda aberta, a cidade cabe no que sobra à direita dela: recua o que faltar e anda meia legenda para o lado.
      const recoil = Math.max(1, (HOME_ASPECT * clientHeight) / (clientWidth - legendRoom));
      const unitsPerPixel = (CITY_SIDE * recoil) / (HOME_FRONT * clientHeight);
      controls.target.copy(HOME_TARGET);
      controls.target.x = (-legendRoom / 2) * unitsPerPixel;
      camera.position.copy(HOME_DIRECTION).multiplyScalar(HOME_DISTANCE * recoil).add(controls.target);
    }
    requestRender();
  }
  // A primeira posição sai já aqui, para a seleção da URL poder enquadrar antes de o observador disparar.
  resize();
  new ResizeObserver(resize).observe(canvas);
  repaint();

  return { scene, camera, controls, instances: buildings.count, frameMs, pinHead: marker.head, setColorMode, repaint, pick, highlight, requestRender };
}

function createBoxes(count: number): InstancedMesh<BoxGeometry, MeshLambertMaterial> {
  return new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), count);
}

// Traço de um pixel nas arestas, para vizinhos da mesma cor não virarem um bloco só. Some quando o prédio é pequeno na tela.
function drawEdges(shader: WebGLProgramParametersWithUniforms, color: { value: Color }): void {
  shader.uniforms.edgeColor = color;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 boxPosition;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nboxPosition = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 boxPosition;\nuniform vec3 edgeColor;')
    .replace('#include <opaque_fragment>', `
      vec3 pixel = max(fwidth(boxPosition), 1e-6);
      vec3 inside = (0.5 - abs(boxPosition)) / pixel + step(pixel, vec3(1e-5)) * 1e3;
      float edge = 1.0 - smoothstep(0.5, 1.5, min(inside.x, min(inside.y, inside.z)));
      float size = 1.0 / max(pixel.x, max(pixel.y, pixel.z));
      outgoingLight = mix(outgoingLight, edgeColor, edge * 0.55 * smoothstep(6.0, 24.0, size));
      #include <opaque_fragment>`);
}

// Contorno em volta do nó e alfinete mais alto que qualquer prédio, desenhados por cima de tudo e com tamanho fixo na tela.
function createMarker() {
  const onTop = { depthTest: false, depthWrite: false, transparent: true };
  const outline = new LineSegments(new EdgesGeometry(new BoxGeometry(1, 1, 1)), new LineBasicMaterial(onTop));
  const stem = new Mesh(new CylinderGeometry(1, 1, 1, 8), new MeshBasicMaterial(onTop));
  const halo = new Mesh(new SphereGeometry(1, 24, 16), new MeshBasicMaterial(onTop));
  const ball = new Mesh(halo.geometry, stem.material);
  const group = new Group();
  const head = halo.position;
  [outline, stem, halo, ball].forEach((part, order) => {
    part.renderOrder = order + 1;
    part.frustumCulled = false;
  });
  group.add(outline, stem, halo, ball);
  group.visible = false;

  return {
    group,
    head,
    place([x, z, width, depth, ground]: Float32Array, height: number): void {
      outline.scale.set(width, height, depth);
      outline.position.set(x + width / 2, ground + height / 2, z + depth / 2);
      head.set(outline.position.x, ground + PIN_HEIGHT, outline.position.z);
      ball.position.copy(head);
      stem.position.set(head.x, ground + (height + PIN_HEIGHT) / 2, head.z);
      stem.scale.y = PIN_HEIGHT - height;
    },
    keepSize(camera: PerspectiveCamera): void {
      const size = camera.position.distanceTo(head) * PIN_SCALE;
      ball.scale.setScalar(size);
      halo.scale.setScalar(size * 1.3);
      stem.scale.x = size * 0.3;
      stem.scale.z = size * 0.3;
    },
    paint(ink: Color, accent: Color, paper: Color): void {
      outline.material.color = ink;
      stem.material.color = accent;
      halo.material.color = paper;
    },
  };
}
