export const venues = {
  city: '霓虹天台',
  villa: '海岸客厅',
  orbital: '星际回廊',
  desert: '荒漠星门',
  glacier: '冰川之门',
  studio: '动作棚',
}
export const locationText = {
  city: '雨中的霓虹天台，湿地面倒映灯牌，远处有空中列车',
  villa: '海边的现代客厅，落地窗外是海面与远山，木地板映出窗光',
  orbital: '空间站观景长廊，弧形框架和灯带向远处延伸，舷窗外是行星与星空',
  studio: '中性灰动作棚，地面有米制网格',
  desert: '荒漠峡谷，风沙掠过环形遗迹',
  glacier: '薄雾中的冰川峡湾，黑色礁石和湖水映出巨大的橙色光环',
}
export const looks = {
  natural: ['原色', {}],
  amber: ['琥珀', { warmth: 36, contrast: 12, saturation: 9, vignette: 24, grain: 12 }],
  ocean: ['青橙', { warmth: -9, split: 65, saturation: 10, contrast: 12, vignette: 32 }],
  print: ['负片', { warmth: 9, lift: 21, contrast: 17, saturation: -15, grain: 28, vignette: 24 }],
  silver: ['银幕黑白', { saturation: -100, contrast: 30, vignette: 30, grain: 16 }],
  frost: ['冷调', { saturation: -28, contrast: 6, warmth: -34, lift: 9 }],
  dream: ['柔雾', { lift: 16, saturation: -12, warmth: 20, contrast: -12, exposure: 12 }],
  toy: ['微缩', { blur: 60, plane: 20, contrast: 8, saturation: 20, vignette: 23 }],
}
export const grading = {
  exposure: ['曝光', -100, 100],
  contrast: ['对比度', -80, 80],
  saturation: ['饱和度', -100, 100],
  warmth: ['色温', -100, 100],
  split: ['青橙分色', 0, 100],
  lift: ['褪黑', 0, 60],
  vignette: ['暗角', 0, 100],
  grain: ['颗粒', 0, 100],
  blur: ['景深虚化', 0, 100],
  focus: ['焦点偏移', -100, 100],
  plane: ['焦平面倾斜', -100, 100],
}
export function readGrade(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('调色数据无效')
  const out = {}
  for (const [key, [, lo, hi]] of Object.entries(grading)) {
    if (!Object.hasOwn(raw, key)) continue
    const n = raw[key]
    if (!Number.isInteger(n) || n < lo || n > hi) throw Error('调色参数越界')
    if (n) out[key] = n
  }
  return out
}
export function lookName(g = {}) {
  const m = Object.keys(looks).find((id) =>
    Object.keys(grading).every((k) => (g[k] || 0) === (looks[id][1][k] || 0)),
  )
  return m ? looks[m][0] : '自定义'
}
