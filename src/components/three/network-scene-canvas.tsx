"use client";

import type { MutableRefObject } from "react";
import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface NodeSpec {
    position: [number, number, number];
    group: 0 | 1 | 2; // 0: Doanh nghiệp, 1: Nhà trường, 2: Sinh viên
    scale: number;
}

// Bố cục 3 cụm nút cố định (deterministic) đại diện cho 3 bên: Doanh nghiệp, Nhà trường, Sinh viên
function buildNetworkData(): { nodes: NodeSpec[]; edges: [number, number][] } {
    const nodes: NodeSpec[] = [
        // Cụm 0: Doanh nghiệp (bên trái trên)
        { position: [-2.3, 0.85, 0.15], group: 0, scale: 1.5 },
        { position: [-2.95, 0.25, -0.55], group: 0, scale: 0.9 },
        { position: [-1.75, 1.45, -0.4], group: 0, scale: 0.95 },
        { position: [-1.85, 0.15, 0.85], group: 0, scale: 0.85 },
        { position: [-2.85, 1.35, 0.65], group: 0, scale: 0.8 },
        { position: [-1.35, 0.75, -0.85], group: 0, scale: 0.8 },

        // Cụm 1: Nhà trường (trung tâm trên — cầu nối kiểm duyệt & bảo vệ quyền lợi)
        { position: [0.0, 1.15, 0.2], group: 1, scale: 1.6 },
        { position: [-0.65, 1.65, 0.75], group: 1, scale: 0.9 },
        { position: [0.7, 1.6, -0.45], group: 1, scale: 0.9 },
        { position: [0.15, 0.4, -0.65], group: 1, scale: 0.85 },
        { position: [-0.5, 0.55, 0.9], group: 1, scale: 0.85 },
        { position: [0.75, 0.85, 0.85], group: 1, scale: 0.8 },

        // Cụm 2: Sinh viên (bên phải dưới)
        { position: [2.25, -0.65, 0.25], group: 2, scale: 1.55 },
        { position: [2.9, -0.05, -0.45], group: 2, scale: 0.95 },
        { position: [1.55, -1.25, -0.35], group: 2, scale: 0.95 },
        { position: [2.65, -1.25, 0.75], group: 2, scale: 0.85 },
        { position: [1.45, -0.2, 0.95], group: 2, scale: 0.9 },
        { position: [2.05, 0.15, -0.9], group: 2, scale: 0.85 },
        { position: [0.85, -0.95, 0.55], group: 2, scale: 0.8 },
    ];

    const edges: [number, number][] = [
        // Liên kết nội bộ cụm Doanh nghiệp
        [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 3], [2, 5], [2, 4],
        // Liên kết nội bộ cụm Nhà trường
        [6, 7], [6, 8], [6, 9], [6, 10], [6, 11], [7, 10], [8, 9], [9, 11],
        // Liên kết nội bộ cụm Sinh viên
        [12, 13], [12, 14], [12, 15], [12, 16], [12, 17], [13, 17], [14, 15], [14, 18], [16, 18],
        // Cầu nối Doanh nghiệp <-> Nhà trường (kiểm duyệt bài toán & xác minh)
        [0, 6], [2, 7], [5, 9], [3, 10],
        // Cầu nối Nhà trường <-> Sinh viên (giám sát tiến độ & hỗ trợ phúc tra)
        [6, 12], [8, 17], [11, 16], [9, 18],
        // Cầu nối Doanh nghiệp <-> Sinh viên (bài toán thực tế, nộp bài & phỏng vấn)
        [0, 12], [3, 18], [5, 17],
    ];

    return { nodes, edges };
}

interface NetworkGraphProps {
    scrollProgressRef: MutableRefObject<number>;
    isDark: boolean;
}

function NetworkGraph({ scrollProgressRef, isDark }: NetworkGraphProps) {
    const groupRef = useRef<THREE.Group>(null);
    const { nodes, edges } = useMemo(() => buildNetworkData(), []);

    const sphereGeo = useMemo(() => new THREE.SphereGeometry(0.11, 18, 18), []);

    const lineGeo = useMemo(() => {
        const positions = new Float32Array(edges.length * 6);
        edges.forEach(([aIdx, bIdx], i) => {
            const a = nodes[aIdx]!.position;
            const b = nodes[bIdx]!.position;
            positions[i * 6] = a[0];
            positions[i * 6 + 1] = a[1];
            positions[i * 6 + 2] = a[2];
            positions[i * 6 + 3] = b[0];
            positions[i * 6 + 4] = b[1];
            positions[i * 6 + 5] = b[2];
        });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        return geo;
    }, [nodes, edges]);

    const companyMat = useMemo(
        () => new THREE.MeshStandardMaterial({ color: "#c8102e", roughness: 0.35, metalness: 0.1 }),
        [],
    );
    const schoolMat = useMemo(
        () => new THREE.MeshStandardMaterial({ color: isDark ? "#f5f5f5" : "#181d27", roughness: 0.35, metalness: 0.15 }),
        [isDark],
    );
    const studentMat = useMemo(
        () => new THREE.MeshStandardMaterial({ color: isDark ? "#ee6478" : "#a60e28", roughness: 0.4, metalness: 0.08 }),
        [isDark],
    );
    const lineMat = useMemo(
        () =>
            new THREE.LineBasicMaterial({
                color: isDark ? "#717680" : "#b8bec8",
                transparent: true,
                opacity: isDark ? 0.5 : 0.72,
            }),
        [isDark],
    );

    useEffect(() => {
        return () => {
            sphereGeo.dispose();
            lineGeo.dispose();
            companyMat.dispose();
            schoolMat.dispose();
            studentMat.dispose();
            lineMat.dispose();
        };
    }, [sphereGeo, lineGeo, companyMat, schoolMat, studentMat, lineMat]);

    const currentRotY = useRef(0);
    const currentRotX = useRef(0);

    useFrame((state, delta) => {
        const g = groupRef.current;
        if (!g) return;
        const progress = scrollProgressRef.current;
        const t = state.clock.getElapsedTime();

        const targetY = (progress - 0.5) * 1.15 + Math.sin(t * 0.25) * 0.12;
        const targetX = (progress - 0.5) * 0.35 + Math.cos(t * 0.2) * 0.06;
        const step = Math.min(delta * 4.5, 0.15);

        currentRotY.current += (targetY - currentRotY.current) * step;
        currentRotX.current += (targetX - currentRotX.current) * step;

        g.rotation.y = currentRotY.current;
        g.rotation.x = currentRotX.current;
    });

    const materials = [companyMat, schoolMat, studentMat] as const;

    return (
        <group ref={groupRef}>
            <lineSegments geometry={lineGeo} material={lineMat} />
            {nodes.map((node, idx) => (
                <mesh
                    key={idx}
                    geometry={sphereGeo}
                    material={materials[node.group]}
                    position={node.position}
                    scale={node.scale}
                />
            ))}
        </group>
    );
}

export interface NetworkSceneCanvasProps {
    isActive: boolean;
    scrollProgressRef: MutableRefObject<number>;
    isDark: boolean;
}

export default function NetworkSceneCanvas({ isActive, scrollProgressRef, isDark }: NetworkSceneCanvasProps) {
    return (
        <Canvas
            dpr={[1, 1.5]}
            frameloop={isActive ? "always" : "never"}
            gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
            camera={{ position: [0, 0.2, 6.2], fov: 42 }}
            className="h-full w-full"
        >
            <ambientLight intensity={0.9} />
            <directionalLight position={[4, 6, 5]} intensity={1.1} />
            <directionalLight position={[-4, -3, 2]} intensity={0.45} />
            <NetworkGraph scrollProgressRef={scrollProgressRef} isDark={isDark} />
        </Canvas>
    );
}
