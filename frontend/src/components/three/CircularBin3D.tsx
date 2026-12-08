import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useTheme } from '../../context/ThemeContext';
import type { BinOut, WasteCategory } from '../../types/api';
import { Button } from '../ui/Button';
import { WebGLErrorBoundary } from './WebGLErrorBoundary';

export type CameraPreset = 'isometric' | 'top' | 'reset';

export interface QuadrantMeta {
  category: WasteCategory;
  label: string;
  angleDeg: number;
  colorHex: string;
  thetaStart: number;
  carouselTargetRad: number;
}

export const QUADRANT_META: readonly QuadrantMeta[] = [
  {
    category: 'BIODEGRADABLE',
    label: 'Biodegradable',
    angleDeg: 0,
    colorHex: '#10B981',
    thetaStart: 0.02,
    carouselTargetRad: -Math.PI / 4,
  },
  {
    category: 'NON_BIODEGRADABLE',
    label: 'Non-Biodegradable',
    angleDeg: 90,
    colorHex: '#3B82F6',
    thetaStart: Math.PI / 2 + 0.02,
    carouselTargetRad: -(Math.PI * 3) / 4,
  },
  {
    category: 'METAL',
    label: 'Metal',
    angleDeg: 180,
    colorHex: '#F59E0B',
    thetaStart: Math.PI + 0.02,
    carouselTargetRad: -(Math.PI * 5) / 4,
  },
  {
    category: 'NON_SEGREGATABLE',
    label: 'Non-Segregatable',
    angleDeg: 270,
    colorHex: '#EF4444',
    thetaStart: (Math.PI * 3) / 2 + 0.02,
    carouselTargetRad: -(Math.PI * 7) / 4,
  },
];

const BIN_HEIGHT = 2.32;
const BIN_BASE_Y = -1.16;
const OUTER_RADIUS = 1.48;
const WEDGE_RADIUS = 1.38;
const WEDGE_THETA_LENGTH = Math.PI / 2 - 0.04;

function getCategoryFill(bin: BinOut, category: WasteCategory): number {
  switch (category) {
    case 'BIODEGRADABLE':
      return bin.fill_biodegradable;
    case 'NON_BIODEGRADABLE':
      return bin.fill_non_biodegradable;
    case 'METAL':
      return bin.fill_metal;
    case 'NON_SEGREGATABLE':
      return bin.fill_non_segregatable;
  }
}

interface WedgeMeshProps {
  meta: QuadrantMeta;
  fillPercent: number;
  isManuallyOff: boolean;
  isSelected: boolean;
  isHovered: boolean;
  onHover: (category: WasteCategory | null) => void;
  onSelect: (category: WasteCategory) => void;
}

function CompartmentWedge({
  meta,
  fillPercent,
  isManuallyOff,
  isSelected,
  isHovered,
  onHover,
  onSelect,
}: WedgeMeshProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const currentHeightRef = useRef<number>(Math.max(0.04, (fillPercent / 100) * BIN_HEIGHT));

  const geometry = useMemo(() => {
    const geom = new THREE.CylinderGeometry(
      WEDGE_RADIUS,
      WEDGE_RADIUS,
      1,
      28,
      1,
      false,
      meta.thetaStart,
      WEDGE_THETA_LENGTH,
    );
    geom.translate(0, 0.5, 0);
    return geom;
  }, [meta.thetaStart]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  const targetHeight = useMemo(() => {
    const clamped = Math.min(100, Math.max(0, fillPercent));
    return Math.max(0.03, (clamped / 100) * BIN_HEIGHT);
  }, [fillPercent]);

  useFrame((_, delta) => {
    if (!meshRef.current) return;
    const step = Math.min(1, delta * 7);
    currentHeightRef.current = THREE.MathUtils.lerp(
      currentHeightRef.current,
      targetHeight,
      step,
    );
    meshRef.current.scale.y = currentHeightRef.current;
  });

  const displayColor = isManuallyOff ? '#475569' : meta.colorHex;
  const opacity = isManuallyOff ? 0.72 : isSelected || isHovered ? 0.96 : 0.84;

  const handlePointerOver = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    document.body.style.cursor = 'pointer';
    onHover(meta.category);
  };

  const handlePointerOut = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    document.body.style.cursor = 'auto';
    onHover(null);
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelect(meta.category);
  };

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      position={[0, BIN_BASE_Y, 0]}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
      onClick={handleClick}
    >
      <meshStandardMaterial
        color={displayColor}
        transparent
        opacity={opacity}
        roughness={0.45}
        metalness={0.12}
      />
    </mesh>
  );
}

interface CameraRigProps {
  presetTrigger: { mode: CameraPreset; nonce: number };
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}

function CameraController({ presetTrigger, controlsRef }: CameraRigProps) {
  const { camera } = useThree();

  useEffect(() => {
    const controls = controlsRef.current;
    if (presetTrigger.mode === 'top') {
      camera.position.set(0, 5.6, 0.01);
    } else {
      camera.position.set(3.4, 2.7, 3.4);
    }
    if (controls) {
      controls.target.set(0, 0, 0);
      controls.update();
    } else {
      camera.lookAt(0, 0, 0);
    }
  }, [presetTrigger, camera, controlsRef]);

  return null;
}

interface BinSceneProps {
  bin: BinOut;
  activeQuadrant: WasteCategory;
  selectedCategory: WasteCategory;
  hoveredCategory: WasteCategory | null;
  isLightTheme: boolean;
  presetTrigger: { mode: CameraPreset; nonce: number };
  onHover: (category: WasteCategory | null) => void;
  onSelect: (category: WasteCategory) => void;
}

function BinScene({
  bin,
  activeQuadrant,
  selectedCategory,
  hoveredCategory,
  isLightTheme,
  presetTrigger,
  onHover,
  onSelect,
}: BinSceneProps) {
  const carouselRef = useRef<THREE.Group>(null);
  const shellRef = useRef<THREE.Group>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  const activeMeta = useMemo(
    () => QUADRANT_META.find((q) => q.category === activeQuadrant) ?? QUADRANT_META[0],
    [activeQuadrant],
  );

  const isShutdown =
    bin.state === 'FULL_SHUTDOWN' ||
    QUADRANT_META.some((q) => getCategoryFill(bin, q.category) >= 100);
  const isUnlocked = bin.state === 'SERVICE_UNLOCKED';
  const isManuallyOff = bin.state === 'MANUALLY_OFF';

  const warningQuadrants = useMemo(
    () =>
      QUADRANT_META.filter((q) => {
        const val = getCategoryFill(bin, q.category);
        return val >= 80 && val < 100;
      }),
    [bin],
  );

  useFrame((_, delta) => {
    const step = Math.min(1, delta * 6);
    if (carouselRef.current) {
      const currentY = carouselRef.current.rotation.y;
      const targetY = activeMeta.carouselTargetRad;
      const deltaAngle = Math.atan2(Math.sin(targetY - currentY), Math.cos(targetY - currentY));
      carouselRef.current.rotation.y = currentY + deltaAngle * step;
    }
    if (shellRef.current) {
      const targetShellY = isUnlocked ? 0.58 : 0;
      shellRef.current.position.y = THREE.MathUtils.lerp(
        shellRef.current.position.y,
        targetShellY,
        step,
      );
    }
  });

  const floorColor = isLightTheme ? '#CBD5E1' : '#161E29';
  const dividerColor = isLightTheme ? '#64748B' : '#334155';
  const shellColor = isLightTheme ? '#94A3B8' : '#475569';
  const ringColor = isLightTheme ? '#64748B' : '#374151';

  return (
    <>
      <ambientLight intensity={isLightTheme ? 0.95 : 0.75} />
      <directionalLight position={[5, 8, 5]} intensity={1.05} />
      <directionalLight position={[-4, 4, -5]} intensity={0.45} />

      <CameraController presetTrigger={presetTrigger} controlsRef={controlsRef} />
      <OrbitControls
        ref={controlsRef}
        enablePan={false}
        minDistance={3.0}
        maxDistance={9.5}
        maxPolarAngle={Math.PI / 2 + 0.08}
      />

      {/* Base floor disc */}
      <mesh position={[0, BIN_BASE_Y - 0.05, 0]}>
        <cylinderGeometry args={[OUTER_RADIUS + 0.06, OUTER_RADIUS + 0.08, 0.08, 48]} />
        <meshStandardMaterial color={floorColor} roughness={0.7} metalness={0.2} />
      </mesh>

      {/* FULL_SHUTDOWN solid red base lock ring */}
      {isShutdown && (
        <mesh position={[0, BIN_BASE_Y - 0.01, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[OUTER_RADIUS + 0.1, 0.045, 16, 64]} />
          <meshStandardMaterial color="#EF4444" roughness={0.35} />
        </mesh>
      )}

      {/* Stationary top-rim drop-zone marker (+Z front) */}
      <group position={[0, BIN_BASE_Y + BIN_HEIGHT + 0.14, OUTER_RADIUS - 0.04]}>
        <mesh rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.11, 0.22, 4]} />
          <meshStandardMaterial color={activeMeta.colorHex} roughness={0.3} />
        </mesh>
      </group>

      {/* Rotating 4-quarter carousel (dividers + wedges + warning rim arcs) */}
      <group ref={carouselRef}>
        {/* Two perpendicular internal divider walls */}
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[0.03, BIN_HEIGHT, OUTER_RADIUS * 1.94]} />
          <meshStandardMaterial color={dividerColor} roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[OUTER_RADIUS * 1.94, BIN_HEIGHT, 0.03]} />
          <meshStandardMaterial color={dividerColor} roughness={0.6} />
        </mesh>

        {/* Central spindle */}
        <mesh position={[0, 0, 0]}>
          <cylinderGeometry args={[0.14, 0.14, BIN_HEIGHT + 0.08, 24]} />
          <meshStandardMaterial color={dividerColor} roughness={0.5} metalness={0.3} />
        </mesh>

        {QUADRANT_META.map((q) => (
          <CompartmentWedge
            key={q.category}
            meta={q}
            fillPercent={getCategoryFill(bin, q.category)}
            isManuallyOff={isManuallyOff}
            isSelected={selectedCategory === q.category}
            isHovered={hoveredCategory === q.category}
            onHover={onHover}
            onSelect={onSelect}
          />
        ))}

        {/* 80-99% amber rim arc accents */}
        {warningQuadrants.map((q) => (
          <mesh
            key={`${q.category}-warn-arc`}
            position={[0, BIN_BASE_Y + BIN_HEIGHT + 0.02, 0]}
            rotation={[Math.PI / 2, 0, -q.thetaStart - Math.PI / 2]}
          >
            <torusGeometry args={[OUTER_RADIUS + 0.01, 0.028, 12, 24, WEDGE_THETA_LENGTH]} />
            <meshStandardMaterial color="#F59E0B" roughness={0.3} />
          </mesh>
        ))}
      </group>

      {/* Translucent outer shell + 50% / 80% / 100% reference rings (elevates on SERVICE_UNLOCKED) */}
      <group ref={shellRef}>
        <mesh position={[0, 0, 0]}>
          <cylinderGeometry args={[OUTER_RADIUS, OUTER_RADIUS, BIN_HEIGHT, 48, 1, true]} />
          <meshStandardMaterial
            color={shellColor}
            transparent
            opacity={0.16}
            depthWrite={false}
            side={THREE.DoubleSide}
            roughness={0.25}
          />
        </mesh>

        {/* 50% reference ring */}
        <mesh position={[0, BIN_BASE_Y + BIN_HEIGHT * 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[OUTER_RADIUS + 0.005, 0.012, 8, 64]} />
          <meshBasicMaterial color={ringColor} />
        </mesh>

        {/* 80% warning threshold ring */}
        <mesh position={[0, BIN_BASE_Y + BIN_HEIGHT * 0.8, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[OUTER_RADIUS + 0.006, 0.014, 8, 64]} />
          <meshBasicMaterial color="#F59E0B" />
        </mesh>

        {/* 100% top rim ring */}
        <mesh position={[0, BIN_BASE_Y + BIN_HEIGHT, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[OUTER_RADIUS + 0.01, 0.02, 12, 64]} />
          <meshBasicMaterial color={isShutdown ? '#EF4444' : isUnlocked ? '#06B6D4' : ringColor} />
        </mesh>
      </group>
    </>
  );
}

export interface CircularBin3DProps {
  bin: BinOut;
  activeQuadrant?: WasteCategory;
  selectedCategory: WasteCategory;
  onSelectCategory: (category: WasteCategory) => void;
  lastDropTimes?: Partial<Record<WasteCategory, string>>;
  compact?: boolean;
  heightClassName?: string;
}

export function CircularBin3D({
  bin,
  activeQuadrant,
  selectedCategory,
  onSelectCategory,
  lastDropTimes,
  compact = false,
  heightClassName = 'min-h-[520px]',
}: CircularBin3DProps) {
  const { theme } = useTheme();
  const [hoveredCategory, setHoveredCategory] = useState<WasteCategory | null>(null);
  const [presetTrigger, setPresetTrigger] = useState<{ mode: CameraPreset; nonce: number }>({
    mode: 'isometric',
    nonce: 0,
  });

  const resolvedActive = activeQuadrant ?? selectedCategory;
  const hoveredMeta = hoveredCategory
    ? QUADRANT_META.find((q) => q.category === hoveredCategory) ?? null
    : null;
  const hoveredFill = hoveredMeta ? getCategoryFill(bin, hoveredMeta.category) : 0;
  const hoveredLiters = ((hoveredFill / 100) * bin.capacity_liters).toFixed(1);
  const hoveredLastDrop = hoveredMeta ? lastDropTimes?.[hoveredMeta.category] : undefined;

  const triggerPreset = (mode: CameraPreset) => {
    setPresetTrigger((prev) => ({ mode, nonce: prev.nonce + 1 }));
  };

  return (
    <div className={`relative w-full ${heightClassName} bg-surface-app overflow-hidden select-none`}>
      <WebGLErrorBoundary bin={bin}>
        <Canvas
          camera={{ position: [3.4, 2.7, 3.4], fov: 42 }}
          dpr={[1, 2]}
          onDoubleClick={() => triggerPreset('reset')}
        >
          <BinScene
            bin={bin}
            activeQuadrant={resolvedActive}
            selectedCategory={selectedCategory}
            hoveredCategory={hoveredCategory}
            isLightTheme={theme === 'light'}
            presetTrigger={presetTrigger}
            onHover={setHoveredCategory}
            onSelect={onSelectCategory}
          />
        </Canvas>
      </WebGLErrorBoundary>

      {/* Camera Preset Buttons */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
        {!compact && (
          <>
            <Button variant="secondary" size="sm" onClick={() => triggerPreset('isometric')}>
              Isometric
            </Button>
            <Button variant="secondary" size="sm" onClick={() => triggerPreset('top')}>
              Top view
            </Button>
          </>
        )}
        <Button variant="secondary" size="sm" onClick={() => triggerPreset('reset')}>
          Reset view
        </Button>
      </div>

      {/* Flat High-Opacity Hover HUD (zero glassmorphism, zero drop shadow) */}
      {hoveredMeta && (
        <div
          role="status"
          className="pointer-events-none absolute top-3 left-3 z-10 w-56 bg-surface-panel border border-border-hairline rounded p-3 flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-text-primary">{hoveredMeta.label}</span>
            <span className="font-mono text-xs font-semibold text-text-primary">
              {Math.round(hoveredFill)}%
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-text-secondary font-mono">
            <span>Volume</span>
            <span>
              {hoveredLiters} / {bin.capacity_liters.toFixed(1)} L
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-text-muted">
            <span>Last drop</span>
            <span className="font-mono">{hoveredLastDrop ?? 'No recent drop'}</span>
          </div>
        </div>
      )}

      {/* Bottom Controls Hint */}
      <div className="pointer-events-none absolute bottom-3 left-3 font-mono text-[11px] text-text-muted">
        Drag to rotate 360° · Scroll to zoom · Click wedge to inspect
      </div>
    </div>
  );
}
