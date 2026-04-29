#version 300 es
// Simple Lambert + ambient + hemisphere fill lighting.
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;

uniform vec3 uBaseColor;
uniform vec3 uLightDir;   // pointing FROM surface TO light (normalized)
uniform vec3 uLightColor;
uniform vec3 uAmbientSky; // top hemisphere color
uniform vec3 uAmbientGround; // bottom hemisphere color
uniform vec3 uCameraPos;

out vec4 outColor;

void main() {
    vec3 N = normalize(vNormal);
    vec3 L = normalize(uLightDir);

    // Lambert diffuse
    float ndotl = max(dot(N, L), 0.0);
    vec3 diffuse = uLightColor * ndotl;

    // Hemisphere ambient (sky vs ground based on normal Y)
    float hemiMix = 0.5 + 0.5 * N.y;
    vec3 ambient = mix(uAmbientGround, uAmbientSky, hemiMix);

    // Cheap specular for a touch of life
    vec3 V = normalize(uCameraPos - vWorldPos);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 32.0) * 0.25;

    vec3 color = uBaseColor * (ambient + diffuse) + vec3(spec) * ndotl;

    // Distance fog so the world fades nicely at the horizon
    float dist = length(uCameraPos - vWorldPos);
    float fog = clamp((dist - 120.0) / 480.0, 0.0, 1.0);
    vec3 fogColor = vec3(0.55, 0.70, 0.85);
    color = mix(color, fogColor, fog);

    outColor = vec4(color, 1.0);
}
