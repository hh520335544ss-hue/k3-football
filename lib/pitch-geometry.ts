export interface PitchPoint {
  x: number;
  y: number;
}

export const PITCH = {
  length: 105,
  width: 68,
  penaltyDepth: 16.5,
  penaltyWidth: 40.32,
  goalAreaDepth: 5.5,
  goalAreaWidth: 18.32,
  goalWidth: 7.32,
  goalHeight: 2.44,
  goalDepth: 2.2,
  penaltySpot: 11,
  circleRadius: 9.15,
  cornerRadius: 1,
};

export const PITCH_VIEW = { width: 1280, height: 720 };

/**
 * White pitch corners measured on stadium-3d-backdrop.jpg (1280×720).
 * Far touchline sits at y≈202, near touchline at y≈589.
 */
export const PITCH_CORNERS = {
  farLeft: { x: 289, y: 202 },
  farRight: { x: 990, y: 202 },
  nearRight: { x: 1278, y: 589 },
  nearLeft: { x: 2, y: 589 },
};

type Homography = [number, number, number, number, number, number, number, number];

function solveHomography(): Homography {
  const src = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const dst = [PITCH_CORNERS.farLeft, PITCH_CORNERS.farRight, PITCH_CORNERS.nearRight, PITCH_CORNERS.nearLeft];
  const matrix: number[][] = [];
  const rhs: number[] = [];
  for (let i = 0; i < 4; i += 1) {
    const u = src[i].x;
    const v = src[i].y;
    const x = dst[i].x;
    const y = dst[i].y;
    matrix.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    rhs.push(x);
    matrix.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    rhs.push(y);
  }
  const n = 8;
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(matrix[row][col]) > Math.abs(matrix[pivot][col])) pivot = row;
    }
    [matrix[col], matrix[pivot]] = [matrix[pivot], matrix[col]];
    [rhs[col], rhs[pivot]] = [rhs[pivot], rhs[col]];
    const div = matrix[col][col] || 1e-12;
    for (let k = col; k < n; k += 1) matrix[col][k] /= div;
    rhs[col] /= div;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = matrix[row][col];
      for (let k = col; k < n; k += 1) matrix[row][k] -= factor * matrix[col][k];
      rhs[row] -= factor * rhs[col];
    }
  }
  return rhs as Homography;
}

const HOMOGRAPHY = solveHomography();

function applyHomography(u: number, v: number): PitchPoint {
  const [h11, h12, h13, h21, h22, h23, h31, h32] = HOMOGRAPHY;
  const w = h31 * u + h32 * v + 1;
  return {
    x: (h11 * u + h12 * v + h13) / w,
    y: (h21 * u + h22 * v + h23) / w,
  };
}

/** Screen pixels per pitch-meter of height, larger toward the near touchline. */
export function heightScale(v: number): number {
  return 11 + 15 * v;
}

export function project(u: number, v: number, z = 0): PitchPoint {
  const ground = applyHomography(u, v);
  return {
    x: ground.x,
    y: ground.y - z * heightScale(v),
  };
}

export function polygonPoints(corners: Array<[number, number]>): string {
  return corners
    .map(([u, v]) => {
      const point = project(u, v);
      return `${point.x.toFixed(2)},${point.y.toFixed(2)}`;
    })
    .join(" ");
}

export function metersU(meters: number): number {
  return meters / PITCH.length;
}

export function projectedPath(points: Array<{ u: number; v: number; z?: number }>): string {
  return points
    .map((point, index) => {
      const projected = project(point.u, point.v, point.z ?? 0);
      return `${index === 0 ? "M" : "L"}${projected.x.toFixed(2)},${projected.y.toFixed(2)}`;
    })
    .join(" ");
}
