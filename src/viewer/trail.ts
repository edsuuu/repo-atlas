import { Color, type PerspectiveCamera, Vector3 } from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { City } from './city.ts';
import type { Model } from './model.ts';
import { findRoute, type Point } from './route.ts';

export type Trail = { show(walk: number[], selected: number): void; repaint(): void; placeSigns(camera: PerspectiveCamera): void };

// Passo curto: a linha cresce sem saltos e as esquinas saem arredondadas.
const STEP = 5;
const ABOVE_GROUND = 3;

// O passeio no chão: um caminho pelas ruas, de porta em porta, com uma placa numerada em cada parada.
export function createTrail(city: City, container: HTMLElement, model: Model, rects: Float32Array): Trail {
  const onTop = { depthTest: false, depthWrite: false, transparent: true };
  const pavement = new LineMaterial({ ...onTop, linewidth: 9 });
  const steps = new LineMaterial({ ...onTop, linewidth: 5, dashed: true, dashSize: 12, gapSize: 6 });
  let shown: number[] = [];
  let lines: Line2[] = [];
  let signs: { element: HTMLElement; spot: Vector3; reachedAt: number }[] = [];
  let growth = 0;
  let drawn = 0;

  function repaint(): void {
    const styles = getComputedStyle(document.documentElement);
    pavement.color = new Color(styles.getPropertyValue('--paper').trim());
    steps.color = new Color(styles.getPropertyValue('--accent').trim());
    city.requestRender();
  }

  function clear(): void {
    cancelAnimationFrame(growth);
    for (const line of lines) {
      line.geometry.dispose();
      city.scene.remove(line);
    }
    for (const { element } of signs) {
      element.remove();
    }
    lines = [];
    signs = [];
  }

  function show(walk: number[], selected: number): void {
    if (walk.join() !== shown.join()) {
      // Cheio, o passeio larga a primeira parada e anda uma posição: o resto continua no chão.
      const hasSlid = walk.slice(0, -1).join() === shown.slice(1).join();
      const kept = hasSlid ? walk.length - 1 : walk.findIndex((node, index) => node !== shown[index]);
      build(walk, kept < 0 ? walk.length : kept);
      shown = walk;
    }
    signs.forEach(({ element }, index) => element.classList.toggle('is-here', shown[index] === selected));
    city.requestRender();
  }

  // O trecho que já estava no chão fica; só o novo é desenhado andando.
  function build(walk: number[], kept: number): void {
    clear();
    if (walk.length < 2) {
      return;
    }
    const path: Vector3[] = [];
    walk.forEach((node, index) => {
      if (index > 0) {
        path.push(...pace(findRoute(model, rects, walk[index - 1], node)).slice(path.length === 0 ? 0 : 1));
      }
      const element = document.createElement('span');
      element.className = 'stop';
      element.textContent = String(index + 1);
      element.hidden = true;
      container.append(element);
      signs.push({ element, spot: new Vector3(), reachedAt: Math.max(0, path.length - 1) });
    });
    for (const sign of signs) {
      sign.spot.copy(path[sign.reachedAt]);
    }

    const geometry = new LineGeometry();
    geometry.setPositions(path.flatMap((point) => point.toArray()));
    lines = [pavement, steps].map((material, order) => {
      const line = new Line2(geometry, material);
      line.computeLineDistances();
      line.frustumCulled = false;
      line.renderOrder = order - 4;
      city.scene.add(line);
      return line;
    });
    const total = path.length - 1;
    grow(kept < 2 ? 0 : signs[Math.min(kept, signs.length) - 1].reachedAt, total, walk.length - Math.max(1, kept));
  }

  function grow(from: number, total: number, legs: number): void {
    const duration = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--walk')) * legs;
    let start = 0;
    const step = (now: number) => {
      start ||= now;
      // O relógio do quadro pode marcar antes do início: sem o piso, a última placa pisca.
      const done = duration > 0 ? Math.min(1, Math.max(0, now - start) / duration) : 1;
      drawn = from + Math.round((total - from) * done);
      for (const line of lines) {
        line.geometry.instanceCount = drawn;
      }
      city.requestRender();
      if (done < 1) {
        growth = requestAnimationFrame(step);
      }
    };
    step(performance.now());
  }

  // Pontos a cada passo, na altura da rua, com a média dos vizinhos para dobrar a esquina.
  function pace(route: Point[]): Vector3[] {
    const points = route.slice(0, 1);
    route.slice(1).forEach(([x, z], index) => {
      const [fromX, fromZ] = route[index];
      const count = Math.max(1, Math.round(Math.hypot(x - fromX, z - fromZ) / STEP));
      for (let step = 1; step <= count; step += 1) {
        points.push([fromX + ((x - fromX) * step) / count, fromZ + ((z - fromZ) * step) / count]);
      }
    });
    return points.map(([x, z], index) => {
      const [beforeX, beforeZ] = points[index - 1] ?? [x, z];
      const [afterX, afterZ] = points[index + 1] ?? [x, z];
      const isEnd = index === 0 || index === points.length - 1;
      return isEnd ? new Vector3(x, ABOVE_GROUND, z) : new Vector3((beforeX + x * 2 + afterX) / 4, ABOVE_GROUND, (beforeZ + z * 2 + afterZ) / 4);
    });
  }

  function placeSigns(camera: PerspectiveCamera): void {
    const { clientWidth, clientHeight } = container;
    for (const { element, spot, reachedAt } of signs) {
      const point = spot.clone().project(camera);
      element.hidden = reachedAt > drawn || point.z > 1 || Math.abs(point.x) > 1 || Math.abs(point.y) > 1;
      element.style.transform = `translate(${((point.x + 1) * clientWidth) / 2}px, ${((1 - point.y) * clientHeight) / 2}px) translate(-50%, -50%)`;
    }
  }

  repaint();
  return { show, repaint, placeSigns };
}
