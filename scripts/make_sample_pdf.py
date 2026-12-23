"""生成用于本地验证的两页样卷 PDF。"""

from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen import canvas
import os
import sys

pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))

out = sys.argv[1] if len(sys.argv) > 1 else os.path.join("samples", "sample-exam.pdf")
os.makedirs(os.path.dirname(out), exist_ok=True)

c = canvas.Canvas(out, pagesize=A4)
width, height = A4


def header(page_no: int, title: str) -> None:
    c.setFont("STSong-Light", 20)
    c.drawString(60, height - 70, title)
    c.setFont("STSong-Light", 11)
    c.drawRightString(width - 60, height - 72, f"第 {page_no} 页 / 共 2 页")
    c.setLineWidth(0.6)
    c.line(60, height - 84, width - 60, height - 84)


def question(y: float, no: str, text: str, options: list[str] | None = None, gap: float = 110) -> float:
    c.setFont("STSong-Light", 12)
    c.drawString(64, y, f"{no}. {text}")
    if options:
        c.setFont("STSong-Light", 11)
        for index, option in enumerate(options):
            c.drawString(80, y - 20 - index * 18, option)
        return y - (gap + len(options) * 18)
    return y - gap


header(1, "计算机基础练习题（样卷）")
y = height - 120
y = question(y, "1", "下列哪个不是编程语言？", ["A. Python   B. Java   C. HTML   D. C++"])
y = question(y, "2", "HTTP 状态码 404 表示什么？", ["A. 服务器错误   B. 资源未找到   C. 重定向   D. 未授权"])
y = question(y, "3", "以下属于关系型数据库的是？", ["A. MongoDB   B. Redis   C. PostgreSQL   D. Elasticsearch"])
y = question(y, "4", "TCP 与 UDP 的区别是？", ["A. TCP 可靠、面向连接   B. UDP 可靠、面向连接", "C. 两者都不可靠   D. 两者都保证顺序"])
y = question(y, "5", "操作系统的主要功能不包括？", ["A. 进程管理   B. 内存管理   C. 文件系统   D. 编译代码"])
c.showPage()

header(2, "计算机基础练习题（样卷）")
y = height - 120
y = question(y, "6", "下列哪些是前端框架？（可多选）", ["A. React   B. Vue   C. Django   D. Angular"])
y = question(y, "7", "计算机断电后数据依然保留的是？", ["A. 内存   B. 硬盘   C. 寄存器   D. 缓存"])
y = question(y, "8", "请按从小到大的顺序排列：网络、主机、进程、文件。", gap=60)
c.rect(80, y + 46, 430, 64)
c.setFont("STSong-Light", 9)
c.drawString(84, y + 96, "排序题请在同一格内作答")
y = question(y, "9", "简述 TCP 三次握手的过程。", gap=40)
c.rect(80, y, 430, 120)
c.save()
print("saved", out)
