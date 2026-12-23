import { Color, Group, QuadraticBezierCurve3, Vector3 } from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { Grouped } from './answers.ts';
import type { City } from './city.ts';
import { RECT_SIZE } from './layout.ts';
import type { Model } from './model.ts';

export type Arcs = { show(node: number, groups: { out: Grouped; in: Grouped }): number; repaint(): void };

export const MAX_ARCS = 40;

const SEGMENTS = 40;
const LIFT = 0.45;

// Saída em linha cheia, entrada tracejada. O arco cresce de quem importa para quem é importado.
export function createArcs(city: City, model: Model, rects: Float32Array, heights: Float32Array): Arcs {
  const onTop = { linewidth: 2, depthTest: false, depthWrite: false, transparent: true };
  // O halo da cor do papel separa o arco dos prédios escuros, como o halo dos nomes.
  const haloMaterial = new LineMaterial({ ...onTop, linewidth: 4 });
  const outMaterial = new LineMaterial(onTop);
  const inMaterial = new LineMaterial({ ...onTop, dashed: true, dashSize: 9, gapSize: 7 });
  const group = new Group();
  let lines: Line2[] = [];
  let growth = 0;
  city.scene.add(group);

  function repaint(): void {
    const styles = getComputedStyle(document.documentElement);
    // Tinta, e não petróleo: petróleo é o que marca a pessoa no mapa (alfinete e caminho).
    outMaterial.color = new Color(styles.getPropertyValue('--ink').trim());
    inMaterial.color = new Color(styles.getPropertyValue('--dep-in').trim());
    haloMaterial.color = new Color(styles.getPropertyValue('--paper').trim());
    city.requestRender();
  }

  // Sai do topo do prédio mais alto do alvo, para o arco não nascer dentro dele.
  function topOf(node: number): Vector3 {
    const [x, z, width, depth, ground] = rects.subarray(node * RECT_SIZE, (node + 1) * RECT_SIZE);
    const tallest = heights.subarray(node, model.end[node] + 1).reduce((max, height) => Math.max(max, height), 0);
    return new Vector3(x + width / 2, ground + tallest, z + depth / 2);
  }

  function createArc(from: Vector3, to: Vector3, material: LineMaterial): Line2 {
    const control = from.clone().lerp(to, 0.5).setY(Math.max(from.y, to.y) + from.distanceTo(to) * LIFT);
    const geometry = new LineGeometry();
    geometry.setPositions(new QuadraticBezierCurve3(from, control, to).getPoints(SEGMENTS).flatMap((point) => point.toArray()));
    const line = new Line2(geometry, material);
    line.computeLineDistances();
    line.frustumCulled = false;
    return line;
  }

  function grow(): void {
    const duration = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fly'));
    let start = 0;
    const step = (now: number) => {
      start ||= now;
      const done = duration > 0 ? Math.min(1, (now - start) / duration) : 1;
      for (const line of lines) {
        line.geometry.instanceCount = Math.ceil(SEGMENTS * done);
      }
      city.requestRender();
      if (done < 1) {
        growth = requestAnimationFrame(step);
      }
    };
    step(performance.now());
  }

  function show(node: number, groups: { out: Grouped; in: Grouped }): number {
    cancelAnimationFrame(growth);
    for (const line of lines) {
      line.geometry.dispose();
    }
    group.clear();
    // Meio a meio; a direção com poucos ramos cede o resto para a outra.
    const out = groups.out.slice(0, Math.max(MAX_ARCS / 2, MAX_ARCS - groups.in.length));
    const into = groups.in.slice(0, MAX_ARCS - out.length);
    const selected = topOf(node);
    lines = [
      ...out.map(([other]) => createArc(selected, topOf(other), outMaterial)),
      ...into.map(([other]) => createArc(topOf(other), selected, inMaterial)),
    ];
    for (const line of lines) {
      const halo = new Line2(line.geometry, haloMaterial);
      halo.frustumCulled = false;
      halo.renderOrder = -1;
      group.add(halo, line);
    }
    grow();
    return lines.length;
  }

  repaint();
  return { show, repaint };
}
