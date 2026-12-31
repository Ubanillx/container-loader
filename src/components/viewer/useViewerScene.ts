"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { colorForGood, shadedColor } from "@/lib/colors";
import type { GuideSession } from "@/components/results/useGuideSession";
import { registerViewerCapture } from "@/lib/viewerCapture";
import type { ContainerResult, ContainerSpec, Lang, PackedItem, PackingResult, SlipSheet } from "@/lib/packing/types";
import { validSheetFlaps } from "@/lib/packing/slipSheets";
import { sheetVertices } from "./slipSheetGeometry";
import type { SelectionRef } from "@/lib/store";
import { computeFleetLayout, type FleetPlacement } from "./fleetLayout";
import { isWedgeItem, wedgePalletCarton, type ItemGeometry } from "@/lib/packing/wedge";
import { createNameOcclusionIndex, measureNameLabel, NAME_LABEL_FONT, NAME_LABEL_LIMIT, visibleNameSurfaces } from "./nameLabels";
import { createWedgeGeometry, wedgeGeometryKey } from "./wedgeGeometry";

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
 * - 相机预设按视口取景，选择货物及切换着色时保留当前视角；
 * - 严格 dispose：重建时释放临时资源，卸载时释放所有缓存/纹理/渲染器。
 */

export interface ViewerBuildOptions {
  factoryColors?: ReadonlyMap<number, number>;
  sheetDrafts?: SlipSheet[];
  guideFrame?: GuideSession["frame"];
  result: PackingResult;
  activeIndex: number;
  shade: boolean;
  selection: SelectionRef | null;
  highlightSku: number | null;
  lang: Lang;
  mode: "single" | "all";
}

export interface ViewerSceneController {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  build(options: ViewerBuildOptions, dark: boolean): void;
  clear(): void;
  resize(): void;
  setViewPreset(preset: ViewPreset): void;
  focusItem(item: PackedItem, containerIdx?: number): void;
  focusSku(items: Array<PackedItem | { item: PackedItem; containerIdx: number }>): void;
  capture(index: number, result?: PackingResult): string | null;
}

export type ViewPreset = "iso" | "side" | "door" | "top";

const VIEW_DIRECTIONS: Record<ViewPreset, [number, number, number]> = {
  iso: [0.78, 0.82, 1],
  side: [0, 0.002, 1],
  door: [1, 0.002, 0],
  top: [0.001, 1, 0.002],
};

interface ThemePalette {
  containerEdge: number;
  cargoEdge: number;
  hemiGround: number;
}

function paletteFor(dark: boolean): ThemePalette {
  return dark
    ? {
        containerEdge: 0x94a3b8,
        cargoEdge: 14214904,
        hemiGround: 727596,
      }
    : {
        containerEdge: 0x475569,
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

function createStudioTexture(length: number, width: number, dark: boolean, kind: "grid" | "shadow"): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const halfX = canvas.width / 2;
    const halfY = canvas.height / 2;
    if (kind === "grid") {
      ctx.strokeStyle = dark ? "rgba(148, 163, 184, 0.11)" : "rgba(51, 65, 85, 0.09)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const stepX = canvas.width * 1000 / length;
      const stepY = canvas.height * 1000 / width;
      for (let x = halfX % stepX; x < canvas.width; x += stepX) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
      }
      for (let y = halfY % stepY; y < canvas.height; y += stepY) {
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
      }
      ctx.stroke();
      ctx.globalCompositeOperation = "destination-in";
    }
    ctx.translate(halfX, halfY);
    ctx.scale(halfX, halfY);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    if (kind === "grid") {
      gradient.addColorStop(0, "#fff");
      gradient.addColorStop(0.46, "rgba(255, 255, 255, 0.88)");
      gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
    } else {
      gradient.addColorStop(0, dark ? "rgba(0, 0, 0, 0.52)" : "rgba(15, 23, 42, 0.22)");
      gradient.addColorStop(0.62, dark ? "rgba(0, 0, 0, 0.38)" : "rgba(15, 23, 42, 0.16)");
      gradient.addColorStop(1, "rgba(15, 23, 42, 0)");
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(-1, -1, 2, 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function createDimensionTexture(value: number, dark: boolean, lang: Lang): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const label = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(value) + " mm";
    ctx.font = '500 36px "Consolas", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const halfWidth = Math.min(124, ctx.measureText(label).width / 2 + 12);
    ctx.fillStyle = dark ? "rgba(15, 23, 42, 0.9)" : "rgba(248, 250, 252, 0.93)";
    ctx.beginPath();
    ctx.roundRect(128 - halfWidth, 7, 2 * halfWidth, 50, 8);
    ctx.fill();
    ctx.fillStyle = dark ? "#cbd5e1" : "#475569";
    ctx.fillText(label, 128, 33, 228);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 共用货物名称贴图材质。 */
function createNameMaterial(name: string): THREE.MeshBasicMaterial {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  }
  ctx.font = NAME_LABEL_FONT;
  const { text, width, height } = measureNameLabel(name, (text) => ctx.measureText(text).width);
  canvas.width = width;
  canvas.height = height;
  ctx.font = NAME_LABEL_FONT;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 1;
  ctx.strokeStyle = "rgba(15, 23, 42, 0.94)";
  ctx.lineWidth = 8;
  ctx.lineJoin = "round";
  ctx.strokeText(text, width / 2, height / 2);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, width / 2, height / 2);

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
    ctx.fillStyle = "#94a3b8";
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
  private fleetPlacements: FleetPlacement[] = [];
  private dark = prefersDark();
  private viewPreset: ViewPreset = "iso";
  private framedPosition = new THREE.Vector3();
  private framedTarget = new THREE.Vector3();

  private tempGeometries: THREE.BufferGeometry[] = [];
  private tempMaterials: THREE.Material[] = [];
  private tempTextures: THREE.Texture[] = [];
  private dimensionCallouts: { group: THREE.Group; label: THREE.Sprite; anchor: THREE.Vector3; direction: THREE.Vector3 }[] = [];
  private readonly viewDirection = new THREE.Vector3();
  private readonly geometryCache = new Map<string, THREE.BufferGeometry>();
  private readonly materialCache = new Map<string, THREE.Material>();
  private readonly surfaceTextureCache = new Map<string, { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }>();
  private readonly floorTextureCache = new Map<string, { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }>();
  private readonly nameMaterialCache = new Map<string, THREE.MeshBasicMaterial>();
  private readonly doorMaterialCache = new Map<Lang, THREE.MeshBasicMaterial>();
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
    this.render();
  };

  private pushTemp<T extends THREE.BufferGeometry>(geometry: T): T {
    this.tempGeometries.push(geometry);
    return geometry;
  }

  private pushTempMaterial<T extends THREE.Material>(material: T): T {
    this.tempMaterials.push(material);
    return material;
  }

  private pushTempTexture<T extends THREE.Texture>(texture: T): T {
    this.tempTextures.push(texture);
    return texture;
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

  private cargoGeometry(item: ItemGeometry): THREE.BufferGeometry {
    if (!isWedgeItem(item)) return this.roundedBox(item.L, item.H, item.W);
    return this.cachedGeometry(`w|${wedgeGeometryKey(item)}`, () => createWedgeGeometry(item));
  }

  private cargoEdges(item: ItemGeometry): THREE.EdgesGeometry {
    if (!isWedgeItem(item)) return this.edgeGeometry(item.L, item.H, item.W);
    return this.cachedGeometry(`we|${wedgeGeometryKey(item)}`, () => new THREE.EdgesGeometry(this.cargoGeometry(item)));
  }

  private addWedgePallet(item: PackedItem, index: number, containerIdx: number, material: (flipped: boolean) => THREE.Material,
    edgeMaterial: THREE.Material, castShadow: boolean, offsetX = 0, offsetZ = 0): void {
    if (!item.wedgePallet) return;
    for (const carton of item.wedgePallet.cartons) {
      const oriented = wedgePalletCarton(item, carton);
      const mesh = new THREE.Mesh(this.cargoGeometry(oriented), material(Boolean(carton.wedgeFlip)));
      mesh.position.set(offsetX + oriented.x + oriented.L / 2, oriented.z + oriented.H / 2,
        offsetZ + oriented.y + oriented.W / 2);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = castShadow;
      mesh.userData = { containerIdx, boxIdx: index, part: "goods" };
      this.content.add(mesh);
      const edges = new THREE.LineSegments(this.cargoEdges(oriented), edgeMaterial);
      edges.position.copy(mesh.position);
      edges.raycast = () => {};
      this.content.add(edges);
    }
  }

  private addSlipSheets(container: ContainerResult, sheets: SlipSheet[], highlighted = false, offsetX = 0, offsetZ = 0) {
    if (!sheets.length) return;
    const { paper, edges } = sheetVertices(container, sheets);
    const geometry = (positions: number[]) => this.pushTemp(new THREE.BufferGeometry()
      .setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)));
    const color = getComputedStyle(this.canvas).getPropertyValue("--slip-sheet").trim();
    const add = (mesh: THREE.Mesh | THREE.LineSegments, order: number) => {
      mesh.position.set(offsetX, 0, offsetZ);
      mesh.renderOrder = order;
      mesh.raycast = () => {};
      this.content.add(mesh);
    };
    const surface = this.pushTempMaterial(new THREE.MeshBasicMaterial({
      color, side: THREE.DoubleSide, transparent: true, opacity: highlighted ? 0.85 : 0.68, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    }));
    add(new THREE.Mesh(geometry(paper), surface), 2);
    add(new THREE.LineSegments(geometry(edges), this.pushTempMaterial(new THREE.LineBasicMaterial({
      color, transparent: true, depthWrite: false,
    }))), 4);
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

  private syncSize(): boolean {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (!width || !height) return false;
    const changed = this.camera.aspect !== width / height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    return changed;
  }

  resize(): void {
    if (this.disposed) return;
    if (this.syncSize() && this.camera.position.distanceToSquared(this.framedPosition) < 1 &&
        this.controls.target.distanceToSquared(this.framedTarget) < 1) {
      this.frameView();
    }
    // setSize resets the drawing buffer. Paint before yielding to the browser.
    this.render();
  }

  setViewPreset(preset: ViewPreset): void {
    if (this.disposed) return;
    this.viewPreset = preset;
    this.frameView();
    this.render();
  }

  focusItem(item: PackedItem, containerIdx = this.current?.activeIndex ?? 0): void {
    const placement = this.fleetPlacements.find((entry) => entry.containerIdx === containerIdx);
    const center = new THREE.Vector3(item.x + item.L / 2 + (placement?.offsetX ?? 0), item.z + item.H / 2, item.y + item.W / 2 + (placement?.offsetZ ?? 0));
    this.camera.position.add(center.clone().sub(this.controls.target));
    this.controls.target.copy(center);
    this.controls.update();
    this.updateWallOpacity();
    this.render();
  }

  focusSku(items: Array<PackedItem | { item: PackedItem; containerIdx: number }>): void {
    const bounds = new THREE.Box3();
    const corner = new THREE.Vector3();
    for (const entry of items) {
      const wrapped = "containerIdx" in entry ? entry as { item: PackedItem; containerIdx: number } : null;
      const item = wrapped ? wrapped.item : entry as PackedItem;
      const containerIdx = wrapped?.containerIdx ?? this.current?.activeIndex ?? 0;
      const placement = this.fleetPlacements.find((candidate) => candidate.containerIdx === containerIdx);
      const offsetX = placement?.offsetX ?? 0;
      const offsetZ = placement?.offsetZ ?? 0;
      bounds.expandByPoint(corner.set(item.x + offsetX, item.z, item.y + offsetZ));
      bounds.expandByPoint(corner.set(item.x + item.L + offsetX, item.z + item.H, item.y + item.W + offsetZ));
    }
    const current = this.current;
    const focused = current?.sheetDrafts?.length === 1 ? current.sheetDrafts[0] : undefined;
    if (current && focused?.itemIndices.length && validSheetFlaps(focused)) {
      const { paper } = sheetVertices(current.result.containers[current.activeIndex], [focused]);
      for (let i = 0; i < paper.length; i += 3) bounds.expandByPoint(corner.fromArray(paper, i));
    }
    if (bounds.isEmpty()) return;
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    const offset = this.camera.position.clone().sub(this.controls.target);
    const vSlope = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const halfFov = Math.atan(vSlope * Math.min(1, this.camera.aspect));
    // Give each sheet the same scale, even when the first preview starts from a full-container view.
    const fit = sphere.radius / Math.sin(halfFov);
    const distance = focused ? fit * 1.3 : Math.max(fit * 1.2, offset.length() * 0.5);
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.target.copy(sphere.center);
    this.camera.position.copy(sphere.center).add(offset.setLength(distance));
    this.controls.update();
    this.controls.enableDamping = true;
    this.updateWallOpacity();
    this.render();
  }

  private frameView(): void {
    this.camera.up.set(0, this.viewPreset === "top" ? 0 : 1, this.viewPreset === "top" ? -1 : 0);
    if (this.current?.mode === "all") {
      const layout = computeFleetLayout(this.current.result.containers);
      const bounds = layout.bounds;
      const target = new THREE.Vector3(bounds.centerX, bounds.centerY, bounds.centerZ);
      const direction = new THREE.Vector3(...VIEW_DIRECTIONS[this.viewPreset]).normalize();
      const right = new THREE.Vector3().crossVectors(this.camera.up, direction).normalize();
      const up = new THREE.Vector3().crossVectors(direction, right);
      const vFov = THREE.MathUtils.degToRad(this.camera.fov);
      const aspect = Math.max(0.35, this.camera.aspect);
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
      const xSlope = Math.tan(vFov / 2) * aspect;
      const ySlope = Math.tan(vFov / 2);
      const compact = this.canvas.clientWidth < 600;
      const padX = 240;
      const padZ = 240;
      const padTop = 760;
      const padBottom = 140;
      let cornerDistance = 0;
      for (const x of [bounds.minX - target.x - padX, bounds.maxX - target.x + padX]) {
        for (const y of [bounds.minY - target.y - padBottom, bounds.maxY - target.y + padTop]) {
          for (const z of [bounds.minZ - target.z - padZ, bounds.maxZ - target.z + padZ]) {
            const corner = new THREE.Vector3(x, y, z);
            cornerDistance = Math.max(cornerDistance, corner.dot(direction) + Math.max(
              Math.abs(corner.dot(right)) / (xSlope * (compact ? 0.84 : 0.86)),
              Math.abs(corner.dot(up)) / (ySlope * (compact ? 0.62 : 0.78)),
            ));
          }
        }
      }
      const radius = Math.hypot(bounds.length + padX * 2, bounds.height + padTop, bounds.width + padZ * 2) / 2;
      const minFov = Math.min(vFov, hFov);
      const sphereDistance = radius / Math.sin(minFov / 2);
      const distance = Math.max(cornerDistance, sphereDistance * (compact ? 0.92 : 0.72));
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.target.copy(target);
      this.camera.position.copy(target).addScaledVector(direction, distance);
      this.camera.near = Math.max(1, distance / 10000);
      this.camera.far = Math.max(200000, distance * 8);
      this.camera.updateProjectionMatrix();
      this.controls.minDistance = Math.max(100, distance * 0.12);
      this.controls.maxDistance = distance * 3;
      this.controls.update();
      this.controls.enableDamping = true;
      this.framedPosition.copy(this.camera.position);
      this.framedTarget.copy(this.controls.target);
      this.updateWallOpacity();
      return;
    }
    const spec = this.current?.result.containers[this.current.activeIndex]?.spec;
    if (!spec) return;

    const target = new THREE.Vector3(spec.l / 2, spec.h / 2, spec.w / 2);
    const direction = new THREE.Vector3(...VIEW_DIRECTIONS[this.viewPreset]).normalize();
    const right = new THREE.Vector3().crossVectors(this.camera.up, direction).normalize();
    const up = new THREE.Vector3().crossVectors(direction, right);
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.45, this.camera.aspect));
    const margin = this.dimensionOffset(spec);
    const cameraRadius = Math.hypot(spec.l + margin, spec.h + 120, spec.w + margin) / 2;
    const minFov = Math.min(vFov, hFov);
    const sphereDistance = cameraRadius / Math.sin(minFov / 2);
    const xSlope = Math.tan(vFov / 2) * this.camera.aspect;
    const ySlope = Math.tan(vFov / 2);
    const compact = this.canvas.clientWidth < 600;
    // Fit the oriented container inside the unobstructed part of the viewport.
    // Check each corner at its actual depth so side and door views remain legible.
    let cornerDistance = 0;
    for (const x of [-target.x - 60, target.x + margin + 160]) {
      for (const y of [-target.y - 70, target.y + 100]) {
        for (const z of [-target.z, target.z + margin + 160]) {
          const corner = new THREE.Vector3(x, y, z);
          cornerDistance = Math.max(cornerDistance, corner.dot(direction) + Math.max(
            Math.abs(corner.dot(right)) / (xSlope * (compact ? 0.86 : 0.83)),
            Math.abs(corner.dot(up)) / (ySlope * (compact ? 0.60 : 0.78)),
          ));
        }
      }
    }
    const framing = this.camera.aspect >= 1.1 ? 0.96 : 1.08;
    const distance = this.viewPreset === "iso" ? sphereDistance * framing : Math.max(cornerDistance, sphereDistance * 0.3);

    // Discard any remaining drag inertia before applying a preset.
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.target.copy(target);
    this.camera.position.copy(target).addScaledVector(direction, distance);
    this.camera.near = Math.max(1, Math.min(32, Math.max(spec.l, spec.w, spec.h) * 0.005));
    this.camera.far = 200000;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = distance * 0.15;
    this.controls.maxDistance = distance * 2.5;
    this.controls.update();
    this.controls.enableDamping = true;
    this.framedPosition.copy(this.camera.position);
    this.framedTarget.copy(this.controls.target);
    this.updateWallOpacity();
  }

  render(): void {
    if (this.disposed) return;
    if (this.dimensionCallouts.length) {
      this.camera.getWorldDirection(this.viewDirection);
      const scale = 18 * 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / Math.max(1, this.canvas.clientHeight);
      this.camera.updateMatrixWorld();
      const placed: THREE.Vector3[] = [];
      for (const { group, label, anchor, direction } of this.dimensionCallouts) {
        group.visible = Math.abs(this.viewDirection.dot(direction)) < 0.92;
        if (!group.visible) continue;
        const point = anchor.clone().project(this.camera);
        const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
        for (const other of placed) {
          if (Math.abs(point.x - other.x) * width < 148 && Math.abs(point.y - other.y) * height < 42) {
            point.y = other.y + 44 / Math.max(1, height);
          }
        }
        placed.push(point);
        label.position.copy(point).unproject(this.camera);
        label.scale.set(4 * scale, scale, 1);
      }
    }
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
    this.dimensionCallouts = [];
  }

  private disposeTemp(): void {
    for (const geometry of this.tempGeometries) geometry.dispose();
    for (const material of this.tempMaterials) material.dispose();
    for (const texture of this.tempTextures) texture.dispose();
    this.tempGeometries = [];
    this.tempMaterials = [];
    this.tempTextures = [];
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
  private addNameLabels(item: PackedItem, boxIdx: number, containerIdx: number, blocked: ReturnType<typeof createNameOcclusionIndex>,
    budget: number, selected: boolean, offsetX = 0, offsetZ = 0): number {
    if (budget <= 0) return 0;
    const material = this.nameMaterial(item.name);
    const canvas = material.map?.image as HTMLCanvasElement | undefined;
    const surfaces = visibleNameSurfaces(item, blocked, budget, selected, canvas && canvas.width / canvas.height);
    for (const { face, center, width, height, slope } of surfaces) {
      const mesh = new THREE.Mesh(this.labelGeometry(1, 1), material);
      mesh.scale.set(width, height, 1);
      mesh.position.set(offsetX + center.x, center.z, offsetZ + center.y);
      if (face === "z") mesh.rotation.x = -Math.PI / 2;
      else if (face === "x") mesh.rotation.y = Math.PI / 2;
      const normal = new THREE.Vector3(Number(face === "x"), Number(face === "z"), Number(face === "y"));
      if (slope) {
        const x = slope.axis === "x" ? slope.rise : 0;
        const y = slope.axis === "y" ? slope.rise : 0;
        const tangent = new THREE.Vector3(1, x, 0).normalize();
        const across = new THREE.Vector3(0, -y, -1).normalize();
        normal.crossVectors(tangent, across);
        mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(tangent, across, normal));
        mesh.scale.set(width * Math.hypot(1, x), height * Math.hypot(1, y), 1);
      }
      mesh.position.addScaledVector(normal, Math.max(1, item.H * 0.002));
      mesh.renderOrder = 3;
      mesh.userData = Object.assign({}, item, { containerIdx, boxIdx, part: "nameLabel" });
      this.content.add(mesh);
    }
    return surfaces.length;
  }

  private addStudioGround(spec: ContainerSpec): void {
    const gridLength = Math.max(spec.l * 2.2, 12000);
    const gridWidth = Math.max(spec.w * 4, spec.l * 1.1, 9000);
    const addPlane = (length: number, width: number, y: number, kind: "grid" | "shadow") => {
      const map = this.pushTempTexture(createStudioTexture(length, width, this.dark, kind));
      const plane = new THREE.Mesh(
        this.pushTemp(new THREE.PlaneGeometry(length, width)),
        this.pushTempMaterial(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })),
      );
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(spec.l / 2, y, spec.w / 2);
      plane.raycast = () => {};
      this.content.add(plane);
    };
    addPlane(gridLength, gridWidth, -58, "grid");
    addPlane(spec.l * 1.23, spec.w * 1.58, -54, "shadow");

    const plinth = new THREE.Mesh(
      this.pushTemp(new THREE.BoxGeometry(spec.l + 48, 30, spec.w + 48)),
      this.pushTempMaterial(new THREE.MeshStandardMaterial({
        color: this.dark ? 0x243349 : 0x8b9bb0,
        roughness: 0.55,
        metalness: 0.34,
        envMapIntensity: this.dark ? 0.65 : 0.3,
      })),
    );
    plinth.position.set(spec.l / 2, -18, spec.w / 2);
    plinth.receiveShadow = true;
    plinth.raycast = () => {};
    this.content.add(plinth);
  }

  private dimensionOffset(spec: ContainerSpec): number {
    return THREE.MathUtils.clamp(Math.min(spec.w, spec.h) * 0.22, 180, 580);
  }

  private addDimensions(spec: ContainerSpec, lang: Lang): void {
    const { l, w, h } = spec;
    const offset = this.dimensionOffset(spec);
    const lineMaterial = this.pushTempMaterial(new THREE.LineBasicMaterial({
      color: this.dark ? 0x94a3b8 : 0x64748b, transparent: true, opacity: 0.8, depthWrite: false,
    }));
    const addAxis = (start: THREE.Vector3, end: THREE.Vector3, outward: THREE.Vector3, value: number) => {
      const direction = end.clone().sub(start).normalize();
      const a = start.clone().addScaledVector(outward, offset);
      const b = end.clone().addScaledVector(outward, offset);
      const points = [a, b];
      const tick = offset * 0.13;
      for (const [edge, point] of [[start, a], [end, b]]) {
        points.push(edge.clone().addScaledVector(outward, tick), point.clone().addScaledVector(outward, tick * 0.7));
        const slash = outward.clone().add(direction).multiplyScalar(tick * 0.48);
        points.push(point.clone().sub(slash), point.clone().add(slash));
      }

      const group = new THREE.Group();
      const lines = new THREE.LineSegments(this.pushTemp(new THREE.BufferGeometry().setFromPoints(points)), lineMaterial);
      lines.raycast = () => {};
      group.add(lines);
      const map = this.pushTempTexture(createDimensionTexture(value, this.dark, lang));
      const label = new THREE.Sprite(this.pushTempMaterial(new THREE.SpriteMaterial({
        map, sizeAttenuation: false, depthWrite: false, depthTest: false, transparent: true,
      })));
      label.position.copy(a).lerp(b, 0.5);
      label.renderOrder = 2;
      label.raycast = () => {};
      group.add(label);
      this.content.add(group);
      this.dimensionCallouts.push({ group, label, anchor: label.position.clone(), direction });
    };
    addAxis(new THREE.Vector3(0, -34, w), new THREE.Vector3(l, -34, w), new THREE.Vector3(0, 0, 1), l);
    addAxis(new THREE.Vector3(l, -34, 0), new THREE.Vector3(l, -34, w), new THREE.Vector3(1, 0, 0), w);
    addAxis(new THREE.Vector3(l, 0, w), new THREE.Vector3(l, h, w), new THREE.Vector3(0, 0, 1), h);
  }

  private buildOverview(options: ViewerBuildOptions, dark: boolean, resized: boolean, previous: ViewerBuildOptions | null): void {
    const layout = computeFleetLayout(options.result.containers);
    this.fleetPlacements = layout.placements;
    const selectedContainerIndex = options.selection?.containerIdx;
    const selectedItem = selectedContainerIndex === undefined ? undefined
      : options.result.containers[selectedContainerIndex]?.items[options.selection!.itemIdx];
    const totalItems = options.result.containers.reduce((sum, container) => sum + container.items.length, 0);
    let labelBudget = NAME_LABEL_LIMIT;
    this.sun.castShadow = totalItems <= 2500;
    const bounds = layout.bounds;
    this.sun.position.set(bounds.maxX * 0.65, Math.max(bounds.height * 2.4, 6000), bounds.maxZ * 0.7);
    this.sun.target.position.set(bounds.centerX, bounds.centerY * 0.25, bounds.centerZ);
    this.sun.target.updateMatrixWorld();
    this.fill.position.set(-bounds.maxX * 0.3, Math.max(bounds.height * 1.3, 3000), -bounds.maxZ * 0.35);
    this.fill.target.position.copy(this.sun.target.position);
    this.fill.target.updateMatrixWorld();
    const radius = Math.max(5000, Math.hypot(bounds.length, bounds.width, bounds.height) * 0.6);
    const shadowCamera = this.sun.shadow.camera as THREE.OrthographicCamera;
    Object.assign(shadowCamera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 100, far: radius * 6 });
    shadowCamera.updateProjectionMatrix();

    const groundLength = Math.max(bounds.length + 6000, 12000);
    const groundWidth = Math.max(bounds.width + 6000, 9000);
    const grid = new THREE.Mesh(
      this.pushTemp(new THREE.PlaneGeometry(groundLength, groundWidth)),
      this.pushTempMaterial(new THREE.MeshBasicMaterial({
        map: this.pushTempTexture(createStudioTexture(groundLength, groundWidth, dark, "grid")),
        transparent: true,
        depthWrite: false,
      })),
    );
    grid.rotation.x = -Math.PI / 2;
    grid.position.set(bounds.centerX, -58, bounds.centerZ);
    grid.raycast = () => {};
    this.content.add(grid);

    for (const placement of layout.placements) {
      const { spec, offsetX, offsetZ, containerIdx } = placement;
      const container = options.result.containers[containerIdx];
      const containerSelection = options.selection?.containerIdx === containerIdx
        ? container.items[options.selection.itemIdx] : undefined;
      const addWall = (w: number, h: number, x: number, y: number, z: number, rotY: number, rotX: number, normal: THREE.Vector3, kind: "wall" | "door" = "wall") => {
        const surface = this.surfaceTexture(w, h, kind);
        const material = this.pushTempMaterial(new THREE.MeshPhysicalMaterial({
          color: kind === "door" ? 16758207 : dark ? 9741240 : 13751771,
          map: surface.map,
          bumpMap: surface.bumpMap,
          bumpScale: kind === "door" ? 3 : 2.5,
          roughness: kind === "door" ? 0.32 : 0.3,
          metalness: kind === "door" ? 0.22 : 0.16,
          transmission: kind === "door" ? 0.9 : 0.92,
          ior: 1.15,
          transparent: true,
          opacity: 0.04,
          depthWrite: false,
          side: THREE.DoubleSide,
        }));
        const mesh = new THREE.Mesh(this.pushTemp(new THREE.PlaneGeometry(w, h)), material);
        mesh.rotation.set(rotX, rotY, 0);
        mesh.position.set(x + offsetX, y, z + offsetZ);
        mesh.raycast = () => {};
        this.content.add(mesh);
        this.walls.push({ mesh, normal, center: new THREE.Vector3(x + offsetX, y, z + offsetZ), baseOpacity: kind === "door" ? 0.025 : 0.04 });
      };
      addWall(spec.w, spec.h, 0, spec.h / 2, spec.w / 2, Math.PI / 2, 0, new THREE.Vector3(-1, 0, 0));
      addWall(spec.l, spec.h, spec.l / 2, spec.h / 2, 0, 0, 0, new THREE.Vector3(0, 0, -1));
      addWall(spec.l, spec.h, spec.l / 2, spec.h / 2, spec.w, Math.PI, 0, new THREE.Vector3(0, 0, 1));
      addWall(spec.w, spec.h, spec.l, spec.h / 2, spec.w / 2, Math.PI / 2, 0, new THREE.Vector3(1, 0, 0), "door");
      addWall(spec.l, spec.w, spec.l / 2, spec.h, spec.w / 2, 0, Math.PI / 2, new THREE.Vector3(0, 1, 0));
      const floor = new THREE.Mesh(this.pushTemp(new THREE.PlaneGeometry(spec.l, spec.w)), this.boxMaterial(dark ? 0x354656 : 0x9b866d, 0.86, 0.04));
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(offsetX + spec.l / 2, -2, offsetZ + spec.w / 2);
      floor.receiveShadow = true;
      floor.raycast = () => {};
      this.content.add(floor);
      const plinth = new THREE.Mesh(this.pushTemp(new THREE.BoxGeometry(spec.l + 48, 30, spec.w + 48)), this.boxMaterial(dark ? 0x243349 : 0x8b9bb0, 0.55, 0.3));
      plinth.position.set(offsetX + spec.l / 2, -18, offsetZ + spec.w / 2);
      plinth.receiveShadow = true;
      plinth.raycast = () => {};
      this.content.add(plinth);
      const wire = new THREE.LineSegments(this.edgeGeometry(spec.l, spec.h, spec.w), this.pushTempMaterial(new THREE.LineBasicMaterial({ color: dark ? 0x94a3b8 : 0x475569, transparent: true, opacity: 0.7 })));
      wire.position.set(offsetX + spec.l / 2, spec.h / 2, offsetZ + spec.w / 2);
      wire.raycast = () => {};
      this.content.add(wire);
      const doorX = offsetX + spec.l + 14;
      const redDoor = this.pushTemp(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(doorX, 0, offsetZ), new THREE.Vector3(doorX, spec.h, offsetZ),
        new THREE.Vector3(doorX, 0, offsetZ + spec.w), new THREE.Vector3(doorX, spec.h, offsetZ + spec.w),
        new THREE.Vector3(doorX, 0, offsetZ), new THREE.Vector3(doorX, 0, offsetZ + spec.w),
        new THREE.Vector3(doorX, spec.h, offsetZ), new THREE.Vector3(doorX, spec.h, offsetZ + spec.w),
      ]));
      const doorLines = new THREE.LineSegments(redDoor, this.pushTempMaterial(new THREE.LineBasicMaterial({ color: 0xe11d48 })));
      doorLines.raycast = () => {};
      this.content.add(doorLines);
      const lockMaterial = this.boxMaterial(dark ? 0x394b5d : 0x475569, 0.5, 0.7);
      for (const z of [spec.w / 4, spec.w * 3 / 4]) {
        const rod = new THREE.Mesh(this.pushTemp(new THREE.CylinderGeometry(18, 18, spec.h * 0.72, 10)), lockMaterial);
        rod.position.set(doorX + 8, spec.h * 0.5, offsetZ + z);
        rod.castShadow = totalItems <= 2500;
        rod.raycast = () => {};
        this.content.add(rod);
      }
      let doorMaterial = this.doorMaterialCache.get(options.lang);
      if (!doorMaterial) {
        doorMaterial = createDoorSignMaterial(options.lang);
        this.doorMaterialCache.set(options.lang, doorMaterial);
      }
      const doorSign = new THREE.Mesh(this.pushTemp(new THREE.PlaneGeometry(900, 450)), doorMaterial);
      doorSign.position.set(offsetX + spec.l + 35, Math.min(spec.h * 0.62, 1700), offsetZ + spec.w / 2);
      doorSign.rotation.y = Math.PI / 2;
      doorSign.raycast = () => {};
      this.content.add(doorSign);

      const badgeCanvas = document.createElement("canvas");
      badgeCanvas.width = 1024;
      badgeCanvas.height = 224;
      const ctx = badgeCanvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = dark ? "rgba(15, 23, 42, 0.96)" : "rgba(248, 250, 252, 0.96)";
        ctx.beginPath();
        ctx.roundRect(6, 6, 1012, 212, 40);
        ctx.fill();
        ctx.strokeStyle = dark ? "#94a3b8" : "#64748b";
        ctx.lineWidth = 8;
        ctx.stroke();
        const rate = `${(container.loadRate * 100).toFixed(1)}%`;
        const type = spec.name || "Custom";
        const label = options.lang === "en" ? `Container ${containerIdx + 1} · ${type} · ${rate}`
          : options.lang === "ja" ? `コンテナ ${containerIdx + 1} · ${type} · ${rate}` : `柜 ${containerIdx + 1} · ${type} · ${rate}`;
        ctx.fillStyle = dark ? "#f8fafc" : "#0f172a";
        ctx.font = '600 72px system-ui, "Microsoft YaHei", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, 512, 114, 960);
      }
      const badgeTexture = this.pushTempTexture(new THREE.CanvasTexture(badgeCanvas));
      badgeTexture.colorSpace = THREE.SRGBColorSpace;
      const badge = new THREE.Sprite(this.pushTempMaterial(new THREE.SpriteMaterial({ map: badgeTexture, sizeAttenuation: true, depthWrite: false, transparent: true })));
      badge.position.set(offsetX + spec.l / 2, spec.h + 420, offsetZ + spec.w / 2);
      badge.scale.set(Math.min(spec.l * 0.68, 4400), Math.min(spec.l * 0.68, 4400) * 0.22, 1);
      badge.userData = { containerIdx, part: "containerBadge" };
      this.content.add(badge);

      const baseMaterialCache = new Map<string, THREE.Material>();
      const fade = (material: THREE.Material, opacity: number) => {
        if (opacity === 1) return material;
        const key = `${material.id}:${opacity}`;
        const cached = baseMaterialCache.get(key);
        if (cached) return cached;
        const clone = this.pushTempMaterial(material.clone());
        clone.transparent = true;
        clone.opacity *= opacity;
        clone.depthWrite = false;
        baseMaterialCache.set(key, clone);
        return clone;
      };
      const overviewEdge = this.pushTempMaterial(new THREE.LineBasicMaterial({ color: paletteFor(dark).cargoEdge, transparent: true, opacity: 0.25, depthWrite: false }));
      const blocked = createNameOcclusionIndex(container.items);
      container.items.forEach((item, boxIdx) => {
        const opacity = selectedItem ? (containerIdx === selectedContainerIndex && boxIdx === options.selection?.itemIdx ? 1 : matchesCargo(options, selectedItem.refId, item.refId) ? 0.55 : 0.22)
          : options.highlightSku === null || matchesCargo(options, options.highlightSku, item.refId) ? 1 : 0.32;
        const color = cargoColor(options, item.refId);
        const material = fade(this.boxMaterial(options.shade ? shadedColor(color, item) : color), opacity);
        const height = item.wedgePallet ? Number(item.palletH) : item.H;
        const cargo = new THREE.Mesh(this.cargoGeometry(height === item.H ? item : { ...item, H: height }), material);
        cargo.position.set(offsetX + item.x + item.L / 2, item.z + height / 2, offsetZ + item.y + item.W / 2);
        cargo.castShadow = totalItems <= 2500 && opacity === 1;
        cargo.receiveShadow = totalItems <= 2500;
        cargo.userData = Object.assign({}, item, { containerIdx, boxIdx, part: item.isPallet ? "goods" : "carton" });
        this.content.add(cargo);
        if (isWedgeItem(item)) {
          const outline = new THREE.LineSegments(this.cargoEdges(item), fade(overviewEdge, opacity));
          outline.position.copy(cargo.position);
          outline.raycast = () => {};
          this.content.add(outline);
        }
        if (item.wedgePallet) this.addWedgePallet(item, boxIdx, containerIdx,
          (wedgeFlip) => fade(this.boxMaterial(options.shade ? shadedColor(color, { ...item, wedgeFlip }) : color), opacity),
          fade(overviewEdge, opacity), cargo.castShadow, offsetX, offsetZ);
        if (opacity === 1) labelBudget -= this.addNameLabels(item, boxIdx, containerIdx, blocked, labelBudget,
          !!containerSelection && boxIdx === options.selection?.itemIdx, offsetX, offsetZ);
      });
      if (container.slipSheets) this.addSlipSheets(container, container.slipSheets, false, offsetX, offsetZ);
      if (containerSelection) {
        const selectionBox = new THREE.LineSegments(this.cargoEdges(containerSelection), this.pushTempMaterial(new THREE.LineBasicMaterial({ color: 0xfbbf24, depthWrite: false })));
        selectionBox.position.set(offsetX + containerSelection.x + containerSelection.L / 2, containerSelection.z + containerSelection.H / 2, offsetZ + containerSelection.y + containerSelection.W / 2);
        selectionBox.scale.setScalar(1.003);
        selectionBox.raycast = () => {};
        this.content.add(selectionBox);
      }
    }
    if (resized || previous?.result !== options.result || previous?.mode !== options.mode) this.frameView();
    this.updateWallOpacity();
    this.render();
  }

  build(options: ViewerBuildOptions, dark: boolean): void {
    if (this.disposed) return;
    const previous = this.current;
    this.current = options;
    this.dark = dark;
    const palette = paletteFor(dark);
    this.hemi.groundColor.set(palette.hemiGround);
    this.fill.color.set(dark ? 8103641 : 9680088);

    this.disposeTemp();
    this.replaceContent();
    const resized = this.syncSize();

    const result = options.result;
    if (options.mode === "all" && result.containers.length > 1) {
      this.buildOverview(options, dark, resized, previous);
      return;
    }
    this.fleetPlacements = [{ containerIdx: options.activeIndex, offsetX: 0, offsetZ: 0, spec: result.containers[options.activeIndex]?.spec ?? result.spec }];
    const container = result.containers[options.activeIndex];
    if (!container) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    const spec = container.spec;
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

    this.addStudioGround(spec);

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

    addWall(spec.w, spec.h, new THREE.Vector3(0, spec.h / 2, spec.w / 2), Math.PI / 2, 0, new THREE.Vector3(-1, 0, 0), "wall", 0.04);
    addWall(spec.l, spec.h, new THREE.Vector3(spec.l / 2, spec.h / 2, 0), 0, 0, new THREE.Vector3(0, 0, -1), "wall", 0.04);
    addWall(spec.l, spec.h, new THREE.Vector3(spec.l / 2, spec.h / 2, spec.w), Math.PI, 0, new THREE.Vector3(0, 0, 1), "wall", 0.04);
    addWall(spec.l, spec.w, new THREE.Vector3(spec.l / 2, spec.h, spec.w / 2), 0, Math.PI / 2, new THREE.Vector3(0, 1, 0), "wall", 0.025);

    // 柜门框 + 锁杆
    const postWidth = Math.max(16, Math.min(25, spec.w * 0.012));
    const railHeight = Math.max(14, Math.min(22, spec.w * 0.01));
    const frameMaterial = this.pushTempMaterial(
      new THREE.MeshBasicMaterial({ color: palette.containerEdge })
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

    const doorX = spec.l + postWidth;
    const bracket = Math.min(190, spec.w * 0.12, spec.h * 0.12);
    const doorLinePositions = [
      doorX, bracket, 0,
      doorX, 0, 0,
      doorX, 0, 0,
      doorX, 0, spec.w,
      doorX, 0, spec.w,
      doorX, bracket, spec.w,
      doorX, spec.h, bracket,
      doorX, spec.h, 0,
      doorX, spec.h, 0,
      doorX, spec.h - bracket, 0,
      doorX, spec.h, spec.w - bracket,
      doorX, spec.h, spec.w,
      doorX, spec.h, spec.w,
      doorX, spec.h - bracket, spec.w,
    ];
    const doorLineGeometry = new THREE.BufferGeometry();
    doorLineGeometry.setAttribute("position", new THREE.Float32BufferAttribute(doorLinePositions, 3));
    const doorLines = new THREE.LineSegments(
      this.pushTemp(doorLineGeometry),
      this.pushTempMaterial(new THREE.LineBasicMaterial({ color: 0xe11d48 }))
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
        new THREE.LineBasicMaterial({ color: palette.containerEdge, transparent: true, opacity: 0.62 })
      )
    );
    containerWire.position.set(spec.l / 2, spec.h / 2, spec.w / 2);
    containerWire.raycast = () => {};
    this.content.add(containerWire);
    if (!options.guideFrame) this.addDimensions(spec, options.lang);

    // 托盘 / 箱体 + 名称标签
    const frame = options.guideFrame;
    const paletteStyle = frame && getComputedStyle(this.canvas);
    const currentColor = paletteStyle?.getPropertyValue("--accent").trim();
    const previousColor = paletteStyle?.getPropertyValue("--muted").trim();
    const selectedIndex = !frame && options.selection?.containerIdx === options.activeIndex ? options.selection.itemIdx : -1;
    const selectedItem = items[selectedIndex];
    const savedSheets = container.slipSheets ?? [];
    const highlighted = options.sheetDrafts ?? savedSheets.filter((sheet) => sheet.itemIndices.includes(selectedIndex));
    const highlightedIds = new Set(highlighted.map((sheet) => sheet.id));
    const members = new Set(highlighted.flatMap((sheet) => sheet.itemIndices));
    const visibleSheets = savedSheets.filter((sheet) => !highlightedIds.has(sheet.id) &&
      (!frame || sheet.itemIndices.some((index) => frame.done.has(index) || frame.current.has(index))));
    this.addSlipSheets(container, visibleSheets);
    this.addSlipSheets(container, highlighted.filter((sheet) => sheet.itemIndices.length && validSheetFlaps(sheet)), true);
    const memberOutline = members.size ? this.pushTempMaterial(new THREE.LineBasicMaterial({
      color: getComputedStyle(this.canvas).getPropertyValue("--slip-sheet").trim(), transparent: true, depthWrite: false,
    })) : null;
    const fadedMaterials = new Map<string, THREE.Material>();
    const materialAtOpacity = (material: THREE.Material, opacity: number) => {
      if (opacity === 1) return material;
      const key = `${material.id}:${opacity}`;
      const cached = fadedMaterials.get(key);
      if (cached) return cached;
      const faded = this.pushTempMaterial(material.clone());
      faded.transparent = true;
      faded.opacity *= opacity;
      faded.depthWrite = false;
      fadedMaterials.set(key, faded);
      return faded;
    };
    const cargoEdgeMaterial = this.pushTempMaterial(
      new THREE.LineBasicMaterial({ color: palette.cargoEdge, transparent: true, opacity: 0.25, depthWrite: false })
    );
    const blocked = createNameOcclusionIndex(frame ? items.filter((_, i) => frame.done.has(i) || frame.current.has(i))
      : members.size ? items.filter((_, i) => members.has(i)) : items);
    let labelBudget = NAME_LABEL_LIMIT;
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      if (frame && !frame.done.has(index) && !frame.current.has(index)) continue;
      const color = cargoColor(options, Number(item.refId ?? item.colorKey ?? 0));
      const baseColor = frame ? (frame.current.has(index) ? currentColor : previousColor) || color : options.shade ? shadedColor(color, item) : color;
      const opacity = frame ? (frame.current.has(index) ? 1 : 0.38) : members.size ? (members.has(index) ? 1 : 0.24) : selectedItem
        ? index === selectedIndex ? 1 : matchesCargo(options, selectedItem.refId, item.refId) ? 0.55 : 0.22
        : options.highlightSku === null || matchesCargo(options, options.highlightSku, item.refId) ? 1 : 0.36;
      const addCargoPart = (height: number, bottom: number, material: THREE.Material, part: string, radius?: number) => {
        if (!(height > 0)) return;
        const mesh = new THREE.Mesh(isWedgeItem(item) ? this.cargoGeometry(item) : this.roundedBox(item.L, height, item.W, radius), materialAtOpacity(material, opacity));
        mesh.position.set(item.x + item.L / 2, bottom + height / 2, item.y + item.W / 2);
        mesh.castShadow = smallScene && opacity === 1;
        mesh.receiveShadow = smallScene;
        mesh.userData = Object.assign({}, item, { containerIdx: options.activeIndex, boxIdx: index, part });
        this.content.add(mesh);

        const outline = memberOutline && members.has(index) ? memberOutline : materialAtOpacity(cargoEdgeMaterial, opacity);
        const edges = new THREE.LineSegments(this.cargoEdges(height === item.H ? item : { ...item, H: height }), outline);
        edges.position.copy(mesh.position);
        edges.raycast = () => {};
        this.content.add(edges);
      };

      if (item.isPallet) {
        const palletHeight = Number(item.palletH) || 0;
        addCargoPart(palletHeight, item.z, this.boxMaterial(9133620, 0.75, 0.08), "pallet", 3);
        const goodsHeight = Number(item.goodsH) || 0;
        if (item.wedgePallet) this.addWedgePallet(item, index, options.activeIndex,
          (wedgeFlip) => materialAtOpacity(this.boxMaterial(!frame && options.shade ? shadedColor(color, { ...item, wedgeFlip }) : baseColor), opacity),
          materialAtOpacity(cargoEdgeMaterial, opacity), smallScene && opacity === 1);
        else addCargoPart(goodsHeight, item.z + palletHeight, this.boxMaterial(baseColor), "goods");
      } else {
        addCargoPart(item.H, item.z, this.boxMaterial(baseColor), "carton");
      }

      if (opacity === 1) labelBudget -= this.addNameLabels(item, index, options.activeIndex, blocked, labelBudget, index === selectedIndex);
    }

    if (frame?.step.firstEntry && paletteStyle) {
      const { front, doorY, doorZ, tilt, laneY = doorY } = frame.step.firstEntry;
      const first = frame.step.positions[0];
      const center = (x: number, y: number, z: number) => new THREE.Vector3(x + first.L / 2, z + first.H / 2, y + first.W / 2);
      const points = tilt ? [
        new THREE.Vector3(spec.l + spec.w * 0.24, tilt.entryH / 2, doorY + tilt.entryW / 2),
        new THREE.Vector3(front + tilt.L / 2, tilt.entryH / 2, doorY + tilt.entryW / 2),
        center(spec.l - first.L, laneY, 0), center(spec.l - first.L, laneY, first.z),
        center(first.x, laneY, first.z), center(first.x, first.y, first.z),
      ] : [center(spec.l + spec.w * 0.24, doorY, doorZ), center(front, doorY, doorZ), center(front, doorY, first.z),
        center(front, first.y, first.z), center(first.x, first.y, first.z)];
      const color = paletteStyle.getPropertyValue("--warn").trim();
      const path = new THREE.Line(this.pushTemp(new THREE.BufferGeometry().setFromPoints(points)),
        this.pushTempMaterial(new THREE.LineDashedMaterial({ color, dashSize: spec.l / 60, gapSize: spec.l / 150, depthTest: false, transparent: true })));
      path.computeLineDistances();
      path.renderOrder = 5;
      this.content.add(path);
      const end = points.at(-1)!;
      const previous = points.findLast((point) => !point.equals(end))!;
      const direction = end.clone().sub(previous).normalize();
      const size = Math.min(spec.h, spec.w) * 0.045;
      const tip = new THREE.Mesh(this.pushTemp(new THREE.ConeGeometry(size, 2.6 * size, 12)),
        this.pushTempMaterial(new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true })));
      tip.position.copy(end);
      tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
      tip.renderOrder = 6;
      this.content.add(tip);
    }

    // 选中框
    if (selectedItem) {
      const item = selectedItem;
      const selectionBox = new THREE.LineSegments(
        this.cargoEdges(item),
        this.pushTempMaterial(new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, depthWrite: false }))
      );
      selectionBox.position.set(item.x + item.L / 2, item.z + item.H / 2, item.y + item.W / 2);
      selectionBox.scale.setScalar(1.003);
      selectionBox.renderOrder = 4;
      selectionBox.raycast = () => {};
      this.content.add(selectionBox);
    }

    if (resized || previous?.result.containers[options.activeIndex]?.items !== items || previous?.mode !== options.mode || previous?.activeIndex !== options.activeIndex) this.frameView();

    this.updateWallOpacity();
    this.render();
  }

  /** PDF 截图：临时渲染指定柜 → render → toDataURL → 恢复当前柜 */
  capture(index: number, result = this.current?.result): string | null {
    if (this.disposed || !this.current) return null;
    const current = this.current;
    if (!result?.containers[index]) return null;

    const dark = this.dark;
    const background = this.scene.background;
    const near = this.camera.near;
    const far = this.camera.far;
    const up = this.camera.up.clone();
    const position = this.camera.position.clone();
    const target = this.controls.target.clone();
    const framedPosition = this.framedPosition.clone();
    const framedTarget = this.framedTarget.clone();
    const preset = this.viewPreset;
    const { minDistance, maxDistance, enableDamping } = this.controls;
    try {
      this.scene.background = new THREE.Color(0xffffff);
      this.build({ ...current, result, activeIndex: index, mode: "single", selection: null, highlightSku: null, guideFrame: undefined, sheetDrafts: undefined }, false);
      this.setViewPreset("iso");
      return this.renderer.domElement.toDataURL("image/png");
    } catch {
      return null;
    } finally {
      this.viewPreset = preset;
      this.scene.background = background;
      this.build(current, dark);
      this.camera.near = near;
      this.camera.far = far;
      this.camera.up.copy(up);
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(position);
      this.controls.target.copy(target);
      this.controls.minDistance = minDistance;
      this.controls.maxDistance = maxDistance;
      this.controls.enableDamping = enableDamping;
      this.controls.update();
      this.framedPosition.copy(framedPosition);
      this.framedTarget.copy(framedTarget);
      this.updateWallOpacity();
      this.render();
    }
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

    this.sun.shadow.dispose();
    this.envTarget.dispose();
    this.scene.environment = null;
    this.renderer.dispose();
  }
}

function cargoColor(options: ViewerBuildOptions, id: number) {
  const index = options.factoryColors?.get(id);
  return index === undefined ? colorForGood(id) : `hsl(${Math.round((210 + index * 137.508) % 360)}, 55%, 52%)`;
}

function matchesCargo(options: ViewerBuildOptions, a: number, b: number) {
  const group = options.factoryColors?.get(a);
  return a === b || (group !== undefined && group === options.factoryColors?.get(b));
}

export interface UseViewerSceneOptions {
  factoryColors?: ReadonlyMap<number, number>;
  sheetDrafts?: SlipSheet[];
  guideFrame?: GuideSession["frame"];
  canvasRef: RefObject<HTMLCanvasElement | null>;
  result: PackingResult | null;
  activeContainer: number;
  viewScope: "single" | "all";
  shade: boolean;
  selection: SelectionRef | null;
  highlightSku: number | null;
  lang: Lang;
}

export interface UseViewerSceneResult {
  controllerRef: RefObject<ViewerSceneController | null>;
  /** 页签切换后主动调用（旧版移动端双 rAF resize） */
  requestResize: () => void;
}

export function useViewerScene({
  canvasRef,
  sheetDrafts,
  guideFrame,
  result,
  activeContainer,
  viewScope,
  shade,
  selection,
  highlightSku,
  factoryColors,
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
      captureContainer: (index, result) => scene?.capture(index, result) ?? null,
    });
    let resizeFrame = 0;
    const queueResize = () => {
      if (resizeFrame) return;
      resizeFrame = requestAnimationFrame(() => {
        resizeFrame = 0;
        scene?.resize();
      });
    };
    const observer = new ResizeObserver(queueResize);
    observer.observe(canvas);
    window.addEventListener("resize", queueResize);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", queueResize);
      cancelAnimationFrame(resizeFrame);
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
    controller.build({ result, activeIndex: activeContainer, mode: viewScope, shade, selection, highlightSku, factoryColors, lang, guideFrame, sheetDrafts }, darkRef.current);
  }, [result, activeContainer, viewScope, shade, selection, highlightSku, factoryColors, lang, guideFrame, sheetDrafts, themeTick]);

  const requestResize = useCallback(() => {
    controllerRef.current?.resize();
  }, []);

  return { controllerRef, requestResize };
}
