// SceneRegistry — lee scenes.json y crea bajo demanda la escena de una página (RF-03).
// Añadir una escena = una entrada en scenes.json + un builder registrado aquí; el lector no cambia.
import type { SceneDef } from '../types';
import type { SceneBase, SceneContext } from './SceneBase';
import { M01 } from './builders/m01';
import { M02 } from './builders/m02';
import { M03 } from './builders/m03';
import { M04 } from './builders/m04';
import { M05 } from './builders/m05';
import { M06 } from './builders/m06';
import { M07 } from './builders/m07';
import { M08 } from './builders/m08';
import { C01 } from './builders/c01';
import { C02 } from './builders/c02';
import { C03 } from './builders/c03';
import { C04 } from './builders/c04';

type Builder = new (ctx: SceneContext) => SceneBase;

const BUILDERS: Record<string, Builder> = {
  'M-01': M01,
  'M-02': M02,
  'M-03': M03,
  'M-04': M04,
  'M-05': M05,
  'M-06': M06,
  'M-07': M07,
  'M-08': M08,
  'C-01': C01,
  'C-02': C02,
  'C-03': C03,
  'C-04': C04,
};

export class SceneRegistry {
  readonly defs = new Map<string, SceneDef>();

  constructor(defs: SceneDef[]) {
    for (const d of defs) this.defs.set(d.id, d);
  }

  has(id: string): boolean {
    return this.defs.has(id) && id in BUILDERS;
  }

  create(id: string, ctx: Omit<SceneContext, 'def'>): SceneBase {
    const def = this.defs.get(id);
    const B = BUILDERS[id];
    if (!def || !B) throw new Error(`Escena no registrada: ${id}`);
    const scene = new B({ ...ctx, def });
    scene.build();
    return scene;
  }
}
