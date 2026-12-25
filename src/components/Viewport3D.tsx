import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Box,
  CheckCircle2,
  AlertTriangle,
  Grid3X3,
  Plus,
  RotateCcw,
  Upload,
  Sparkles,
} from 'lucide-react';
import type {
  FinishType,
  PrinterBuildVolume,
  PublicFilament,
} from '../../shared/types';
import type { ParsedModel } from '../lib/meshParser';
import type { Locale } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';

interface Viewport3DProps {
  model: ParsedModel | null;
  selectedFilaments: Array<{ filament: PublicFilament; sharePercent: number }>;
  componentFilaments?: Record<string, PublicFilament>;
  colorByComponent?: boolean;
  activeComponentId?: string | null;
  onSelectComponent?: (componentId: string) => void;
  scalePercent: number;
  printer: PrinterBuildVolume;
  fitsBuildPlate: boolean;
  scaledDimensionsMm: { x: number; y: number; z: number } | null;
  parsing: boolean;
  error: string | null;
  locale: Locale;
  onFilesSelected: (files: File[]) => void;
  onAppendFiles?: (files: File[]) => void;
  onLoadSample: (kind: 'planter' | 'bracket') => void;
}

interface LayerBandUniforms {
  bandCount: number;
  minY: number;
  maxY: number;
  bandMaxT: [number, number, number, number];
  bandColors: [THREE.Color, THREE.Color, THREE.Color, THREE.Color];
}

function computeLayerBands(
  geom: THREE.BufferGeometry,
  filaments: Array<{ filament: PublicFilament; sharePercent: number }>
): LayerBandUniforms {
  geom.computeBoundingBox();
  const minY = geom.boundingBox?.min.y ?? 0;
  const maxY = geom.boundingBox?.max.y ?? 1;

  const list = filaments.slice(0, 4);
  const totalShare =
    list.reduce((acc, item) => acc + Math.max(1, item.sharePercent), 0) || 100;

  const bandMaxT: [number, number, number, number] = [1, 1, 1, 1];
  const fallbackColor = new THREE.Color(list[0]?.filament.colorHex || '#c75b39');
  const bandColors: [THREE.Color, THREE.Color, THREE.Color, THREE.Color] = [
    fallbackColor.clone(),
    fallbackColor.clone(),
    fallbackColor.clone(),
    fallbackColor.clone(),
  ];

  let accum = 0;
  for (let i = 0; i < list.length; i++) {
    accum += Math.max(1, list[i].sharePercent) / totalShare;
    bandMaxT[i] = i === list.length - 1 ? 1.01 : accum;
    bandColors[i] = new THREE.Color(list[i].filament.colorHex);
  }

  return {
    bandCount: list.length,
    minY,
    maxY,
    bandMaxT,
    bandColors,
  };
}

function buildMaterialForFilament(
  hex: string,
  finish: FinishType,
  wireframe: boolean,
  layerBands: LayerBandUniforms | null
): THREE.MeshPhysicalMaterial {
  const isMultiLayer = Boolean(layerBands && layerBands.bandCount > 1);
  const baseColor = isMultiLayer ? 0xffffff : hex;

  let mat: THREE.MeshPhysicalMaterial;
  switch (finish) {
    case 'Silk':
      mat = new THREE.MeshPhysicalMaterial({
        color: baseColor,
        roughness: 0.24,
        metalness: 0.58,
        clearcoat: 0.45,
        clearcoatRoughness: 0.18,
        wireframe,
      });
      break;
    case 'Glossy':
      mat = new THREE.MeshPhysicalMaterial({
        color: baseColor,
        roughness: 0.22,
        metalness: 0.05,
        clearcoat: 0.65,
        clearcoatRoughness: 0.16,
        wireframe,
      });
      break;
    case 'Translucent':
      mat = new THREE.MeshPhysicalMaterial({
        color: baseColor,
        roughness: 0.18,
        metalness: 0.0,
        transparent: true,
        opacity: 0.76,
        clearcoat: 0.5,
        wireframe,
      });
      break;
    case 'Sparkle':
      mat = new THREE.MeshPhysicalMaterial({
        color: baseColor,
        roughness: 0.46,
        metalness: 0.34,
        clearcoat: 0.3,
        wireframe,
      });
      break;
    case 'Glow':
      mat = new THREE.MeshPhysicalMaterial({
        color: baseColor,
        emissive: isMultiLayer ? 0x000000 : hex,
        emissiveIntensity: 0.24,
        roughness: 0.52,
        metalness: 0.04,
        clearcoat: 0.12,
        wireframe,
      });
      break;
    case 'Matte':
    default:
      mat = new THREE.MeshPhysicalMaterial({
        color: baseColor,
        roughness: 0.84,
        metalness: 0.02,
        clearcoat: 0.04,
        wireframe,
      });
      break;
  }

  // Per-pixel crisp horizontal layer color separation (no blurry vertex interpolation)
  if (isMultiLayer && layerBands) {
    mat.customProgramCacheKey = () => 'chroma-layer-bands-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uBandCount = { value: layerBands.bandCount };
      shader.uniforms.uMinY = { value: layerBands.minY };
      shader.uniforms.uMaxY = { value: layerBands.maxY };
      shader.uniforms.uBandMaxT = { value: layerBands.bandMaxT };
      shader.uniforms.uBandColors = { value: layerBands.bandColors };

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vLayerY;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvLayerY = position.y;'
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying float vLayerY;
uniform int uBandCount;
uniform float uMinY;
uniform float uMaxY;
uniform float uBandMaxT[4];
uniform vec3 uBandColors[4];`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
if (uBandCount > 1) {
  float layerSpan = max(0.0001, uMaxY - uMinY);
  float layerT = clamp((vLayerY - uMinY) / layerSpan, 0.0, 1.0);
  vec3 layerCol = uBandColors[0];
  if (uBandCount > 1 && layerT > uBandMaxT[0]) layerCol = uBandColors[1];
  if (uBandCount > 2 && layerT > uBandMaxT[1]) layerCol = uBandColors[2];
  if (uBandCount > 3 && layerT > uBandMaxT[2]) layerCol = uBandColors[3];
  diffuseColor.rgb *= layerCol;
}`
        );
    };
  }

  return mat;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  model,
  selectedFilaments,
  componentFilaments,
  colorByComponent = false,
  activeComponentId = null,
  onSelectComponent,
  scalePercent,
  printer,
  fitsBuildPlate,
  scaledDimensionsMm,
  parsing,
  error,
  locale,
  onFilesSelected,
  onAppendFiles,
  onLoadSample,
}) => {
  const t = TRANSLATIONS[locale];
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const appendInputRef = useRef<HTMLInputElement | null>(null);
  const onSelectComponentRef = useRef(onSelectComponent);
  onSelectComponentRef.current = onSelectComponent;

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const meshGroupRef = useRef<THREE.Group | null>(null);
  const plateGroupRef = useRef<THREE.Group | null>(null);

  const [wireframe, setWireframe] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // Initialize Three.js studio scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eceae3');
    sceneRef.current = scene;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 480;

    const camera = new THREE.PerspectiveCamera(40, width / height, 1, 2500);
    camera.position.set(220, 175, 250);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 40;
    controls.maxDistance = 900;
    controls.target.set(0, 35, 0);
    controlsRef.current = controls;

    // 3-point industrial studio lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0xd4cfc4, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.55);
    keyLight.position.set(160, 290, 180);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 20;
    keyLight.shadow.camera.far = 900;
    const d = 180;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe5edf8, 0.6);
    fillLight.position.set(-190, 140, -140);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.45);
    rimLight.position.set(0, 120, -240);
    scene.add(rimLight);

    const plateGroup = new THREE.Group();
    plateGroupRef.current = plateGroup;
    scene.add(plateGroup);

    const meshGroup = new THREE.Group();
    meshGroupRef.current = meshGroup;
    scene.add(meshGroup);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (!onSelectComponentRef.current) return;
      const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (dist > 6) return; // Ignore orbit drags

      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hits = raycaster.intersectObjects(meshGroup.children, false);
      const hitCompId = hits[0]?.object?.userData?.componentId as
        | string
        | undefined;
      if (hitCompId) {
        onSelectComponentRef.current(hitCompId);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  // Build plate & printer volume guide
  useEffect(() => {
    const plateGroup = plateGroupRef.current;
    if (!plateGroup) return;

    while (plateGroup.children.length > 0) {
      const child = plateGroup.children.pop()!;
      plateGroup.remove(child);
    }

    const plateW = printer.xMm;
    const plateD = printer.yMm;
    const plateH = printer.zMm;

    // Textured PEI-inspired plate slab
    const plateGeom = new THREE.BoxGeometry(plateW, 3, plateD);
    const plateMat = new THREE.MeshStandardMaterial({
      color: '#2b2d31',
      roughness: 0.78,
      metalness: 0.12,
    });
    const plateMesh = new THREE.Mesh(plateGeom, plateMat);
    plateMesh.position.y = -1.55;
    plateMesh.receiveShadow = true;
    plateGroup.add(plateMesh);

    // Calibrated drafting grid on top of build plate
    const gridSize = Math.max(plateW, plateD);
    const divisions = Math.round(gridSize / 16);
    const grid = new THREE.GridHelper(gridSize, divisions, 0x52565e, 0x3b3e45);
    grid.position.y = 0.05;
    grid.scale.set(plateW / gridSize, 1, plateD / gridSize);
    plateGroup.add(grid);

    // Subtle build-volume bounding frame
    const boxGeom = new THREE.BoxGeometry(plateW, plateH, plateD);
    const edges = new THREE.EdgesGeometry(boxGeom);
    const lineMat = new THREE.LineBasicMaterial({
      color: fitsBuildPlate ? 0x9c988e : 0xbe123c,
      transparent: true,
      opacity: fitsBuildPlate ? 0.35 : 0.75,
    });
    const frame = new THREE.LineSegments(edges, lineMat);
    frame.position.y = plateH / 2;
    plateGroup.add(frame);
  }, [printer.xMm, printer.yMm, printer.zMm, fitsBuildPlate]);

  // Update active 3D model mesh, scale, and filament shader
  useEffect(() => {
    const meshGroup = meshGroupRef.current;
    if (!meshGroup) return;

    while (meshGroup.children.length > 0) {
      const child = meshGroup.children.pop() as THREE.Mesh;
      if (child.geometry) child.geometry.dispose();
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      } else if (child.material) {
        child.material.dispose();
      }
      meshGroup.remove(child);
    }

    if (!model) return;

    const primary = selectedFilaments[0]?.filament;
    const scale = Math.max(0.1, scalePercent / 100);

    if (colorByComponent && model.components && model.components.length > 1) {
      for (const comp of model.components) {
        const compFil = componentFilaments?.[comp.id] || primary;
        const compGeom = comp.geometry.clone();
        const compMat = buildMaterialForFilament(
          compFil?.colorHex || '#c75b39',
          compFil?.finish || 'Matte',
          wireframe,
          null
        );
        if (activeComponentId && comp.id === activeComponentId) {
          compMat.emissive = new THREE.Color('#ffffff');
          compMat.emissiveIntensity = 0.14;
        }
        const compMesh = new THREE.Mesh(compGeom, compMat);
        compMesh.userData.componentId = comp.id;
        compMesh.scale.setScalar(scale);
        compMesh.castShadow = true;
        compMesh.receiveShadow = true;
        meshGroup.add(compMesh);
      }
      return;
    }

    const isMulticolor = selectedFilaments.length > 1;
    const geom = model.geometry.clone();
    const layerBands = isMulticolor
      ? computeLayerBands(geom, selectedFilaments)
      : null;

    const material = buildMaterialForFilament(
      primary?.colorHex || '#c75b39',
      primary?.finish || 'Matte',
      wireframe,
      layerBands
    );

    const mesh = new THREE.Mesh(geom, material);
    mesh.scale.setScalar(scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    meshGroup.add(mesh);
  }, [model, selectedFilaments, componentFilaments, colorByComponent, activeComponentId, scalePercent, wireframe]);

  const focusCameraOnModel = () => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    if (!model) {
      camera.position.set(220, 175, 250);
      controls.target.set(0, 35, 0);
      controls.update();
      return;
    }

    const scale = Math.max(0.1, scalePercent / 100);
    const w = model.dimensionsMm.x * scale;
    const d = model.dimensionsMm.y * scale;
    const h = model.dimensionsMm.z * scale;
    const radius = Math.max(w, d, h) * 0.65;
    const dist = Math.max(115, radius * 2.6);

    controls.target.set(0, h * 0.45, 0);
    camera.position.set(dist * 0.85, Math.max(65, h * 0.9 + dist * 0.45), dist * 0.95);
    controls.update();
  };

  // Auto-frame camera whenever a new model is loaded
  useEffect(() => {
    focusCameraOnModel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) onFilesSelected(files);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      onFilesSelected(files);
      e.target.value = '';
    }
  };

  const handleAppendChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0 && onAppendFiles) {
      onAppendFiles(files);
      e.target.value = '';
    }
  };

  const dims = scaledDimensionsMm || model?.dimensionsMm || null;

  return (
    <div className="viewport-card">
      <input
        ref={fileInputRef}
        id="model-file-input"
        type="file"
        multiple
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />
      <input
        ref={appendInputRef}
        id="model-append-input"
        type="file"
        multiple
        style={{ display: 'none' }}
        onChange={handleAppendChange}
      />

      <div
        className={`viewport-canvas-wrap ${dragActive ? 'drag-active' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
      >
        <div className="viewport-top-bar">
          <div className="viewport-badges">
            <span className="viewport-chip viewport-printer-chip">
              <Box size={13} />
              <span className="chip-text-truncate">
                {printer.name} ({printer.xMm}×{printer.yMm}×{printer.zMm})
              </span>
            </span>

            {model && (
              <span
                className={`viewport-chip ${fitsBuildPlate ? 'ok' : 'danger'}`}
              >
                {fitsBuildPlate ? (
                  <CheckCircle2 size={13} />
                ) : (
                  <AlertTriangle size={13} />
                )}
                <span>{fitsBuildPlate ? t.fitsPlate : t.exceedsPlate}</span>
              </span>
            )}
          </div>

          <div className="viewport-toolbar">
            {model && (
              <>
                {onAppendFiles && (
                  <button
                    type="button"
                    id="btn-viewport-add-object"
                    className="icon-btn"
                    title={locale === 'zh-TW' ? '新增物件到同盤' : 'Add Object to Plate'}
                    aria-label={locale === 'zh-TW' ? '新增物件到同盤' : 'Add Object to Plate'}
                    onClick={() => appendInputRef.current?.click()}
                  >
                    <Plus size={14} />
                    <span className="btn-label-desktop">
                      {locale === 'zh-TW' ? '新增物件' : 'Add Object'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  id="btn-replace-model"
                  className="icon-btn"
                  title={t.replaceFile}
                  aria-label={t.replaceFile}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={14} />
                  <span className="btn-label-desktop">{t.replaceFile}</span>
                </button>
                <button
                  type="button"
                  id="btn-toggle-wireframe"
                  className={`icon-btn ${wireframe ? 'active' : ''}`}
                  title={t.wireframe}
                  aria-label={t.wireframe}
                  onClick={() => setWireframe((v) => !v)}
                >
                  <Grid3X3 size={14} />
                  <span className="btn-label-desktop">{t.wireframe}</span>
                </button>
                <button
                  type="button"
                  id="btn-reset-camera"
                  className="icon-btn"
                  title={t.resetCamera}
                  aria-label={t.resetCamera}
                  onClick={focusCameraOnModel}
                >
                  <RotateCcw size={14} />
                  <span className="btn-label-desktop">{t.resetCamera}</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div ref={containerRef} style={{ width: '100%', height: '100%' }} />

        {colorByComponent && model?.components && model.components.length > 1 && (
          <div
            style={{
              position: 'absolute',
              left: 12,
              bottom: 12,
              zIndex: 4,
              pointerEvents: 'none',
            }}
          >
            <span className="viewport-chip" style={{ fontSize: 11.5 }}>
              {locale === 'zh-TW'
                ? `偵測到 ${model.components.length} 個物件 · 點擊 3D 物件即可選取上色`
                : `${model.components.length} objects detected · Click any 3D object to select & paint`}
            </span>
          </div>
        )}

        {!model && (
          <div className="upload-overlay">
            <div className="upload-box">
              <div className="upload-icon-wrap">
                <Upload size={22} />
              </div>
              <h2 className="upload-title">{t.uploadTitle}</h2>
              <p className="upload-sub">{t.uploadSubtitle}</p>

              {error && (
                <div
                  className="stock-banner insufficient"
                  style={{ marginBottom: 14, textAlign: 'left' }}
                >
                  <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                  <span>{error}</span>
                </div>
              )}

              <div className="upload-actions">
                <button
                  type="button"
                  id="btn-upload-model"
                  className="btn btn-primary"
                  disabled={parsing}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={15} />
                  <span>{parsing ? t.parsingModel : t.uploadButton}</span>
                </button>

                <div className="sample-row">
                  <button
                    type="button"
                    id="btn-sample-planter"
                    className="btn btn-secondary btn-sm"
                    disabled={parsing}
                    onClick={() => onLoadSample('planter')}
                  >
                    <Sparkles size={13} />
                    <span>{t.loadSamplePlanter}</span>
                  </button>
                  <button
                    type="button"
                    id="btn-sample-bracket"
                    className="btn btn-secondary btn-sm"
                    disabled={parsing}
                    onClick={() => onLoadSample('bracket')}
                  >
                    <Box size={13} />
                    <span>{t.loadSampleBracket}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Model Geometry Telemetry */}
      <div className="telemetry-bar">
        <div className="telemetry-cell">
          <span className="telemetry-label">FILE</span>
          <span className="telemetry-value" title={model?.fileName || '-'}>
            {model ? model.fileName : '—'}
          </span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">{t.dimensions}</span>
          <span className="telemetry-value">
            {dims ? `${dims.x} × ${dims.y} × ${dims.z}` : '—'}
          </span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">{t.volume}</span>
          <span className="telemetry-value">
            {model
              ? `${(
                  model.volumeCm3 * Math.pow(scalePercent / 100, 3)
                ).toFixed(1)} cm³`
              : '—'}
          </span>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-label">{t.triangles}</span>
          <span className="telemetry-value">
            {model ? model.triangleCount.toLocaleString('en-US') : '—'}
          </span>
        </div>
      </div>
    </div>
  );
};
