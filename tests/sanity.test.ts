import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

describe('sanity', () => {
  it('adds vectors', () => {
    const v = new THREE.Vector3(1, 2, 3).add(new THREE.Vector3(1, 1, 1));
    expect(v.toArray()).toEqual([2, 3, 4]);
  });
});
