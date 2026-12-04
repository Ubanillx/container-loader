import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "集装箱装柜计算工具",
  description: "集装箱 3D 装柜计算：自动装载、托盘规划、同规格网格排布方案、手动摆放与 Excel/PDF 导出",
  icons: {
    icon: "/brand/topmax-icon.ico",
    shortcut: "/brand/topmax-icon.ico",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const M_UI_BOOT = `(function(){var m=window.matchMedia('(max-width:1023.98px)');function a(){document.documentElement.classList.toggle('m-ui',m.matches);if(m.matches){if(!document.documentElement.dataset.mPanel)document.documentElement.dataset.mPanel='setup';}else{delete document.documentElement.dataset.mPanel;}}a();if(m.addEventListener)m.addEventListener('change',a);else if(m.addListener)m.addListener(a);})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <head>
        <script dangerouslySetInnerHTML={{ __html: M_UI_BOOT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
