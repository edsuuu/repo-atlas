import { Vector3 } from 'three';
import type { City } from './city.ts';
import { RECT_SIZE } from './layout.ts';

export type CameraRig = { frame(node: number, animate: boolean): void };

const UP = new Vector3(0, 1, 0);
const PAN_STEP = 0.08;
const TURN_STEP = Math.PI / 12;
const ZOOM_STEP = 0.8;
const BUILDING_TOP = 72;
const PIN_TOP = 135;
const MIN_SIDE = 120;
const MARGIN = 0.9;

// Passos para a frente e para o lado, giro e aproximação de cada tecla.
const MOVES: Record<string, [forward: number, side: number, turn: number, zoom: number]> = {
  w: [1, 0, 0, 1], arrowup: [1, 0, 0, 1], s: [-1, 0, 0, 1], arrowdown: [-1, 0, 0, 1],
  a: [0, -1, 0, 1], arrowleft: [0, -1, 0, 1], d: [0, 1, 0, 1], arrowright: [0, 1, 0, 1],
  q: [0, 0, -1, 1], e: [0, 0, 1, 1],
  '+': [0, 0, 0, ZOOM_STEP], '=': [0, 0, 0, ZOOM_STEP], '-': [0, 0, 0, 1 / ZOOM_STEP], _: [0, 0, 0, 1 / ZOOM_STEP],
};

export function createCamera(city: City, canvas: HTMLCanvasElement, rects: Float32Array): CameraRig {
  const { camera, controls } = city;
  let flight = 0;

  const stop = () => cancelAnimationFrame(flight);

  // Gasta o resto da inércia, para ela não empurrar a câmera depois de um salto.
  function settle(): void {
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = damping;
  }

  function move([forward, side, turn, zoom]: [number, number, number, number]): void {
    stop();
    settle();
    const offset = camera.position.clone().sub(controls.target);
    const step = offset.length() * PAN_STEP;
    const ahead = new Vector3(-offset.x, 0, -offset.z).normalize();
    const shift = ahead.clone().cross(UP).multiplyScalar(side * step).addScaledVector(ahead, forward * step);
    offset.applyAxisAngle(UP, turn * TURN_STEP);
    offset.setLength(Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.length() * zoom)));
    controls.target.add(shift);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  }

  // Mantém a direção do olhar e recua o mínimo para a base, os prédios e o alfinete caberem na tela.
  function frame(node: number, animate: boolean): void {
    stop();
    settle();
    const [x, z, width, depth, ground] = rects.subarray(node * RECT_SIZE, (node + 1) * RECT_SIZE);
    const middle = new Vector3(x + width / 2, ground, z + depth / 2);
    const target = middle.clone().setY(ground + BUILDING_TOP / 2);
    const toCamera = camera.position.clone().sub(controls.target).normalize();
    const right = UP.clone().cross(toCamera).normalize();
    const up = toCamera.clone().cross(right);
    const tanY = Math.tan((camera.fov * Math.PI) / 360) * MARGIN;
    const tanX = tanY * camera.aspect;

    const points = [middle.clone().setY(ground + PIN_TOP)];
    for (const alongX of [-0.5, 0.5]) {
      for (const alongZ of [-0.5, 0.5]) {
        const corner = new Vector3(middle.x + alongX * Math.max(width, MIN_SIDE), ground, middle.z + alongZ * Math.max(depth, MIN_SIDE));
        points.push(corner, corner.clone().setY(ground + BUILDING_TOP));
      }
    }
    const distance = points.reduce((farthest, point) => {
      const offset = point.sub(target);
      return Math.max(farthest, offset.dot(toCamera) + Math.max(Math.abs(offset.dot(right)) / tanX, Math.abs(offset.dot(up)) / tanY));
    }, controls.minDistance);
    const position = target.clone().addScaledVector(toCamera, Math.min(distance, controls.maxDistance));
    fly(position, target, animate ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fly')) : 0);
  }

  function fly(position: Vector3, target: Vector3, duration: number): void {
    const fromPosition = camera.position.clone();
    const fromTarget = controls.target.clone();
    let start = 0;
    const step = (now: number) => {
      start ||= now;
      const done = duration > 0 ? Math.min(1, (now - start) / duration) : 1;
      const eased = 1 - (1 - done) ** 3;
      camera.position.lerpVectors(fromPosition, position, eased);
      controls.target.lerpVectors(fromTarget, target, eased);
      controls.update();
      city.requestRender();
      if (done < 1) {
        flight = requestAnimationFrame(step);
      }
    };
    if (duration > 0) {
      flight = requestAnimationFrame(step);
    } else {
      step(0);
    }
  }

  controls.addEventListener('start', stop);
  document.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    const isOnMap = event.target === canvas || event.target === document.body;
    if (!isOnMap || event.ctrlKey || event.metaKey || event.altKey || !Object.hasOwn(MOVES, key)) {
      return;
    }
    event.preventDefault();
    move(MOVES[key]);
  });

  return { frame };
}
