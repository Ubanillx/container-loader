import * as _0x290d4a from "three";
import { OrbitControls as _0x3d8b5d } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry as _0x279353 } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment as _0x2f6f0f } from "three/addons/environments/RoomEnvironment.js";
const o = window.TOOL_LANG || (new URLSearchParams(window.location.search).get("lang") || "zh-CN").toLowerCase();
const l = o.startsWith("en");
const s = o.startsWith("ja");
const i = {
  "20GP": {
    l: 5940,
    w: 2340,
    h: 2390,
    doorW: 2340,
    doorH: 2280,
    maxLoad: 28300
  },
  "40GP": {
    l: 12060,
    w: 2340,
    h: 2390,
    doorW: 2340,
    doorH: 2280,
    maxLoad: 28870
  },
  "40HQ": {
    l: 12060,
    w: 2340,
    h: 2690,
    doorW: 2340,
    doorH: 2585,
    maxLoad: 28690
  },
  "45HQ": {
    l: 13580,
    w: 2350,
    h: 2690,
    doorW: 2340,
    doorH: 2585,
    maxLoad: 27650
  }
};
let r = 0;
let d = [];
let c = null;
let u = 0;
let m = !1;
let h = "auto";
let p = [];
let g = 0;
let f = new Set();
let y = null;
const w = 2000;
const x = {};
const b = new Set(["l", "w", "h", "palletL", "palletW", "palletH"]);
let L = "mm";
function v(_0x4a4796, _0x690060) {
  if (!b.has(_0x4a4796) || _0x690060 === "" || _0x690060 == null) {
    return _0x690060 ?? "";
  }
  const _0x1b186a = Number(_0x690060);
  if (Number.isFinite(_0x1b186a)) {
    if (L === "cm") {
      return Number((_0x1b186a / 10).toFixed(1));
    } else {
      return _0x1b186a;
    }
  } else {
    return "";
  }
}
function M(_0x282849) {
  return _0x282849 + " (" + L + ")";
}
function $(_0x11fe1a, _0x3c545a) {
  if (_0x11fe1a == null || String(_0x11fe1a).trim() === "") {
    return _0x3c545a;
  }
  const _0x11c4f0 = String(_0x11fe1a).trim().toLowerCase();
  return _0x11c4f0 !== "否" && _0x11c4f0 !== "no" && _0x11c4f0 !== "n" && _0x11c4f0 !== "false" && _0x11c4f0 !== "0" && (_0x11c4f0 === "是" || _0x11c4f0 === "yes" || _0x11c4f0 === "y" || _0x11c4f0 === "true" || _0x11c4f0 === "1" || _0x3c545a);
}
function S(_0x22183d) {
  if (_0x22183d) {
    if (_0x22183d.thisWayUp == null) {
      _0x22183d.thisWayUp = !_0x22183d.allowSide;
    }
    if (_0x22183d.doNotStack == null) {
      _0x22183d.doNotStack = _0x22183d.stackable === false;
    }
    if (_0x22183d.doNotRoll == null) {
      _0x22183d.doNotRoll = false;
    }
    if (_0x22183d.noSideLay == null) {
      _0x22183d.noSideLay = false;
    }
    if (_0x22183d.noStand == null) {
      _0x22183d.noStand = false;
    }
    if (_0x22183d.sideTopOnly == null) {
      _0x22183d.sideTopOnly = false;
    }
    if (_0x22183d.doNotRoll) {
      _0x22183d.thisWayUp = true;
      _0x22183d.allowRotate = false;
      _0x22183d.allowSide = false;
    } else {
      _0x22183d.allowSide = !_0x22183d.thisWayUp;
    }
    _0x22183d.allowSideTop = !_0x22183d.doNotRoll && !!_0x22183d.sideTopOnly;
    _0x22183d.allowSideW = !_0x22183d.doNotRoll && !_0x22183d.thisWayUp && !_0x22183d.noSideLay && !_0x22183d.allowSideTop;
    _0x22183d.allowStandL = !_0x22183d.doNotRoll && !_0x22183d.thisWayUp && !_0x22183d.noStand;
    _0x22183d.stackable = !_0x22183d.doNotStack;
    return _0x22183d;
  } else {
    return _0x22183d;
  }
}
function k() {
  const _0x41b829 = l ? "Cargo " + (r + 1) : s ? "貨物" + (r + 1) : "货物" + (r + 1);
  return S({
    id: ++r,
    name: _0x41b829,
    l: 400,
    w: 300,
    h: 300,
    weight: 0,
    qty: "",
    isPallet: !1,
    palletL: 1200,
    palletW: 1000,
    palletPerLayer: 0,
    palletLayers: 0,
    palletResolvedLayers: 0,
    perPallet: 0,
    perPalletManual: 0,
    palletWeight: 0,
    palletH: 150,
    palletMaxLoad: 0,
    allowRotate: !0,
    thisWayUp: !0,
    doNotStack: !1,
    doNotRoll: !1,
    noSideLay: !1,
    noStand: !1,
    sideTopOnly: !1,
    priority: 2,
    group: "",
    maxTopWeight: 0,
    maxLayers: 0,
    orientation: "auto"
  });
}
d.push(k());
const W = document.getElementById("goodsBody");
function E(_0x3c7db1) {
  if (_0x3c7db1.isPallet) {
    return "";
  }
  return "<label class=\"flex items-center gap-1\" data-role=\"orientation-wrap\" title=\"" + (l ? "Fix this cargo to one orientation (your choice overrides the automatic best-orientation search)" : s ? "この貨物の向きを固定（自動最適化より優先）" : "指定该货物的摆放朝向（优先于算法自动选优）") + "\">" + (l ? "Orientation" : s ? "向き" : "摆放朝向") + "<select data-f=\"orientation\"" + (_0x3c7db1.doNotRoll ? " disabled" : "") + ">" + function (_0x5ab24e) {
    const _0x7045ff = l ? "Auto (algorithm picks best)" : s ? "自動（最適を自動選択）" : "自动（算法选最优）";
    if (_0x5ab24e.doNotRoll) {
      return "<option value=\"auto\">" + (l ? "Locked to entered L×W×H (Do Not Roll)" : s ? "入力寸法に固定（転がし禁止）" : "按录入朝向锁定（禁止翻滚）") + "</option>";
    }
    const _0x1b6beb = {
      L: +_0x5ab24e.l || 0,
      W: +_0x5ab24e.w || 0,
      H: +_0x5ab24e.h || 0
    };
    const _0x451ab4 = _0x3efc64 => _0x3efc64 === "L" ? l ? "L" : s ? "長" : "长" : _0x3efc64 === "W" ? l ? "W" : s ? "幅" : "宽" : l ? "H" : "高";
    const _0x4f276b = _0x5a7af9 => l ? _0x451ab4(_0x5a7af9[0]) + " along container length, " + _0x451ab4(_0x5a7af9[2]) + " up" : s ? _0x451ab4(_0x5a7af9[0]) + "をコンテナ長方向・" + _0x451ab4(_0x5a7af9[2]) + "を上" : _0x451ab4(_0x5a7af9[0]) + "沿柜长、" + _0x451ab4(_0x5a7af9[2]) + "朝上";
    const _0xa296e0 = [["L", "W", "H"], ["W", "L", "H"], ["L", "H", "W"], ["H", "L", "W"], ["H", "W", "L"], ["W", "H", "L"]];
    const _0x3abf12 = new Set();
    let _0x192470 = "<option value=\"auto\"" + (_0x5ab24e.orientation && _0x5ab24e.orientation !== "auto" ? "" : " selected") + ">" + _0x7045ff + "</option>";
    for (const _0x4f18d2 of _0xa296e0) {
      const _0x2f9e5f = [_0x1b6beb[_0x4f18d2[0]], _0x1b6beb[_0x4f18d2[1]], _0x1b6beb[_0x4f18d2[2]]];
      if (!(_0x2f9e5f[0] > 0) || !(_0x2f9e5f[1] > 0) || !(_0x2f9e5f[2] > 0)) {
        continue;
      }
      const _0x61a741 = _0x2f9e5f.join("|");
      if (_0x3abf12.has(_0x61a741)) {
        continue;
      }
      _0x3abf12.add(_0x61a741);
      const _0x486bdf = _0x2f9e5f.map(_0x5a7892 => v("l", _0x5a7892));
      const _0x1549b5 = _0x4f18d2.join("");
      _0x192470 += "<option value=\"" + _0x1549b5 + "\"" + (_0x5ab24e.orientation === _0x1549b5 ? " selected" : "") + ">" + _0x486bdf[0] + "×" + _0x486bdf[1] + "×" + _0x486bdf[2] + " " + L + "（" + _0x4f276b(_0x4f18d2) + "）</option>";
    }
    return _0x192470;
  }(_0x3c7db1) + "</select></label>";
}
function B() {
  W.innerHTML = "";
  for (const _0x10185f of d) {
    R(_0x10185f);
    const _0x278ea9 = document.createElement("div");
    _0x278ea9.className = "good-card" + (_0x10185f.isPallet ? " pallet-on" : "");
    _0x278ea9.dataset.id = _0x10185f.id;
    const _0x44d7fe = (_0x446b08, _0x197774, _0x4048c5 = "number", _0x56c5cc = "", _0x16f121 = "") => "<label class=\"flex flex-col gap-0.5 " + _0x56c5cc + "\">" + _0x197774 + "<input data-f=\"" + _0x446b08 + "\" type=\"" + _0x4048c5 + "\" value=\"" + Ee(v(_0x446b08, _0x10185f[_0x446b08])) + "\"" + (b.has(_0x446b08) ? " step=\"" + (L === "cm" ? "0.1" : "1") + "\" min=\"0\"" : "") + (_0x16f121 ? " placeholder=\"" + _0x16f121 + "\"" : _0x446b08 === "qty" ? " placeholder=\"" + (l ? "Blank or 0" : s ? "空欄または0" : "留空或填 0") + "\"" : "") + "></label>";
    const _0x480d7f = ie(_0x10185f.id);
    _0x278ea9.innerHTML = "\n      <div class=\"flex items-center justify-between mb-2.5 gap-2\">\n        <div class=\"flex items-center gap-2 flex-1 min-w-0\">\n          <span class=\"w-3 h-3 rounded-sm shrink-0\" style=\"background:" + _0x480d7f + "\"></span>\n          <input data-f=\"name\" class=\"font-semibold flex-1 min-w-0\" value=\"" + Ee(_0x10185f.name) + "\">\n        </div>\n        <button data-act=\"del\" class=\"card-del\">" + (l ? "Delete" : s ? "削除" : "删除") + "</button>\n      </div>\n      <!-- 第一组：长 × 宽 × 高 3列同行 -->\n      <div class=\"dim-group grid grid-cols-3 gap-2\">\n        " + _0x44d7fe("l", M(l ? "L" : s ? "長" : "长")) + "\n        " + _0x44d7fe("w", M(l ? "W" : s ? "幅" : "宽")) + "\n        " + _0x44d7fe("h", M(l ? "H" : "高")) + "\n      </div>\n      <!-- 第二组：数量与单重、承重与层数 -->\n      <div class=\"grid grid-cols-2 gap-2\">\n        " + _0x44d7fe("qty", l ? "Qty (0=fill)" : s ? "数量(0=満載)" : "数量 (0=装满)") + "\n        " + _0x44d7fe("weight", l ? "Weight (kg)" : s ? "单重(kg)" : "单重 (kg)") + "\n        " + _0x44d7fe("maxTopWeight", l ? "Top Load (0=unlim)" : s ? "天面耐荷重" : "顶承重 (0=不限)") + "\n        " + _0x44d7fe("maxLayers", l ? "Max Layers" : s ? "段積み上限" : "限高 (层,0=不限)") + "\n      </div>\n      <div class=\"opt-row flex flex-wrap items-center gap-1.5 mt-2.5\">\n        <label class=\"flex items-center gap-1\">" + (l ? "Pallet" : s ? "パレット" : "打托盘") + "<input data-f=\"isPallet\" type=\"checkbox\" " + (_0x10185f.isPallet ? "checked" : "") + "></label>\n        <label class=\"flex items-center gap-1\">" + (l ? "Priority" : s ? "優先度" : "顺序") + "\n          <select data-f=\"priority\">\n            <option value=\"1\" " + (_0x10185f.priority == 1 ? "selected" : "") + ">" + (l ? "1 Deep" : s ? "1 奥側" : "1 后卸/深处") + "</option>\n            <option value=\"2\" " + (_0x10185f.priority == 2 ? "selected" : "") + ">" + (l ? "2 Normal" : s ? "2 通常" : "2 普通") + "</option>\n            <option value=\"3\" " + (_0x10185f.priority == 3 ? "selected" : "") + ">" + (l ? "3 Door" : s ? "3 ドア側" : "3 先卸/靠门") + "</option>\n          </select>\n        </label>\n        <label class=\"flex items-center gap-1" + (_0x10185f.doNotRoll ? " is-disabled" : "") + "\" title=\"高保持朝上，仅交换长和宽\">" + (l ? "Rotate" : s ? "水平回転" : "允许旋转") + "<input data-f=\"allowRotate\" type=\"checkbox\" " + (_0x10185f.allowRotate && !_0x10185f.doNotRoll ? "checked" : "") + " " + (_0x10185f.doNotRoll ? "disabled" : "") + "></label>\n        " + E(_0x10185f) + "\n      </div>\n      <div class=\"pallet-settings\" data-role=\"pallet-settings\">\n        <div class=\"mark-k mt-0\">" + (l ? "Pallet Settings" : s ? "パレット設定" : "托盘参数") + "</div>\n        <div class=\"grid grid-cols-3 gap-2 mb-2\">\n          " + _0x44d7fe("palletL", M(l ? "Pallet L" : s ? "長" : "托盘长")) + "\n          " + _0x44d7fe("palletW", M(l ? "Pallet W" : s ? "幅" : "托盘宽")) + "\n          " + _0x44d7fe("palletH", M(l ? "Pallet H" : s ? "高" : "托盘高")) + "\n        </div>\n        <div class=\"grid grid-cols-2 gap-2\">\n          <label class=\"flex flex-col gap-0.5\">" + (l ? "Qty / Layer" : s ? "1層数量" : "每层数量(空=自动)") + "<input data-f=\"palletPerLayer\" type=\"number\" min=\"1\" placeholder=\"" + (l ? "Auto" : s ? "自動" : "自动") + "\" value=\"" + (_0x10185f.palletPerLayer > 0 ? Ee(_0x10185f.palletPerLayer) : "") + "\"></label>\n          <label class=\"flex flex-col gap-0.5\">" + (l ? "Layers" : s ? "層数" : "每托层数(空=自动)") + "<input data-f=\"palletLayers\" type=\"number\" min=\"1\" placeholder=\"" + (l ? "Auto" : s ? "自動" : "自动") + "\" value=\"" + (_0x10185f.palletLayers > 0 ? Ee(_0x10185f.palletLayers) : "") + "\"></label>\n          <label class=\"flex flex-col gap-0.5\">" + (l ? "Qty / Pallet" : s ? "積載数" : "每托总数(可改)") + "<input data-f=\"perPallet\" type=\"number\" min=\"1\" placeholder=\"" + (l ? "Auto" : s ? "自動" : "自动") + "\" value=\"" + Ee(_0x10185f.perPallet ?? "") + "\"></label>\n          " + _0x44d7fe("palletMaxLoad", l ? "Max Load (kg)" : s ? "最大耐荷重" : "最大承重(kg)") + "\n          " + _0x44d7fe("palletWeight", l ? "Tare (kg)" : s ? "自重(kg)" : "托盘自重(kg)") + "\n          <label class=\"flex flex-col gap-0.5\">" + (l ? "Fork Entry" : s ? "進入方向" : "叉车进叉方向") + "\n            <select data-f=\"palletFace\">\n              <option value=\"\" " + (_0x10185f.palletFace ? "" : "selected") + ">" + (l ? "Auto Mixed" : s ? "自動混在" : "自动混向(最高效)") + "</option>\n              <option value=\"long\" " + (_0x10185f.palletFace === "long" ? "selected" : "") + ">" + (l ? "Long side" : s ? "長辺ドア側" : "长边朝柜门") + "</option>\n              <option value=\"short\" " + (_0x10185f.palletFace === "short" ? "selected" : "") + ">" + (l ? "Short side" : s ? "短辺ドア側" : "短边朝柜门") + "</option>\n            </select>\n          </label>\n        </div>\n        <div class=\"pallet-plan mt-2\" data-role=\"pallet-plan\"></div>\n      </div>\n      <div class=\"mark-k\">" + (l ? "Handling Marks" : s ? "荷扱い指示マーク" : "运输限制标志（悬停查看说明）") + "</div>\n      <div class=\"opt-row flex flex-wrap items-center gap-1.5\">\n        <label class=\"flex items-center gap-1" + (_0x10185f.thisWayUp ? " mark-on" : "") + (_0x10185f.doNotRoll ? " is-disabled" : "") + "\" title=\"向上：高必须朝上，不可侧放或竖放\">\n          <input data-f=\"thisWayUp\" type=\"checkbox\" " + (_0x10185f.thisWayUp ? "checked" : "") + " " + (_0x10185f.doNotRoll ? "disabled" : "") + ">" + (l ? "This Way Up" : s ? "天地無用" : "向上") + "\n        </label>\n        <label class=\"flex items-center gap-1" + (_0x10185f.doNotStack ? " mark-on" : "") + "\" title=\"禁止堆叠：该件上方不可再码放任何货物\">\n          <input data-f=\"doNotStack\" type=\"checkbox\" " + (_0x10185f.doNotStack ? "checked" : "") + ">" + (l ? "Do Not Stack" : s ? "段積み禁止" : "禁堆叠") + "\n        </label>\n        <label class=\"flex items-center gap-1" + (_0x10185f.doNotRoll ? " mark-on" : "") + "\" title=\"禁止翻滚：完全锁定录入朝向\">\n          <input data-f=\"doNotRoll\" type=\"checkbox\" " + (_0x10185f.doNotRoll ? "checked" : "") + ">" + (l ? "Do Not Roll" : s ? "転がし禁止" : "禁翻滚") + "\n        </label>\n        <label class=\"flex items-center gap-1" + (_0x10185f.noSideLay || _0x10185f.thisWayUp || _0x10185f.doNotRoll ? " mark-on" : "") + (_0x10185f.thisWayUp || _0x10185f.doNotRoll ? " is-disabled" : "") + "\" title=\"禁止侧放：宽边不可朝上\">\n          <input data-f=\"noSideLay\" type=\"checkbox\" " + (_0x10185f.noSideLay || _0x10185f.thisWayUp || _0x10185f.doNotRoll ? "checked" : "") + " " + (_0x10185f.thisWayUp || _0x10185f.doNotRoll ? "disabled" : "") + ">" + (l ? "No Side Lay" : s ? "横積み禁止" : "禁侧放") + "\n        </label>\n        <label class=\"flex items-center gap-1" + (_0x10185f.noStand || _0x10185f.thisWayUp || _0x10185f.doNotRoll ? " mark-on" : "") + (_0x10185f.thisWayUp || _0x10185f.doNotRoll ? " is-disabled" : "") + "\" title=\"禁止竖放：长边不可朝上\">\n          <input data-f=\"noStand\" type=\"checkbox\" " + (_0x10185f.noStand || _0x10185f.thisWayUp || _0x10185f.doNotRoll ? "checked" : "") + " " + (_0x10185f.thisWayUp || _0x10185f.doNotRoll ? "disabled" : "") + ">" + (l ? "No Upright" : s ? "縦積み禁止" : "禁竖放") + "\n        </label>\n        <label class=\"flex items-center gap-1" + (_0x10185f.sideTopOnly && !_0x10185f.doNotRoll ? " mark-on" : "") + (_0x10185f.doNotRoll ? " is-disabled" : "") + "\" title=\"顶层可侧放：顶部空间不够直立时允许侧放补位，其上不再压货\">\n          <input data-f=\"sideTopOnly\" type=\"checkbox\" " + (_0x10185f.sideTopOnly && !_0x10185f.doNotRoll ? "checked" : "") + " " + (_0x10185f.doNotRoll ? "disabled" : "") + ">" + (l ? "Side Lay on Top" : s ? "最上段のみ横積み可" : "顶层可侧放") + "\n        </label>\n      </div>";
    W.appendChild(_0x278ea9);
    if (_0x10185f.isPallet) {
      H(_0x278ea9, _0x10185f);
    }
  }
}
document.getElementById("cargoUnit").addEventListener("change", _0x5c9a91 => {
  L = _0x5c9a91.target.value === "cm" ? "cm" : "mm";
  B();
});
const I = 20;
function P() {
  const _0x24db5e = _0x4f55f4 => Math.max(0, Number(document.getElementById(_0x4f55f4)?.value) || 0);
  return {
    h: _0x24db5e("ch"),
    doorW: _0x24db5e("cdw"),
    doorH: _0x24db5e("cdh")
  };
}
function T(_0x1ba28a, _0x46664a, _0x2b9697, _0x342e0d = P()) {
  const _0x3a1afe = Math.max(0, Math.floor(Number(_0x1ba28a.palletLayers) || 0));
  const _0x3f5b27 = Math.max(0, Number(_0x1ba28a.h) || 0);
  const _0x14f579 = Math.max(0, Number(_0x1ba28a.palletH) || 0);
  if (!(_0x46664a > 0) || !(_0x3f5b27 > 0)) {
    return {
      layers: 0,
      maxSafe: 0,
      requested: _0x3a1afe,
      auto: _0x3a1afe === 0,
      clamped: !1,
      reason: "请填写货物高度"
    };
  }
  const _0x5d1421 = Math.max(Number(_0x1ba28a.palletL) || 0, _0x2b9697?.usedL || 0);
  const _0xecd869 = Math.max(Number(_0x1ba28a.palletW) || 0, _0x2b9697?.usedW || 0);
  const _0x2af9ab = Math.max(0, Number(_0x342e0d?.doorW) || 0);
  if (!(_0x2af9ab <= 0) && !(_0xecd869 <= _0x2af9ab + 0.01) && (!_0x1ba28a.allowRotate || !(_0x5d1421 <= _0x2af9ab + 0.01))) {
    return {
      layers: 0,
      maxSafe: 0,
      requested: _0x3a1afe,
      auto: _0x3a1afe === 0,
      clamped: !1,
      reason: "整托宽度无法通过柜门"
    };
  }
  const _0x65ee1f = [Number(_0x342e0d?.h) || 0, Number(_0x342e0d?.doorH) || 0].filter(_0xf4b252 => _0xf4b252 > 0);
  const _0xd26474 = _0x65ee1f.length ? Math.min(..._0x65ee1f) : 0;
  const _0x5f1fcd = [{
    label: "柜门/柜内高度",
    value: _0xd26474 > _0x14f579 ? Math.floor((_0xd26474 - _0x14f579) / _0x3f5b27) : 0
  }];
  const _0x342feb = Math.max(0, Number(_0x1ba28a.weight) || 0);
  const _0x149d23 = Math.max(0, Number(_0x1ba28a.palletMaxLoad) || 0);
  if (_0x149d23 > 0 && _0x342feb > 0) {
    _0x5f1fcd.push({
      label: "托盘最大承重",
      value: Math.floor(_0x149d23 / (_0x46664a * _0x342feb))
    });
  }
  const _0x564c8f = Math.max(0, Math.min(..._0x5f1fcd.map(_0x595446 => _0x595446.value)));
  if (_0x564c8f < 1) {
    const _0x253507 = _0x5f1fcd.filter(_0x4695bf => _0x4695bf.value === _0x564c8f).map(_0x1ef54e => _0x1ef54e.label).join("、");
    return {
      layers: 0,
      maxSafe: _0x564c8f,
      requested: _0x3a1afe,
      auto: _0x3a1afe === 0,
      clamped: _0x3a1afe > 0,
      reason: _0x253507 + "不足以放置 1 层"
    };
  }
  const _0x43e9f2 = _0x3a1afe < 1;
  const _0x2c8183 = _0x43e9f2 ? _0x564c8f : Math.min(_0x3a1afe, _0x564c8f);
  const _0x304709 = _0x3a1afe > _0x564c8f;
  const _0x4e94a2 = _0x5f1fcd.filter(_0x106f41 => _0x106f41.value === _0x564c8f).map(_0x5b7d1c => _0x5b7d1c.label).join("、");
  let _0x325e51 = _0x43e9f2 ? "自动计算 " + _0x2c8183 + " 层（受" + _0x4e94a2 + "限制）" : _0x304709 ? "输入 " + _0x3a1afe + " 层超过安全上限，已调整为 " + _0x2c8183 + " 层（受" + _0x4e94a2 + "限制）" : "按输入使用 " + _0x2c8183 + " 层";
  if (_0x149d23 > 0 && _0x342feb <= 0) {
    _0x325e51 += "；单重未填，托盘承重暂未参与";
  }
  return {
    layers: _0x2c8183,
    maxSafe: _0x564c8f,
    requested: _0x3a1afe,
    auto: _0x43e9f2,
    clamped: _0x304709,
    reason: _0x325e51
  };
}
function R(_0x270619, _0x20c652 = P()) {
  const _0x4aacbc = Math.max(0, Math.floor(Number(_0x270619.palletPerLayer) || 0));
  const _0x3da060 = bt(_0x270619.palletL, _0x270619.palletW, _0x270619.l, _0x270619.w, _0x4aacbc);
  if (!_0x3da060 || !(_0x3da060.n > 0)) {
    _0x270619.palletResolvedLayers = 0;
    _0x270619.perPallet = 0;
    _0x270619.palletLayerNote = "托盘或货物尺寸无法形成有效排布";
    return 0;
  }
  if (_0x3da060.clamped) {
    _0x270619.palletPerLayer = _0x3da060.n;
  }
  const _0x146869 = Math.max(0, Math.floor(Number(_0x270619.perPalletManual) || 0));
  if (_0x146869 > 0) {
    const _0x3bd875 = T({
      ..._0x270619,
      palletLayers: 0
    }, _0x3da060.n, _0x3da060, _0x20c652);
    if (!(_0x3bd875.layers > 0)) {
      _0x270619.palletResolvedLayers = 0;
      _0x270619.perPallet = 0;
      _0x270619.palletLayerNote = _0x3bd875.reason;
      return 0;
    }
    const _0x382664 = _0x3da060.n * _0x3bd875.layers;
    const _0x2d494e = Math.min(_0x146869, _0x382664);
    const _0x21c345 = Math.max(1, Math.ceil(_0x2d494e / _0x3da060.n));
    const _0x4a18f8 = _0x2d494e - (_0x21c345 - 1) * _0x3da060.n;
    if (_0x146869 > _0x382664) {
      _0x270619.perPalletManual = _0x382664;
      const _0x244b1b = (_0x3bd875.reason.match(/受(.+)限制/) || [])[1] || "安全条件";
      _0x270619.palletLayerNote = "输入每托 " + _0x146869 + " 个超过安全上限，已调整为 " + _0x382664 + " 个（" + _0x3bd875.layers + " 层，受" + _0x244b1b + "限制）";
    } else {
      _0x270619.palletLayerNote = "按输入每托 " + _0x2d494e + " 个，反算 " + _0x21c345 + " 层" + (_0x4a18f8 < _0x3da060.n ? "（末层 " + _0x4a18f8 + " 个）" : "");
    }
    _0x270619.palletLayers = _0x21c345;
    _0x270619.palletResolvedLayers = _0x21c345;
    _0x270619.perPallet = _0x2d494e;
    return _0x3da060.n;
  }
  const _0x520f4f = T(_0x270619, _0x3da060.n, _0x3da060, _0x20c652);
  if (_0x520f4f.clamped && _0x520f4f.layers > 0) {
    _0x270619.palletLayers = _0x520f4f.layers;
  }
  _0x270619.palletResolvedLayers = _0x520f4f.layers;
  _0x270619.perPallet = _0x3da060.n * _0x520f4f.layers;
  _0x270619.palletLayerNote = _0x520f4f.reason;
  if (_0x520f4f.layers > 0) {
    return _0x3da060.n;
  } else {
    return 0;
  }
}
function H(_0x2a32bf, _0x283bfc) {
  const _0x2f74d2 = _0x2a32bf.querySelector("[data-role=\"pallet-plan\"]");
  if (!_0x2f74d2) {
    return;
  }
  if (!_0x283bfc.isPallet) {
    _0x2f74d2.classList.add("hidden");
    _0x2f74d2.innerHTML = "";
    return;
  }
  _0x2f74d2.classList.remove("hidden");
  const _0x1a3dcd = R(_0x283bfc);
  const _0x16e90b = bt(_0x283bfc.palletL, _0x283bfc.palletW, _0x283bfc.l, _0x283bfc.w, _0x283bfc.palletPerLayer);
  const _0x1f6035 = _0x2a32bf.querySelector("[data-f=\"perPallet\"]");
  const _0x154a29 = _0x2a32bf.querySelector("[data-f=\"palletLayers\"]");
  if (_0x1f6035) {
    _0x1f6035.value = _0x283bfc.perPallet || "";
  }
  if (_0x154a29) {
    _0x154a29.value = _0x283bfc.palletLayers > 0 ? _0x283bfc.palletLayers : "";
  }
  if (!_0x16e90b || _0x1a3dcd === 0) {
    _0x2f74d2.innerHTML = "<div class=\"text-[11px] text-rose-500 italic px-2 py-1\">打托方案：" + Ee(_0x283bfc.palletLayerNote || "无法摆放") + "</div>";
    return;
  }
  const _0x17081a = (_0x283bfc.palletLayerNote || "").includes("已调整") ? "text-amber-600" : "text-emerald-600";
  _0x2f74d2.innerHTML = "\n    <div class=\"text-[11px] " + _0x17081a + " mb-1\">" + Ee(_0x283bfc.palletLayerNote || "") + "</div>\n    <div class=\"text-[11px] text-slate-600 mb-1\"><b>打托方案（俯视图）</b> · " + vt(_0x283bfc) + "</div>\n    <div class=\"rounded bg-white border border-amber-200 p-2\">" + Lt(_0x16e90b, +_0x283bfc.palletL, +_0x283bfc.palletW, {
    size: 220
  }) + "</div>\n    <div class=\"flex items-center gap-3 text-[10px] text-slate-500 mt-1\">\n      <span class=\"inline-flex items-center gap-1\"><span class=\"inline-block w-3 h-3 rounded\" style=\"background:#fef3c7;border:1px solid #d97706\"></span>朝向A（" + _0x16e90b.oA[0] + "×" + _0x16e90b.oA[1] + "）</span>\n      " + (_0x16e90b.rB > 0 ? "<span class=\"inline-flex items-center gap-1\"><span class=\"inline-block w-3 h-3 rounded\" style=\"background:#dbeafe;border:1px solid #2563eb\"></span>朝向B（" + _0x16e90b.oB[0] + "×" + _0x16e90b.oB[1] + "）</span>" : "") + "\n    </div>";
}
function N(_0x45e9c4) {
  return Math.max(0, Math.round(Number(_0x45e9c4) || 0));
}
function C(_0x4020e0) {
  return Math.max(0, Math.floor(Number(_0x4020e0) || 0));
}
function A(_0x4ae1bf) {
  return Math.max(0, Math.round((Number(_0x4ae1bf) || 0) * 1000));
}
function F(_0xacb568) {
  return (+_0xacb568 || 0) / 1000;
}
function O(_0x5b8db5, _0x3ea55d = 0) {
  return F(_0x5b8db5).toFixed(_0x3ea55d);
}
W.addEventListener("input", _0x226aa8 => {
  const _0x3dd738 = _0x226aa8.target.closest(".good-card");
  if (!_0x3dd738) {
    return;
  }
  const _0x4d8e83 = d.find(_0x2c8fc2 => _0x2c8fc2.id == _0x3dd738.dataset.id);
  if (!_0x4d8e83) {
    return;
  }
  const _0x56d55e = _0x226aa8.target.dataset.f;
  if (_0x56d55e) {
    if (_0x226aa8.target.type === "checkbox") {
      _0x4d8e83[_0x56d55e] = _0x226aa8.target.checked;
      if (_0x56d55e === "doNotRoll" && _0x4d8e83.doNotRoll) {
        _0x4d8e83.allowRotate = false;
        _0x4d8e83.orientation = "auto";
      }
      if (_0x56d55e === "thisWayUp" && !_0x4d8e83.thisWayUp) {
        _0x4d8e83.doNotRoll = false;
        _0x4d8e83.noSideLay = false;
        _0x4d8e83.noStand = false;
      }
      if (_0x56d55e === "thisWayUp" && _0x4d8e83.thisWayUp) {
        _0x4d8e83.noSideLay = true;
        _0x4d8e83.noStand = true;
      }
      if ((_0x56d55e === "noSideLay" || _0x56d55e === "noStand") && _0x4d8e83.noSideLay && _0x4d8e83.noStand) {
        _0x4d8e83.thisWayUp = true;
      }
      if (_0x56d55e === "allowRotate" && _0x4d8e83.allowRotate) {
        _0x4d8e83.doNotRoll = false;
      }
      if (_0x56d55e === "doNotRoll" && _0x4d8e83.doNotRoll) {
        _0x4d8e83.sideTopOnly = false;
      }
      if (_0x56d55e === "noSideLay" && _0x4d8e83.noSideLay) {
        _0x4d8e83.sideTopOnly = false;
      }
      if (_0x56d55e === "sideTopOnly" && _0x4d8e83.sideTopOnly && !_0x4d8e83.thisWayUp) {
        _0x4d8e83.noSideLay = false;
      }
      if (["thisWayUp", "doNotStack", "doNotRoll", "allowRotate", "noSideLay", "noStand", "sideTopOnly"].includes(_0x56d55e)) {
        S(_0x4d8e83);
        B();
        St();
        return;
      }
      if (_0x56d55e === "isPallet") {
        _0x3dd738.classList.toggle("pallet-on", _0x226aa8.target.checked);
        R(_0x4d8e83);
        H(_0x3dd738, _0x4d8e83);
      }
    } else if (_0x226aa8.target.type === "number") {
      const _0x1658ab = parseFloat(_0x226aa8.target.value) || 0;
      _0x4d8e83[_0x56d55e] = function (_0xf1baff, _0x10608d) {
        const _0x10bda1 = Number(_0x10608d);
        if (b.has(_0xf1baff) && Number.isFinite(_0x10bda1)) {
          return Math.max(0, Math.round(_0x10bda1 * (L === "cm" ? 10 : 1)));
        } else if (Number.isFinite(_0x10bda1)) {
          return _0x10bda1;
        } else {
          return 0;
        }
      }(_0x56d55e, _0x1658ab);
      if (_0x56d55e === "perPallet") {
        _0x4d8e83.perPalletManual = Math.max(0, Math.floor(_0x1658ab));
      } else if (_0x56d55e === "palletPerLayer" || _0x56d55e === "palletLayers") {
        _0x4d8e83.perPalletManual = 0;
      }
    } else {
      _0x4d8e83[_0x56d55e] = _0x226aa8.target.value;
    }
    if (["l", "w", "h", "weight", "palletL", "palletW", "palletPerLayer", "palletLayers", "perPallet", "palletMaxLoad", "palletWeight", "palletH"].includes(_0x56d55e)) {
      (function (_0x91187, _0x5b5c3f) {
        Wt = {
          card: _0x91187,
          g: _0x5b5c3f
        };
        clearTimeout(kt);
        kt = setTimeout(() => {
          const {
            card: _0x1b8944,
            g: _0x52f221
          } = Wt;
          H(_0x1b8944, _0x52f221);
          (function (_0x1f6ecb, _0x5ba54c) {
            const _0x19284a = _0x1f6ecb.querySelector("[data-role=\"orientation-wrap\"]");
            if (_0x19284a) {
              _0x19284a.outerHTML = E(_0x5ba54c);
            }
          })(_0x1b8944, _0x52f221);
          Mt();
        }, 500);
      })(_0x3dd738, _0x4d8e83);
    } else {
      St();
    }
  }
});
W.addEventListener("click", _0x845956 => {
  if (_0x845956.target.dataset.act === "del") {
    const _0x35227a = _0x845956.target.closest(".good-card");
    d = d.filter(_0x22b499 => _0x22b499.id != _0x35227a.dataset.id);
    B();
  }
});
const z = 0.01;
const D = 12000;
let _ = Infinity;
function j() {
  if (Date.now() > _) {
    const _0x1f4b14 = new Error("计算达到时间预算，请减少货物数量或改用托盘模式");
    _0x1f4b14.code = "PACKING_TIMEOUT";
    throw _0x1f4b14;
  }
}
function q(_0x1d9687, _0x3af473, _0x5e5713) {
  if (Math.min(_0x1d9687.z + _0x1d9687.H, _0x3af473.z + _0x3af473.H) - Math.max(_0x1d9687.z, _0x3af473.z) <= z) {
    return !1;
  }
  const _0x4457c4 = Math.max(_0x1d9687.x, _0x3af473.x) - Math.min(_0x1d9687.x + _0x1d9687.L, _0x3af473.x + _0x3af473.L);
  const _0x4925f8 = Math.max(_0x1d9687.y, _0x3af473.y) - Math.min(_0x1d9687.y + _0x1d9687.W, _0x3af473.y + _0x3af473.W);
  return _0x4457c4 < _0x5e5713 - z && _0x4925f8 < _0x5e5713 - z;
}
function U(_0x111261, _0x1bdeb0, _0x37dd3a) {
  return _0x111261.hash.query({
    x: _0x1bdeb0.x - _0x37dd3a,
    y: _0x1bdeb0.y - _0x37dd3a,
    z: _0x1bdeb0.z,
    L: _0x1bdeb0.L + _0x37dd3a * 2,
    W: _0x1bdeb0.W + _0x37dd3a * 2,
    H: _0x1bdeb0.H
  });
}
function G(_0x2317d6, _0x232280) {
  if (_0x232280.z <= z) {
    return {
      ratio: 1,
      centerSupported: !0,
      supporters: [],
      depth: 1
    };
  }
  const _0x895638 = [];
  let _0x5427c8 = 0;
  let _0x341be4 = !1;
  let _0x484d8f = 1;
  const _0x4171c1 = _0x232280.x + _0x232280.L / 2;
  const _0x36f6ff = _0x232280.y + _0x232280.W / 2;
  for (const _0x1699d8 of _0x2317d6.hash.query({
    x: _0x232280.x,
    y: _0x232280.y,
    z: _0x232280.z - z,
    L: _0x232280.L,
    W: _0x232280.W,
    H: z * 2
  })) {
    if (Math.abs(_0x1699d8.z + _0x1699d8.H - _0x232280.z) > z) {
      continue;
    }
    const _0x3f0a01 = oe(_0x232280, _0x1699d8);
    if (_0x3f0a01 > 0) {
      _0x895638.push({
        box: _0x1699d8,
        area: _0x3f0a01
      });
      _0x5427c8 += _0x3f0a01;
      _0x484d8f = Math.max(_0x484d8f, (_0x1699d8.stackDepth || 1) + 1);
      if (_0x4171c1 >= _0x1699d8.x - z && _0x4171c1 <= _0x1699d8.x + _0x1699d8.L + z && _0x36f6ff >= _0x1699d8.y - z && _0x36f6ff <= _0x1699d8.y + _0x1699d8.W + z) {
        _0x341be4 = true;
      }
    }
  }
  return {
    ratio: Math.min(1, _0x5427c8 / (_0x232280.L * _0x232280.W)),
    centerSupported: _0x341be4,
    supporters: _0x895638,
    depth: _0x484d8f
  };
}
function V(_0x3d0c90, _0x191bc3, _0x1d8fb3 = !1, _0x2d7ed2 = !1) {
  return _0x3d0c90.ratio + 0.000001 >= 0.8 && _0x3d0c90.centerSupported && _0x3d0c90.supporters.every(_0x35cfec => !1 !== _0x35cfec.box.stackable) && (!_0x1d8fb3 || _0x3d0c90.supporters.every(_0x2ece82 => _0x2ece82.box.refId === _0x191bc3.refId)) && (!_0x2d7ed2 || _0x191bc3.isPallet || _0x3d0c90.supporters.every(_0x435bf9 => !_0x435bf9.box.isPallet)) && (!(_0x191bc3.maxLayers > 0) || _0x3d0c90.depth <= _0x191bc3.maxLayers);
}
function Y(_0x51a855, _0x5b3831, _0x207e9d, _0x39f05b = !1, _0x4f6fff = !1) {
  if (!V(_0x207e9d, _0x5b3831, _0x39f05b, _0x4f6fff)) {
    return null;
  }
  const _0x16e6b9 = new Map();
  if (!(_0x5b3831.weight > 0) || !_0x207e9d.supporters.length) {
    return _0x16e6b9;
  }
  const _0x57b9c5 = _0x207e9d.supporters.reduce((_0x221f8a, _0x59e7eb) => _0x221f8a + _0x59e7eb.area, 0);
  for (const _0x58aee9 of _0x207e9d.supporters) {
    _0x16e6b9.set(_0x58aee9.box, (_0x16e6b9.get(_0x58aee9.box) || 0) + _0x5b3831.weight * _0x58aee9.area / _0x57b9c5);
  }
  const _0x15c94a = new Set();
  const _0x486048 = _0x207e9d.supporters.map(_0x587f97 => _0x587f97.box);
  while (_0x486048.length) {
    const _0x2a8e8f = _0x486048.pop();
    if (!_0x15c94a.has(_0x2a8e8f)) {
      _0x15c94a.add(_0x2a8e8f);
      for (const _0x2ad14b of _0x51a855.supportLinks.get(_0x2a8e8f) || []) {
        _0x486048.push(_0x2ad14b.box);
      }
    }
  }
  const _0x5c9445 = [..._0x15c94a].sort((_0x5de26d, _0x258c12) => _0x258c12.z - _0x5de26d.z);
  for (const _0x1c2b80 of _0x5c9445) {
    const _0x574d02 = _0x16e6b9.get(_0x1c2b80) || 0;
    if (!1 === _0x1c2b80.stackable) {
      return null;
    }
    if (_0x1c2b80.maxTopWeight > 0 && (_0x1c2b80.loadAbove || 0) + _0x574d02 > _0x1c2b80.maxTopWeight + 0.000001) {
      return null;
    }
    const _0x4f0a84 = _0x51a855.supportLinks.get(_0x1c2b80) || [];
    const _0x51a607 = _0x4f0a84.reduce((_0x3730ab, _0x36c9f1) => _0x3730ab + _0x36c9f1.area, 0);
    for (const _0x187d60 of _0x4f0a84) {
      _0x16e6b9.set(_0x187d60.box, (_0x16e6b9.get(_0x187d60.box) || 0) + _0x574d02 * _0x187d60.area / _0x51a607);
    }
  }
  return _0x16e6b9;
}
function X(_0x3f274b, _0x3e6262, _0x557c82, _0x48ae51) {
  for (const [_0x1d326d, _0x178c6b] of _0x48ae51) {
    _0x1d326d.loadAbove = (_0x1d326d.loadAbove || 0) + _0x178c6b;
  }
  _0x3e6262.loadAbove = 0;
  _0x3e6262.stackDepth = _0x557c82.depth;
  _0x3f274b.supportLinks.set(_0x3e6262, _0x557c82.supporters);
}
function J(_0x327506, _0x273e4c, _0x855c90) {
  if (Math.abs(_0x273e4c - _0x855c90) > z) {
    return [[_0x327506, _0x855c90, _0x273e4c], [_0x855c90, _0x327506, _0x273e4c]];
  } else {
    return [];
  }
}
function Q(_0x24b4b1) {
  if (_0x24b4b1 && _0x24b4b1.sideTopDims && _0x24b4b1.sideTopDims.length) {
    _0x24b4b1.sideTop = _0x24b4b1.sideTopDims.some(_0x12b3c1 => Math.abs(_0x12b3c1[0] - _0x24b4b1.L) <= z && Math.abs(_0x12b3c1[1] - _0x24b4b1.W) <= z && Math.abs(_0x12b3c1[2] - _0x24b4b1.H) <= z);
    _0x24b4b1.stackable = _0x24b4b1.baseStackable !== false && !_0x24b4b1.sideTop;
  }
  return _0x24b4b1;
}
function K(_0xe00141, _0x4c381a, _0x491d60) {
  const _0x4d8cb5 = [];
  const _0x54a936 = !!_0x4c381a.sameSkuStackOnly;
  const _0x52e49f = !!_0x4c381a.noLooseOnPallet;
  const _0x53a99b = {
    items: [],
    hash: new ae(500),
    supportLinks: new Map()
  };
  const _0xfe6636 = _0xe00141.items.map((_0x26d581, _0x546efb) => ({
    item: Q({
      ..._0x26d581,
      loadAbove: 0
    }),
    index: _0x546efb
  })).sort((_0x1c5614, _0x78c399) => _0x1c5614.item.z - _0x78c399.item.z);
  const _0x5a473e = new Array(_0xfe6636.length);
  let _0x1af318 = 0;
  let _0x31a603 = 0;
  for (const {
    item: _0x1f3271,
    index: _0x182eda
  } of _0xfe6636) {
    if (!(_0x182eda & 255)) {
      j();
    }
    const _0x10d903 = _0x43d7cc => {
      _0x4d8cb5.push("货物「" + _0x1f3271.name + "」：" + _0x43d7cc);
    };
    if (![_0x1f3271.x, _0x1f3271.y, _0x1f3271.z, _0x1f3271.L, _0x1f3271.W, _0x1f3271.H, _0x1f3271.weight].every(Number.isFinite) || _0x1f3271.L <= 0 || _0x1f3271.W <= 0 || _0x1f3271.H <= 0 || _0x1f3271.weight < 0) {
      _0x10d903("尺寸、位置或重量无效");
      break;
    }
    if (_0x1f3271.x < _0x491d60 - z || _0x1f3271.y < _0x491d60 - z || _0x1f3271.z < -z || _0x1f3271.x + _0x1f3271.L > _0x4c381a.l - _0x491d60 + z || _0x1f3271.y + _0x1f3271.W > _0x4c381a.w - _0x491d60 + z || _0x1f3271.z + _0x1f3271.H > _0x4c381a.h + z) {
      _0x10d903("超出柜内空间或墙边间隙");
      break;
    }
    if (_0x1f3271.W > (_0x4c381a.doorW || _0x4c381a.w) + z || _0x1f3271.H > (_0x4c381a.doorH || _0x4c381a.h) + z) {
      _0x10d903("当前朝向无法通过柜门");
      break;
    }
    if (_0x1f3271.allowedOrientations && !_0x1f3271.allowedOrientations.some(_0x525e58 => Math.abs(_0x525e58[0] - _0x1f3271.L) <= z && Math.abs(_0x525e58[1] - _0x1f3271.W) <= z && Math.abs(_0x525e58[2] - _0x1f3271.H) <= z)) {
      _0x10d903("不符合允许朝向或进叉方向");
      break;
    }
    if (U(_0x53a99b, _0x1f3271, _0x491d60).some(_0x54b0f7 => q(_0x1f3271, _0x54b0f7, _0x491d60))) {
      _0x10d903("与其他货物重叠或水平间隙不足");
      break;
    }
    const _0x4f8e6f = G(_0x53a99b, _0x1f3271);
    if (!V(_0x4f8e6f, _0x1f3271, _0x54a936, _0x52e49f)) {
      _0x10d903("支撑不足、违反禁止堆叠或堆码层数限制");
      break;
    }
    const _0x4536a9 = Y(_0x53a99b, _0x1f3271, _0x4f8e6f, _0x54a936, _0x52e49f);
    if (!_0x4536a9) {
      _0x10d903("累计上层承重超过限制");
      break;
    }
    X(_0x53a99b, _0x1f3271, _0x4f8e6f, _0x4536a9);
    _0x53a99b.items.push(_0x1f3271);
    _0x53a99b.hash.insert(_0x1f3271);
    _0x5a473e[_0x182eda] = _0x1f3271;
    _0x1af318 += _0x1f3271.weight;
    _0x31a603 += _0x1f3271.L * _0x1f3271.W * _0x1f3271.H;
  }
  if (_0x1af318 > _0x4c381a.maxLoad + 0.000001) {
    _0x4d8cb5.push("本柜总重量超过限重");
  }
  return {
    ok: _0x4d8cb5.length === 0,
    errors: _0x4d8cb5,
    items: _0x5a473e,
    usedWeight: _0x1af318,
    usedVol: _0x31a603
  };
}
function Z(_0x529df7) {
  if (!Array.isArray(_0x529df7) || _0x529df7.length > 200) {
    throw new Error("每次最多计算 200 种货物，请分批计算");
  }
  for (const _0x44f210 of _0x529df7) {
    const _0xeccb92 = ["l", "w", "h", "weight", "qty", "maxTopWeight", "maxLayers"];
    if (_0x44f210.isPallet) {
      _0xeccb92.push("palletL", "palletW", "palletH", "palletWeight", "palletMaxLoad", "palletPerLayer", "palletLayers", "perPalletManual");
    }
    if (_0xeccb92.some(_0x1caa9a => _0x44f210[_0x1caa9a] !== undefined && _0x44f210[_0x1caa9a] !== "" && (!Number.isFinite(Number(_0x44f210[_0x1caa9a])) || Number(_0x44f210[_0x1caa9a]) < 0))) {
      throw new Error("货物「" + _0x44f210.name + "」含无效或负数输入");
    }
    if (_0x44f210.qty !== "" && _0x44f210.qty !== undefined && !Number.isSafeInteger(Number(_0x44f210.qty))) {
      throw new Error("货物数量必须为非负整数");
    }
    if (!_0x44f210.isPallet && Number(_0x44f210.qty) > D) {
      throw new Error("单次最多计算 " + D + " 件，请改用托盘或分批计算");
    }
  }
}
function ee(_0x20099d, _0x3aceb1, _0x2fdad4) {
  if (!(_0x3aceb1 > 0)) {
    return 0;
  }
  if (!(_0x2fdad4 > 0)) {
    return Math.floor(_0x20099d / _0x3aceb1);
  }
  const _0x16eb28 = (_0x20099d - _0x2fdad4 * 2 - _0x3aceb1) / (_0x3aceb1 + _0x2fdad4);
  if (_0x16eb28 < 0) {
    return 0;
  } else {
    return Math.floor(_0x16eb28) + 1;
  }
}
function te(_0x1acc6b) {
  const _0x3ae494 = _0x1acc6b.allowSideTop !== undefined ? !!_0x1acc6b.allowSideTop : !_0x1acc6b.doNotRoll && !!_0x1acc6b.sideTopOnly;
  if (_0x1acc6b.lockedOrientation) {
    const _0x2a0951 = [_0x1acc6b.lockedOrientation.slice()];
    if (_0x3ae494) {
      _0x2a0951.push([_0x1acc6b.L, _0x1acc6b.H, _0x1acc6b.W]);
      if (_0x1acc6b.allowRotate) {
        _0x2a0951.push([_0x1acc6b.H, _0x1acc6b.L, _0x1acc6b.W]);
      }
    }
    const _0x54c648 = new Set();
    return _0x2a0951.filter(_0x4dbdfd => {
      const _0x59df7f = _0x4dbdfd.join("|");
      return !_0x54c648.has(_0x59df7f) && (_0x54c648.add(_0x59df7f), !0);
    });
  }
  const _0x278ed2 = _0x1acc6b.L;
  const _0x4affb8 = _0x1acc6b.W;
  const _0x22833f = _0x1acc6b.H;
  if (_0x1acc6b.faceLock === "long" || _0x1acc6b.faceLock === "short") {
    const _0x5b4b48 = Math.min(_0x278ed2, _0x4affb8);
    const _0x569dad = Math.max(_0x278ed2, _0x4affb8);
    if (_0x1acc6b.faceLock === "long") {
      return [[_0x5b4b48, _0x569dad, _0x22833f]];
    } else {
      return [[_0x569dad, _0x5b4b48, _0x22833f]];
    }
  }
  let _0x445554;
  let _0x1c8028;
  if (_0x1acc6b.allowSideW !== undefined || _0x1acc6b.allowStandL !== undefined) {
    _0x445554 = !!_0x1acc6b.allowSideW;
    _0x1c8028 = !!_0x1acc6b.allowStandL;
  } else if (_0x1acc6b.thisWayUp !== undefined || _0x1acc6b.noSideLay !== undefined || _0x1acc6b.noStand !== undefined || _0x1acc6b.doNotRoll !== undefined) {
    _0x445554 = !_0x1acc6b.doNotRoll && !_0x1acc6b.thisWayUp && !_0x1acc6b.noSideLay && !_0x3ae494;
    _0x1c8028 = !_0x1acc6b.doNotRoll && !_0x1acc6b.thisWayUp && !_0x1acc6b.noStand;
  } else {
    _0x445554 = _0x1c8028 = !!_0x1acc6b.allowSide;
  }
  const _0xa4e5b3 = [[_0x278ed2, _0x4affb8, _0x22833f]];
  if (_0x1acc6b.allowRotate) {
    _0xa4e5b3.push([_0x4affb8, _0x278ed2, _0x22833f]);
  }
  if (_0x445554) {
    _0xa4e5b3.push([_0x278ed2, _0x22833f, _0x4affb8]);
    if (_0x1acc6b.allowRotate) {
      _0xa4e5b3.push([_0x22833f, _0x278ed2, _0x4affb8]);
    }
  }
  if (_0x1c8028) {
    _0xa4e5b3.push([_0x22833f, _0x4affb8, _0x278ed2]);
    if (_0x1acc6b.allowRotate) {
      _0xa4e5b3.push([_0x4affb8, _0x22833f, _0x278ed2]);
    }
  }
  if (_0x3ae494) {
    _0xa4e5b3.push([_0x278ed2, _0x22833f, _0x4affb8]);
    if (_0x1acc6b.allowRotate) {
      _0xa4e5b3.push([_0x22833f, _0x278ed2, _0x4affb8]);
    }
  }
  const _0x5123ca = new Set();
  return _0xa4e5b3.filter(_0x1f0af6 => {
    const _0x5dcd7f = _0x1f0af6.join("|");
    return !_0x5123ca.has(_0x5dcd7f) && (_0x5123ca.add(_0x5dcd7f), !0);
  });
}
function ne(_0x173dc3, _0x1244c7, _0x2d27fc) {
  if (!_0x173dc3 || _0x173dc3.isPallet) {
    return null;
  }
  const _0x5f2cbb = function (_0x46e176) {
    const _0x57cd70 = _0x46e176 && _0x46e176.orientation;
    if (!_0x57cd70 || _0x57cd70 === "auto") {
      return null;
    }
    if (!/^[LWH]{3}$/.test(_0x57cd70) || new Set(_0x57cd70).size !== 3) {
      return null;
    }
    const _0x14cf0e = N(_0x46e176.l);
    const _0xd0e405 = N(_0x46e176.w);
    const _0x2835e9 = N(_0x46e176.h);
    if (!(_0x14cf0e > 0) || !(_0xd0e405 > 0) || !(_0x2835e9 > 0)) {
      return null;
    }
    const _0x3fc3ad = {
      L: _0x14cf0e,
      W: _0xd0e405,
      H: _0x2835e9
    };
    return [_0x3fc3ad[_0x57cd70[0]], _0x3fc3ad[_0x57cd70[1]], _0x3fc3ad[_0x57cd70[2]]];
  }(_0x173dc3);
  if (_0x5f2cbb) {
    const _0x4fb4b4 = +_0x1244c7.doorW || +_0x1244c7.w;
    const _0x5e8282 = +_0x1244c7.doorH || +_0x1244c7.h;
    if (_0x5f2cbb[1] > _0x4fb4b4 + 0.01 || _0x5f2cbb[2] > _0x5e8282 + 0.01) {
      throw new Error("货物「" + _0x173dc3.name + "」的指定朝向（" + _0x5f2cbb.join("×") + "mm）无法通过柜门（" + Math.round(_0x4fb4b4) + "×" + Math.round(_0x5e8282) + "mm），请更换朝向或改回自动");
    }
    return _0x5f2cbb;
  }
  if (_0x1244c7.uniformOrientation) {
    return function (_0x50f9ed, _0x347f0f, _0x3cb172) {
      const _0x24defc = +_0x347f0f.doorW || +_0x347f0f.w;
      const _0x39ba21 = +_0x347f0f.doorH || +_0x347f0f.h;
      const _0x33c366 = te({
        L: N(_0x50f9ed.l),
        W: N(_0x50f9ed.w),
        H: N(_0x50f9ed.h),
        allowRotate: !!_0x50f9ed.allowRotate,
        allowSide: !!_0x50f9ed.allowSide,
        allowSideW: _0x50f9ed.allowSideW,
        allowStandL: _0x50f9ed.allowStandL,
        thisWayUp: _0x50f9ed.thisWayUp,
        noSideLay: _0x50f9ed.noSideLay,
        noStand: _0x50f9ed.noStand,
        doNotRoll: _0x50f9ed.doNotRoll
      }).filter(_0x5d4543 => _0x5d4543[1] <= _0x24defc + 0.01 && _0x5d4543[2] <= _0x39ba21 + 0.01);
      if (!_0x33c366.length) {
        return null;
      }
      const _0x26552e = Math.max(0, +_0x3cb172 || 0);
      const _0x4c47f1 = +_0x50f9ed.maxLayers || 0;
      const _0x910ce4 = +_0x50f9ed.maxTopWeight || 0;
      const _0x3b4ada = +_0x50f9ed.weight || 0;
      const _0x1c911a = _0x50f9ed.stackable !== false;
      const _0xb66574 = _0x5b82da => {
        let _0x3308d6 = ee(+_0x347f0f.h, _0x5b82da, 0);
        if (_0x4c47f1 > 0) {
          _0x3308d6 = Math.min(_0x3308d6, _0x4c47f1);
        }
        if (!_0x1c911a) {
          _0x3308d6 = Math.min(_0x3308d6, 1);
        }
        if (_0x910ce4 > 0 && _0x3b4ada > 0) {
          _0x3308d6 = Math.min(_0x3308d6, 1 + Math.floor(_0x910ce4 / _0x3b4ada));
        }
        return _0x3308d6;
      };
      let _0xa2265f = _0x33c366[0];
      let _0x2ca888 = -1;
      for (const _0x423dee of _0x33c366) {
        const _0x312acc = ee(+_0x347f0f.l, _0x423dee[0], _0x26552e) * ee(+_0x347f0f.w, _0x423dee[1], _0x26552e) * _0xb66574(_0x423dee[2]);
        if (_0x312acc > _0x2ca888) {
          _0x2ca888 = _0x312acc;
          _0xa2265f = _0x423dee;
        }
      }
      if (_0x2ca888 > 0) {
        return _0xa2265f;
      } else {
        return null;
      }
    }(_0x173dc3, _0x1244c7, _0x2d27fc);
  } else {
    return null;
  }
}
class ae {
  constructor(_0x4ab952) {
    this.cell = _0x4ab952;
    this.map = new Map();
  }
  static _tag = 0;
  _k(_0x122627, _0x32bb23, _0x3b8fc9) {
    return _0x122627 + "," + _0x32bb23 + "," + _0x3b8fc9;
  }
  insert(_0x3368f0) {
    const _0x575a33 = this.cell;
    const _0x329902 = Math.floor(_0x3368f0.x / _0x575a33);
    const _0x402327 = Math.floor((_0x3368f0.x + _0x3368f0.L) / _0x575a33);
    const _0x3318e4 = Math.floor(_0x3368f0.y / _0x575a33);
    const _0x162e46 = Math.floor((_0x3368f0.y + _0x3368f0.W) / _0x575a33);
    const _0x5b0e5b = Math.floor(_0x3368f0.z / _0x575a33);
    const _0xc9c8a5 = Math.floor((_0x3368f0.z + _0x3368f0.H) / _0x575a33);
    for (let _0x2689d6 = _0x329902; _0x2689d6 <= _0x402327; _0x2689d6++) {
      for (let _0x67ea2a = _0x3318e4; _0x67ea2a <= _0x162e46; _0x67ea2a++) {
        for (let _0x58dd70 = _0x5b0e5b; _0x58dd70 <= _0xc9c8a5; _0x58dd70++) {
          const _0x12d137 = this._k(_0x2689d6, _0x67ea2a, _0x58dd70);
          if (!this.map.has(_0x12d137)) {
            this.map.set(_0x12d137, []);
          }
          this.map.get(_0x12d137).push(_0x3368f0);
        }
      }
    }
  }
  query(_0x116ce7) {
    const _0x53ccc5 = this.cell;
    const _0x31acd3 = ++ae._tag;
    const _0x189e5d = [];
    const _0x23a55e = Math.floor(_0x116ce7.x / _0x53ccc5);
    const _0xb285bd = Math.floor((_0x116ce7.x + _0x116ce7.L) / _0x53ccc5);
    const _0x183163 = Math.floor(_0x116ce7.y / _0x53ccc5);
    const _0x3e4e5f = Math.floor((_0x116ce7.y + _0x116ce7.W) / _0x53ccc5);
    const _0x11f1be = Math.floor(_0x116ce7.z / _0x53ccc5);
    const _0x5790fd = Math.floor((_0x116ce7.z + _0x116ce7.H) / _0x53ccc5);
    for (let _0x34650e = _0x23a55e; _0x34650e <= _0xb285bd; _0x34650e++) {
      for (let _0x37f5db = _0x183163; _0x37f5db <= _0x3e4e5f; _0x37f5db++) {
        for (let _0x2d6c59 = _0x11f1be; _0x2d6c59 <= _0x5790fd; _0x2d6c59++) {
          const _0x1b63de = this.map.get(this._k(_0x34650e, _0x37f5db, _0x2d6c59));
          if (_0x1b63de) {
            for (const _0x45fa35 of _0x1b63de) {
              if (_0x45fa35._tag !== _0x31acd3) {
                _0x45fa35._tag = _0x31acd3;
                _0x189e5d.push(_0x45fa35);
              }
            }
          }
        }
      }
    }
    return _0x189e5d;
  }
}
function oe(_0x3959d1, _0x434b9b) {
  return Math.max(0, Math.min(_0x3959d1.x + _0x3959d1.L, _0x434b9b.x + _0x434b9b.L) - Math.max(_0x3959d1.x, _0x434b9b.x)) * Math.max(0, Math.min(_0x3959d1.y + _0x3959d1.W, _0x434b9b.y + _0x434b9b.W) - Math.max(_0x3959d1.y, _0x434b9b.y));
}
function le(_0x5d36b9, _0x4e4a0d, _0x5ceec6 = 0) {
  let _0x1cf48f = 0;
  let _0x2257c7 = 0;
  let _0x1b0c3f = 0;
  let _0x3bdf01 = 0;
  let _0x2924af = 0;
  let _0x4001d8 = 0;
  let _0x22a5fa = 0;
  let _0x939694 = 0;
  for (const _0x4ba223 of _0x5d36b9.items) {
    const _0x7f2503 = +_0x4ba223.weight || 0;
    if (!(_0x7f2503 > 0)) {
      continue;
    }
    const _0x118e7e = _0x4ba223.x + _0x5ceec6;
    _0x1cf48f += _0x7f2503;
    _0x2257c7 += _0x7f2503 * (_0x118e7e + _0x4ba223.L / 2);
    _0x1b0c3f += _0x7f2503 * (_0x4ba223.y + _0x4ba223.W / 2);
    _0x3bdf01 += _0x7f2503 * (_0x4ba223.z + _0x4ba223.H / 2);
    const _0x55331e = Math.max(0, Math.min(_0x118e7e + _0x4ba223.L, _0x4e4a0d.l / 2) - Math.max(_0x118e7e, 0)) / _0x4ba223.L;
    const _0x424a48 = Math.max(0, Math.min(_0x4ba223.y + _0x4ba223.W, _0x4e4a0d.w / 2) - Math.max(_0x4ba223.y, 0)) / _0x4ba223.W;
    _0x2924af += _0x7f2503 * _0x55331e;
    _0x4001d8 += _0x7f2503 * (1 - _0x55331e);
    _0x22a5fa += _0x7f2503 * _0x424a48;
    _0x939694 += _0x7f2503 * (1 - _0x424a48);
  }
  if (_0x1cf48f) {
    return {
      lengthRatio: Math.max(_0x2924af, _0x4001d8) / _0x1cf48f,
      widthRatio: Math.max(_0x22a5fa, _0x939694) / _0x1cf48f,
      innerWeight: _0x2924af,
      doorWeight: _0x4001d8,
      leftWeight: _0x22a5fa,
      rightWeight: _0x939694,
      cg: {
        x: _0x2257c7 / _0x1cf48f,
        y: _0x1b0c3f / _0x1cf48f,
        z: _0x3bdf01 / _0x1cf48f
      }
    };
  } else {
    return null;
  }
}
function se(_0x3fc743, _0x221cfc, _0x312fcb, _0x15e35b, _0x596ac3, _0x3dcf24 = !1) {
  if (_0x3dcf24 && _0x221cfc.balanceLength && !_0x221cfc.zonePacking && _0x3fc743.items.length && _0x3fc743.items.every(_0x3ef37f => _0x3ef37f.weight > 0)) {
    let _0x37e694 = Math.ceil(_0x312fcb - Math.min(..._0x3fc743.items.map(_0x1f8d11 => _0x1f8d11.x)));
    let _0x20f685 = Math.floor(_0x221cfc.l - _0x312fcb - Math.max(..._0x3fc743.items.map(_0x65e4fb => _0x65e4fb.x + _0x65e4fb.L)));
    let _0x1c14b3 = 0;
    let _0x2e2791 = le(_0x3fc743, _0x221cfc).lengthRatio;
    while (_0x37e694 <= _0x20f685) {
      const _0x224608 = Math.floor((_0x37e694 + _0x20f685) / 2);
      const _0x4d16b4 = le(_0x3fc743, _0x221cfc, _0x224608);
      if (_0x4d16b4.lengthRatio < _0x2e2791) {
        _0x2e2791 = _0x4d16b4.lengthRatio;
        _0x1c14b3 = _0x224608;
      }
      if (_0x4d16b4.innerWeight === _0x4d16b4.doorWeight) {
        break;
      }
      if (_0x4d16b4.innerWeight > _0x4d16b4.doorWeight) {
        _0x37e694 = _0x224608 + 1;
      } else {
        _0x20f685 = _0x224608 - 1;
      }
    }
    if (_0x1c14b3) {
      for (const _0x58928b of _0x3fc743.items) {
        _0x58928b.x += _0x1c14b3;
      }
    }
  }
  const _0x59657b = K(_0x3fc743, _0x221cfc, _0x312fcb);
  if (!_0x59657b.ok) {
    throw function (_0x903a0) {
      const _0x2048ab = new Error(_0x903a0.slice(0, 3).join("；"));
      _0x2048ab.code = "INVALID_PACKING_LAYOUT";
      return _0x2048ab;
    }(_0x59657b.errors);
  }
  _0x3fc743.items = _0x59657b.items;
  _0x3fc743.usedWeight = _0x59657b.usedWeight;
  _0x3fc743.usedVol = _0x59657b.usedVol;
  for (const _0x486409 of _0x3fc743.items) {
    delete _0x486409._tag;
  }
  if (_0x3fc743.items.some(_0x1d2142 => !(_0x1d2142.weight > 0))) {
    _0x3fc743.warnings.push("部分货物未填写单重，重量与累计承重校验不完整，请装柜前补齐实测重量");
  }
  _0x3fc743.loadRate = _0x3fc743.usedVol / _0x15e35b;
  _0x3fc743.interiorVol = _0x15e35b;
  _0x3fc743.spec = _0x221cfc;
  _0x3fc743.gap = _0x312fcb;
  if (_0x3fc743.usedWeight > _0x596ac3) {
    _0x3fc743.warnings.push("超重: 本柜 " + O(_0x3fc743.usedWeight) + "kg / 限重 " + O(_0x596ac3) + "kg");
  }
  _0x3fc743.weightBalance = le(_0x3fc743, _0x221cfc);
  if (_0x3fc743.weightBalance) {
    if (_0x3fc743.weightBalance.lengthRatio > 0.600001) {
      _0x3fc743.warnings.push("纵向重量分布不均: 最重半柜 " + (_0x3fc743.weightBalance.lengthRatio * 100).toFixed(1) + "%（建议≤60%）");
    }
    if (_0x3fc743.weightBalance.widthRatio > 0.600001) {
      _0x3fc743.warnings.push("左右重量分布不均: 较重一侧 " + (_0x3fc743.weightBalance.widthRatio * 100).toFixed(1) + "%（建议≤60%）");
    }
  }
  const _0xd12ecb = _0x3fc743.items.filter(_0x1dc53a => _0x1dc53a.isPallet && Math.abs((+_0x1dc53a.L || 0) - (+_0x1dc53a.W || 0)) > 0.5);
  if (_0xd12ecb.length > 1) {
    const _0xc1de2a = _0xd12ecb.filter(_0x165074 => +_0x165074.W > +_0x165074.L).length;
    const _0x3bcc18 = _0xd12ecb.length - _0xc1de2a;
    const _0x4a8418 = Math.min(_0xc1de2a, _0x3bcc18);
    if (_0x4a8418 > 0) {
      _0x3fc743.warnings.push("托盘混向: 有 " + _0x4a8418 + " 托需 90° 转向摆放（叉车无法在柜内转向，需柜外预先转好或改用四向进叉托盘；可在托盘设置里指定「进叉方向」统一朝向）");
    }
  }
}
function ie(_0x42f5be) {
  if (!x[_0x42f5be]) {
    const _0x3d2237 = (Object.keys(x).length * 47 + 214) % 360;
    x[_0x42f5be] = "hsl(" + _0x3d2237 + ", 58%, 60%)";
  }
  return x[_0x42f5be];
}
function re(_0x33b9ff, _0x19c082) {
  if (!function () {
    const _0x30eba4 = document.getElementById("shadeToggle");
    return !_0x30eba4 || _0x30eba4.checked;
  }()) {
    return ie(_0x33b9ff);
  }
  const _0x346016 = Math.round(_0x19c082.z / Math.max(1, _0x19c082.H)) + Math.round(_0x19c082.x / Math.max(1, _0x19c082.L)) & 1;
  return "hsl(" + ie(_0x33b9ff).match(/\d+/)[0] + ", 58%, " + (_0x346016 ? "46%" : "62%") + ")";
}
function de(_0x501272) {
  return N(_0x501272.l) > 0 && N(_0x501272.w) > 0 && N(_0x501272.h) > 0;
}
const ce = {
  bottom: l ? "Bottom-up" : s ? "下から上" : "从下到上",
  inside: l ? "Inside-out" : s ? "奥から手前" : "从里到外",
  door: l ? "Outside-in" : s ? "手前から奥" : "从外到里",
  side: l ? "Side-to-side" : s ? "片側から" : "从一侧到另一侧"
};
const ue = "cl-8e5896fa32";
let me = null;
let he = null;
let pe = [];
function ge(_0xdf7ecd) {
  const _0x33069b = document.getElementById("btnCalc");
  if (_0xdf7ecd) {
    pe = Array.from(document.querySelectorAll("#leftCol input,#leftCol select,#leftCol button,#btnXls,#btnPdf")).filter(_0x4592a2 => _0x4592a2 !== _0x33069b).map(_0x187ab2 => ({
      el: _0x187ab2,
      disabled: _0x187ab2.disabled
    }));
    pe.forEach(({
      el: _0x4eaa0d
    }) => {
      _0x4eaa0d.disabled = true;
    });
  } else {
    pe.forEach(({
      el: _0xa735e0,
      disabled: _0x37d89c
    }) => {
      _0xa735e0.disabled = _0x37d89c;
    });
    pe = [];
  }
  _0x33069b.disabled = !1;
  _0x33069b.textContent = _0xdf7ecd ? l ? "Cancel calculation" : s ? "計算をキャンセル" : "取消计算" : l ? "Calculate" : s ? "計算開始" : "开始计算";
  const _0x199e32 = document.getElementById("calcState");
  _0x199e32.setAttribute("role", "status");
  _0x199e32.setAttribute("aria-live", "polite");
}
function fe(_0x4b4ed7) {
  if (me) {
    me.terminate();
  }
  me = null;
  clearTimeout(he);
  he = null;
  ge(!1);
  if (_0x4b4ed7) {
    document.getElementById("calcState").textContent = _0x4b4ed7;
  }
}
function ye() {
  if (me) {
    fe(l ? "Cancelled; previous plan retained" : s ? "キャンセルしました。前のプランを保持します" : "已取消，保留此前的装载方案");
    return;
  }
  const _0x4513a3 = !!document.getElementById("sameSkuStackOnly")?.checked;
  const _0x3203cc = !!document.getElementById("uniformOrientation")?.checked;
  const _0x412b29 = !!document.getElementById("singleContainer")?.checked;
  const _0x44987a = !!document.getElementById("zonePacking")?.checked;
  const _0x4be0bf = (document.getElementById("zoneOverlapCustom")?.checked ? "custom" : "auto") === "custom" ? Math.max(0, N(document.getElementById("zoneOverlapLen").value) || 0) : 0;
  const _0x40aaf0 = !!document.getElementById("noLooseOnPallet")?.checked;
  const _0x2bc273 = {
    name: document.getElementById("ctype").value,
    l: N(document.getElementById("cl").value),
    w: N(document.getElementById("cw").value),
    h: N(document.getElementById("ch").value),
    maxLoad: A(document.getElementById("cm").value),
    doorW: N(document.getElementById("cdw").value),
    doorH: N(document.getElementById("cdh").value),
    sameSkuStackOnly: _0x4513a3,
    uniformOrientation: _0x3203cc,
    zonePacking: _0x44987a,
    zoneOverlap: _0x4be0bf,
    noLooseOnPallet: _0x40aaf0
  };
  const _0x4b218a = N(document.getElementById("cgap").value);
  const _0x2c6d16 = document.getElementById("packOrder").value || "bottom";
  if (![_0x2bc273.l, _0x2bc273.w, _0x2bc273.h, _0x2bc273.maxLoad, _0x2bc273.doorW, _0x2bc273.doorH, _0x4b218a].every(Number.isFinite) || Math.min(_0x2bc273.l, _0x2bc273.w, _0x2bc273.h, _0x2bc273.maxLoad, _0x2bc273.doorW, _0x2bc273.doorH) <= 0 || _0x4b218a * 2 >= Math.min(_0x2bc273.l, _0x2bc273.w)) {
    alert(l ? "Please check container dimensions, payload and gap" : s ? "コンテナ寸法・積載重量・隙間を確認してください" : "请核对柜内尺寸、柜门尺寸、承重与间隙");
    return;
  }
  try {
    Z(d);
  } catch (_0x14736b) {
    alert(_0x14736b.message);
    return;
  }
  if (typeof Worker == "undefined") {
    alert(l ? "This browser does not support background calculation. Please use an up-to-date browser." : s ? "バックグラウンド計算には最新のブラウザーが必要です" : "此浏览器不支持后台计算，请使用新版浏览器");
    return;
  }
  _0x2bc273.singleContainer = _0x412b29;
  _0x2bc273.balanceLength = !!document.getElementById("balanceLength")?.checked;
  const _0x181973 = {
    goods: JSON.parse(JSON.stringify(d)),
    spec: _0x2bc273,
    gap: _0x4b218a,
    order: _0x2c6d16,
    sameSkuStackOnly: _0x4513a3,
    uniformOrientation: _0x3203cc,
    lang: o,
    planIndex: window.__clPlanIdx || 0,
    timeBudgetMs: 20000
  };
  if (Pt()) {
    Rt("result");
  }
  const _0xbbe1c2 = new URL("container-loader-worker.js", window.location.href);
  let _0x307fd2;
  _0xbbe1c2.searchParams.set("v", ue);
  try {
    _0x307fd2 = new Worker(_0xbbe1c2);
  } catch (_0x27a95a) {
    alert("后台计算启动失败，请刷新页面后重试：" + _0x27a95a.message);
    return;
  }
  me = _0x307fd2;
  ge(!0);
  document.getElementById("summaryArea").classList.remove("hidden");
  document.getElementById("calcState").textContent = l ? "Preparing background calculation…" : s ? "バックグラウンド計算を準備中…" : "正在准备后台计算…";
  he = setTimeout(() => {
    if (me === _0x307fd2) {
      fe(l ? "Calculation timed out; reduce cargo or use pallets" : s ? "計算がタイムアウトしました。数量を減らすかパレットを使用してください" : "计算超时，已停止；请减少数量或改用托盘模式");
    }
  }, 30000);
  const _0x300ff8 = _0x2582f3 => {
    if (me === _0x307fd2) {
      fe(l ? "Calculation failed; previous plan retained" : s ? "計算に失敗しました。前のプランを保持します" : "计算未完成，保留此前的装载方案");
      alert(_0x2582f3);
    }
  };
  _0x307fd2.onerror = _0x5b5b0c => {
    _0x5b5b0c.preventDefault();
    _0x300ff8("后台计算加载失败，请刷新后重试：" + _0x5b5b0c.message);
  };
  _0x307fd2.onmessage = _0x2e7a49 => {
    if (me !== _0x307fd2) {
      return;
    }
    const _0x49be92 = _0x2e7a49.data || {};
    if (_0x49be92.type === "ready") {
      if (_0x49be92.version !== ue) {
        _0x300ff8("工具版本不一致，请强制刷新页面后重试");
        return;
      } else {
        _0x307fd2.postMessage(_0x181973);
        return;
      }
    }
    if (_0x49be92.type === "progress") {
      const _0x58c816 = _0x49be92.progress;
      document.getElementById("calcState").textContent = _0x58c816.phase === "auto" ? l ? "Estimating single-container quantity…" : s ? "単一コンテナの数量を推定中…" : "正在估算单柜可装数量…" : (l ? "Comparing loading sequences " : s ? "積載順序を比較中 " : "正在比较摆放顺序 ") + _0x58c816.completed + "/" + _0x58c816.total;
      return;
    }
    if (_0x49be92.type === "error") {
      _0x300ff8(_0x49be92.message || "计算失败");
      return;
    }
    if (_0x49be92.type !== "result") {
      return;
    }
    fe();
    if (JSON.stringify(d) !== JSON.stringify(_0x181973.goods)) {
      document.getElementById("calcState").textContent = "货物输入已改变，请重新计算；新输入未被覆盖";
      return;
    }
    d = _0x49be92.goods;
    c = _0x49be92.result;
    window.__clLastAuto = c;
    u = 0;
    qe = -1;
    m = Math.max(c.unplaced.length, ...c.containers.map(_0x59fe87 => _0x59fe87.items.length), 0) > 20;
    document.getElementById("pickInfo").classList.add("hidden");
    B();
    Mt();
    const _0x3e3a6e = document.getElementById("emptyHint");
    if (_0x3e3a6e) {
      _0x3e3a6e.classList.add("hidden");
    }
    const _0x2e1740 = c.containers.length > 0;
    document.getElementById("threeArea").classList.toggle("hidden", !_0x2e1740);
    document.getElementById("detailArea").classList.remove("hidden");
    document.getElementById("summaryArea").classList.remove("hidden");
    document.getElementById("btnXls").disabled = !1;
    document.getElementById("btnPdf").disabled = !1;
    document.getElementById("calcState").textContent = l ? "Calculation complete" : s ? "計算完了" : "计算完成";
    if (c.autoFilled) {
      document.getElementById("calcState").textContent += (l ? " · Estimated single-container quantity: " : s ? " · 単一コンテナ推定数量：" : " · 单柜估算数量：") + c.autoFilled.qty;
    }
    if (c.budgetExhausted) {
      document.getElementById("calcState").textContent += l ? " · Time-limited comparison" : s ? " · 時間制限付き比較" : " · 已按时间预算结束比较";
    }
    Te();
    Pe();
    He();
    Ie();
    if (Pt()) {
      Rt(_0x2e1740 ? "preview" : "result");
    }
    if (_0x2e1740) {
      requestAnimationFrame(() => ht(u));
    }
  };
}
const we = ["LWH", "WLH", "LHW", "HLW", "HWL", "WHL"];
function xe(_0x2838cb, _0x2c6b6b) {
  const _0x42683f = {
    L: +_0x2838cb.l || 0,
    W: +_0x2838cb.w || 0,
    H: +_0x2838cb.h || 0
  };
  if (!(_0x42683f.L > 0) || !(_0x42683f.W > 0) || !(_0x42683f.H > 0)) {
    return [];
  }
  const _0xff0034 = S({
    ..._0x2838cb
  });
  const _0x31940a = te({
    L: _0x42683f.L,
    W: _0x42683f.W,
    H: _0x42683f.H,
    allowRotate: !!_0xff0034.allowRotate,
    allowSide: !!_0xff0034.allowSide,
    allowSideW: !!_0xff0034.allowSideW,
    allowStandL: !!_0xff0034.allowStandL,
    thisWayUp: !!_0xff0034.thisWayUp,
    doNotRoll: !!_0xff0034.doNotRoll,
    noSideLay: !!_0xff0034.noSideLay,
    noStand: !!_0xff0034.noStand,
    allowSideTop: !!_0xff0034.allowSideTop
  });
  const _0x3ba32c = _0x20a62c => _0x20a62c === "L" ? l ? "L" : s ? "長" : "长" : _0x20a62c === "W" ? l ? "W" : s ? "幅" : "宽" : l ? "H" : "高";
  const _0x347e58 = _0x571346 => l ? _0x3ba32c(_0x571346[0]) + " along length, " + _0x3ba32c(_0x571346[2]) + " up" : s ? _0x3ba32c(_0x571346[0]) + "を長方向・" + _0x3ba32c(_0x571346[2]) + "を上" : _0x3ba32c(_0x571346[0]) + "沿柜长、" + _0x3ba32c(_0x571346[2]) + "朝上";
  const _0x3318c9 = _0xff0034.allowSideTop ? J(_0x42683f.L, _0x42683f.W, _0x42683f.H) : [];
  const _0x291434 = _0xf3cbd4 => _0x3318c9.some(_0x197a48 => Math.abs(_0x197a48[0] - _0xf3cbd4[0]) <= z && Math.abs(_0x197a48[1] - _0xf3cbd4[1]) <= z && Math.abs(_0x197a48[2] - _0xf3cbd4[2]) <= z) ? l ? "; side lay, top layer only" : s ? "・横積み（最上段のみ）" : "·侧放，仅顶层" : "";
  const _0x155181 = new Set();
  const _0x244e41 = [];
  for (const _0x2b4a7f of we) {
    const _0x3794c8 = [_0x42683f[_0x2b4a7f[0]], _0x42683f[_0x2b4a7f[1]], _0x42683f[_0x2b4a7f[2]]];
    const _0xfdcffc = _0x3794c8.join("|");
    if (!_0x155181.has(_0xfdcffc)) {
      _0x155181.add(_0xfdcffc);
      if (_0x31940a.some(_0x31fab8 => Math.abs(_0x31fab8[0] - _0x3794c8[0]) <= z && Math.abs(_0x31fab8[1] - _0x3794c8[1]) <= z && Math.abs(_0x31fab8[2] - _0x3794c8[2]) <= z)) {
        _0x244e41.push("<option value=\"" + _0x2b4a7f + "\"" + (_0x2b4a7f === _0x2c6b6b ? " selected" : "") + ">" + _0x3794c8[0] + "×" + _0x3794c8[1] + "×" + _0x3794c8[2] + "（" + _0x347e58(_0x2b4a7f) + _0x291434(_0x3794c8) + "）</option>");
      }
    }
  }
  return _0x244e41;
}
function be(_0xa0dc62) {
  const _0x2bc576 = xe(_0xa0dc62, "");
  if (_0xa0dc62.orientation && we.includes(_0xa0dc62.orientation) && _0x2bc576.some(_0x1633ab => _0x1633ab.includes("value=\"" + _0xa0dc62.orientation + "\""))) {
    return _0xa0dc62.orientation;
  }
  const _0x5b0a6d = _0x2bc576.length ? _0x2bc576[0].match(/value="([LWH]{3})"/) : null;
  if (_0x5b0a6d) {
    return _0x5b0a6d[1];
  } else {
    return "LWH";
  }
}
function Le() {
  const _0x2ff606 = document.getElementById("manualBody");
  if (!_0x2ff606) {
    return;
  }
  const _0x14532a = l ? ["#", "Cargo", "X", "Y", "Z", "Orientation", ""] : s ? ["#", "貨物", "X", "Y", "Z", "向き", ""] : ["#", "货物", "X", "Y", "Z", "朝向", ""];
  document.getElementById("manualHead").innerHTML = "<tr>" + _0x14532a.map(_0x61326d => "<th>" + _0x61326d + "</th>").join("") + "</tr>";
  _0x2ff606.innerHTML = p.map((_0x51722e, _0x3ad03c) => {
    const _0x15c103 = d.find(_0x2bc89f => _0x2bc89f.id === _0x51722e.goodId && !_0x2bc89f.isPallet);
    let _0x5b0df9 = _0x15c103 ? xe(_0x15c103, _0x51722e.orient) : [];
    if (_0x15c103 && !_0x5b0df9.some(_0x51ffe5 => _0x51ffe5.includes("value=\"" + _0x51722e.orient + "\""))) {
      _0x51722e.orient = be(_0x15c103);
      _0x5b0df9 = xe(_0x15c103, _0x51722e.orient);
    }
    return "<tr data-key=\"" + _0x51722e.key + "\" class=\"" + (f.has(_0x51722e.key) ? "manual-row-err" : "") + "\"><td class=\"m-idx\">" + (_0x3ad03c + 1) + "</td><td><select data-f=\"goodId\" aria-label=\"" + _0x14532a[1] + "\">" + (_0x2bf776 = _0x51722e.goodId, d.filter(_0x492bee => !_0x492bee.isPallet).map(_0x3803c0 => {
      const _0x17eb51 = +_0x3803c0.l > 0 && +_0x3803c0.w > 0 && +_0x3803c0.h > 0 ? " " + _0x3803c0.l + "×" + _0x3803c0.w + "×" + _0x3803c0.h : "";
      return "<option value=\"" + _0x3803c0.id + "\"" + (_0x3803c0.id === _0x2bf776 ? " selected" : "") + ">" + Ee(_0x3803c0.name) + _0x17eb51 + "</option>";
    }).join("")) + "</select></td><td><input data-f=\"x\" type=\"number\" min=\"0\" step=\"1\" value=\"" + Ee(_0x51722e.x ?? "") + "\" aria-label=\"X\"></td><td><input data-f=\"y\" type=\"number\" min=\"0\" step=\"1\" value=\"" + Ee(_0x51722e.y ?? "") + "\" aria-label=\"Y\"></td><td><input data-f=\"z\" type=\"number\" min=\"0\" step=\"1\" value=\"" + Ee(_0x51722e.z ?? "") + "\" aria-label=\"Z\"></td><td><select data-f=\"orient\" aria-label=\"" + _0x14532a[5] + "\">" + _0x5b0df9.join("") + "</select></td><td><button type=\"button\" class=\"m-del\" data-del=\"" + _0x51722e.key + "\" title=\"" + (l ? "Delete" : s ? "削除" : "删除") + "\">×</button></td></tr>";
    var _0x2bf776;
  }).join("") || "<tr><td colspan=\"7\" class=\"m-empty\">" + (l ? "No boxes yet — add boxes or import from the auto result." : s ? "まだ箱がありません。追加するか自動結果から取り込んでください。" : "暂无箱子，请添加或从自动结果导入。") + "</td></tr>";
  const _0xd6f298 = document.getElementById("manualCount");
  if (_0xd6f298) {
    _0xd6f298.textContent = l ? p.length + " boxes" : s ? p.length + " 箱" : "共 " + p.length + " 箱";
  }
}
function ve(_0x303e9e, _0x39460a) {
  const _0x4a8670 = document.getElementById("manualErrors");
  if (_0x4a8670) {
    _0x4a8670.classList.remove("hidden");
    if (_0x303e9e.length) {
      _0x4a8670.innerHTML = _0x303e9e.map(_0x44cb95 => "<div class=\"err-item\"><b>" + (l ? "Row " + _0x44cb95.row : s ? _0x44cb95.row + "行目" : "第" + _0x44cb95.row + "行") + "</b>" + (_0x44cb95.name ? " · " + Ee(_0x44cb95.name) : "") + "：" + Ee(_0x44cb95.message) + "</div>").join("");
    } else {
      _0x4a8670.innerHTML = "<div class=\"ok-item\">" + (l ? "Validation passed: " + _0x39460a + " boxes. Bounds, overlap, stacking load and CG checks all clear." : s ? "検証合格：" + _0x39460a + " 箱。境界・重なり・積載荷重・重心チェックはすべてクリア。" : "校验通过：共 " + _0x39460a + " 件，超界/重叠/压货/重心检查全部通过。") + "</div>";
    }
  }
}
function Me() {
  clearTimeout(y);
  y = setTimeout(() => {
    y = null;
    $e();
  }, 500);
}
function $e() {
  clearTimeout(y);
  y = null;
  const {
    spec: _0x37fb83,
    gap: _0xa4f1e1
  } = function () {
    const _0x42bb89 = !!document.getElementById("sameSkuStackOnly")?.checked;
    return {
      spec: {
        name: document.getElementById("ctype").value,
        l: N(document.getElementById("cl").value),
        w: N(document.getElementById("cw").value),
        h: N(document.getElementById("ch").value),
        maxLoad: A(document.getElementById("cm").value),
        doorW: N(document.getElementById("cdw").value),
        doorH: N(document.getElementById("cdh").value),
        sameSkuStackOnly: _0x42bb89
      },
      gap: N(document.getElementById("cgap").value)
    };
  }();
  if (![_0x37fb83.l, _0x37fb83.w, _0x37fb83.h, _0x37fb83.maxLoad, _0x37fb83.doorW, _0x37fb83.doorH, _0xa4f1e1].every(Number.isFinite) || Math.min(_0x37fb83.l, _0x37fb83.w, _0x37fb83.h, _0x37fb83.maxLoad, _0x37fb83.doorW, _0x37fb83.doorH) <= 0 || _0xa4f1e1 * 2 >= Math.min(_0x37fb83.l, _0x37fb83.w)) {
    alert(l ? "Please check container dimensions, payload and gap" : s ? "コンテナ寸法・積載重量・隙間を確認してください" : "请核对柜内尺寸、柜门尺寸、承重与间隙");
    return;
  }
  try {
    Z(d);
  } catch (_0x41d047) {
    alert(_0x41d047.message);
    return;
  }
  if (!p.length) {
    alert(l ? "Add boxes first" : s ? "先に箱を追加してください" : "请先添加箱子");
    return;
  }
  let _0x29b35e;
  try {
    _0x29b35e = function (_0x29c4cf) {
      const _0x40ca2c = {
        ..._0x29c4cf.spec
      };
      const _0x30e051 = Math.max(0, +_0x29c4cf.gap || 0);
      const _0x489e5d = !!_0x40ca2c.sameSkuStackOnly;
      const _0x22ec0c = !!_0x40ca2c.noLooseOnPallet;
      const _0x39afad = +_0x40ca2c.l;
      const _0x354a5f = +_0x40ca2c.w;
      const _0x4dc8ea = +_0x40ca2c.h;
      const _0x1299cd = +_0x40ca2c.maxLoad || 0;
      const _0xb6818c = _0x39afad * _0x354a5f * _0x4dc8ea;
      const _0x1c5e87 = _0x29c4cf.rows || [];
      const _0x41c214 = (_0x29c4cf.goods || []).map(_0x18eb23 => ({
        ..._0x18eb23
      }));
      const _0x3deaa6 = new Map(_0x41c214.map(_0x940f00 => [_0x940f00.id, _0x940f00]));
      const _0x475f4a = [];
      const _0x43ad72 = [];
      const _0x113a78 = _0x2e80dc => {
        if (_0x2e80dc === "" || _0x2e80dc == null) {
          return null;
        }
        const _0x85c12f = Number(_0x2e80dc);
        if (Number.isFinite(_0x85c12f) && _0x85c12f >= 0) {
          return Math.round(_0x85c12f);
        } else {
          return null;
        }
      };
      const _0x100b4c = ["LWH", "WLH", "LHW", "HLW", "HWL", "WHL"];
      _0x1c5e87.forEach((_0x444a04, _0x3ef227) => {
        const _0x168354 = _0x3ef227 + 1;
        const _0x45ddbb = _0xf998c3 => _0x475f4a.push({
          row: _0x168354,
          name: _0x444a04.goodName || "",
          message: _0xf998c3
        });
        const _0x37e942 = _0x3deaa6.get(_0x444a04.goodId);
        if (!_0x37e942) {
          _0x45ddbb("货物无效（可能已被删除），请重新选择");
          return;
        }
        if (_0x37e942.isPallet) {
          _0x45ddbb("手动模式暂只支持散货，托盘请用自动装载");
          return;
        }
        const _0x43e88a = S({
          ..._0x37e942
        });
        const _0x2da8fe = {
          L: N(_0x43e88a.l),
          W: N(_0x43e88a.w),
          H: N(_0x43e88a.h)
        };
        if (!(_0x2da8fe.L > 0) || !(_0x2da8fe.W > 0) || !(_0x2da8fe.H > 0)) {
          _0x45ddbb("货物「" + _0x43e88a.name + "」尺寸无效");
          return;
        }
        const _0x32bd1e = _0x100b4c.includes(_0x444a04.orient) ? _0x444a04.orient : "LWH";
        const _0x8f7b2 = [_0x2da8fe[_0x32bd1e[0]], _0x2da8fe[_0x32bd1e[1]], _0x2da8fe[_0x32bd1e[2]]];
        const _0x37b4da = _0x113a78(_0x444a04.x);
        const _0x1845b0 = _0x113a78(_0x444a04.y);
        const _0x43e7ca = _0x113a78(_0x444a04.z);
        if (_0x37b4da == null) {
          _0x45ddbb("X 坐标未填写或无效");
          return;
        }
        if (_0x1845b0 == null) {
          _0x45ddbb("Y 坐标未填写或无效");
          return;
        }
        if (_0x43e7ca == null) {
          _0x45ddbb("Z 坐标未填写或无效");
          return;
        }
        const _0x266b24 = {
          refId: _0x43e88a.id,
          name: _0x43e88a.name,
          x: _0x37b4da,
          y: _0x1845b0,
          z: _0x43e7ca,
          L: _0x8f7b2[0],
          W: _0x8f7b2[1],
          H: _0x8f7b2[2],
          weight: A(_0x43e88a.weight),
          allowRotate: !!_0x43e88a.allowRotate,
          allowSide: !!_0x43e88a.allowSide,
          priority: +_0x43e88a.priority || 2,
          group: _0x43e88a.group || "",
          isPallet: !1,
          count: 1,
          colorKey: _0x43e88a.id,
          stackable: !1 !== _0x43e88a.stackable,
          maxTopWeight: A(_0x43e88a.maxTopWeight),
          maxLayers: C(_0x43e88a.maxLayers),
          loadAbove: 0,
          _row: _0x168354,
          baseStackable: !1 !== _0x43e88a.stackable,
          sideTopDims: _0x43e88a.allowSideTop ? J(_0x2da8fe.L, _0x2da8fe.W, _0x2da8fe.H) : null
        };
        Q(_0x266b24);
        const _0x27e1eb = te({
          L: _0x2da8fe.L,
          W: _0x2da8fe.W,
          H: _0x2da8fe.H,
          allowRotate: _0x266b24.allowRotate,
          allowSide: !!_0x43e88a.allowSide,
          allowSideW: !!_0x43e88a.allowSideW,
          allowStandL: !!_0x43e88a.allowStandL,
          thisWayUp: !!_0x43e88a.thisWayUp,
          doNotRoll: !!_0x43e88a.doNotRoll,
          noSideLay: !!_0x43e88a.noSideLay,
          noStand: !!_0x43e88a.noStand,
          allowSideTop: !!_0x43e88a.allowSideTop
        });
        if (_0x27e1eb.some(_0x28b954 => Math.abs(_0x28b954[0] - _0x266b24.L) <= z && Math.abs(_0x28b954[1] - _0x266b24.W) <= z && Math.abs(_0x28b954[2] - _0x266b24.H) <= z)) {
          _0x266b24.allowedOrientations = _0x27e1eb;
          _0x43ad72.push(_0x266b24);
        } else {
          _0x45ddbb("该朝向不符合运输标志限制（向上/禁止翻滚/禁止侧放/禁止竖放），请选择允许的朝向");
        }
      });
      const _0x18c58a = {
        items: [],
        hash: new ae(500),
        supportLinks: new Map()
      };
      const _0x36a045 = _0x43ad72.map((_0x58adc3, _0x3e60c3) => ({
        item: _0x58adc3,
        index: _0x3e60c3
      })).sort((_0x2f43d7, _0x5b60c5) => _0x2f43d7.item.z - _0x5b60c5.item.z);
      let _0x50250f = 0;
      let _0x106ea3 = 0;
      for (const {
        item: _0x40915b,
        index: _0x5397d1
      } of _0x36a045) {
        if (!(_0x5397d1 & 255)) {
          j();
        }
        const _0x5a957b = _0x1d43d7 => _0x475f4a.push({
          row: _0x40915b._row,
          name: _0x40915b.name,
          message: _0x1d43d7
        });
        let _0x204ce0 = !1;
        if (!(_0x40915b.weight >= 0) || !Number.isFinite(_0x40915b.weight)) {
          _0x5a957b("重量无效");
          _0x204ce0 = true;
        }
        if (!_0x204ce0) {
          const _0x26497b = [];
          if (_0x40915b.x < _0x30e051 - z || _0x40915b.x + _0x40915b.L > _0x40ca2c.l - _0x30e051 + z) {
            _0x26497b.push("X");
          }
          if (_0x40915b.y < _0x30e051 - z || _0x40915b.y + _0x40915b.W > _0x40ca2c.w - _0x30e051 + z) {
            _0x26497b.push("Y");
          }
          if (_0x40915b.z < -z || _0x40915b.z + _0x40915b.H > _0x40ca2c.h + z) {
            _0x26497b.push("Z");
          }
          if (_0x26497b.length) {
            _0x5a957b("超界：" + _0x26497b.join("/") + "方向超出柜内空间（或墙边间隙不足）");
            _0x204ce0 = true;
          }
        }
        if (!_0x204ce0 && (_0x40915b.W > (_0x40ca2c.doorW || _0x40ca2c.w) + z || _0x40915b.H > (_0x40ca2c.doorH || _0x40ca2c.h) + z)) {
          _0x5a957b("当前朝向无法通过柜门");
          _0x204ce0 = true;
        }
        if (!_0x204ce0) {
          const _0x42ce66 = U(_0x18c58a, _0x40915b, _0x30e051).find(_0x30b2e2 => q(_0x40915b, _0x30b2e2, _0x30e051));
          if (_0x42ce66) {
            _0x5a957b("与其他货物重叠或间隙不足（第" + _0x42ce66._row + "行「" + _0x42ce66.name + "」）");
            _0x204ce0 = true;
          }
        }
        if (!_0x204ce0) {
          const _0x51098a = G(_0x18c58a, _0x40915b);
          if (V(_0x51098a, _0x40915b, _0x489e5d, _0x22ec0c)) {
            const _0x4a8356 = Y(_0x18c58a, _0x40915b, _0x51098a, _0x489e5d, _0x22ec0c);
            if (_0x4a8356) {
              X(_0x18c58a, _0x40915b, _0x51098a, _0x4a8356);
            } else {
              const _0x1db0c8 = _0x51098a.supporters.reduce((_0x280bc1, _0x34100f) => _0x280bc1 + _0x34100f.area, 0);
              const _0x548f96 = _0x51098a.supporters.find(_0x206a57 => _0x206a57.box.maxTopWeight > 0 && _0x1db0c8 > 0 && (_0x206a57.box.loadAbove || 0) + _0x40915b.weight * _0x206a57.area / _0x1db0c8 > _0x206a57.box.maxTopWeight + 0.000001);
              _0x5a957b(_0x548f96 ? "累计压货重量超过下方第" + _0x548f96.box._row + "行「" + _0x548f96.box.name + "」的承重限制（上限" + O(_0x548f96.box.maxTopWeight) + "kg）" : "累计上层承重超过下方货物承重限制");
              _0x204ce0 = !0;
            }
          } else {
            const _0x5927c3 = _0x51098a.supporters.find(_0x39c73c => !1 === _0x39c73c.box.stackable);
            const _0x194bf1 = _0x489e5d ? _0x51098a.supporters.find(_0x5db0f3 => _0x5db0f3.box.refId !== _0x40915b.refId) : null;
            const _0x17e9b6 = _0x22ec0c && !_0x40915b.isPallet ? _0x51098a.supporters.find(_0xfb9da9 => _0xfb9da9.box.isPallet) : null;
            if (_0x5927c3 && _0x5927c3.box.sideTop) {
              _0x5a957b("下方第" + _0x5927c3.box._row + "行「" + _0x5927c3.box.name + "」为侧放（仅限顶层），其上不能再压货");
            } else if (_0x5927c3) {
              _0x5a957b("下方第" + _0x5927c3.box._row + "行「" + _0x5927c3.box.name + "」禁止堆叠，不能在其上压货");
            } else if (_0x194bf1) {
              _0x5a957b("下方第" + _0x194bf1.box._row + "行是「" + _0x194bf1.box.name + "」，当前设置仅允许同类型货物上下堆叠");
            } else if (_0x17e9b6) {
              _0x5a957b("下方第" + _0x17e9b6.box._row + "行是托盘货，当前设置禁止散货放在托货上");
            } else if (_0x40915b.maxLayers > 0 && _0x51098a.depth > _0x40915b.maxLayers) {
              _0x5a957b("堆码层数超过该货物限制（最多" + _0x40915b.maxLayers + "层，当前第" + _0x51098a.depth + "层）");
            } else if (_0x51098a.ratio + 0.000001 < 0.8) {
              _0x5a957b("支撑不足：悬空或底部支撑面积仅" + (_0x51098a.ratio * 100).toFixed(0) + "%（要求≥" + 80 .toFixed(0) + "%）");
            } else if (_0x51098a.centerSupported) {
              _0x5a957b("支撑不足");
            } else {
              _0x5a957b("支撑不足：箱体中心下方无支撑");
            }
            _0x204ce0 = !0;
          }
        }
        if (!_0x204ce0) {
          _0x18c58a.items.push(_0x40915b);
          _0x18c58a.hash.insert(_0x40915b);
        }
        _0x50250f += _0x40915b.weight;
        _0x106ea3 += _0x40915b.L * _0x40915b.W * _0x40915b.H;
      }
      const _0x47e914 = {
        index: 0,
        items: _0x43ad72,
        usedWeight: _0x50250f,
        usedVol: _0x106ea3,
        loadRate: _0xb6818c > 0 ? _0x106ea3 / _0xb6818c : 0,
        warnings: [],
        weightBalance: null,
        spec: _0x40ca2c,
        gap: _0x30e051
      };
      if (_0x43ad72.some(_0x1e72bf => !(_0x1e72bf.weight > 0))) {
        _0x47e914.warnings.push("部分货物未填写单重，重量与累计承重校验不完整，请装柜前补齐实测重量");
      }
      if (_0x50250f > _0x1299cd + 0.000001) {
        _0x47e914.warnings.push("超重：本柜 " + O(_0x50250f) + "kg / 限重 " + O(_0x1299cd) + "kg");
      }
      _0x47e914.weightBalance = le(_0x47e914, _0x40ca2c);
      if (_0x47e914.weightBalance && _0x43ad72.length > 1) {
        if (_0x47e914.weightBalance.lengthRatio > 0.600001) {
          _0x47e914.warnings.push("纵向重量分布不均：最重半柜 " + (_0x47e914.weightBalance.lengthRatio * 100).toFixed(1) + "%（建议≤60%）");
        }
        if (_0x47e914.weightBalance.widthRatio > 0.600001) {
          _0x47e914.warnings.push("左右重量分布不均：较重一侧 " + (_0x47e914.weightBalance.widthRatio * 100).toFixed(1) + "%（建议≤60%）");
        }
      }
      const _0x31f707 = new Map();
      for (const _0x26272c of _0x43ad72) {
        _0x31f707.set(_0x26272c.refId, (_0x31f707.get(_0x26272c.refId) || 0) + 1);
      }
      for (const _0x1a986d of _0x41c214) {
        if (_0x1a986d.isPallet) {
          continue;
        }
        const _0x51bdf9 = C(_0x1a986d.qty);
        if (_0x51bdf9 > 0 && (_0x31f707.get(_0x1a986d.id) || 0) !== _0x51bdf9) {
          _0x47e914.warnings.push("「" + _0x1a986d.name + "」手动摆放 " + (_0x31f707.get(_0x1a986d.id) || 0) + " 件，与录入数量 " + _0x51bdf9 + " 件不一致");
        }
      }
      _0x475f4a.sort((_0x721dd5, _0x223272) => _0x721dd5.row - _0x223272.row);
      return {
        result: {
          containers: [_0x47e914],
          spec: _0x40ca2c,
          interiorVol: _0xb6818c,
          maxLoad: _0x1299cd,
          warnings: [],
          unplaced: [],
          manual: !0
        },
        rowErrors: _0x475f4a
      };
    }({
      spec: _0x37fb83,
      gap: _0xa4f1e1,
      rows: p.map(_0x552cab => ({
        goodId: _0x552cab.goodId,
        x: _0x552cab.x,
        y: _0x552cab.y,
        z: _0x552cab.z,
        orient: _0x552cab.orient,
        goodName: (d.find(_0x6d86c7 => _0x6d86c7.id === _0x552cab.goodId) || {}).name || ""
      })),
      goods: JSON.parse(JSON.stringify(d))
    });
  } catch (_0x11acea) {
    alert(_0x11acea.message);
    return;
  }
  const {
    result: _0x122dca,
    rowErrors: _0x474084
  } = _0x29b35e;
  c = _0x122dca;
  u = 0;
  qe = -1;
  f = new Set(_0x474084.map(_0x5a0996 => {
    const _0x196bd5 = p[_0x5a0996.row - 1];
    if (_0x196bd5) {
      return _0x196bd5.key;
    } else {
      return -1;
    }
  }).filter(_0x3c7b8c => _0x3c7b8c >= 0));
  (function () {
    const _0x49d1bf = document.getElementById("manualBody");
    if (_0x49d1bf) {
      _0x49d1bf.querySelectorAll("tr[data-key]").forEach(_0x4bee42 => _0x4bee42.classList.toggle("manual-row-err", f.has(+_0x4bee42.dataset.key)));
    }
  })();
  ve(_0x474084, _0x122dca.containers[0].items.length);
  const _0x1537cc = document.getElementById("emptyHint");
  if (_0x1537cc) {
    _0x1537cc.classList.add("hidden");
  }
  document.getElementById("threeArea").classList.remove("hidden");
  document.getElementById("detailArea").classList.remove("hidden");
  document.getElementById("summaryArea").classList.remove("hidden");
  const _0x1ad459 = _0x474084.length === 0;
  document.getElementById("btnXls").disabled = !_0x1ad459;
  document.getElementById("btnPdf").disabled = !_0x1ad459;
  document.getElementById("calcState").textContent = _0x1ad459 ? l ? "Manual validation passed" : s ? "手動検証に合格" : "手动校验通过" : l ? "Manual validation: " + _0x474084.length + " error(s)" : s ? "手動検証：" + _0x474084.length + " 件のエラー" : "手动校验发现 " + _0x474084.length + " 处问题";
  m = _0x122dca.containers[0].items.length > 20;
  document.getElementById("pickInfo").classList.add("hidden");
  Te();
  Pe();
  He();
  Ie();
  if (Pt()) {
    Rt("result");
  }
  requestAnimationFrame(() => ht(u));
}
function Se(_0xc476d8, _0x376178) {
  const _0x3f362f = {
    L: N(_0xc476d8.l),
    W: N(_0xc476d8.w),
    H: N(_0xc476d8.h)
  };
  for (const _0x435455 of we) {
    if (Math.abs(_0x3f362f[_0x435455[0]] - _0x376178.L) <= z && Math.abs(_0x3f362f[_0x435455[1]] - _0x376178.W) <= z && Math.abs(_0x3f362f[_0x435455[2]] - _0x376178.H) <= z) {
      return _0x435455;
    }
  }
  return "LWH";
}
function ke(_0x742db9) {
  h = _0x742db9;
  const _0x27e19b = _0x742db9 === "auto";
  const _0xe9c396 = document.getElementById("modeAuto");
  const _0x3c13d7 = document.getElementById("modeManual");
  _0xe9c396.classList.toggle("mode-active", _0x27e19b);
  _0x3c13d7.classList.toggle("mode-active", !_0x27e19b);
  _0xe9c396.setAttribute("aria-selected", _0x27e19b);
  _0x3c13d7.setAttribute("aria-selected", !_0x27e19b);
  document.getElementById("manualSection").classList.toggle("hidden", _0x27e19b);
  document.getElementById("packOrderWrap").classList.toggle("hidden", !_0x27e19b);
  document.getElementById("balanceWrap").classList.toggle("hidden", !_0x27e19b);
  document.getElementById("uniformOrientationWrap").classList.toggle("hidden", !_0x27e19b);
  document.getElementById("zonePackingWrap").classList.toggle("hidden", !_0x27e19b);
  document.getElementById("noLooseOnPalletWrap").classList.toggle("hidden", !_0x27e19b);
  We();
  document.getElementById("theoryBox").classList.toggle("hidden", !_0x27e19b);
  document.getElementById("btnCalc").textContent = _0x27e19b ? l ? "Calculate" : s ? "計算開始" : "开始计算" : l ? "Validate & Preview" : s ? "検証・プレビュー" : "校验并预览";
  document.getElementById("calcState").textContent = _0x27e19b ? l ? "Configure settings and click Calculate" : s ? "設定完了後に計算開始をクリック" : "配置完成后点击开始计算" : l ? "Place each box manually, then validate" : s ? "各箱を手動で配置して検証" : "逐箱指定位置后，点击校验并预览";
  if (!_0x27e19b) {
    Le();
    if (p.length) {
      Me();
    }
  }
}
function We() {
  const _0x17af09 = document.getElementById("zoneOverlapWrap");
  const _0x54169d = document.getElementById("zonePacking");
  if (_0x17af09 && _0x54169d) {
    _0x17af09.classList.toggle("hidden", h !== "auto" || !_0x54169d.checked);
  }
}
function Ee(_0x5e443c) {
  return String(_0x5e443c ?? "").replace(/[&<>"']/g, _0x43341e => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[_0x43341e]);
}
function Be() {
  const _0xa83d82 = new Map();
  for (const _0x4b14c7 of c.unplaced || []) {
    const _0x457e78 = (_0x4b14c7.refId || _0x4b14c7.name) + "|" + _0x4b14c7.reason;
    if (!_0xa83d82.has(_0x457e78)) {
      _0xa83d82.set(_0x457e78, {
        name: _0x4b14c7.name,
        reason: _0x4b14c7.reason,
        count: 0,
        weight: 0
      });
    }
    const _0x46f8bf = _0xa83d82.get(_0x457e78);
    _0x46f8bf.count += +_0x4b14c7.count || 1;
    _0x46f8bf.weight += +_0x4b14c7.weight || 0;
  }
  return [..._0xa83d82.values()];
}
function Ie() {
  const _0x2d73c3 = document.getElementById("strategyBox");
  const _0x4b929a = c && c.orderComparison;
  const _0x102772 = c && c._plans;
  let _0x57e72b = "";
  if (_0x4b929a && _0x4b929a.length >= 2) {
    const _0x94190a = _0x4b929a.map(_0x59e214 => {
      const _0x3c4633 = _0x59e214.order === c.wonOrder;
      const _0x1aac7d = _0x3c4633 ? "<span class=\"strategy-badge\">" + (l ? "Adopted" : s ? "採用" : "采用") + "</span>" : "";
      const _0x5d29e9 = l ? " Cntr · " : s ? " 本 · " : " 柜 · ";
      const _0x5874a4 = l ? "Load " : s ? "積載率 " : "装载率 ";
      const _0x2c9001 = _0x59e214.balance ? (l ? " · Heaviest " : s ? " · 最重 " : " · 最重半柜 ") + (_0x59e214.balance * 100).toFixed(0) + "%" : "";
      const _0x2dae6b = _0x59e214.unplaced ? (l ? " · Unplaced " : s ? " · 未積載 " : " · 未装 ") + _0x59e214.unplaced + (l ? " pcs" : s ? " 個" : " 件") : "";
      return "<div class=\"strategy-row" + (_0x3c4633 ? " strategy-win" : "") + "\"><span class=\"strategy-name\">" + ce[_0x59e214.order] + _0x1aac7d + "</span><span class=\"strategy-meta\">" + _0x59e214.containers + _0x5d29e9 + _0x5874a4 + (_0x59e214.loadRate * 100).toFixed(0) + "%" + _0x2c9001 + _0x2dae6b + "</span></div>";
    }).join("");
    _0x57e72b += "<div class=\"strategy-title\">" + (l ? "Compared " + _0x4b929a.length + " loading sequences, optimal plan selected" : s ? _0x4b929a.length + " 種の積載順序を自動比較、最適プランを採用" : "自动对比 " + _0x4b929a.length + " 种摆放顺序，已选最优方案") + "</div>" + _0x94190a;
  }
  if (_0x102772 && _0x102772.length > 1) {
    const _0x302084 = _0x102772.map((_0x5380a0, _0x35ef4d) => {
      const _0x5eeb54 = _0x35ef4d === (c._planSel | 0);
      const _0x2892a3 = l ? " boxes/cntr" : s ? " 箱/コンテナ" : " 箱/柜";
      return "<div class=\"strategy-row plan-row" + (_0x5eeb54 ? " strategy-win" : "") + "\" data-plan=\"" + _0x35ef4d + "\"><div class=\"plan-row-main\"><div class=\"plan-row-head\"><span class=\"strategy-name font-semibold\">" + (l ? "Plan " : s ? "プラン " : "方案") + (_0x35ef4d + 1) + (_0x35ef4d === 0 ? "<span class=\"strategy-badge\">" + (l ? "Recommended" : s ? "推奨" : "推荐") + "</span>" : "") + (_0x5eeb54 ? "<span class=\"strategy-badge\">" + (l ? "Active" : s ? "選択中" : "当前") + "</span>" : "") + "</span><span class=\"strategy-meta font-bold text-blue-600 dark:text-blue-400\">" + (l ? "Load " : s ? "積載率 " : "装载率 ") + (_0x5380a0.loadRate * 100).toFixed(1) + "%</span></div><div class=\"plan-row-desc\"><b>" + _0x5380a0.total + "</b>" + _0x2892a3 + " · " + Ee(_0x5380a0.desc) + "</div></div></div>";
    }).join("");
    _0x57e72b += "<div class=\"strategy-title\" style=\"margin-top:8px\">" + (l ? "Packing Plans (Click to switch)" : s ? "混載プラン比較（クリックで切替）" : "混装方案对比（点击切换）") + "</div>" + _0x302084;
  }
  if (!_0x57e72b) {
    _0x2d73c3.classList.add("hidden");
    _0x2d73c3.innerHTML = "";
    return;
  }
  _0x2d73c3.classList.remove("hidden");
  _0x2d73c3.innerHTML = _0x57e72b;
  _0x2d73c3.querySelectorAll(".plan-row").forEach(_0x3816f4 => {
    _0x3816f4.style.cursor = "pointer";
    _0x3816f4.onclick = () => {
      window.__clPlanIdx = +_0x3816f4.getAttribute("data-plan");
      ye();
    };
  });
}
function Pe() {
  const _0x1b2f3a = document.getElementById("summary");
  let _0x152ce9 = 0;
  let _0x3abbc2 = 0;
  let _0x3e0fca = 0;
  let _0x309ec3 = 0;
  c.containers.forEach(_0x480a1c => {
    _0x152ce9 += _0x480a1c.items.length;
    _0x3abbc2 += _0x480a1c.usedWeight;
    _0x3e0fca += _0x480a1c.usedVol;
    _0x480a1c.items.forEach(_0x1806bd => _0x309ec3 += _0x1806bd.count);
  });
  const _0x4665ee = c.containers.length;
  const _0x238f68 = _0x4665ee ? _0x3e0fca / (c.interiorVol * _0x4665ee) : 0;
  const _0x179ef0 = _0x4665ee ? _0x3abbc2 / (c.maxLoad * _0x4665ee) : 0;
  const _0xfbbc5f = _0x4665ee ? Math.max(0, c.maxLoad * _0x4665ee - _0x3abbc2) : 0;
  const _0x2a35a8 = (c.unplaced || []).reduce((_0x389b77, _0xb85c2b) => _0x389b77 + (+_0xb85c2b.count || 1), 0);
  const _0x29985d = _0x4665ee ? _0x179ef0 > _0x238f68 ? l ? "Weight-dense" : s ? "重量貨物傾向" : "重货倾向" : l ? "Volume-dense" : s ? "容積貨物傾向" : "抛货倾向" : l ? "No Cargo" : s ? "積載なし" : "无已装载货物";
  const _0x1b14ab = _0x309ec3 !== _0x152ce9 ? " <span class=\"stat-note\">" + (l ? "(" + _0x309ec3 + " total boxes)" : s ? "(計 " + _0x309ec3 + " 箱)" : "共 " + _0x309ec3 + " 箱") + "</span>" : "";
  _0x1b2f3a.innerHTML = "\n    <div class=\"stat-tile\"><span class=\"stat-label\">" + (l ? "Containers" : s ? "コンテナ数" : "柜数") + "</span><div class=\"stat-value\">" + c.containers.length + "<span class=\"stat-unit\">" + (l ? "cntr" : s ? "本" : "柜") + "</span></div></div>\n    <div class=\"stat-tile\"><span class=\"stat-label\">" + (l ? "Loaded Units" : s ? "積載ユニット" : "已装单元") + "</span><div class=\"stat-value\">" + _0x152ce9 + _0x1b14ab + "</div></div>\n    <div class=\"stat-tile\"><span class=\"stat-label\">" + (l ? "Total Weight" : s ? "総重量" : "总重") + "</span><div class=\"stat-value\">" + O(_0x3abbc2) + "<span class=\"stat-unit\">kg</span></div></div>\n    <div class=\"stat-tile stat-accent\"><span class=\"stat-label\">" + (l ? "Space Utilization" : s ? "容積積載率" : "综合装载率") + "</span><div class=\"stat-value\">" + (_0x238f68 * 100).toFixed(1) + "<span class=\"stat-unit\">%</span></div></div>\n    <div class=\"stat-tile\"><span class=\"stat-label\">" + (l ? "Remaining Payload" : s ? "残り積載可能重量" : "剩余载重") + "</span><div class=\"stat-value\">" + O(_0xfbbc5f) + "<span class=\"stat-unit\">kg</span></div></div>\n    <div class=\"stat-tile\"><span class=\"stat-label\">" + (l ? "Weight Utilization" : s ? "重量積載率" : "重量利用率") + "</span><div class=\"stat-value\">" + (_0x179ef0 * 100).toFixed(1) + "<span class=\"stat-unit\">%</span></div></div>\n    <div class=\"stat-tile\"><span class=\"stat-label\">" + (l ? "Cargo Type" : s ? "貨物タイプ" : "货类判断") + "</span><div class=\"stat-value text-base\">" + _0x29985d + "</div></div>\n    <div class=\"stat-tile " + (_0x2a35a8 ? "" : "stat-accent") + "\"><span class=\"stat-label\">" + (l ? "Unplaced" : s ? "未積載" : "未装载") + "</span><div class=\"stat-value\">" + _0x2a35a8 + "<span class=\"stat-unit\">" + (l ? "pcs" : s ? "個" : "件") + "</span></div></div>";
  const _0x33ddb7 = document.getElementById("warnings");
  const _0x25a68e = [...c.warnings];
  if (c.spec.sameSkuStackOnly) {
    _0x25a68e.push(l ? "Stacking restricted to the same cargo type" : s ? "同じ貨物のみ段積み可" : "已限制为同类货物堆叠");
  }
  const _0x3aca3e = l ? "Container " : s ? "コンテナ" : "柜";
  c.containers.forEach(_0x59542a => _0x59542a.warnings.forEach(_0x266e85 => _0x25a68e.push(_0x3aca3e + (_0x59542a.index + 1) + ": " + _0x266e85)));
  _0x33ddb7.innerHTML = _0x25a68e.length ? _0x25a68e.map(_0x27b1a => "<div class=\"warn-item\">" + Ee(_0x27b1a) + "</div>").join("") : "<div class=\"ok-item\">" + (l ? "No overhang, overload, support or weight distribution warnings" : s ? "はみ出し、過積載、偏荷重等の警告はありません" : "无越界、超重、支撑或重量分布告警") + "</div>";
}
function Te() {
  const _0x224338 = document.getElementById("tabs");
  _0x224338.innerHTML = "";
  const _0x375ffa = l ? "Cntr " : s ? "コンテナ " : "柜";
  c.containers.forEach((_0x105443, _0x1674a3) => {
    const _0x15906e = document.createElement("button");
    _0x15906e.className = "rounded px-3 py-1 text-sm border " + (_0x1674a3 === u ? "tab-active" : "bg-white");
    _0x15906e.textContent = _0x375ffa + (_0x1674a3 + 1) + " · " + (_0x105443.loadRate * 100).toFixed(0) + "%";
    _0x15906e.onclick = () => {
      u = _0x1674a3;
      Te();
      He();
      ht(_0x1674a3);
    };
    _0x224338.appendChild(_0x15906e);
  });
  const _0x46339b = (c.unplaced || []).reduce((_0x210a51, _0x588cf6) => _0x210a51 + (+_0x588cf6.count || 1), 0);
  if (_0x46339b) {
    const _0x5a3ce2 = document.createElement("span");
    _0x5a3ce2.className = "rounded px-3 py-1 text-sm border border-rose-200 bg-rose-50 text-rose-700";
    _0x5a3ce2.textContent = (l ? "Unplaced · " : s ? "未積載 · " : "未装载 · ") + _0x46339b + (l ? " pcs" : s ? "個" : "件");
    _0x224338.appendChild(_0x5a3ce2);
  }
}
function Re(_0x5358df) {
  const _0x1b806c = document.getElementById("detailTableWrap");
  const _0x29a5bf = document.getElementById("detailCollapsedSummary");
  const _0x552d30 = document.getElementById("btnDetailToggle");
  _0x1b806c.classList.toggle("hidden", m);
  _0x29a5bf.classList.toggle("hidden", !m);
  _0x552d30.textContent = m ? l ? "Expand Detail" : s ? "明細を展開" : "展开明细" : l ? "Collapse Detail" : s ? "明細を折りたたむ" : "收起明细";
  _0x552d30.setAttribute("aria-expanded", m ? "false" : "true");
  const _0x1d4745 = c && c.containers[u] ? (l ? "Cntr " : s ? "コンテナ " : "柜") + (u + 1) + " · " : "";
  _0x29a5bf.textContent = (l ? "Collapsed · " : s ? "折りたたみ中 · " : "已折叠 · ") + _0x1d4745 + _0x5358df + (l ? " items" : s ? " 件" : " 条记录");
}
function He() {
  const _0x48028a = c.containers[u];
  const _0xe872c5 = document.getElementById("detailTable");
  let _0x1037ea = "<thead class=\"detail-thead\"><tr>" + (l ? ["Name", "Dimensions (mm) & Coords", "Qty", "Group", "Pallet"] : s ? ["品名", "寸法(mm)・座標", "数量", "グループ", "パレット"] : ["名称", "规格 (尺寸mm · 坐标)", "数量", "分组", "托盘"]).map(_0x23bd20 => "<th>" + _0x23bd20 + "</th>").join("") + "</tr></thead>";
  const _0x194f3f = l ? "Yes" : s ? "有" : "是";
  const _0x2195bc = l ? "No" : s ? "無" : "否";
  let _0x2e9646 = _0x48028a ? _0x48028a.items.map((_0x25d61e, _0x4eb2dc) => {
    const _0x1589e7 = _0x25d61e.L + "×" + _0x25d61e.W + "×" + _0x25d61e.H + " · (" + _0x25d61e.x.toFixed(0) + "," + _0x25d61e.y.toFixed(0) + "," + _0x25d61e.z.toFixed(0) + ")" + (_0x25d61e.sideTop ? l ? " · side lay (top only)" : s ? " · 横積み(最上段)" : " · 侧放(仅顶层)" : "");
    return "<tr class=\"detail-row" + (_0x4eb2dc === qe ? " row-selected" : "") + "\" data-idx=\"" + _0x4eb2dc + "\"><td class=\"cell-name\">" + Ee(_0x25d61e.name) + "</td><td>" + _0x1589e7 + "</td><td>" + _0x25d61e.count + "</td><td>" + Ee(_0x25d61e.group || "-") + "</td><td>" + (_0x25d61e.isPallet ? _0x194f3f : _0x2195bc) + "</td></tr>";
  }).join("") : "";
  const _0xe8a069 = Be();
  if (_0xe8a069.length) {
    _0x2e9646 += "<tr class=\"detail-row bg-rose-50\"><td colspan=\"5\" class=\"font-semibold text-rose-700\">" + (l ? "Unplaced Cargo List" : s ? "未積載貨物リスト" : "未装载清单") + "</td></tr>" + _0xe8a069.map(_0x2fe3c3 => "<tr class=\"detail-row\"><td class=\"cell-name\">" + Ee(_0x2fe3c3.name) + "</td><td class=\"text-rose-600\">" + Ee(_0x2fe3c3.reason) + "</td><td>" + _0x2fe3c3.count + "</td><td>-</td><td>-</td></tr>").join("");
  }
  let _0x3d3218 = "";
  if (_0x48028a && _0x48028a.weightBalance) {
    const _0x23ffff = _0x48028a.weightBalance;
    const _0x7dfd98 = Math.round(_0x23ffff.cg.x - _0x48028a.spec.l / 2);
    const _0x2b58fc = _0x23ffff.lengthRatio > 0.600001 || _0x23ffff.widthRatio > 0.600001;
    const _0x5bc3cc = l ? " / Door " : s ? " / ドア側 " : " / 门端 ";
    const _0x249c56 = l ? " (Heaviest half " : s ? "（最重半区画 " : "（最重半柜 ";
    const _0x3627e8 = l ? " · Left " : " · 左 ";
    const _0x2ed0d6 = l ? " / Right " : " / 右 ";
    const _0x3d8be3 = l ? " · Longitudinal CG offset " : s ? " · 前後重心偏向 " : " · 纵向重心偏移 ";
    const _0x309a25 = l ? "centered" : s ? "中央" : "居中";
    const _0x49532a = l ? "mm toward inside" : s ? "mm 奥寄り" : "mm 偏里端";
    const _0x101455 = l ? "mm toward door" : s ? "mm ドア寄り" : "mm 偏门端";
    _0x3d3218 = "<tr class=\"detail-row" + (_0x2b58fc ? " bg-rose-50" : "") + "\"><td class=\"cell-name\">" + (l ? "Weight Distribution" : s ? "重量配分" : "重量分布") + "</td><td colspan=\"4\">" + (l ? "Inside " : s ? "奥側 " : "里端 ") + O(_0x23ffff.innerWeight) + _0x5bc3cc + O(_0x23ffff.doorWeight) + " kg" + _0x249c56 + (_0x23ffff.lengthRatio * 100).toFixed(1) + "%)" + _0x3627e8 + O(_0x23ffff.leftWeight) + _0x2ed0d6 + O(_0x23ffff.rightWeight) + " kg" + _0x3d8be3 + (_0x7dfd98 === 0 ? _0x309a25 : Math.abs(_0x7dfd98) + (_0x7dfd98 < 0 ? _0x49532a : _0x101455)) + "</td></tr>";
  }
  _0xe872c5.innerHTML = _0x1037ea + "<tbody>" + _0x3d3218 + _0x2e9646 + "</tbody>";
  Re((_0x48028a ? _0x48028a.items.length : 0) + _0xe8a069.length);
}
let Ne;
let Ce;
let Ae;
let Fe;
let Oe;
document.addEventListener("click", _0x267f48 => {
  const _0x105b1d = _0x267f48.target.closest ? _0x267f48.target.closest(".help-dot") : null;
  document.querySelectorAll(".help-dot.open").forEach(_0x1e6a49 => {
    if (_0x1e6a49 !== _0x105b1d) {
      _0x1e6a49.classList.remove("open");
    }
  });
  if (_0x105b1d) {
    _0x267f48.preventDefault();
    _0x267f48.stopPropagation();
    _0x105b1d.classList.toggle("open");
  }
});
document.getElementById("btnDetailToggle").onclick = () => {
  m = !m;
  const _0x19269b = c && c.containers[u];
  Re((_0x19269b ? _0x19269b.items.length : 0) + (c ? Be().length : 0));
};
let ze;
let De;
let _e = null;
let je = null;
let qe = -1;
let Ue = [];
const Ge = new _0x290d4a.Vector3();
let Ve = null;
const Ye = new Map();
const Xe = new Map();
const Je = new Map();
const Qe = window.matchMedia("(prefers-color-scheme: dark)");
const Ke = () => Qe.matches ? {
  floor: 1124676,
  grid: 2770535,
  wall: 1454159,
  containerEdge: 8103641,
  cargoEdge: 14214904,
  hemiGround: 727596
} : {
  floor: 15331061,
  grid: 13884648,
  wall: 14674422,
  containerEdge: 6583435,
  cargoEdge: 988970,
  hemiGround: 14673904
};
const Ze = new Map();
function et(_0x12525c, _0x1fadc5, _0x1890a8 = "wall") {
  const _0x450f28 = Math.max(1, _0x12525c / 2400);
  const _0x2133d5 = Math.max(1, _0x1fadc5 / 3200);
  const _0x462530 = [Qe.matches ? "dark" : "light", _0x1890a8, _0x450f28.toFixed(2), _0x2133d5.toFixed(2)].join("|");
  if (Ze.has(_0x462530)) {
    return Ze.get(_0x462530);
  }
  const _0x2b1a90 = document.createElement("canvas");
  const _0x3fca9e = document.createElement("canvas");
  _0x2b1a90.width = _0x3fca9e.width = 256;
  _0x2b1a90.height = _0x3fca9e.height = 256;
  const _0x153fac = _0x2b1a90.getContext("2d");
  const _0x373438 = _0x3fca9e.getContext("2d");
  const _0x58acbd = Qe.matches;
  const _0x5bab44 = _0x1890a8 === "door" ? _0x58acbd ? [80, 54, 58] : [236, 205, 199] : _0x58acbd ? [43, 58, 75] : [220, 218, 207];
  for (let _0xa6c544 = 0; _0xa6c544 < _0x2b1a90.width; _0xa6c544++) {
    const _0x2f6645 = (Math.cos(_0xa6c544 / _0x2b1a90.width * Math.PI * 16) + 1) / 2;
    const _0x58bb37 = Math.pow(_0x2f6645, 0.72);
    const _0x3b309c = (_0x58bb37 - 0.5) * (_0x58acbd ? 12 : 16);
    const _0x4f9eef = _0x5bab44.map(_0x475c9f => Math.max(0, Math.min(255, Math.round(_0x475c9f + _0x3b309c))));
    _0x153fac.fillStyle = "rgb(" + _0x4f9eef[0] + "," + _0x4f9eef[1] + "," + _0x4f9eef[2] + ")";
    _0x153fac.fillRect(_0xa6c544, 0, 1, _0x2b1a90.height);
    const _0x5c3987 = Math.round(100 + _0x58bb37 * 100);
    _0x373438.fillStyle = "rgb(" + _0x5c3987 + "," + _0x5c3987 + "," + _0x5c3987 + ")";
    _0x373438.fillRect(_0xa6c544, 0, 1, _0x3fca9e.height);
  }
  _0x153fac.globalAlpha = _0x58acbd ? 0.08 : 0.05;
  for (let _0x35c17b = 0; _0x35c17b < 20; _0x35c17b++) {
    const _0x393ee7 = (_0x35c17b * 73 + 19) % 256;
    const _0x2791ae = (_0x35c17b * 47 + 31) % 220;
    const _0x4d6962 = 10 + _0x35c17b * 23 % 30;
    _0x153fac.fillStyle = _0x35c17b % 4 == 0 ? "#9a552f" : "#5b6570";
    _0x153fac.fillRect(_0x393ee7, _0x2791ae, 1, _0x4d6962);
  }
  _0x153fac.globalAlpha = _0x58acbd ? 0.1 : 0.06;
  for (let _0x10f8cf = 20; _0x10f8cf < 256; _0x10f8cf += 48) {
    for (let _0x3a9942 = 16; _0x3a9942 < 256; _0x3a9942 += 32) {
      _0x153fac.beginPath();
      _0x153fac.arc(_0x3a9942, _0x10f8cf, 1.1, 0, Math.PI * 2);
      _0x153fac.fillStyle = _0x58acbd ? "#b3c1cc" : "#6b7280";
      _0x153fac.fill();
    }
  }
  _0x153fac.globalAlpha = 1;
  const _0x39da69 = new _0x290d4a.CanvasTexture(_0x2b1a90);
  const _0x5368cf = new _0x290d4a.CanvasTexture(_0x3fca9e);
  for (const _0x290f8e of [_0x39da69, _0x5368cf]) {
    _0x290f8e.wrapS = _0x290d4a.RepeatWrapping;
    _0x290f8e.wrapT = _0x290d4a.RepeatWrapping;
    _0x290f8e.repeat.set(_0x450f28, _0x2133d5);
    _0x290f8e.anisotropy = 8;
  }
  _0x39da69.colorSpace = _0x290d4a.SRGBColorSpace;
  const _0x38fe15 = {
    map: _0x39da69,
    bumpMap: _0x5368cf
  };
  Ze.set(_0x462530, _0x38fe15);
  return _0x38fe15;
}
function tt() {
  document.getElementById("pickInfo").classList.add("hidden");
  if (qe !== -1) {
    qe = -1;
    ht(u);
  }
}
function nt() {
  if (!c || me) {
    return;
  }
  const _0x29db1d = c.containers[u];
  const _0x1be4ae = _0x29db1d.items[qe];
  if (!_0x1be4ae) {
    return;
  }
  if (!1 === _0x1be4ae.allowRotate || _0x1be4ae.faceLock) {
    alert("该货物的朝向或托盘进叉方向已锁定，不能旋转");
    return;
  }
  const _0x1fcb22 = K({
    ..._0x29db1d,
    items: _0x29db1d.items.map((_0x3eb4e0, _0x58907d) => _0x58907d === qe ? {
      ..._0x3eb4e0,
      L: _0x3eb4e0.W,
      W: _0x3eb4e0.L
    } : _0x3eb4e0)
  }, c.spec, c.gap);
  if (_0x1fcb22.ok) {
    _0x29db1d.items = _0x1fcb22.items;
    _0x29db1d.warnings = [];
    se(_0x29db1d, c.spec, c.gap, c.interiorVol, c.maxLoad);
    c.manualEdited = true;
    c.orderComparison = [];
    delete c._plans;
    ht(u);
    He();
    Pe();
    Ie();
    ot(document.getElementById("canvas3d"), _0x29db1d.items[qe]);
  } else {
    alert("旋转未生效：" + _0x1fcb22.errors.join("；"));
  }
}
function at() {
  if (!c || me) {
    return;
  }
  const _0x4984f5 = c.containers[u];
  const _0x4b199d = _0x4984f5.items[qe];
  if (!_0x4b199d) {
    return;
  }
  const _0x3f721d = K({
    ..._0x4984f5,
    items: _0x4984f5.items.filter((_0x4ad77b, _0x3c14f0) => _0x3c14f0 !== qe)
  }, c.spec, c.gap);
  if (_0x3f721d.ok) {
    if (confirm("确认从装载方案中移除该箱子？它将进入未装载清单。")) {
      _0x4984f5.items = _0x3f721d.items;
      _0x4984f5.usedVol = _0x3f721d.usedVol;
      _0x4984f5.usedWeight = _0x3f721d.usedWeight;
      _0x4984f5.warnings = [];
      se(_0x4984f5, c.spec, c.gap, c.interiorVol, c.maxLoad);
      c.unplaced.push({
        ..._0x4b199d,
        reason: "手动从装载方案移除"
      });
      c.manualEdited = true;
      c.orderComparison = [];
      delete c._plans;
      qe = -1;
      document.getElementById("pickInfo").classList.add("hidden");
      ht(u);
      Pe();
      He();
      Ie();
      Te();
    }
  } else {
    alert("删除未生效：" + _0x3f721d.errors.join("；"));
  }
}
function ot(_0x1cf6b4, _0x45b60f) {
  const _0x3b89fc = document.getElementById("pickInfo");
  const _0x817ba2 = _0x45b60f.refId ? d.find(_0x437bc4 => _0x437bc4.id == _0x45b60f.refId) : null;
  const _0x36c2b2 = _0x45b60f.isPallet && _0x817ba2 && _0x817ba2.palletL && _0x817ba2.palletW && _0x817ba2.l && _0x817ba2.w ? (() => {
    const _0x1fce8b = bt(_0x817ba2.palletL, _0x817ba2.palletW, _0x817ba2.l, _0x817ba2.w, _0x817ba2.palletPerLayer);
    if (_0x1fce8b && _0x1fce8b.n) {
      return "\n          <div class=\"text-[11px] text-slate-200 mt-2 mb-1\"><b>打托方案（俯视图）</b> · " + vt(_0x817ba2) + "</div>\n          <div class=\"bg-white border border-amber-200 rounded p-1.5 inline-block\">" + Lt(_0x1fce8b, +_0x817ba2.palletL, +_0x817ba2.palletW, {
        size: 200
      }) + "</div>\n          <div class=\"flex items-center gap-3 text-[10px] text-slate-400 mt-1\">\n            <span class=\"inline-flex items-center gap-1\"><span class=\"inline-block w-2.5 h-2.5 rounded\" style=\"background:#fef3c7;border:1px solid #d97706\"></span>朝向A（" + _0x1fce8b.oA[0] + "×" + _0x1fce8b.oA[1] + "）</span>\n            " + (_0x1fce8b.rB > 0 ? "<span class=\"inline-flex items-center gap-1\"><span class=\"inline-block w-2.5 h-2.5 rounded\" style=\"background:#dbeafe;border:1px solid #2563eb\"></span>朝向B（" + _0x1fce8b.oB[0] + "×" + _0x1fce8b.oB[1] + "）</span>" : "") + "\n          </div>";
    } else {
      return "";
    }
  })() : "";
  _0x3b89fc.innerHTML = "\n    <b>" + _0x45b60f.name + "</b><br>\n    尺寸 " + _0x45b60f.L + "×" + _0x45b60f.W + "×" + _0x45b60f.H + "mm · " + (_0x45b60f.isPallet ? "托盘" : "纸箱") + (_0x45b60f.sideTop ? " · 侧放(仅顶层)" : "") + "<br>\n    坐标 (" + _0x45b60f.x.toFixed(0) + "," + _0x45b60f.y.toFixed(0) + "," + _0x45b60f.z.toFixed(0) + ")<br>\n    数量 " + _0x45b60f.count + " · 分组 " + (_0x45b60f.group || "-") + "\n    " + _0x36c2b2 + "\n    <div class=\"pop-btns mt-2\">\n      " + (!1 === _0x45b60f.allowRotate ? "" : "<button id=\"popRotate\" title=\"交换该箱的长/宽，90°旋转\">旋转90°</button>") + "\n      <button id=\"popDelete\" class=\"del\" title=\"从方案中删除该实例\">删除</button>\n      <button id=\"popClose\" class=\"x\">×</button>\n    </div>";
  _0x3b89fc.classList.remove("hidden");
  const _0x382460 = _0x3b89fc.querySelector("#popRotate");
  if (_0x382460) {
    _0x382460.addEventListener("click", nt);
  }
  _0x3b89fc.querySelector("#popDelete").addEventListener("click", at);
  _0x3b89fc.querySelector("#popClose").addEventListener("click", tt);
  if (Pt()) {
    _0x3b89fc.style.left = "";
    _0x3b89fc.style.top = "";
    _0x3b89fc.style.bottom = "";
    return;
  }
  const _0x18906d = (_0x3b89fc.offsetParent || document.getElementById("canvasWrap") || document.getElementById("threeArea")).getBoundingClientRect();
  const _0xe282e4 = _0x1cf6b4.getBoundingClientRect();
  _0x3b89fc.style.top = "auto";
  _0x3b89fc.style.left = Math.max(12, Math.round(_0xe282e4.left - _0x18906d.left + 12)) + "px";
  _0x3b89fc.style.bottom = Math.max(12, Math.round(_0x18906d.bottom - _0xe282e4.bottom + 12)) + "px";
}
function lt() {
  if (!Ue.length || !Ae) {
    return;
  }
  const _0x5bb3bb = Ae.position;
  for (let _0x3290ad = 0; _0x3290ad < Ue.length; _0x3290ad++) {
    const _0x390116 = Ue[_0x3290ad];
    if (!_0x390116.mesh || !_0x390116.mesh.material) {
      continue;
    }
    Ge.subVectors(_0x5bb3bb, _0x390116.center).normalize();
    const _0x45754a = Ge.dot(_0x390116.normal);
    let _0x5cbc7f = _0x390116.baseOpacity;
    if (_0x45754a > 0.05) {
      const _0x1b5f2f = Math.min(1, (_0x45754a - 0.05) / 0.5);
      _0x5cbc7f = _0x390116.baseOpacity * (1 - _0x1b5f2f) + _0x1b5f2f * 0.01;
    }
    _0x390116.mesh.material.opacity += (_0x5cbc7f - _0x390116.mesh.material.opacity) * 0.18;
  }
}
function st(_0x40134f, _0xaeb63f, _0x38694e, _0x5243e2 = null) {
  const _0x4def77 = _0x5243e2 !== null ? _0x5243e2 : Math.max(2.5, Math.min(7, Math.min(_0x40134f, _0xaeb63f, _0x38694e) * 0.018));
  const _0x46cd62 = Math.round(_0x40134f) + "_" + Math.round(_0xaeb63f) + "_" + Math.round(_0x38694e) + "_" + _0x4def77.toFixed(1);
  if (Ye.has(_0x46cd62)) {
    return Ye.get(_0x46cd62);
  }
  const _0x4c8bab = new _0x279353(_0x40134f, _0xaeb63f, _0x38694e, 2, _0x4def77);
  Ye.set(_0x46cd62, _0x4c8bab);
  return _0x4c8bab;
}
function it(_0x54e2c1, _0x506eed, _0x202994) {
  const _0x36d637 = Math.round(_0x54e2c1) + "_" + Math.round(_0x506eed) + "_" + Math.round(_0x202994);
  if (Xe.has(_0x36d637)) {
    return Xe.get(_0x36d637);
  }
  const _0x871e54 = new _0x290d4a.BoxGeometry(_0x54e2c1, _0x506eed, _0x202994);
  const _0x1a5f68 = new _0x290d4a.EdgesGeometry(_0x871e54);
  _0x871e54.dispose();
  Xe.set(_0x36d637, _0x1a5f68);
  return _0x1a5f68;
}
function rt(_0x41c60e, _0x15405b = 0.4, _0x14dde4 = 0.08) {
  const _0x2ffa7b = _0x41c60e + "_" + _0x15405b + "_" + _0x14dde4;
  if (Je.has(_0x2ffa7b)) {
    return Je.get(_0x2ffa7b);
  }
  const _0x3bad6b = new _0x290d4a.MeshStandardMaterial({
    color: _0x41c60e,
    roughness: _0x15405b,
    metalness: _0x14dde4,
    envMapIntensity: 0.35
  });
  Je.set(_0x2ffa7b, _0x3bad6b);
  return _0x3bad6b;
}
Qe.addEventListener("change", () => {
  if (De) {
    De.groundColor.set(Ke().hemiGround);
  }
  if (_e) {
    _e.color.set(Qe.matches ? 9684477 : 10859772);
  }
  if (c && c.containers.length) {
    ht(u);
  }
});
document.getElementById("shadeToggle").addEventListener("change", () => {
  if (c && c.containers.length) {
    ht(u);
  }
});
const dt = new Map();
function ct(_0x1586da) {
  const _0x523fe5 = String(_0x1586da || "未命名货物");
  if (dt.has(_0x523fe5)) {
    return dt.get(_0x523fe5);
  }
  const _0x4acf6c = document.createElement("canvas");
  _0x4acf6c.width = 512;
  _0x4acf6c.height = 144;
  const _0x25e37c = _0x4acf6c.getContext("2d");
  _0x25e37c.clearRect(0, 0, _0x4acf6c.width, _0x4acf6c.height);
  _0x25e37c.font = "700 52px system-ui, \"Microsoft YaHei\", -apple-system, sans-serif";
  _0x25e37c.textAlign = "center";
  _0x25e37c.textBaseline = "middle";
  const _0xe9bba6 = function (_0x13d8c1, _0x2a5287, _0x1fba84) {
    const _0x2bfa3a = String(_0x2a5287 || "未命名货物").trim() || "未命名货物";
    if (_0x13d8c1.measureText(_0x2bfa3a).width <= _0x1fba84) {
      return _0x2bfa3a;
    }
    const _0x4ae158 = Array.from(_0x2bfa3a);
    while (_0x4ae158.length > 1 && _0x13d8c1.measureText(_0x4ae158.join("") + "…").width > _0x1fba84) {
      _0x4ae158.pop();
    }
    return _0x4ae158.join("") + "…";
  }(_0x25e37c, _0x523fe5, 460);
  _0x25e37c.shadowColor = "rgba(0, 0, 0, 0.75)";
  _0x25e37c.shadowBlur = 6;
  _0x25e37c.shadowOffsetX = 0;
  _0x25e37c.shadowOffsetY = 1;
  _0x25e37c.strokeStyle = "rgba(15, 23, 42, 0.88)";
  _0x25e37c.lineWidth = 6;
  _0x25e37c.lineJoin = "round";
  _0x25e37c.strokeText(_0xe9bba6, 256, 72);
  _0x25e37c.shadowBlur = 0;
  _0x25e37c.fillStyle = "#ffffff";
  _0x25e37c.fillText(_0xe9bba6, 256, 72);
  const _0x55437b = new _0x290d4a.CanvasTexture(_0x4acf6c);
  _0x55437b.anisotropy = 4;
  _0x55437b.colorSpace = _0x290d4a.SRGBColorSpace;
  const _0x3acd17 = new _0x290d4a.MeshBasicMaterial({
    map: _0x55437b,
    transparent: !0,
    depthWrite: !1,
    polygonOffset: !0,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: _0x290d4a.DoubleSide
  });
  dt.set(_0x523fe5, _0x3acd17);
  return _0x3acd17;
}
const ut = new Map();
function mt(_0x16c9ea, _0x5bdcc5) {
  const _0x4b978e = 512 / 144;
  let _0x1153f9 = Math.min(_0x16c9ea.L * 0.82, 1100);
  let _0xf6f8c3 = _0x1153f9 / _0x4b978e;
  if (_0xf6f8c3 > _0x16c9ea.W * 0.62) {
    _0xf6f8c3 = _0x16c9ea.W * 0.62;
    _0x1153f9 = _0xf6f8c3 * _0x4b978e;
  }
  if (!(_0x1153f9 > 0) || !(_0xf6f8c3 > 0)) {
    return;
  }
  const _0x3c7b8f = new _0x290d4a.Mesh(function (_0x15551e, _0x576d56) {
    const _0x41b24e = Math.round(_0x15551e) + "_" + Math.round(_0x576d56);
    if (ut.has(_0x41b24e)) {
      return ut.get(_0x41b24e);
    }
    const _0x32cc1d = new _0x290d4a.PlaneGeometry(_0x15551e, _0x576d56);
    ut.set(_0x41b24e, _0x32cc1d);
    return _0x32cc1d;
  }(_0x1153f9, _0xf6f8c3), ct(_0x16c9ea.name));
  _0x3c7b8f.rotation.x = -Math.PI / 2;
  _0x3c7b8f.position.set(_0x16c9ea.x + _0x16c9ea.L / 2, _0x16c9ea.z + _0x16c9ea.H + Math.max(1, _0x16c9ea.H * 0.002), _0x16c9ea.y + _0x16c9ea.W / 2);
  _0x3c7b8f.renderOrder = 3;
  _0x3c7b8f.userData = Object.assign({}, _0x16c9ea, {
    boxIdx: _0x5bdcc5,
    part: "nameLabel"
  });
  Ce.add(_0x3c7b8f);
}
function ht(_0x38abec, _0x492731 = 16498468) {
  if (!Ne) {
    (function () {
      const _0x20d47d = document.getElementById("canvas3d");
      const _0x13432b = _0x20d47d.clientWidth || 800;
      const _0x54670a = _0x20d47d.clientHeight || 440;
      Ne = new _0x290d4a.WebGLRenderer({
        canvas: _0x20d47d,
        antialias: true,
        preserveDrawingBuffer: true,
        alpha: true
      });
      Ne.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      Ne.setSize(_0x13432b, _0x54670a, false);
      Ne.shadowMap.enabled = true;
      Ne.shadowMap.type = _0x290d4a.PCFSoftShadowMap;
      const _0x49e118 = new _0x290d4a.PMREMGenerator(Ne);
      _0x49e118.compileEquirectangularShader();
      const _0x31dec5 = new _0x2f6f0f(Ne);
      const _0x50adc5 = _0x49e118.fromScene(_0x31dec5, 0.04).texture;
      _0x49e118.dispose();
      _0x31dec5.dispose();
      Ce = new _0x290d4a.Scene();
      Ce.background = null;
      Ce.environment = _0x50adc5;
      Ae = new _0x290d4a.PerspectiveCamera(50, _0x13432b / _0x54670a, 1, 200000);
      Fe = new _0x3d8b5d(Ae, Ne.domElement);
      Fe.enableDamping = true;
      Fe.dampingFactor = 0.08;
      Fe.maxPolarAngle = Math.PI * 0.495;
      Oe = new _0x290d4a.Raycaster();
      _0x20d47d.addEventListener("contextmenu", _0x4a5a3e => _0x4a5a3e.preventDefault());
      De = new _0x290d4a.HemisphereLight(16317180, Ke().hemiGround, 0.45);
      Ce.add(De);
      ze = new _0x290d4a.DirectionalLight(16777215, 1.45);
      ze.castShadow = true;
      ze.shadow.mapSize.set(2048, 2048);
      ze.shadow.bias = -0.0001;
      ze.shadow.normalBias = 1.6;
      Ce.add(ze);
      Ce.add(ze.target);
      _e = new _0x290d4a.DirectionalLight(Qe.matches ? 8103641 : 9680088, 0.25);
      Ce.add(_e);
      Ce.add(_e.target);
      Ne.setAnimationLoop(() => {
        Fe.update();
        lt();
        Ne.render(Ce, Ae);
      });
      window.addEventListener("resize", () => {
        if (Ne) {
          const _0x1e1cf2 = Ne.domElement;
          const _0x1297ae = _0x1e1cf2.clientWidth || 800;
          const _0xebebc2 = _0x1e1cf2.clientHeight || 440;
          Ne.setSize(_0x1297ae, _0xebebc2, false);
          Ae.aspect = _0x1297ae / _0xebebc2;
          Ae.updateProjectionMatrix();
        }
      });
    })();
  }
  const _0x431e2d = Ne.domElement;
  const _0x3de996 = _0x431e2d.clientWidth || 800;
  const _0x4ac192 = _0x431e2d.clientHeight || 440;
  Ne.setSize(_0x3de996, _0x4ac192, !1);
  Ae.aspect = _0x3de996 / _0x4ac192;
  Ae.updateProjectionMatrix();
  (function () {
    Ue = [];
    Ye.clear();
    Xe.clear();
    Je.clear();
    ut.clear();
    const _0x4a0fa5 = new Set();
    const _0x32c186 = new Set();
    const _0x4a842a = new Set();
    const _0x48624a = new Set(dt.values());
    const _0x35c98a = new Set([...Ze.values()].flatMap(_0x456a7e => Object.values(_0x456a7e)));
    if (Ve) {
      _0x35c98a.add(Ve);
    }
    if (je) {
      _0x48624a.add(je.material);
      if (je.material.map) {
        _0x35c98a.add(je.material.map);
      }
    }
    for (const _0x702703 of _0x48624a) {
      if (_0x702703.map) {
        _0x35c98a.add(_0x702703.map);
      }
    }
    while (Ce.children.length > 5) {
      const _0x3a3f27 = Ce.children[Ce.children.length - 1];
      _0x3a3f27.traverse(_0x343c69 => {
        if (_0x343c69.geometry) {
          _0x4a0fa5.add(_0x343c69.geometry);
        }
        for (const _0x2ec56 of Array.isArray(_0x343c69.material) ? _0x343c69.material : [_0x343c69.material]) {
          if (_0x2ec56) {
            _0x32c186.add(_0x2ec56);
            for (const _0x2d9410 of Object.values(_0x2ec56)) {
              if (_0x2d9410 && _0x2d9410.isTexture) {
                _0x4a842a.add(_0x2d9410);
              }
            }
          }
        }
      });
      Ce.remove(_0x3a3f27);
    }
    for (const _0x448eaf of _0x4a0fa5) {
      _0x448eaf.dispose();
    }
    for (const _0x105a87 of _0x32c186) {
      if (!_0x48624a.has(_0x105a87)) {
        _0x105a87.dispose();
      }
    }
    for (const _0x3007d2 of _0x4a842a) {
      if (!_0x35c98a.has(_0x3007d2)) {
        _0x3007d2.dispose();
      }
    }
    while (dt.size > 256) {
      const _0x4e6f93 = dt.keys().next().value;
      const _0x446302 = dt.get(_0x4e6f93);
      if (_0x446302.map) {
        _0x446302.map.dispose();
      }
      _0x446302.dispose();
      dt.delete(_0x4e6f93);
    }
    while (Ze.size > 64) {
      const _0x4dd063 = Ze.keys().next().value;
      for (const _0x26d099 of Object.values(Ze.get(_0x4dd063))) {
        _0x26d099.dispose();
      }
      Ze.delete(_0x4dd063);
    }
  })();
  const _0x592538 = c.containers[_0x38abec];
  const _0x37bbc4 = c.spec;
  const _0x5c7e2c = _0x592538.items.length <= 2500;
  ze.castShadow = _0x5c7e2c;
  ze.position.set(_0x37bbc4.l * 1.05, _0x37bbc4.h * 2.35, _0x37bbc4.w * 1.6);
  ze.target.position.set(_0x37bbc4.l * 0.48, _0x37bbc4.h * 0.25, _0x37bbc4.w * 0.48);
  ze.target.updateMatrixWorld();
  _e.position.set(-_0x37bbc4.l * 0.45, _0x37bbc4.h * 1.3, -_0x37bbc4.w * 0.9);
  _e.target.position.set(_0x37bbc4.l * 0.48, _0x37bbc4.h * 0.25, _0x37bbc4.w * 0.48);
  _e.target.updateMatrixWorld();
  const _0x1aff7b = ze.shadow.camera;
  const _0x2e9945 = Math.sqrt(_0x37bbc4.l * _0x37bbc4.l + _0x37bbc4.w * _0x37bbc4.w + _0x37bbc4.h * _0x37bbc4.h) * 0.58;
  _0x1aff7b.left = -_0x2e9945;
  _0x1aff7b.right = _0x2e9945;
  _0x1aff7b.top = _0x2e9945;
  _0x1aff7b.bottom = -_0x2e9945;
  _0x1aff7b.near = 100;
  _0x1aff7b.far = _0x2e9945 * 6;
  _0x1aff7b.updateProjectionMatrix();
  const _0x548495 = Math.max(_0x37bbc4.l * 3.2, 32000);
  const _0x187908 = new _0x290d4a.GridHelper(_0x548495, 64, Qe.matches ? 3890050 : 9741240, Qe.matches ? 1451322 : 14870768);
  _0x187908.position.set(_0x37bbc4.l / 2, -54.6, _0x37bbc4.w / 2);
  _0x187908.material.transparent = !0;
  _0x187908.material.opacity = Qe.matches ? 0.32 : 0.42;
  _0x187908.material.depthWrite = !1;
  _0x187908.raycast = () => {};
  Ce.add(_0x187908);
  const _0x34fa3 = new _0x290d4a.Mesh(new _0x290d4a.PlaneGeometry(_0x548495, _0x548495), new _0x290d4a.ShadowMaterial({
    opacity: Qe.matches ? 0.38 : 0.22
  }));
  _0x34fa3.rotation.x = -Math.PI / 2;
  _0x34fa3.position.set(_0x37bbc4.l / 2, -55, _0x37bbc4.w / 2);
  _0x34fa3.receiveShadow = !0;
  _0x34fa3.raycast = () => {};
  Ce.add(_0x34fa3);
  const _0x2c6e00 = function () {
    if (Ve) {
      return Ve;
    }
    const _0x43f518 = document.createElement("canvas");
    _0x43f518.width = 1024;
    _0x43f518.height = 256;
    const _0xd49533 = _0x43f518.getContext("2d");
    _0xd49533.clearRect(0, 0, 1024, 256);
    const _0x59478d = [{
      alpha: 0.22,
      padX: 52,
      padY: 32,
      r: 36
    }, {
      alpha: 0.35,
      padX: 36,
      padY: 22,
      r: 26
    }, {
      alpha: 0.45,
      padX: 20,
      padY: 12,
      r: 16
    }];
    for (const _0x3e9947 of _0x59478d) {
      _0xd49533.fillStyle = "rgba(0, 0, 0, " + _0x3e9947.alpha + ")";
      const _0x2f7f7d = _0x3e9947.padX;
      const _0x276758 = _0x3e9947.padY;
      const _0x1b227e = 1024 - _0x3e9947.padX * 2;
      const _0x134a18 = 256 - _0x3e9947.padY * 2;
      const _0x36654b = _0x3e9947.r;
      _0xd49533.beginPath();
      _0xd49533.moveTo(_0x2f7f7d + _0x36654b, _0x276758);
      _0xd49533.lineTo(_0x2f7f7d + _0x1b227e - _0x36654b, _0x276758);
      _0xd49533.quadraticCurveTo(_0x2f7f7d + _0x1b227e, _0x276758, _0x2f7f7d + _0x1b227e, _0x276758 + _0x36654b);
      _0xd49533.lineTo(_0x2f7f7d + _0x1b227e, _0x276758 + _0x134a18 - _0x36654b);
      _0xd49533.quadraticCurveTo(_0x2f7f7d + _0x1b227e, _0x276758 + _0x134a18, _0x2f7f7d + _0x1b227e - _0x36654b, _0x276758 + _0x134a18);
      _0xd49533.lineTo(_0x2f7f7d + _0x36654b, _0x276758 + _0x134a18);
      _0xd49533.quadraticCurveTo(_0x2f7f7d, _0x276758 + _0x134a18, _0x2f7f7d, _0x276758 + _0x134a18 - _0x36654b);
      _0xd49533.lineTo(_0x2f7f7d, _0x276758 + _0x36654b);
      _0xd49533.quadraticCurveTo(_0x2f7f7d, _0x276758, _0x2f7f7d + _0x36654b, _0x276758);
      _0xd49533.closePath();
      _0xd49533.fill();
    }
    Ve = new _0x290d4a.CanvasTexture(_0x43f518);
    Ve.colorSpace = _0x290d4a.SRGBColorSpace;
    return Ve;
  }();
  const _0x222ce8 = new _0x290d4a.Mesh(new _0x290d4a.PlaneGeometry(_0x37bbc4.l * 1.06, _0x37bbc4.w * 1.2), new _0x290d4a.MeshBasicMaterial({
    map: _0x2c6e00,
    transparent: !0,
    opacity: Qe.matches ? 0.85 : 0.62,
    depthWrite: !1
  }));
  _0x222ce8.rotation.x = -Math.PI / 2;
  _0x222ce8.position.set(_0x37bbc4.l / 2, -54.2, _0x37bbc4.w / 2);
  _0x222ce8.raycast = () => {};
  Ce.add(_0x222ce8);
  const _0x4787ff = function (_0x4c8bbb, _0x235b82) {
    const _0x31fced = Math.max(1, _0x4c8bbb / 3200);
    const _0x1d308d = Math.max(1, _0x235b82 / 900);
    const _0x40a02d = ["floor", Qe.matches ? "dark" : "light", _0x31fced.toFixed(2), _0x1d308d.toFixed(2)].join("|");
    if (Ze.has(_0x40a02d)) {
      return Ze.get(_0x40a02d);
    }
    const _0xb3414b = document.createElement("canvas");
    const _0x2f1758 = document.createElement("canvas");
    _0xb3414b.width = _0x2f1758.width = 512;
    _0xb3414b.height = _0x2f1758.height = 256;
    const _0x53d1c5 = _0xb3414b.getContext("2d");
    const _0xd68b57 = _0x2f1758.getContext("2d");
    const _0x28cf14 = Qe.matches;
    _0x53d1c5.fillStyle = _0x28cf14 ? "#263443" : "#8c755a";
    _0x53d1c5.fillRect(0, 0, _0xb3414b.width, _0xb3414b.height);
    _0xd68b57.fillStyle = "#8f8f8f";
    _0xd68b57.fillRect(0, 0, _0x2f1758.width, _0x2f1758.height);
    const _0x2e59ba = 64;
    for (let _0x34f8f9 = 0; _0x34f8f9 < _0xb3414b.height; _0x34f8f9 += _0x2e59ba) {
      _0x53d1c5.fillStyle = _0x28cf14 ? _0x34f8f9 / _0x2e59ba % 2 ? "#2c3b49" : "#314150" : _0x34f8f9 / _0x2e59ba % 2 ? "#927a5d" : "#a18968";
      _0x53d1c5.fillRect(0, _0x34f8f9, _0xb3414b.width, 61);
      _0x53d1c5.fillStyle = _0x28cf14 ? "rgba(7,17,31,.55)" : "rgba(58,42,27,.38)";
      _0x53d1c5.fillRect(0, _0x34f8f9 + _0x2e59ba - 3, _0xb3414b.width, 3);
      _0xd68b57.fillStyle = "#424242";
      _0xd68b57.fillRect(0, _0x34f8f9 + _0x2e59ba - 3, _0x2f1758.width, 3);
      for (let _0x35f5a2 = 0; _0x35f5a2 < 32; _0x35f5a2++) {
        const _0x19fa22 = (_0x35f5a2 * 83 + _0x34f8f9 * 3) % 512;
        const _0x405271 = _0x34f8f9 + 8 + _0x35f5a2 * 17 % 48;
        const _0x50671f = 12 + _0x35f5a2 * 31 % 58;
        _0x53d1c5.strokeStyle = _0x28cf14 ? "rgba(183,199,214,.08)" : "rgba(63,42,24,.16)";
        _0x53d1c5.lineWidth = 1;
        _0x53d1c5.beginPath();
        _0x53d1c5.moveTo(_0x19fa22, _0x405271);
        _0x53d1c5.quadraticCurveTo(_0x19fa22 + _0x50671f / 2, _0x405271 + _0x35f5a2 % 3 - 1, _0x19fa22 + _0x50671f, _0x405271);
        _0x53d1c5.stroke();
      }
    }
    const _0x346840 = new _0x290d4a.CanvasTexture(_0xb3414b);
    const _0x2e3f31 = new _0x290d4a.CanvasTexture(_0x2f1758);
    for (const _0x34df6f of [_0x346840, _0x2e3f31]) {
      _0x34df6f.wrapS = _0x290d4a.RepeatWrapping;
      _0x34df6f.wrapT = _0x290d4a.RepeatWrapping;
      _0x34df6f.repeat.set(_0x31fced, _0x1d308d);
      _0x34df6f.anisotropy = 8;
    }
    _0x346840.colorSpace = _0x290d4a.SRGBColorSpace;
    const _0x8899db = {
      map: _0x346840,
      bumpMap: _0x2e3f31
    };
    Ze.set(_0x40a02d, _0x8899db);
    return _0x8899db;
  }(_0x37bbc4.l, _0x37bbc4.w);
  const _0x520850 = new _0x290d4a.MeshStandardMaterial({
    map: _0x4787ff.map,
    bumpMap: _0x4787ff.bumpMap,
    bumpScale: 5,
    roughness: 0.85,
    metalness: 0.05
  });
  const _0xb5832e = new _0x290d4a.Mesh(new _0x290d4a.PlaneGeometry(_0x37bbc4.l, _0x37bbc4.w), _0x520850);
  _0xb5832e.rotation.x = -Math.PI / 2;
  _0xb5832e.position.set(_0x37bbc4.l / 2, 0, _0x37bbc4.w / 2);
  _0xb5832e.receiveShadow = !0;
  _0xb5832e.raycast = () => {};
  Ce.add(_0xb5832e);
  const _0x3dc80b = new _0x290d4a.MeshStandardMaterial({
    color: Qe.matches ? 1976635 : 3359061,
    roughness: 0.7,
    metalness: 0.3
  });
  const _0x19531f = new _0x290d4a.Mesh(new _0x290d4a.BoxGeometry(_0x37bbc4.l, 45, _0x37bbc4.w), _0x3dc80b);
  _0x19531f.position.set(_0x37bbc4.l / 2, -22.5, _0x37bbc4.w / 2);
  _0x19531f.receiveShadow = !0;
  _0x19531f.castShadow = !0;
  _0x19531f.raycast = () => {};
  Ce.add(_0x19531f);
  const _0x1f5033 = function (_0x405ba9, _0x29ba81, _0x115bb0) {
    const _0x173162 = [];
    for (let _0x27e76c = _0x115bb0; _0x27e76c < _0x405ba9 - 0.5; _0x27e76c += _0x115bb0) {
      _0x173162.push(_0x27e76c, 0, 0, _0x27e76c, 0, _0x29ba81);
    }
    for (let _0x36dbb7 = _0x115bb0; _0x36dbb7 < _0x29ba81 - 0.5; _0x36dbb7 += _0x115bb0) {
      _0x173162.push(0, 0, _0x36dbb7, _0x405ba9, 0, _0x36dbb7);
    }
    const _0x3f2032 = new _0x290d4a.BufferGeometry();
    _0x3f2032.setAttribute("position", new _0x290d4a.Float32BufferAttribute(_0x173162, 3));
    return new _0x290d4a.LineSegments(_0x3f2032, new _0x290d4a.LineBasicMaterial({
      color: Ke().grid,
      transparent: !0,
      opacity: 0.65
    }));
  }(_0x37bbc4.l, _0x37bbc4.w, 1000);
  _0x1f5033.position.y = 0.6;
  _0x1f5033.raycast = () => {};
  Ce.add(_0x1f5033);
  Ue = [];
  const _0x42b8f3 = (_0x725bfc, _0x20aff8, _0x290a4b, _0x45c073, _0xa82368, _0x505610, _0x285b69 = "wall", _0x466458 = 0.08) => {
    const _0x232a1c = et(_0x725bfc, _0x20aff8, _0x285b69);
    const _0x2bb776 = new _0x290d4a.MeshPhysicalMaterial({
      color: Qe.matches ? 9741240 : 13751771,
      map: _0x232a1c.map,
      bumpMap: _0x232a1c.bumpMap,
      bumpScale: 2.5,
      roughness: 0.28,
      metalness: 0.16,
      transmission: 0.92,
      ior: 1.15,
      transparent: !0,
      opacity: _0x466458,
      depthWrite: !1,
      side: _0x290d4a.DoubleSide
    });
    const _0x3dc652 = new _0x290d4a.Mesh(new _0x290d4a.PlaneGeometry(_0x725bfc, _0x20aff8), _0x2bb776);
    if (_0x45c073) {
      _0x3dc652.rotation.y = _0x45c073;
    }
    if (_0xa82368) {
      _0x3dc652.rotation.x = _0xa82368;
    }
    _0x3dc652.position.copy(_0x290a4b);
    _0x3dc652.raycast = () => {};
    Ce.add(_0x3dc652);
    Ue.push({
      mesh: _0x3dc652,
      normal: _0x505610.clone().normalize(),
      center: _0x290a4b.clone(),
      baseOpacity: _0x466458
    });
    return _0x3dc652;
  };
  _0x42b8f3(_0x37bbc4.w, _0x37bbc4.h, new _0x290d4a.Vector3(0, _0x37bbc4.h / 2, _0x37bbc4.w / 2), Math.PI / 2, 0, new _0x290d4a.Vector3(-1, 0, 0), "wall", 0.08);
  _0x42b8f3(_0x37bbc4.l, _0x37bbc4.h, new _0x290d4a.Vector3(_0x37bbc4.l / 2, _0x37bbc4.h / 2, 0), 0, 0, new _0x290d4a.Vector3(0, 0, -1), "wall", 0.08);
  _0x42b8f3(_0x37bbc4.l, _0x37bbc4.h, new _0x290d4a.Vector3(_0x37bbc4.l / 2, _0x37bbc4.h / 2, _0x37bbc4.w), Math.PI, 0, new _0x290d4a.Vector3(0, 0, 1), "wall", 0.08);
  _0x42b8f3(_0x37bbc4.l, _0x37bbc4.w, new _0x290d4a.Vector3(_0x37bbc4.l / 2, _0x37bbc4.h, _0x37bbc4.w / 2), 0, Math.PI / 2, new _0x290d4a.Vector3(0, 1, 0), "wall", 0.05);
  (function (_0x556643) {
    const _0x366c3d = Math.max(68, Math.min(100, _0x556643.w * 0.038));
    const _0x18858a = Math.max(50, Math.min(78, _0x556643.w * 0.028));
    const _0x3f0d08 = new _0x290d4a.MeshStandardMaterial({
      color: Qe.matches ? 4674921 : 6583435,
      roughness: 0.45,
      metalness: 0.65
    });
    const _0x2953da = new _0x290d4a.MeshStandardMaterial({
      color: Qe.matches ? 3359061 : 4674921,
      roughness: 0.5,
      metalness: 0.75
    });
    const _0x2262ba = (_0x14ff58, _0x23ac13, _0x4276b1, _0x11e87c, _0x3ef9b0) => {
      const _0x4cd29b = new _0x290d4a.Mesh(_0x14ff58, _0x23ac13);
      _0x4cd29b.position.set(_0x4276b1, _0x11e87c, _0x3ef9b0);
      _0x4cd29b.castShadow = !0;
      _0x4cd29b.receiveShadow = !0;
      _0x4cd29b.raycast = () => {};
      Ce.add(_0x4cd29b);
      return _0x4cd29b;
    };
    const _0x3b0ca2 = new _0x290d4a.BoxGeometry(_0x366c3d, _0x556643.h, _0x366c3d);
    for (const _0x14f999 of [0, _0x556643.l]) {
      for (const _0x1abbd8 of [0, _0x556643.w]) {
        _0x2262ba(_0x3b0ca2, _0x3f0d08, _0x14f999, _0x556643.h / 2, _0x1abbd8);
      }
    }
    const _0x17fe36 = _0x366c3d * 1.35;
    const _0x2f2991 = Math.min(110, _0x556643.h * 0.048);
    const _0xf33616 = new _0x290d4a.BoxGeometry(_0x17fe36, _0x2f2991, _0x17fe36);
    for (const _0x3699db of [0, _0x556643.l]) {
      for (const _0x43edb1 of [0, _0x556643.w]) {
        _0x2262ba(_0xf33616, _0x2953da, _0x3699db, -_0x2f2991 / 2 + 5, _0x43edb1);
        _0x2262ba(_0xf33616, _0x2953da, _0x3699db, _0x556643.h + _0x2f2991 / 2 - 5, _0x43edb1);
      }
    }
    const _0x15042 = new _0x290d4a.BoxGeometry(_0x556643.l, _0x18858a, _0x366c3d);
    for (const _0x2b21ec of [0, _0x556643.w]) {
      _0x2262ba(_0x15042, _0x3f0d08, _0x556643.l / 2, _0x556643.h + _0x18858a / 2, _0x2b21ec);
    }
    const _0x3fdba3 = new _0x290d4a.BoxGeometry(_0x366c3d, _0x18858a, _0x556643.w);
    for (const _0x20b70b of [0, _0x556643.l]) {
      _0x2262ba(_0x3fdba3, _0x3f0d08, _0x20b70b, _0x556643.h + _0x18858a / 2, _0x556643.w / 2);
    }
    const _0x4ae55e = new _0x290d4a.BoxGeometry(_0x556643.l, _0x18858a, _0x366c3d);
    for (const _0x490c6b of [0, _0x556643.w]) {
      _0x2262ba(_0x4ae55e, _0x3f0d08, _0x556643.l / 2, -_0x18858a / 2, _0x490c6b);
    }
    const _0x220985 = new _0x290d4a.BoxGeometry(_0x366c3d, _0x18858a, _0x556643.w);
    for (const _0x4f8fa6 of [0, _0x556643.l]) {
      _0x2262ba(_0x220985, _0x3f0d08, _0x4f8fa6, -_0x18858a / 2, _0x556643.w / 2);
    }
    const _0xa41011 = Math.max(8, Math.min(22, Math.round(_0x556643.l / 800)));
    const _0xa88971 = _0x556643.l / _0xa41011;
    const _0x176c90 = new _0x290d4a.BoxGeometry(_0x366c3d * 0.6, _0x18858a * 0.7, _0x556643.w - _0x366c3d);
    for (let _0x27d247 = 1; _0x27d247 < _0xa41011; _0x27d247++) {
      _0x2262ba(_0x176c90, _0x2953da, _0x27d247 * _0xa88971, -_0x18858a / 2, _0x556643.w / 2);
    }
  })(_0x37bbc4);
  (function (_0x1f7aa9) {
    const _0x339c2a = _0x1f7aa9.l + 2;
    const _0x4edaeb = et(_0x1f7aa9.w / 2, _0x1f7aa9.h, "door");
    const _0x4a3cb8 = new _0x290d4a.MeshPhysicalMaterial({
      color: 16758207,
      map: _0x4edaeb.map,
      bumpMap: _0x4edaeb.bumpMap,
      bumpScale: 3,
      roughness: 0.32,
      metalness: 0.22,
      transmission: 0.9,
      ior: 1.15,
      transparent: !0,
      opacity: 0.09,
      depthWrite: !1,
      side: _0x290d4a.DoubleSide
    });
    for (const _0x34ad60 of [_0x1f7aa9.w / 4, _0x1f7aa9.w * 3 / 4]) {
      const _0x5b78e8 = new _0x290d4a.Mesh(new _0x290d4a.PlaneGeometry(_0x1f7aa9.w / 2, _0x1f7aa9.h), _0x4a3cb8);
      _0x5b78e8.rotation.y = Math.PI / 2;
      _0x5b78e8.position.set(_0x339c2a, _0x1f7aa9.h / 2, _0x34ad60);
      _0x5b78e8.raycast = () => {};
      Ce.add(_0x5b78e8);
      Ue.push({
        mesh: _0x5b78e8,
        normal: new _0x290d4a.Vector3(1, 0, 0),
        center: new _0x290d4a.Vector3(_0x339c2a, _0x1f7aa9.h / 2, _0x34ad60),
        baseOpacity: 0.09
      });
    }
    const _0x3c1742 = [_0x339c2a, 0, 0, _0x339c2a, _0x1f7aa9.h, 0, _0x339c2a, _0x1f7aa9.h, 0, _0x339c2a, _0x1f7aa9.h, _0x1f7aa9.w, _0x339c2a, _0x1f7aa9.h, _0x1f7aa9.w, _0x339c2a, 0, _0x1f7aa9.w, _0x339c2a, 0, _0x1f7aa9.w, _0x339c2a, 0, 0, _0x339c2a, 0, _0x1f7aa9.w / 2, _0x339c2a, _0x1f7aa9.h, _0x1f7aa9.w / 2];
    const _0x43fd8a = new _0x290d4a.BufferGeometry();
    _0x43fd8a.setAttribute("position", new _0x290d4a.Float32BufferAttribute(_0x3c1742, 3));
    const _0x2406b5 = new _0x290d4a.LineSegments(_0x43fd8a, new _0x290d4a.LineBasicMaterial({
      color: 16478597,
      transparent: !0,
      opacity: 0.85
    }));
    _0x2406b5.renderOrder = 2;
    _0x2406b5.raycast = () => {};
    Ce.add(_0x2406b5);
    const _0x47062d = new _0x290d4a.MeshStandardMaterial({
      color: 9062997,
      roughness: 0.42,
      metalness: 0.76
    });
    for (const _0x3efd13 of [_0x1f7aa9.w * 0.38, _0x1f7aa9.w * 0.62]) {
      const _0x5df4d2 = new _0x290d4a.Mesh(new _0x290d4a.CylinderGeometry(18, 18, _0x1f7aa9.h * 0.72, 12), _0x47062d);
      _0x5df4d2.position.set(_0x339c2a + 8, _0x1f7aa9.h * 0.5, _0x3efd13);
      _0x5df4d2.castShadow = !0;
      _0x5df4d2.raycast = () => {};
      Ce.add(_0x5df4d2);
      for (const _0x174083 of [_0x1f7aa9.h * 0.2, _0x1f7aa9.h * 0.8]) {
        const _0x2e569d = new _0x290d4a.Mesh(new _0x290d4a.BoxGeometry(34, 76, 52), _0x47062d);
        _0x2e569d.position.set(_0x339c2a + 10, _0x174083, _0x3efd13);
        _0x2e569d.raycast = () => {};
        Ce.add(_0x2e569d);
      }
    }
  })(_0x37bbc4);
  je ||= function () {
    const _0x5649f5 = document.createElement("canvas");
    _0x5649f5.width = 256;
    _0x5649f5.height = 128;
    const _0x533d69 = _0x5649f5.getContext("2d");
    _0x533d69.font = l ? "bold 64px system-ui, sans-serif" : "bold 68px system-ui, \"Microsoft YaHei\", sans-serif";
    _0x533d69.fillStyle = "rgba(244, 63, 94, 0.78)";
    _0x533d69.textAlign = "center";
    _0x533d69.textBaseline = "middle";
    _0x533d69.fillText(l ? "DOOR" : s ? "ドア" : "柜门", 128, 66);
    const _0x138b7e = new _0x290d4a.CanvasTexture(_0x5649f5);
    _0x138b7e.anisotropy = 4;
    return new _0x290d4a.Mesh(new _0x290d4a.PlaneGeometry(900, 450), new _0x290d4a.MeshBasicMaterial({
      map: _0x138b7e,
      transparent: true,
      depthWrite: false,
      side: _0x290d4a.DoubleSide
    }));
  }();
  je.position.set(_0x37bbc4.l + 40, Math.min(_0x37bbc4.h * 0.62, 1700), _0x37bbc4.w / 2);
  je.rotation.y = Math.PI / 2;
  je.raycast = () => {};
  Ce.add(je);
  const _0x45026b = new _0x290d4a.BoxGeometry(_0x37bbc4.l, _0x37bbc4.h, _0x37bbc4.w);
  const _0x47f7e8 = new _0x290d4a.LineSegments(new _0x290d4a.EdgesGeometry(_0x45026b), new _0x290d4a.LineBasicMaterial({
    color: Ke().containerEdge,
    transparent: !0,
    opacity: 0.35
  }));
  _0x47f7e8.position.set(_0x37bbc4.l / 2, _0x37bbc4.h / 2, _0x37bbc4.w / 2);
  _0x47f7e8.raycast = () => {};
  Ce.add(_0x47f7e8);
  const _0x3c65d4 = new _0x290d4a.LineBasicMaterial({
    color: Ke().cargoEdge,
    transparent: !0,
    opacity: 0.25
  });
  const _0x123908 = function (_0x4185bc, _0x41b889 = 2500) {
    const _0x472690 = new Map();
    _0x4185bc.forEach((_0x2ca12b, _0x18a257) => {
      const _0x306f4a = [_0x2ca12b.x, _0x2ca12b.y, _0x2ca12b.L, _0x2ca12b.W].map(_0x533640 => Math.round(+_0x533640 || 0)).join("|");
      const _0xfbfe61 = (+_0x2ca12b.z || 0) + (+_0x2ca12b.H || 0);
      const _0xeae440 = _0x472690.get(_0x306f4a);
      if (!_0xeae440 || _0xfbfe61 > _0xeae440.top) {
        _0x472690.set(_0x306f4a, {
          idx: _0x18a257,
          top: _0xfbfe61,
          it: _0x2ca12b
        });
      }
    });
    const _0x12752a = [..._0x472690.values()];
    _0x12752a.sort((_0x441130, _0x3f8ae5) => _0x3f8ae5.top - _0x441130.top || _0x441130.it.x - _0x3f8ae5.it.x || _0x441130.it.y - _0x3f8ae5.it.y);
    const _0x418a21 = [];
    for (const _0x312516 of _0x12752a) {
      const _0x35ebf4 = _0x312516.it;
      const _0x35675a = (+_0x35ebf4.z || 0) + (+_0x35ebf4.H || 0);
      let _0x5e5628 = !1;
      for (let _0x107dfe = 0; _0x107dfe < _0x4185bc.length; _0x107dfe++) {
        const _0x1f9799 = _0x4185bc[_0x107dfe];
        if ((+_0x1f9799.z || 0) >= _0x35675a - 2 && _0x1f9799.x < _0x35ebf4.x + _0x35ebf4.L - 2 && _0x1f9799.x + _0x1f9799.L > _0x35ebf4.x + 2 && _0x1f9799.y < _0x35ebf4.y + _0x35ebf4.W - 2 && _0x1f9799.y + _0x1f9799.W > _0x35ebf4.y + 2) {
          _0x5e5628 = !0;
          break;
        }
      }
      if (!_0x5e5628) {
        _0x418a21.push(_0x312516.idx);
      }
      if (_0x418a21.length >= _0x41b889) {
        break;
      }
    }
    return new Set(_0x418a21);
  }(_0x592538.items);
  for (let _0x53e12f = 0; _0x53e12f < _0x592538.items.length; _0x53e12f++) {
    const _0x547e4b = _0x592538.items[_0x53e12f];
    if (_0x547e4b.isPallet) {
      const _0x3a7a92 = st(_0x547e4b.L, _0x547e4b.palletH, _0x547e4b.W, 3);
      const _0x15f807 = rt(9133620, 0.75, 0.08);
      const _0x217640 = new _0x290d4a.Mesh(_0x3a7a92, _0x15f807);
      _0x217640.position.set(_0x547e4b.x + _0x547e4b.L / 2, _0x547e4b.z + _0x547e4b.palletH / 2, _0x547e4b.y + _0x547e4b.W / 2);
      _0x217640.castShadow = _0x5c7e2c;
      _0x217640.receiveShadow = _0x5c7e2c;
      _0x217640.userData = Object.assign({}, _0x547e4b, {
        boxIdx: _0x53e12f,
        part: "pallet"
      });
      Ce.add(_0x217640);
      const _0x380232 = it(_0x547e4b.L, _0x547e4b.palletH, _0x547e4b.W);
      const _0x1c832f = new _0x290d4a.LineSegments(_0x380232, _0x3c65d4);
      _0x1c832f.position.copy(_0x217640.position);
      _0x1c832f.userData = Object.assign({}, _0x547e4b, {
        boxIdx: _0x53e12f,
        part: "palletEdge"
      });
      _0x1c832f.raycast = () => {};
      Ce.add(_0x1c832f);
      const _0xda08d4 = st(_0x547e4b.L, _0x547e4b.goodsH, _0x547e4b.W);
      const _0x443d6c = rt(re(_0x547e4b.colorKey, _0x547e4b), 0.4, 0.1);
      const _0x1d0630 = new _0x290d4a.Mesh(_0xda08d4, _0x443d6c);
      _0x1d0630.position.set(_0x547e4b.x + _0x547e4b.L / 2, _0x547e4b.z + _0x547e4b.palletH + _0x547e4b.goodsH / 2, _0x547e4b.y + _0x547e4b.W / 2);
      _0x1d0630.castShadow = _0x5c7e2c;
      _0x1d0630.receiveShadow = _0x5c7e2c;
      _0x1d0630.userData = Object.assign({}, _0x547e4b, {
        boxIdx: _0x53e12f,
        part: "goods"
      });
      Ce.add(_0x1d0630);
      const _0x6e7ca3 = it(_0x547e4b.L, _0x547e4b.goodsH, _0x547e4b.W);
      const _0x217af3 = new _0x290d4a.LineSegments(_0x6e7ca3, _0x3c65d4);
      _0x217af3.position.copy(_0x1d0630.position);
      _0x217af3.userData = Object.assign({}, _0x547e4b, {
        boxIdx: _0x53e12f,
        part: "goodsEdge"
      });
      _0x217af3.raycast = () => {};
      Ce.add(_0x217af3);
    } else {
      const _0x3e53c5 = st(_0x547e4b.L, _0x547e4b.H, _0x547e4b.W);
      const _0x1b83cb = rt(re(_0x547e4b.colorKey, _0x547e4b), 0.4, 0.1);
      const _0x13bec5 = new _0x290d4a.Mesh(_0x3e53c5, _0x1b83cb);
      _0x13bec5.position.set(_0x547e4b.x + _0x547e4b.L / 2, _0x547e4b.z + _0x547e4b.H / 2, _0x547e4b.y + _0x547e4b.W / 2);
      _0x13bec5.castShadow = _0x5c7e2c;
      _0x13bec5.receiveShadow = _0x5c7e2c;
      _0x13bec5.userData = Object.assign({}, _0x547e4b, {
        boxIdx: _0x53e12f,
        part: "carton"
      });
      Ce.add(_0x13bec5);
      const _0x2d865c = it(_0x547e4b.L, _0x547e4b.H, _0x547e4b.W);
      const _0x14fcb4 = new _0x290d4a.LineSegments(_0x2d865c, _0x3c65d4);
      _0x14fcb4.position.copy(_0x13bec5.position);
      _0x14fcb4.userData = Object.assign({}, _0x547e4b, {
        boxIdx: _0x53e12f,
        part: "cartonEdge"
      });
      _0x14fcb4.raycast = () => {};
      Ce.add(_0x14fcb4);
    }
    if (_0x123908.has(_0x53e12f)) {
      mt(_0x547e4b, _0x53e12f);
    }
  }
  if (qe >= 0 && _0x592538.items[qe]) {
    const _0x5261a4 = _0x592538.items[qe];
    const _0x1f2d52 = new _0x290d4a.BoxGeometry(_0x5261a4.L, _0x5261a4.H, _0x5261a4.W);
    const _0x26aa8b = new _0x290d4a.LineSegments(new _0x290d4a.EdgesGeometry(_0x1f2d52), new _0x290d4a.LineBasicMaterial({
      color: _0x492731,
      linewidth: 3
    }));
    _0x26aa8b.position.set(_0x5261a4.x + _0x5261a4.L / 2, _0x5261a4.z + _0x5261a4.H / 2, _0x5261a4.y + _0x5261a4.W / 2);
    _0x26aa8b.userData = {
      boxIdx: qe,
      part: "sel"
    };
    Ce.add(_0x26aa8b);
  }
  const _0x5564b9 = _0x37bbc4.l / 2;
  const _0xec690 = _0x37bbc4.h / 2;
  const _0x5df3b6 = _0x37bbc4.w / 2;
  const _0x1c32a6 = _0x37bbc4.l + 520;
  const _0x1ca158 = _0x37bbc4.h + 80;
  const _0x10efa4 = _0x37bbc4.w;
  const _0x5769fb = Math.sqrt(_0x1c32a6 * _0x1c32a6 + _0x1ca158 * _0x1ca158 + _0x10efa4 * _0x10efa4) / 2;
  const _0x400431 = Ae.fov * Math.PI / 180;
  const _0x39fb71 = _0x5769fb / Math.sin(_0x400431 / 2) * 1.12;
  const _0x2678bb = new _0x290d4a.Vector3(1, 0.82, 1).normalize();
  const _0x5b21d9 = new _0x290d4a.Vector3(_0x5564b9, _0xec690, _0x5df3b6);
  Ae.position.copy(_0x5b21d9.clone().add(_0x2678bb.multiplyScalar(_0x39fb71)));
  Ae.lookAt(_0x5b21d9);
  Fe.target.copy(_0x5b21d9);
  Fe.minDistance = _0x39fb71 * 0.15;
  Fe.maxDistance = _0x39fb71 * 2.5;
  Fe.update();
  lt();
  Ne.render(Ce, Ae);
  (function (_0x4bfac4) {
    const _0x4e94d3 = document.getElementById("canvasHud");
    if (!_0x4e94d3) {
      return;
    }
    if (!c || !c.containers || !c.containers[_0x4bfac4]) {
      _0x4e94d3.classList.add("hidden");
      return;
    }
    const _0x2e15fd = c.containers[_0x4bfac4];
    const _0x16571a = c.spec;
    _0x4e94d3.classList.remove("hidden");
    const _0x1dff9c = _0x16571a.name || (l ? "Custom" : s ? "カスタム" : "自定义");
    const _0x227740 = _0x16571a.l + "×" + _0x16571a.w + "×" + _0x16571a.h + " mm";
    const _0xdb89c1 = c.containers.length > 1 ? l ? "Cntr " + (_0x4bfac4 + 1) + "/" + c.containers.length : s ? _0x4bfac4 + 1 + "/" + c.containers.length + " 本目" : "第 " + (_0x4bfac4 + 1) + "/" + c.containers.length + " 柜" : l ? "Container 1" : s ? "第 1 コンテナ" : "第 1 柜";
    let _0x5efb1d = "";
    if (c._plans && c._plans.length > 1) {
      const _0x435316 = 1 + (c._planSel | 0);
      _0x5efb1d = "<span class=\"hud-plan-tag\">" + (l ? "Plan " + _0x435316 : s ? "プラン " + _0x435316 : "方案 " + _0x435316) + "</span>";
    }
    const _0x44c0fe = new Map();
    let _0x24735e = 0;
    for (const _0x1ae6c5 of _0x2e15fd.items) {
      const _0x2cece7 = _0x1ae6c5.name || (_0x1ae6c5.refId ? "SKU " + _0x1ae6c5.refId : l ? "Cargo" : "货物");
      const _0x150692 = _0x1ae6c5.count || 1;
      _0x24735e += _0x150692;
      if (!_0x44c0fe.has(_0x2cece7)) {
        const _0x278ff7 = (d || []).find(_0x332f09 => _0x332f09.name === _0x2cece7 || _0x332f09.id === _0x1ae6c5.refId);
        const _0x56c76c = _0x278ff7 ? _0x278ff7.l + "×" + _0x278ff7.w + "×" + _0x278ff7.h + " mm" : (_0x1ae6c5.l || _0x1ae6c5.L) + "×" + (_0x1ae6c5.w || _0x1ae6c5.W) + "×" + (_0x1ae6c5.h || _0x1ae6c5.H) + " mm";
        const _0x4177b2 = ie(_0x2cece7);
        _0x44c0fe.set(_0x2cece7, {
          name: _0x2cece7,
          dim: _0x56c76c,
          count: 0,
          color: _0x4177b2
        });
      }
      _0x44c0fe.get(_0x2cece7).count += _0x150692;
    }
    const _0x343fdb = (_0x2e15fd.loadRate * 100).toFixed(1) + "%";
    const _0x322c6b = l ? "boxes" : "箱";
    const _0x5d2db8 = l ? "Load Rate" : s ? "積載率" : "装载率";
    const _0x28d8ea = l ? "Boxes" : "箱数";
    const _0x439feb = l ? "Cargo Details" : s ? "貨物情報" : "货物主体信息";
    const _0x1564f6 = l ? "Collapse" : s ? "折りたたむ" : "收起";
    const _0xdd4b0a = l ? "Expand" : s ? "展開" : "展开";
    const _0x3cd6b9 = pt ? _0xdd4b0a : _0x1564f6;
    const _0x12fc78 = Array.from(_0x44c0fe.values()).map(_0x286578 => "\n    <div class=\"hud-cargo-item\">\n      <div class=\"hud-cargo-title\">\n        <span class=\"hud-cargo-dot\" style=\"background:" + _0x286578.color + "\"></span>\n        <span class=\"hud-cargo-name\" title=\"" + Ee(_0x286578.name) + "\">" + Ee(_0x286578.name) + "</span>\n        <span class=\"hud-cargo-qty\">" + _0x286578.count.toLocaleString() + " " + _0x322c6b + "</span>\n      </div>\n      <div class=\"hud-cargo-dim\">" + _0x286578.dim + "</div>\n    </div>\n  ").join("");
    _0x4e94d3.classList.toggle("is-collapsed", pt);
    if (pt) {
      _0x4e94d3.setAttribute("title", l ? "Click to expand" : s ? "クリックして展開" : "点击展开卡片");
    } else {
      _0x4e94d3.removeAttribute("title");
    }
    _0x4e94d3.innerHTML = "\n    <div class=\"hud-header\">\n      <div class=\"hud-title-wrap\">\n        <span class=\"hud-cntr-badge\">" + Ee(_0x1dff9c) + "</span>\n        <span class=\"hud-cntr-idx\">" + _0xdb89c1 + "</span>\n        <span class=\"hud-mini-rate\">" + _0x343fdb + "</span>\n      </div>\n      <div class=\"hud-actions\">\n        " + _0x5efb1d + "\n        <button type=\"button\" class=\"hud-toggle-btn\" id=\"hudToggleBtn\" title=\"" + _0x3cd6b9 + "\" aria-label=\"" + _0x3cd6b9 + "\">\n          <svg class=\"hud-toggle-icon\" viewBox=\"0 0 16 16\" width=\"12\" height=\"12\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n            <polyline points=\"4 10 8 6 12 10\"></polyline>\n          </svg>\n        </button>\n      </div>\n    </div>\n    <div class=\"hud-body\">\n      <div class=\"hud-dim-sub\">" + _0x227740 + "</div>\n      <div class=\"hud-metric-row\">\n        <div class=\"hud-metric\">\n          <span class=\"hud-metric-label\">" + _0x5d2db8 + "</span>\n          <span class=\"hud-metric-val hud-accent\">" + _0x343fdb + "</span>\n        </div>\n        <div class=\"hud-metric\">\n          <span class=\"hud-metric-label\">" + _0x28d8ea + "</span>\n          <span class=\"hud-metric-val\">" + _0x24735e.toLocaleString() + "<span class=\"hud-unit\">" + _0x322c6b + "</span></span>\n        </div>\n      </div>\n      <div class=\"hud-divider\"></div>\n      <div class=\"hud-cargo-sec\">\n        <div class=\"hud-cargo-head\">" + _0x439feb + "</div>\n        <div class=\"hud-cargo-list\">" + (_0x12fc78 || "<div class=\"hud-cargo-dim\">" + (l ? "No items" : "无货物") + "</div>") + "</div>\n      </div>\n    </div>\n  ";
    const _0x163fb5 = _0x4e94d3.querySelector("#hudToggleBtn");
    if (_0x163fb5) {
      _0x163fb5.addEventListener("click", _0x1d0cb6 => {
        _0x1d0cb6.stopPropagation();
        pt = !pt;
        _0x4e94d3.classList.toggle("is-collapsed", pt);
        const _0x5941a0 = pt ? _0xdd4b0a : _0x1564f6;
        _0x163fb5.title = _0x5941a0;
        _0x163fb5.setAttribute("aria-label", _0x5941a0);
        if (pt) {
          _0x4e94d3.setAttribute("title", l ? "Click to expand" : s ? "クリックして展開" : "点击展开卡片");
        } else {
          _0x4e94d3.removeAttribute("title");
        }
      });
    }
    _0x4e94d3.onclick = () => {
      if (pt) {
        pt = false;
        _0x4e94d3.classList.remove("is-collapsed");
        _0x4e94d3.removeAttribute("title");
        if (_0x163fb5) {
          _0x163fb5.title = _0x1564f6;
          _0x163fb5.setAttribute("aria-label", _0x1564f6);
        }
      }
    };
  })(_0x38abec);
}
let pt = !1;
function gt(_0x6df319) {
  if (!c) {
    return;
  }
  const _0x11a43a = c.containers[u];
  if (_0x6df319 < 0 || _0x6df319 >= _0x11a43a.items.length) {
    return;
  }
  qe = _0x6df319;
  const _0x2be9df = _0x11a43a.items[_0x6df319];
  ht(u);
  He();
  ot(document.getElementById("canvas3d"), _0x2be9df);
}
document.getElementById("detailTable").addEventListener("dblclick", _0x22b344 => {
  const _0x38e973 = _0x22b344.target.closest("tr[data-idx]");
  if (_0x38e973) {
    gt(parseInt(_0x38e973.dataset.idx, 10));
  }
});
document.getElementById("detailTable").addEventListener("click", _0x8906df => {
  if (!Pt()) {
    return;
  }
  const _0x2da9fa = _0x8906df.target.closest("tr[data-idx]");
  if (!_0x2da9fa) {
    return;
  }
  const _0x51b8b5 = parseInt(_0x2da9fa.dataset.idx, 10);
  qe = _0x51b8b5;
  Rt("preview");
  requestAnimationFrame(() => requestAnimationFrame(() => gt(_0x51b8b5)));
});
let ft = null;
document.getElementById("canvas3d").addEventListener("pointerdown", _0x23fc63 => {
  ft = {
    x: _0x23fc63.clientX,
    y: _0x23fc63.clientY
  };
});
document.getElementById("canvas3d").addEventListener("click", _0x1098fa => {
  if (!Ne) {
    return;
  }
  if (ft && Math.hypot(_0x1098fa.clientX - ft.x, _0x1098fa.clientY - ft.y) > 10) {
    return;
  }
  const _0x51f3a0 = Ne.domElement.getBoundingClientRect();
  const _0x3d9f24 = new _0x290d4a.Vector2((_0x1098fa.clientX - _0x51f3a0.left) / _0x51f3a0.width * 2 - 1, -(_0x1098fa.clientY - _0x51f3a0.top) / _0x51f3a0.height * 2 + 1);
  Oe.setFromCamera(_0x3d9f24, Ae);
  const _0x457344 = Oe.intersectObjects(Ce.children, !1).find(_0x1e683a => _0x1e683a.object.userData && _0x1e683a.object.userData.boxIdx !== undefined);
  if (_0x457344) {
    qe = _0x457344.object.userData.boxIdx;
    gt(qe);
  } else {
    tt();
  }
});
let yt = 0;
document.getElementById("canvas3d").addEventListener("pointermove", _0x18dbca => {
  if (!Ne || _0x18dbca.buttons) {
    return;
  }
  const _0x17e2f7 = performance.now();
  if (_0x17e2f7 - yt < 50) {
    return;
  }
  yt = _0x17e2f7;
  const _0x56d112 = Ne.domElement.getBoundingClientRect();
  const _0x14faf8 = new _0x290d4a.Vector2((_0x18dbca.clientX - _0x56d112.left) / _0x56d112.width * 2 - 1, -(_0x18dbca.clientY - _0x56d112.top) / _0x56d112.height * 2 + 1);
  Oe.setFromCamera(_0x14faf8, Ae);
  const _0x5132e2 = Oe.intersectObjects(Ce.children, !1).find(_0x26ed83 => _0x26ed83.object.userData && _0x26ed83.object.userData.boxIdx !== undefined);
  Ne.domElement.style.cursor = _0x5132e2 ? "pointer" : "";
});
const wt = window.XLSX;
function xt(_0x2e609c) {
  const _0x15e2f2 = parseFloat(_0x2e609c);
  if (isNaN(_0x15e2f2)) {
    return 0;
  } else {
    return _0x15e2f2;
  }
}
function bt(_0x420dc0, _0x367fa4, _0x340cd4, _0x2e5635, _0x2e31d3) {
  _0x420dc0 = +_0x420dc0;
  _0x367fa4 = +_0x367fa4;
  _0x340cd4 = +_0x340cd4;
  _0x2e5635 = +_0x2e5635;
  _0x2e31d3 = Math.max(0, Math.floor(Number(_0x2e31d3) || 0));
  if (![_0x420dc0, _0x367fa4, _0x340cd4, _0x2e5635, _0x2e31d3].every(Number.isFinite) || !(_0x420dc0 > 0) || !(_0x367fa4 > 0) || !(_0x340cd4 > 0) || !(_0x2e5635 > 0)) {
    return null;
  }
  const _0x5d7c68 = Math.min(_0x340cd4, _0x2e5635);
  if (_0x5d7c68 <= 0) {
    return null;
  }
  const _0x4904ac = _0x420dc0 + I * 2;
  const _0x123f56 = _0x367fa4 + I * 2;
  const _0x11b0cd = [[_0x340cd4, _0x2e5635], [_0x2e5635, _0x340cd4]];
  const _0x5cefcc = Math.max(1, Math.floor(_0x123f56 / _0x5d7c68));
  if (_0x5cefcc > 4096) {
    return null;
  }
  let _0x2bd948 = null;
  const _0x2ad26b = _0x4bb879 => {
    _0x4bb879.overhangScore = Math.max(0, _0x4bb879.usedL - _0x420dc0) + Math.max(0, _0x4bb879.usedW - _0x367fa4);
    if (!_0x2bd948 || _0x4bb879.n > _0x2bd948.n || _0x4bb879.n === _0x2bd948.n && _0x4bb879.overhangScore < _0x2bd948.overhangScore) {
      _0x2bd948 = _0x4bb879;
    }
  };
  for (let _0x3564c5 = 0; _0x3564c5 <= _0x5cefcc; _0x3564c5++) {
    j();
    for (let _0x427ee3 = 0; _0x427ee3 <= _0x5cefcc - _0x3564c5; _0x427ee3++) {
      for (const [_0x293070, _0x4c119b] of _0x11b0cd) {
        for (const [_0x3c30ef, _0x5ae44c] of _0x11b0cd) {
          const _0x118e33 = _0x3564c5 * _0x4c119b + _0x427ee3 * _0x5ae44c;
          if (_0x118e33 > _0x123f56 + 0.000001) {
            continue;
          }
          const _0x5d072f = Math.floor(_0x4904ac / _0x293070);
          const _0x4404c2 = Math.floor(_0x4904ac / _0x3c30ef);
          _0x2ad26b({
            rA: _0x3564c5,
            rB: _0x427ee3,
            oA: [_0x293070, _0x4c119b],
            oB: [_0x3c30ef, _0x5ae44c],
            perRowA: _0x5d072f,
            perRowB: _0x4404c2,
            n: _0x3564c5 * _0x5d072f + _0x427ee3 * _0x4404c2,
            usedL: Math.max(_0x3564c5 > 0 ? _0x5d072f * _0x293070 : 0, _0x427ee3 > 0 ? _0x4404c2 * _0x3c30ef : 0),
            usedW: _0x118e33,
            depth: _0x118e33,
            pattern: "row"
          });
        }
      }
    }
  }
  for (const [_0x5b6b80, _0x191187] of _0x11b0cd) {
    for (const [_0x435d5c, _0x2ff8c9] of _0x11b0cd) {
      if (_0x5b6b80 + _0x435d5c > _0x4904ac + 0.000001 || _0x191187 + _0x2ff8c9 > _0x123f56 + 0.000001) {
        continue;
      }
      const _0x62bfa0 = _0x5b6b80 + _0x435d5c;
      const _0x44a69f = _0x191187 + _0x2ff8c9;
      const _0x396267 = Math.max(1, Math.floor((_0x4904ac + 0.000001) / _0x62bfa0));
      const _0x5b1a11 = Math.max(1, Math.floor((_0x123f56 + 0.000001) / _0x44a69f));
      _0x2ad26b({
        rA: 0,
        rB: 0,
        oA: [_0x5b6b80, _0x191187],
        oB: [_0x435d5c, _0x2ff8c9],
        n: _0x396267 * 4 * _0x5b1a11,
        usedL: _0x396267 * _0x62bfa0,
        usedW: _0x5b1a11 * _0x44a69f,
        depth: _0x5b1a11 * _0x44a69f,
        pattern: "pinwheel",
        blocksL: _0x396267,
        blocksW: _0x5b1a11,
        blockL: _0x62bfa0,
        blockW: _0x44a69f
      });
    }
  }
  if (!_0x2bd948 || _0x2bd948.n === 0) {
    for (const [_0x51f582, _0x50e411] of _0x11b0cd) {
      const _0xa9ad38 = Math.floor(_0x4904ac / _0x51f582);
      const _0x4b67fa = Math.floor(_0x123f56 / _0x50e411);
      const _0x3b80bf = _0xa9ad38 * _0x4b67fa;
      if (_0x3b80bf > 0) {
        _0x2ad26b({
          rA: _0x4b67fa,
          rB: 0,
          oA: [_0x51f582, _0x50e411],
          oB: null,
          perRowA: _0xa9ad38,
          perRowB: 0,
          n: _0x3b80bf,
          usedL: _0xa9ad38 * _0x51f582,
          usedW: _0x4b67fa * _0x50e411,
          depth: _0x4b67fa * _0x50e411,
          pattern: "single"
        });
      }
    }
  }
  if (_0x2bd948 && _0x2bd948.n > 0) {
    _0x2bd948.capacity = _0x2bd948.n;
    _0x2bd948.requested = _0x2e31d3;
    _0x2bd948.clamped = _0x2e31d3 > _0x2bd948.capacity;
    if (_0x2e31d3 > 0) {
      _0x2bd948.n = Math.min(_0x2e31d3, _0x2bd948.capacity);
    }
    _0x2bd948.limitL = _0x4904ac;
    _0x2bd948.limitW = _0x123f56;
    _0x2bd948.offsetL = Math.min(0, (_0x420dc0 - _0x2bd948.usedL) / 2);
    _0x2bd948.offsetW = Math.min(0, (_0x367fa4 - _0x2bd948.usedW) / 2);
    _0x2bd948.overhangL = Math.max(0, (_0x2bd948.usedL - _0x420dc0) / 2);
    _0x2bd948.overhangW = Math.max(0, (_0x2bd948.usedW - _0x367fa4) / 2);
    return _0x2bd948;
  } else {
    return _0x2bd948;
  }
}
function Lt(_0x428508, _0x80ca6, _0x44fa19, _0x1e9a48) {
  if (!_0x428508 || _0x428508.n === 0 || _0x428508.n === undefined) {
    return "<div class=\"text-[11px] text-slate-400 italic px-2 py-1\">打托方案：无法摆放（箱比托盘大）</div>";
  }
  const _0x50f726 = (_0x1e9a48 = _0x1e9a48 || {}).size || 240;
  const _0x411e95 = _0x1e9a48.size || 240;
  const _0x527f97 = Math.min((_0x50f726 - 32) / _0x80ca6, (_0x411e95 - 32) / _0x44fa19);
  const _0x53b8b1 = _0x80ca6 * _0x527f97;
  const _0xbbdcf3 = _0x44fa19 * _0x527f97;
  const _0x226416 = (_0x50f726 - _0x53b8b1) / 2;
  const _0x3247e9 = (_0x411e95 - _0xbbdcf3) / 2;
  const _0x231f59 = _0x226416 + (_0x428508.offsetL || 0) * _0x527f97;
  const _0x4a5692 = _0x3247e9 + (_0x428508.offsetW || 0) * _0x527f97;
  let _0x44c3a0 = "<svg viewBox=\"0 0 " + _0x50f726 + " " + _0x411e95 + "\" xmlns=\"http://www.w3.org/2000/svg\" class=\"" + (_0x1e9a48.cls || "w-full h-auto") + "\">";
  _0x44c3a0 += "<rect x=\"" + _0x226416 + "\" y=\"" + _0x3247e9 + "\" width=\"" + _0x53b8b1 + "\" height=\"" + _0xbbdcf3 + "\" fill=\"#fde68a\" stroke=\"#a16207\" stroke-width=\"1.2\"/>";
  const _0x4a2868 = "#fef3c7";
  const _0x57f628 = "#d97706";
  const _0x730a73 = "#dbeafe";
  const _0x4daf8f = "#2563eb";
  let _0x54b898 = 0;
  const _0x35ef30 = (_0x50873d, _0x380844, _0x247cdf, _0x2d748, _0x3f9df7, _0x5e1701) => _0x54b898 >= _0x428508.n ? "" : (_0x54b898 += 1, ((_0xd87355, _0x354535, _0xd9a29, _0x4e34b8, _0x47bc8d, _0x504dfc) => "<rect x=\"" + _0xd87355.toFixed(2) + "\" y=\"" + _0x354535.toFixed(2) + "\" width=\"" + _0xd9a29.toFixed(2) + "\" height=\"" + _0x4e34b8.toFixed(2) + "\" fill=\"" + _0x47bc8d + "\" stroke=\"" + _0x504dfc + "\" stroke-width=\"0.8\"/>")(_0x50873d, _0x380844, _0x247cdf, _0x2d748, _0x3f9df7, _0x5e1701));
  if (_0x428508.pattern === "pinwheel") {
    const _0xf8325b = _0x428508.oA[0];
    const _0x19689e = _0x428508.oA[1];
    const _0x26f80b = _0x428508.oB[0];
    const _0x197870 = _0x428508.oB[1];
    const _0x5d4a34 = _0x428508.blockL || _0xf8325b + _0x26f80b;
    const _0x274ef0 = _0x428508.blockW || _0x19689e + _0x197870;
    const _0x366909 = _0x428508.blocksL || 1;
    const _0x1ac2ed = _0x428508.blocksW || 1;
    for (let _0x42ed94 = 0; _0x42ed94 < _0x366909; _0x42ed94++) {
      for (let _0x547d56 = 0; _0x547d56 < _0x1ac2ed; _0x547d56++) {
        const _0x127886 = _0x231f59 + _0x42ed94 * _0x5d4a34 * _0x527f97;
        const _0x53fbb9 = _0x4a5692 + _0x547d56 * _0x274ef0 * _0x527f97;
        _0x44c3a0 += _0x35ef30(_0x127886, _0x53fbb9, _0xf8325b * _0x527f97, _0x19689e * _0x527f97, _0x4a2868, _0x57f628);
        _0x44c3a0 += _0x35ef30(_0x127886 + _0xf8325b * _0x527f97 + 2, _0x53fbb9, _0x26f80b * _0x527f97, _0x197870 * _0x527f97, _0x730a73, _0x4daf8f);
        _0x44c3a0 += _0x35ef30(_0x127886, _0x53fbb9 + _0x19689e * _0x527f97 + 2, _0x26f80b * _0x527f97, _0x197870 * _0x527f97, _0x730a73, _0x4daf8f);
        _0x44c3a0 += _0x35ef30(_0x127886 + _0x26f80b * _0x527f97 + 2, _0x53fbb9 + _0x197870 * _0x527f97 + 2, _0xf8325b * _0x527f97, _0x19689e * _0x527f97, _0x4a2868, _0x57f628);
      }
    }
  } else {
    let _0x56483a = _0x4a5692;
    for (let _0x581f95 = 0; _0x581f95 < (_0x428508.rA || 0); _0x581f95++) {
      const _0x4624f4 = _0x428508.oA[1] * _0x527f97;
      const _0xd7ba89 = _0x428508.oA[0] * _0x527f97;
      const _0x165de3 = Math.floor(_0x80ca6 / _0x428508.oA[0]);
      for (let _0x55f7c0 = 0; _0x55f7c0 < _0x165de3; _0x55f7c0++) {
        _0x44c3a0 += _0x35ef30(_0x231f59 + _0x55f7c0 * (_0xd7ba89 + 2), _0x56483a, _0xd7ba89, _0x4624f4, _0x4a2868, _0x57f628);
      }
      _0x56483a += _0x4624f4 + 2;
    }
    for (let _0x2acfaf = 0; _0x2acfaf < (_0x428508.rB || 0) && _0x428508.oB; _0x2acfaf++) {
      const _0x9b358c = _0x428508.oB[1] * _0x527f97;
      const _0x52a2de = _0x428508.oB[0] * _0x527f97;
      const _0x243187 = Math.floor(_0x80ca6 / _0x428508.oB[0]);
      for (let _0x1240e9 = 0; _0x1240e9 < _0x243187; _0x1240e9++) {
        _0x44c3a0 += _0x35ef30(_0x231f59 + _0x1240e9 * (_0x52a2de + 2), _0x56483a, _0x52a2de, _0x9b358c, _0x730a73, _0x4daf8f);
      }
      _0x56483a += _0x9b358c + 2;
    }
  }
  _0x44c3a0 += "<text x=\"" + _0x226416 + "\" y=\"" + (_0x3247e9 + _0xbbdcf3 + 14) + "\" font-size=\"11\" fill=\"#57534e\">" + _0x80ca6 + "×" + _0x44fa19 + "mm</text>";
  _0x44c3a0 += "<text x=\"" + (_0x226416 + _0x53b8b1 - 60) + "\" y=\"" + (_0x3247e9 + _0xbbdcf3 + 14) + "\" font-size=\"11\" fill=\"#57534e\" text-anchor=\"end\">" + _0x428508.n + " 个/层</text>";
  _0x44c3a0 += "</svg>";
  return _0x44c3a0;
}
function vt(_0x375e5e) {
  if (!_0x375e5e.isPallet) {
    return "";
  }
  const _0x483834 = bt(_0x375e5e.palletL, _0x375e5e.palletW, _0x375e5e.l, _0x375e5e.w, _0x375e5e.palletPerLayer);
  if (!_0x483834) {
    return "";
  }
  const _0x2681e8 = Math.max(1, Math.floor(Number(_0x375e5e.palletResolvedLayers) || Number(_0x375e5e.palletLayers) || 1));
  const _0x141e59 = Math.max(1, Math.floor(Number(_0x375e5e.perPallet) || _0x483834.n * _0x2681e8));
  const _0xf61edf = _0x141e59 - (_0x2681e8 - 1) * _0x483834.n;
  const _0x26a998 = _0xf61edf < _0x483834.n ? " · 末层 " + _0xf61edf + " 个" : "";
  const _0x268e46 = _0x483834.oA[0];
  const _0x23bd4c = _0x483834.oA[1];
  const _0x53a8de = _0x483834.oB ? _0x483834.oB[0] : 0;
  const _0x10cb55 = _0x483834.oB ? _0x483834.oB[1] : 0;
  const _0x5e7d43 = +_0x375e5e.palletL;
  const _0x2969fa = +_0x375e5e.palletW;
  if (_0x483834.pattern === "pinwheel") {
    const _0x3a37eb = (_0x483834.blockL || 0) * (_0x483834.blocksL || 1);
    const _0x453af1 = (_0x483834.blockW || 0) * (_0x483834.blocksW || 1);
    const _0x1a5a72 = (_0x483834.blocksL || 1) === 1 && (_0x483834.blocksW || 1) === 1 ? "4 个" : _0x483834.blocksL + "×" + _0x483834.blocksW + " 块、每块 4 个、共 " + _0x483834.n + " 个";
    return "每托 " + _0x2681e8 + " 层 · 每层最多 " + _0x483834.n + " 个" + _0x26a998 + " · 共 " + _0x141e59 + " 个（田字交错：" + _0x1a5a72 + "；A 朝向 " + _0x268e46 + "×" + _0x23bd4c + " 在 TL+BR，B 朝向 " + _0x53a8de + "×" + _0x10cb55 + " 在 TR+BL），占用 " + _0x3a37eb + "×" + _0x453af1 + " / " + _0x5e7d43 + "×" + _0x2969fa + "mm";
  }
  const _0x26a352 = [];
  if (_0x483834.rA > 0) {
    _0x26a352.push(_0x483834.rA + "行×" + (_0x483834.perRowA || Math.floor((_0x483834.limitL || _0x5e7d43) / _0x268e46)) + "个（" + _0x268e46 + "×" + _0x23bd4c + " 朝向）");
  }
  if (_0x483834.rB > 0) {
    _0x26a352.push(_0x483834.rB + "行×" + (_0x483834.perRowB || Math.floor((_0x483834.limitL || _0x5e7d43) / _0x53a8de)) + "个（" + _0x53a8de + "×" + _0x10cb55 + " 朝向）");
  }
  const _0x55060a = (_0x483834.rA || 0) * _0x23bd4c + (_0x483834.rB || 0) * _0x10cb55;
  return "每托 " + _0x2681e8 + " 层 · 每层最多 " + _0x483834.n + " 个" + _0x26a998 + " · 共 " + _0x141e59 + " 个（" + _0x26a352.join(" + ") + "），占用深度 " + _0x55060a + " / " + _0x2969fa + "mm";
}
function Mt() {
  const _0x37a2e3 = document.getElementById("theoryCap");
  if (!_0x37a2e3) {
    return;
  }
  const _0x300c47 = function () {
    for (const _0x14b361 of d) {
      if (+_0x14b361.l > 0 && +_0x14b361.w > 0 && +_0x14b361.h > 0) {
        return _0x14b361;
      }
    }
    return null;
  }();
  if (!_0x300c47) {
    _0x37a2e3.textContent = l ? "Enter carton dimensions in Cargo Entry first" : s ? "「2.貨物登録」で荷物の寸法を入力してください" : "请先在「2.货物录入」填写纸箱长/宽/高";
    return;
  }
  const _0x4fc649 = {
    l: N(document.getElementById("cl").value),
    w: N(document.getElementById("cw").value),
    h: N(document.getElementById("ch").value),
    doorW: N(document.getElementById("cdw").value),
    doorH: N(document.getElementById("cdh").value),
    uniformOrientation: !!document.getElementById("uniformOrientation")?.checked
  };
  let _0x5da1f2 = null;
  try {
    _0x5da1f2 = function (_0x5d8093, _0x5475cf, _0x2053f2) {
      const _0x1696f8 = +_0x5d8093.l;
      const _0x109159 = +_0x5d8093.w;
      const _0x57869a = +_0x5d8093.h;
      const _0x15cccf = +_0x5d8093.doorW || _0x109159;
      const _0x2ad9ff = +_0x5d8093.doorH || _0x57869a;
      const _0x2e39e3 = +_0x5475cf || 0;
      const _0x1032d9 = +_0x5475cf || 0;
      if (!(_0x1696f8 > 0) || !(_0x109159 > 0) || !(_0x57869a > 0)) {
        return null;
      }
      if (_0x2053f2.isPallet) {
        const _0x340081 = +_0x2053f2.l;
        const _0x719fc5 = +_0x2053f2.w;
        const _0x37980b = +_0x2053f2.h;
        const _0x519116 = +_0x2053f2.palletL;
        const _0xcc1614 = +_0x2053f2.palletW;
        const _0x467f67 = Math.max(1, +_0x2053f2.palletH || 150);
        if (!(_0x340081 > 0) || !(_0x719fc5 > 0) || !(_0x37980b > 0) || !(_0x519116 > 0) || !(_0xcc1614 > 0)) {
          return null;
        }
        const _0x423a0d = bt(_0x519116, _0xcc1614, _0x340081, _0x719fc5, _0x2053f2.palletPerLayer);
        const _0x303ffc = Math.max(1, Math.floor(_0x519116 / _0x340081)) * Math.max(1, Math.floor(_0xcc1614 / _0x719fc5));
        const _0x420e25 = _0x423a0d && _0x423a0d.n > 0 ? _0x423a0d.n : _0x303ffc;
        const _0x2e54fe = T(_0x2053f2, _0x420e25, _0x423a0d, _0x5d8093).layers;
        if (!(_0x2e54fe > 0)) {
          return null;
        }
        _0x2053f2.palletResolvedLayers = _0x2e54fe;
        const _0x1dbfaa = Math.max(1, C(_0x2053f2.perPallet) || _0x420e25 * _0x2e54fe);
        const _0x566e39 = _0x2e54fe * _0x37980b;
        _0x2053f2.perPallet = _0x1dbfaa;
        const _0x10b036 = _0x467f67 + _0x566e39;
        if (_0x10b036 > _0x57869a + 0.01) {
          return null;
        }
        const _0x50b4db = Math.max(_0x519116, _0x423a0d && _0x423a0d.usedL || _0x519116);
        const _0x4a2aee = Math.max(_0xcc1614, _0x423a0d && _0x423a0d.usedW || _0xcc1614);
        const _0x4f1ad0 = _0x2053f2.palletFace === "long" || _0x2053f2.palletFace === "short" ? _0x2053f2.palletFace : "";
        const _0x3aabea = Math.min(_0x50b4db, _0x4a2aee);
        const _0x100b1f = Math.max(_0x50b4db, _0x4a2aee);
        const _0x6757f7 = (_0x4f1ad0 ? _0x4f1ad0 === "long" ? [[_0x3aabea, _0x100b1f]] : [[_0x100b1f, _0x3aabea]] : _0x2053f2.allowRotate ? [[_0x50b4db, _0x4a2aee], [_0x4a2aee, _0x50b4db]] : [[_0x50b4db, _0x4a2aee]]).filter(_0x5e54d3 => _0x5e54d3[1] <= _0x15cccf + 0.01 && _0x10b036 <= _0x2ad9ff + 0.01);
        if (!_0x6757f7.length) {
          return null;
        }
        let _0x18f891 = 0;
        const _0x26dc29 = Math.min(_0x519116, _0xcc1614);
        const _0x41c48f = _0x26dc29 > 0 ? Math.max(1, Math.floor(_0x109159 / _0x26dc29)) : 0;
        if (_0x41c48f > 4096) {
          return null;
        }
        for (let _0x153d8e = 0; _0x153d8e <= _0x41c48f; _0x153d8e++) {
          j();
          for (let _0x1ac2e5 = 0; _0x1ac2e5 <= _0x41c48f - _0x153d8e; _0x1ac2e5++) {
            for (const [_0x38d790, _0x517218] of _0x6757f7) {
              for (const [_0x5dddfa, _0x491ddb] of _0x6757f7) {
                const _0x4f128c = _0x153d8e + _0x1ac2e5;
                if (_0x153d8e * _0x517218 + _0x1ac2e5 * _0x491ddb + Math.max(0, _0x4f128c - 1) * _0x1032d9 > _0x109159 - _0x1032d9 * 2 + 0.000001) {
                  continue;
                }
                const _0xbe56f0 = _0x153d8e * ee(_0x1696f8, _0x38d790, _0x2e39e3);
                const _0x275943 = _0x1ac2e5 * ee(_0x1696f8, _0x5dddfa, _0x2e39e3);
                if (_0xbe56f0 + _0x275943 > _0x18f891) {
                  _0x18f891 = _0xbe56f0 + _0x275943;
                }
              }
            }
          }
        }
        if (_0x18f891 <= 0) {
          for (const [_0x290858, _0x72e470] of _0x6757f7) {
            const _0x1d6a75 = ee(_0x1696f8, _0x290858, _0x2e39e3) * ee(_0x109159, _0x72e470, _0x1032d9);
            if (_0x1d6a75 > _0x18f891) {
              _0x18f891 = _0x1d6a75;
            }
          }
        }
        let _0x4b928f = Math.max(1, Math.floor(_0x57869a / _0x10b036));
        if ((+_0x2053f2.maxLayers || 0) >= 1) {
          _0x4b928f = Math.min(_0x4b928f, Math.floor(+_0x2053f2.maxLayers));
        }
        return {
          unit: "托",
          total: _0x18f891 * _0x4b928f,
          perLayer: _0x18f891,
          layers: _0x4b928f,
          boxEquiv: _0x18f891 * _0x4b928f * _0x1dbfaa,
          palletHmm: _0x10b036,
          boxLayers: _0x2e54fe,
          perLayer0: _0x420e25
        };
      }
      {
        const _0x12e310 = N(_0x2053f2.l);
        const _0x28db5b = N(_0x2053f2.w);
        const _0x476e9a = N(_0x2053f2.h);
        const _0x3baa59 = ne(_0x2053f2, _0x5d8093, _0x5475cf);
        const _0x2fb0fd = te({
          L: _0x12e310,
          W: _0x28db5b,
          H: _0x476e9a,
          allowRotate: !!_0x2053f2.allowRotate,
          allowSide: !!_0x2053f2.allowSide,
          allowSideW: _0x2053f2.allowSideW,
          allowStandL: _0x2053f2.allowStandL,
          thisWayUp: _0x2053f2.thisWayUp,
          noSideLay: _0x2053f2.noSideLay,
          noStand: _0x2053f2.noStand,
          doNotRoll: _0x2053f2.doNotRoll,
          lockedOrientation: _0x3baa59,
          allowSideTop: !_0x2053f2.doNotRoll && !!_0x2053f2.sideTopOnly
        }).filter(_0x4cc55f => _0x4cc55f[1] <= _0x15cccf + 0.01 && _0x4cc55f[2] <= _0x2ad9ff + 0.01);
        const _0x2fc96b = (_0x323047, _0x661282) => _0x323047 + 1e-9 >= _0x661282 ? Math.max(0, Math.floor((_0x323047 + _0x2e39e3 + 1e-9) / (_0x661282 + _0x2e39e3))) : 0;
        const _0x5e115a = _0x503984 => {
          let _0x2ab0dd = ee(_0x57869a, _0x503984, 0);
          if ((+_0x2053f2.maxLayers || 0) >= 1) {
            _0x2ab0dd = Math.min(_0x2ab0dd, Math.floor(+_0x2053f2.maxLayers));
          }
          if (_0x2053f2.doNotStack || _0x2053f2.stackable === false) {
            _0x2ab0dd = Math.min(_0x2ab0dd, 1);
          }
          if (_0x2053f2.maxTopWeight > 0 && _0x2053f2.weight > 0) {
            _0x2ab0dd = Math.min(_0x2ab0dd, 1 + Math.floor(_0x2053f2.maxTopWeight / _0x2053f2.weight));
          }
          return _0x2ab0dd;
        };
        const _0x5c44fb = new Set((!_0x2053f2.doNotRoll && _0x2053f2.sideTopOnly ? J(_0x12e310, _0x28db5b, _0x476e9a) : []).map(_0x101f58 => _0x101f58.join("|")));
        const _0x52d1c2 = (_0x4993dc, _0x52f14a, _0x1c89f7) => _0x5c44fb.has(_0x4993dc + "|" + _0x52f14a + "|" + _0x1c89f7);
        const _0x135ae5 = {
          n: 0,
          per: 0
        };
        const _0x42d18c = (_0x4a8b9d, _0x2a5943, _0x2aa0e2, _0x342a7f, _0x19949b, _0x5ad9e3) => {
          if (_0x19949b > 3 || !(_0x4a8b9d > 0) || !(_0x2a5943 > 0) || !(_0x2aa0e2 > 0)) {
            return _0x135ae5;
          }
          let _0x5d3d4b = Infinity;
          if (_0x2053f2.doNotStack || _0x2053f2.stackable === false) {
            _0x5d3d4b = _0x342a7f >= 1 ? 0 : 1;
          }
          if ((+_0x2053f2.maxLayers || 0) >= 1) {
            _0x5d3d4b = Math.min(_0x5d3d4b, Math.floor(+_0x2053f2.maxLayers) - _0x342a7f);
          }
          if (_0x2053f2.maxTopWeight > 0 && _0x2053f2.weight > 0) {
            _0x5d3d4b = Math.min(_0x5d3d4b, 1 + Math.floor(_0x2053f2.maxTopWeight / _0x2053f2.weight) - _0x342a7f);
          }
          if (!(_0x5d3d4b >= 1)) {
            return _0x135ae5;
          }
          let _0x4bf4c2 = null;
          for (const _0x18e4fd of [!1, !0]) {
            if (_0x4bf4c2) {
              break;
            }
            for (const [_0x52f56a, _0x252427, _0x4ac10d] of _0x2fb0fd) {
              if (_0x52d1c2(_0x52f56a, _0x252427, _0x4ac10d) !== _0x18e4fd) {
                continue;
              }
              const _0x3b76fc = _0x2fc96b(_0x4a8b9d, _0x52f56a);
              const _0x12cf57 = _0x2fc96b(_0x2a5943, _0x252427);
              const _0x8b1f56 = Math.min(Math.floor((_0x2aa0e2 + 1e-9) / _0x4ac10d), _0x5d3d4b, _0x18e4fd ? 1 : Infinity);
              const _0x3b7425 = _0x3b76fc * _0x12cf57 * _0x8b1f56;
              if (_0x3b7425 > (_0x4bf4c2 ? _0x4bf4c2.n : 0)) {
                _0x4bf4c2 = {
                  nx: _0x3b76fc,
                  ny: _0x12cf57,
                  nz: _0x8b1f56,
                  n: _0x3b7425,
                  rL: _0x52f56a,
                  rW: _0x252427,
                  rH: _0x4ac10d,
                  top: _0x18e4fd
                };
              }
            }
          }
          if (!_0x4bf4c2) {
            return _0x135ae5;
          }
          const _0x5ae832 = _0x4bf4c2.nx * (_0x4bf4c2.rL + _0x2e39e3);
          const _0x50478c = _0x4bf4c2.ny * (_0x4bf4c2.rW + _0x1032d9);
          const _0x177eb8 = _0x4bf4c2.nz * _0x4bf4c2.rH;
          const _0x260b75 = _0x42d18c(_0x4a8b9d - _0x5ae832, _0x2a5943, _0x2aa0e2, _0x342a7f, _0x19949b + 1, _0x5ad9e3);
          const _0x23e58a = _0x42d18c(_0x5ae832 - _0x2e39e3, _0x2a5943 - _0x50478c, _0x2aa0e2, _0x342a7f, _0x19949b + 1, _0x5ad9e3);
          const _0x1d312f = _0x4bf4c2.top ? _0x135ae5 : _0x42d18c(_0x5ae832 - _0x2e39e3, _0x50478c - _0x1032d9, _0x2aa0e2 - _0x177eb8, _0x342a7f + _0x4bf4c2.nz, _0x19949b + 1, !1);
          return {
            n: _0x4bf4c2.n + _0x260b75.n + _0x23e58a.n + _0x1d312f.n,
            per: (_0x5ad9e3 ? _0x4bf4c2.nx * _0x4bf4c2.ny : 0) + _0x260b75.per + _0x23e58a.per + _0x1d312f.per
          };
        };
        let _0x2a6844 = null;
        for (const [_0x66944e, _0x2edb04, _0x3d9c7b] of _0x2fb0fd) {
          if (_0x3d9c7b > _0x57869a + 0.01) {
            continue;
          }
          const _0x2731b7 = ee(_0x1696f8, _0x66944e, _0x2e39e3) * ee(_0x109159, _0x2edb04, _0x1032d9);
          const _0x567f7c = _0x52d1c2(_0x66944e, _0x2edb04, _0x3d9c7b);
          const _0xe250e1 = _0x567f7c ? Math.min(_0x5e115a(_0x3d9c7b), 1) : _0x5e115a(_0x3d9c7b);
          const _0x3ea267 = _0x2731b7 * _0xe250e1;
          if (_0x3ea267 <= 0) {
            continue;
          }
          const _0x15c8b3 = _0x2e39e3 + ee(_0x1696f8, _0x66944e, _0x2e39e3) * (_0x66944e + _0x2e39e3);
          const _0x3d9bf3 = _0x1032d9 + ee(_0x109159, _0x2edb04, _0x1032d9) * (_0x2edb04 + _0x1032d9);
          const _0x324a85 = _0xe250e1 * _0x3d9c7b;
          const _0x492dbe = _0x42d18c(_0x1696f8 - _0x2e39e3 - _0x15c8b3, _0x109159 - _0x1032d9 * 2, _0x57869a, 0, 1, !0);
          const _0xe10161 = _0x42d18c(_0x15c8b3 - _0x2e39e3 * 2, _0x109159 - _0x1032d9 - _0x3d9bf3, _0x57869a, 0, 1, !0);
          const _0x36f3f4 = _0x567f7c ? _0x135ae5 : _0x42d18c(_0x15c8b3 - _0x2e39e3 * 2, _0x3d9bf3 - _0x1032d9 * 2, _0x57869a - _0x324a85, _0xe250e1, 1, !1);
          const _0x19c6a6 = _0x3ea267 + _0x492dbe.n + _0xe10161.n + _0x36f3f4.n;
          if (_0x19c6a6 > (_0x2a6844 ? _0x2a6844.total : 0)) {
            _0x2a6844 = {
              per: _0x2731b7 + _0x492dbe.per + _0xe10161.per,
              uH: _0x3d9c7b,
              layers: _0xe250e1,
              total: _0x19c6a6
            };
          }
        }
        if (_0x2a6844) {
          return {
            unit: "箱",
            total: _0x2a6844.total,
            perLayer: _0x2a6844.per,
            layers: _0x2a6844.layers
          };
        } else {
          return null;
        }
      }
    }(_0x4fc649, N(document.getElementById("cgap").value), _0x300c47);
  } catch (_0x23cfc1) {
    _0x37a2e3.textContent = _0x23cfc1 && _0x23cfc1.message || String(_0x23cfc1);
    return;
  }
  if (_0x5da1f2) {
    if (_0x300c47.isPallet) {
      const _0x225128 = Math.round(+_0x300c47.palletH || 150);
      const _0x987f87 = Math.round(+_0x300c47.l);
      const _0xc76204 = Math.round(+_0x300c47.w);
      const _0xe53858 = Math.round(+_0x300c47.h);
      const _0x4ec75e = Math.max(1, +_0x300c47.perPallet || 1);
      const _0xf75602 = Math.round(+_0x300c47.palletL || 1200);
      const _0x3fccb1 = Math.round(+_0x300c47.palletW || 1000);
      const _0x48339f = Math.floor(_0xf75602 / _0x987f87);
      const _0x1950a3 = Math.floor(_0x3fccb1 / _0xc76204);
      const _0x2170c4 = Math.max(1, _0x48339f * _0x1950a3);
      const _0xc05bea = _0x5da1f2.perLayer0;
      _0x37a2e3.innerHTML = l ? "≈ " + _0x5da1f2.total + " Pallets (" + _0x5da1f2.perLayer + " pallets/layer × " + _0x5da1f2.layers + " layers, approx " + _0x5da1f2.boxEquiv + " boxes)<br><span class=\"text-slate-500\">【" + _0x300c47.name + "】" + _0x4ec75e + " boxes/pallet ÷ " + _0xc05bea + "/layer = " + _0x5da1f2.boxLayers + " layers → Total Pallet H = " + _0x225128 + "+" + _0x5da1f2.boxLayers + "×" + _0xe53858 + " = " + Math.round(_0x5da1f2.palletHmm) + "mm</span>" : s ? "≈ " + _0x5da1f2.total + " パレット（" + _0x5da1f2.perLayer + "パレット/段 × " + _0x5da1f2.layers + "段、約 " + _0x5da1f2.boxEquiv + " 箱）<br><span class=\"text-slate-500\">【" + _0x300c47.name + "】1パレット" + _0x4ec75e + "箱 ÷ 1層" + _0xc05bea + "箱 = " + _0x5da1f2.boxLayers + "段 → パレット総高 = " + _0x225128 + "+" + _0x5da1f2.boxLayers + "×" + _0xe53858 + " = " + Math.round(_0x5da1f2.palletHmm) + "mm</span>" : "≈ " + _0x5da1f2.total + " 托（" + _0x5da1f2.perLayer + "托/柜层 × " + _0x5da1f2.layers + "柜层，约 " + _0x5da1f2.boxEquiv + " 箱）<br><span class=\"text-slate-500\">【" + _0x300c47.name + "】每托" + _0x4ec75e + "箱 ÷ 每层" + _0xc05bea + "箱(交错码盘，单朝向仅" + _0x2170c4 + "箱) = " + _0x5da1f2.boxLayers + "层箱 → 整托高 = " + _0x225128 + "+" + _0x5da1f2.boxLayers + "×" + _0xe53858 + " = " + Math.round(_0x5da1f2.palletHmm) + "mm</span>";
    } else {
      _0x37a2e3.textContent = l ? "≈ " + _0x5da1f2.total + " Boxes (" + _0x5da1f2.perLayer + " boxes/layer × " + _0x5da1f2.layers + " layers)" : s ? "≈ " + _0x5da1f2.total + " 箱（" + _0x5da1f2.perLayer + "箱/段 × " + _0x5da1f2.layers + "段）" : "≈ " + _0x5da1f2.total + " 箱（" + _0x5da1f2.perLayer + "箱/层 × " + _0x5da1f2.layers + "层）";
    }
  } else {
    _0x37a2e3.textContent = l ? "Single cargo cannot fit into selected container or through door" : s ? "現在のコンテナまたはドアからこの寸法の貨物を搬入できません" : "当前柜型或柜门无法安全装入该尺寸的单件";
  }
}
let $t = null;
function St() {
  clearTimeout($t);
  $t = setTimeout(Mt, 350);
}
let kt = null;
let Wt = null;
let Et = null;
function Bt() {
  clearTimeout(Et);
  Et = setTimeout(() => {
    for (const _0x2d92cc of d) {
      if (!_0x2d92cc.isPallet) {
        continue;
      }
      const _0x443805 = W.querySelector(".good-card[data-id=\"" + _0x2d92cc.id + "\"]");
      if (_0x443805) {
        H(_0x443805, _0x2d92cc);
      }
    }
    Mt();
  }, 350);
}
const It = window.matchMedia("(max-width:1023.98px)");
function Pt() {
  return It.matches;
}
function Tt() {
  if (!Ne) {
    return;
  }
  const _0x316503 = Ne.domElement;
  const _0x5575af = _0x316503.clientWidth || 800;
  const _0x2bf4f5 = _0x316503.clientHeight || 440;
  if (_0x5575af > 0 && _0x2bf4f5 > 0) {
    Ne.setSize(_0x5575af, _0x2bf4f5, false);
    Ae.aspect = _0x5575af / _0x2bf4f5;
    Ae.updateProjectionMatrix();
  }
}
function Rt(_0x2dbb2e) {
  const _0x31b722 = _0x2dbb2e === "preview" || _0x2dbb2e === "result" ? _0x2dbb2e : "setup";
  document.documentElement.dataset.mPanel = _0x31b722;
  document.querySelectorAll("#mTabs .m-tab").forEach(_0x1aae00 => {
    const _0x16f653 = _0x1aae00.dataset.panel === _0x31b722;
    _0x1aae00.classList.toggle("is-active", _0x16f653);
    _0x1aae00.setAttribute("aria-selected", _0x16f653 ? "true" : "false");
  });
  const _0x759980 = document.getElementById("detailHint");
  if (_0x759980) {
    _0x759980.textContent = Pt() ? l ? "Tap row to locate in 3D" : s ? "タップで行を3D連動" : "点按行可在 3D 中定位" : l ? "Double click row to locate in 3D" : s ? "行をダブルクリックで3D表示連動" : "双击行可在 3D 中定位";
  }
  if (_0x31b722 === "preview" && c && c.containers.length) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (Ne) {
        Tt();
      } else {
        ht(u);
      }
    }));
  }
}
function Ht() {
  const _0x5eace5 = document.getElementById("actionBar");
  const _0x1002a6 = document.getElementById("leftCol");
  const _0x4876a9 = document.getElementById("mActionDock");
  document.documentElement.classList.toggle("m-ui", Pt());
  if (Pt()) {
    document.documentElement.dataset.mPanel ||= "setup";
    if (_0x5eace5 && _0x4876a9 && _0x5eace5.parentElement !== _0x4876a9) {
      _0x4876a9.appendChild(_0x5eace5);
    }
    Rt(document.documentElement.dataset.mPanel || "setup");
  } else {
    delete document.documentElement.dataset.mPanel;
    if (_0x5eace5 && _0x1002a6 && _0x5eace5.parentElement !== _0x1002a6) {
      _0x1002a6.appendChild(_0x5eace5);
    }
    document.querySelectorAll("#mTabs .m-tab").forEach(_0x18ccb8 => {
      _0x18ccb8.classList.toggle("is-active", _0x18ccb8.dataset.panel === "setup");
      _0x18ccb8.setAttribute("aria-selected", _0x18ccb8.dataset.panel === "setup" ? "true" : "false");
    });
    const _0x573d8d = document.getElementById("detailHint");
    if (_0x573d8d) {
      _0x573d8d.textContent = l ? "Double click row to locate in 3D" : s ? "行をダブルクリックで3D表示連動" : "双击行可在 3D 中定位";
    }
    requestAnimationFrame(Tt);
  }
}
document.getElementById("mTabs").addEventListener("click", _0x1edd84 => {
  const _0x42a479 = _0x1edd84.target.closest(".m-tab");
  if (_0x42a479) {
    Rt(_0x42a479.dataset.panel);
  }
});
const Nt = document.getElementById("advToggle");
if (Nt) {
  Nt.addEventListener("click", () => {
    document.getElementById("advBox").classList.toggle("is-open");
  });
}
if (It.addEventListener) {
  It.addEventListener("change", Ht);
} else {
  It.addListener(Ht);
}
Ht();
document.getElementById("ctype").addEventListener("change", _0x3bf385 => {
  const _0x19c6be = i[_0x3bf385.target.value];
  if (_0x19c6be) {
    document.getElementById("cl").value = _0x19c6be.l;
    document.getElementById("cw").value = _0x19c6be.w;
    document.getElementById("ch").value = _0x19c6be.h;
    document.getElementById("cm").value = _0x19c6be.maxLoad;
    document.getElementById("cdw").value = _0x19c6be.doorW;
    document.getElementById("cdh").value = _0x19c6be.doorH;
  }
  Bt();
});
["cl", "cw", "ch", "cdw", "cdh"].forEach(_0x4743b6 => document.getElementById(_0x4743b6).addEventListener("input", Bt));
document.getElementById("cgap").addEventListener("input", St);
document.getElementById("btnAdd").onclick = () => {
  d.push(k());
  B();
  Mt();
};
document.getElementById("btnClear").onclick = () => {
  d = [];
  B();
  Mt();
  const _0x25fe60 = document.getElementById("canvasHud");
  if (_0x25fe60) {
    _0x25fe60.classList.add("hidden");
  }
};
document.getElementById("btnTpl").onclick = function () {
  const _0x14bf37 = l ? ["Name", "Length", "Width", "Height", "Weight", "Qty", "IsPallet", "PalletL", "PalletW", "PerLayer", "PalletLayers", "PerPallet", "PalletMaxLoad", "PalletTare", "PalletH", "AllowRotate", "ThisWayUp", "DoNotStack", "DoNotRoll", "Priority", "Group", "MaxTopLoad", "MaxStackLayers", "SideLayTopOnly"] : s ? ["品名", "長", "幅", "高", "単重", "数量", "パレット", "パレット長", "パレット幅", "1層あたり数量", "パレット層数", "パレット積載数", "パレット最大耐荷重", "パレット自重", "パレット高", "水平回転許可", "天地無用", "段積み禁止", "転がし禁止", "優先度", "グループ", "天面耐荷重", "段積み上限", "最上段のみ横積み可"] : ["名称", "长", "宽", "高", "单重", "数量", "是否托盘", "托盘长", "托盘宽", "每层数量", "每托层数", "每托数量", "托盘最大承重", "托盘重", "托盘高", "允许水平旋转", "向上", "禁止堆叠", "禁止滚动", "优先级", "分组", "最大上层承重", "堆码限制层数", "顶层可侧放"];
  const _0x5f5d1d = l ? "Yes" : s ? "有" : "是";
  const _0x11bde5 = l ? "No" : s ? "無" : "否";
  const _0x57ad9f = [[l ? "Sample A" : s ? "サンプルA" : "样品A", 400, 300, 300, 20, 50, _0x5f5d1d, 1200, 1000, "", "", "", 1000, 0, 150, _0x5f5d1d, _0x5f5d1d, _0x11bde5, _0x11bde5, 1, "", 0, 0, _0x11bde5]];
  const _0x532dfb = wt.utils.book_new();
  const _0x1bb121 = l ? "Template" : s ? "テンプレート" : "模板";
  wt.utils.book_append_sheet(_0x532dfb, wt.utils.aoa_to_sheet([_0x14bf37, _0x57ad9f]), _0x1bb121);
  const _0x4582de = l ? "container_loading_template.xlsx" : s ? "コンテナ積載テンプレート.xlsx" : "装柜导入模板.xlsx";
  wt.writeFile(_0x532dfb, _0x4582de);
};
document.getElementById("fileIn").addEventListener("change", _0x2491ca => {
  if (_0x2491ca.target.files[0]) {
    (function (_0x2e02a5) {
      const _0x540429 = new FileReader();
      _0x540429.onload = _0x14842e => {
        const _0x3a43c2 = wt.read(_0x14842e.target.result, {
          type: "array"
        });
        const _0x54722e = _0x3a43c2.Sheets[_0x3a43c2.SheetNames[0]];
        const _0x8b11fc = wt.utils.sheet_to_json(_0x54722e, {
          header: 1
        });
        if (_0x8b11fc.length < 2) {
          return;
        }
        const _0x4ca99c = _0x8b11fc[0].map(_0x454f38 => String(_0x454f38 ?? "").trim());
        const _0x13c735 = (..._0x2a4e04) => {
          for (const _0x1223f6 of _0x2a4e04) {
            const _0x3d68a2 = _0x4ca99c.indexOf(_0x1223f6);
            if (_0x3d68a2 >= 0) {
              return _0x3d68a2;
            }
          }
          return -1;
        };
        const _0x340f38 = [];
        for (let _0x2e37a2 = 1; _0x2e37a2 < _0x8b11fc.length; _0x2e37a2++) {
          const _0x4165d9 = _0x8b11fc[_0x2e37a2];
          if (!_0x4165d9 || _0x4165d9.every(_0x5652c7 => _0x5652c7 === "" || _0x5652c7 == null)) {
            continue;
          }
          const _0x10974d = k();
          _0x10974d.name = _0x4165d9[_0x13c735("名称", "Name", "品名")] ?? _0x10974d.name;
          _0x10974d.l = xt(_0x4165d9[_0x13c735("长", "Length", "L", "長")]);
          _0x10974d.w = xt(_0x4165d9[_0x13c735("宽", "Width", "W", "幅")]);
          _0x10974d.h = xt(_0x4165d9[_0x13c735("高", "Height", "H")]);
          _0x10974d.weight = xt(_0x4165d9[_0x13c735("单重", "Weight", "Wt", "単重")]);
          _0x10974d.qty = xt(_0x4165d9[_0x13c735("数量", "Qty", "Quantity")]);
          const _0x4cbf80 = _0x4165d9[_0x13c735("是否托盘", "IsPallet", "Pallet", "パレット")];
          _0x10974d.isPallet = _0x4cbf80 === true || ("" + _0x4cbf80).includes("是") || ("" + _0x4cbf80).toLowerCase() === "yes" || ("" + _0x4cbf80).includes("有");
          _0x10974d.palletL = xt(_0x4165d9[_0x13c735("托盘长", "PalletL", "パレット長")]);
          _0x10974d.palletW = xt(_0x4165d9[_0x13c735("托盘宽", "PalletW", "パレット幅")]);
          _0x10974d.palletPerLayer = Math.max(0, Math.floor(xt(_0x4165d9[_0x13c735("每层数量", "每托每层数量", "PerLayer", "1層あたり数量")])));
          _0x10974d.palletLayers = Math.max(0, Math.floor(xt(_0x4165d9[_0x13c735("每托层数", "托盘层数", "PalletLayers", "パレット層数")])));
          _0x10974d.perPallet = xt(_0x4165d9[_0x13c735("每托数量", "PerPallet", "パレット積載数")]);
          _0x10974d.perPalletManual = Math.max(0, Math.floor(_0x10974d.perPallet));
          _0x10974d.palletMaxLoad = xt(_0x4165d9[_0x13c735("托盘最大承重", "托盘承重", "托盘最大载重", "PalletMaxLoad", "パレット最大耐荷重")]);
          _0x10974d.palletWeight = xt(_0x4165d9[_0x13c735("托盘重", "托盘重量", "PalletTare", "PalletWeight", "パレット自重")]);
          _0x10974d.palletH = xt(_0x4165d9[_0x13c735("托盘高", "PalletH", "パレット高")]);
          const _0x59960b = _0x13c735("允许水平旋转", "允许旋转", "AllowRotate", "水平回転許可");
          if (_0x59960b >= 0) {
            _0x10974d.allowRotate = $(_0x4165d9[_0x59960b], true);
          }
          const _0x13f0d7 = _0x13c735("向上", "This Way Up", "ThisWayUp", "天地無用");
          const _0x249ac3 = _0x13c735("允许侧放", "允许倒置");
          if (_0x13f0d7 >= 0) {
            _0x10974d.thisWayUp = $(_0x4165d9[_0x13f0d7], true);
          } else if (_0x249ac3 >= 0) {
            _0x10974d.thisWayUp = !$(_0x4165d9[_0x249ac3], false);
          }
          const _0x22174b = _0x13c735("禁止堆叠", "Do Not Stack", "DoNotStack", "段積み禁止");
          const _0x55423d = _0x13c735("允许堆叠");
          if (_0x22174b >= 0) {
            _0x10974d.doNotStack = $(_0x4165d9[_0x22174b], false);
          } else if (_0x55423d >= 0) {
            _0x10974d.doNotStack = !$(_0x4165d9[_0x55423d], true);
          }
          const _0xb23aaf = _0x13c735("禁止滚动", "禁止翻滚", "禁止滚动或翻滚", "Do Not Roll", "DoNotRoll", "転がし禁止");
          if (_0xb23aaf >= 0) {
            _0x10974d.doNotRoll = $(_0x4165d9[_0xb23aaf], false);
          }
          const _0x425639 = _0x13c735("顶层可侧放", "侧放仅顶层", "顶层侧放", "Side Lay on Top", "SideLayTopOnly", "最上段のみ横積み可");
          if (_0x425639 >= 0) {
            _0x10974d.sideTopOnly = $(_0x4165d9[_0x425639], false);
          }
          const _0x11d1a3 = _0x13c735("摆放朝向", "指定朝向", "Orientation", "向き");
          if (_0x11d1a3 >= 0) {
            const _0x3239c0 = String(_0x4165d9[_0x11d1a3] ?? "").trim().toUpperCase();
            _0x10974d.orientation = /^[LWH]{3}$/.test(_0x3239c0) && new Set(_0x3239c0).size === 3 ? _0x3239c0 : "auto";
          }
          if (_0x10974d.doNotRoll) {
            _0x10974d.orientation = "auto";
          }
          _0x10974d.priority = xt(_0x4165d9[_0x13c735("优先级", "Priority", "優先度")]) || 2;
          _0x10974d.group = _0x4165d9[_0x13c735("分组", "Group", "グループ")] ?? "";
          _0x10974d.maxTopWeight = xt(_0x4165d9[_0x13c735("最大上层承重", "MaxTopLoad", "天面耐荷重")]);
          _0x10974d.maxLayers = Math.max(0, Math.floor(xt(_0x4165d9[_0x13c735("堆码限制层数", "堆码限制", "最大堆码层数", "MaxStackLayers", "段積み上限")])));
          S(_0x10974d);
          _0x340f38.push(_0x10974d);
        }
        if (_0x340f38.length) {
          d = _0x340f38;
          B();
          Mt();
        }
      };
      _0x540429.readAsArrayBuffer(_0x2e02a5);
    })(_0x2491ca.target.files[0]);
  }
  _0x2491ca.target.value = "";
});
const Ct = document.getElementById("labToggle");
try {
  Ct.checked = localStorage.getItem("cl_lab") === "1";
} catch (_0x52fd32) {}
function At() {
  document.getElementById("labPanel").classList.toggle("hidden", !Ct.checked);
  document.getElementById("btnAiDoc").classList.toggle("hidden", !Ct.checked);
  document.getElementById("aiArea").classList.toggle("hidden", !Ct.checked);
}
async function Ft(_0x5b3550, _0x16840d = {}) {
  const {
    endpoint: _0x5e2be4,
    model: _0x556282
  } = function () {
    throw new Error("AI 服务暂未开放，敬请期待");
  }();
  const _0x3f86d1 = {
    model: _0x556282,
    messages: [{
      role: "user",
      content: _0x5b3550
    }],
    stream: !1,
    think: !1,
    options: {
      temperature: _0x16840d.temperature ?? 0.2,
      num_predict: _0x16840d.num_predict ?? 800
    }
  };
  if (_0x16840d.images) {
    _0x3f86d1.messages[0].images = _0x16840d.images;
  }
  const _0x458d14 = new AbortController();
  const _0x4a5cf3 = setTimeout(() => _0x458d14.abort(), _0x16840d.timeoutMs ?? 180000);
  let _0x2d82c3;
  try {
    _0x2d82c3 = await fetch(_0x5e2be4 + "/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(_0x3f86d1),
      signal: _0x458d14.signal
    });
  } catch (_0x352457) {
    clearTimeout(_0x4a5cf3);
    throw new Error(_0x352457.name === "AbortError" ? "AI 请求超时，请检查服务状态或换更小的文件" : "无法连接 AI 服务：" + _0x352457.message + "（注意跨域与 HTTPS 限制）");
  }
  clearTimeout(_0x4a5cf3);
  if (!_0x2d82c3.ok) {
    throw new Error("AI 服务返回 " + _0x2d82c3.status + "：" + (await _0x2d82c3.text()).slice(0, 140));
  }
  const _0x55d0ec = await _0x2d82c3.json();
  const _0x46f42c = (_0x55d0ec.message && _0x55d0ec.message.content || "").trim();
  if (!_0x46f42c) {
    throw new Error("AI 未返回内容（可能思考占满输出上限，请重试）");
  }
  return _0x46f42c;
}
Ct.addEventListener("change", () => {
  try {
    localStorage.setItem("cl_lab", Ct.checked ? "1" : "0");
  } catch (_0x16a128) {}
  At();
});
At();
const Ot = _0x35d732 => new Promise((_0x2944ef, _0x46635a) => {
  const _0x2cb5e6 = new FileReader();
  _0x2cb5e6.onload = () => _0x2944ef(String(_0x2cb5e6.result).split(",")[1] || "");
  _0x2cb5e6.onerror = _0x46635a;
  _0x2cb5e6.readAsDataURL(_0x35d732);
});
document.getElementById("btnAiDoc").addEventListener("click", () => document.getElementById("aiFileIn").click());
document.getElementById("aiFileIn").addEventListener("change", async _0x267593 => {
  const _0x5dccab = _0x267593.target.files[0];
  _0x267593.target.value = "";
  if (!_0x5dccab) {
    return;
  }
  const _0x5bab30 = document.getElementById("aiDocStatus");
  _0x5bab30.classList.remove("hidden", "err");
  _0x5bab30.innerHTML = "<span class=\"ai-spin\"></span>AI 解析中，通常需要 20~60 秒（大文件更久），请勿关闭页面…";
  try {
    let _0x54e746;
    let _0x4a8831 = "你是装箱数据提取助手。从下面的报价单/装箱单内容中提取全部货物，只输出一个 JSON 数组，不要任何解释或代码块标记。每个元素字段：name(字符串)、l、w、h(数字，毫米)、weight(数字，千克，单件)、qty(整数件数)。缺失字段用默认值 weight=0、qty=0；尺寸若以米或厘米给出请换算为毫米。\n\n单据内容：\n";
    if (/\.pdf$/i.test(_0x5dccab.name)) {
      const _0x229c6e = await async function (_0x4c0a61) {
        const _0x5d97d7 = await _0x4c0a61.arrayBuffer();
        const _0x5e836c = window.pdfjsLib;
        if (!_0x5e836c) {
          throw new Error("PDF 组件尚未加载完成，请稍后重试");
        }
        _0x5e836c.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
        const _0x15403b = await _0x5e836c.getDocument({
          data: _0x5d97d7
        }).promise;
        let _0x45c765 = "";
        for (let _0x5e5bce = 1; _0x5e5bce <= Math.min(_0x15403b.numPages, 20); _0x5e5bce++) {
          _0x45c765 += (await (await _0x15403b.getPage(_0x5e5bce)).getTextContent()).items.map(_0x318577 => _0x318577.str).join(" ") + "\n";
        }
        return _0x45c765.slice(0, 24000);
      }(_0x5dccab);
      if (!_0x229c6e.trim()) {
        throw new Error("该 PDF 没有可提取的文字（可能是扫描件/图片型 PDF）；当前模型不支持图片，请改用文字版 PDF 或复制文本另存为 .txt");
      }
      _0x4a8831 += _0x229c6e;
    } else if (/\.(png|jpe?g|webp)$/i.test(_0x5dccab.name)) {
      _0x54e746 = [await Ot(_0x5dccab)];
      _0x4a8831 += "（见附带图片，需要视觉模型支持）请从图片中提取货物清单。";
    } else {
      _0x4a8831 += (await _0x5dccab.text()).slice(0, 24000);
    }
    const _0x1c6368 = function (_0x1fad0a) {
      const _0x50c539 = _0x1fad0a.match(/\[[\s\S]*\]/);
      if (!_0x50c539) {
        throw new Error("AI 未返回有效的货物清单，请重试或换更清晰的单据");
      }
      return JSON.parse(_0x50c539[0]);
    }(await Ft(_0x4a8831, {
      num_predict: 1400,
      temperature: 0.1,
      timeoutMs: 240000,
      images: _0x54e746
    }));
    const _0x73cda8 = [];
    for (const _0x1e0251 of _0x1c6368) {
      const _0x11e8f3 = N(_0x1e0251.l);
      const _0x1a14e1 = N(_0x1e0251.w);
      const _0x4e6b61 = N(_0x1e0251.h);
      if (!(_0x11e8f3 > 0) || !(_0x1a14e1 > 0) || !(_0x4e6b61 > 0)) {
        continue;
      }
      const _0x3953ef = k();
      _0x3953ef.name = String(_0x1e0251.name || "货物" + r).slice(0, 40);
      _0x3953ef.l = _0x11e8f3;
      _0x3953ef.w = _0x1a14e1;
      _0x3953ef.h = _0x4e6b61;
      _0x3953ef.weight = Math.max(0, Number(_0x1e0251.weight) || 0);
      _0x3953ef.qty = C(_0x1e0251.qty);
      _0x73cda8.push(_0x3953ef);
      if (_0x73cda8.length >= 50) {
        break;
      }
    }
    if (!_0x73cda8.length) {
      throw new Error("未能识别出有效货物（至少需要长/宽/高，单位毫米）");
    }
    d = _0x73cda8;
    B();
    Mt();
    _0x5bab30.innerHTML = "✅ 已识别 " + _0x73cda8.length + " 种货物并填入清单，请核对尺寸、单重与数量后再计算";
  } catch (_0x1bf926) {
    _0x5bab30.classList.add("err");
    _0x5bab30.textContent = "❌ " + (_0x1bf926 && _0x1bf926.message || String(_0x1bf926)) + "（不影响手动录入与计算）";
  }
});
document.getElementById("btnAiCalc").addEventListener("click", async () => {
  const _0x3e752c = document.getElementById("aiCalcStatus");
  const _0x58917b = document.getElementById("aiCalc");
  const _0xec3c38 = d.filter(de).map(_0x55c6e0 => ({
    名称: _0x55c6e0.name,
    长: N(_0x55c6e0.l),
    宽: N(_0x55c6e0.w),
    高: N(_0x55c6e0.h),
    单重kg: Math.max(0, Number(_0x55c6e0.weight) || 0),
    数量: C(_0x55c6e0.qty),
    是否托盘: !!_0x55c6e0.isPallet,
    向上: !!_0x55c6e0.thisWayUp,
    禁止堆叠: !!_0x55c6e0.doNotStack,
    禁止翻滚: !!_0x55c6e0.doNotRoll,
    顶层可侧放: !!_0x55c6e0.sideTopOnly && !_0x55c6e0.doNotRoll
  }));
  if (!_0xec3c38.length) {
    alert("请先录入有效货物");
    return;
  }
  const _0x5a524d = {
    柜型: document.getElementById("ctype").value,
    内长mm: N(document.getElementById("cl").value),
    内宽mm: N(document.getElementById("cw").value),
    内高mm: N(document.getElementById("ch").value),
    柜门宽mm: N(document.getElementById("cdw").value),
    柜门高mm: N(document.getElementById("cdh").value),
    最大承重kg: N(document.getElementById("cm").value),
    箱间隙mm: N(document.getElementById("cgap").value)
  };
  _0x3e752c.classList.remove("hidden", "err");
  _0x3e752c.innerHTML = "<span class=\"ai-spin\"></span>AI 计算中，通常需要 30~90 秒，可继续手动操作…";
  _0x58917b.classList.add("hidden");
  _0x58917b.textContent = "";
  try {
    const _0x1f5cdd = "你是装柜计算专家。根据以下集装箱与货物数据，输出装柜计算方案，用中文短句要点，不要 markdown 表格：\n1) 推荐柜型（当前柜型不合适时给出更优选择及理由）与所需柜数；\n2) 每柜预计装载率、每层摆放方式与最大堆叠层数；\n3) 重量校验结果与注意事项。\n数字请基于给定数据推算，不要编造运费价格。\n数据 JSON：\n" + JSON.stringify({
      集装箱: _0x5a524d,
      货物清单: _0xec3c38
    });
    const _0x401063 = await Ft(_0x1f5cdd, {
      num_predict: 1200,
      temperature: 0.3,
      timeoutMs: 240000
    });
    _0x58917b.textContent = _0x401063;
    _0x58917b.classList.remove("hidden");
    _0x3e752c.classList.add("hidden");
  } catch (_0x19342e) {
    _0x3e752c.classList.add("err");
    _0x3e752c.textContent = "❌ " + (_0x19342e && _0x19342e.message || String(_0x19342e)) + "（不影响手动计算）";
  }
});
document.getElementById("btnAiAdvice").addEventListener("click", async () => {
  if (!c) {
    alert("请先点「开始计算」生成方案");
    return;
  }
  const _0x3233ee = document.getElementById("aiAdviceStatus");
  const _0x62cdea = document.getElementById("aiAdvice");
  _0x3233ee.classList.remove("hidden", "err");
  _0x3233ee.innerHTML = "<span class=\"ai-spin\"></span>AI 解读中，通常需要 30~90 秒，可继续查看 3D 与明细…";
  _0x62cdea.classList.add("hidden");
  _0x62cdea.textContent = "";
  try {
    const _0x536343 = {
      柜型: c.spec.name,
      内尺寸mm: [c.spec.l, c.spec.w, c.spec.h],
      限重kg: Math.round(c.spec.maxLoad / 1000),
      柜列表: c.containers.map(_0x349f43 => ({
        柜号: _0x349f43.index + 1,
        件数: _0x349f43.items.length,
        体积装载率: (_0x349f43.loadRate * 100).toFixed(1) + "%",
        已用载重kg: Math.round(F(_0x349f43.usedWeight)),
        告警: _0x349f43.warnings
      })),
      未装载: Be(),
      总告警: c.warnings || []
    };
    const _0x2c0c49 = "你是资深海运装柜顾问。基于以下装柜计算结果，用中文输出三部分，使用短句要点，不要 markdown 表格，不要复述原始数据：\n1) 结果解读：柜数、装载率与重量情况；\n2) 告警与未装载原因逐条解释，并给出应对办法；\n3) 优化建议：如更换柜型组合（例：40HQ+20GP）、调整摆放顺序/箱间隙、托盘化或分批出货；涉及运费只做方向性说明，不要编造具体价格。\n数据 JSON：\n" + JSON.stringify(_0x536343);
    const _0x15e138 = await Ft(_0x2c0c49, {
      num_predict: 1000,
      temperature: 0.4,
      timeoutMs: 240000
    });
    _0x62cdea.textContent = _0x15e138;
    _0x62cdea.classList.remove("hidden");
    _0x3233ee.classList.add("hidden");
  } catch (_0x124d39) {
    _0x3233ee.classList.add("err");
    _0x3233ee.textContent = "❌ " + (_0x124d39 && _0x124d39.message || String(_0x124d39)) + "（不影响方案本身与导出）";
  }
});
document.getElementById("btnCalc").onclick = () => {
  if (h !== "manual") {
    if (!me) {
      window.__clPlanIdx = 0;
    }
    ye();
  } else {
    $e();
  }
};
(function () {
  document.getElementById("modeAuto").onclick = () => ke("auto");
  document.getElementById("modeManual").onclick = () => ke("manual");
  const _0x3f1093 = document.getElementById("zonePacking");
  if (_0x3f1093) {
    _0x3f1093.addEventListener("change", We);
  }
  const _0x1b269e = document.getElementById("manualTable");
  _0x1b269e.addEventListener("input", _0x7a1287 => {
    const _0x303034 = _0x7a1287.target.closest("tr[data-key]");
    if (!_0x303034) {
      return;
    }
    const _0x551602 = p.find(_0x229811 => _0x229811.key === +_0x303034.dataset.key);
    if (!_0x551602) {
      return;
    }
    const _0x4d637d = _0x7a1287.target.dataset.f;
    if (_0x4d637d === "x" || _0x4d637d === "y" || _0x4d637d === "z") {
      _0x551602[_0x4d637d] = _0x7a1287.target.value;
      Me();
    }
  });
  _0x1b269e.addEventListener("change", _0x32f67d => {
    const _0xfda398 = _0x32f67d.target.closest("tr[data-key]");
    if (!_0xfda398) {
      return;
    }
    const _0x3493cb = p.find(_0x1ea6bf => _0x1ea6bf.key === +_0xfda398.dataset.key);
    if (!_0x3493cb) {
      return;
    }
    const _0x54025a = _0x32f67d.target.dataset.f;
    if (_0x54025a === "goodId") {
      _0x3493cb.goodId = +_0x32f67d.target.value;
      const _0x54b35c = d.find(_0x238991 => _0x238991.id === _0x3493cb.goodId);
      if (_0x54b35c) {
        _0x3493cb.orient = be(_0x54b35c);
      }
      Le();
      Me();
    } else if (_0x54025a === "orient") {
      _0x3493cb.orient = _0x32f67d.target.value;
      Me();
    }
  });
  _0x1b269e.addEventListener("click", _0x20a276 => {
    const _0x188595 = _0x20a276.target.closest("[data-del]");
    if (_0x188595) {
      p = p.filter(_0x30166a => _0x30166a.key !== +_0x188595.dataset.del);
      Le();
      Me();
    }
  });
  document.getElementById("btnMAdd").onclick = () => {
    const _0x20825a = d.find(_0x873694 => !_0x873694.isPallet && +_0x873694.l > 0 && +_0x873694.w > 0 && +_0x873694.h > 0);
    if (_0x20825a) {
      p.push({
        key: ++g,
        goodId: _0x20825a.id,
        x: "",
        y: "",
        z: "",
        orient: be(_0x20825a)
      });
      Le();
    } else {
      alert(l ? "Add a valid cargo first" : s ? "先に有効な貨物を追加してください" : "请先录入有效的货物");
    }
  };
  document.getElementById("btnMGen").onclick = () => {
    const _0x1bb9b6 = [];
    for (const _0x44490b of d) {
      if (_0x44490b.isPallet) {
        continue;
      }
      const _0x4b90e0 = C(_0x44490b.qty);
      if (_0x4b90e0 > 0 && N(_0x44490b.l) > 0 && N(_0x44490b.w) > 0 && N(_0x44490b.h) > 0) {
        for (let _0x331f58 = 0; _0x331f58 < _0x4b90e0; _0x331f58++) {
          _0x1bb9b6.push({
            key: ++g,
            goodId: _0x44490b.id,
            x: "",
            y: "",
            z: "",
            orient: be(_0x44490b)
          });
        }
      }
    }
    if (_0x1bb9b6.length) {
      if (p.length + _0x1bb9b6.length > w) {
        alert(l ? "Too many boxes (limit 2000)" : s ? "箱数が多すぎます（上限 2000）" : "箱子数量超过上限 2000，请分批摆放");
      } else {
        p = p.concat(_0x1bb9b6);
        Le();
        Me();
      }
    } else {
      alert(l ? "No cargo with quantity > 0" : s ? "数量が0より大きい貨物がありません" : "没有数量大于 0 的货物");
    }
  };
  document.getElementById("btnMImport").onclick = () => {
    const _0x2d582f = window.__clLastAuto;
    const _0x2a9364 = _0x2d582f && !_0x2d582f.manual && _0x2d582f.containers && _0x2d582f.containers[0] || null;
    if (!_0x2a9364 || !_0x2a9364.items.length) {
      alert(l ? "Run auto calculation first, then import its result" : s ? "先に自動計算を実行してから取り込んでください" : "请先运行一次自动装载，再导入其结果");
      return;
    }
    if (p.length && !confirm(l ? "Replace current manual rows with the auto result?" : s ? "現在の手動リストを自動結果で置き換えますか？" : "用自动结果替换当前手动清单？")) {
      return;
    }
    const _0x418d2c = [];
    let _0x57fe04 = 0;
    for (const _0x512dfc of _0x2a9364.items) {
      const _0x4b9790 = d.find(_0x4b7701 => _0x4b7701.id === _0x512dfc.refId);
      if (_0x4b9790 && !_0x4b9790.isPallet) {
        _0x418d2c.push({
          key: ++g,
          goodId: _0x4b9790.id,
          x: Math.round(_0x512dfc.x),
          y: Math.round(_0x512dfc.y),
          z: Math.round(_0x512dfc.z),
          orient: Se(_0x4b9790, _0x512dfc)
        });
      } else {
        _0x57fe04 += _0x512dfc.count || 1;
      }
    }
    p = _0x418d2c;
    Le();
    Me();
    if (_0x57fe04) {
      alert(l ? "Skipped " + _0x57fe04 + " pallet units (manual mode supports break-bulk only)" : s ? "パレット " + _0x57fe04 + " 件をスキップ（手動はバラ積みのみ）" : "已跳过 " + _0x57fe04 + " 件托盘（手动模式暂只支持散货）");
    }
  };
  document.getElementById("btnMClear").onclick = () => {
    p = [];
    f = new Set();
    Le();
    ve([], 0);
    document.getElementById("manualErrors").classList.add("hidden");
  };
})();
window.addEventListener("pagehide", () => {
  if (me) {
    fe();
  }
});
document.getElementById("btnFbSend").addEventListener("click", async () => {
  const _0x2d5cc2 = document.getElementById("btnFbSend");
  const _0x1ed52f = document.getElementById("fbStatus");
  const _0x3c10bd = document.getElementById("fbText").value.trim();
  const _0xb00b45 = document.getElementById("fbContact").value.trim();
  if (_0x3c10bd) {
    _0x2d5cc2.disabled = !0;
    _0x1ed52f.classList.remove("hidden");
    _0x1ed52f.classList.remove("err");
    _0x1ed52f.innerHTML = "<span class=\"ai-spin\"></span>正在提交…";
    try {
      const _0x1c5114 = /^[^ @]+@[^ @]+[.][^ @]+$/.test(_0xb00b45) && _0xb00b45.length <= 160;
      const _0x56c210 = (_0x3c10bd + "\n\n联系方式：" + (_0xb00b45 || "未填写") + "\n来源页面：" + location.href + "\n提交时间：" + new Date().toLocaleString("zh-CN", {
        hour12: !1
      })).slice(0, 4900);
      const _0x56f8d0 = await fetch("https://api.neutemu.com/store/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-publishable-api-key": "pk_753f3340a946d40fd45b7ff1b5a6900e9fa1bc46c197be1463487182aca47fdc"
        },
        body: JSON.stringify({
          name: "装柜计算器用户",
          email: _0x1c5114 ? _0xb00b45.toLowerCase() : "tool-feedback@neutemu.com",
          company: "",
          topic: "装柜计算器需求反馈",
          message: _0x56c210,
          website: ""
        })
      });
      const _0x44fbf4 = await _0x56f8d0.json().catch(() => null);
      if (_0x56f8d0.ok && _0x44fbf4 && _0x44fbf4.success === true) {
        _0x1ed52f.textContent = "✅ 已提交成功，感谢反馈！";
        document.getElementById("fbText").value = "";
        document.getElementById("fbContact").value = "";
      } else {
        _0x1ed52f.classList.add("err");
        _0x1ed52f.textContent = "❌ " + (_0x44fbf4 && _0x44fbf4.message ? _0x44fbf4.message : "提交未成功，请稍后重试");
      }
    } catch (_0x474bc9) {
      _0x1ed52f.classList.add("err");
      _0x1ed52f.textContent = "❌ 提交未成功，请稍后重试";
    }
    _0x2d5cc2.disabled = !1;
  } else {
    alert("请先填写需求或问题内容");
  }
});
document.getElementById("btnXls").onclick = function () {
  if (!c) {
    return;
  }
  const _0x42df0d = [];
  const _0x353c5a = l ? "Yes" : s ? "有" : "是";
  const _0x1652fd = l ? "No" : s ? "無" : "否";
  const _0x1137b3 = l ? "Cntr " : s ? "コンテナ " : "柜";
  c.containers.forEach((_0x11231e, _0x783ac4) => _0x11231e.items.forEach(_0x1bad83 => {
    _0x42df0d.push(l ? {
      Container: _0x1137b3 + (_0x783ac4 + 1),
      Name: _0x1bad83.name,
      Length: _0x1bad83.L,
      Width: _0x1bad83.W,
      Height: _0x1bad83.H,
      Qty: _0x1bad83.count,
      WeightKg: +(F(_0x1bad83.weight) / _0x1bad83.count).toFixed(3),
      X: +_0x1bad83.x.toFixed(0),
      Y: +_0x1bad83.y.toFixed(0),
      Z: +_0x1bad83.z.toFixed(0),
      Orientation: _0x1bad83.L + "×" + _0x1bad83.W + "×" + _0x1bad83.H,
      Group: _0x1bad83.group,
      Pallet: _0x1bad83.isPallet ? _0x353c5a : _0x1652fd,
      Stackable: !1 === _0x1bad83.stackable ? _0x1652fd : _0x353c5a,
      Rotatable: !1 === _0x1bad83.allowRotate ? _0x1652fd : _0x353c5a,
      ...(_0x1bad83.sideTop === undefined ? {} : {
        SideLayTopOnly: _0x1bad83.sideTop ? _0x353c5a : _0x1652fd
      })
    } : s ? {
      コンテナ: _0x1137b3 + (_0x783ac4 + 1),
      品名: _0x1bad83.name,
      長: _0x1bad83.L,
      幅: _0x1bad83.W,
      高: _0x1bad83.H,
      数量: _0x1bad83.count,
      単重kg: +(F(_0x1bad83.weight) / _0x1bad83.count).toFixed(3),
      X: +_0x1bad83.x.toFixed(0),
      Y: +_0x1bad83.y.toFixed(0),
      Z: +_0x1bad83.z.toFixed(0),
      向き: _0x1bad83.L + "×" + _0x1bad83.W + "×" + _0x1bad83.H,
      グループ: _0x1bad83.group,
      パレット: _0x1bad83.isPallet ? _0x353c5a : _0x1652fd,
      段積み可: !1 === _0x1bad83.stackable ? _0x1652fd : _0x353c5a,
      回転可: !1 === _0x1bad83.allowRotate ? _0x1652fd : _0x353c5a,
      ...(_0x1bad83.sideTop === undefined ? {} : {
        最上段横積み: _0x1bad83.sideTop ? _0x353c5a : _0x1652fd
      })
    } : {
      柜号: "柜" + (_0x783ac4 + 1),
      名称: _0x1bad83.name,
      长: _0x1bad83.L,
      宽: _0x1bad83.W,
      高: _0x1bad83.H,
      数量: _0x1bad83.count,
      单重kg: +(F(_0x1bad83.weight) / _0x1bad83.count).toFixed(3),
      X: +_0x1bad83.x.toFixed(0),
      Y: +_0x1bad83.y.toFixed(0),
      Z: +_0x1bad83.z.toFixed(0),
      朝向: _0x1bad83.L + "×" + _0x1bad83.W + "×" + _0x1bad83.H,
      分组: _0x1bad83.group,
      托盘: _0x1bad83.isPallet ? "是" : "否",
      可堆叠: !1 === _0x1bad83.stackable ? "否" : "是",
      可旋转: !1 === _0x1bad83.allowRotate ? "否" : "是",
      ...(_0x1bad83.sideTop === undefined ? {} : {
        顶层侧放: _0x1bad83.sideTop ? "是" : "否"
      })
    });
  }));
  const _0xfa541e = l ? "Normal" : "正常";
  const _0x3cecc7 = l ? "Review" : s ? "要確認" : "需复核";
  const _0x3f8f9a = c.containers.map((_0x550fb1, _0x595528) => l ? {
    Container: _0x1137b3 + (_0x595528 + 1),
    Type: c.spec.name,
    Dimensions: c.spec.l + "×" + c.spec.w + "×" + c.spec.h,
    Units: _0x550fb1.items.length,
    WeightKg: +O(_0x550fb1.usedWeight),
    RemainingLoadKg: +O(Math.max(0, _0x550fb1.spec.maxLoad - _0x550fb1.usedWeight)),
    VolumeM3: +(_0x550fb1.usedVol / 1000000000).toFixed(3),
    LoadRate: (_0x550fb1.loadRate * 100).toFixed(1) + "%",
    Status: _0x550fb1.warnings.length ? _0x3cecc7 : _0xfa541e
  } : s ? {
    コンテナ: _0x1137b3 + (_0x595528 + 1),
    種類: c.spec.name,
    内寸: c.spec.l + "×" + c.spec.w + "×" + c.spec.h,
    個数: _0x550fb1.items.length,
    総重量kg: +O(_0x550fb1.usedWeight),
    残り積載kg: +O(Math.max(0, _0x550fb1.spec.maxLoad - _0x550fb1.usedWeight)),
    容積m3: +(_0x550fb1.usedVol / 1000000000).toFixed(3),
    積載率: (_0x550fb1.loadRate * 100).toFixed(1) + "%",
    状態: _0x550fb1.warnings.length ? _0x3cecc7 : _0xfa541e
  } : {
    柜号: "柜" + (_0x595528 + 1),
    柜型: c.spec.name,
    内尺寸: c.spec.l + "×" + c.spec.w + "×" + c.spec.h,
    件数: _0x550fb1.items.length,
    总重kg: +O(_0x550fb1.usedWeight),
    剩余载重kg: +O(Math.max(0, _0x550fb1.spec.maxLoad - _0x550fb1.usedWeight)),
    体积m3: +(_0x550fb1.usedVol / 1000000000).toFixed(3),
    装载率: (_0x550fb1.loadRate * 100).toFixed(1) + "%",
    里端半柜kg: _0x550fb1.weightBalance ? +O(_0x550fb1.weightBalance.innerWeight) : "-",
    门端半柜kg: _0x550fb1.weightBalance ? +O(_0x550fb1.weightBalance.doorWeight) : "-",
    最重半柜: _0x550fb1.weightBalance ? (_0x550fb1.weightBalance.lengthRatio * 100).toFixed(1) + "%" : "-",
    纵向重心偏移mm: _0x550fb1.weightBalance ? Math.round(_0x550fb1.weightBalance.cg.x - _0x550fb1.spec.l / 2) : "-",
    状态: _0x550fb1.warnings.length ? "需复核" : "正常"
  });
  const _0x2d81a3 = wt.utils.book_new();
  const _0x49c6bb = l ? "Loading Details" : s ? "積載明細" : "装箱明细";
  const _0x2b39d6 = l ? "Summary" : s ? "サマリー" : "汇总";
  wt.utils.book_append_sheet(_0x2d81a3, wt.utils.json_to_sheet(_0x42df0d), _0x49c6bb);
  wt.utils.book_append_sheet(_0x2d81a3, wt.utils.json_to_sheet(_0x3f8f9a), _0x2b39d6);
  const _0x5b8d17 = Be().map(_0x31f389 => l ? {
    Name: _0x31f389.name,
    Qty: _0x31f389.count,
    WeightKg: +O(_0x31f389.weight, 3),
    Reason: _0x31f389.reason
  } : s ? {
    品名: _0x31f389.name,
    数量: _0x31f389.count,
    重量kg: +O(_0x31f389.weight, 3),
    未積載理由: _0x31f389.reason
  } : {
    名称: _0x31f389.name,
    数量: _0x31f389.count,
    重量kg: +O(_0x31f389.weight, 3),
    未装原因: _0x31f389.reason
  });
  if (_0x5b8d17.length) {
    const _0x4f3c9e = l ? "Unplaced" : s ? "未積載" : "未装载";
    wt.utils.book_append_sheet(_0x2d81a3, wt.utils.json_to_sheet(_0x5b8d17), _0x4f3c9e);
  }
  const _0x47d436 = l ? "container_loading_plan.xlsx" : s ? "コンテナ積載プラン.xlsx" : "装柜方案.xlsx";
  wt.writeFile(_0x2d81a3, _0x47d436);
};
document.getElementById("btnPdf").onclick = function () {
  if (!c) {
    return;
  }
  const _0x44973a = 1140;
  const _0x92a7ac = 1662;
  const _0x49c6da = 60;
  const _0x33e0e6 = "\"Microsoft YaHei\",\"微软雅黑\",\"SimHei\",\"黑体\",\"PingFang SC\",\"Heiti SC\",sans-serif";
  let _0x461054;
  let _0x30e93d;
  let _0x338ef7;
  const _0x1020d0 = [];
  function _0x55732b() {
    if (_0x461054) {
      _0x1020d0.push(_0x461054);
    }
    _0x461054 = document.createElement("canvas");
    _0x461054.width = _0x44973a;
    _0x461054.height = _0x92a7ac;
    _0x30e93d = _0x461054.getContext("2d");
    _0x30e93d.fillStyle = "#fff";
    _0x30e93d.fillRect(0, 0, _0x44973a, _0x92a7ac);
    _0x30e93d.fillStyle = "#111";
    _0x30e93d.textBaseline = "top";
    _0x338ef7 = 60;
  }
  function _0x1177b2(_0x11e08b) {
    if (!_0x461054 || _0x338ef7 + _0x11e08b > 1662) {
      _0x55732b();
    }
  }
  function _0x462e93(_0x16b825, _0x5b9839, _0x45cbd4, _0x1e6013) {
    const _0x44e11e = _0x5b9839 * 1.4 * 6;
    _0x1177b2(_0x44e11e);
    _0x30e93d.fillStyle = _0x1e6013 || "#111";
    _0x30e93d.font = (_0x45cbd4 ? "bold " : "") + _0x5b9839 * 6 + "px " + _0x33e0e6;
    _0x30e93d.fillText(_0x16b825, _0x49c6da, _0x338ef7);
    _0x338ef7 += _0x44e11e;
  }
  function _0x4fcf8d(_0xad32c3, _0x44daf9, _0x376683) {
    (function (_0x30858b, _0x30a1f3, _0x1bc7cc) {
      _0x30e93d.font = _0x30a1f3 + "px " + _0x33e0e6;
      const _0x488821 = [];
      let _0x341e9f = "";
      for (const _0x35ddbb of _0x30858b) {
        if (_0x35ddbb === "\n") {
          _0x488821.push(_0x341e9f);
          _0x341e9f = "";
          continue;
        }
        const _0x2e181a = _0x341e9f + _0x35ddbb;
        if (_0x30e93d.measureText(_0x2e181a).width > _0x1bc7cc && _0x341e9f) {
          _0x488821.push(_0x341e9f);
          _0x341e9f = _0x35ddbb;
        } else {
          _0x341e9f = _0x2e181a;
        }
      }
      if (_0x341e9f) {
        _0x488821.push(_0x341e9f);
      }
      return _0x488821;
    })(_0xad32c3, _0x44daf9 * 6, 1020).forEach(_0x84a99f => _0x462e93(_0x84a99f, _0x44daf9, !1, _0x376683));
  }
  function _0x2e56c5(_0x225b6d, _0x5292f3, _0x4b15b7, _0x5ccf17) {
    const _0x200f03 = _0x5ccf17 * 1.5 * 6 + 36;
    const _0x3d03c2 = [];
    let _0x3b1b5a = _0x49c6da;
    for (const _0x24c53c of _0x4b15b7) {
      _0x3d03c2.push(_0x3b1b5a);
      _0x3b1b5a += _0x24c53c * 6;
    }
    const _0x1f37c6 = _0x3b1b5a - _0x49c6da;
    const _0x15e5e7 = _0x4b15b7.map(_0x593a7c => _0x593a7c * 6);
    function _0x14266d(_0x57927a, _0x576ec4, _0xf0284b) {
      const _0x43d1e7 = _0x15e5e7[_0x576ec4] - 24;
      let _0x8c9296 = String(_0x57927a == null ? "" : _0x57927a);
      let _0x5aafac = _0x5ccf17 * 6;
      _0x30e93d.font = (_0xf0284b ? "bold " : "") + _0x5aafac + "px " + _0x33e0e6;
      if (_0x30e93d.measureText(_0x8c9296).width <= _0x43d1e7) {
        return {
          text: _0x8c9296,
          size: _0x5aafac
        };
      }
      while (_0x5aafac > 24) {
        _0x5aafac -= 3;
        _0x30e93d.font = (_0xf0284b ? "bold " : "") + _0x5aafac + "px " + _0x33e0e6;
        if (_0x30e93d.measureText(_0x8c9296).width <= _0x43d1e7) {
          return {
            text: _0x8c9296,
            size: _0x5aafac
          };
        }
      }
      for (_0x30e93d.font = (_0xf0284b ? "bold " : "") + "24px " + _0x33e0e6; _0x8c9296.length > 1 && _0x30e93d.measureText(_0x8c9296 + "…").width > _0x43d1e7;) {
        _0x8c9296 = _0x8c9296.slice(0, -1);
      }
      return {
        text: _0x8c9296 + "…",
        size: 24
      };
    }
    function _0x483898() {
      _0x1177b2(_0x200f03);
      _0x30e93d.fillStyle = "#2563eb";
      _0x30e93d.fillRect(_0x49c6da, _0x338ef7, _0x1f37c6, _0x200f03);
      _0x30e93d.fillStyle = "#fff";
      for (let _0x40fbe6 = 0; _0x40fbe6 < _0x225b6d.length; _0x40fbe6++) {
        const _0x5a9c13 = _0x14266d(_0x225b6d[_0x40fbe6], _0x40fbe6, !0);
        _0x30e93d.font = "bold " + _0x5a9c13.size + "px " + _0x33e0e6;
        _0x30e93d.fillText(_0x5a9c13.text, _0x3d03c2[_0x40fbe6] + 12, _0x338ef7 + (_0x200f03 - _0x5a9c13.size) / 2);
      }
      _0x338ef7 += _0x200f03;
    }
    _0x483898();
    for (const _0x11ed20 of _0x5292f3) {
      if (_0x338ef7 + _0x200f03 > 1662) {
        _0x55732b();
        _0x483898();
      }
      for (let _0x3a40b4 = 0; _0x3a40b4 < _0x11ed20.length; _0x3a40b4++) {
        const _0x59c3fb = _0x14266d(_0x11ed20[_0x3a40b4], _0x3a40b4, !1);
        _0x30e93d.font = _0x59c3fb.size + "px " + _0x33e0e6;
        _0x30e93d.fillStyle = "#111";
        _0x30e93d.fillText(_0x59c3fb.text, _0x3d03c2[_0x3a40b4] + 12, _0x338ef7 + (_0x200f03 - _0x59c3fb.size) / 2);
      }
      _0x30e93d.strokeStyle = "#e2e8f0";
      _0x30e93d.lineWidth = 1;
      for (let _0x311c69 = 0; _0x311c69 <= _0x3d03c2.length; _0x311c69++) {
        const _0xbcf728 = _0x311c69 < _0x3d03c2.length ? _0x3d03c2[_0x311c69] : _0x49c6da + _0x1f37c6;
        _0x30e93d.beginPath();
        _0x30e93d.moveTo(_0xbcf728, _0x338ef7);
        _0x30e93d.lineTo(_0xbcf728, _0x338ef7 + _0x200f03);
        _0x30e93d.stroke();
      }
      _0x30e93d.beginPath();
      _0x30e93d.moveTo(_0x49c6da, _0x338ef7);
      _0x30e93d.lineTo(_0x49c6da + _0x1f37c6, _0x338ef7);
      _0x30e93d.stroke();
      _0x30e93d.beginPath();
      _0x30e93d.moveTo(_0x49c6da, _0x338ef7 + _0x200f03);
      _0x30e93d.lineTo(_0x49c6da + _0x1f37c6, _0x338ef7 + _0x200f03);
      _0x30e93d.stroke();
      _0x338ef7 += _0x200f03;
    }
  }
  _0x55732b();
  _0x462e93("集装箱装柜作业指引", 12, !0);
  _0x2e56c5(["柜号", "件数", "总重(kg)", "体积(m³)", "装载率", "里端/门端(kg)", "状态"], c.containers.map((_0x2dfcbe, _0x2b4d18) => ["柜" + (_0x2b4d18 + 1), _0x2dfcbe.items.length, O(_0x2dfcbe.usedWeight), (_0x2dfcbe.usedVol / 1000000000).toFixed(2), (_0x2dfcbe.loadRate * 100).toFixed(1) + "%", _0x2dfcbe.weightBalance ? O(_0x2dfcbe.weightBalance.innerWeight) + "/" + O(_0x2dfcbe.weightBalance.doorWeight) + "(" + (_0x2dfcbe.weightBalance.lengthRatio * 100).toFixed(0) + "%)" : "-", _0x2dfcbe.warnings.length ? "需复核" : "正常"]), [16, 14, 26, 22, 20, 66, 26], 7);
  const _0x158415 = u;
  const _0x2b750f = qe;
  qe = -1;
  c.containers.forEach((_0x164943, _0x217c8b) => {
    _0x462e93("柜" + (_0x217c8b + 1) + " · 3D 装柜示意图", 11, !0);
    ht(_0x217c8b);
    (function (_0x3e5502, _0x1ada64) {
      const _0xecb49d = _0x1ada64 * 6;
      _0x1177b2(_0xecb49d);
      try {
        if (Ne && Ne.domElement) {
          _0x30e93d.drawImage(Ne.domElement, _0x49c6da, _0x338ef7, _0x3e5502 * 6, _0xecb49d);
        }
      } catch (_0x23bdb6) {}
      _0x338ef7 += _0xecb49d + 48;
    })(190, 100);
  });
  u = _0x158415;
  qe = _0x2b750f;
  if (c.containers.length) {
    ht(u);
  }
  _0x462e93("货物明细", 11, !0);
  const _0x3ae8ea = [];
  c.containers.forEach((_0x12474f, _0x2908de) => _0x12474f.items.forEach(_0x30dcdf => _0x3ae8ea.push(["柜" + (_0x2908de + 1), _0x30dcdf.name, _0x30dcdf.L + "×" + _0x30dcdf.W + "×" + _0x30dcdf.H, _0x30dcdf.x.toFixed(0) + "," + _0x30dcdf.y.toFixed(0) + "," + _0x30dcdf.z.toFixed(0), _0x30dcdf.group || "-", _0x30dcdf.isPallet ? "是" : "否"])));
  _0x2e56c5(["柜号", "名称", "尺寸(mm)", "坐标(x,y,z)", "分组", "托盘"], _0x3ae8ea, [14, 30, 50, 58, 18, 20], 5.5);
  const _0x421032 = Be().map(_0x5b4fb4 => [_0x5b4fb4.name, _0x5b4fb4.count, O(_0x5b4fb4.weight, 3), _0x5b4fb4.reason]);
  if (_0x421032.length) {
    _0x462e93("未装载清单", 11, true, "#dc2626");
    _0x2e56c5(["名称", "数量", "重量(kg)", "未装原因"], _0x421032, [45, 18, 32, 95], 6);
  }
  _0x462e93("仓库作业说明", 11, !0);
  ["1. 按柜号顺序逐柜装柜，先装柜内里侧、底层货物。", "2. 优先级1(后卸/深处)货物先装；优先级3(先卸/靠门)货物最后装入。", "3. 同分组货物尽量同柜，跨柜时以明细表为准。", "4. 托盘货物按「托盘长×宽」整托码放，注意托盘朝向与纸箱一致性。", "5. 装柜前核对清单尺寸/重量；柜门、支撑、承重或重量分布告警须现场复核。", "6. 本方案为模拟估算，实际装柜以现场操作为准。"].forEach(_0x167d59 => _0x4fcf8d("• " + _0x167d59, 8.5));
  const _0x267418 = [];
  c.warnings.forEach(_0xdeaae4 => _0x267418.push(_0xdeaae4));
  c.containers.forEach(_0x242a48 => _0x242a48.warnings.forEach(_0x16a3d3 => _0x267418.push("柜" + (_0x242a48.index + 1) + ": " + _0x16a3d3)));
  if (_0x267418.length) {
    _0x462e93("告警", 11, true, "#dc2626");
    _0x267418.forEach(_0x7249fc => _0x4fcf8d("[告警] " + _0x7249fc, 8.5, "#dc2626"));
  }
  _0x1020d0.push(_0x461054);
  const {
    jsPDF: _0x260eee
  } = window.jspdf;
  const _0x56433f = new _0x260eee("p", "mm", "a4");
  _0x1020d0.forEach((_0x2baefd, _0x26ba10) => {
    if (_0x26ba10 > 0) {
      _0x56433f.addPage();
    }
    _0x56433f.addImage(_0x2baefd.toDataURL("image/png"), "PNG", 10, 10, 190, 277);
  });
  _0x56433f.save("装柜作业指引.pdf");
};
B();
Mt();