// Procedural city scene.
//
// Teaching notes:
//   - The "scene" is just a plain array of draw items: { mesh, color, transform, animator }.
//   - Layout is a square grid of CITY.blocks x CITY.blocks blocks. Roads run along the
//     boundaries; the center block is reserved as a "central park" with animated
//     primitives and pillar landmarks.
//   - All randomness goes through a seeded RNG so each tile in the LessonA infinite
//     world can have its own deterministic personality.

import { vec3 } from './mat4.js';

export const CITY = {
    blocks: 7,
    blockSize: 60,
    roadWidth: 6,
    alleyWidth: 3,
    sidewalkInset: 1.2,
};
export const CITY_SIZE = CITY.blocks * CITY.blockSize; // outer footprint of one tile
export const GROUND_SIZE = CITY_SIZE + 200;

const COLOR_GRASS  = new Float32Array([0.27, 0.58, 0.28]);
const COLOR_ROAD   = new Float32Array([0.32, 0.32, 0.34]);
const COLOR_ALLEY  = new Float32Array([0.42, 0.42, 0.44]);
const COLOR_PILLAR = new Float32Array([0.85, 0.82, 0.7]);

// --- Tiny seeded RNG (mulberry32) ------------------------------------------
// Deterministic so that tile (i, j) always looks the same across frames/reloads,
// but each tile gets its own sub-personality based on the seed we feed in.
export function makeRng(seed) {
    let s = seed >>> 0;
    return function rng() {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function rand(rng, min, max) { return min + rng() * (max - min); }

function hslToRgb(h, s, l) {
    const k = (n) => (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return new Float32Array([f(0), f(8), f(4)]);
}
function randColor(rng) {
    return hslToRgb(rng(), 0.55 + rng() * 0.3, 0.5 + rng() * 0.15);
}

// --- Per-tile variation ----------------------------------------------------
// Each tile of the infinite world picks a small "flavor" so the player can
// notice subtle differences after walking far enough, without the loop being
// blatant. All flavors share the same road grid + park position.
export function tileFlavor(seed) {
    const rng = makeRng(seed ^ 0x9E3779B9);
    return {
        rng,
        // Slight tint shift on the grass: greener / yellower / bluer.
        grassTint: new Float32Array([
            COLOR_GRASS[0] + rand(rng, -0.04, 0.04),
            COLOR_GRASS[1] + rand(rng, -0.05, 0.05),
            COLOR_GRASS[2] + rand(rng, -0.03, 0.03),
        ]),
        // Buildings get pushed slightly taller or shorter overall.
        heightBias:  rand(rng, 0.85, 1.20),
        // Roof palette swings warm vs cool.
        roofWarm:    rng() < 0.5,
        // Pillar count in the park (5..7).
        pillarCount: 5 + Math.floor(rng() * 3),
        // Whether the pillar ring is rotated 30°.
        pillarOffset: rng() < 0.5 ? 0 : Math.PI / 6,
    };
}

// --- Scene builder ---------------------------------------------------------
function pushBox(scene, mesh, color, cx, cy, cz, sx, sy, sz) {
    scene.push({
        mesh, color,
        transform: {
            pos:   vec3.create(cx, cy, cz),
            rot:   vec3.create(0, 0, 0),
            scale: vec3.create(sx, sy, sz),
        },
        animator: null,
    });
}

function buildingColor(rng) {
    const palettes = [
        [0.55, 0.50, 0.45], [0.62, 0.58, 0.50], [0.70, 0.45, 0.38],
        [0.45, 0.48, 0.55], [0.50, 0.55, 0.60], [0.65, 0.60, 0.55],
        [0.40, 0.42, 0.45], [0.58, 0.52, 0.42], [0.48, 0.40, 0.36],
    ];
    const c = palettes[Math.floor(rng() * palettes.length)];
    const j = 0.06;
    return new Float32Array([
        Math.max(0, Math.min(1, c[0] + rand(rng, -j, j))),
        Math.max(0, Math.min(1, c[1] + rand(rng, -j, j))),
        Math.max(0, Math.min(1, c[2] + rand(rng, -j, j))),
    ]);
}

function roofColor(rng, warm) {
    if (warm) return new Float32Array([rand(rng, 0.30, 0.45), rand(rng, 0.15, 0.22), rand(rng, 0.10, 0.16)]);
    return new Float32Array([rand(rng, 0.18, 0.28), rand(rng, 0.20, 0.30), rand(rng, 0.28, 0.40)]);
}

function addBuilding(scene, meshes, rng, flavor, cx, cz, footprintX, footprintZ, height) {
    pushBox(scene, meshes.unitCube, buildingColor(rng), cx, height / 2, cz, footprintX, height, footprintZ);
    const roofH = Math.max(2, Math.min(footprintX, footprintZ) * rand(rng, 0.35, 0.65));
    scene.push({
        mesh: meshes.unitPyramid,
        color: roofColor(rng, flavor.roofWarm),
        transform: {
            pos:   vec3.create(cx, height + 0.02, cz),
            rot:   vec3.create(0, 0, 0),
            scale: vec3.create(footprintX * 1.02, roofH, footprintZ * 1.02),
        },
        animator: null,
    });
}

function addBuildingsForBlock(scene, meshes, rng, flavor, blockCenterX, blockCenterZ, isPark) {
    if (isPark) return;

    const half = CITY.blockSize / 2 - CITY.roadWidth / 2 - CITY.sidewalkInset;
    const alleyAxis = (Math.floor(blockCenterX + blockCenterZ) & 1) === 0 ? 'x' : 'z';
    const halfAlley = CITY.alleyWidth / 2;

    if (alleyAxis === 'x') {
        pushBox(scene, meshes.unitCube, COLOR_ALLEY,
            blockCenterX, 0.06, blockCenterZ, half * 2, 0.12, CITY.alleyWidth);
    } else {
        pushBox(scene, meshes.unitCube, COLOR_ALLEY,
            blockCenterX, 0.06, blockCenterZ, CITY.alleyWidth, 0.12, half * 2);
    }

    for (const sign of [-1, 1]) {
        const stripLen = half * 2;
        const stripDepth = half - halfAlley;
        const stripCenterPerp = sign * (halfAlley + stripDepth / 2);
        const minWidth = 6, maxWidth = 12;
        const targetCount = Math.max(2, Math.floor(stripLen / rand(rng, minWidth, maxWidth)));
        const cellLen = stripLen / targetCount;

        for (let i = 0; i < targetCount; i++) {
            const along = -stripLen / 2 + cellLen * (i + 0.5);
            const padAlong = rand(rng, 0.4, 1.2);
            const padPerp  = rand(rng, 0.4, 1.0);
            const fpAlong = Math.max(2, cellLen - padAlong * 2);
            const fpPerp  = Math.max(3, stripDepth - padPerp * 2);
            const height  = rand(rng, 8, 28) * flavor.heightBias;

            let bx, bz, sx, sz;
            if (alleyAxis === 'x') {
                bx = blockCenterX + along; bz = blockCenterZ + stripCenterPerp;
                sx = fpAlong;              sz = fpPerp;
            } else {
                bx = blockCenterX + stripCenterPerp; bz = blockCenterZ + along;
                sx = fpPerp;                         sz = fpAlong;
            }
            addBuilding(scene, meshes, rng, flavor, bx, bz, sx, sz, height);
        }
    }
}

function buildCity(scene, meshes, flavor) {
    const rng = flavor.rng;
    const n = CITY.blocks;
    const bs = CITY.blockSize;
    const halfWorld = (n * bs) / 2;
    const rw = CITY.roadWidth;
    const roadLen = n * bs;

    for (let i = 0; i <= n; i++) {
        pushBox(scene, meshes.unitCube, COLOR_ROAD, -halfWorld + i * bs, 0.04, 0, rw, 0.08, roadLen);
    }
    for (let j = 0; j <= n; j++) {
        pushBox(scene, meshes.unitCube, COLOR_ROAD, 0, 0.04, -halfWorld + j * bs, roadLen, 0.08, rw);
    }

    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            const cx = -halfWorld + bs / 2 + i * bs;
            const cz = -halfWorld + bs / 2 + j * bs;
            const isPark = i === Math.floor(n / 2) && j === Math.floor(n / 2);
            addBuildingsForBlock(scene, meshes, rng, flavor, cx, cz, isPark);
        }
    }
}

function buildCentralPark(scene, meshes, flavor) {
    const rng = flavor.rng;
    const meshList = [meshes.cube, meshes.sphere, meshes.cylinder];
    const count = 24;
    const parkRadius = CITY.blockSize / 2 - CITY.roadWidth - 4;
    for (let i = 0; i < count; i++) {
        const mesh = meshList[i % meshList.length];
        const angle = (i / count) * Math.PI * 2;
        const radius = 6 + (i % 4) * (parkRadius - 6) / 4;
        const basePos = vec3.create(
            Math.cos(angle) * radius + rand(rng, -1.5, 1.5),
            rand(rng, 0.5, 4.5),
            Math.sin(angle) * radius + rand(rng, -1.5, 1.5),
        );
        const scale = rand(rng, 0.6, 1.8);
        const phase = rng() * Math.PI * 2;
        const spinX = rand(rng, -0.8, 0.8);
        const spinY = rand(rng, -1.2, 1.2);
        const spinZ = rand(rng, -0.6, 0.6);
        const bobAmp = rand(rng, 0.0, 1.6);
        const bobFreq = rand(rng, 0.4, 1.5);

        scene.push({
            mesh,
            color: randColor(rng),
            transform: {
                pos: vec3.create(basePos[0], basePos[1], basePos[2]),
                rot: vec3.create(0, 0, 0),
                scale: vec3.create(scale, scale, scale),
            },
            animator: (t, xf) => {
                xf.pos[0] = basePos[0];
                xf.pos[1] = basePos[1] + Math.sin(t * bobFreq + phase) * bobAmp;
                xf.pos[2] = basePos[2];
                xf.rot[0] = t * spinX;
                xf.rot[1] = t * spinY + phase;
                xf.rot[2] = t * spinZ;
            },
        });
    }

    for (let i = 0; i < flavor.pillarCount; i++) {
        const a = (i / flavor.pillarCount) * Math.PI * 2 + flavor.pillarOffset;
        const r = Math.min(parkRadius - 2, 22);
        scene.push({
            mesh: meshes.cylinder,
            color: COLOR_PILLAR,
            transform: {
                pos: vec3.create(Math.cos(a) * r, 4, Math.sin(a) * r),
                rot: vec3.create(0, 0, 0),
                scale: vec3.create(1.2, 4, 1.2),
            },
            animator: null,
        });
    }
}

// Build a complete scene array for a single tile, given a flavor seed.
export function buildScene(meshes, flavor) {
    const scene = [];
    // Ground covers the tile (plus a buffer if this is the home tile; tiling will
    // hide the seam either way because neighbor tiles draw their own ground).
    scene.push({
        mesh: meshes.plane,
        color: flavor.grassTint,
        transform: { pos: vec3.create(0, 0, 0), rot: vec3.create(0, 0, 0), scale: vec3.create(1, 1, 1) },
        animator: null,
    });
    buildCity(scene, meshes, flavor);
    buildCentralPark(scene, meshes, flavor);
    return scene;
}
