/**
 * GLSL sources. The .glsl files are imported as text; `#include <common>` / `#include <shade>` lines are replaced by
 * the shared chunks, so each program is one complete source string.
 */
import common from './common.glsl?raw';
import groundFrag from './ground.frag.glsl?raw';
import groundVert from './ground.vert.glsl?raw';
import linesFrag from './lines.frag.glsl?raw';
import linesVert from './lines.vert.glsl?raw';
import myceliumFrag from './mycelium.frag.glsl?raw';
import myceliumVert from './mycelium.vert.glsl?raw';
import postFrag from './post.frag.glsl?raw';
import postVert from './post.vert.glsl?raw';
import shade from './shade.glsl?raw';

const CHUNKS: Record<string, string> = { common, shade };

export const assemble = (src: string): string =>
  src.replace(/^#include <(\w+)>$/gm, (_, name: string) => {
    const chunk = CHUNKS[name];
    if (chunk === undefined) throw new Error(`unknown shader chunk <${name}>`);
    return chunk;
  });

export const SHADERS = {
  lines: { vert: assemble(linesVert), frag: assemble(linesFrag) },
  ground: { vert: assemble(groundVert), frag: assemble(groundFrag) },
  post: { vert: assemble(postVert), frag: assemble(postFrag) },
  // mycelium strands are shaded as lit tubes
  mycelium: { vert: assemble(myceliumVert), frag: assemble(myceliumFrag) },
};
