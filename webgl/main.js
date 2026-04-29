// Raw WebGL2 fly-camera demo — orchestrator.
//
// This file wires the lessons together. Each lesson lives in its own module:
//
//   geometry.js      Procedural meshes (cube, sphere, cylinder, plane, pyramid).
//   mat4.js          Math helpers (vec3, mat4 inverse, transforms).
//   camera.js        Fly camera + WASD/mouse input.
//   scene.js         Procedural city + central park (deterministic via seeded RNG).
//   render.js        Shared "draw a list of objects" helper.
//   tiling.js        Lesson A — infinite world by wrapping the camera and rendering
//                    a 3x3 neighbourhood of city tiles, each with its own flavor.
//   portals.js       Lesson B — doorway portals using the stencil buffer + a
//                    "virtual camera" matrix to render what's on the other side.
//   shaders/         GLSL programs (basic lit + portal mask).

import { mat4 } from './mat4.js';
import { makeCube, makeSphere, makeCylinder, makePlane, makePyramid } from './geometry.js';
import { createCamera, updateCameraBasis, attachInput, applyMovement } from './camera.js';
import { GROUND_SIZE, CITY } from './scene.js';
import { drawScene } from './render.js';
import { createTiledWorld } from './tiling.js';
import {
    makePortal, linkPortals, buildPortalFrame,
    createPortalSystem, createPortalTraversal,
} from './portals.js';

const canvas = document.getElementById('glcanvas');
const hint = document.getElementById('hint');
// Request a stencil buffer for the portal lesson.
const gl = canvas.getContext('webgl2', { antialias: true, stencil: true });
if (!gl) {
    document.body.innerHTML = '<div style="padding:24px;color:#fff">WebGL2 is not supported in this browser.</div>';
    throw new Error('WebGL2 not supported');
}

// ---------- Resize ---------------------------------------------------------
function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(canvas.clientWidth * dpr);
    const h = Math.floor(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
}
window.addEventListener('resize', resize);

// ---------- Shader plumbing ------------------------------------------------
async function loadText(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
    return res.text();
}
function compileShader(type, source) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error(`Shader compile error:\n${gl.getShaderInfoLog(sh)}\n${source}`);
    }
    return sh;
}
function createProgram(vsSrc, fsSrc) {
    const prog = gl.createProgram();
    gl.attachShader(prog, compileShader(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(prog, compileShader(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(`Program link error:\n${gl.getProgramInfoLog(prog)}`);
    }
    return prog;
}

// ---------- Mesh upload ---------------------------------------------------
function createMesh(data) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, indexCount: data.indices.length };
}

// ---------- Boot ----------------------------------------------------------
async function boot() {
    resize();

    // Main lit shader program.
    const [vsSrc, fsSrc] = await Promise.all([
        loadText('webgl/shaders/basic.vert'),
        loadText('webgl/shaders/basic.frag'),
    ]);
    const program = createProgram(vsSrc, fsSrc);
    const u = {
        model:        gl.getUniformLocation(program, 'uModel'),
        view:         gl.getUniformLocation(program, 'uView'),
        proj:         gl.getUniformLocation(program, 'uProjection'),
        normalMat:    gl.getUniformLocation(program, 'uNormalMatrix'),
        baseColor:    gl.getUniformLocation(program, 'uBaseColor'),
        lightDir:     gl.getUniformLocation(program, 'uLightDir'),
        lightColor:   gl.getUniformLocation(program, 'uLightColor'),
        ambientSky:   gl.getUniformLocation(program, 'uAmbientSky'),
        ambientGround:gl.getUniformLocation(program, 'uAmbientGround'),
        cameraPos:    gl.getUniformLocation(program, 'uCameraPos'),
    };

    // Geometry library.
    const meshes = {
        cube:        createMesh(makeCube(1.5)),
        sphere:      createMesh(makeSphere(0.9)),
        cylinder:    createMesh(makeCylinder(0.7, 1.6)),
        plane:       createMesh(makePlane(GROUND_SIZE)),
        unitCube:    createMesh(makeCube(1)),
        unitPyramid: createMesh(makePyramid(1, 1)),
    };

    // ---- Lesson A wiring: tiled infinite city ----------------------------
    const tiledWorld = createTiledWorld(meshes);

    // ---- Lesson B wiring: portals ----------------------------------------
    // Place two doorways in the central park. Walking through portal A drops
    // the camera at portal B (several blocks across town). Because both portals
    // live inside the *same* tile, the warp is purely intra-tile — but combined
    // with the tiling lesson the player can also walk between tiles through
    // ordinary streets, giving two independent "non-Euclidean" effects.
    const parkRadius = CITY.blockSize / 2 - CITY.roadWidth - 4;
    const portalA = makePortal( parkRadius - 6, 2.5, 0, -Math.PI / 2, 1.6, 2.5);
    // Portal B sits outside the park, several blocks across the city.
    const blockOffset = CITY.blockSize * 2.5;
    const portalB = makePortal(-blockOffset, 2.5, blockOffset, Math.PI / 4, 1.6, 2.5);
    linkPortals(portalA, portalB);
    const portals = [portalA, portalB];
    const portalSystem = await createPortalSystem(gl, program, u, loadText);
    const traversePortals = createPortalTraversal(portals);

    // Doorway frames are normal scene items so they get drawn with the main
    // shader. They sit in EVERY tile's home scene (added once after building).
    const portalFrames = [
        ...buildPortalFrame(portalA, meshes.unitCube, new Float32Array([0.93, 0.78, 0.36])),
        ...buildPortalFrame(portalB, meshes.unitCube, new Float32Array([0.36, 0.78, 0.93])),
    ];

    // ---- Camera + input --------------------------------------------------
    const camera = createCamera();
    const keys = attachInput(camera, canvas, hint);

    // ---- GL state --------------------------------------------------------
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(0.55, 0.70, 0.85, 1.0);
    gl.clearStencil(0);

    const projection = mat4.create();
    const view = mat4.create();

    const lightDir   = new Float32Array([0.4, 0.85, 0.3]);
    const lightColor = new Float32Array([1.0, 0.97, 0.88]);
    const ambSky     = new Float32Array([0.45, 0.55, 0.70]);
    const ambGround  = new Float32Array([0.18, 0.16, 0.12]);

    // World render callback (used both for the main pass and for portal pass).
    function renderWorld(_view, t) {
        tiledWorld.render(gl, program, u, t);
        // Portal frames are drawn last so they always sit visually above the
        // 3x3 tile draws. They are rendered in real (or virtual) space using
        // whatever view matrix is currently bound.
        drawScene(gl, program, u, portalFrames, t);
    }

    let last = performance.now();
    function frame(now) {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const t = now / 1000;

        // 1) Update camera basis from yaw/pitch/roll.
        updateCameraBasis(camera);
        // 2) Apply WASD / Space / Shift / Q / E movement.
        applyMovement(camera, keys, dt);
        // 3) Lesson B: detect portal crossings and warp the camera if needed.
        traversePortals(camera);
        // 4) Lesson A: wrap the camera back into the home tile.
        tiledWorld.wrapCamera(camera);
        // Re-derive basis after potential portal yaw change.
        updateCameraBasis(camera);

        // Camera matrices.
        resize();
        const aspect = canvas.width / canvas.height;
        mat4.perspective(projection, Math.PI / 3, aspect, 0.1, 1500);
        mat4.viewFromBasis(view, camera.pos, camera.right, camera.up, camera.forward);

        // Per-frame uniforms common to all passes.
        gl.useProgram(program);
        gl.uniformMatrix4fv(u.proj, false, projection);
        gl.uniformMatrix4fv(u.view, false, view);
        gl.uniform3fv(u.lightDir, lightDir);
        gl.uniform3fv(u.lightColor, lightColor);
        gl.uniform3fv(u.ambientSky, ambSky);
        gl.uniform3fv(u.ambientGround, ambGround);
        gl.uniform3fv(u.cameraPos, camera.pos);

        // Pass 1: main scene.
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
        renderWorld(view, t);

        // Pass 2: each portal punches a "view through" into the previous frame.
        for (let i = 0; i < portals.length; i++) {
            portalSystem.renderThroughPortal(
                portals[i],
                view,
                projection,
                renderWorld,
                t,
                i + 1, // portalId (must be non-zero so stencil clear==0 is "outside")
                camera.pos,
            );
        }

        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
}

boot().catch((err) => {
    console.error(err);
    document.body.insertAdjacentHTML('beforeend',
        `<pre style="position:fixed;left:12px;bottom:12px;color:#f77;background:#000a;padding:8px;border-radius:6px;max-width:90vw;white-space:pre-wrap;">${err.message}</pre>`);
});
