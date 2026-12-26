// HIGHLINE: who waits on the course when it is climbed with enemies (docs/highline). Guards stand on the broad roofs, where there is
// room to fight; drones hang in the air beside the narrow ways, never over them. A post is awake while the climber's last checkpoint
// lies between `from` and `to`, so at most one stretch fights back at a time.
import type { PostDef } from './MapDef';

export const POSTS: readonly PostDef[] = [
  // guards, in the order of the way
  { kind: 'guard', pos: [-30.4, 9, -2.4], yawDeg: -90, from: 3, to: 4 }, // roof B, on the upper deck
  { kind: 'guard', pos: [-28.2, 11, -35], yawDeg: 180, from: 5, to: 5 }, // roof C
  { kind: 'guard', pos: [2.4, 20, -8.4], yawDeg: 90, from: 6, to: 6 }, // deck D
  { kind: 'guard', pos: [-34, 44, 9.4], yawDeg: -150, from: 10, to: 10 }, // roof E, on the upper deck
  // drones: middle of the line they follow the climber on, its direction and half its length
  { kind: 'drone', pos: [0, 8.6, -18], along: 'x', reach: 5, from: 1, to: 1 }, // north face
  { kind: 'drone', pos: [-16, 9, -17], along: 'x', reach: 4, from: 2, to: 2 }, // beam to roof B
  { kind: 'drone', pos: [-22.5, 12.6, -20], along: 'z', reach: 5, from: 4, to: 4 }, // hanging slabs
  { kind: 'drone', pos: [8, 31, -23], along: 'y', reach: 8, from: 6, to: 6 }, // rides along with the hoist
  { kind: 'drone', pos: [-19.5, 40.6, -2], along: 'z', reach: 3.4, from: 8, to: 8 }, // west beam
  { kind: 'drone', pos: [11, 53.4, 10], along: 'z', reach: 7, from: 13, to: 13 }, // jib of the crane
];
