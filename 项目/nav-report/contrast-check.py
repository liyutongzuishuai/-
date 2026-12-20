#!/usr/bin/env python3
"""WCAG 2.x relative-luminance contrast check for the four product text colours.

Formula (WCAG 2.x):
  c_srgb = channel/255
  c_lin  = c_srgb/12.92                        if c_srgb <= 0.03928
           ((c_srgb+0.055)/1.055) ** 2.4       otherwise
  L      = 0.2126*R_lin + 0.7152*G_lin + 0.0722*B_lin
  ratio  = (L_lighter + 0.05) / (L_darker + 0.05)
"""
def lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

def lum(hexstr):
    h = hexstr.lstrip('#')
    r, g, b = (int(h[i:i+2], 16) for i in (0, 2, 4))
    return 0.2126*lin(r) + 0.7152*lin(g) + 0.0722*lin(b)

def ratio(fg, bg):
    a, b = lum(fg), lum(bg)
    hi, lo = max(a, b), min(a, b)
    return (hi + 0.05) / (lo + 0.05)

BG_WHITE = '#FFFFFF'
BG_CHIP  = '#E8F0FF'          # the pill / chip background actually bound to these texts

candidates = {
    '高德深色': '#1E4FD6',
    '百度深色': '#C0272D',
    '腾讯深色': '#0B7A3D',
    '花瓣深色(旧)': '#B8760A',
    '花瓣深色(新)': '#96590A',
    'reviewer建议 #A8660A': '#A8660A',
    'captain否决 #9E5F00': '#9E5F00',
    'spec 原色·花瓣': '#F5A524',
}

print(f"{'色值':<24}{'白底 #FFFFFF':>14}{'胶囊底 #E8F0FF':>18}{'均≥4.5?':>10}")
print('-' * 68)
for name, hexv in candidates.items():
    w, c = ratio(hexv, BG_WHITE), ratio(hexv, BG_CHIP)
    ok = 'PASS' if (w >= 4.5 and c >= 4.5) else 'FAIL'
    print(f"{name:<20}{hexv:>6}{w:>12.2f}:1{c:>16.2f}:1{ok:>10}")

print()
print("spec 原色在两种底上的对比度（说明为何必须用深变体）：")
for name, hexv in [('高德 #2F6BFF','#2F6BFF'), ('百度 #E5484D','#E5484D'),
                   ('腾讯 #12A150','#12A150'), ('花瓣 #F5A524','#F5A524')]:
    print(f"  {name:<16} 白底 {ratio(hexv,BG_WHITE):.2f}:1   胶囊底 {ratio(hexv,BG_CHIP):.2f}:1")
