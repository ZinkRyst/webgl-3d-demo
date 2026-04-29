#version 300 es
// Basic vertex shader: transforms position to clip space and passes
// world-space position + normal to the fragment shader for lighting.
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;

uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProjection;
uniform mat4 uNormalMatrix; // inverse-transpose of uModel (3x3 promoted to 4x4)

out vec3 vWorldPos;
out vec3 vNormal;

void main() {
    vec4 worldPos = uModel * vec4(aPosition, 1.0);
    vWorldPos = worldPos.xyz;
    vNormal = normalize(mat3(uNormalMatrix) * aNormal);
    gl_Position = uProjection * uView * worldPos;
}
