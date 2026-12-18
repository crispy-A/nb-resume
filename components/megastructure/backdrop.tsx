import m from './megastructure.module.css';

/**
 * 巨构档案库的背景层（/admin 与展示页共用）：
 * 天空 → 巨日 → 云带 → 远/中/近三层剪影 → 轨道环 → 蓝图网格 → 纸纹 → 扫描光带 → 薄雾。
 * 纯装饰（aria-hidden），视差变量 --px / --py 由所在页面的根元素通过 useStagePointer 写入。
 */

/** 四座胶囊塔：位置、尺寸与胶囊舱网格（左侧那座略矮，形成高低错落的天际线） */
const TOWERS = [
  { x: 900, y: 232, w: 104, h: 368, cx: 912, cy: 246, cols: 4, rows: 13, lit: [[0, 2], [2, 8]] },
  { x: 1058, y: 206, w: 104, h: 394, cx: 1070, cy: 220, cols: 4, rows: 15, lit: [[1, 4], [3, 11]] },
  { x: 1216, y: 262, w: 96, h: 338, cx: 1228, cy: 276, cols: 4, rows: 12, lit: [[2, 3], [1, 9]] },
  { x: 1360, y: 300, w: 70, h: 300, cx: 1366, cy: 313, cols: 3, rows: 10, lit: [[1, 6]] },
];
const CELL = 16;
const GAP = 5;

function Capsules({ x, y, cols, rows }: { x: number; y: number; cols: number; rows: number }) {
  return (
    <g>
      {Array.from({ length: rows * cols }, (_, i) => (
        <rect
          key={i}
          x={x + (i % cols) * (CELL + GAP)}
          y={y + Math.floor(i / cols) * (CELL + GAP)}
          width={CELL}
          height={CELL}
          rx={2.5}
        />
      ))}
    </g>
  );
}

export function MegastructureBackdrop({ className = '' }: { className?: string }) {
  return (
    <div className={`${m.backdrop} ${className}`.trim()} aria-hidden="true">
      <div className={m.sky} />
      <div className={m.haze} />
      <Skyline />
      <div className={m.blueprint} />
      <div className={m.grain} />
      <div className={m.scan} />
      <div className={m.veil} />
    </div>
  );
}

/**
 * 地平线上的巨构剪影（四层景深 + 巨日）：
 * 远层板楼与阶梯拱楼 / 中远层桁架管廊、列车、塔吊 / 中层四座胶囊塔（楼板线、悬挑平台、斜拉索、天线）/ 近层阶梯巨台、机库门洞、桁架桥、尺度人形。
 * 全部由基础图元拼成，颜色走 token。
 */
function Skyline() {
  return (
    <svg className={m.skyline} viewBox="0 0 1600 600" preserveAspectRatio="xMidYMax slice" focusable="false">
      <defs>
        <linearGradient id="ms-far" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={m.stopIndigo} stopOpacity="0.26" />
          <stop offset="1" className={m.stopIndigo} stopOpacity="0.06" />
        </linearGradient>
        <linearGradient id="ms-mid-far" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={m.stopBlue} stopOpacity="0.4" />
          <stop offset="1" className={m.stopBlue} stopOpacity="0.16" />
        </linearGradient>
        <linearGradient id="ms-mid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={m.stopBlue} stopOpacity="0.5" />
          <stop offset="1" className={m.stopBlue} stopOpacity="0.22" />
        </linearGradient>
        <linearGradient id="ms-near" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={m.stopDeep} stopOpacity="0.68" />
          <stop offset="1" className={m.stopDeep} stopOpacity="0.52" />
        </linearGradient>
        <radialGradient id="ms-sun" cx="50%" cy="42%" r="62%">
          <stop offset="0" className={m.stopSun1} />
          <stop offset="0.42" className={m.stopSun2} />
          <stop offset="0.68" className={m.stopSun3} />
          <stop offset="1" className={m.stopSun4} />
        </radialGradient>
        <radialGradient id="ms-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0.5" className={m.stopHalo} stopOpacity="0.42" />
          <stop offset="1" className={m.stopHalo} stopOpacity="0" />
        </radialGradient>
        <pattern id="ms-truss" width="34" height="24" patternUnits="userSpaceOnUse">
          <path d="M0 24 L17 0 L34 24 M0 0 H34" className={m.trussLine} />
        </pattern>
        <pattern id="ms-truss-near" width="36" height="24" patternUnits="userSpaceOnUse">
          <path d="M0 24 L18 0 L36 24 M0 0 H36" className={m.trussLineNear} />
        </pattern>
        <clipPath id="ms-tube">
          <rect x="112" y="358" width="886" height="20" />
        </clipPath>
      </defs>

      {/* 巨日：光晕 + 圆盘 + 慢转刻度环（靠画面右侧升起，被塔楼剪影压住一半） */}
      <circle cx="1420" cy="300" r="330" fill="url(#ms-halo)" />
      <circle cx="1420" cy="300" r="205" fill="url(#ms-sun)" className={m.sunDisc} />
      <circle cx="1420" cy="300" r="228" className={m.sunRing} />
      <g className={m.sunRays}>
        <circle cx="1420" cy="300" r="218" className={m.sunTicks} strokeDasharray="2 9" />
        <circle cx="1420" cy="300" r="240" className={m.sunTicksFar} strokeDasharray="1 12" />
        <circle cx="1420" cy="300" r="262" className={m.sunTicksFar} strokeDasharray="18 46" strokeWidth="1.4" />
      </g>

      {/* 云带 */}
      <g className={m.clouds}>
        <ellipse cx="380" cy="140" rx="250" ry="24" className={m.cloud} />
        <ellipse cx="520" cy="164" rx="170" ry="15" className={m.cloud} />
        <ellipse cx="1140" cy="86" rx="220" ry="18" className={m.cloud} />
        <ellipse cx="1210" cy="104" rx="130" ry="12" className={m.cloud} />
      </g>

      {/* 飞鸟：几笔就够了，用慢速往返带来一点生气 */}
      <g className={m.birds}>
        <path d="M560 210 q4 -5 8 0 q4 -5 8 0" />
        <path d="M604 196 q3 -4 6 0 q3 -4 6 0" />
        <path d="M640 218 q3 -3 6 0 q3 -3 6 0" />
      </g>

      {/* 远层：长条板楼 + 阶梯拱楼（越往上体量越小）+ 细塔 */}
      <g className={m.far}>
        <rect x="0" y="392" width="130" height="208" />
        <rect x="146" y="342" width="78" height="258" />
        <rect x="240" y="410" width="170" height="190" />
        <rect x="426" y="318" width="54" height="282" />
        <rect x="496" y="372" width="110" height="228" />
        <rect x="640" y="388" width="420" height="212" />
        <rect x="694" y="340" width="312" height="48" />
        <rect x="744" y="300" width="212" height="40" />
        <rect x="794" y="266" width="112" height="34" />
        <rect x="830" y="240" width="40" height="26" />
        <rect x="1100" y="300" width="14" height="300" />
        <rect x="1126" y="330" width="9" height="270" />
        <rect x="1380" y="350" width="70" height="250" />
        <rect x="1466" y="392" width="134" height="208" />
      </g>
      {/* 远层立面的竖向肋线：给板楼和阶梯拱楼一点结构纹理 */}
      <g>
        {Array.from({ length: 15 }, (_, i) => (
          <line key={i} x1={666 + i * 27} x2={666 + i * 27} y1="396" y2="592" className={m.rib} />
        ))}
        {[158, 172, 190, 204].map((x) => (
          <line key={x} x1={x} x2={x} y1={348} y2="592" className={m.rib} />
        ))}
      </g>
      <path className={m.sunOrbitArc} d="M -80 600 A 1500 1500 0 0 1 1680 600" />
      <path className={m.sunOrbitArcInner} d="M 20 600 A 1120 1120 0 0 1 1580 600" />

      {/* 中远层：桁架管廊 + 桥墩 + 运行中的列车 + 塔吊 */}
      <g className={m.midFar}>
        <rect x="110" y="352" width="890" height="4" />
        <rect x="110" y="356" width="890" height="24" fill="url(#ms-truss)" />
        {[160, 310, 460, 610, 760, 910, 990].map((x) => (
          <rect key={x} x={x} y="380" width="9" height="220" />
        ))}
      </g>
      <g clipPath="url(#ms-tube)">
        <g className={m.train}>
          {[0, 1, 2].map((i) => (
            <g key={i}>
              <rect x={120 + i * 52} y="360" width="46" height="14" rx="1.5" className={m.trainCar} />
              {[0, 1, 2].map((k) => (
                <rect key={k} x={126 + i * 52 + k * 13} y="363" width="8" height="4" style={{ fill: 'var(--g-indigo-deep)', opacity: 0.5 }} />
              ))}
            </g>
          ))}
        </g>
      </g>
      {/* 塔吊：塔身 + 起重臂 + 平衡臂 + 拉杆 + 吊钩 */}
      <path className={m.strokeMid} d="M300 600 V180 M300 180 L470 156 M300 180 L250 192 M470 156 V214 M380 168 V236" />
      <circle cx="470" cy="218" r="3" style={{ fill: 'var(--g-blue)', opacity: 0.45 }} />
      <circle cx="300" cy="172" r="2.6" className={m.beacon} style={{ animationDelay: '0.6s' }} />

      {/* 中层：四座胶囊塔（楼板线 / 悬挑平台） */}
      <g className={m.mid}>
        {TOWERS.map((t) => (
          <rect key={t.x} x={t.x} y={t.y} width={t.w} height={t.h} />
        ))}
        {/* 空中连桥 */}
        <rect x="1004" y="322" width="54" height="26" fill="url(#ms-truss)" />
        <rect x="1004" y="452" width="54" height="16" />
        <rect x="1162" y="372" width="54" height="24" fill="url(#ms-truss)" />
        <rect x="1312" y="420" width="48" height="18" />
        {/* 悬挑平台 */}
        <rect x="856" y="268" width="44" height="8" />
        <rect x="856" y="442" width="44" height="8" />
        <rect x="1162" y="244" width="44" height="8" />
        <rect x="1162" y="300" width="44" height="8" />
        <rect x="1312" y="300" width="36" height="7" />
      </g>
      {/* 楼板线：每 26px 一道，横向挑出 3px，让塔体像结构剖面而不是实心块 */}
      <g>
        {TOWERS.map((t) => (
          <g key={t.x}>
            {Array.from({ length: Math.floor((600 - t.y - 12) / 26) }, (_, r) => (
              <line key={r} x1={t.x - 3} x2={t.x + t.w + 3} y1={t.y + 12 + r * 26} y2={t.y + 12 + r * 26} className={m.slab} />
            ))}
          </g>
        ))}
      </g>
      {/* 胶囊舱网格 + 运行中的舱体电梯 */}
      <g className={m.capsules}>
        {TOWERS.map((t) => (
          <Capsules key={t.x} x={t.cx} y={t.cy} cols={t.cols} rows={t.rows} />
        ))}
      </g>
      <g>
        {TOWERS.map((t) =>
          t.lit.map(([col, row], i) => (
            <rect
              key={`${t.x}-${i}`}
              x={t.cx + col * (CELL + GAP)}
              y={t.cy + row * (CELL + GAP)}
              width={CELL}
              height={CELL}
              rx={2.5}
              className={m.capsuleLit}
              style={{ animationDelay: `${-i * 3.2 - 1}s` }}
            />
          )),
        )}
      </g>
      {/* 尖塔 / 桅杆 / 碟形天线 / 信标 */}
      <line x1="1110" y1="206" x2="1110" y2="104" className={m.strokeMid} />
      <path className={m.strokeMid} d="M1100 132 H1120 M1095 154 H1125" />
      <line x1="952" y1="232" x2="952" y2="176" className={m.strokeMid} />
      <path className={m.strokeMid} d="M942 194 H962" />
      <path className={m.strokeThin} d="M1256 250 a16 16 0 0 0 26 -8 M1266 250 V262" />
      <path className={m.strokeThin} d="M976 222 a14 14 0 0 0 22 -7 M985 222 V232" />
      <circle cx="1110" cy="100" r="3.5" className={m.beacon} />
      <circle cx="952" cy="172" r="3" className={m.beacon} style={{ animationDelay: '0.9s' }} />
      <circle cx="1032" cy="228" r="2.8" className={m.beacon} style={{ animationDelay: '1.7s' }} />
      <circle cx="1264" cy="258" r="2.8" className={m.beacon} style={{ animationDelay: '2.3s' }} />
      {/* 斜拉索：从尖塔顶拉到地面锚点 */}
      <path className={m.cable} d="M1110 104 L1560 600 M1110 104 L700 600" />

      {/* 近层：阶梯巨台 / 坡道 / 机库（门洞透出地平线的青）/ 桁架桥 / 尺度人形 */}
      <g className={m.near}>
        <rect x="0" y="486" width="380" height="114" />
        <rect x="36" y="448" width="310" height="40" />
        <rect x="80" y="414" width="224" height="36" />
        <rect x="128" y="384" width="132" height="32" />
        <rect x="170" y="358" width="52" height="28" />
        <polygon points="400,600 720,552 720,566 430,600" />
        <rect x="1200" y="480" width="400" height="120" />
      </g>
      {/* 基座长楼：两排窄窗缝（少数亮灯），把右下压成"有窗的楼"而不是黑门洞 */}
      <g>
        {Array.from({ length: 22 }, (_, i) => (
          <rect
            key={`a${i}`}
            x={1216 + i * 17}
            y="500"
            width="9"
            height="12"
            className={i % 7 === 2 ? m.litWindow : m.dimWindow}
          />
        ))}
        {Array.from({ length: 22 }, (_, i) => (
          <rect
            key={`b${i}`}
            x={1216 + i * 17}
            y="548"
            width="9"
            height="12"
            className={i % 9 === 4 ? m.litWindow : m.dimWindow}
          />
        ))}
      </g>
      {/* 楼顶天线 */}
      <path className={m.strokeMid} d="M1238 480 V444 M1228 460 H1248" />
      <circle cx="1238" cy="440" r="2.8" className={m.beacon} style={{ animationDelay: '1.4s' }} />
      <g className={m.near}>
        <rect x="430" y="516" width="800" height="3" />
        <rect x="430" y="522" width="800" height="22" fill="url(#ms-truss-near)" />
      </g>
      {/* 近层结构的楼板线：阶梯巨台与机库的分层 */}
      <g>
        {[504, 522, 540, 558, 576].map((y) => (
          <line key={y} x1="0" x2="380" y1={y} y2={y} className={m.slabNear} />
        ))}
        {[468, 484].map((y) => (
          <line key={y} x1="36" x2="346" y1={y} y2={y} className={m.slabNear} />
        ))}
        {[496, 534, 574].map((y) => (
          <line key={y} x1="1200" x2="1600" y1={y} y2={y} className={m.slabNear} />
        ))}
      </g>
      {/* 台阶上的零星亮窗 */}
      <rect x="60" y="470" width="9" height="6" className={m.litWindow} />
      <rect x="176" y="470" width="9" height="6" className={m.litWindow} />
      <rect x="262" y="430" width="9" height="6" className={m.litWindow} />
      <rect x="130" y="404" width="9" height="6" className={m.litWindow} />
      {/* 尺度人形：十几像素高，用来衬出结构的巨大（站在基座长楼左侧的亮背景上，才看得见） */}
      <g className={m.near}>
        <rect x="1184" y="578" width="5" height="14" />
        <circle cx="1186.5" cy="574" r="2.6" />
        <rect x="1170" y="582" width="4" height="10" />
        <circle cx="1172" cy="579" r="2.2" />
        <rect x="1157" y="580" width="4" height="12" />
        <circle cx="1159" cy="576.5" r="2.4" />
        <rect x="1143" y="576" width="5" height="16" />
        <circle cx="1145.5" cy="572" r="2.8" />
      </g>
      {/* 等高线 */}
      <path className={m.contour} d="M0 574 Q 200 566 400 575 T 800 573 T 1200 577 T 1600 570" />
      <path className={m.contour} d="M0 584 Q 240 578 480 585 T 960 583 T 1440 586 T 1600 581" />
      <rect x="0" y="592" width="1600" height="8" className={m.ground} />

      {/* 图纸注记 */}
      <text x="150" y="340" className={m.svgLabel}>TUBE 04</text>
      <text x="1128" y="150" className={m.svgLabel}>ARC-07 / 1:2000</text>
      <text x="1064" y="198" className={m.svgLabel}>ELEV 260</text>
    </svg>
  );
}
