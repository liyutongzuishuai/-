import json
base="/home/lancetfish/Documents/deepseek-harness/default-workspace/plugin-organizer/project-intro-video"
seg=json.load(open(base+"/script/segments.json"))
sb=json.load(open(base+"/script/storyboard.json"))
au=json.load(open(base+"/audio/meta.json"))
def mmss(ms):
    t=ms/1000.0
    return "%d:%04.1f"%(int(t//60),t%60)
L=[]
L.append("# 中文解说稿 — 插件设置收纳")
L.append("")
L.append("> **配音引擎**：本地离线 TTS —— Piper 1.8.0 + 中文模型 zh_CN-huayan-medium（ONNX，63201294 B），CPU 推理，22050 Hz 单声道；length-scale 0.95，峰值统一 −3.0 dBFS。")
L.append("> **离线合规**：模型 phoneme_type=espeak、espeak.voice=cmn，espeak-ng 数据随 piper 包内置；已在 unshare -Urn 独立网络命名空间内复测通过（TCP/UDP 出网均 ENETUNREACH，合成照常成功）。全程未向任何云端服务发送文本。")
L.append("> **用词说明**：该模型无多音字消歧，本稿已规避「行 / 重 / 长 / 得 / 为」等多音字。")
L.append("> **时间轴**：下列时间全部由实际生成音频测量得出（非字数估算），与 storyboard.json、subtitles/narration.srt 同源。")
L.append("")
L.append("## 总览")
L.append("")
L.append("| # | 场景 | 时间轴 | 旁白起点 | 音频时长 | 字数 |")
L.append("|---|---|---|---|---|---|")
for i,s in enumerate(sb["scenes"],1):
    L.append("| %d | %s · %s | %s – %s | %s | %.2fs | %d |"%(i,s["id"],s["title"],mmss(s["startMs"]),mmss(s["endMs"]),mmss(s["startMs"]+s["leadInMs"]),s["audioMs"]/1000.0,s["narrationChars"]))
L.append("| — | **合计** | 0:00.0 – %s | — | **%.3fs** | **%d** |"%(mmss(sb["meta"]["totalMs"]),au["total_duration"],sum(s["narrationChars"] for s in sb["scenes"])))
L.append("")
L.append("## 逐场解说词")
L.append("")
for s in sb["scenes"]:
    L.append("### %s · %s　[%s – %s]"%(s["id"],s["title"],mmss(s["startMs"]),mmss(s["endMs"])))
    L.append("")
    L.append("> %s"%s["narration"])
    L.append("")
    L.append("- 旁白起点 %s · 音频 %.3fs · 本场字幕 %d 条 · 分句对齐 %s"%(mmss(s["startMs"]+s["leadInMs"]),s["audioMs"]/1000.0,len(s["subtitles"]),s["subtitleAlignedBy"]))
    L.append("- 画面：%s"%s["viz"])
    L.append("")
open(base+"/script/narration.md","w").write("\n".join(L)+"\n")
md=open(base+"/script/narration.md").read()
missing=[s["id"] for s in seg["segments"] if s["text"] not in md]
print("narration.md bytes:",len(md))
print("stale/missing segments:", missing if missing else "none")
srt=open(base+"/subtitles/narration.srt").read().replace("\n","").replace(" ","")
ok=all(s["text"][:6].replace("，","") in srt for s in seg["segments"])
print("every segment opening appears in SRT:", ok)