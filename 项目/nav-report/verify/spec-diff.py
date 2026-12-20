import re, html, glob

spec = open("spec.md", encoding="utf-8").read()
parts = re.split(r'\n## (P\d+)｜', spec)
pages = {parts[i]: parts[i + 1] for i in range(1, len(parts), 2)}

SEP = "\u0001"


def hard(s):
    """remove every whitespace char and unescape entities"""
    s = html.unescape(s)
    return re.sub(r"\s+", "", s)


def spec_blocks(body):
    return [m.group(1) for m in re.finditer(r'```\n(.*?)```', body, flags=re.S)]


def svg_stream(path):
    """concatenate text nodes with a separator so cross-element joins are visible"""
    s = open(path, encoding="utf-8").read()
    s = re.sub(r'<!--.*?-->', '', s, flags=re.S)
    chunks = []
    for m in re.finditer(r'<text\b[^>]*>(.*?)</text>', s, flags=re.S):
        inner = re.sub(r'<[^>]+>', '', m.group(1))
        inner = html.unescape(inner)
        if hard(inner):
            chunks.append(hard(inner))
    return chunks


# spec lines that are NOT meant to appear on screen
NO_SCREEN_MARKERS = (
    "数据溯源", "打分依据", "不上屏",
)


def is_onscreen_line(body, line, block_index, nblocks):
    return True


total_real_missing = 0
summary = []
for idx in range(1, 12):
    p = f"P{idx}"
    body = pages[p]
    # cut the body at the first "不上屏" section so off-screen blocks are excluded
    cut = body.find("### 数据溯源")
    if cut == -1:
        cut = body.find("### 打分依据")
    onscreen = body if cut == -1 else body[:cut]
    blocks = spec_blocks(onscreen)
    chunks = svg_stream(f"svg/page-{idx:02d}.svg")
    joined = "".join(chunks)              # zero-gap join
    joined_sep = SEP.join(chunks)

    missing = []
    for b in blocks:
        for line in b.split("\n"):
            t = hard(line)
            if len(t) < 6:
                continue
            if t in joined or t in joined_sep.replace(SEP, ""):
                continue
            # also allow the line split across elements: match as subsequence of
            # the separator stream ignoring separators
            if t in joined_sep.replace(SEP, ""):
                continue
            # allow the line to be present when separators are interleaved
            pat = SEP.join(map(re.escape, [c for c in t]))
            if re.search(pat, joined_sep):
                continue
            missing.append(line.strip())
    summary.append((p, idx, len(blocks), missing))
    total_real_missing += len(missing)

for p, idx, nb, missing in summary:
    flag = "OK " if not missing else "!! "
    print(f"{flag}{p} (page-{idx:02d}) 上屏代码块={nb} 未命中={len(missing)}")
    for m in missing:
        print("      MISSING:", m)
print("\nREAL MISSING ON-SCREEN SPEC LINES:", total_real_missing)
