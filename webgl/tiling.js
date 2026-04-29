// Lesson A — Infinite city via world-space tiling.
//
// Idea:
//   - The city is one finite tile (CITY_SIZE x CITY_SIZE on the XZ plane).
//   - Each frame we wrap the camera position back into the home tile using mod,
//     and bump an integer "homeTile" coordinate to remember which copy we're in.
//   - To hide the seam at the tile edges, we render the scene 9 times: once at
//     the home tile and once for each of the 8 neighbours, offset by +/-CITY_SIZE.
//   - Each tile coordinate (tileX, tileZ) seeds its own scene "flavor" so colors,
//     building heights, and pillar arrangement vary subtly between neighbours.
//     The road grid stays aligned, so streets line up across seams.
//
// Net effect: the player can walk forever in any direction; the world feels
// large and slowly changing, but is actually a small repeating tile with a
// per-tile remix.

import { CITY_SIZE, buildScene, tileFlavor } from './scene.js';
import { vec3 } from './mat4.js';
import { drawScene } from './render.js';

// Map a (tileX, tileZ) integer pair to a stable 32-bit seed.
function tileSeed(tx, tz) {
    // Cantor-like pairing, then a quick mix.
    let h = (tx | 0) * 73856093 ^ (tz | 0) * 19349663;
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
    return h >>> 0;
}

export function createTiledWorld(meshes) {
    // Cache built scenes by "tx,tz" key. Building a scene allocates a few hundred
    // small objects, so caching matters when the camera moves between tiles.
    const cache = new Map();

    function getTile(tx, tz) {
        const key = tx + ',' + tz;
        let entry = cache.get(key);
        if (!entry) {
            const flavor = tileFlavor(tileSeed(tx, tz));
            entry = { scene: buildScene(meshes, flavor), flavor };
            cache.set(key, entry);
            // Cheap LRU-ish cap so we don't grow forever.
            if (cache.size > 64) {
                const first = cache.keys().next().value;
                cache.delete(first);
            }
        }
        return entry;
    }

    // Camera bookkeeping: which integer tile is the camera "in"?
    const homeTile = { x: 0, z: 0 };
    const offset = vec3.create(0, 0, 0);

    function wrapCamera(camera) {
        const half = CITY_SIZE / 2;
        // Whenever the camera crosses +/- half-tile, shift it back and bump homeTile.
        while (camera.pos[0] >  half) { camera.pos[0] -= CITY_SIZE; homeTile.x += 1; }
        while (camera.pos[0] < -half) { camera.pos[0] += CITY_SIZE; homeTile.x -= 1; }
        while (camera.pos[2] >  half) { camera.pos[2] -= CITY_SIZE; homeTile.z += 1; }
        while (camera.pos[2] < -half) { camera.pos[2] += CITY_SIZE; homeTile.z -= 1; }
    }

    // Render an NxN neighborhood. The home tile is at offset (0,0); neighbours
    // are translated by (di*CITY_SIZE, 0, dj*CITY_SIZE).
    //
    // Radius = 2 (5x5 grid) so that flying up above the city doesn't reveal
    // the seam where rendered chunks end. The horizon fog hides everything
    // beyond. A larger radius costs more draws; 5x5 is comfortable on desktop.
    const RENDER_RADIUS = 2;
    function render(gl, program, u, t) {
        for (let di = -RENDER_RADIUS; di <= RENDER_RADIUS; di++) {
            for (let dj = -RENDER_RADIUS; dj <= RENDER_RADIUS; dj++) {
                const tile = getTile(homeTile.x + di, homeTile.z + dj);
                vec3.set(offset, di * CITY_SIZE, 0, dj * CITY_SIZE);
                const worldOffset = (di === 0 && dj === 0) ? null : offset;
                drawScene(gl, program, u, tile.scene, t, worldOffset);
            }
        }
    }

    // Convenience access: the home tile's scene (used by portals so they can be
    // anchored to a specific tile rather than the whole infinite world).
    function homeScene() { return getTile(homeTile.x, homeTile.z).scene; }

    return { wrapCamera, render, homeScene, homeTile };
}
