<script>
(function () {
  var urlLang = (new URLSearchParams(window.location.search).get('lang') || 'zh-CN').toLowerCase();
  window.TOOL_LANG = urlLang.startsWith('ja') ? 'ja' : (urlLang.startsWith('en') ? 'en' : 'zh-CN');
  function applyStaticI18n() {
    var lang = window.TOOL_LANG;
    if (lang === 'zh-CN') return;
    var isEn = lang === 'en';

    // Title
    document.title = isEn ? '3D Container Loading Calculator' : '3D コンテナ積載計算ツール';

    // Mobile Tabs
    var mTabs = document.querySelectorAll('#mTabs button');
    if (mTabs.length >= 3) {
      mTabs[0].textContent = isEn ? 'Setup' : '設定';
      mTabs[1].textContent = isEn ? '3D Preview' : '3Dプレビュー';
      mTabs[2].textContent = isEn ? 'Results' : '計算結果';
    }

    // Section 1: Container Setup
    var sec1H2 = document.querySelector('section.tool-card:nth-of-type(1) h2');
    if (sec1H2) sec1H2.textContent = isEn ? 'Container Setup' : 'コンテナ設定';
    var sec1Hint = document.querySelector('section.tool-card:nth-of-type(1) .sec-hint');
    if (sec1Hint) sec1Hint.textContent = isEn ? 'Standard Types · Custom' : '標準タイプ · カスタム可能';

    var ctype = document.getElementById('ctype');
    if (ctype && ctype.parentElement) {
      ctype.parentElement.childNodes[0].textContent = isEn ? 'Type ' : 'タイプ ';
      var optCust = ctype.querySelector('option[value="CUSTOM"]');
      if (optCust) optCust.textContent = isEn ? 'Custom' : 'カスタム';
    }
    var cgap = document.getElementById('cgap');
    if (cgap && cgap.parentElement) {
      cgap.parentElement.childNodes[0].textContent = isEn ? 'Cargo Gap (H) (mm)' : '荷物すき間・水平(mm)';
      cgap.parentElement.title = isEn ? 'Horizontal clearance between cartons for loading/unloading' : '荷積み・荷降ろし用の水平隙間（高さ方向は直積み）';
    }
    var cl = document.getElementById('cl');
    if (cl && cl.parentElement) cl.parentElement.childNodes[0].textContent = isEn ? 'Length (mm)' : '内寸・長(mm)';
    var cw = document.getElementById('cw');
    if (cw && cw.parentElement) cw.parentElement.childNodes[0].textContent = isEn ? 'Width (mm)' : '内寸・幅(mm)';
    var ch = document.getElementById('ch');
    if (ch && ch.parentElement) ch.parentElement.childNodes[0].textContent = isEn ? 'Height (mm)' : '内寸・高(mm)';
    var cm = document.getElementById('cm');
    if (cm && cm.parentElement) {
      cm.parentElement.childNodes[0].textContent = isEn ? 'Max Payload (kg)' : '最大積載重量(kg)';
      cm.parentElement.title = isEn ? 'Payload reference; please check actual container door plate and road limits.' : '参考 Payload。実際のコンテナ銘板および輸送制限をご確認ください。';
    }

    var advToggle = document.getElementById('advToggle');
    if (advToggle) advToggle.textContent = isEn ? 'Door Dimensions & Loading Sequence' : 'ドア寸法と積載順序';
    var cdw = document.getElementById('cdw');
    if (cdw && cdw.parentElement) {
      cdw.parentElement.childNodes[0].textContent = isEn ? 'Door Width (mm)' : 'ドア幅(mm)';
      cdw.parentElement.title = isEn ? 'Check whether cargo can enter through container door' : '貨物がコンテナドアを通過できるか検証します';
    }
    var cdh = document.getElementById('cdh');
    if (cdh && cdh.parentElement) {
      cdh.parentElement.childNodes[0].textContent = isEn ? 'Door Height (mm)' : 'ドア高(mm)';
      cdh.parentElement.title = isEn ? 'Check whether cargo can enter through container door' : '貨物がコンテナドアを通過できるか検証します';
    }
    var packOrder = document.getElementById('packOrder');
    if (packOrder && packOrder.parentElement) {
      packOrder.parentElement.childNodes[0].textContent = isEn ? 'Loading Priority / Order ' : '積載順序（優先度） ';
      var opts = packOrder.options;
      if (opts.length >= 4) {
        opts[0].text = isEn ? 'Bottom-up (Bottom first, inside out)' : '下から上（底面優先、奥から手前）';
        opts[1].text = isEn ? 'Inside-out (Deep end first, then up)' : '奥から手前（奥面優先、手前へ積層）';
        opts[2].text = isEn ? 'Outside-in (Door side first)' : '手前から奥（ドア側優先）';
        opts[3].text = isEn ? 'Side-to-side (Width first)' : '片側から反対側（幅方向優先）';
      }
    }
    var sameSkuStackLabel = document.getElementById('sameSkuStackLabel');
    if (sameSkuStackLabel) {
      sameSkuStackLabel.textContent = isEn ? 'Stack same cargo types only (No cross-SKU stacking)' : '同一貨物のみ上下段積み（異品目の混載段積み禁止）';
      if (sameSkuStackLabel.parentElement) {
        sameSkuStackLabel.parentElement.title = isEn ? 'When enabled, cartons can only be stacked vertically on top of the same cargo type.' : '有効にすると、同一種類の貨物のみが上下に段積みされ、異品目同士の混載段積みを防止します。';
      }
    }
    var uniformOrientationLabel = document.getElementById('uniformOrientationLabel');
    if (uniformOrientationLabel) {
      uniformOrientationLabel.textContent = isEn ? 'Uniform orientation per SKU (one orientation per cargo type)' : '同一規格の貨物は単一の向きで積載（1品目1方向）';
      if (uniformOrientationLabel.parentElement) {
        uniformOrientationLabel.parentElement.title = isEn ? 'When enabled, the algorithm picks the single best orientation per cargo type and uses only that; disable to allow mixed orientations for a higher fill rate. For pallets, use the fork-direction lock in cargo entry.' : '有効にすると、貨物ごとに積載量が最大となる単一の向きを自動選択し、その向きのみを使用します。パレットは貨物登録の「フォーク挿入方向」で統一してください。';
      }
    }
    // 分段装载 / 禁止散货上托盘 / ? 帮助弹窗文案
    var setT = function(id, en, ja) { var el = document.getElementById(id); if (el) el.textContent = isEn ? en : ja; };
    var setTitle = function(id, en, ja) { var el = document.getElementById(id); if (el && el.parentElement) el.parentElement.title = isEn ? en : ja; };
    setT('balanceLabel', 'Balance cargo weight between the inner and door halves', '奥側とドア側の貨物重量を均等化');
    setT('zonePackingLabel', 'Staged loading by SKU', 'SKU別分区積載');
    setTitle('zonePackingLabel', 'When enabled, identical cargo goes into the same loading zone along the container length for batch handling; zones follow priority order, cargo unloaded first stays near the door.', '有効にすると、同一貨物をコンテナ長方向の同一ゾーンに配置します。ゾーンは優先度順で、先降ろし貨物はドア側に配置されます。');
    setT('zoneOverlapLabel', 'Zone overlap length', 'ゾーン重なり長さ');
    setT('zoneOverlapAutoLabel', 'Auto', '自動');
    setT('zoneOverlapCustomLabel', 'Custom length', '長さ指定');
    setT('noLooseOnPalletLabel', 'No loose cargo on pallet cargo', 'バラ貨物のパレット貨物上への積載禁止');
    setTitle('noLooseOnPalletLabel', 'When enabled, loose cargo may not be placed on palletized cargo.', '有効にすると、バラ貨物をパレット貨物の上に積載できなくなります。');
    setT('helpStackTitle', 'Stack same cargo only', '同一貨物のみ段積み');
    setT('helpStackDesc', 'Only identical cargo may be stacked together; max stack height follows each cargo\u2019s layer limit.', '同一貨物同士のみ段積み可能。最大段積み高さは貨物の段積み制限に従います。');
    setT('helpZoneTitle', 'Staged loading by SKU', 'SKU別分区積載');
    setT('helpZoneDesc', 'Identical cargo goes into the same loading zone along the container length for batch handling. Zones follow priority order; cargo unloaded first stays near the door.', '同一貨物をコンテナ長方向の同一ゾーンに配置し、一括荷扱いを容易にします。ゾーンは優先度順で、先降ろし貨物はドア側に配置されます。');
    setT('helpZoneSvgZ2', 'Zone 2', 'ゾーン2');
    setT('helpZoneSvgZ1', 'Zone 1 \u00B7 Door', 'ゾーン1・ドア');
    setT('helpOverlapTitle', 'Zone overlap length', 'ゾーン重なり長さ');
    setT('helpOverlapDesc', 'How far two adjacent loading zones may overlap. Cargo types mix inside the overlap band to avoid wasting space at zone boundaries.', '隣接する2つのゾーンが重なり合える距離。重なり領域では異なる貨物が適度に混載され、境界部の空間浪費を防ぎます。');
    setT('helpPalletTitle', 'No loose cargo on pallet cargo', 'バラ貨物のパレット貨物上積載禁止');
    setT('helpPalletDesc', 'When enabled, loose cargo may not be placed on palletized cargo.', '有効にすると、バラ貨物をパレット貨物の上に置くことはできません。');
    setT('helpPalletSvgP', 'Pallet cargo', 'パレット貨物');
    setT('helpPalletSvgL', 'Loose', 'バラ貨物');
    var theoryLabel = document.querySelector('.theory-label');
    if (theoryLabel) theoryLabel.textContent = isEn ? 'Theoretical Max Capacity' : '理論最大容積';
    var theoryCap = document.getElementById('theoryCap');
    if (theoryCap) theoryCap.textContent = isEn ? 'Enter carton size below to calculate' : '荷物寸法を入力後に表示';

    // Section 2: Cargo Entry
    var sec2H2 = document.querySelector('section.tool-card:nth-of-type(2) h2');
    if (sec2H2) sec2H2.textContent = isEn ? 'Cargo Entry' : (isJa ? '貨物登録' : '货物录入');
    var sec2Hint = document.querySelector('section.tool-card:nth-of-type(2) .sec-hint');
    if (sec2Hint) sec2Hint.textContent = isEn ? 'Cartons / Pallets · Multi-SKU' : (isJa ? '段ボール / パレット · 複数品目' : '纸箱 / 托盘 · 多品类');
    setT('singleContainerLabel', 'Use one container only (list remaining cargo)', 'コンテナ1本のみ使用（残りは未積載に表示）');
    var cargoUnitLabel = document.getElementById('cargoUnitLabel');
    if (cargoUnitLabel) cargoUnitLabel.textContent = isEn ? 'Dimensions' : (isJa ? '寸法単位' : '尺寸单位');
    var cargoUnit = document.getElementById('cargoUnit');
    if (cargoUnit) cargoUnit.setAttribute('aria-label', isEn ? 'Cargo dimension unit' : (isJa ? '貨物寸法単位' : '货物尺寸单位'));
    var btnAdd = document.getElementById('btnAdd');
    if (btnAdd) btnAdd.textContent = isEn ? '＋ Add' : (isJa ? '＋ 追加' : '＋ 添加');
    var btnClear = document.getElementById('btnClear');
    if (btnClear) btnClear.textContent = isEn ? 'Clear' : (isJa ? 'クリア' : '清空');
    var btnTpl = document.getElementById('btnTpl');
    if (btnTpl) btnTpl.textContent = isEn ? 'Template' : (isJa ? 'テンプレート' : '模板');
    var btnAiDoc = document.getElementById('btnAiDoc');
    if (btnAiDoc) btnAiDoc.textContent = isEn ? '🤖 AI Parse' : (isJa ? '🤖 AI 読取' : '🤖 AI 读单');
    var importLabel = document.querySelector('label:has(#fileIn)');
    if (importLabel) importLabel.childNodes[0].textContent = isEn ? 'Import' : (isJa ? 'インポート' : '导入');
    var goodsHint = document.querySelector('.goods-hint');
    if (goodsHint) goodsHint.textContent = isEn
      ? 'Enter dimensions in the unit selected above; weight is in kg. Leave Qty blank or 0 to auto-fill container (max 1 auto item). Top Load 0 = no limit; Max Layers = max vertical layers (1 = floor only, 0 = unlimited); Priority 1 = deep/last out, 3 = door/first out. Handling marks: This Way Up / Do Not Stack / Do Not Roll / No Side Lay / No Upright.'
      : (isJa
        ? '寸法は上で選択した単位、重量は kg で入力します。数量空欄または0で自動満載（1品目限定）。天面耐荷重 0＝無制限；段積み上限＝最大積載層数（1＝最下段のみ、0＝無制限）；優先度 1＝奥側（後降ろし）、3＝ドア側（先降ろし）。荷扱い指示マーク：天地無用 / 段積み禁止 / 転がし禁止 / 横積み禁止 / 縦積み禁止。'
        : '尺寸按上方所选单位输入，重量单位 kg；数量留空或填 0 时自动装满单柜（每次限一个自动项）。顶部承重 0＝不限；堆码限制＝该货物最多叠放层数（1＝只能放柜底，0＝不限）；优先级 1＝后卸/深处，3＝先卸/靠门。运输标志：向上 / 禁止堆叠 / 禁止翻滚 / 禁止侧放 / 禁止竖放（朝向都不勾＝每个面都能放到底部）。');

    // Lab section
    var labRowSpan = document.querySelector('.lab-title') || document.querySelector('.lab-row span');
    if (labRowSpan) labRowSpan.textContent = isEn ? '🧪 Lab: AI Document · Smart Calculation · Plan Insights' : (isJa ? '🧪 ラボ：AI読取 · 最適計算 · プラン解説' : '🧪 实验室：AI 读单 · 智能计算 · 方案解读');
    var labBadge = document.getElementById('labBadge');
    if (labBadge) labBadge.textContent = isEn ? 'Unavailable' : (isJa ? '利用停止中' : '暂不可用');
    var labNoticeTitle = document.getElementById('labNoticeTitle');
    if (labNoticeTitle) labNoticeTitle.textContent = isEn ? 'Under Maintenance · Temporarily Unavailable' : (isJa ? 'メンテナンス中 · 現在利用不可' : '功能升级维护中 · 暂不可用');
    var labNoticeDesc = document.getElementById('labNoticeDesc');
    if (labNoticeDesc) labNoticeDesc.textContent = isEn
      ? 'The AI cloud interface is currently undergoing upgrades and is temporarily unavailable. 3D container calculation, pallet packing, details, and Excel/PDF export run locally in your browser and are fully functional.'
      : (isJa ? 'AIクラウドインターフェースの更新中のため、現在本機能はご利用いただけません。3D積載計算、パレット計算、詳細一覧、Excel/PDF出力はブラウザ内で動作するため、通常通りご利用いただけます。' : 'AI 接口正在进行算法与算力升级，该实验室功能当前暂不可用。集装箱 3D 装柜计算、托盘规划、货物明细与 Excel/PDF 导出均在浏览器本地高性能运行，完全不受影响，请使用常规录入与计算。');

    // Action Bar
    var btnCalc = document.getElementById('btnCalc');
    if (btnCalc) btnCalc.textContent = isEn ? 'Calculate' : '計算開始';
    var btnXls = document.getElementById('btnXls');
    if (btnXls) btnXls.textContent = isEn ? 'Export Excel' : 'Excel 出力';
    var btnPdf = document.getElementById('btnPdf');
    if (btnPdf) btnPdf.textContent = isEn ? 'Export PDF' : 'PDF 出力';

    // 模式切换 + 手动摆放
    var modeAuto = document.getElementById('modeAuto');
    if (modeAuto) modeAuto.textContent = isEn ? 'Auto Load' : (isJa ? '自動積載' : '自动装载');
    var modeManual = document.getElementById('modeManual');
    if (modeManual) modeManual.textContent = isEn ? 'Manual Place' : (isJa ? '手動配置' : '手动摆放');
    var manualTitle = document.getElementById('manualTitle');
    if (manualTitle) manualTitle.textContent = isEn ? 'Manual Placement' : (isJa ? '手動配置' : '手动摆放');
    var manualHint = document.getElementById('manualHint');
    if (manualHint) manualHint.textContent = isEn ? 'Place each box' : (isJa ? '箱単位で指定' : '逐箱指定位置');
    var coordHint = document.getElementById('coordHint');
    if (coordHint) coordHint.textContent = isEn
      ? 'Coordinates (mm): X = container length (0 at inner end → door), Y = width (0 at left → right), Z = height (0 = floor up). Orientation options are filtered by this cargo\'s handling marks.'
      : (isJa ? '座標（mm）：X＝コンテナ長方向（0＝奥→ドア）、Y＝幅方向（0＝左→右）、Z＝高さ（0＝床から上）。向きの選択肢は荷扱いマークで絞り込まれます。' : '坐标系（mm）：X＝柜长方向（0 在柜内端 → 柜门），Y＝柜宽方向（0 在左侧 → 右侧），Z＝高度（0＝地板向上）。朝向下拉已按该货物的运输标志过滤。');
    var btnMAdd = document.getElementById('btnMAdd');
    if (btnMAdd) btnMAdd.textContent = isEn ? '＋ Add Box' : (isJa ? '＋ 箱を追加' : '＋ 添加箱子');
    var btnMGen = document.getElementById('btnMGen');
    if (btnMGen) btnMGen.textContent = isEn ? 'Generate by Qty' : (isJa ? '数量で生成' : '按数量生成');
    var btnMImport = document.getElementById('btnMImport');
    if (btnMImport) btnMImport.textContent = isEn ? 'Import Auto Result' : (isJa ? '自動結果を取込' : '从自动结果导入');
    var btnMClear = document.getElementById('btnMClear');
    if (btnMClear) btnMClear.textContent = isEn ? 'Clear' : (isJa ? 'クリア' : '清空');

    // Section 3: 3D Preview
    var emptyTitle = document.querySelector('.empty-title');
    if (emptyTitle) emptyTitle.textContent = isEn ? 'Awaiting Calculation' : '積載計算待ち';
    var emptyDesc = document.querySelector('.empty-desc');
    if (emptyDesc) emptyDesc.textContent = isEn
      ? 'Configure container and cargo on the left, then click "Calculate" to generate 3D loading simulation.'
      : '左側のコンテナと貨物を設定後、「計算開始」をクリックすると3D積載シミュレーションが生成されます。';
    var sec3H2 = document.querySelector('#threeArea h2');
    if (sec3H2) sec3H2.textContent = isEn ? '3D Preview' : '3Dプレビュー';

    // 3D Legend chips
    var chips = document.querySelectorAll('#threeArea .legend-chip');
    chips.forEach(function(c) {
      var t = c.textContent.trim();
      if (t.includes('托盘底座')) c.childNodes[1].textContent = isEn ? 'Pallet' : 'パレット';
      else if (t.includes('货物（按 SKU 配色')) c.childNodes[1].textContent = isEn ? 'Cargo (Colored by SKU)' : '貨物（SKU別カラー表示）';
      else if (t.includes('层排交替色')) {
        var inp = c.querySelector('input');
        c.innerHTML = '';
        if (inp) c.appendChild(inp);
        c.appendChild(document.createTextNode(isEn ? ' Alternating Shade' : ' 層・列の交互配色'));
      }
      else if (t.includes('网格 1m')) c.childNodes[1].textContent = isEn ? 'Grid 1m' : 'グリッド 1m';
      else if (t.includes('柜门端')) c.childNodes[1].textContent = isEn ? 'Door Side' : 'ドア側';
      else if (t.includes('左键旋转')) c.textContent = isEn ? '💡 Left drag: Rotate · Right drag: Pan · Scroll: Zoom' : '💡 左ドラッグ: 回転 · 右ドラッグ: 移動 · ホイール: ズーム';
      else if (t.includes('单指旋转')) c.textContent = isEn ? '1 finger: Rotate · 2 fingers: Pan/Zoom · Tap: Select' : '1本指: 回転 · 2本指: 移動/ズーム · タップ: 選択';
    });

    // Feedback section
    var fbH2 = document.querySelector('#fbArea h2');
    if (fbH2) fbH2.textContent = isEn ? 'Feedback' : 'ご意見・ご要望';
    var fbHint = document.querySelector('#fbArea .sec-hint');
    if (fbHint) fbHint.textContent = isEn ? 'Direct to Dev' : '開発者に送信';
    var fbText = document.getElementById('fbText');
    if (fbText) fbText.placeholder = isEn ? 'Need new features or found a bug? Let us know...' : '追加したい機能や問題点など、お気軽にお知らせください…';
    var fbContact = document.getElementById('fbContact');
    if (fbContact) fbContact.placeholder = isEn ? 'Contact (Email / SNS, optional)' : 'ご連絡先（任意・返信希望の場合）';
    var btnFbSend = document.getElementById('btnFbSend');
    if (btnFbSend) btnFbSend.textContent = isEn ? 'Submit Feedback' : 'フィードバックを送信';

    // Section 4: Summary
    var sec4H2 = document.querySelector('#summaryArea h2');
    if (sec4H2) sec4H2.textContent = isEn ? 'Loading Summary' : '積載結果サマリー';
    var calcState = document.getElementById('calcState');
    if (calcState) calcState.textContent = isEn ? 'Configure settings and click Calculate' : '設定完了後に計算開始をクリック';

    // Section 5: Cargo Detail
    var sec5H2 = document.querySelector('#detailArea h2');
    if (sec5H2) sec5H2.textContent = isEn ? 'Cargo Breakdown' : '積載明細';
    var detailHint = document.getElementById('detailHint');
    if (detailHint) detailHint.textContent = isEn ? 'Double click row to locate in 3D' : '行をダブルクリックで3D表示連動';
    var btnDetailToggle = document.getElementById('btnDetailToggle');
    if (btnDetailToggle) btnDetailToggle.textContent = isEn ? 'Collapse Detail' : '明細を折りたたむ';
    var tableSwipeHint = document.querySelector('.table-swipe-hint');
    if (tableSwipeHint) tableSwipeHint.textContent = isEn ? 'Swipe horizontally to view full table, tap row to locate in 3D' : '左右スワイプで全項目表示。タップで行を3D連動。';
  }
  applyStaticI18n();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyStaticI18n);
  }
  window.addEventListener('load', applyStaticI18n);
})();
</script>
