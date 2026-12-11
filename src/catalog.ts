import { MIN_COMPONENT_GAP_MM, type BenchComponent, type BenchState, type CatalogPreset, type Rail, type StarterLayout } from "./types";

/**
 * 教材 P224【实验仪器】+ 任务单要求预置器材清单
 * 常规器材采用固定尺寸，可变光阑独立调节。
 */
export const CATALOG_PRESETS: CatalogPreset[] = [
  // --- 光源与目标 ---
  {
    presetId: "led_source",
    category: "source",
    label: "LED 光源与物屏",
    shortDesc: "亚克力支架白光 LED + 发光 F 物标",
    defaults: {
      kind: "light_source",
      name: "LED 光源/物屏",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 55,
      lightOn: true,
      pattern: "arrow_f",
      objectHeightMm: 6
    }
  },
  {
    presetId: "grating_02",
    category: "source",
    label: "光栅 / 玻璃标尺 (0.2 mm)",
    shortDesc: "显微镜用微小细刻线目标",
    defaults: {
      kind: "grating",
      name: "玻璃标尺 0.2mm",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 24,
      gratingPitchMm: 0.2,
      objectHeightMm: 1.0
    }
  },
  {
    presetId: "color_strip",
    category: "source",
    label: "彩条屏（远处目标）",
    shortDesc: "望远镜观测用彩条标尺",
    defaults: {
      kind: "color_strip",
      name: "彩条屏",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 75,
      treatAsFarTarget: true,
      farDistanceMm: 5000,
      stripWidthMm: 10
    }
  },

  // --- 透镜组（教材 P224：-30, 15, 25, 30, 50, 100, 200 mm 及待测凸/凹镜） ---
  {
    presetId: "convex_100",
    category: "lens",
    label: "凸透镜 f=+100 mm",
    shortDesc: "标准已知/待测薄凸透镜",
    defaults: {
      kind: "convex_lens",
      name: "凸透镜 +100mm",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 32,
      focalLengthMm: 100
    }
  },
  {
    presetId: "convex_200",
    category: "lens",
    label: "凸透镜 f=+200 mm",
    shortDesc: "望远镜常用长焦物镜",
    defaults: {
      kind: "convex_lens",
      name: "凸透镜 +200mm",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 32,
      focalLengthMm: 200
    }
  },
  {
    presetId: "convex_50",
    category: "lens",
    label: "凸透镜 f=+50 mm",
    shortDesc: "短焦辅助/目镜凸透镜",
    defaults: {
      kind: "convex_lens",
      name: "凸透镜 +50mm",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 32,
      focalLengthMm: 50
    }
  },
  {
    presetId: "convex_30",
    category: "lens",
    label: "凸透镜 f=+30 mm",
    shortDesc: "显微镜/望远镜短焦目镜或物镜",
    defaults: {
      kind: "convex_lens",
      name: "凸透镜 +30mm",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 20,
      focalLengthMm: 30
    }
  },
  {
    presetId: "convex_25",
    category: "lens",
    label: "凸透镜 f=+25 mm",
    shortDesc: "显微镜物镜/高倍目镜",
    defaults: {
      kind: "convex_lens",
      name: "凸透镜 +25mm",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 20,
      focalLengthMm: 25
    }
  },
  {
    presetId: "convex_15",
    category: "lens",
    label: "凸透镜 f=+15 mm",
    shortDesc: "超短焦显微物镜",
    defaults: {
      kind: "convex_lens",
      name: "凸透镜 +15mm",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 20,
      focalLengthMm: 15
    }
  },
  {
    presetId: "concave_100",
    category: "lens",
    label: "凹透镜 f=−100 mm",
    shortDesc: "待测发散薄凹透镜",
    defaults: {
      kind: "concave_lens",
      name: "凹透镜 −100mm",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 32,
      focalLengthMm: -100
    }
  },
  {
    presetId: "concave_30",
    category: "lens",
    label: "凹透镜 f=−30 mm",
    shortDesc: "伽利略望远镜凹目镜",
    defaults: {
      kind: "concave_lens",
      name: "凹透镜 −30mm",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 20,
      focalLengthMm: -30
    }
  },

  // --- 像屏 ---
  {
    presetId: "white_screen",
    category: "screen",
    label: "SZ13 白屏（像屏）",
    shortDesc: "带毫米十字刻度，点击弹出放大像",
    defaults: {
      kind: "white_screen",
      name: "SZ13 白屏",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 80
    }
  },
  {
    presetId: "ground_glass",
    category: "screen",
    label: "毛玻璃（磨砂屏）",
    shortDesc: "半透明接收实像，两面可观察",
    defaults: {
      kind: "ground_glass",
      name: "毛玻璃屏",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 70
    }
  },

  // --- 反射镜 ---
  {
    presetId: "plane_mirror",
    category: "mirror",
    label: "平面反射镜",
    shortDesc: "自准直法用，可调偏角与遮黑纸",
    defaults: {
      kind: "plane_mirror",
      name: "平面镜",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 70,
      tiltDeg: 0,
      blocked: false
    }
  },
  {
    presetId: "half_mirror",
    category: "mirror",
    label: "45° 半透明反射镜",
    shortDesc: "显微镜测视放大率引入钢尺标尺",
    defaults: {
      kind: "half_mirror",
      name: "45° 半反镜",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 45,
      tiltDeg: 45
    }
  },

  // --- 测量与辅助器件 ---
  {
    presetId: "aperture",
    category: "accessory",
    label: "圆环带光阑",
    shortDesc: "可变通光孔径，控制光束粗细与景深",
    defaults: {
      kind: "aperture",
      name: "可变光阑",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 12
    }
  },
  {
    presetId: "black_card",
    category: "accessory",
    label: "黑纸遮光片",
    shortDesc: "遮挡光路或平面镜做自准直复核",
    defaults: {
      kind: "black_card",
      name: "黑纸遮光片",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 75
    }
  },
  {
    presetId: "steel_ruler",
    category: "accessory",
    label: "竖直毫米钢尺",
    shortDesc: "配合 45° 半反镜测显微镜视放大率",
    defaults: {
      kind: "steel_ruler",
      name: "毫米钢尺",
      heightOffsetMm: 0,
      lateralOffsetMm: 0,
      radiusMm: 15
    }
  }
];

export function canPlaceAt(state: BenchState, rail: Rail, xMm: number, ignoreId?: string): boolean {
  const aux = rail === "aux";
  return Number.isFinite(xMm) && (!aux || state.auxRailEnabled)
    && xMm >= (aux ? 60 : 0) && xMm <= (aux ? state.auxRailLengthMm : state.railLengthMm)
    && state.components.every(c => c.id === ignoreId || (c.rail ?? "main") !== rail
      || Math.abs(c.xMm - xMm) >= MIN_COMPONENT_GAP_MM);
}

export function createStarterComponents(layout: StarterLayout, nextId: () => string): BenchComponent[] {
  const from = (presetId: string, xMm: number, extra: Partial<BenchComponent> = {}): BenchComponent => {
    const preset = CATALOG_PRESETS.find(p => p.presetId === presetId);
    if (!preset) throw new Error(`Unknown preset: ${presetId}`);
    return { ...preset.defaults, ...extra, id: nextId(), xMm };
  };

  switch (layout) {
    case "empty":
      return [];
    case "coaxial":
    case "single_convex":
      return [from("led_source", 150), from("convex_100", 450, { heightOffsetMm: layout === "coaxial" ? 8 : 0 }), from("white_screen", 600)];
    case "conjugate": {
      const A = 560, f = 100;
      const u = (A - Math.sqrt(A * (A - 4 * f))) / 2;
      return [from("led_source", 100), from("convex_100", 100 + u), from("white_screen", 100 + A)];
    }
    case "autocollimation":
      return [from("led_source", 200), from("convex_100", 300), from("plane_mirror", 420)];
    case "parallel":
      return [from("led_source", 0), from("convex_100", 100), from("convex_200", 360), from("white_screen", 560)];
    case "concave_distance":
    case "concave_auto": {
      // The auxiliary lens alone focuses at 400 mm. A -100 mm lens 50 mm
      // before this focus moves it to 450 mm; 100 mm before it collimates.
      const start = [from("led_source", 0), from("convex_100", 200)];
      return layout === "concave_distance"
        ? [...start, from("concave_100", 350), from("white_screen", 450)]
        : [...start, from("concave_100", 300), from("plane_mirror", 450)];
    }
    case "microscope_base": {
      // The eye is 50 mm behind the eyepiece: v_e = -200 mm puts
      // the virtual image at the 250 mm near point measured from the eye.
      const ue = 1 / (1 / 30 + 1 / 200);
      const vo = 215 - ue;
      const uo = 1 / (1 / 25 - 1 / vo);
      return [from("led_source", 120), from("grating_02", 240 - uo),
        from("convex_25", 240), from("convex_30", 455), from("half_mirror", 480),
        from("steel_ruler", 225, { rail: "aux" })];
    }
    case "telescope_base":
    case "galileo":
      return [from("color_strip", 80, { farDistanceMm: Infinity }), from("convex_200", 400),
        layout === "galileo" ? from("concave_30", 570) : from("convex_30", 630)];
  }
}
