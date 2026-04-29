// Fly camera + keyboard/mouse input.
//
// Teaching notes:
//   - The camera stores yaw/pitch/roll (Euler angles) plus a position.
//   - Each frame we rebuild an orthonormal basis (right, up, forward) from those
//     angles. The view matrix is then assembled from that basis (see mat4.viewFromBasis).
//   - Movement is just `pos += basisVector * speed * dt`. Nothing fancy.

import { vec3 } from './mat4.js';

export function createCamera() {
    return {
        pos: vec3.create(0, 4, 18),
        yaw: -Math.PI / 2 - 0.2,
        pitch: -0.15,
        roll: 0,
        speed: 12.0,
        sensitivity: 0.0022,
        // Reused scratch vectors for the basis. Updated by updateCameraBasis().
        right:    vec3.create(1, 0, 0),
        up:       vec3.create(0, 1, 0),
        forward:  vec3.create(0, 0, -1),
        worldUp:  vec3.create(0, 1, 0),
    };
}

export function updateCameraBasis(camera) {
    const cy = Math.cos(camera.yaw),   sy = Math.sin(camera.yaw);
    const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
    vec3.set(camera.forward, cy * cp, sp, sy * cp);
    vec3.normalize(camera.forward, camera.forward);
    vec3.cross(camera.right, camera.forward, camera.worldUp);
    vec3.normalize(camera.right, camera.right);
    vec3.cross(camera.up, camera.right, camera.forward);
    vec3.normalize(camera.up, camera.up);

    if (camera.roll !== 0) {
        const cr = Math.cos(camera.roll), sr = Math.sin(camera.roll);
        const r = camera.right, u = camera.up;
        const rx = r[0] * cr + u[0] * sr;
        const ry = r[1] * cr + u[1] * sr;
        const rz = r[2] * cr + u[2] * sr;
        const ux = u[0] * cr - r[0] * sr;
        const uy = u[1] * cr - r[1] * sr;
        const uz = u[2] * cr - r[2] * sr;
        vec3.set(camera.right, rx, ry, rz);
        vec3.set(camera.up,    ux, uy, uz);
    }
}

export function attachInput(camera, canvas, hint) {
    const keys = new Set();
    window.addEventListener('keydown', (e) => {
        keys.add(e.code);
        if (e.code === 'Equal' || e.code === 'NumpadAdd')      camera.speed = Math.min(60, camera.speed * 1.25);
        if (e.code === 'Minus' || e.code === 'NumpadSubtract') camera.speed = Math.max(1,  camera.speed / 1.25);
    });
    window.addEventListener('keyup', (e) => keys.delete(e.code));
    window.addEventListener('blur', () => keys.clear());

    canvas.addEventListener('click', () => { canvas.requestPointerLock?.(); });
    document.addEventListener('pointerlockchange', () => {
        const locked = document.pointerLockElement === canvas;
        if (hint) hint.classList.toggle('hidden', locked);
    });
    document.addEventListener('mousemove', (e) => {
        if (document.pointerLockElement !== canvas) return;
        camera.yaw   += e.movementX * camera.sensitivity;
        camera.pitch -= e.movementY * camera.sensitivity;
        const limit = Math.PI / 2 - 0.01;
        if (camera.pitch >  limit) camera.pitch =  limit;
        if (camera.pitch < -limit) camera.pitch = -limit;
    });
    return keys;
}

export function applyMovement(camera, keys, dt) {
    if (keys.size === 0) return;
    const speed = camera.speed * dt;
    if (keys.has('KeyW')) vec3.scaleAndAdd(camera.pos, camera.pos, camera.forward,  speed);
    if (keys.has('KeyS')) vec3.scaleAndAdd(camera.pos, camera.pos, camera.forward, -speed);
    if (keys.has('KeyD')) vec3.scaleAndAdd(camera.pos, camera.pos, camera.right,    speed);
    if (keys.has('KeyA')) vec3.scaleAndAdd(camera.pos, camera.pos, camera.right,   -speed);
    if (keys.has('Space'))      vec3.scaleAndAdd(camera.pos, camera.pos, camera.worldUp,  speed);
    if (keys.has('ShiftLeft') || keys.has('ShiftRight'))
                                vec3.scaleAndAdd(camera.pos, camera.pos, camera.worldUp, -speed);
    if (keys.has('KeyQ')) camera.roll -= dt * 1.2;
    if (keys.has('KeyE')) camera.roll += dt * 1.2;
}
