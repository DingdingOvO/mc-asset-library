#!/usr/bin/env python3
"""生成站点像素 Logo：等距立方体，三面各一枚图标（媒体/代码/数据）。

@why 站点装的就是代码（JSON 模型定义）、数据（注册表）、媒体（贴图
     音效视频）——三个面各画一枚像素图标。整个图标是纯像素画
     （32×32 设计稿 ×8 放大到 256×256 PNG），不用矢量与浮起层。

等距投影（2:1）：顶面菱形 T(16,0) R(32,8) B(16,16) L(0,8)，
侧面各 16×16 纹素。逐设计像素做逆映射取纹素颜色，再放大成 8×8 块。
"""

import random
from PIL import Image

S = 8           # 每设计像素 = 8×8 PNG 像素
DESIGN = 32     # 设计稿 32×32（立方体投影恰好占满）
OUT = 256

# ---------------- 调色 ----------------
GREENS = [(95, 158, 51), (122, 182, 72), (143, 198, 91), (163, 217, 110)]   # 草 4 阶
DIRTS = [(124, 83, 56), (155, 109, 79), (169, 122, 88), (138, 95, 68)]      # 土 4 阶
GRASS_EDGE = (97, 128, 58)
ICON = (248, 246, 240)     # 图标米白
ICON_DEEP = (201, 183, 146)
OUTLINE = (46, 29, 18)     # 外轮廓深棕

random.seed(263)  # 噪点固定：每次生成同一张图

# ---------------- 三面的 16×16 纹素（先噪点后叠图标） ----------------

def base_top():
    """顶面：草绿噪点"""
    g = [[random.choice((0, 1, 1, 2, 3)) for _ in range(16)] for _ in range(16)]
    return [[GREENS[g[y][x]] for x in range(16)] for y in range(16)]

def base_side(dark=False):
    """侧面：顶部草沿（含锯齿）+ 土棕噪点"""
    tex = []
    for y in range(16):
        row = []
        for x in range(16):
            if y < 2 or (y == 2 and (x * 7 + 3) % 5 < 2):
                c = GRASS_EDGE if not dark else tuple(int(v * 0.85) for v in GRASS_EDGE)
            else:
                idx = random.choice((0, 1, 1, 2, 3))
                c = DIRTS[idx]
                if dark:
                    c = tuple(int(v * 0.85) for v in c)
            row.append(c)
        tex.append(row)
    return tex

def overlay_icon(tex, pts, color):
    for (x, y) in pts:
        tex[y][x] = color
    return tex

def media_pts():
    """顶面：播放三角（实心，朝右）"""
    pts = []
    rows = {4: 1, 5: 2, 6: 3, 7: 4, 8: 4, 9: 3, 10: 2, 11: 1}
    for y, w in rows.items():
        for i in range(w):
            pts.append((4 + i, y))
    return pts

def code_pts():
    """左面：</> —— 两个尖括号 + 中间斜杠"""
    pts = []
    # "<"
    for i, (x, y) in enumerate([(4, 5), (5, 6), (6, 7), (6, 8), (5, 9), (4, 10)]):
        pts.append((x, y))
    # "/"
    for x, y in [(8, 5), (8, 6), (8, 7), (8, 8), (8, 9), (8, 10)]:
        pts.append((x, y))
    # ">"
    for x, y in [(11, 5), (10, 6), (9, 7), (9, 8), (10, 9), (11, 10)]:
        pts.append((x, y))
    return pts

def data_pts():
    """右面：三根柱状图（低/中/高）"""
    pts = []
    cols = [(3, 4, 5), (7, 8, 8), (11, 12, 11)]  # (x0, x1, h)
    for x0, x1, h in cols:
        for x in (x0, x1):
            for y in range(12 - h, 12):
                pts.append((x, y))
        # 柱顶封口
        pts.append((x0, 12 - h))
        pts.append((x1, 12 - h))
    # 底线
    for x in range(2, 14):
        pts.append((x, 12))
    return pts

TOP = overlay_icon(base_top(), media_pts(), ICON)
LEFT = overlay_icon(base_side(), code_pts(), ICON)
RIGHT = overlay_icon(base_side(dark=True), data_pts(), ICON)

# ---------------- 等距逆映射 ----------------

def texel_top(x, y):
    """顶面菱形：返回 (u, v) 或 None。原点 B(16,16)，u 轴→R(1,-0.5)，v 轴→L(-1,-0.5)"""
    dx, dy = x - 16, y - 16
    u = (dx - 2 * dy) / 2
    v = (-2 * dy - dx) / 2
    if 0 <= u < 16 and 0 <= v < 16:
        return int(u), int(v)
    return None

def texel_left(x, y):
    """左面：原点 L(0,8)，a 轴→B(1,0.5)，b 轴向下"""
    if x < 0 or x >= 16:
        return None
    a = x
    b = y - 8 - 0.5 * x
    if 0 <= b < 16:
        return int(a), int(b)
    return None

def texel_right(x, y):
    """右面：原点 B(16,16)，a 轴→R(1,-0.5)，b 轴向下"""
    if x < 16 or x >= 32:
        return None
    a = x - 16
    b = y - 16 + 0.5 * (x - 16)
    if 0 <= b < 16:
        return int(a), int(b)
    return None

def dark_face(tex, u, v):
    """右面在 base_side 里已经压暗，这里不再处理"""
    return tex[v][u]

# ---------------- 逐像素画 ----------------

img = Image.new('RGBA', (OUT, OUT), (0, 0, 0, 0))
px = img.load()

# 设计稿先落到 32×32 的颜色矩阵，再统一放大（并按外轮廓规则描边）
grid = [[None] * DESIGN for _ in range(DESIGN)]
for y in range(DESIGN):
    for x in range(DESIGN):
        t = texel_top(x, y) or texel_left(x, y) or texel_right(x, y)
        if t is None:
            continue
        if texel_top(x, y) is not None:
            grid[y][x] = TOP[t[1]][t[0]]
        elif texel_left(x, y) is not None:
            grid[y][x] = LEFT[t[1]][t[0]]
        else:
            grid[y][x] = RIGHT[t[1]][t[0]]

# 图标右下补一道深色边（刻痕感：图标像素若左/上方是图标色，自身为深色）
# —— 放在放大前做一层简单斜向描边
def icon_edge(tex, pts, color):
    for (x, y) in pts:
        tex[y][x] = color
    return tex

# 外轮廓：与透明相邻的实体像素描深棕
for y in range(DESIGN):
    for x in range(DESIGN):
        if grid[y][x] is None:
            continue
        edge = False
        for dx, dy in ((0, -1), (1, 0), (0, 1), (-1, 0)):
            nx, ny = x + dx, y + dy
            if not (0 <= nx < DESIGN and 0 <= ny < DESIGN) or grid[ny][nx] is None:
                edge = True
                break
        if edge:
            grid[y][x] = OUTLINE

# 放大 + 输出
for y in range(DESIGN):
    for x in range(DESIGN):
        c = grid[y][x]
        if c is None:
            continue
        if len(c) == 3:
            c = (*c, 255)
        for sy in range(S):
            for sx in range(S):
                px[x * S + sx, y * S + sy] = c

img.save('src/assets/logo.png')
img.save('public/favicon.png')
print('logo.png / favicon.png written (256×256)')
