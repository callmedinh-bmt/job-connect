"use client";

import type { MutableRefObject } from "react";
import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

const VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Fragment shader: fbm noise kết hợp domain warping tạo luồng khói đỏ/trắng trôi chậm
const FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uPointer;
uniform vec2 uResolution;
uniform float uDark;

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);

    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));

    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);

float fbm(vec2 p) {
    float value = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 5; i++) {
        value += amp * noise(p);
        p = ROT * p * 2.02 + vec2(1.3, 0.7);
        amp *= 0.5;
    }
    return value;
}

void main() {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * 2.1;

    // Lệch nhẹ theo con trỏ chuột
    p -= uPointer * 0.22;

    float t = uTime * 0.085;

    // Domain warping 2 lớp
    vec2 q = vec2(
        fbm(p + vec2(0.0, 0.0) + vec2(t * 0.45, -t * 0.25)),
        fbm(p + vec2(5.2, 1.3) + vec2(-t * 0.3, t * 0.35))
    );

    vec2 r = vec2(
        fbm(p + 3.1 * q + vec2(1.7, 9.2) + vec2(t * 0.32, t * 0.18)),
        fbm(p + 3.1 * q + vec2(8.3, 2.8) + vec2(-t * 0.22, -t * 0.28))
    );

    float f = fbm(p + 2.4 * r);
    float ridge = clamp(f * f * 1.35 + 0.35 * length(q) - 0.12, 0.0, 1.0);

    // Light mode: nền trắng giấy + khói hồng phấn + đỏ PTIT (#C8102E)
    vec3 lightPaper = vec3(0.996, 0.992, 0.992);
    vec3 lightBlush = vec3(0.988, 0.875, 0.890);
    vec3 lightCrimson = vec3(0.784, 0.063, 0.180);
    vec3 lightDeep = vec3(0.560, 0.060, 0.145);

    vec3 lightCol = mix(lightPaper, lightBlush, smoothstep(0.18, 0.55, ridge));
    lightCol = mix(lightCol, lightCrimson, smoothstep(0.48, 0.84, ridge) * 0.72);
    lightCol = mix(lightCol, lightDeep, smoothstep(0.76, 1.0, length(r)) * 0.32);

    // Dark mode: nền than trầm + luồng khói đỏ PTIT
    vec3 darkBase = vec3(0.055, 0.055, 0.065);
    vec3 darkEmber = vec3(0.320, 0.045, 0.095);
    vec3 darkCrimson = vec3(0.760, 0.095, 0.205);
    vec3 darkMist = vec3(0.960, 0.860, 0.880);

    vec3 darkCol = mix(darkBase, darkEmber, smoothstep(0.20, 0.56, ridge));
    darkCol = mix(darkCol, darkCrimson, smoothstep(0.50, 0.85, ridge) * 0.70);
    darkCol = mix(darkCol, darkMist, smoothstep(0.80, 1.0, f) * 0.18);

    vec3 color = mix(lightCol, darkCol, uDark);

    // Dồn khối khói rõ hơn về phía phải để giữ vùng chữ bên trái thoáng và tương phản cao
    float rightWeight = smoothstep(0.05, 0.95, uv.x);
    vec3 softBase = mix(lightPaper, darkBase, uDark);
    color = mix(mix(softBase, color, 0.58), color, rightWeight);

    gl_FragColor = vec4(color, 1.0);
}
`;

interface SmokePlaneProps {
    pointerRef: MutableRefObject<{ x: number; y: number }>;
    isDark: boolean;
}

function SmokePlane({ pointerRef, isDark }: SmokePlaneProps) {
    const meshRef = useRef<THREE.Mesh>(null);
    const smoothedPointer = useRef(new THREE.Vector2(0, 0));
    const isDarkRef = useRef(isDark);

    useEffect(() => {
        isDarkRef.current = isDark;
    }, [isDark]);

    const geometry = useMemo(() => new THREE.PlaneGeometry(2, 2), []);

    const material = useMemo(
        () =>
            new THREE.ShaderMaterial({
                vertexShader: VERTEX_SHADER,
                fragmentShader: FRAGMENT_SHADER,
                depthWrite: false,
                depthTest: false,
                uniforms: {
                    uTime: { value: 0 },
                    uPointer: { value: new THREE.Vector2(0, 0) },
                    uResolution: { value: new THREE.Vector2(1, 1) },
                    uDark: { value: 0 },
                },
            }),
        [],
    );

    useEffect(() => {
        return () => {
            geometry.dispose();
            material.dispose();
        };
    }, [geometry, material]);

    useFrame((state, delta) => {
        const shaderMat = meshRef.current?.material as THREE.ShaderMaterial | undefined;
        if (!shaderMat) return;
        const clampedDelta = Math.min(delta, 0.05);
        shaderMat.uniforms.uTime.value += clampedDelta;
        shaderMat.uniforms.uResolution.value.set(state.size.width, state.size.height);
        shaderMat.uniforms.uDark.value = isDarkRef.current ? 1 : 0;

        smoothedPointer.current.x += (pointerRef.current.x - smoothedPointer.current.x) * 0.06;
        smoothedPointer.current.y += (pointerRef.current.y - smoothedPointer.current.y) * 0.06;
        shaderMat.uniforms.uPointer.value.copy(smoothedPointer.current);
    });

    return <mesh ref={meshRef} geometry={geometry} material={material} frustumCulled={false} />;
}

export interface SmokeShaderCanvasProps {
    isActive: boolean;
    pointerRef: MutableRefObject<{ x: number; y: number }>;
    isDark: boolean;
}

export default function SmokeShaderCanvas({ isActive, pointerRef, isDark }: SmokeShaderCanvasProps) {
    return (
        <Canvas
            dpr={[1, 1.5]}
            frameloop={isActive ? "always" : "never"}
            gl={{ antialias: false, alpha: false, powerPreference: "low-power" }}
            orthographic
            camera={{ position: [0, 0, 1], zoom: 1 }}
            className="h-full w-full"
        >
            <SmokePlane pointerRef={pointerRef} isDark={isDark} />
        </Canvas>
    );
}
