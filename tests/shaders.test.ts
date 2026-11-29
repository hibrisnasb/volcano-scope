import { describe, expect, it } from 'vitest';
import { SHADERS, assemble } from '../src/render/shaders';

describe('shaders', () => {
  it('resolves every include and keeps #version first', () => {
    for (const { vert, frag } of Object.values(SHADERS)) {
      for (const src of [vert, frag]) {
        expect(src.startsWith('#version 300 es')).toBe(true);
        expect(src).not.toMatch(/#include/);
      }
    }
    expect(SHADERS.lines.vert).toContain('float shade(');
    expect(SHADERS.ground.vert).toContain('vec3 world(');
  });
  it('rejects an unknown chunk', () => {
    expect(() => assemble('#include <nope>')).toThrow(/unknown shader chunk/);
  });
});
