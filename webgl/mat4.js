// Minimal mat4 / vec3 helpers (column-major, OpenGL convention).
// Written from scratch for the WebGL teaching example - no external deps.

export const vec3 = {
    create: (x = 0, y = 0, z = 0) => new Float32Array([x, y, z]),
    set: (out, x, y, z) => { out[0] = x; out[1] = y; out[2] = z; return out; },
    copy: (out, a) => { out[0] = a[0]; out[1] = a[1]; out[2] = a[2]; return out; },
    add: (out, a, b) => { out[0] = a[0] + b[0]; out[1] = a[1] + b[1]; out[2] = a[2] + b[2]; return out; },
    sub: (out, a, b) => { out[0] = a[0] - b[0]; out[1] = a[1] - b[1]; out[2] = a[2] - b[2]; return out; },
    scale: (out, a, s) => { out[0] = a[0] * s; out[1] = a[1] * s; out[2] = a[2] * s; return out; },
    scaleAndAdd: (out, a, b, s) => {
        out[0] = a[0] + b[0] * s;
        out[1] = a[1] + b[1] * s;
        out[2] = a[2] + b[2] * s;
        return out;
    },
    length: (a) => Math.hypot(a[0], a[1], a[2]),
    normalize: (out, a) => {
        const len = Math.hypot(a[0], a[1], a[2]) || 1;
        out[0] = a[0] / len; out[1] = a[1] / len; out[2] = a[2] / len;
        return out;
    },
    cross: (out, a, b) => {
        const ax = a[0], ay = a[1], az = a[2];
        const bx = b[0], by = b[1], bz = b[2];
        out[0] = ay * bz - az * by;
        out[1] = az * bx - ax * bz;
        out[2] = ax * by - ay * bx;
        return out;
    },
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
};

export const mat4 = {
    create: () => {
        const m = new Float32Array(16);
        m[0] = m[5] = m[10] = m[15] = 1;
        return m;
    },
    identity: (out) => {
        out.fill(0);
        out[0] = out[5] = out[10] = out[15] = 1;
        return out;
    },
    multiply: (out, a, b) => {
        const a00 = a[0],  a01 = a[1],  a02 = a[2],  a03 = a[3];
        const a10 = a[4],  a11 = a[5],  a12 = a[6],  a13 = a[7];
        const a20 = a[8],  a21 = a[9],  a22 = a[10], a23 = a[11];
        const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
        for (let i = 0; i < 4; i++) {
            const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
            out[i * 4]     = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
            out[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
            out[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
            out[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
        }
        return out;
    },
    perspective: (out, fovyRad, aspect, near, far) => {
        const f = 1.0 / Math.tan(fovyRad / 2);
        const nf = 1 / (near - far);
        out.fill(0);
        out[0] = f / aspect;
        out[5] = f;
        out[10] = (far + near) * nf;
        out[11] = -1;
        out[14] = 2 * far * near * nf;
        return out;
    },
    // Build a view matrix from camera position + orthonormal basis (right, up, forward).
    // Forward points in the direction the camera is looking.
    viewFromBasis: (out, pos, right, up, forward) => {
        // View matrix transforms world -> camera. Camera looks down -Z, so camera Z = -forward.
        const zx = -forward[0], zy = -forward[1], zz = -forward[2];
        const xx = right[0],   xy = right[1],   xz = right[2];
        const yx = up[0],      yy = up[1],      yz = up[2];
        out[0] = xx; out[1] = yx; out[2]  = zx; out[3]  = 0;
        out[4] = xy; out[5] = yy; out[6]  = zy; out[7]  = 0;
        out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
        out[12] = -(xx * pos[0] + xy * pos[1] + xz * pos[2]);
        out[13] = -(yx * pos[0] + yy * pos[1] + yz * pos[2]);
        out[14] = -(zx * pos[0] + zy * pos[1] + zz * pos[2]);
        out[15] = 1;
        return out;
    },
    fromTranslation: (out, v) => {
        mat4.identity(out);
        out[12] = v[0]; out[13] = v[1]; out[14] = v[2];
        return out;
    },
    translate: (out, v) => {
        out[12] += out[0] * v[0] + out[4] * v[1] + out[8]  * v[2];
        out[13] += out[1] * v[0] + out[5] * v[1] + out[9]  * v[2];
        out[14] += out[2] * v[0] + out[6] * v[1] + out[10] * v[2];
        return out;
    },
    scaleMat: (out, s) => {
        out[0]  *= s[0]; out[1]  *= s[0]; out[2]  *= s[0];
        out[4]  *= s[1]; out[5]  *= s[1]; out[6]  *= s[1];
        out[8]  *= s[2]; out[9]  *= s[2]; out[10] *= s[2];
        return out;
    },
    rotateX: (out, rad) => {
        const s = Math.sin(rad), c = Math.cos(rad);
        const a10 = out[4],  a11 = out[5],  a12 = out[6],  a13 = out[7];
        const a20 = out[8],  a21 = out[9],  a22 = out[10], a23 = out[11];
        out[4] = a10 * c + a20 * s; out[5] = a11 * c + a21 * s;
        out[6] = a12 * c + a22 * s; out[7] = a13 * c + a23 * s;
        out[8]  = a20 * c - a10 * s; out[9]  = a21 * c - a11 * s;
        out[10] = a22 * c - a12 * s; out[11] = a23 * c - a13 * s;
        return out;
    },
    rotateY: (out, rad) => {
        const s = Math.sin(rad), c = Math.cos(rad);
        const a00 = out[0], a01 = out[1], a02 = out[2],  a03 = out[3];
        const a20 = out[8], a21 = out[9], a22 = out[10], a23 = out[11];
        out[0] = a00 * c - a20 * s; out[1] = a01 * c - a21 * s;
        out[2] = a02 * c - a22 * s; out[3] = a03 * c - a23 * s;
        out[8]  = a00 * s + a20 * c; out[9]  = a01 * s + a21 * c;
        out[10] = a02 * s + a22 * c; out[11] = a03 * s + a23 * c;
        return out;
    },
    rotateZ: (out, rad) => {
        const s = Math.sin(rad), c = Math.cos(rad);
        const a00 = out[0], a01 = out[1], a02 = out[2], a03 = out[3];
        const a10 = out[4], a11 = out[5], a12 = out[6], a13 = out[7];
        out[0] = a00 * c + a10 * s; out[1] = a01 * c + a11 * s;
        out[2] = a02 * c + a12 * s; out[3] = a03 * c + a13 * s;
        out[4] = a10 * c - a00 * s; out[5] = a11 * c - a01 * s;
        out[6] = a12 * c - a02 * s; out[7] = a13 * c - a03 * s;
        return out;
    },
    copy: (out, a) => { for (let i = 0; i < 16; i++) out[i] = a[i]; return out; },
    // Full 4x4 inverse (returns null on singular).
    invert: (out, m) => {
        const a00 = m[0],  a01 = m[1],  a02 = m[2],  a03 = m[3];
        const a10 = m[4],  a11 = m[5],  a12 = m[6],  a13 = m[7];
        const a20 = m[8],  a21 = m[9],  a22 = m[10], a23 = m[11];
        const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
        const b00 = a00 * a11 - a01 * a10;
        const b01 = a00 * a12 - a02 * a10;
        const b02 = a00 * a13 - a03 * a10;
        const b03 = a01 * a12 - a02 * a11;
        const b04 = a01 * a13 - a03 * a11;
        const b05 = a02 * a13 - a03 * a12;
        const b06 = a20 * a31 - a21 * a30;
        const b07 = a20 * a32 - a22 * a30;
        const b08 = a20 * a33 - a23 * a30;
        const b09 = a21 * a32 - a22 * a31;
        const b10 = a21 * a33 - a23 * a31;
        const b11 = a22 * a33 - a23 * a32;
        let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
        if (!det) return null;
        det = 1.0 / det;
        out[0]  = (a11 * b11 - a12 * b10 + a13 * b09) * det;
        out[1]  = (a02 * b10 - a01 * b11 - a03 * b09) * det;
        out[2]  = (a31 * b05 - a32 * b04 + a33 * b03) * det;
        out[3]  = (a22 * b04 - a21 * b05 - a23 * b03) * det;
        out[4]  = (a12 * b08 - a10 * b11 - a13 * b07) * det;
        out[5]  = (a00 * b11 - a02 * b08 + a03 * b07) * det;
        out[6]  = (a32 * b02 - a30 * b05 - a33 * b01) * det;
        out[7]  = (a20 * b05 - a22 * b02 + a23 * b01) * det;
        out[8]  = (a10 * b10 - a11 * b08 + a13 * b06) * det;
        out[9]  = (a01 * b08 - a00 * b10 - a03 * b06) * det;
        out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
        out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
        out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
        out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
        out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
        out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
        return out;
    },
    transformPoint: (out, m, p) => {
        const x = p[0], y = p[1], z = p[2];
        const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
        out[0] = (m[0] * x + m[4] * y + m[8]  * z + m[12]) / w;
        out[1] = (m[1] * x + m[5] * y + m[9]  * z + m[13]) / w;
        out[2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) / w;
        return out;
    },
    transformDir: (out, m, v) => {
        const x = v[0], y = v[1], z = v[2];
        out[0] = m[0] * x + m[4] * y + m[8]  * z;
        out[1] = m[1] * x + m[5] * y + m[9]  * z;
        out[2] = m[2] * x + m[6] * y + m[10] * z;
        return out;
    },
    // Inverse transpose for normal matrix. Works for affine transforms.
    invertTranspose: (out, m) => {
        const a00 = m[0],  a01 = m[1],  a02 = m[2],  a03 = m[3];
        const a10 = m[4],  a11 = m[5],  a12 = m[6],  a13 = m[7];
        const a20 = m[8],  a21 = m[9],  a22 = m[10], a23 = m[11];
        const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

        const b00 = a00 * a11 - a01 * a10;
        const b01 = a00 * a12 - a02 * a10;
        const b02 = a00 * a13 - a03 * a10;
        const b03 = a01 * a12 - a02 * a11;
        const b04 = a01 * a13 - a03 * a11;
        const b05 = a02 * a13 - a03 * a12;
        const b06 = a20 * a31 - a21 * a30;
        const b07 = a20 * a32 - a22 * a30;
        const b08 = a20 * a33 - a23 * a30;
        const b09 = a21 * a32 - a22 * a31;
        const b10 = a21 * a33 - a23 * a31;
        const b11 = a22 * a33 - a23 * a32;

        let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
        if (!det) return null;
        det = 1.0 / det;

        const inv = new Float32Array(16);
        inv[0]  = (a11 * b11 - a12 * b10 + a13 * b09) * det;
        inv[1]  = (a02 * b10 - a01 * b11 - a03 * b09) * det;
        inv[2]  = (a31 * b05 - a32 * b04 + a33 * b03) * det;
        inv[3]  = (a22 * b04 - a21 * b05 - a23 * b03) * det;
        inv[4]  = (a12 * b08 - a10 * b11 - a13 * b07) * det;
        inv[5]  = (a00 * b11 - a02 * b08 + a03 * b07) * det;
        inv[6]  = (a32 * b02 - a30 * b05 - a33 * b01) * det;
        inv[7]  = (a20 * b05 - a22 * b02 + a23 * b01) * det;
        inv[8]  = (a10 * b10 - a11 * b08 + a13 * b06) * det;
        inv[9]  = (a01 * b08 - a00 * b10 - a03 * b06) * det;
        inv[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
        inv[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
        inv[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
        inv[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
        inv[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
        inv[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;

        // Transpose into out
        out[0]  = inv[0];  out[1]  = inv[4];  out[2]  = inv[8];  out[3]  = inv[12];
        out[4]  = inv[1];  out[5]  = inv[5];  out[6]  = inv[9];  out[7]  = inv[13];
        out[8]  = inv[2];  out[9]  = inv[6];  out[10] = inv[10]; out[11] = inv[14];
        out[12] = inv[3];  out[13] = inv[7];  out[14] = inv[11]; out[15] = inv[15];
        return out;
    },
};
