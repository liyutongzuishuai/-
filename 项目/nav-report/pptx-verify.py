#!/usr/bin/env python3
"""t8 独立复核：nav-report/国内导航软件对比工作报告.pptx 是否满足 spec §3.7。

§3.7 要求（原文）：「导出后需逐页核对文字未被截断、未被自动缩放。」

本脚本独立于 t9 的核对，重新从 pptx 包与 SVG 源重新计算：
  A. 页数一致
  B. 文字未被截断：SVG 每个文本片段（去空白后）必须出现在对应幻灯片的 <a:t> 串接结果中
  C. 未被自动缩放：
     C1. 字号保真：SVG 每个 font-size(px) 必须出现在该页实际 run 的 <a:rPr sz>（sz/100 = pt）集合中
     C2. 不存在任何 <a:normAutofit fontScale=...> 或 <a:spAutoFit/>
  D. 确认导出的是「已评审冻结版」（headRevision 33）：抽查 t9 修复后才存在的标记
"""
import zipfile, re, html, sys, os

PPTX = 'nav-report/国内导航软件对比工作报告.pptx'
SVGDIR = 'nav-report/svg'
EXPECTED_PAGES = 11

fails = []
def check(cond, label, detail=''):
    print(f"  [{'PASS' if cond else 'FAIL'}] {label}{(' — ' + detail) if detail else ''}")
    if not cond:
        fails.append(label)

z = zipfile.ZipFile(PPTX)
slides = sorted([n for n in z.namelist() if re.match(r'ppt/slides/slide\d+\.xml$', n)],
                key=lambda n: int(re.search(r'(\d+)', n.split('/')[-1]).group(1)))
xml = {i: z.read(n).decode('utf-8') for i, n in enumerate(slides, 1)}

print('A. 页数')
check(len(slides) == EXPECTED_PAGES, f'pptx 幻灯片数 = {len(slides)}（期望 {EXPECTED_PAGES}）')

def svg_fragments(p):
    s = open(f'{SVGDIR}/page-{p:02d}.svg', encoding='utf-8').read()
    out = []
    for m in re.finditer(r'<(text|tspan)\b[^>]*>([^<]*)</\1>', s):
        t = html.unescape(m.group(2)).strip()
        if t:
            out.append(t)
    return out

def svg_fontsizes(p):
    s = open(f'{SVGDIR}/page-{p:02d}.svg', encoding='utf-8').read()
    return {float(v) for v in re.findall(r'<text\b[^>]*font-size="([\d.]+)"', s)}

def norm(t):
    return t.replace(' ', '').replace('\u00a0', '')

print('\nB. 文字未被截断（逐页）')
total_frag = 0
for p in range(1, EXPECTED_PAGES + 1):
    runs = ''.join(html.unescape(r) for r in re.findall(r'<a:t>(.*?)</a:t>', xml[p], re.S))
    blob = norm(runs)
    frags = svg_fragments(p)
    total_frag += len(frags)
    miss = [f for f in frags if norm(f) and norm(f) not in blob]
    check(not miss, f'P{p}: {len(frags)} 个文本片段全部上屏', f'丢失 {len(miss)}: {miss[:3]}' if miss else '')
print(f'  → 合计核对 {total_frag} 个文本片段')

print('\nC1. 字号保真（未被自动缩放）')
for p in range(1, EXPECTED_PAGES + 1):
    run_sz = {int(v) / 100 for v in re.findall(r'<a:rPr[^>]*\bsz="(\d+)"', xml[p])}
    exp = svg_fontsizes(p)
    miss = {e for e in exp if not any(abs(e - v) <= 0.06 for v in run_sz)}
    check(not miss, f'P{p}: SVG {sorted(exp)} ⊆ run {sorted(run_sz)}', f'缺失 {sorted(miss)}' if miss else '')

print('\nC2. 不存在自动缩放属性')
bad = []
for p in range(1, EXPECTED_PAGES + 1):
    for m in re.finditer(r'<a:normAutofit[^>]*/>', xml[p]):
        if 'fontScale' in m.group(0) or 'lnSpcReduction' in m.group(0):
            bad.append((p, m.group(0)))
    if '<a:spAutoFit' in xml[p]:
        bad.append((p, 'spAutoFit'))
check(not bad, '带 fontScale 的 normAutofit / spAutoFit 均为 0 处', str(bad[:3]) if bad else '')

print('\nD. 确认导出的是已评审冻结版（含 t9 修复标记）')
# 注意：必须用「拼接后的文本 run」而不是原始 XML —— 原始 XML 中相邻 run 之间夹着标签，
# 会让跨 run 的短语匹配失败（这是本脚本首版出现的假阴性）。
alltext = norm(''.join(
    html.unescape(r)
    for p in range(1, EXPECTED_PAGES + 1)
    for r in re.findall(r'<a:t>(.*?)</a:t>', xml[p], re.S)
))
allraw = ''.join(xml.values())
markers = {
    'P8 颜色图例（F7 新增）': '颜色对应：高德蓝',
    'P11 全角冒号（L1 修复）': '① 数据缺口：',
    'P4 花瓣·开屏广告单行（F6 修复）': '未见报道（推断无，非证实）',
    'F5 百度口径统一（两页同写法）': '360万公里/41000+城乡镇',
}
for label, needle in markers.items():
    check(norm(needle) in alltext, label)

# OOXML 的 <a:srgbClr val="RRGGBB"/> 不带 '#'，须按裸 6 位十六进制检索
for label, hexv in [('F2 深变体·高德 #1E4FD6', '1E4FD6'),
                    ('F2 深变体·百度 #C0272D', 'C0272D'),
                    ('F2 深变体·腾讯 #0B7A3D', '0B7A3D'),
                    ('F2 深变体·花瓣 #96590A', '96590A')]:
    n = allraw.count(hexv)
    check(n > 0, label, f'srgbClr 出现 {n} 次')
check(allraw.count('B8760A') == 0, '旧花瓣色 B8760A 已不存在（F2 已生效）',
      f"残留 {allraw.count('B8760A')} 次")
check(allraw.count('FEF4E4') == 0 and allraw.count('E8F5EE') == 0,
      'F4 未声明底色 FEF4E4 / E8F5EE 已清零')

print('\n' + '=' * 62)
print(f'结论：{"全部通过 — spec §3.7 满足" if not fails else "存在失败项: " + str(fails)}')
sys.exit(1 if fails else 0)
