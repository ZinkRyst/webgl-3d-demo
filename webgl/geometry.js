// Procedural mesh generators. Each returns { positions, normals, indices }
// as Float32Array / Uint16Array, ready to upload into WebGL buffers.

export function makeCube(size = 1) {
    const h = size / 2;
    // 6 faces * 4 verts; each face has its own normal so shading is flat.
    const faces = [
        // +X
        { n: [ 1,  0,  0], v: [[ h, -h, -h], [ h,  h, -h], [ h,  h,  h], [ h, -h,  h]] },
        // -X
        { n: [-1,  0,  0], v: [[-h, -h,  h], [-h,  h,  h], [-h,  h, -h], [-h, -h, -h]] },
        // +Y
        { n: [ 0,  1,  0], v: [[-h,  h, -h], [-h,  h,  h], [ h,  h,  h], [ h,  h, -h]] },
        // -Y
        { n: [ 0, -1,  0], v: [[-h, -h,  h], [-h, -h, -h], [ h, -h, -h], [ h, -h,  h]] },
        // +Z
        { n: [ 0,  0,  1], v: [[-h, -h,  h], [ h, -h,  h], [ h,  h,  h], [-h,  h,  h]] },
        // -Z
        { n: [ 0,  0, -1], v: [[ h, -h, -h], [-h, -h, -h], [-h,  h, -h], [ h,  h, -h]] },
    ];
    const positions = [];
    const normals = [];
    const indices = [];
    let base = 0;
    for (const f of faces) {
        for (const p of f.v) { positions.push(...p); normals.push(...f.n); }
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        base += 4;
    }
    return {
        positions: new Float32Array(positions),
        normals: new Float32Array(normals),
        indices: new Uint16Array(indices),
    };
}

export function makeSphere(radius = 1, segs = 24, rings = 16) {
    const positions = [];
    const normals = [];
    const indices = [];
    for (let r = 0; r <= rings; r++) {
        const v = r / rings;
        const phi = v * Math.PI;
        for (let s = 0; s <= segs; s++) {
            const u = s / segs;
            const theta = u * Math.PI * 2;
            const x = Math.sin(phi) * Math.cos(theta);
            const y = Math.cos(phi);
            const z = Math.sin(phi) * Math.sin(theta);
            positions.push(x * radius, y * radius, z * radius);
            normals.push(x, y, z);
        }
    }
    const stride = segs + 1;
    for (let r = 0; r < rings; r++) {
        for (let s = 0; s < segs; s++) {
            const a = r * stride + s;
            const b = a + stride;
            indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
    }
    return {
        positions: new Float32Array(positions),
        normals: new Float32Array(normals),
        indices: new Uint16Array(indices),
    };
}

export function makeCylinder(radius = 1, height = 2, segs = 24) {
    const positions = [];
    const normals = [];
    const indices = [];
    const h = height / 2;

    // Side ring (duplicate vertices: one with side normal, plus caps with up/down normal)
    for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const a = t * Math.PI * 2;
        const x = Math.cos(a), z = Math.sin(a);
        positions.push(x * radius, -h, z * radius); normals.push(x, 0, z);
        positions.push(x * radius,  h, z * radius); normals.push(x, 0, z);
    }
    for (let s = 0; s < segs; s++) {
        const i = s * 2;
        indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    }
    // Top cap
    const topCenter = positions.length / 3;
    positions.push(0, h, 0); normals.push(0, 1, 0);
    const topStart = positions.length / 3;
    for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const a = t * Math.PI * 2;
        positions.push(Math.cos(a) * radius, h, Math.sin(a) * radius);
        normals.push(0, 1, 0);
    }
    for (let s = 0; s < segs; s++) {
        indices.push(topCenter, topStart + s + 1, topStart + s);
    }
    // Bottom cap
    const botCenter = positions.length / 3;
    positions.push(0, -h, 0); normals.push(0, -1, 0);
    const botStart = positions.length / 3;
    for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const a = t * Math.PI * 2;
        positions.push(Math.cos(a) * radius, -h, Math.sin(a) * radius);
        normals.push(0, -1, 0);
    }
    for (let s = 0; s < segs; s++) {
        indices.push(botCenter, botStart + s, botStart + s + 1);
    }
    return {
        positions: new Float32Array(positions),
        normals: new Float32Array(normals),
        indices: new Uint16Array(indices),
    };
}

export function makePyramid(size = 1, height = 1) {
    // Square-base pyramid sitting on y=0, apex at y=height.
    // Each slanted face has its own normal so shading is flat.
    const h = size / 2;
    const apex = [0, height, 0];
    const c1 = [-h, 0, -h];
    const c2 = [ h, 0, -h];
    const c3 = [ h, 0,  h];
    const c4 = [-h, 0,  h];

    const positions = [];
    const normals = [];
    const indices = [];

    function pushTri(a, b, c) {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
        const base = positions.length / 3;
        positions.push(...a, ...b, ...c);
        for (let i = 0; i < 3; i++) normals.push(nx, ny, nz);
        indices.push(base, base + 1, base + 2);
    }

    // Slanted faces (CCW when viewed from outside)
    pushTri(c2, c1, apex);
    pushTri(c3, c2, apex);
    pushTri(c4, c3, apex);
    pushTri(c1, c4, apex);
    // Base (facing down)
    pushTri(c1, c3, c4);
    pushTri(c1, c2, c3);

    return {
        positions: new Float32Array(positions),
        normals: new Float32Array(normals),
        indices: new Uint16Array(indices),
    };
}

export function makePlane(size = 200) {
    const h = size / 2;
    const positions = new Float32Array([
        -h, 0, -h,
         h, 0, -h,
         h, 0,  h,
        -h, 0,  h,
    ]);
    const normals = new Float32Array([
        0, 1, 0,
        0, 1, 0,
        0, 1, 0,
        0, 1, 0,
    ]);
    const indices = new Uint16Array([0, 2, 1, 0, 3, 2]);
    return { positions, normals, indices };
}
