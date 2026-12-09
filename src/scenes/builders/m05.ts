// M-05 — El carburador: cámara del flotador, flotador, aguja, chorro, entrada de aire y mariposa.
import * as THREE from 'three';
import gsap from 'gsap';
import { SceneBase } from '../SceneBase';
import { at, cyl, group, halfTube } from '../parts/primitives';

const CH_X = -0.22;
const AIR_Y = 0.3;
const JET_X = 0.12;

export class M05 extends SceneBase {
  private throttle!: THREE.Group;
  private floatG!: THREE.Group;
  private needleG!: THREE.Group;
  private fuel!: THREE.Mesh;
  private open = { a: 1 }; // 0 cerrado – 1 abierto
  private level = 0.24;
  private noFloat = false;

  build(): void {
    const k = this.kit;
    this.model.add(k.contactShadow(0.78, 0.36));
    this.addDecor(k.base(0.78, 0.36));

    // 1 Cámara del flotador (en corte) con su gasolina.
    const chamber = group(k.cutRing(0.07, 0.085, 0.05, 0.4), k.cutRing(0.001, 0.085, 0.035, 0.05), k.cutRing(0.012, 0.085, 0.4, 0.42));
    chamber.position.x = CH_X;
    this.fuel = this.mesh(new THREE.CylinderGeometry(0.069, 0.069, 1, 32, 1, false, Math.PI / 4, Math.PI * 1.5), '#cfdcf2');
    this.fuel.userData.noInk = true;
    chamber.add(this.fuel);
    // tubo de llegada desde el tanque
    chamber.add(at(this.mesh(cyl(0.01, 0.1, 'y', 10), '#ecebe7'), 0, 0.47, 0));
    this.addPart('chamber', chamber, new THREE.Vector3(-0.085, 0.3, 0.03));

    // 2 Flotador y 3 válvula de aguja (sube y baja con la gasolina).
    this.floatG = group(this.mesh(cyl(0.05, 0.05, 'y', 28), '#f4f2ec'));
    this.floatG.position.set(CH_X, this.level, 0);
    this.addPart('float', this.floatG, new THREE.Vector3(0.05, 0, 0.02));
    this.needleG = group(
      at(this.mesh(cyl(0.004, 0.14, 'y', 8)), 0, 0.07, 0),
      at(this.mesh(new THREE.ConeGeometry(0.012, 0.03, 12)), 0, 0.15, 0),
    );
    this.needleG.position.set(CH_X, this.level + 0.025, 0);
    this.addPart('needle', this.needleG, new THREE.Vector3(0.015, 0.13, 0));

    // 4 Chorro: tubo desde el fondo de la cámara hasta el paso del aire.
    const feed = new THREE.CatmullRomCurve3([new THREE.Vector3(CH_X + 0.08, 0.08, 0), new THREE.Vector3(JET_X, 0.08, 0)]);
    const jet = group(
      this.mesh(new THREE.TubeGeometry(feed, 12, 0.012, 8), '#ecebe7'),
      at(this.mesh(cyl(0.012, 0.2, 'y', 12), '#ecebe7'), JET_X, 0.18, 0),
      at(this.mesh(cyl(0.006, 0.02, 'y', 10), '#d6d3cb'), JET_X, 0.29, 0),
    );
    this.addPart('jet', jet, new THREE.Vector3(JET_X + 0.015, 0.2, 0));

    // 5 Entrada de aire: conducto en corte con estrechamiento (venturi) junto al chorro.
    const air = group();
    const segs: [number, number, number][] = [
      [-0.06, JET_X - 0.06, 0.06],
      [JET_X - 0.06, JET_X + 0.06, 0.045],
      [JET_X + 0.06, 0.46, 0.06],
    ];
    for (const [x0, x1, r] of segs) {
      const c = new THREE.LineCurve3(new THREE.Vector3(x0, AIR_Y, 0), new THREE.Vector3(x1, AIR_Y, 0));
      const m = new THREE.Mesh(k.disposer.track(halfTube(c, r, 8, 12)), k.toon('#f6f4ef', true));
      m.userData.noInk = true;
      air.add(m);
    }
    air.add(at(this.mesh(cyl(0.075, 0.012, 'x', 28)), -0.06, AIR_Y, 0));
    // soporte del conducto
    air.add(at(this.mesh(new THREE.BoxGeometry(0.03, AIR_Y - 0.1, 0.06), '#f1efe9'), 0.38, 0.035 + (AIR_Y - 0.1) / 2, -0.04));
    this.addPart('air', air, new THREE.Vector3(0.0, AIR_Y + 0.07, -0.02));

    // 6 Mariposa del acelerador.
    this.throttle = group(this.mesh(cyl(0.056, 0.006, 'x', 28)), this.mesh(cyl(0.005, 0.14, 'z', 8), '#d6d3cb'));
    this.throttle.position.set(0.33, AIR_Y, 0);
    this.addPart('throttle', this.throttle, new THREE.Vector3(0, 0.065, 0));

    this.addFlowsFromDef();
    this.onMode(this.mode, false);
  }

  protected override onMode(mode: string, animate: boolean): void {
    const a = mode === 'open' ? 1 : 0;
    gsap.killTweensOf(this.open);
    if (animate) gsap.to(this.open, { a, duration: 0.9, ease: 'power2.inOut' });
    else this.open.a = a;
  }

  protected override onRemoved(id: string, removed: boolean): void {
    if (id === 'float') this.noFloat = removed;
  }

  protected override flowGate(id: string): number {
    if (id === 'feed') return this.noFloat ? 1 : THREE.MathUtils.clamp((0.25 - this.level) / 0.02, 0, 1);
    return 0.15 + 0.85 * this.open.a;
  }

  protected animate(dt: number): void {
    // Consumo según el acelerador; el flotador abre la aguja cuando el nivel baja.
    const use = (0.004 + 0.02 * this.open.a) * dt;
    const needleOpen = this.noFloat ? 1 : THREE.MathUtils.clamp((0.25 - this.level) / 0.02, 0, 1);
    this.level += needleOpen * 0.03 * dt - use;
    this.level = THREE.MathUtils.clamp(this.level, 0.2, this.noFloat ? 0.38 : 0.255);
    this.floatG.position.y = this.level;
    this.needleG.position.y = this.noFloat ? 0.22 : this.level + 0.025;
    const h = this.level - 0.05;
    this.fuel.scale.y = h;
    this.fuel.position.y = 0.05 + h / 2;
    this.throttle.rotation.z = this.open.a * (Math.PI / 2 - 0.15);
  }
}
