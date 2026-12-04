// GENERATED from tools-src/container-loader.html. Do not edit.
"use strict";
let isEn = !1,
  isJa = !1,
  goods = [];
const window = {};
let MIN_SUPPORT_RATIO = .8,
  PALLET_OVERHANG_PER_SIDE = 20,
  PACKING_EPS = .01,
  MAX_PACKING_ITEMS = 12e3,
  packingDeadline = 1 / 0,
  MAX_AUTO_QUANTITY = 12e3,
  PACK_ORDERS = ["bottom", "inside", "door", "side"],
  PACKING_WORKER_VERSION = "cl-8e5896fa32";

function applyHandlingMarks(t) {
  return t ? (null == t.thisWayUp && (t.thisWayUp = !t.allowSide), null == t.doNotStack && (t.doNotStack = !1 === t
      .stackable), null == t.doNotRoll && (t.doNotRoll = !1), null == t.noSideLay && (t.noSideLay = !1), null == t
    .noStand && (t.noStand = !1), null == t.sideTopOnly && (t.sideTopOnly = !1), t.doNotRoll ? (t.thisWayUp = !0, t
      .allowRotate = !1, t.allowSide = !1) : t.allowSide = !t.thisWayUp, t.allowSideTop = !t.doNotRoll && !!t
    .sideTopOnly, t.allowSideW = !(t.doNotRoll || t.thisWayUp || t.noSideLay || t.allowSideTop), t.allowStandL = !t
    .doNotRoll && !t.thisWayUp && !t.noStand, t.stackable = !t.doNotStack, t) : t
}

function currentPalletSpec() {
  const t = t => Math.max(0, Number(document.getElementById(t)?.value) || 0);
  return {
    h: t("ch"),
    doorW: t("cdw"),
    doorH: t("cdh")
  }
}

function resolvePalletLayers(t, e, o, n = currentPalletSpec()) {
  const a = Math.max(0, Math.floor(Number(t.palletLayers) || 0)),
    r = Math.max(0, Number(t.h) || 0),
    l = Math.max(0, Number(t.palletH) || 0);
  if (!(e > 0 && r > 0)) return {
    layers: 0,
    maxSafe: 0,
    requested: a,
    auto: 0 === a,
    clamped: !1,
    reason: "请填写货物高度"
  };
  const i = Math.max(Number(t.palletL) || 0, o?.usedL || 0),
    s = Math.max(Number(t.palletW) || 0, o?.usedW || 0),
    c = Math.max(0, Number(n?.doorW) || 0);
  if (!(c <= 0 || s <= c + .01 || !!t.allowRotate && i <= c + .01)) return {
    layers: 0,
    maxSafe: 0,
    requested: a,
    auto: 0 === a,
    clamped: !1,
    reason: "整托宽度无法通过柜门"
  };
  const u = [Number(n?.h) || 0, Number(n?.doorH) || 0].filter(t => t > 0),
    h = u.length ? Math.min(...u) : 0,
    p = [{
      label: "柜门/柜内高度",
      value: h > l ? Math.floor((h - l) / r) : 0
    }],
    f = Math.max(0, Number(t.weight) || 0),
    d = Math.max(0, Number(t.palletMaxLoad) || 0);
  d > 0 && f > 0 && p.push({
    label: "托盘最大承重",
    value: Math.floor(d / (e * f))
  });
  const m = Math.max(0, Math.min(...p.map(t => t.value)));
  if (m < 1) {
    const t = p.filter(t => t.value === m).map(t => t.label).join("、");
    return {
      layers: 0,
      maxSafe: m,
      requested: a,
      auto: 0 === a,
      clamped: a > 0,
      reason: t + "不足以放置 1 层"
    }
  }
  const g = a < 1,
    x = g ? m : Math.min(a, m),
    y = a > m,
    M = p.filter(t => t.value === m).map(t => t.label).join("、");
  let w = g ? "自动计算 " + x + " 层（受" + M + "限制）" : y ? "输入 " + a + " 层超过安全上限，已调整为 " + x + " 层（受" + M + "限制）" : "按输入使用 " +
    x + " 层";
  return d > 0 && f <= 0 && (w += "；单重未填，托盘承重暂未参与"), {
    layers: x,
    maxSafe: m,
    requested: a,
    auto: g,
    clamped: y,
    reason: w
  }
}

function syncPalletQuantity(t, e = currentPalletSpec()) {
  const o = Math.max(0, Math.floor(Number(t.palletPerLayer) || 0)),
    n = palletLevelLayout(t.palletL, t.palletW, t.l, t.w, o);
  if (!(n && n.n > 0)) return t.palletResolvedLayers = 0, t.perPallet = 0, t.palletLayerNote = "托盘或货物尺寸无法形成有效排布", 0;
  n.clamped && (t.palletPerLayer = n.n);
  const a = Math.max(0, Math.floor(Number(t.perPalletManual) || 0));
  if (a > 0) {
    const o = resolvePalletLayers({
      ...t,
      palletLayers: 0
    }, n.n, n, e);
    if (!(o.layers > 0)) return t.palletResolvedLayers = 0, t.perPallet = 0, t.palletLayerNote = o.reason, 0;
    const r = n.n * o.layers,
      l = Math.min(a, r),
      i = Math.max(1, Math.ceil(l / n.n)),
      s = l - (i - 1) * n.n;
    if (a > r) {
      t.perPalletManual = r;
      const e = (o.reason.match(/受(.+)限制/) || [])[1] || "安全条件";
      t.palletLayerNote = "输入每托 " + a + " 个超过安全上限，已调整为 " + r + " 个（" + o.layers + " 层，受" + e + "限制）"
    } else t.palletLayerNote = "按输入每托 " + l + " 个，反算 " + i + " 层" + (s < n.n ? "（末层 " + s + " 个）" : "");
    return t.palletLayers = i, t.palletResolvedLayers = i, t.perPallet = l, n.n
  }
  const r = resolvePalletLayers(t, n.n, n, e);
  return r.clamped && r.layers > 0 && (t.palletLayers = r.layers), t.palletResolvedLayers = r.layers, t.perPallet = n
    .n * r.layers, t.palletLayerNote = r.reason, r.layers > 0 ? n.n : 0
}

function toMm(t) {
  return Math.max(0, Math.round(Number(t) || 0))
}

function toCount(t) {
  return Math.max(0, Math.floor(Number(t) || 0))
}

function toGrams(t) {
  return Math.max(0, Math.round(1e3 * (Number(t) || 0)))
}

function kgValue(t) {
  return (+t || 0) / 1e3
}

function kgText(t, e = 0) {
  return kgValue(t).toFixed(e)
}

function buildItems(t = goods, e = currentPalletSpec()) {
  validateGoodsInput(t);
  const o = [];
  for (const n of t) {
    applyHandlingMarks(n);
    const t = toMm(n.l),
      a = toMm(n.w),
      r = toMm(n.h),
      l = toGrams(n.weight),
      i = toCount(n.qty);
    if (t > 0 && a > 0 && r > 0 && i > 0)
      if (n.isPallet) {
        const s = toMm(n.palletL),
          c = toMm(n.palletW),
          u = Math.max(1, toMm(n.palletH) || 150),
          h = syncPalletQuantity(n, e),
          p = palletLevelLayout(s, c, t, a, n.palletPerLayer),
          f = toCount(n.palletResolvedLayers);
        if (!(h > 0 && f > 0 && p)) continue;
        const d = Math.max(1, toCount(n.perPallet) || h * f),
          m = Math.max(s, p.usedL || s),
          g = Math.max(c, p.usedW || c);
        n.perPallet = d;
        const x = Math.ceil(i / d);
        if (o.length + x > MAX_PACKING_ITEMS) throw new Error("装载单元超过 " + MAX_PACKING_ITEMS + " 件，请分批计算");
        for (let t = 0; t < x; t++) {
          const e = t < x - 1 ? d : i - d * (x - 1);
          if (e <= 0) continue;
          const a = Math.max(1, Math.ceil(e / h)) * r,
            p = m,
            f = g,
            y = u + a;
          o.push({
            refId: n.id,
            name: n.name + (x > 1 ? " 托" + (t + 1) : ""),
            L: p,
            W: f,
            H: y,
            weight: e * l + toGrams(n.palletWeight),
            allowRotate: !!n.allowRotate,
            allowSide: !1,
            priority: +n.priority || 2,
            group: n.group || "",
            isPallet: !0,
            count: e,
            colorKey: n.id,
            palletH: u,
            goodsH: a,
            faceLock: "long" === n.palletFace || "short" === n.palletFace ? n.palletFace : "",
            palletL: s,
            palletW: c,
            overhangL: Math.max(0, (m - s) / 2),
            overhangW: Math.max(0, (g - c) / 2),
            stackable: !1 !== n.stackable,
            maxTopWeight: toGrams(n.maxTopWeight),
            maxLayers: toCount(n.maxLayers)
          })
        }
      } else {
        if (o.length + i > MAX_PACKING_ITEMS) throw new Error("装载单元超过 " + MAX_PACKING_ITEMS + " 件，请分批计算");
        for (let e = 0; e < i; e++) o.push({
          refId: n.id,
          name: n.name,
          L: t,
          W: a,
          H: r,
          weight: l,
          allowRotate: !!n.allowRotate,
          allowSide: !!n.allowSide,
          allowSideW: !!n.allowSideW,
          allowStandL: !!n.allowStandL,
          priority: +n.priority || 2,
          group: n.group || "",
          isPallet: !1,
          count: 1,
          colorKey: n.id,
          stackable: !1 !== n.stackable,
          maxTopWeight: toGrams(n.maxTopWeight),
          maxLayers: toCount(n.maxLayers),
          lockedOrientation: n.lockedOrientation || null,
          allowSideTop: !!n.allowSideTop,
          sideTopDims: n.allowSideTop ? sideTopDims(t, a, r) : null,
          baseStackable: !1 !== n.stackable
        })
      }
  }
  return o
}

function checkPackingTime() {
  if (Date.now() > packingDeadline) {
    const t = new Error("计算达到时间预算，请减少货物数量或改用托盘模式");
    throw t.code = "PACKING_TIMEOUT", t
  }
}

function clearanceOverlap(t, e, o) {
  if (Math.min(t.z + t.H, e.z + e.H) - Math.max(t.z, e.z) <= PACKING_EPS) return !1;
  const n = Math.max(t.x, e.x) - Math.min(t.x + t.L, e.x + e.L),
    a = Math.max(t.y, e.y) - Math.min(t.y + t.W, e.y + e.W);
  return n < o - PACKING_EPS && a < o - PACKING_EPS
}

function clearanceNeighbors(t, e, o) {
  return t.hash.query({
    x: e.x - o,
    y: e.y - o,
    z: e.z,
    L: e.L + 2 * o,
    W: e.W + 2 * o,
    H: e.H
  })
}

function packingSupport(t, e) {
  if (e.z <= PACKING_EPS) return {
    ratio: 1,
    centerSupported: !0,
    supporters: [],
    depth: 1
  };
  const o = [];
  let n = 0,
    a = !1,
    r = 1;
  const l = e.x + e.L / 2,
    i = e.y + e.W / 2;
  for (const s of t.hash.query({
      x: e.x,
      y: e.y,
      z: e.z - PACKING_EPS,
      L: e.L,
      W: e.W,
      H: 2 * PACKING_EPS
    })) {
    if (Math.abs(s.z + s.H - e.z) > PACKING_EPS) continue;
    const t = overlapArea2D(e, s);
    t > 0 && (o.push({
        box: s,
        area: t
      }), n += t, r = Math.max(r, (s.stackDepth || 1) + 1), l >= s.x - PACKING_EPS && l <= s.x + s.L + PACKING_EPS &&
      i >= s.y - PACKING_EPS && i <= s.y + s.W + PACKING_EPS && (a = !0))
  }
  return {
    ratio: Math.min(1, n / (e.L * e.W)),
    centerSupported: a,
    supporters: o,
    depth: r
  }
}

function supportIsSafe(t, e, o = !1, n = !1) {
  return t.ratio + 1e-6 >= MIN_SUPPORT_RATIO && t.centerSupported && t.supporters.every(t => !1 !== t.box.stackable) &&
    (!o || t.supporters.every(t => t.box.refId === e.refId)) && (!n || e.isPallet || t.supporters.every(t => !t.box
      .isPallet)) && (!(e.maxLayers > 0) || t.depth <= e.maxLayers)
}

function packingLoadDeltas(t, e, o, n = !1, a = !1) {
  if (!supportIsSafe(o, e, n, a)) return null;
  const r = new Map;
  if (!(e.weight > 0 && o.supporters.length)) return r;
  const l = o.supporters.reduce((t, e) => t + e.area, 0);
  for (const t of o.supporters) r.set(t.box, (r.get(t.box) || 0) + e.weight * t.area / l);
  const i = new Set,
    s = o.supporters.map(t => t.box);
  for (; s.length;) {
    const e = s.pop();
    if (!i.has(e)) {
      i.add(e);
      for (const o of t.supportLinks.get(e) || []) s.push(o.box)
    }
  }
  const c = [...i].sort((t, e) => e.z - t.z);
  for (const e of c) {
    const o = r.get(e) || 0;
    if (!1 === e.stackable) return null;
    if (e.maxTopWeight > 0 && (e.loadAbove || 0) + o > e.maxTopWeight + 1e-6) return null;
    const n = t.supportLinks.get(e) || [],
      a = n.reduce((t, e) => t + e.area, 0);
    for (const t of n) r.set(t.box, (r.get(t.box) || 0) + o * t.area / a)
  }
  return r
}

function commitPackingSupport(t, e, o, n) {
  for (const [t, e] of n) t.loadAbove = (t.loadAbove || 0) + e;
  e.loadAbove = 0, e.stackDepth = o.depth, t.supportLinks.set(e, o.supporters)
}

function sideTopDims(t, e, o) {
  return Math.abs(e - o) > PACKING_EPS ? [
    [t, o, e],
    [o, t, e]
  ] : []
}

function syncSideTop(t) {
  return t && t.sideTopDims && t.sideTopDims.length && (t.sideTop = t.sideTopDims.some(e => Math.abs(e[0] - t.L) <=
      PACKING_EPS && Math.abs(e[1] - t.W) <= PACKING_EPS && Math.abs(e[2] - t.H) <= PACKING_EPS), t.stackable = !1 !==
    t.baseStackable && !t.sideTop), t
}

function placedItem(t, e) {
  return syncSideTop({
    ...t,
    ...e,
    allowedOrientations: t.allowedOrientations || orientations(t),
    loadAbove: 0
  })
}

function validateContainer(t, e, o) {
  const n = [],
    a = !!e.sameSkuStackOnly,
    r = !!e.noLooseOnPallet,
    l = {
      items: [],
      hash: new SpatialHash(500),
      supportLinks: new Map
    },
    i = t.items.map((t, e) => ({
      item: syncSideTop({
        ...t,
        loadAbove: 0
      }),
      index: e
    })).sort((t, e) => t.item.z - e.item.z),
    s = new Array(i.length);
  let c = 0,
    u = 0;
  for (const {
      item: t,
      index: h
    }
    of i) {
    255 & h || checkPackingTime();
    const i = e => {
      n.push("货物「" + t.name + "」：" + e)
    };
    if (![t.x, t.y, t.z, t.L, t.W, t.H, t.weight].every(Number.isFinite) || t.L <= 0 || t.W <= 0 || t.H <= 0 || t
      .weight < 0) {
      i("尺寸、位置或重量无效");
      break
    }
    if (t.x < o - PACKING_EPS || t.y < o - PACKING_EPS || t.z < -PACKING_EPS || t.x + t.L > e.l - o + PACKING_EPS || t
      .y + t.W > e.w - o + PACKING_EPS || t.z + t.H > e.h + PACKING_EPS) {
      i("超出柜内空间或墙边间隙");
      break
    }
    if (t.W > (e.doorW || e.w) + PACKING_EPS || t.H > (e.doorH || e.h) + PACKING_EPS) {
      i("当前朝向无法通过柜门");
      break
    }
    if (t.allowedOrientations && !t.allowedOrientations.some(e => Math.abs(e[0] - t.L) <= PACKING_EPS && Math.abs(e[1] -
        t.W) <= PACKING_EPS && Math.abs(e[2] - t.H) <= PACKING_EPS)) {
      i("不符合允许朝向或进叉方向");
      break
    }
    if (clearanceNeighbors(l, t, o).some(e => clearanceOverlap(t, e, o))) {
      i("与其他货物重叠或水平间隙不足");
      break
    }
    const p = packingSupport(l, t);
    if (!supportIsSafe(p, t, a, r)) {
      i("支撑不足、违反禁止堆叠或堆码层数限制");
      break
    }
    const f = packingLoadDeltas(l, t, p, a, r);
    if (!f) {
      i("累计上层承重超过限制");
      break
    }
    commitPackingSupport(l, t, p, f), l.items.push(t), l.hash.insert(t), s[h] = t, c += t.weight, u += t.L * t.W * t.H
  }
  return c > e.maxLoad + 1e-6 && n.push("本柜总重量超过限重"), {
    ok: 0 === n.length,
    errors: n,
    items: s,
    usedWeight: c,
    usedVol: u
  }
}

function packingValidationError(t) {
  const e = new Error(t.slice(0, 3).join("；"));
  return e.code = "INVALID_PACKING_LAYOUT", e
}

function validateGoodsInput(t) {
  if (!Array.isArray(t) || t.length > 200) throw new Error("每次最多计算 200 种货物，请分批计算");
  for (const e of t) {
    const t = ["l", "w", "h", "weight", "qty", "maxTopWeight", "maxLayers"];
    if (e.isPallet && t.push("palletL", "palletW", "palletH", "palletWeight", "palletMaxLoad", "palletPerLayer",
        "palletLayers", "perPalletManual"), t.some(t => void 0 !== e[t] && "" !== e[t] && (!Number.isFinite(Number(e[
        t])) || Number(e[t]) < 0))) throw new Error("货物「" + e.name + "」含无效或负数输入");
    if ("" !== e.qty && void 0 !== e.qty && !Number.isSafeInteger(Number(e.qty))) throw new Error("货物数量必须为非负整数");
    if (!e.isPallet && Number(e.qty) > MAX_PACKING_ITEMS) throw new Error("单次最多计算 " + MAX_PACKING_ITEMS +
      " 件，请改用托盘或分批计算")
  }
}

function clearPackingInternals(t) {
  delete t.hash, delete t.points, delete t.pointSet, delete t.supportLinks;
  for (const e of t.items) delete e._tag
}

function fitCount(t, e, o) {
  if (!(e > 0)) return 0;
  if (!(o > 0)) return Math.floor(t / e);
  const n = (t - 2 * o - e) / (e + o);
  return n < 0 ? 0 : Math.floor(n) + 1
}

function orientations(t) {
  const e = void 0 !== t.allowSideTop ? !!t.allowSideTop : !t.doNotRoll && !!t.sideTopOnly;
  if (t.lockedOrientation) {
    const o = [t.lockedOrientation.slice()];
    e && (o.push([t.L, t.H, t.W]), t.allowRotate && o.push([t.H, t.L, t.W]));
    const n = new Set;
    return o.filter(t => {
      const e = t.join("|");
      return !n.has(e) && (n.add(e), !0)
    })
  }
  const o = t.L,
    n = t.W,
    a = t.H;
  if ("long" === t.faceLock || "short" === t.faceLock) {
    const e = Math.min(o, n),
      r = Math.max(o, n);
    return "long" === t.faceLock ? [
      [e, r, a]
    ] : [
      [r, e, a]
    ]
  }
  let r, l;
  void 0 !== t.allowSideW || void 0 !== t.allowStandL ? (r = !!t.allowSideW, l = !!t.allowStandL) : void 0 !== t
    .thisWayUp || void 0 !== t.noSideLay || void 0 !== t.noStand || void 0 !== t.doNotRoll ? (r = !(t.doNotRoll || t
      .thisWayUp || t.noSideLay || e), l = !t.doNotRoll && !t.thisWayUp && !t.noStand) : r = l = !!t.allowSide;
  const i = [
    [o, n, a]
  ];
  t.allowRotate && i.push([n, o, a]), r && (i.push([o, a, n]), t.allowRotate && i.push([a, o, n])), l && (i.push([a, n,
    o
  ]), t.allowRotate && i.push([n, a, o])), e && (i.push([o, a, n]), t.allowRotate && i.push([a, o, n]));
  const s = new Set;
  return i.filter(t => {
    const e = t.join("|");
    return !s.has(e) && (s.add(e), !0)
  })
}

function chooseUniformOrientation(t, e, o) {
  const n = +e.doorW || +e.w,
    a = +e.doorH || +e.h,
    r = orientations({
      L: toMm(t.l),
      W: toMm(t.w),
      H: toMm(t.h),
      allowRotate: !!t.allowRotate,
      allowSide: !!t.allowSide,
      allowSideW: t.allowSideW,
      allowStandL: t.allowStandL,
      thisWayUp: t.thisWayUp,
      noSideLay: t.noSideLay,
      noStand: t.noStand,
      doNotRoll: t.doNotRoll
    }).filter(t => t[1] <= n + .01 && t[2] <= a + .01);
  if (!r.length) return null;
  const l = Math.max(0, +o || 0),
    i = +t.maxLayers || 0,
    s = +t.maxTopWeight || 0,
    c = +t.weight || 0,
    u = !1 !== t.stackable,
    h = t => {
      let o = fitCount(+e.h, t, 0);
      return i > 0 && (o = Math.min(o, i)), u || (o = Math.min(o, 1)), s > 0 && c > 0 && (o = Math.min(o, 1 + Math
        .floor(s / c))), o
    };
  let p = r[0],
    f = -1;
  for (const t of r) {
    const o = fitCount(+e.l, t[0], l) * fitCount(+e.w, t[1], l) * h(t[2]);
    o > f && (f = o, p = t)
  }
  return f > 0 ? p : null
}

function manualOrientationLock(t) {
  const e = t && t.orientation;
  if (!e || "auto" === e) return null;
  if (!/^[LWH]{3}$/.test(e) || 3 !== new Set(e).size) return null;
  const o = toMm(t.l),
    n = toMm(t.w),
    a = toMm(t.h);
  if (!(o > 0 && n > 0 && a > 0)) return null;
  const r = {
    L: o,
    W: n,
    H: a
  };
  return [r[e[0]], r[e[1]], r[e[2]]]
}

function resolveOrientationLock(t, e, o) {
  if (!t || t.isPallet) return null;
  const n = manualOrientationLock(t);
  if (n) {
    const o = +e.doorW || +e.w,
      a = +e.doorH || +e.h;
    if (n[1] > o + .01 || n[2] > a + .01) throw new Error("货物「" + t.name + "」的指定朝向（" + n.join("×") + "mm）无法通过柜门（" + Math
      .round(o) + "×" + Math.round(a) + "mm），请更换朝向或改回自动");
    return n
  }
  return e.uniformOrientation ? chooseUniformOrientation(t, e, o) : null
}
class SpatialHash {
  constructor(t) {
    this.cell = t, this.map = new Map
  }
  static _tag = 0;
  _k(t, e, o) {
    return t + "," + e + "," + o
  }
  insert(t) {
    const e = this.cell,
      o = Math.floor(t.x / e),
      n = Math.floor((t.x + t.L) / e),
      a = Math.floor(t.y / e),
      r = Math.floor((t.y + t.W) / e),
      l = Math.floor(t.z / e),
      i = Math.floor((t.z + t.H) / e);
    for (let e = o; e <= n; e++)
      for (let o = a; o <= r; o++)
        for (let n = l; n <= i; n++) {
          const a = this._k(e, o, n);
          this.map.has(a) || this.map.set(a, []), this.map.get(a).push(t)
        }
  }
  query(t) {
    const e = this.cell,
      o = ++SpatialHash._tag,
      n = [],
      a = Math.floor(t.x / e),
      r = Math.floor((t.x + t.L) / e),
      l = Math.floor(t.y / e),
      i = Math.floor((t.y + t.W) / e),
      s = Math.floor(t.z / e),
      c = Math.floor((t.z + t.H) / e);
    for (let t = a; t <= r; t++)
      for (let e = l; e <= i; e++)
        for (let a = s; a <= c; a++) {
          const r = this.map.get(this._k(t, e, a));
          if (r)
            for (const t of r) t._tag !== o && (t._tag = o, n.push(t))
        }
    return n
  }
}

function overlaps(t, e) {
  return t.x < e.x + e.L && t.x + t.L > e.x && t.y < e.y + e.W && t.y + t.W > e.y && t.z < e.z + e.H && t.z + t.H > e.z
}

function inside(t, e, o, n) {
  return t > n.x && t < n.x + n.L && e > n.y && e < n.y + n.W && o > n.z && o < n.z + n.H
}

function overlapArea2D(t, e) {
  return Math.max(0, Math.min(t.x + t.L, e.x + e.L) - Math.max(t.x, e.x)) * Math.max(0, Math.min(t.y + t.W, e.y + e.W) -
    Math.max(t.y, e.y))
}

function computeWeightBalance(t, e, o = 0) {
  let n = 0,
    a = 0,
    r = 0,
    l = 0,
    i = 0,
    s = 0,
    c = 0,
    u = 0;
  for (const h of t.items) {
    const t = +h.weight || 0;
    if (!(t > 0)) continue;
    const p = h.x + o;
    n += t, a += t * (p + h.L / 2), r += t * (h.y + h.W / 2), l += t * (h.z + h.H / 2);
    const f = Math.max(0, Math.min(p + h.L, e.l / 2) - Math.max(p, 0)) / h.L,
      d = Math.max(0, Math.min(h.y + h.W, e.w / 2) - Math.max(h.y, 0)) / h.W;
    i += t * f, s += t * (1 - f), c += t * d, u += t * (1 - d)
  }
  return n ? {
    lengthRatio: Math.max(i, s) / n,
    widthRatio: Math.max(c, u) / n,
    innerWeight: i,
    doorWeight: s,
    leftWeight: c,
    rightWeight: u,
    cg: {
      x: a / n,
      y: r / n,
      z: l / n
    }
  } : null
}

function finalizeContainer(t, e, o, n, a, r = !1) {
  if (r && e.balanceLength && !e.zonePacking && t.items.length && t.items.every(t => t.weight > 0)) {
    let n = Math.ceil(o - Math.min(...t.items.map(t => t.x))),
      a = Math.floor(e.l - o - Math.max(...t.items.map(t => t.x + t.L))),
      r = 0,
      l = computeWeightBalance(t, e).lengthRatio;
    for (; n <= a;) {
      const o = Math.floor((n + a) / 2),
        i = computeWeightBalance(t, e, o);
      if (i.lengthRatio < l && (l = i.lengthRatio, r = o), i.innerWeight === i.doorWeight) break;
      i.innerWeight > i.doorWeight ? n = o + 1 : a = o - 1
    }
    if (r)
      for (const e of t.items) e.x += r
  }
  const l = validateContainer(t, e, o);
  if (!l.ok) throw packingValidationError(l.errors);
  t.items = l.items, t.usedWeight = l.usedWeight, t.usedVol = l.usedVol;
  for (const e of t.items) delete e._tag;
  t.items.some(t => !(t.weight > 0)) && t.warnings.push("部分货物未填写单重，重量与累计承重校验不完整，请装柜前补齐实测重量"), t.loadRate = t.usedVol /
    n, t.interiorVol = n, t.spec = e, t.gap = o, t.usedWeight > a && t.warnings.push("超重: 本柜 " + kgText(t.usedWeight) +
      "kg / 限重 " + kgText(a) + "kg"), t.weightBalance = computeWeightBalance(t, e), t.weightBalance && (t.weightBalance
      .lengthRatio > .600001 && t.warnings.push("纵向重量分布不均: 最重半柜 " + (100 * t.weightBalance.lengthRatio).toFixed(1) +
        "%（建议≤60%）"), t.weightBalance.widthRatio > .600001 && t.warnings.push("左右重量分布不均: 较重一侧 " + (100 * t.weightBalance
        .widthRatio).toFixed(1) + "%（建议≤60%）"));
  const i = t.items.filter(t => t.isPallet && Math.abs((+t.L || 0) - (+t.W || 0)) > .5);
  if (i.length > 1) {
    const e = i.filter(t => +t.W > +t.L).length,
      o = i.length - e,
      n = Math.min(e, o);
    n > 0 && t.warnings.push("托盘混向: 有 " + n + " 托需 90° 转向摆放（叉车无法在柜内转向，需柜外预先转好或改用四向进叉托盘；可在托盘设置里指定「进叉方向」统一朝向）")
  }
}

function packBrick(t, e, o, n) {
  const a = +e.l,
    r = +e.w,
    l = +e.h,
    i = +e.maxLoad,
    s = +e.doorW || r,
    c = +e.doorH || l,
    u = +o,
    h = +o,
    p = t[0],
    f = +p.L,
    d = +p.W,
    m = (Math.max(...t.map(t => +t.H)), {
      x0: u,
      x1: a - u,
      y0: h,
      y1: r - h,
      z0: 0,
      z1: l - 0
    }),
    g = Math.min(f, d),
    x = g > 0 ? Math.max(1, Math.floor(r / g)) : 0;
  if (x > 4096) return null;
  const y = [
    [f, d],
    [d, f]
  ].filter(e => e[1] <= s + 1e-6 && t.every(t => +t.H <= c + 1e-6));
  if (0 === y.length) return null;
  let M = 0,
    w = null;
  for (const t of y)
    for (const e of y)
      for (let o = 1; o <= x; o++)
        for (let n = 0; n <= x - o; n++) {
          255 & n || checkPackingTime();
          const l = o + n;
          if (o * t[1] + n * e[1] + Math.max(0, l - 1) * h > r - 2 * h + 1e-6) continue;
          const i = o * fitCount(a, t[0], u) + n * fitCount(a, e[0], u);
          i > M && (M = i, w = {
            oA: t,
            oB: e,
            rA: o,
            rB: n
          })
        }
  if (!w) return null;
  const L = "door" === n || "side" === n,
    W = t.slice();
  W.sort((t, e) => (t.priority || 2) - (e.priority || 2) || (t.group < e.group ? -1 : t.group > e.group ? 1 : 0) || (e
    .weight || 0) - (t.weight || 0));
  const S = [],
    k = [],
    P = L ? [{
      n: w.rB,
      o: w.oB
    }, {
      n: w.rA,
      o: w.oA
    }] : [{
      n: w.rA,
      o: w.oA
    }, {
      n: w.rB,
      o: w.oB
    }];
  let b = m.y0;
  const N = [];
  for (const t of P)
    for (let e = 0; e < t.n; e++) N.push({
      o: t.o,
      y0: b
    }), b += t.o[1] + h;
  const z = [];
  for (let t = 0; t < N.length; t++) {
    const e = N[t],
      o = fitCount(a, e.o[0], u);
    for (let a = 0; a < o; a++) z.push({
      x: m.x0 + a * (e.o[0] + u),
      y: e.y0,
      L: e.o[0],
      W: e.o[1],
      key: "inside" === n ? 1e4 * a + t : 1e4 * t + a
    })
  }
  if (0 === z.length) return null;
  if (t.some(t => +t.H > m.z1 + 1e-6 || +t.weight > i)) return null;
  z.sort((t, e) => t.key - e.key);
  const A = W.slice(),
    I = a * r * l;
  let _ = 0;
  for (; A.length > 0 && (checkPackingTime(), !e.singleContainer || !S.length) && !(++_ > 2e5);) {
    const t = {
      index: S.length,
      items: [],
      usedVol: 0,
      usedWeight: 0,
      warnings: []
    };
    S.push(t);
    const n = z.map(t => ({
      x: t.x,
      y: t.y,
      L: t.L,
      W: t.W,
      usedH: 0,
      items: []
    }));
    let a = !1;
    for (const e of n) {
      let o = !0;
      for (; o;) {
        checkPackingTime(), o = !1;
        let n = -1,
          r = -1;
        for (let o = 0; o < A.length; o++) {
          const a = A[o];
          if (e.usedH + +a.H > m.z1 + 1e-6) continue;
          if ((+a.maxLayers || 0) > 0 && e.items.length + 1 > +a.maxLayers) continue;
          if (t.usedWeight + +a.weight > i + 1e-6) continue;
          let l = !0;
          for (let t = 0; t < e.items.length; t++) {
            const o = e.items[t],
              n = +o.maxTopWeight || 0;
            if (!1 === o.stackable) {
              l = !1;
              break
            }
            if (!(n > 0)) continue;
            let r = +a.weight || 0;
            for (let o = t + 1; o < e.items.length; o++) r += +e.items[o].weight || 0;
            if (r > n) {
              l = !1;
              break
            }
          }
          l && (+a.H > r && (r = +a.H, n = o))
        }
        if (n >= 0) {
          const r = A[n];
          t.items.push({
            ...r,
            allowedOrientations: orientations(r),
            x: e.x,
            y: e.y,
            z: e.usedH,
            L: e.L,
            W: e.W,
            H: +r.H,
            name: r.name,
            refId: r.refId,
            priority: r.priority,
            group: r.group,
            isPallet: !0,
            count: r.count,
            colorKey: r.colorKey,
            weight: r.weight,
            stackable: !1 !== r.stackable,
            allowRotate: !1 !== r.allowRotate,
            maxTopWeight: +r.maxTopWeight || 0,
            palletH: +r.palletH || 150,
            goodsH: +r.H - (+r.palletH || 150)
          }), t.usedVol += e.L * e.W * +r.H, t.usedWeight += +r.weight, e.usedH += +r.H, e.items.push(r), A.splice(n,
            1), o = !0, a = !0
        }
      }
    }
    if (!a && A.length > 0) return null;
    if (finalizeContainer(t, e, o, I, i, !0), k.push(...t.warnings), !a) break
  }
  return A.length > 0 && !e.singleContainer || 0 === S.length ? null : {
    containers: S,
    unplaced: A.map(t => ({
      ...t,
      reason: "限定单柜：当前方案未找到可用位置"
    })),
    warnings: k,
    spec: e,
    gap: o,
    interiorVol: I,
    maxLoad: i,
    _plan: "brick",
    _perLayer: w.rA * Math.floor(a / w.oA[0]) + w.rB * Math.floor(a / w.oB[0])
  }
}

function planZones(t, e, o, n) {
  const a = new Map;
  for (const e of t) {
    const t = null != e.refId ? e.refId : null != e.colorKey ? e.colorKey : "__nogroup__";
    let o = a.get(t);
    o || (o = {
      key: t,
      items: [],
      vol: 0,
      priority: 0,
      maxDim: 0
    }, a.set(t, o)), o.items.push(e), o.vol += e.L * e.W * e.H;
    const n = +e.priority || 2;
    n > o.priority && (o.priority = n);
    const r = Math.max(e.L, e.W, e.H);
    r > o.maxDim && (o.maxDim = r)
  }
  const r = [...a.values()];
  if (r.length < 2) return null;
  r.sort((t, e) => e.priority - t.priority || (t.key < e.key ? -1 : t.key > e.key ? 1 : 0));
  const l = r.reduce((t, e) => t + e.vol, 0) || 1,
    i = Math.max(1, o - e);
  let s = o;
  for (const t of r) {
    const o = Math.max(1, i * t.vol / l);
    t.x1 = s, t.x0 = Math.max(e, s - o), t.len = t.x1 - t.x0, s = t.x0
  }
  for (let t = 0; t < r.length - 1; t++) {
    const o = r[t],
      a = r[t + 1];
    let l = +n > 0 ? +n : (o.maxDim + a.maxDim) / 2;
    l = Math.max(0, Math.min(l, Math.min(o.len, a.len) / 2)), o.x0 = Math.max(e, o.x0 - l), o.overlap = l
  }
  return r.forEach((t, e) => {
    const o = {
      x0: t.x0,
      x1: t.x1
    };
    for (const n of t.items) n._zone = o, n._zoneIdx = e
  }), r
}

function pack(t, e, o, n) {
  if (checkPackingTime(), t.length > MAX_PACKING_ITEMS) throw new Error("装载单元过多，请分批计算");
  if (![e.l, e.w, e.h, e.doorW, e.doorH, e.maxLoad, o].every(Number.isFinite) || Math.min(e.l, e.w, e.h, e.doorW, e
      .doorH, e.maxLoad) <= 0 || o < 0 || 2 * o >= Math.min(e.l, e.w)) throw new Error("柜型参数无效");
  if (t.some(t => ![t.L, t.W, t.H, t.weight].every(Number.isFinite) || Math.min(t.L, t.W, t.H) <= 0 || t.weight < 0))
    throw new Error("货物尺寸或重量无效");
  t = t.slice();
  const a = Date.now(),
    r = +e.l,
    l = +e.w,
    i = +e.h,
    s = +e.maxLoad,
    c = +e.doorW || l,
    u = +e.doorH || i,
    h = +o,
    p = +o,
    f = {
      x0: h,
      x1: r - h,
      y0: p,
      y1: l - p,
      z0: 0,
      z1: i - 0
    },
    d = !!e.sameSkuStackOnly,
    m = !!e.noLooseOnPallet,
    g = e.zonePacking ? planZones(t, f.x0, f.x1, e.zoneOverlap) : null,
    x = n || "bottom";
  let y = 1;
  for (const e of t) {
    const t = e.isPallet ? (e.palletH || 0) + (e.goodsH || 0) : Math.max(e.L, e.W, e.H);
    t > y && (y = t)
  }
  const M = {
    1: 0,
    2: 1,
    3: 2
  };
  if (t.sort((t, e) => (g ? (t._zoneIdx ?? 0) - (e._zoneIdx ?? 0) : 0) || (M[t.priority] ?? 1) - (M[e.priority] ?? 1) ||
      (t.group < e.group ? -1 : t.group > e.group ? 1 : 0) || e.L * e.W * e.H - t.L * t.W * t.H), !g && t.length > 0 &&
    t.every(t => t.isPallet && t.allowRotate && !t.faceLock)) {
    const n = t[0];
    if (t.every(t => +t.L === +n.L && +t.W === +n.W && +t.palletH === +n.palletH) && +n.L !== +n.W) try {
      const n = packBrick(t, e, o, x);
      if (n && n.containers.length > 0) return n
    } catch (t) {
      if ("INVALID_PACKING_LAYOUT" !== t.code) throw t
    }
  }
  if (!g && t.length > 0 && t.every(t => !t.isPallet)) {
    const n = t[0];
    if (t.every(t => +t.L === +n.L && +t.W === +n.W && +t.H === +n.H && !!t.allowRotate == !!n.allowRotate && !!t
        .allowSide == !!n.allowSide && !!t.allowSideW == !!n.allowSideW && !!t.allowStandL == !!n.allowStandL && (+t
          .weight || 0) === (+n.weight || 0) && (+t.maxTopWeight || 0) === (+n.maxTopWeight || 0) && (+t.maxLayers ||
        0) === (+n.maxLayers || 0) && !1 !== t.stackable == (!1 !== n.stackable) && t.priority === n.priority && t
        .group === n.group && !!t.allowSideTop == !!n.allowSideTop)) try {
      const a = packUniformGrid(t, e, o, x, n);
      if (a && a.containers.length > 0) return a
    } catch (t) {
      if ("INVALID_PACKING_LAYOUT" !== t.code) throw t
    }
  }
  const w = [];

  function L() {
    const t = {
      index: w.length,
      items: [],
      usedVol: 0,
      usedWeight: 0,
      points: [],
      pointSet: new Set,
      hash: new SpatialHash(500),
      supportLinks: new Map,
      warnings: []
    };
    if (w.push(t), W(t, f.x0, f.y0, f.z0), g)
      for (const e of g) W(t, e.x0, f.y0, f.z0);
    return t
  }

  function W(t, e, o, n) {
    if (e < f.x0 - 1e-6 || o < f.y0 - 1e-6 || n < f.z0 - 1e-6) return;
    if (e > f.x1 + 1e-6 || o > f.y1 + 1e-6 || n > f.z1 + 1e-6) return;
    const a = e.toFixed(0) + "," + o.toFixed(0) + "," + n.toFixed(0);
    if (t.pointSet.has(a)) return;
    if (function(t, e, o, n) {
        const a = t.hash.query({
          x: e,
          y: o,
          z: n,
          L: 1,
          W: 1,
          H: 1
        });
        for (const t of a)
          if (inside(e, o, n, t)) return !0;
        return !1
      }(t, e, o, n)) return;
    t.pointSet.add(a), t.points.push({
      x: e,
      y: o,
      z: n
    });
    let r = t.points.length - 1;
    for (; r > 0 && t.points[r - 1].z > t.points[r].z;) {
      const e = t.points[r - 1];
      t.points[r - 1] = t.points[r], t.points[r] = e, r--
    }
  }

  function S(t, e, o, n) {
    let a = f.z0;
    for (const r of t.items) {
      const t = r.z + r.H;
      t > n + .01 || e >= r.x - .01 && e <= r.x + r.L + .01 && o >= r.y - .01 && o <= r.y + r.W + .01 && (a = Math.max(
        a, t))
    }
    return {
      x: e,
      y: o,
      z: a
    }
  }
  const k = new Map;

  function P(t, e) {
    return t <= c + .01 && e <= u + .01
  }

  function b(t, e) {
    if (e.usedWeight + (+t.weight || 0) > s + 1e-6) return null;
    let n = null,
      a = 1 / 0,
      c = null;
    checkPackingTime();
    const u = [t.L, t.W, t.H, t.allowRotate, t.allowSide, t.allowSideW, t.allowStandL, t.faceLock, t.maxLayers, t
      .stackable, t.maxTopWeight, t.weight, t.allowSideTop, t.lockedOrientation
    ].join("|");
    let g = k.get(u);
    if (!g) {
      const e = orientations(t),
        o = new Map;
      for (const n of e) {
        let e = fitCount(i, n[2], 0);
        t.maxLayers > 0 && (e = Math.min(e, t.maxLayers)), !1 === t.stackable && (e = Math.min(e, 1)), t.maxTopWeight >
          0 && t.weight > 0 && (e = Math.min(e, 1 + Math.floor(t.maxTopWeight / t.weight))), t.sideTopDims && t
          .sideTopDims.some(t => t.join("|") === n.join("|")) && (e = Math.min(e, 1)), o.set(n.join("|"), P(n[1], n[
            2]) ? fitCount(r, n[0], h) * fitCount(l, n[1], p) * e : 0)
      }
      g = {
        ors: e,
        gridOf: o
      }, k.set(u, g)
    }
    const {
      ors: y,
      gridOf: M
    } = g;
    for (const r of e.points) {
      if (checkPackingTime(), "bottom" === x && null !== c && r.z > c + 1e-6) break;
      for (const l of y) {
        const i = l[0],
          s = l[1],
          u = l[2];
        if (!P(s, u)) continue;
        const h = {
          x: r.x,
          y: r.y,
          z: r.z,
          L: i,
          W: s,
          H: u,
          weight: t.weight,
          maxLayers: t.maxLayers,
          refId: t.refId
        };
        if (h.x + i > f.x1 + .01 || h.y + s > f.y1 + .01 || h.z + u > f.z1 + .01) continue;
        if (h.x < f.x0 - .01 || h.y < f.y0 - .01 || h.z < f.z0 - .01) continue;
        const p = t._zone;
        if (p && (h.x < p.x0 - .01 || h.x + i > p.x1 + .01)) continue;
        if (clearanceNeighbors(e, h, o).some(t => clearanceOverlap(h, t, o))) continue;
        const g = h.z + u;
        if (e.hash.query({
            x: h.x,
            y: h.y,
            z: g - PACKING_EPS,
            L: i,
            W: s,
            H: 2 * PACKING_EPS
          }).some(t => Math.abs(t.z - g) <= PACKING_EPS && overlapArea2D(h, t) > 0)) continue;
        const x = packingSupport(e, h);
        if (!supportIsSafe(x, h, d, m)) continue;
        const y = packingLoadDeltas(e, h, x, d, m);
        if (!y) continue;
        null === c && (c = r.z);
        const w = 1e12 * -(M.get(l.join("|")) || 0) + N(h, t);
        w < a && (a = w, n = {
          x: h.x,
          y: h.y,
          z: h.z,
          L: i,
          W: s,
          H: u,
          support: x,
          deltas: y
        })
      }
    }
    return n
  }

  function N(t, e) {
    if (3 === e.priority) return 1e6 * t.z + 1e3 * (f.x1 - (t.x + t.L)) + t.y;
    switch (x) {
      case "inside":
        return 1e6 * t.x + 1e3 * t.z + t.y;
      case "door":
        return 1e6 * (f.x1 - (t.x + t.L)) + 1e3 * t.z + t.y;
      case "side":
        return 1e6 * t.y + 1e3 * t.z + t.x;
      default:
        return 1e6 * t.z + 1e3 * t.x + t.y
    }
  }

  function z(t, e, o) {
    const {
      support: n,
      deltas: a,
      ...r
    } = o, l = placedItem(t, r);
    commitPackingSupport(e, l, n, a), e.items.push(l), e.usedVol += o.L * o.W * o.H, e.usedWeight += t.weight, e.hash
      .insert(l),
      function(t, e) {
        const o = [
          [e.x + e.L + h, e.y, e.z],
          [e.x, e.y + e.W + p, e.z],
          [e.x, e.y, e.z + e.H]
        ];
        for (const e of o) {
          const o = S(t, e[0], e[1], e[2]);
          W(t, o.x, o.y, o.z)
        }
      }(e, l), e.points = e.points.filter(t => !inside(t.x, t.y, t.z, l));
    const i = f.x0.toFixed(0) + "," + f.y0.toFixed(0) + "," + f.z0.toFixed(0);
    e.pointSet.has(i) || (e.points.push({
        x: f.x0,
        y: f.y0,
        z: f.z0
      }), e.pointSet.add(i)), e.pointSet = new Set(e.points.map(t => t.x.toFixed(0) + "," + t.y.toFixed(0) + "," + t.z
        .toFixed(0))),
      function(t) {
        if (t.points.length < 12e3) return;
        const e = 3 * y;
        let o = 0;
        for (const e of t.points) e.z > o && (o = e.z);
        const n = o - e;
        if (n <= 0) return;
        const a = t.points.filter(t => t.z >= n - 1e-6);
        t.points = a, t.pointSet = new Set(t.points.map(t => t.x.toFixed(0) + "," + t.y.toFixed(0) + "," + t.z.toFixed(
          0)))
      }(e)
  }
  let A = null;
  const I = {},
    _ = [],
    H = [],
    T = {};

  function C(t) {
    if ((+t.weight || 0) > s) return "单件重量超过柜型限重";
    const e = orientations(t).filter(t => t[0] <= f.x1 - f.x0 + .01 && t[1] <= f.y1 - f.y0 + .01 && t[2] <= f.z1 - f
      .z0 + .01);
    return 0 === e.length ? "单件尺寸超过柜内可用空间" : e.some(t => P(t[1], t[2])) ? "当前约束下无法生成安全放置位置" : "单件可放入柜内，但无法通过当前柜门"
  }
  for (let o = 0; o < t.length; o++) {
    const n = t[o];
    if (checkPackingTime(), Date.now() - a > 25e3) {
      for (let e = o; e < t.length; e++) H.push({
        ...t[e],
        reason: "计算超时，未继续装载"
      });
      _.push("计算超时(25s)，剩余 " + (t.length - o) + " 件未装入");
      break
    }
    let r = !1;
    const l = [];
    n.group && null != I[n.group] && l.push(w[I[n.group]]);
    for (const t of w.slice().sort((t, e) => e.usedVol - t.usedVol || t.index - e.index)) l.includes(t) || l.push(t);
    for (const t of l) {
      const e = b(n, t);
      if (e) {
        z(n, t, e), n.group && (null == I[n.group] ? I[n.group] = t.index : I[n.group] === t.index || T[n.group] || (T[n
          .group] = !0, _.push("分组「" + n.group + "」无法完全同柜，已拆分到多个柜"))), r = !0;
        break
      }
    }
    if (!r) {
      if (e.singleContainer && w.length) {
        H.push({
          ...n,
          reason: "限定单柜：当前方案未找到满足尺寸、承重及堆叠条件的位置"
        });
        continue
      }
      const t = L();
      A = t;
      const o = b(n, t);
      o ? (z(n, t, o), n.group && (null == I[n.group] ? I[n.group] = t.index : I[n.group] === t.index || T[n.group] || (
        T[n.group] = !0, _.push("分组「" + n.group + "」无法完全同柜，已拆分到多个柜")))) : (w.pop(), A = w.length ? w[w.length - 1] :
        null, H.push({
          ...n,
          reason: C(n)
        }))
    }
  }
  const E = r * l * i;
  for (const t of w) finalizeContainer(t, e, o, E, s, !0), clearPackingInternals(t);
  return H.length && _.push("有 " + H.reduce((t, e) => t + (+e.count || 1), 0) + " 件货物未装载；请检查未装载清单并调整柜型/柜门/限重"), {
    containers: w,
    unplaced: H,
    warnings: _,
    spec: e,
    gap: o,
    interiorVol: E,
    maxLoad: s
  }
}

function packUniformGrid(t, e, o, n, a) {
  const r = +e.l,
    l = +e.w,
    i = +e.h,
    s = +e.maxLoad,
    c = +e.doorW || l,
    u = +e.doorH || i,
    h = +o,
    p = +o,
    f = (a.L, a.W, a.H, orientations(a).filter(t => t[1] <= c + .01 && t[2] <= u + .01)),
    d = new Set((a.sideTopDims || []).map(t => t.join("|"))),
    m = (t, e, o) => d.has(t + "|" + e + "|" + o),
    g = +a.maxLayers || 0,
    x = +a.maxTopWeight || 0,
    y = +a.weight || 0,
    M = t => {
      let e = fitCount(i, t, 0);
      return g > 0 && (e = Math.min(e, g)), !1 === a.stackable ? Math.min(e, 1) : (x > 0 && y > 0 && (e = Math.min(e,
        1 + Math.floor(x / y))), e)
    },
    w = (t, e, o) => t + 1e-9 >= e ? Math.max(0, Math.floor((t + o + 1e-9) / (e + o))) : 0,
    L = (t, e, o, n, r, l, i, s, c) => {
      if (c > 3 || !(r > 0 && l > 0 && i > 0)) return 0;
      let u = 1 / 0;
      if (!1 === a.stackable && (u = s >= 1 ? 0 : 1), g > 0 && (u = Math.min(u, g - s)), x > 0 && y > 0 && (u = Math
          .min(u, 1 + Math.floor(x / y) - s)), !(u >= 1)) return 0;
      let d = null;
      for (const t of [!1, !0]) {
        if (d) break;
        for (const [e, o, n] of f) {
          if (m(e, o, n) !== t) continue;
          const a = w(r, e, h),
            s = w(l, o, p),
            c = Math.min(w(i, n, 0), u, t ? 1 : 1 / 0),
            f = a * s * c;
          f > (d ? d.n : 0) && (d = {
            uL: e,
            uW: o,
            uH: n,
            nx: a,
            ny: s,
            nz: c,
            n: f,
            top: t
          })
        }
      }
      if (!d) return 0;
      t.push({
        ox: e,
        oy: o,
        oz: n,
        ...d
      });
      const M = d.nx * (d.uL + h),
        W = d.ny * (d.uW + p),
        S = d.nz * d.uH,
        k = M - h,
        P = W - p;
      return d.n + L(t, e + M, o, n, r - M, l, i, s, c + 1) + L(t, e, o + W, n, k, l - W, i, s, c + 1) + (d.top ? 0 : L(
        t, e, o, n + S, k, P, i - S, s + d.nz, c + 1))
    },
    W = [];
  for (const [t, e, o] of f) {
    if (o > i + .01) continue;
    const n = m(t, e, o),
      a = fitCount(r, t, h),
      s = fitCount(l, e, p),
      c = n ? Math.min(M(o), 1) : M(o),
      u = a * s * c;
    if (u <= 0) continue;
    const f = h + a * (t + h),
      d = p + s * (e + p),
      g = 0 + c * (o + 0),
      x = [],
      y = L(x, f, p, 0, r - h - f, l - 2 * p, i, 0, 1) + L(x, h, d, 0, f - 2 * h, l - p - d, i, 0, 1) + (n ? 0 : L(x, h,
        p, g, f - 2 * h, d - 2 * p, i - g, c, 1)),
      w = x.reduce((t, e) => t + (e.oz > 1e-9 ? e.n : 0), 0),
      S = u + y,
      k = u * t * e * o + x.reduce((t, e) => t + e.n * e.uL * e.uW * e.uH, 0),
      P = isEn ? "Main: " : isJa ? "主配置: " : "主体 ",
      b = y ? isEn ? `, gap-fill +${y} boxes` + (w ? ` (top ${w})` : "") : isJa ? `、空隙補充 ${y} 箱` + (w ? `（上部 ${w} 箱）` :
        "") : `，余量混装补空 ${y} 箱` + (w ? `（含头顶 ${w} 箱）` : "") : "";
    W.push({
      uL: t,
      uW: e,
      uH: o,
      nX: a,
      nY: s,
      maxZ: c,
      main: u,
      regs: x,
      total: S,
      loadRate: k / (r * l * i),
      desc: P + t + "×" + e + "×" + o + b
    })
  }
  if (!W.length || (+a.weight || 0) > s) return null;
  W.sort((t, e) => e.total - t.total || t.regs.length - e.regs.length);
  const S = W.slice(0, 3),
    k = Math.min(Math.max(0, void 0 !== window ? 0 | window.__clPlanIdx : 0), S.length - 1),
    P = S[k],
    b = (t, e, o, a, l) => "door" === n ? 1e6 * (r - (t + a)) + 1e3 * o + e : "side" === n ? 1e6 * e + 1e3 * o + t :
    "inside" === n ? 1e6 * t + 1e3 * o + e : 1e6 * o + 1e3 * t + e,
    N = r * l * i,
    z = [];
  let A = 0;
  for (; A < t.length && (!e.singleContainer || !z.length);) {
    checkPackingTime();
    const n = +a.maxTopWeight || 0,
      r = [];
    if (P.total > 4 * MAX_PACKING_ITEMS) return null;
    for (let t = 0; t < P.maxZ; t++)
      for (let e = 0; e < P.nY; e++)
        for (let o = 0; o < P.nX; o++) {
          const n = h + o * (P.uL + h),
            a = p + e * (P.uW + p),
            l = 0 + t * (P.uH + 0);
          r.push({
            x: n,
            y: a,
            z: l,
            rz: 0,
            uL: P.uL,
            uW: P.uW,
            uH: P.uH
          })
        }
    for (const t of P.regs)
      for (let e = 0; e < t.nz; e++)
        for (let o = 0; o < t.ny; o++)
          for (let n = 0; n < t.nx; n++) {
            const a = t.ox + n * (t.uL + h),
              l = t.oy + o * (t.uW + p),
              i = (null != t.oz ? t.oz : 0) + e * (t.uH + 0);
            r.push({
              x: a,
              y: l,
              z: i,
              rz: null != t.oz ? t.oz : 0,
              uL: t.uL,
              uW: t.uW,
              uH: t.uH
            })
          }
    r.sort((t, e) => (t.rz || 0) - (e.rz || 0) || b(t.x, t.y, t.z, t.uL, t.uW) - b(e.x, e.y, e.z, e.uL, e.uW));
    const l = {
      index: z.length,
      items: [],
      usedVol: 0,
      usedWeight: 0,
      warnings: []
    };
    for (const e of r) {
      if (A >= t.length) break;
      const o = t[A];
      if (l.usedWeight + o.weight > s + 1e-6) break;
      A++;
      const a = syncSideTop({
        ...o,
        allowedOrientations: orientations(o),
        x: e.x,
        y: e.y,
        z: e.z,
        L: e.uL,
        W: e.uW,
        H: e.uH,
        name: o.name,
        refId: o.refId,
        priority: o.priority,
        group: o.group,
        isPallet: !1,
        count: o.count,
        colorKey: o.colorKey,
        weight: o.weight,
        stackable: !1 !== o.stackable,
        allowRotate: !1 !== o.allowRotate,
        maxTopWeight: n
      });
      l.items.push(a), l.usedVol += e.uL * e.uW * e.uH, l.usedWeight += o.weight
    }
    finalizeContainer(l, e, o, N, s, !0), z.push(l)
  }
  return {
    containers: z,
    unplaced: t.slice(A).map(t => ({
      ...t,
      reason: "限定单柜：当前方案容量不足"
    })),
    warnings: [],
    spec: e,
    gap: o,
    interiorVol: N,
    maxLoad: s,
    _plans: S.map(t => ({
      desc: t.desc,
      total: t.total,
      loadRate: t.loadRate
    })),
    _planSel: k
  }
}

function isValidGoodSize(t) {
  return toMm(t.l) > 0 && toMm(t.w) > 0 && toMm(t.h) > 0
}

function autoQuantityUpperBound(t, e, o) {
  const n = toMm(t.l) * toMm(t.w) * toMm(t.h);
  if (!(n > 0)) return 0;
  let a = Math.floor((e.l - 2 * o) * (e.w - 2 * o) * e.h / n);
  return toGrams(t.weight) > 0 && (a = Math.min(a, Math.floor(e.maxLoad / toGrams(t.weight)))), Math.max(0, a)
}

function calculateAutoQuantity(t, e, o, n, a = goods) {
  const r = autoQuantityUpperBound(t, e, o);
  if (!(r > 0)) return {
    qty: 0,
    error: "该货物无法装入当前柜型，请检查尺寸、朝向和承重"
  };
  if (r > MAX_AUTO_QUANTITY) return {
    qty: 0,
    error: "自动估算上限为 " + MAX_AUTO_QUANTITY + " 件；请填写固定数量或改用托盘模式"
  };
  let l = 0,
    i = r;
  const s = t.qty,
    c = [n, ...PACK_ORDERS.filter(t => t !== n)];
  try {
    for (; l < i;) {
      checkPackingTime();
      const n = Math.ceil((l + i) / 2);
      t.qty = n;
      const r = buildItems(a, e);
      let s = !1;
      for (const t of c) {
        const n = pack(r, e, o, t);
        if (!n.unplaced.length && 1 === n.containers.length) {
          s = !0;
          break
        }
      }
      s ? l = n : i = n - 1
    }
  } finally {
    t.qty = s
  }
  return l > 0 ? {
    qty: l
  } : {
    qty: 0,
    error: "当前货物组合不能在一个柜中放入该自动数量项"
  }
}

function countUnplaced(t) {
  return (t.unplaced || []).reduce((t, e) => t + (+e.count || 1), 0)
}

function worstBalance(t) {
  let e = 0;
  return t.containers.forEach(t => {
    t.weightBalance && t.items.length > 1 && (e = Math.max(e, t.weightBalance.lengthRatio, t.weightBalance
      .widthRatio))
  }), e
}

function groundBoxes(t) {
  let e = 0;
  return t.containers.forEach(t => t.items.forEach(t => {
    (+t.z || 0) <= .01 && e++
  })), e
}

function maxStackTop(t) {
  let e = 0;
  return t.containers.forEach(t => t.items.forEach(t => {
    const o = (+t.z || 0) + (+t.H || 0);
    o > e && (e = o)
  })), e
}

function betterThan(t, e) {
  const o = countUnplaced(t),
    n = countUnplaced(e);
  if (o !== n) return o < n;
  if (t.containers.length !== e.containers.length) return t.containers.length < e.containers.length;
  const a = t.containers.reduce((t, e) => t + (+e.usedVol || 0), 0),
    r = e.containers.reduce((t, e) => t + (+e.usedVol || 0), 0);
  if (a !== r) return a > r;
  if (t.spec?.balanceLength) {
    const o = t => Math.max(0, ...t.containers.map(t => t.weightBalance?.lengthRatio || 0)),
      n = o(t) - o(e);
    if (Math.abs(n) > 1e-9) return n < 0
  }
  const l = groundBoxes(t),
    i = groundBoxes(e);
  if (l !== i) return l > i;
  const s = maxStackTop(t),
    c = maxStackTop(e);
  return Math.abs(s - c) > 1 ? s < c : worstBalance(t) < worstBalance(e) - 1e-9
}

function runPackingJob(t, e = () => {}) {
  const o = {
      ...t.spec
    },
    n = t.gap;
  void 0 !== t.sameSkuStackOnly && (o.sameSkuStackOnly = !!t.sameSkuStackOnly), void 0 !== t.uniformOrientation && (o
    .uniformOrientation = !!t.uniformOrientation);
  const a = PACK_ORDERS.includes(t.order) ? t.order : "bottom",
    r = [a, ...PACK_ORDERS.filter(t => t !== a)],
    l = packingDeadline,
    i = Math.max(100, Math.min(25e3, Number(t.timeBudgetMs) || 2e4));
  packingDeadline = Date.now() + i;
  try {
    validateGoodsInput(t.goods);
    const l = t.goods.map(t => ({
      ...t
    }));
    if (window.__clPlanIdx = Math.max(0, Number(t.planIndex) || 0), !l.length || l.some(t => !isValidGoodSize(t)))
    throw new Error("请为全部货物填写有效的长、宽、高");
    for (const t of l)
      if (applyHandlingMarks(t), t.isPallet && !(syncPalletQuantity(t, o) > 0)) throw new Error("货物「" + t.name +
        "」托盘配置无效：" + (t.palletLayerNote || "请核对尺寸、门高和承重"));
    for (const t of l) {
      if (t.isPallet) continue;
      const e = resolveOrientationLock(t, o, n);
      e && (t.lockedOrientation = e)
    }
    const i = l.filter(t => 0 === toCount(t.qty));
    if (i.length > 1) throw new Error("每次只能有一个货物数量留空或填 0");
    let s = null;
    if (i.length) {
      e({
        phase: "auto",
        completed: 0,
        total: r.length
      });
      const t = calculateAutoQuantity(i[0], o, n, a, l);
      if (t.error) throw new Error(t.error);
      i[0].qty = t.qty, s = {
        name: i[0].name,
        qty: t.qty
      }
    }
    const c = buildItems(l, o);
    if (!c.length) throw new Error("请先录入有效货物");
    let u = null,
      h = !1;
    const p = [],
      f = [];
    for (let t = 0; t < r.length; t++) {
      e({
        phase: "packing",
        completed: t,
        total: r.length
      });
      try {
        checkPackingTime();
        const e = pack(c, o, n, r[t]);
        p.push({
          order: r[t],
          containers: e.containers.length,
          unplaced: countUnplaced(e),
          loadRate: e.containers.length ? e.containers.reduce((t, e) => t + e.loadRate, 0) / e.containers.length :
            0,
          balance: worstBalance(e)
        }), u && !betterThan(e, u) || (u = e, u.wonOrder = r[t])
      } catch (e) {
        if ("INVALID_PACKING_LAYOUT" === e.code) {
          f.push(r[t]);
          continue
        }
        if ("PACKING_TIMEOUT" !== e.code) throw e;
        h = !0;
        break
      }
    }
    if (!u) {
      const t = new Error(h ? "本次时间预算内未得到完整且通过校验的方案，请减少货物数量或改用托盘" : "当前策略未生成通过安全校验的装载方案，请调整参数后重试");
      throw t.code = h ? "PACKING_TIMEOUT" : "INVALID_PACKING_LAYOUT", t
    }
    u.orderComparison = p, u.autoFilled = s, u.budgetExhausted = h, o.singleContainer && countUnplaced(u) && u.warnings
      .push("限定单柜：当前方案剩余 " + countUnplaced(u) + " 件未装入。可尝试更大柜型，或在实际允许的情况下调整朝向、分区与间隙；未找到全装方案不代表一定装不下。"), u
      .rejectedOrders = f, f.length && u.warnings.push("已跳过 " + f.length + " 种未通过安全校验的顺序；仅展示完整且通过校验的方案"), h && u
      .warnings.push("已达到计算时间预算，仅比较完成的 " + p.length + " 种顺序；当前展示的是已通过校验的方案"), s && u.warnings.push(
        "自动数量为当前启发式策略找到的单柜可行数量，不是全局最优证明；实际装柜仍需现场复核");
    const d = c.reduce((t, e) => t + e.count, 0);
    if (d !== u.containers.reduce((t, e) => t + e.items.reduce((t, e) => t + e.count, 0), 0) + countUnplaced(u))
    throw new Error("装载数量校验失败，请重试");
    return e({
      phase: "done",
      completed: p.length,
      total: r.length
    }), {
      result: u,
      goods: l
    }
  } finally {
    packingDeadline = l
  }
}

function theoryCapacity(t, e, o) {
  const n = +t.l,
    a = +t.w,
    r = +t.h,
    l = +t.doorW || a,
    i = +t.doorH || r,
    s = +e || 0,
    c = +e || 0;
  if (!(n > 0 && a > 0 && r > 0)) return null;
  if (o.isPallet) {
    const e = +o.l,
      u = +o.w,
      h = +o.h,
      p = +o.palletL,
      f = +o.palletW,
      d = Math.max(1, +o.palletH || 150);
    if (!(e > 0 && u > 0 && h > 0 && p > 0 && f > 0)) return null;
    const m = palletLevelLayout(p, f, e, u, o.palletPerLayer),
      g = Math.max(1, Math.floor(p / e)) * Math.max(1, Math.floor(f / u)),
      x = m && m.n > 0 ? m.n : g,
      y = resolvePalletLayers(o, x, m, t).layers;
    if (!(y > 0)) return null;
    o.palletResolvedLayers = y;
    const M = Math.max(1, toCount(o.perPallet) || x * y),
      w = y * h;
    o.perPallet = M;
    const L = d + w;
    if (L > r + .01) return null;
    const W = Math.max(p, m && m.usedL || p),
      S = Math.max(f, m && m.usedW || f),
      k = "long" === o.palletFace || "short" === o.palletFace ? o.palletFace : "",
      P = Math.min(W, S),
      b = Math.max(W, S),
      N = (k ? "long" === k ? [
        [P, b]
      ] : [
        [b, P]
      ] : o.allowRotate ? [
        [W, S],
        [S, W]
      ] : [
        [W, S]
      ]).filter(t => t[1] <= l + .01 && L <= i + .01);
    if (!N.length) return null;
    let z = 0;
    const A = Math.min(p, f),
      I = A > 0 ? Math.max(1, Math.floor(a / A)) : 0;
    if (I > 4096) return null;
    for (let t = 0; t <= I; t++) {
      checkPackingTime();
      for (let e = 0; e <= I - t; e++)
        for (const [o, r] of N)
          for (const [l, i] of N) {
            const u = t + e;
            if (t * r + e * i + Math.max(0, u - 1) * c > a - 2 * c + 1e-6) continue;
            const h = t * fitCount(n, o, s),
              p = e * fitCount(n, l, s);
            h + p > z && (z = h + p)
          }
    }
    if (z <= 0)
      for (const [t, e] of N) {
        const o = fitCount(n, t, s) * fitCount(a, e, c);
        o > z && (z = o)
      }
    let _ = Math.max(1, Math.floor(r / L));
    return (+o.maxLayers || 0) >= 1 && (_ = Math.min(_, Math.floor(+o.maxLayers))), {
      unit: "托",
      total: z * _,
      perLayer: z,
      layers: _,
      boxEquiv: z * _ * M,
      palletHmm: L,
      boxLayers: y,
      perLayer0: x
    }
  } {
    const u = toMm(o.l),
      h = toMm(o.w),
      p = toMm(o.h),
      f = resolveOrientationLock(o, t, e),
      d = orientations({
        L: u,
        W: h,
        H: p,
        allowRotate: !!o.allowRotate,
        allowSide: !!o.allowSide,
        allowSideW: o.allowSideW,
        allowStandL: o.allowStandL,
        thisWayUp: o.thisWayUp,
        noSideLay: o.noSideLay,
        noStand: o.noStand,
        doNotRoll: o.doNotRoll,
        lockedOrientation: f,
        allowSideTop: !o.doNotRoll && !!o.sideTopOnly
      }).filter(t => t[1] <= l + .01 && t[2] <= i + .01),
      m = (t, e) => t + 1e-9 >= e ? Math.max(0, Math.floor((t + s + 1e-9) / (e + s))) : 0,
      g = t => {
        let e = fitCount(r, t, 0);
        return (+o.maxLayers || 0) >= 1 && (e = Math.min(e, Math.floor(+o.maxLayers))), (o.doNotStack || !1 === o
          .stackable) && (e = Math.min(e, 1)), o.maxTopWeight > 0 && o.weight > 0 && (e = Math.min(e, 1 + Math.floor(o
          .maxTopWeight / o.weight))), e
      },
      x = new Set((!o.doNotRoll && o.sideTopOnly ? sideTopDims(u, h, p) : []).map(t => t.join("|"))),
      y = (t, e, o) => x.has(t + "|" + e + "|" + o),
      M = {
        n: 0,
        per: 0
      },
      w = (t, e, n, a, r, l) => {
        if (r > 3 || !(t > 0 && e > 0 && n > 0)) return M;
        let i = 1 / 0;
        if ((o.doNotStack || !1 === o.stackable) && (i = a >= 1 ? 0 : 1), (+o.maxLayers || 0) >= 1 && (i = Math.min(i,
            Math.floor(+o.maxLayers) - a)), o.maxTopWeight > 0 && o.weight > 0 && (i = Math.min(i, 1 + Math.floor(o
            .maxTopWeight / o.weight) - a)), !(i >= 1)) return M;
        let u = null;
        for (const o of [!1, !0]) {
          if (u) break;
          for (const [a, r, l] of d) {
            if (y(a, r, l) !== o) continue;
            const s = m(t, a),
              c = m(e, r),
              h = Math.min(Math.floor((n + 1e-9) / l), i, o ? 1 : 1 / 0),
              p = s * c * h;
            p > (u ? u.n : 0) && (u = {
              nx: s,
              ny: c,
              nz: h,
              n: p,
              rL: a,
              rW: r,
              rH: l,
              top: o
            })
          }
        }
        if (!u) return M;
        const h = u.nx * (u.rL + s),
          p = u.ny * (u.rW + c),
          f = u.nz * u.rH,
          g = w(t - h, e, n, a, r + 1, l),
          x = w(h - s, e - p, n, a, r + 1, l),
          L = u.top ? M : w(h - s, p - c, n - f, a + u.nz, r + 1, !1);
        return {
          n: u.n + g.n + x.n + L.n,
          per: (l ? u.nx * u.ny : 0) + g.per + x.per + L.per
        }
      };
    let L = null;
    for (const [t, e, o] of d) {
      if (o > r + .01) continue;
      const l = fitCount(n, t, s) * fitCount(a, e, c),
        i = y(t, e, o),
        u = i ? Math.min(g(o), 1) : g(o),
        h = l * u;
      if (h <= 0) continue;
      const p = s + fitCount(n, t, s) * (t + s),
        f = c + fitCount(a, e, c) * (e + c),
        d = u * o,
        m = w(n - s - p, a - 2 * c, r, 0, 1, !0),
        x = w(p - 2 * s, a - c - f, r, 0, 1, !0),
        W = i ? M : w(p - 2 * s, f - 2 * c, r - d, u, 1, !1),
        S = h + m.n + x.n + W.n;
      S > (L ? L.total : 0) && (L = {
        per: l + m.per + x.per,
        uH: o,
        layers: u,
        total: S
      })
    }
    return L ? {
      unit: "箱",
      total: L.total,
      perLayer: L.per,
      layers: L.layers
    } : null
  }
}

function palletLevelLayout(t, e, o, n, a) {
  if (t = +t, e = +e, o = +o, n = +n, a = Math.max(0, Math.floor(Number(a) || 0)), ![t, e, o, n, a].every(Number
      .isFinite) || !(t > 0 && e > 0 && o > 0 && n > 0)) return null;
  const r = Math.min(o, n);
  if (r <= 0) return null;
  const l = t + 2 * PALLET_OVERHANG_PER_SIDE,
    i = e + 2 * PALLET_OVERHANG_PER_SIDE,
    s = [
      [o, n],
      [n, o]
    ],
    c = Math.max(1, Math.floor(i / r));
  if (c > 4096) return null;
  let u = null;
  const h = o => {
    o.overhangScore = Math.max(0, o.usedL - t) + Math.max(0, o.usedW - e), (!u || o.n > u.n || o.n === u.n && o
      .overhangScore < u.overhangScore) && (u = o)
  };
  for (let t = 0; t <= c; t++) {
    checkPackingTime();
    for (let e = 0; e <= c - t; e++)
      for (const [o, n] of s)
        for (const [a, r] of s) {
          const s = t * n + e * r;
          if (s > i + 1e-6) continue;
          const c = Math.floor(l / o),
            u = Math.floor(l / a);
          h({
            rA: t,
            rB: e,
            oA: [o, n],
            oB: [a, r],
            perRowA: c,
            perRowB: u,
            n: t * c + e * u,
            usedL: Math.max(t > 0 ? c * o : 0, e > 0 ? u * a : 0),
            usedW: s,
            depth: s,
            pattern: "row"
          })
        }
  }
  for (const [t, e] of s)
    for (const [o, n] of s) {
      if (t + o > l + 1e-6 || e + n > i + 1e-6) continue;
      const a = t + o,
        r = e + n,
        s = Math.max(1, Math.floor((l + 1e-6) / a)),
        c = Math.max(1, Math.floor((i + 1e-6) / r));
      h({
        rA: 0,
        rB: 0,
        oA: [t, e],
        oB: [o, n],
        n: 4 * s * c,
        usedL: s * a,
        usedW: c * r,
        depth: c * r,
        pattern: "pinwheel",
        blocksL: s,
        blocksW: c,
        blockL: a,
        blockW: r
      })
    }
  if (!u || 0 === u.n)
    for (const [t, e] of s) {
      const o = Math.floor(l / t),
        n = Math.floor(i / e),
        a = o * n;
      a > 0 && h({
        rA: n,
        rB: 0,
        oA: [t, e],
        oB: null,
        perRowA: o,
        perRowB: 0,
        n: a,
        usedL: o * t,
        usedW: n * e,
        depth: n * e,
        pattern: "single"
      })
    }
  return u && u.n > 0 ? (u.capacity = u.n, u.requested = a, u.clamped = a > u.capacity, a > 0 && (u.n = Math.min(a, u
      .capacity)), u.limitL = l, u.limitW = i, u.offsetL = Math.min(0, (t - u.usedL) / 2), u.offsetW = Math.min(0, (
      e - u.usedW) / 2), u.overhangL = Math.max(0, (u.usedL - t) / 2), u.overhangW = Math.max(0, (u.usedW - e) / 2),
    u) : u
}
self.onmessage = function(t) {
  try {
    isEn = String(t.data.lang || "").startsWith("en"), isJa = String(t.data.lang || "").startsWith("ja");
    const e = runPackingJob(t.data, t => self.postMessage({
      type: "progress",
      progress: t
    }));
    self.postMessage({
      type: "result",
      ...e
    })
  } catch (t) {
    self.postMessage({
      type: "error",
      message: t.message,
      code: t.code || "PACKING_ERROR"
    })
  }
}, self.postMessage({
  type: "ready",
  version: PACKING_WORKER_VERSION
});