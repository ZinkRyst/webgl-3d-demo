// Shared scene draw helper.
//
// Teaching note: we factor "draw a list of objects given a view matrix" into a
// single function so the main render loop, the tiling lesson, and the portal
// lesson can all reuse it. The only thing that changes between callers is the
// view matrix (and an optional world-space offset for tiling).

import { mat4, vec3 } from './mat4.js';

const _model     = mat4.create();
const _normalMat = mat4.create();
const _scratch3  = vec3.create();

export function drawScene(gl, program, u, scene, t, worldOffset = null) {
    for (const obj of scene) {
        if (obj.animator) obj.animator(t, obj.transform);
        const xf = obj.transform;

        mat4.identity(_model);
        if (worldOffset) {
            vec3.set(_scratch3, xf.pos[0] + worldOffset[0], xf.pos[1] + worldOffset[1], xf.pos[2] + worldOffset[2]);
            mat4.translate(_model, _scratch3);
        } else {
            mat4.translate(_model, xf.pos);
        }
        mat4.rotateY(_model, xf.rot[1]);
        mat4.rotateX(_model, xf.rot[0]);
        mat4.rotateZ(_model, xf.rot[2]);
        mat4.scaleMat(_model, xf.scale);

        mat4.invertTranspose(_normalMat, _model);

        gl.uniformMatrix4fv(u.model, false, _model);
        gl.uniformMatrix4fv(u.normalMat, false, _normalMat);
        gl.uniform3fv(u.baseColor, obj.color);

        gl.bindVertexArray(obj.mesh.vao);
        gl.drawElements(gl.TRIANGLES, obj.mesh.indexCount, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
}
