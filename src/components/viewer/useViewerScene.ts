"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { colorForGood, shadedColor } from "@/lib/colors";
import { registerViewerCapture } from "@/lib/viewerCapture";
import type { Lang, PackedItem, PackingResult } from "@/lib/packing/types";
import type { SelectionRef } from "@/lib/store";

/**
 * three.js 场景生命周期（对应旧版 ht()，app.deobf.js 2261-3035）。
 *
 * 保真要点：
 * - renderer preserveDrawingBuffer:true（PDF 截图依赖）、PCFSoftShadowMap、DPR≤2；
 * - RoomEnvironment + PMREM 环境光；Hemi + 主方向光（投影）+ 补光；
 * - 木地板纹理/凹凸、四周墙 + 柜门半透明（随视角自适应）、1m 网格、柜门端标牌、集装箱线框；
 * - 托盘底座 RoundedBox、箱体 RoundedBox + 顶面名称 CanvasTexture 标签（仅未被遮挡的最高箱，≤2500）；
 * - 层排交替色由 shade 决定（旧版 re()），按 SKU 配色统一 colorForGood(id)；
 * - >2500 箱关闭阴影；
 * - 每次重建（含选中）相机回默认位（旧版 ht 内置行为）；
 * - 严格 dispose：重建时释放临时资源，卸载时释放所有缓存/纹理/渲染器。
 */

export interface ViewerBuildOptions {
  result: PackingResult;
  activeIndex: number;
  shade: boolean;
  selection: SelectionRef | null;
  lang: Lang;
}

export interface ViewerSceneController {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  build(options: ViewerBuildOptions, dark: boolean): void;
  clear(): void;
  resize(): void;
  capture(index: number): string | null;
}

interface ThemePalette {
  floor: number;
  grid: number;
  wall: number;
  containerEdge: number;
  cargoEdge: number;
  hemiGround: number;
}

function paletteFor(dark: boolean): ThemePalette {
  return dark
    ? {
        floor: 1124676,
        grid: 2770535,
        wall: 1454159,
        containerEdge: 8103641,
        cargoEdge: 14214904,
        hemiGround: 727596,
      }
    : {
        floor: 15331061,
        grid: 13884648,
        wall: 14674422,
        containerEdge: 6583435,
        cargoEdge: 988970,
        hemiGround: 14673904,
      };
}

const prefersDark = (): boolean =>
  typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;

/** 墙/柜门表面纹理（旧版 et()） */
function createSurfaceTexture(
  width: number,
  height: number,
  kind: "wall" | "door",
  dark: boolean
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const repeatX = Math.max(1, width / 2400);
  const repeatY = Math.max(1, height / 3200);
  const mapCanvas = document.createElement("canvas");
  const bumpCanvas = document.createElement("canvas");
  mapCanvas.width = bumpCanvas.width = 256;
  mapCanvas.height = bumpCanvas.height = 256;
  const mapCtx = mapCanvas.getContext("2d");
  const bumpCtx = bumpCanvas.getContext("2d");
  if (!mapCtx || !bumpCtx) {
    const empty = new THREE.CanvasTexture(mapCanvas);
    return { map: empty, bumpMap: new THREE.CanvasTexture(bumpCanvas) };
  }

  const base =
    kind === "door" ? (dark ? [80, 54, 58] : [236, 205, 199]) : dark ? [43, 58, 75] : [220, 218, 207];
  for (let x = 0; x < 256; x++) {
    const wave = (Math.cos((x / 256) * Math.PI * 16) + 1) / 2;
    const shaped = Math.pow(wave, 0.72);
    const delta = (shaped - 0.5) * (dark ? 12 : 16);
    const rgb = base.map((c) => Math.max(0, Math.min(255, Math.round(c + delta))));
    mapCtx.fillStyle = "rgb(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ")";
    mapCtx.fillRect(x, 0, 1, 256);
    const gray = Math.round(100 + shaped * 100);
    bumpCtx.fillStyle = "rgb(" + gray + "," + gray + "," + gray + ")";
    bumpCtx.fillRect(x, 0, 1, 256);
  }

  mapCtx.globalAlpha = dark ? 0.08 : 0.05;
  for (let i = 0; i < 20; i++) {
    const px = (i * 73 + 19) % 256;
    const py = (i * 47 + 31) % 220;
    const len = 10 + ((i * 23) % 30);
    mapCtx.fillStyle = i % 4 === 0 ? "#9a552f" : "#5b6570";
    mapCtx.fillRect(px, py, 1, len);
  }
  mapCtx.globalAlpha = dark ? 0.1 : 0.06;
  for (let y = 20; y < 256; y += 48) {
    for (let x = 16; x < 256; x += 32) {
      mapCtx.beginPath();
      mapCtx.arc(x, y, 1.1, 0, Math.PI * 2);
      mapCtx.fillStyle = dark ? "#b3c1cc" : "#6b7280";
      mapCtx.fill();
    }
  }
  mapCtx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(mapCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  for (const texture of [map, bumpMap]) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = 8;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bumpMap };
}

/** 木地板纹理 + 凹凸（旧版 ht 内联函数） */
function createFloorTexture(
  length: number,
  width: number,
  dark: boolean
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const repeatX = Math.max(1, length / 3200);
  const repeatY = Math.max(1, width / 900);
  const mapCanvas = document.createElement("canvas");
  const bumpCanvas = document.createElement("canvas");
  mapCanvas.width = bumpCanvas.width = 512;
  mapCanvas.height = bumpCanvas.height = 256;
  const mapCtx = mapCanvas.getContext("2d");
  const bumpCtx = bumpCanvas.getContext("2d");
  if (!mapCtx || !bumpCtx) {
    return { map: new THREE.CanvasTexture(mapCanvas), bumpMap: new THREE.CanvasTexture(bumpCanvas) };
  }

  mapCtx.fillStyle = dark ? "#263443" : "#8c755a";
  mapCtx.fillRect(0, 0, 512, 256);
  bumpCtx.fillStyle = "#8f8f8f";
  bumpCtx.fillRect(0, 0, 512, 256);

  const plank = 64;
  for (let y = 0; y < 256; y += plank) {
    mapCtx.fillStyle = dark
      ? (y / plank) % 2
        ? "#2c3b49"
        : "#314150"
      : (y / plank) % 2
        ? "#927a5d"
        : "#a18968";
    mapCtx.fillRect(0, y, 512, 61);
    mapCtx.fillStyle = dark ? "rgba(7,17,31,.55)" : "rgba(58,42,27,.38)";
    mapCtx.fillRect(0, y + plank - 3, 512, 3);
    bumpCtx.fillStyle = "#424242";
    bumpCtx.fillRect(0, y + plank - 3, 512, 3);
    for (let i = 0; i < 32; i++) {
      const gx = (i * 83 + y * 3) % 512;
      const gy = y + 8 + ((i * 17) % 48);
      const len = 12 + ((i * 31) % 58);
      mapCtx.strokeStyle = dark ? "rgba(183,199,214,.08)" : "rgba(63,42,24,.16)";
      mapCtx.lineWidth = 1;
      mapCtx.beginPath();
      mapCtx.moveTo(gx, gy);
      mapCtx.quadraticCurveTo(gx + len / 2, gy + (i % 3) - 1, gx + len, gy);
      mapCtx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(mapCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  for (const texture of [map, bumpMap]) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = 8;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bumpMap };
}

/** 地面接触阴影贴图（旧版 ht 内联） */
function createBlobTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, 1024, 256);
    const layers = [
      { alpha: 0.22, padX: 52, padY: 32, r: 36 },
      { alpha: 0.35, padX: 36, padY: 22, r: 26 },
      { alpha: 0.45, padX: 20, padY: 12, r: 16 },
    ];
    for (const layer of layers) {
      ctx.fillStyle = "rgba(0, 0, 0, " + layer.alpha + ")";
      const x = layer.padX;
      const y = layer.padY;
      const w = 1024 - layer.padX * 2;
      const h = 256 - layer.padY * 2;
      const r = layer.r;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
      ctx.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 顶面名称文字贴图材质（旧版 ct()） */
function createNameMaterial(name: string): THREE.MeshBasicMaterial {
  const label = String(name || "未命名货物");
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  }
  ctx.clearRect(0, 0, 512, 144);
  ctx.font = '700 52px system-ui, "Microsoft YaHei", -apple-system, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  let text = label.trim() || "未命名货物";
  if (ctx.measureText(text).width > 460) {
    const chars = Array.from(text);
    while (chars.length > 1 && ctx.measureText(chars.join("") + "…").width > 460) chars.pop();
    text = chars.join("") + "…";
  }

  ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 1;
  ctx.strokeStyle = "rgba(15, 23, 42, 0.88)";
  ctx.lineWidth = 6;
  ctx.lineJoin = "round";
  ctx.strokeText(text, 256, 72);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, 256, 72);

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
  });
}

/** 柜门端标牌材质（旧版 je） */
function createDoorSignMaterial(lang: Lang): THREE.MeshBasicMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.font =
      lang === "en"
        ? "bold 64px system-ui, sans-serif"
        : 'bold 68px system-ui, "Microsoft YaHei", sans-serif';
    ctx.fillStyle = "rgba(244, 63, 94, 0.78)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(lang === "en" ? "DOOR" : lang === "ja" ? "ドア" : "柜门", 128, 66);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

interface WallEntry {
  mesh: THREE.Mesh;
  normal: THREE.Vector3;
  center: THREE.Vector3;
  baseOpacity: number;
}

class ViewerScene implements ViewerSceneController {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;

  private readonly canvas: HTMLCanvasElement;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly fill: THREE.DirectionalLight;
  private readonly envTarget: THREE.WebGLRenderTarget;
  private content = new THREE.Group();
  private walls: WallEntry[] = [];
  private current: ViewerBuildOptions | null = null;
  private dark = prefersDark();

  private tempGeometries: THREE.BufferGeometry[] = [];
  private tempMaterials: THREE.Material[] = [];
  private readonly geometryCache = new Map<string, THREE.BufferGeometry>();
  private readonly materialCache = new Map<string, THREE.Material>();
  private readonly surfaceTextureCache = new Map<string, { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }>();
  private readonly floorTextureCache = new Map<string, { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }>();
  private readonly nameMaterialCache = new Map<string, THREE.MeshBasicMaterial>();
  private readonly doorMaterialCache = new Map<Lang, THREE.MeshBasicMaterial>();
  private blobTexture: THREE.CanvasTexture | null = null;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const width = canvas.clientWidth || 800;
    const height = canvas.clientHeight || 440;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      alpha: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const room = new RoomEnvironment(this.renderer);
    this.envTarget = pmrem.fromScene(room, 0.04);
    room.dispose();
    pmrem.dispose();

    this.scene = new THREE.Scene();
    this.scene.background = null;
    this.scene.environment = this.envTarget.texture;

    this.camera = new THREE.PerspectiveCamera(50, width / height, 1, 200000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.495;

    const palette = paletteFor(this.dark);
    this.hemi = new THREE.HemisphereLight(16317180, palette.hemiGround, 0.45);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(16777215, 1.45);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0001;
    this.sun.shadow.normalBias = 1.6;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.fill = new THREE.DirectionalLight(this.dark ? 8103641 : 9680088, 0.25);
    this.scene.add(this.fill);
    this.scene.add(this.fill.target);

    this.scene.add(this.content);
    canvas.addEventListener("contextmenu", this.preventContextMenu);
    this.renderer.setAnimationLoop(this.loop);
  }

  private preventContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  private loop = (): void => {
    if (this.disposed) return;
    this.controls.update();
    this.updateWallOpacity();
    this.renderer.render(this.scene, this.camera);
  };

  private pushTemp<T extends THREE.BufferGeometry>(geometry: T): T {
    this.tempGeometries.push(geometry);
    return geometry;
  }

  private pushTempMaterial<T extends THREE.Material>(material: T): T {
    this.tempMaterials.push(material);
    return material;
  }

  private cachedGeometry<T extends THREE.BufferGeometry>(key: string, create: () => T): T {
    const hit = this.geometryCache.get(key) as T | undefined;
    if (hit) return hit;
    const geometry = create();
    this.geometryCache.set(key, geometry);
    return geometry;
  }

  private roundedBox(length: number, height: number, width: number, radius?: number): THREE.BufferGeometry {
    const r =
      radius ?? Math.max(2.5, Math.min(7, Math.min(length, width, height) * 0.018));
    const key = "r|" + Math.round(length) + "|" + Math.round(height) + "|" + Math.round(width) + "|" + r.toFixed(1);
    return this.cachedGeometry(key, () => new RoundedBoxGeometry(length, height, width, 2, r));
  }

  private edgeGeometry(length: number, height: number, width: number): THREE.EdgesGeometry {
    const key = "e|" + Math.round(length) + "|" + Math.round(height) + "|" + Math.round(width);
    return this.cachedGeometry(key, () => {
      const box = new THREE.BoxGeometry(length, height, width);
      const edges = new THREE.EdgesGeometry(box);
      box.dispose();
      return edges;
    });
  }

  private labelGeometry(width: number, height: number): THREE.PlaneGeometry {
    const key = "l|" + Math.round(width) + "|" + Math.round(height);
    return this.cachedGeometry(key, () => new THREE.PlaneGeometry(width, height));
  }

  private boxMaterial(color: string | number, roughness = 0.4, metalness = 0.1): THREE.Material {
    const key = "m|" + String(color) + "|" + roughness + "|" + metalness;
    const hit = this.materialCache.get(key);
    if (hit) return hit;
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      envMapIntensity: 0.35,
    });
    this.materialCache.set(key, material);
    return material;
  }

  private nameMaterial(name: string): THREE.MeshBasicMaterial {
    const key = String(name || "未命名货物");
    const hit = this.nameMaterialCache.get(key);
    if (hit) return hit;
    const material = createNameMaterial(key);
    this.nameMaterialCache.set(key, material);
    return material;
  }

  private surfaceTexture(width: number, height: number, kind: "wall" | "door"): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const key =
      (this.dark ? "dark" : "light") +
      "|" +
      kind +
      "|" +
      Math.max(1, width / 2400).toFixed(2) +
      "|" +
      Math.max(1, height / 3200).toFixed(2);
    const hit = this.surfaceTextureCache.get(key);
    if (hit) return hit;
    const created = createSurfaceTexture(width, height, kind, this.dark);
    this.surfaceTextureCache.set(key, created);
    return created;
  }

  private floorTexture(length: number, width: number): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const key =
      (this.dark ? "dark" : "light") +
      "|floor|" +
      Math.max(1, length / 3200).toFixed(2) +
      "|" +
      Math.max(1, width / 900).toFixed(2);
    const hit = this.floorTextureCache.get(key);
    if (hit) return hit;
    const created = createFloorTexture(length, width, this.dark);
    this.floorTextureCache.set(key, created);
    return created;
  }

  private syncSize(): void {
    const width = this.canvas.clientWidth || 800;
    const height = this.canvas.clientHeight || 440;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  resize(): void {
    if (this.disposed) return;
    this.syncSize();
    this.renderer.render(this.scene, this.camera);
  }

  render(): void {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
  }

  clear(): void {
    if (this.disposed) return;
    this.current = null;
    this.disposeTemp();
    this.replaceContent();
    this.renderer.render(this.scene, this.camera);
  }

  private replaceContent(): void {
    this.scene.remove(this.content);
    this.content = new THREE.Group();
    this.scene.add(this.content);
    this.walls = [];
  }

  private disposeTemp(): void {
    for (const geometry of this.tempGeometries) geometry.dispose();
    for (const material of this.tempMaterials) material.dispose();
    this.tempGeometries = [];
    this.tempMaterials = [];
  }

  private updateWallOpacity(): void {
    if (!this.walls.length) return;
    const cameraPosition = this.camera.position;
    const dir = new THREE.Vector3();
    for (const wall of this.walls) {
      dir.subVectors(cameraPosition, wall.center).normalize();
      const dot = dir.dot(wall.normal);
      let target = wall.baseOpacity;
      if (dot > 0.05) {
        const t = Math.min(1, (dot - 0.05) / 0.5);
        target = wall.baseOpacity * (1 - t) + t * 0.01;
      }
      const material = wall.mesh.material as THREE.MeshPhysicalMaterial;
      material.opacity += (target - material.opacity) * 0.18;
    }
  }

  /** 未被遮挡的最高箱索引集合（旧版 _0x123908，上限 2500） */
  private visibleLabelIndexes(items: PackedItem[]): Set<number> {
    const tops = new Map<string, { idx: number; top: number; item: PackedItem }>();
    items.forEach((item, idx) => {
      const key = [item.x, item.y, item.L, item.W]
        .map((v) => Math.round(+v || 0))
        .join("|");
      const top = (+item.z || 0) + (+item.H || 0);
      const prev = tops.get(key);
      if (!prev || top > prev.top) tops.set(key, { idx, top, item });
    });
    const candidates = [...tops.values()];
    candidates.sort(
      (a, b) => b.top - a.top || a.item.x - b.item.x || a.item.y - b.item.y
    );
    const visible = new Set<number>();
    for (const candidate of candidates) {
      const item = candidate.item;
      const top = (+item.z || 0) + (+item.H || 0);
      let covered = false;
      for (const other of items) {
        if (
          (+other.z || 0) >= top - 2 &&
          other.x < item.x + item.L - 2 &&
          other.x + other.L > item.x + 2 &&
          other.y < item.y + item.W - 2 &&
          other.y + other.W > item.y + 2
        ) {
          covered = true;
          break;
        }
      }
      if (!covered) visible.add(candidate.idx);
      if (visible.size >= 2500) break;
    }
    return visible;
  }

  private addNameLabel(item: PackedItem, index: number): void {
    const ratio = 512 / 144;
    let planeWidth = Math.min(item.L * 0.82, 1100);
    let planeHeight = planeWidth / ratio;
    if (planeHeight > item.W * 0.62) {
      planeHeight = item.W * 0.62;
      planeWidth = planeHeight * ratio;
    }
    if (!(planeWidth > 0) || !(planeHeight > 0)) return;

    const mesh = new THREE.Mesh(this.labelGeometry(planeWidth, planeHeight), this.nameMaterial(item.name));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(
      item.x + item.L / 2,
      item.z + item.H + Math.max(1, item.H * 0.002),
      item.y + item.W / 2
    );
    mesh.renderOrder = 3;
    mesh.userData = Object.assign({}, item, { boxIdx: index, part: "nameLabel" });
    this.content.add(mesh);
  }

  build(options: ViewerBuildOptions, dark: boolean): void {
    if (this.disposed) return;
    this.current = options;
    this.dark = dark;
    const palette = paletteFor(dark);
    this.hemi.groundColor.set(palette.hemiGround);
    this.fill.color.set(dark ? 8103641 : 9680088);

    this.disposeTemp();
    this.replaceContent();
    this.syncSize();

    const result = options.result;
    const container = result.containers[options.activeIndex];
    if (!container) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    const spec = result.spec;
    const items = container.items;
    const smallScene = items.length <= 2500;

    this.sun.castShadow = smallScene;
    this.sun.position.set(spec.l * 1.05, spec.h * 2.35, spec.w * 1.6);
    this.sun.target.position.set(spec.l * 0.48, spec.h * 0.25, spec.w * 0.48);
    this.sun.target.updateMatrixWorld();
    this.fill.position.set(-spec.l * 0.45, spec.h * 1.3, -spec.w * 0.9);
    this.fill.target.position.set(spec.l * 0.48, spec.h * 0.25, spec.w * 0.48);
    this.fill.target.updateMatrixWorld();

    const shadowCamera = this.sun.shadow.camera as THREE.OrthographicCamera;
    const radius = Math.sqrt(spec.l * spec.l + spec.w * spec.w + spec.h * spec.h) * 0.58;
    shadowCamera.left = -radius;
    shadowCamera.right = radius;
    shadowCamera.top = radius;
    shadowCamera.bottom = -radius;
    shadowCamera.near = 100;
    shadowCamera.far = radius * 6;
    shadowCamera.updateProjectionMatrix();

    const gridSize = Math.max(spec.l * 3.2, 32000);
    const grid = new THREE.GridHelper(
      gridSize,
      64,
      dark ? 3890050 : 9741240,
      dark ? 1451322 : 14870768
    );
    grid.position.set(spec.l / 2, -54.6, spec.w / 2);
    const gridMaterial = grid.material as THREE.Material;
    gridMaterial.transparent = true;
    gridMaterial.opacity = dark ? 0.32 : 0.42;
    gridMaterial.depthWrite = false;
    grid.raycast = () => {};
    this.content.add(grid);

    const shadowPlane = new THREE.Mesh(
      this.pushTemp(new THREE.PlaneGeometry(gridSize, gridSize)),
      this.pushTempMaterial(new THREE.ShadowMaterial({ opacity: dark ? 0.38 : 0.22 }))
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(spec.l / 2, -55, spec.w / 2);
    shadowPlane.receiveShadow = true;
    shadowPlane.raycast = () => {};
    this.content.add(shadowPlane);

    this.blobTexture ??= createBlobTexture();
    const blob = new THREE.Mesh(
      this.pushTemp(new THREE.PlaneGeometry(spec.l * 1.06, spec.w * 1.2)),
      this.pushTempMaterial(
        new THREE.MeshBasicMaterial({
          map: this.blobTexture,
          transparent: true,
          opacity: dark ? 0.85 : 0.62,
          depthWrite: false,
        })
      )
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.set(spec.l / 2, -54.2, spec.w / 2);
    blob.raycast = () => {};
    this.content.add(blob);

    const floor = this.floorTexture(spec.l, spec.w);
    const floorMesh = new THREE.Mesh(
      this.pushTemp(new THREE.PlaneGeometry(spec.l, spec.w)),
      this.pushTempMaterial(
        new THREE.MeshStandardMaterial({
          map: floor.map,
          bumpMap: floor.bumpMap,
          bumpScale: 5,
          roughness: 0.85,
          metalness: 0.05,
        })
      )
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(spec.l / 2, 0, spec.w / 2);
    floorMesh.receiveShadow = true;
    floorMesh.raycast = () => {};
    this.content.add(floorMesh);

    const base = new THREE.Mesh(
      this.pushTemp(new THREE.BoxGeometry(spec.l, 45, spec.w)),
      this.pushTempMaterial(
        new THREE.MeshStandardMaterial({
          color: dark ? 1976635 : 3359061,
          roughness: 0.7,
          metalness: 0.3,
        })
      )
    );
    base.position.set(spec.l / 2, -22.5, spec.w / 2);
    base.receiveShadow = true;
    base.castShadow = true;
    base.raycast = () => {};
    this.content.add(base);

    // 1m 网格线
    const linePositions: number[] = [];
    for (let x = 1000; x < spec.l - 0.5; x += 1000) linePositions.push(x, 0, 0, x, 0, spec.w);
    for (let z = 1000; z < spec.w - 0.5; z += 1000) linePositions.push(0, 0, z, spec.l, 0, z);
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute("position", new THREE.Float32BufferAttribute(linePositions, 3));
    const gridLines = new THREE.LineSegments(
      this.pushTemp(lineGeometry),
      this.pushTempMaterial(
        new THREE.LineBasicMaterial({ color: palette.grid, transparent: true, opacity: 0.65 })
      )
    );
    gridLines.position.y = 0.6;
    gridLines.raycast = () => {};
    this.content.add(gridLines);

    // 四周墙 / 柜门（半透明，随视角自适应）
    const addWall = (
      width: number,
      height: number,
      position: THREE.Vector3,
      rotY: number,
      rotX: number,
      normal: THREE.Vector3,
      kind: "wall" | "door",
      opacity: number
    ): void => {
      const surface = this.surfaceTexture(width, height, kind);
      const material = this.pushTempMaterial(
        new THREE.MeshPhysicalMaterial({
          color: kind === "door" ? 16758207 : dark ? 9741240 : 13751771,
          map: surface.map,
          bumpMap: surface.bumpMap,
          bumpScale: kind === "door" ? 3 : 2.5,
          roughness: kind === "door" ? 0.32 : 0.28,
          metalness: kind === "door" ? 0.22 : 0.16,
          transmission: kind === "door" ? 0.9 : 0.92,
          ior: 1.15,
          transparent: true,
          opacity,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const mesh = new THREE.Mesh(this.pushTemp(new THREE.PlaneGeometry(width, height)), material);
      mesh.rotation.y = rotY;
      mesh.rotation.x = rotX;
      mesh.position.copy(position);
      mesh.raycast = () => {};
      this.content.add(mesh);
      this.walls.push({
        mesh,
        normal: normal.clone().normalize(),
        center: position.clone(),
        baseOpacity: opacity,
      });
    };

    addWall(spec.w, spec.h, new THREE.Vector3(0, spec.h / 2, spec.w / 2), Math.PI / 2, 0, new THREE.Vector3(-1, 0, 0), "wall", 0.08);
    addWall(spec.l, spec.h, new THREE.Vector3(spec.l / 2, spec.h / 2, 0), 0, 0, new THREE.Vector3(0, 0, -1), "wall", 0.08);
    addWall(spec.l, spec.h, new THREE.Vector3(spec.l / 2, spec.h / 2, spec.w), Math.PI, 0, new THREE.Vector3(0, 0, 1), "wall", 0.08);
    addWall(spec.l, spec.w, new THREE.Vector3(spec.l / 2, spec.h, spec.w / 2), 0, Math.PI / 2, new THREE.Vector3(0, 1, 0), "wall", 0.05);

    // 柜门框 + 锁杆
    const postWidth = Math.max(68, Math.min(100, spec.w * 0.038));
    const railHeight = Math.max(50, Math.min(78, spec.w * 0.028));
    const frameMaterial = this.pushTempMaterial(
      new THREE.MeshStandardMaterial({ color: dark ? 4674921 : 6583435, roughness: 0.45, metalness: 0.65 })
    );
    const darkFrameMaterial = this.pushTempMaterial(
      new THREE.MeshStandardMaterial({ color: dark ? 3359061 : 4674921, roughness: 0.5, metalness: 0.75 })
    );
    const addFrame = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x: number,
      y: number,
      z: number
    ): void => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.raycast = () => {};
      this.content.add(mesh);
    };

    const postGeometry = this.pushTemp(new THREE.BoxGeometry(postWidth, spec.h, postWidth));
    for (const x of [0, spec.l]) {
      for (const z of [0, spec.w]) addFrame(postGeometry, frameMaterial, x, spec.h / 2, z);
    }
    const capWidth = postWidth * 1.35;
    const capHeight = Math.min(110, spec.h * 0.048);
    const capGeometry = this.pushTemp(new THREE.BoxGeometry(capWidth, capHeight, capWidth));
    for (const x of [0, spec.l]) {
      for (const z of [0, spec.w]) {
        addFrame(capGeometry, darkFrameMaterial, x, -capHeight / 2 + 5, z);
        addFrame(capGeometry, darkFrameMaterial, x, spec.h + capHeight / 2 - 5, z);
      }
    }
    const longRailTop = this.pushTemp(new THREE.BoxGeometry(spec.l, railHeight, postWidth));
    for (const z of [0, spec.w]) addFrame(longRailTop, frameMaterial, spec.l / 2, spec.h + railHeight / 2, z);
    const sideRailTop = this.pushTemp(new THREE.BoxGeometry(postWidth, railHeight, spec.w));
    for (const x of [0, spec.l]) addFrame(sideRailTop, frameMaterial, x, spec.h + railHeight / 2, spec.w / 2);
    const longRailBottom = this.pushTemp(new THREE.BoxGeometry(spec.l, railHeight, postWidth));
    for (const z of [0, spec.w]) addFrame(longRailBottom, frameMaterial, spec.l / 2, -railHeight / 2, z);
    const sideRailBottom = this.pushTemp(new THREE.BoxGeometry(postWidth, railHeight, spec.w));
    for (const x of [0, spec.l]) addFrame(sideRailBottom, frameMaterial, x, -railHeight / 2, spec.w / 2);

    const crossCount = Math.max(8, Math.min(22, Math.round(spec.l / 800)));
    const crossSpacing = spec.l / crossCount;
    const crossGeometry = this.pushTemp(new THREE.BoxGeometry(postWidth * 0.6, railHeight * 0.7, spec.w - postWidth));
    for (let i = 1; i < crossCount; i++) {
      addFrame(crossGeometry, darkFrameMaterial, i * crossSpacing, -railHeight / 2, spec.w / 2);
    }

    const doorX = spec.l + 2;
    const doorLinePositions = [
      doorX, 0, 0,
      doorX, spec.h, 0,
      doorX, spec.h, 0,
      doorX, spec.h, spec.w,
      doorX, spec.h, spec.w,
      doorX, 0, spec.w,
      doorX, 0, spec.w,
      doorX, 0, 0,
      doorX, 0, spec.w / 2,
      doorX, spec.h, spec.w / 2,
    ];
    const doorLineGeometry = new THREE.BufferGeometry();
    doorLineGeometry.setAttribute("position", new THREE.Float32BufferAttribute(doorLinePositions, 3));
    const doorLines = new THREE.LineSegments(
      this.pushTemp(doorLineGeometry),
      this.pushTempMaterial(new THREE.LineBasicMaterial({ color: 16478597, transparent: true, opacity: 0.85 }))
    );
    doorLines.renderOrder = 2;
    doorLines.raycast = () => {};
    this.content.add(doorLines);

    for (const z of [spec.w / 4, (spec.w * 3) / 4]) {
      const rod = new THREE.Mesh(
        this.pushTemp(new THREE.CylinderGeometry(18, 18, spec.h * 0.72, 12)),
        darkFrameMaterial
      );
      rod.position.set(doorX + 8, spec.h * 0.5, z);
      rod.castShadow = true;
      rod.raycast = () => {};
      this.content.add(rod);
      for (const y of [spec.h * 0.2, spec.h * 0.8]) {
        const handle = new THREE.Mesh(this.pushTemp(new THREE.BoxGeometry(34, 76, 52)), darkFrameMaterial);
        handle.position.set(doorX + 10, y, z);
        handle.raycast = () => {};
        this.content.add(handle);
      }
    }

    // 柜门端标牌（三语）
    let doorMaterial = this.doorMaterialCache.get(options.lang);
    if (!doorMaterial) {
      doorMaterial = createDoorSignMaterial(options.lang);
      this.doorMaterialCache.set(options.lang, doorMaterial);
    }
    const doorSign = new THREE.Mesh(this.pushTemp(new THREE.PlaneGeometry(900, 450)), doorMaterial);
    doorSign.position.set(spec.l + 40, Math.min(spec.h * 0.62, 1700), spec.w / 2);
    doorSign.rotation.y = Math.PI / 2;
    doorSign.raycast = () => {};
    this.content.add(doorSign);

    // 集装箱线框
    const containerWire = new THREE.LineSegments(
      this.edgeGeometry(spec.l, spec.h, spec.w),
      this.pushTempMaterial(
        new THREE.LineBasicMaterial({ color: palette.containerEdge, transparent: true, opacity: 0.35 })
      )
    );
    containerWire.position.set(spec.l / 2, spec.h / 2, spec.w / 2);
    containerWire.raycast = () => {};
    this.content.add(containerWire);

    // 托盘 / 箱体 + 名称标签
    const cargoEdgeMaterial = this.pushTempMaterial(
      new THREE.LineBasicMaterial({ color: palette.cargoEdge, transparent: true, opacity: 0.25 })
    );
    const addEdges = (length: number, height: number, width: number, position: THREE.Vector3, item: PackedItem, index: number, part: string): void => {
      if (!(height > 0)) return;
      const edges = new THREE.LineSegments(this.edgeGeometry(length, height, width), cargoEdgeMaterial);
      edges.position.copy(position);
      edges.userData = Object.assign({}, item, { boxIdx: index, part });
      edges.raycast = () => {};
      this.content.add(edges);
    };

    const labelIndexes = this.visibleLabelIndexes(items);
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      const color = colorForGood(Number(item.refId ?? item.colorKey ?? 0));
      const baseColor = options.shade ? shadedColor(color, item) : color;

      if (item.isPallet) {
        const palletHeight = Number(item.palletH) || 0;
        if (palletHeight > 0) {
          const geometry = this.roundedBox(item.L, palletHeight, item.W, 3);
          const mesh = new THREE.Mesh(geometry, this.boxMaterial(9133620, 0.75, 0.08));
          mesh.position.set(item.x + item.L / 2, item.z + palletHeight / 2, item.y + item.W / 2);
          mesh.castShadow = smallScene;
          mesh.receiveShadow = smallScene;
          mesh.userData = Object.assign({}, item, { boxIdx: index, part: "pallet" });
          this.content.add(mesh);
          addEdges(item.L, palletHeight, item.W, mesh.position, item, index, "palletEdge");
        }
        const goodsHeight = Number(item.goodsH) || 0;
        if (goodsHeight > 0) {
          const geometry = this.roundedBox(item.L, goodsHeight, item.W);
          const mesh = new THREE.Mesh(geometry, this.boxMaterial(baseColor));
          mesh.position.set(
            item.x + item.L / 2,
            item.z + palletHeight + goodsHeight / 2,
            item.y + item.W / 2
          );
          mesh.castShadow = smallScene;
          mesh.receiveShadow = smallScene;
          mesh.userData = Object.assign({}, item, { boxIdx: index, part: "goods" });
          this.content.add(mesh);
          addEdges(item.L, goodsHeight, item.W, mesh.position, item, index, "goodsEdge");
        }
      } else {
        const geometry = this.roundedBox(item.L, item.H, item.W);
        const mesh = new THREE.Mesh(geometry, this.boxMaterial(baseColor));
        mesh.position.set(item.x + item.L / 2, item.z + item.H / 2, item.y + item.W / 2);
        mesh.castShadow = smallScene;
        mesh.receiveShadow = smallScene;
        mesh.userData = Object.assign({}, item, { boxIdx: index, part: "carton" });
        this.content.add(mesh);
        addEdges(item.L, item.H, item.W, mesh.position, item, index, "cartonEdge");
      }

      if (labelIndexes.has(index)) this.addNameLabel(item, index);
    }

    // 选中框
    const selection = options.selection;
    if (selection && selection.containerIdx === options.activeIndex && items[selection.itemIdx]) {
      const item = items[selection.itemIdx];
      const selectionBox = new THREE.LineSegments(
        this.pushTemp(new THREE.EdgesGeometry(this.pushTemp(new THREE.BoxGeometry(item.L, item.H, item.W)))),
        this.pushTempMaterial(new THREE.LineBasicMaterial({ color: 16498468, linewidth: 3 }))
      );
      selectionBox.position.set(item.x + item.L / 2, item.z + item.H / 2, item.y + item.W / 2);
      selectionBox.userData = { boxIdx: selection.itemIdx, part: "sel" };
      selectionBox.raycast = () => {};
      this.content.add(selectionBox);
    }

    // 相机每次重建回默认位（旧版保真）
    const center = new THREE.Vector3(spec.l / 2, spec.h / 2, spec.w / 2);
    const cameraRadius =
      Math.sqrt((spec.l + 520) * (spec.l + 520) + (spec.h + 80) * (spec.h + 80) + spec.w * spec.w) / 2;
    const fov = (this.camera.fov * Math.PI) / 180;
    const distance = (cameraRadius / Math.sin(fov / 2)) * 1.12;
    const direction = new THREE.Vector3(1, 0.82, 1).normalize();
    this.camera.position.copy(center.clone().add(direction.multiplyScalar(distance)));
    this.camera.lookAt(center);
    this.controls.target.copy(center);
    this.controls.minDistance = distance * 0.15;
    this.controls.maxDistance = distance * 2.5;
    this.controls.update();

    this.updateWallOpacity();
    this.renderer.render(this.scene, this.camera);
  }

  /** PDF 截图：临时渲染指定柜 → render → toDataURL → 恢复当前柜 */
  capture(index: number): string | null {
    if (this.disposed || !this.current) return null;
    const current = this.current;
    if (!current.result.containers[index]) return null;

    this.build({ ...current, activeIndex: index, selection: null }, this.dark);
    let dataUrl: string | null = null;
    try {
      dataUrl = this.renderer.domElement.toDataURL("image/png");
    } catch {
      dataUrl = null;
    }
    this.build(current, this.dark);
    return dataUrl;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.canvas.removeEventListener("contextmenu", this.preventContextMenu);
    this.controls.dispose();
    this.disposeTemp();
    this.scene.remove(this.content);

    for (const geometry of this.geometryCache.values()) geometry.dispose();
    for (const material of this.materialCache.values()) material.dispose();
    this.geometryCache.clear();
    this.materialCache.clear();

    for (const surface of this.surfaceTextureCache.values()) {
      surface.map.dispose();
      surface.bumpMap.dispose();
    }
    this.surfaceTextureCache.clear();
    for (const floor of this.floorTextureCache.values()) {
      floor.map.dispose();
      floor.bumpMap.dispose();
    }
    this.floorTextureCache.clear();

    for (const material of this.nameMaterialCache.values()) {
      material.map?.dispose();
      material.dispose();
    }
    this.nameMaterialCache.clear();
    for (const material of this.doorMaterialCache.values()) {
      material.map?.dispose();
      material.dispose();
    }
    this.doorMaterialCache.clear();

    this.blobTexture?.dispose();
    this.blobTexture = null;
    this.envTarget.dispose();
    this.scene.environment = null;
    this.renderer.dispose();
  }
}

export interface UseViewerSceneOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  result: PackingResult | null;
  activeContainer: number;
  shade: boolean;
  selection: SelectionRef | null;
  lang: Lang;
}

export interface UseViewerSceneResult {
  controllerRef: RefObject<ViewerSceneController | null>;
  /** 页签切换后主动调用（旧版移动端双 rAF resize） */
  requestResize: () => void;
}

export function useViewerScene({
  canvasRef,
  result,
  activeContainer,
  shade,
  selection,
  lang,
}: UseViewerSceneOptions): UseViewerSceneResult {
  const controllerRef = useRef<ViewerSceneController | null>(null);
  const [themeTick, setThemeTick] = useState(0);
  const darkRef = useRef(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    darkRef.current = media.matches;
    const onChange = () => {
      darkRef.current = media.matches;
      setThemeTick((tick) => tick + 1);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  // 渲染器 + 监听器生命周期（init effect 先于下方 build effect 执行）
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let scene: ViewerScene | null = null;
    try {
      scene = new ViewerScene(canvas);
      darkRef.current = prefersDark();
      controllerRef.current = scene;
    } catch {
      scene = null;
    }
    if (!scene) return;

    registerViewerCapture({
      captureContainer: (index) => scene?.capture(index) ?? null,
    });
    const observer = new ResizeObserver(() => scene?.resize());
    observer.observe(canvas);
    const onWindowResize = () => scene?.resize();
    window.addEventListener("resize", onWindowResize);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", onWindowResize);
      registerViewerCapture(null);
      controllerRef.current = null;
      scene?.dispose();
    };
  }, [canvasRef]);

  // 数据 / 柜 / shade / 选中 / 语言 / 主题变化 → 重建场景（相当于旧版 ht()）
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    if (!result) {
      controller.clear();
      return;
    }
    controller.build({ result, activeIndex: activeContainer, shade, selection, lang }, darkRef.current);
  }, [result, activeContainer, shade, selection, lang, themeTick]);

  const requestResize = useCallback(() => {
    controllerRef.current?.resize();
  }, []);

  return { controllerRef, requestResize };
}
