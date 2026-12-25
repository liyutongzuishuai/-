import json
base="/home/lancetfish/Documents/deepseek-harness/default-workspace/plugin-organizer/project-intro-video"
sb=json.load(open(base+"/script/storyboard.json"))
def ts(ms):
    cs=int(round(ms/10.0))
    h=cs//360000; cs%=360000
    m=cs//6000; cs%=6000
    s=cs//100; c=cs%100
    return "%d:%02d:%02d.%02d"%(h,m,s,c)
H=[]
H.append("[Script Info]")
H.append("; 由 storyboard.json 生成：显式 PlayRes 1920x1080，字号即真实像素")
H.append("ScriptType: v4.00+")
H.append("PlayResX: 1920")
H.append("PlayResY: 1080")
H.append("WrapStyle: 2")
H.append("ScaledBorderAndShadow: yes")
H.append("YCbCr Matrix: TV.709")
H.append("")
H.append("[V4+ Styles]")
H.append("Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding")
# 44px 白字 + 2px 黑描边 + 无阴影，底部居中，MarginV 56 落在字幕安全区内
H.append("Style: CN,Noto Sans CJK SC,44,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0.4,0,1,2,0,2,140,140,56,1")
H.append("")
H.append("[Events]")
H.append("Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text")
n=0
for c in sb["subtitles"]:
    txt=c["text"].replace("\n","\\N").replace(",", "，")
    H.append("Dialogue: 0,%s,%s,CN,,0,0,0,,%s"%(ts(c["startMs"]),ts(c["endMs"]),txt))
    n+=1
open(base+"/render/n.ass","w").write("\n".join(H)+"\n")
print("ASS cues:",n)