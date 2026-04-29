#version 300 es
// Portal mask fragment shader.
//   uMode = 0 -> stencil mark (color/depth writes are masked off by GL state).
//   uMode = 1 -> depth reset: write gl_FragDepth = 1.0 so the virtual scene
//                draws on top of the doorway region without bleeding through
//                the actual geometry behind the doorway.
precision highp float;
uniform int uMode;
out vec4 outColor;
void main() {
    if (uMode == 1) {
        gl_FragDepth = 1.0;
    }
    outColor = vec4(0.0);
}
