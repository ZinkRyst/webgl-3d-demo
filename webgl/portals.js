// Lesson B — Doorway portals (non-Euclidean topology via stencil + virtual camera).
//
// Concept:
//   Two doorways A and B are linked. Looking through A, the player sees the world
//   as if standing at B. Walking through A teleports the camera to B with the
//   same "exit" direction. The local geometry stays Euclidean; we just lie about
//   which part of space is on the far side of the door.
//
// Core math:
//   Each portal has a transform M that maps its local space (opening on the XY
//   plane, +Z = "front" of the door) into world space. The warp from A to B is:
//
//       W_AB = M_B * R180Y * M_A^-1
//
//   The R180Y rotation is needed because when you walk THROUGH portal A (entering
//   from the front, exiting from the back of A), you should emerge in front of B
//   facing away from B, which is a 180-degree turn around B's up axis from the
//   naive M_B * M_A^-1 mapping.
//
//   Apply W_AB to the real camera's position and basis vectors to get the
//   "virtual camera" used for rendering the view through the portal.
//
// Rendering recipe (per frame, after the main scene is drawn into color+depth):
//   For each portal A:
//     1. Mark the stencil buffer with portalId where A's opening is visible
//        (depth test ON so doorways occluded by real geometry are not marked).
//     2. Reset the depth buffer to 1.0 inside that stencil region (so the
//        virtual scene depth-tests against a clean slate, not the real geometry
//        sitting behind the doorway).
//     3. Render the world again with the virtual camera, restricted to that
//        stencil region.
//     4. Restore depth in the stencil region to the real depth of A's opening
//        plane, so that any objects later drawn on top (none in our pipeline)
//        wouldn't poke through.
//
// Limitations of this simple version:
//   - No oblique near-plane clipping. Geometry between portal B and the virtual
//     camera could in principle peek through. Not visible in this demo because
//     B is anchored deep in a city block.
//   - No portal-through-portal recursion. One layer is plenty for teaching.

import { mat4, vec3 } from './mat4.js';

const FRAME_THICKNESS = 0.4;

// --- Portal data ----------------------------------------------------------

// A portal is positioned by (pos, yaw) and sized by (halfWidth, halfHeight).
// Local space convention:
//   +X = right along the door
//   +Y = up
//   +Z = "front" (the side you can walk INTO, i.e. the visible face)
export function makePortal(x, y, z, yaw, halfWidth, halfHeight) {
    const pos = vec3.create(x, y, z);
    return {
        pos, yaw, halfWidth, halfHeight,
        // Cached this frame:
        modelMat: mat4.create(),
        invModel: mat4.create(),
    };
}

export function linkPortals(a, b) {
    a.linked = b;
    b.linked = a;
}

// Build M_portal: world = M_portal * local. Just translate + rotateY.
function updatePortalMatrix(portal) {
    mat4.identity(portal.modelMat);
    mat4.translate(portal.modelMat, portal.pos);
    mat4.rotateY(portal.modelMat, portal.yaw);
    mat4.invert(portal.invModel, portal.modelMat);
}

// Compute the warp matrix W_AB = M_B * R180Y * M_A^-1 into `out`.
const _r180 = (() => {
    const m = mat4.create();
    mat4.rotateY(m, Math.PI);
    return m;
})();
const _tmpMat = mat4.create();
function computeWarp(out, a, b) {
    mat4.multiply(_tmpMat, _r180, a.invModel);
    mat4.multiply(out, b.modelMat, _tmpMat);
}

// --- Geometry helpers -----------------------------------------------------

// The "opening" mesh is a flat quad in local XY at z=0, sized 2*halfW by 2*halfH.
// Used both for stencil marking and depth reset. We build it as a unit quad and
// scale per-portal via the model matrix.
function makeUnitQuad() {
    const positions = new Float32Array([
        -1, -1, 0,
         1, -1, 0,
         1,  1, 0,
        -1,  1, 0,
    ]);
    const normals = new Float32Array([
        0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
    ]);
    const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
    return { positions, normals, indices };
}

// Doorway frame: a 3-piece outline (left jamb, right jamb, lintel) using the
// existing unit cube. Returned as scene-style draw items so they can be drawn
// with the main shader and pile into the regular scene list.
export function buildPortalFrame(portal, unitCubeMesh, color) {
    const w = portal.halfWidth, h = portal.halfHeight, t = FRAME_THICKNESS;
    const items = [];
    const yawCos = Math.cos(portal.yaw), yawSin = Math.sin(portal.yaw);

    function place(localX, localY, localZ, sx, sy, sz) {
        // Rotate local offset by yaw, add portal pos.
        const wx = portal.pos[0] + (localX * yawCos + localZ * yawSin);
        const wz = portal.pos[2] + (-localX * yawSin + localZ * yawCos);
        const wy = portal.pos[1] + localY;
        items.push({
            mesh: unitCubeMesh,
            color,
            transform: {
                pos:   vec3.create(wx, wy, wz),
                rot:   vec3.create(0, portal.yaw, 0),
                scale: vec3.create(sx, sy, sz),
            },
            animator: null,
        });
    }
    // Left jamb, right jamb, lintel.
    place(-w - t / 2, 0,        0, t,           2 * h + 2 * t, t);
    place( w + t / 2, 0,        0, t,           2 * h + 2 * t, t);
    place( 0,         h + t / 2, 0, 2 * w + 2 * t, t,           t);
    return items;
}

// --- Renderer / pipeline -------------------------------------------------

export async function createPortalSystem(gl, mainProgram, mainUniforms, loadText) {
    const [vsSrc, fsSrc] = await Promise.all([
        loadText('webgl/shaders/portal_mask.vert'),
        loadText('webgl/shaders/portal_mask.frag'),
    ]);
    const maskProgram = (() => {
        const compile = (type, src) => {
            const sh = gl.createShader(type);
            gl.shaderSource(sh, src);
            gl.compileShader(sh);
            if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
                throw new Error('portal_mask compile: ' + gl.getShaderInfoLog(sh));
            }
            return sh;
        };
        const p = gl.createProgram();
        gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
        gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
            throw new Error('portal_mask link: ' + gl.getProgramInfoLog(p));
        }
        return p;
    })();
    const maskU = {
        model: gl.getUniformLocation(maskProgram, 'uModel'),
        view:  gl.getUniformLocation(maskProgram, 'uView'),
        proj:  gl.getUniformLocation(maskProgram, 'uProjection'),
        mode:  gl.getUniformLocation(maskProgram, 'uMode'),
    };

    // Upload the unit quad as a VAO (matches the same attribute layout: pos@0, norm@1)
    const quad = makeUnitQuad();
    const quadVao = gl.createVertexArray();
    gl.bindVertexArray(quadVao);
    const pBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quad.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const nBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quad.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    const iBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, quad.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    // Per-portal model matrix (translate + rotateY + scale by halfW/halfH).
    const _portalQuadModel = mat4.create();
    function bindPortalQuadModel(portal) {
        mat4.identity(_portalQuadModel);
        mat4.translate(_portalQuadModel, portal.pos);
        mat4.rotateY(_portalQuadModel, portal.yaw);
        mat4.scaleMat(_portalQuadModel, vec3.create(portal.halfWidth, portal.halfHeight, 1));
    }

    function drawOpeningQuad(view, proj, portal, mode) {
        bindPortalQuadModel(portal);
        gl.useProgram(maskProgram);
        gl.uniformMatrix4fv(maskU.model, false, _portalQuadModel);
        gl.uniformMatrix4fv(maskU.view,  false, view);
        gl.uniformMatrix4fv(maskU.proj,  false, proj);
        gl.uniform1i(maskU.mode, mode);
        // We render the portal only when the camera is on the front (+Z) side,
        // so back-face culling is fine here — the quad's +Z normal faces the
        // camera in every case where renderThroughPortal proceeds.
        gl.bindVertexArray(quadVao);
        gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
        gl.bindVertexArray(null);
    }

    // Render the through-portal view.
    //   `renderWorld(view, t)` is a callback that draws the entire world given
    //   a view matrix. We provide the virtual view matrix (warped through the
    //   portal pair) and let the caller handle the actual scene draws.
    const _camLocal = vec3.create();
    function renderThroughPortal(portal, realView, proj, renderWorld, t, portalId, cameraPos) {
        if (!portal.linked) return;
        updatePortalMatrix(portal);
        updatePortalMatrix(portal.linked);

        // Only render the through-portal view when the camera is on the FRONT
        // (+Z local) side of the doorway. The back side is visually opaque —
        // this avoids the artifacts where the back of a portal could appear to
        // show through walls. Traversal still works from both sides; only the
        // rendering is one-sided.
        if (cameraPos) {
            mat4.transformPoint(_camLocal, portal.invModel, cameraPos);
            if (_camLocal[2] <= 0) return;
        }

        // Step 1: stencil mark where the doorway is visible.
        gl.enable(gl.STENCIL_TEST);
        gl.stencilMask(0xFF);
        gl.stencilFunc(gl.ALWAYS, portalId, 0xFF);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        gl.colorMask(false, false, false, false);
        gl.depthMask(false);
        gl.depthFunc(gl.LESS);
        drawOpeningQuad(realView, proj, portal, 0);

        // Step 2: reset depth to 1.0 inside the stencil region so the virtual
        // scene draws over whatever real geometry currently sits behind the door.
        gl.stencilFunc(gl.EQUAL, portalId, 0xFF);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
        gl.colorMask(false, false, false, false);
        gl.depthMask(true);
        gl.depthFunc(gl.ALWAYS);
        drawOpeningQuad(realView, proj, portal, 1);

        // Step 3: render the world via the virtual camera, masked by stencil.
        gl.colorMask(true, true, true, true);
        gl.depthMask(true);
        gl.depthFunc(gl.LESS);
        gl.stencilFunc(gl.EQUAL, portalId, 0xFF);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);

        const virtualView = makeVirtualView(portal, portal.linked, realView);
        gl.useProgram(mainProgram);
        gl.uniformMatrix4fv(mainUniforms.view, false, virtualView);
        renderWorld(virtualView, t);

        // Step 4: write doorway plane depth back, so subsequent draws (if any)
        // depth-test against the door plane rather than 1.0.
        gl.colorMask(false, false, false, false);
        gl.depthMask(true);
        gl.depthFunc(gl.ALWAYS);
        gl.stencilFunc(gl.EQUAL, portalId, 0xFF);
        drawOpeningQuad(realView, proj, portal, 0);

        // Restore default state.
        gl.colorMask(true, true, true, true);
        gl.depthMask(true);
        gl.depthFunc(gl.LESS);
        gl.disable(gl.STENCIL_TEST);
        gl.stencilMask(0xFF);
        gl.useProgram(mainProgram);
        gl.uniformMatrix4fv(mainUniforms.view, false, realView);
    }

    return { renderThroughPortal, updatePortalMatrix };
}

// --- Virtual camera math --------------------------------------------------
//
// realView = Vr is the world->camera matrix. We want a virtualView Vv such that
// drawing the world with Vv looks identical to drawing the world warped by W_BA
// with Vr, i.e. Vv = Vr * W_AB^-1 = Vr * W_BA. (W_AB^-1 = W_BA, since the warp
// is its own inverse swap.)
//
// We bake this in matrix form so we don't have to manipulate yaw/pitch/roll.
const _warp    = mat4.create();
const _virtual = mat4.create();
export function makeVirtualView(portalA, portalB, realView) {
    // Want to render scene through A as if camera were at B-with-flip relative to A.
    // virtualView = realView * (W_AB)^-1  where W_AB = M_B * R180Y * M_A^-1.
    // Inverse: (M_B * R180Y * M_A^-1)^-1 = M_A * R180Y^-1 * M_B^-1 = M_A * R180Y * M_B^-1.
    computeWarp(_warp, portalB, portalA); // = M_A * R180Y * M_B^-1
    mat4.multiply(_virtual, realView, _warp);
    return _virtual;
}

// --- Traversal ------------------------------------------------------------
// Detect when the camera crosses a portal's plane within the rectangle, and if
// so apply the same warp to the camera's position and yaw. We track previous
// local-space position per portal to detect sign changes.
export function createPortalTraversal(portals) {
    const prevLocal = new Map();
    const _localPrev = vec3.create();
    const _localCurr = vec3.create();
    const _newPos = vec3.create();
    return function step(camera) {
        for (const p of portals) {
            updatePortalMatrix(p);
            // Current camera position in portal local space.
            mat4.transformPoint(_localCurr, p.invModel, camera.pos);

            const prev = prevLocal.get(p);
            if (prev) {
                _localPrev[0] = prev[0]; _localPrev[1] = prev[1]; _localPrev[2] = prev[2];
                const inRect = Math.abs(_localCurr[0]) <= p.halfWidth &&
                               Math.abs(_localCurr[1]) <= p.halfHeight;
                const crossed = (_localPrev[2] > 0) !== (_localCurr[2] > 0);
                if (inRect && crossed && p.linked) {
                    // Warp camera through the portal.
                    updatePortalMatrix(p.linked);
                    computeWarp(_warp, p, p.linked); // W_AB
                    mat4.transformPoint(_newPos, _warp, camera.pos);
                    camera.pos[0] = _newPos[0];
                    camera.pos[1] = _newPos[1];
                    camera.pos[2] = _newPos[2];
                    // Derive new yaw/pitch by warping the camera's forward
                    // direction through W_AB and recovering Euler angles.
                    // This correctly handles arbitrary portal orientations
                    // without relying on yaw-difference shortcuts that miss
                    // the rotation-order subtleties of M_B * R180Y * M_A^-1.
                    const fx0 = Math.cos(camera.yaw) * Math.cos(camera.pitch);
                    const fy0 = Math.sin(camera.pitch);
                    const fz0 = Math.sin(camera.yaw) * Math.cos(camera.pitch);
                    const f = vec3.create(fx0, fy0, fz0);
                    const fOut = vec3.create(0, 0, 0);
                    mat4.transformDir(fOut, _warp, f);
                    // Renormalize to defend against any matrix scale drift.
                    const flen = Math.hypot(fOut[0], fOut[1], fOut[2]) || 1;
                    fOut[0] /= flen; fOut[1] /= flen; fOut[2] /= flen;
                    camera.pitch = Math.asin(Math.max(-1, Math.min(1, fOut[1])));
                    camera.yaw   = Math.atan2(fOut[2], fOut[0]);
                    // Reset prev for all portals since position jumped.
                    prevLocal.clear();
                    return true;
                }
            }
            // Store current local pos for next frame.
            const store = new Float32Array(3);
            store[0] = _localCurr[0]; store[1] = _localCurr[1]; store[2] = _localCurr[2];
            prevLocal.set(p, store);
        }
        return false;
    };
}
