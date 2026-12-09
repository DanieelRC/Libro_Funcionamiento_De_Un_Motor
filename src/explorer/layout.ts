// Medidas del coche del explorador (coordenadas locales: +x hacia el frente, +y arriba, +z a la derecha).
// Un solo lugar para que carrocería, compartimento del motor, interior del bloque y flujos coincidan.

export const GROUND = 0.03; // cara superior de la base del diorama
export const WHEEL_R = 0.15;
export const AXLE_Y = GROUND + WHEEL_R;
export const FRONT_AXLE_X = 0.48;
export const REAR_AXLE_X = -0.6;
export const TRACK_Z = 0.37;
export const BODY_Z = 0.39;
export const FLOOR_Y = 0.15;
export const HOOD_Y = 0.46;
export const HOOD_X0 = 0.3; // bisagra
export const HOOD_X1 = 0.9;

// Motor transversal de 4 cilindros
export const BLOCK = { x0: 0.5, x1: 0.7, y0: 0.18, y1: 0.33, z: 0.18 };
export const HEAD = { y0: 0.33, y1: 0.38, cover: 0.4 };
export const CYL_Z = [-0.135, -0.045, 0.045, 0.135];
export const BORE = 0.036;
export const CRANK_Y = 0.21;
export const STROKE_R = 0.025;
export const ROD_L = 0.07;
export const ENGINE_X = 0.6;
/** Codos a 0°, 180°, 180°, 0°; desfase del ciclo para el orden 1-3-4-2. */
export const THROW = [0, Math.PI, Math.PI, 0];
export const CYCLE_OFFSET = [0, 3 * Math.PI, Math.PI, 2 * Math.PI];
