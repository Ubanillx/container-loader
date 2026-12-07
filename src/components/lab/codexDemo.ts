/** The demo requires one 20GP and one 40HQ. */
export const codexDemoPrompt = `加载以下多柜演示并立即计算。这条请求明确授权替换当前货物清单和柜源。
先调用 get_workspace_state，然后用 set_goods（replace）写入两项货物（尺寸 mm，单重 kg）：
- 高柜展示架：11500 × 2200 × 2500，单重 800，1 件，thisWayUp=true、doNotStack=true、doNotRoll=true。
- 标准设备箱：5500 × 2200 × 2100，单重 500，1 件，thisWayUp=true、doNotStack=true、doNotRoll=true。
再调用 configure_fleet，柜源为 20GP maxCount=1 cost=1，40HQ maxCount=1 cost=2，fleetMaxTotal=2，cgap=0。然后调用 run_packing，依据真实结果报告每柜装载情况。`;
