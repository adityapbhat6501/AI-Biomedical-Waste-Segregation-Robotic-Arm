"""Prepare the raster images for the final report.

- circuit diagram: PDF -> 300 dpi PNG, blank margins trimmed, rotated 90 deg
- certificates: 200 dpi JPEG q88 at the placed size, never upscaled
"""
from pathlib import Path

import pymupdf
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "report" / "images_new"
VEC = ROOT / "report" / "figures_vector"
OUT.mkdir(exist_ok=True)
VEC.mkdir(exist_ok=True)


def save_jpeg(img, path, quality=88):
    img = img.convert("RGB")
    img.save(path, "JPEG", quality=quality, dpi=(200, 200), optimize=True)


def main():
    # ---------------- circuit diagram ----------------
    src = ROOT / "images" / "Circuit_diagram.pdf"
    page = pymupdf.open(src)[0]
    # content bbox measured from the PDF itself
    xs, ys, xe, ye = [], [], [], []
    for b in page.get_text("dict")["blocks"]:
        if b["type"] == 0:
            for line in b["lines"]:
                for span in line["spans"]:
                    x0, y0, x1, y1 = span["bbox"]
                    xs.append(x0); ys.append(y0); xe.append(x1); ye.append(y1)
    pad = 3.0
    clip = pymupdf.Rect(min(xs) - pad, min(ys) - pad, max(xe) + pad, max(ye) + pad)
    pix = page.get_pixmap(dpi=310, clip=clip, colorspace=pymupdf.csRGB, alpha=False)
    raw = OUT / "circuit_diagram_unrotated.png"
    pix.save(raw)
    print("circuit render", pix.width, pix.height, "clip", clip)

    im = Image.open(raw).convert("RGB").rotate(90, expand=True)
    im.save(OUT / "circuit_diagram.png", "PNG", dpi=(300, 300))
    print("circuit final", im.size)
    raw.unlink()

    # ---------------- publication certificate ----------------
    page = pymupdf.open(ROOT / "images" / "certificates" / "ICs.pdf")[0]
    pix = page.get_pixmap(dpi=200, colorspace=pymupdf.csRGB, alpha=False)
    tmp = OUT / "_ics.png"
    pix.save(tmp)
    im = Image.open(tmp)
    w = 1160  # 5.8 in at 200 dpi
    h = round(im.height * w / im.width)
    im = im.resize((w, h), Image.LANCZOS)
    save_jpeg(im, OUT / "cert_publication.jpg")
    print("publication", (w, h))
    tmp.unlink()

    # ---------------- Aditya participation certificate ----------------
    page = pymupdf.open(ROOT / "images" / "certificates" / "AdityaBhat.pdf")[0]
    pix = page.get_pixmap(dpi=300, colorspace=pymupdf.csRGB, alpha=False)
    tmp = OUT / "_aditya.png"
    pix.save(tmp)
    im = Image.open(tmp)
    # the PDF stores the certificate rotated inside a portrait page: correct it
    im = im.rotate(-90, expand=True)
    w = 1072  # 5.36 in at 200 dpi (3.9 in high)
    h = round(im.height * w / im.width)
    im = im.resize((w, h), Image.LANCZOS)
    save_jpeg(im, OUT / "cert_competition_aditya.jpg")
    print("aditya", (w, h))
    tmp.unlink()

    # ---------------- Naveen appreciation certificate ----------------
    im = Image.open(ROOT / "images" / "certificates" / "Naveen Reddy.jpeg")
    w = 1038  # 5.19 in at 200 dpi
    h = round(im.height * w / im.width)
    im = im.resize((w, h), Image.LANCZOS)
    save_jpeg(im, OUT / "cert_competition_naveen.jpg")
    print("naveen", (w, h))

    # ---------------- vector originals ----------------
    import shutil
    for name in ("Circuit_diagram.pdf", "Circuit_diagram.svg"):
        shutil.copy2(ROOT / "images" / name, VEC / name)
    print("vectors copied")


if __name__ == "__main__":
    main()
