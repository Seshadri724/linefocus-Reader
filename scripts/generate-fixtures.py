#!/usr/bin/env python3
"""
Generate redistributable single-column book & edge-case PDF fixtures,
hand-labelled ground truth, and pdfminer-extracted text items matching
PDF.js TextItem geometry for deterministic offline layout verification.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from pdfminer.high_level import extract_pages
from pdfminer.layout import LTChar, LTTextBox, LTTextLine
from reportlab.lib.pagesizes import A4, landscape, letter
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parent.parent
FIXTURES_DIR = ROOT / "fixtures"
FIXTURES_DIR.mkdir(parents=True, exist_ok=True)


def build_single_column_book(pdf_path: Path) -> list[dict[str, Any]]:
    """
    Create a 4-page single-column book PDF containing:
      - Page 1: Running header, chapter heading, drop cap, body lines with superscripts,
                footnote block, and bottom page number.
      - Page 2: Running header, subheading, dense body paragraphs with inline superscripts,
                and bottom page number.
      - Page 3: Intentionally blank page (tests blank-page skipping).
      - Page 4: Running header, closing paragraph, footnote, and bottom page number.

    Returns exact ground-truth line annotations for each page.
    """
    w, h = letter  # 612 x 792 pt
    c = canvas.Canvas(str(pdf_path), pagesize=letter)
    c.setTitle("LineFocus Single-Column Reference Book")
    c.setAuthor("LineFocus Test Suite (CC0 Public Domain)")

    ground_truth: list[dict[str, Any]] = []

    # --- PAGE 1 ---
    p1_lines: list[dict[str, Any]] = []
    # Running header
    c.setFont("Times-Italic", 9)
    c.drawString(72, 756, "ON ATTENTIVE READING")
    p1_lines.append({"text": "ON ATTENTIVE READING", "role": "header", "navigable": False})

    # Chapter Heading
    c.setFont("Times-Bold", 20)
    c.drawString(72, 690, "Chapter I: The Quiet Page")
    p1_lines.append({"text": "Chapter I: The Quiet Page", "role": "heading", "navigable": True})

    # Drop cap 'T' spanning lines 1 and 2 of first paragraph
    c.setFont("Times-Bold", 34)
    c.drawString(72, 624, "T")

    c.setFont("Times-Roman", 12)
    c.drawString(102, 644, "he eye moves in quick saccades across a printed line,")
    c.drawString(102, 626, "pausing only briefly before returning to the left margin.")
    p1_lines.append({
        "text": "The eye moves in quick saccades across a printed line,",
        "role": "body",
        "navigable": True,
        "hasDropCap": True,
    })
    p1_lines.append({
        "text": "pausing only briefly before returning to the left margin.",
        "role": "body",
        "navigable": True,
    })

    # Body lines with inline superscripts
    body_p1 = [
        ("When a page is densely typeset, neighboring lines compete", None),
        ("for peripheral attention and pull the reader off course.", "1"),
        ("A calm visual anchor lets the reader stay oriented without", None),
        ("reflowing typography or hiding the surrounding context.", "2"),
        ("Preserving the original page geometry keeps diagrams, margins,", None),
        ("and spatial memory intact across long reading sessions.", None),
    ]
    y = 608
    for text, sup in body_p1:
        c.setFont("Times-Roman", 12)
        c.drawString(72, y, text)
        expected = text
        if sup:
            tw = c.stringWidth(text, "Times-Roman", 12)
            c.setFont("Times-Roman", 7.5)
            c.drawString(72 + tw + 1, y + 4.5, sup)
            expected = f"{text}{sup}"
        p1_lines.append({
            "text": expected,
            "role": "body",
            "navigable": True,
            "hasSuperscript": sup is not None,
        })
        y -= 18

    # Second paragraph
    para2 = [
        "Second paragraph begins after a clear vertical break so that",
        "paragraph rhythm remains natural on desktop and laptop screens.",
        "Keyboard navigation advances one visual line at a time while",
        "holding Shift reveals the entire page instantaneously.",
    ]
    y -= 14
    for text in para2:
        c.setFont("Times-Roman", 12)
        c.drawString(72, y, text)
        p1_lines.append({"text": text, "role": "body", "navigable": True})
        y -= 18

    # Footnote separator + footnotes
    c.setLineWidth(0.5)
    c.line(72, 136, 220, 136)
    footnotes_p1 = [
        "1. Rayner, K. Eye movements in reading and information processing.",
        "2. Spatial layout supports look-back navigation in long-form books.",
    ]
    fy = 120
    for fn in footnotes_p1:
        c.setFont("Times-Roman", 9.5)
        c.drawString(72, fy, fn)
        p1_lines.append({"text": fn, "role": "footnote", "navigable": True})
        fy -= 13

    # Page number footer
    c.setFont("Times-Roman", 10)
    c.drawCentredString(w / 2, 42, "1")
    p1_lines.append({"text": "1", "role": "footer", "navigable": False})

    ground_truth.append({
        "pageNumber": 1,
        "width": w,
        "height": h,
        "reliable": True,
        "reason": "ok",
        "lines": p1_lines,
    })
    c.showPage()

    # --- PAGE 2 ---
    p2_lines: list[dict[str, Any]] = []
    c.setFont("Times-Italic", 9)
    c.drawString(72, 756, "ON ATTENTIVE READING")
    p2_lines.append({"text": "ON ATTENTIVE READING", "role": "header", "navigable": False})

    c.setFont("Times-Bold", 15)
    c.drawString(72, 704, "1.2 Continuity Across Page Boundaries")
    p2_lines.append({"text": "1.2 Continuity Across Page Boundaries", "role": "heading", "navigable": True})

    p2_body = [
        ("Moving past the final line of a page should advance smoothly", None),
        ("to the first body line of the next non-blank page.", None),
        ("Running headers and page numbers are recognized as marginalia", "3"),
        ("so readers do not waste keystrokes stepping through page headers.", None),
        ("Clicking any line jumps focus directly to that line, and zoom", None),
        ("changes preserve the exact line index without losing place.", None),
    ]
    y = 674
    for text, sup in p2_body:
        c.setFont("Times-Roman", 12)
        c.drawString(72, y, text)
        expected = text
        if sup:
            tw = c.stringWidth(text, "Times-Roman", 12)
            c.setFont("Times-Roman", 7.5)
            c.drawString(72 + tw + 1, y + 4.5, sup)
            expected = f"{text}{sup}"
        p2_lines.append({
            "text": expected,
            "role": "body",
            "navigable": True,
            "hasSuperscript": sup is not None,
        })
        y -= 18

    c.setFont("Times-Roman", 10)
    c.drawCentredString(w / 2, 42, "2")
    p2_lines.append({"text": "2", "role": "footer", "navigable": False})

    ground_truth.append({
        "pageNumber": 2,
        "width": w,
        "height": h,
        "reliable": True,
        "reason": "ok",
        "lines": p2_lines,
    })
    c.showPage()

    # --- PAGE 3 (BLANK) ---
    ground_truth.append({
        "pageNumber": 3,
        "width": w,
        "height": h,
        "reliable": True,
        "reason": "blank",
        "lines": [],
    })
    c.showPage()

    # --- PAGE 4 ---
    p4_lines: list[dict[str, Any]] = []
    c.setFont("Times-Italic", 9)
    c.drawString(72, 756, "ON ATTENTIVE READING")
    p4_lines.append({"text": "ON ATTENTIVE READING", "role": "header", "navigable": False})

    p4_body = [
        "After skipping the blank page, reading resumes cleanly here.",
        "All settings and reading positions remain strictly local to the",
        "device using the document fingerprint inside IndexedDB.",
    ]
    y = 700
    for text in p4_body:
        c.setFont("Times-Roman", 12)
        c.drawString(72, y, text)
        p4_lines.append({"text": text, "role": "body", "navigable": True})
        y -= 18

    c.setFont("Times-Roman", 10)
    c.drawCentredString(w / 2, 42, "4")
    p4_lines.append({"text": "4", "role": "footer", "navigable": False})

    ground_truth.append({
        "pageNumber": 4,
        "width": w,
        "height": h,
        "reliable": True,
        "reason": "ok",
        "lines": p4_lines,
    })
    c.showPage()
    c.save()
    return ground_truth


def build_edge_cases(pdf_path: Path) -> list[dict[str, Any]]:
    """
    Create a 5-page edge-case PDF:
      - Page 1: Two-column academic layout (triggers multi-column detection -> manual ruler).
      - Page 2: Dense table layout (triggers table detection -> manual ruler).
      - Page 3: Mixed-size Landscape A4 page with single-column text (supported!).
      - Page 4: Rotated 90-degree page (single-column, supported after rotation normalization).
      - Page 5: Scanned / vector-only page with no text layer (triggers scanned -> manual ruler).
    """
    c = canvas.Canvas(str(pdf_path), pagesize=letter)
    c.setTitle("LineFocus Edge-Case Fixture")
    expected: list[dict[str, Any]] = []

    # Page 1: Two-column
    w, h = letter
    c.setFont("Times-Bold", 14)
    c.drawString(54, 730, "Two-Column Layout Sample")
    c.setFont("Times-Roman", 10.5)
    left_col = [
        "Left column line one explains how two-column",
        "journals pack dense prose side by side on",
        "a single sheet of paper. Line focus in v1",
        "targets single-column books first, so this",
        "layout should be detected reliably and offer",
        "the manual ruler to the reader right away.",
    ]
    right_col = [
        "Right column line one continues the article",
        "across a clear central vertical gutter that",
        "separates the two reading streams. Without",
        "column segmentation, baseline clustering",
        "would merge unrelated clauses across the",
        "gutter, so we flag this page automatically.",
    ]
    y = 696
    for l_txt, r_txt in zip(left_col, right_col):
        c.drawString(54, y, l_txt)
        c.drawString(326, y, r_txt)
        y -= 16
    expected.append({"pageNumber": 1, "expectedReason": "multi-column"})
    c.showPage()

    # Page 2: Dense table
    c.setFont("Helvetica-Bold", 12)
    c.drawString(54, 730, "Quarterly Metrics Table")
    rows = [
        ("Quarter", "Region", "Units", "Revenue", "Delta"),
        ("Q1 2026", "North", "1,240", "$48,200", "+4.2%"),
        ("Q1 2026", "South", "980", "$39,100", "+2.1%"),
        ("Q2 2026", "North", "1,410", "$54,900", "+6.8%"),
        ("Q2 2026", "South", "1,105", "$43,800", "+5.4%"),
        ("Q3 2026", "West", "1,620", "$62,400", "+8.1%"),
    ]
    col_xs = [54, 150, 250, 340, 440]
    y = 695
    c.setFont("Helvetica", 10)
    for row in rows:
        for cx, val in zip(col_xs, row):
            c.drawString(cx, y, val)
        y -= 18
    expected.append({"pageNumber": 2, "expectedReason": "table"})
    c.showPage()

    # Page 3: Mixed-size Landscape A4 (single column, reliable)
    lw, lh = landscape(A4)
    c.setPageSize((lw, lh))
    c.setFont("Times-Roman", 12)
    for idx, line in enumerate([
        "Landscape A4 page verifies mixed page dimensions in the same PDF.",
        "Each page computes its own normalized coordinate box independently.",
        "Zoom and active-line anchoring adapt smoothly to wider pages.",
    ]):
        c.drawString(72, lh - 100 - idx * 20, line)
    expected.append({"pageNumber": 3, "expectedReason": "ok", "expectedLineCount": 3})
    c.showPage()

    # Page 4: Rotated 90 degrees
    c.setPageSize(letter)
    c.setPageRotation(90)
    c.setFont("Times-Roman", 12)
    for idx, line in enumerate([
        "Rotated page line one should normalize cleanly to upright coordinates.",
        "Rotated page line two remains ordered top-to-bottom for the reader.",
    ]):
        c.drawString(72, 680 - idx * 20, line)
    expected.append({"pageNumber": 4, "expectedReason": "ok", "expectedLineCount": 2})
    c.showPage()

    # Page 5: Scanned / non-text drawing only
    c.setPageSize(letter)
    c.setPageRotation(0)
    c.setStrokeColorRGB(0.4, 0.4, 0.4)
    c.rect(90, 200, 430, 480, stroke=1, fill=0)
    c.line(90, 200, 520, 680)
    c.line(90, 680, 520, 200)
    expected.append({"pageNumber": 5, "expectedReason": "scanned-or-blank"})
    c.showPage()

    c.save()
    return expected


def extract_pdfjs_like_items(pdf_path: Path) -> list[dict[str, Any]]:
    """
    Extract text items from a real PDF using pdfminer and format them into the
    exact PDF.js TextItem schema (str, transform [a,b,c,d,e,f], width, height, fontName, dir).
    """
    pages_out: list[dict[str, Any]] = []
    for page_idx, page_layout in enumerate(extract_pages(str(pdf_path)), start=1):
        width = float(page_layout.width)
        height = float(page_layout.height)
        items: list[dict[str, Any]] = []

        def visit(elem: Any) -> None:
            if isinstance(elem, LTTextLine):
                # Split into contiguous font/size runs just like PDF.js text items
                runs: list[dict[str, Any]] = []
                cur_chars: list[LTChar] = []
                cur_font = ""
                cur_size = 0.0
                cur_y0 = 0.0

                def flush() -> None:
                    if not cur_chars:
                        return
                    text = "".join(ch.get_text() for ch in cur_chars)
                    if not text.strip():
                        return
                    x0 = min(ch.x0 for ch in cur_chars)
                    x1 = max(ch.x1 for ch in cur_chars)
                    y0 = min(ch.y0 for ch in cur_chars)
                    y1 = max(ch.y1 for ch in cur_chars)
                    fs = round(cur_size, 2)
                    runs.append({
                        "str": text.rstrip("\n"),
                        "dir": "ltr",
                        "width": round(x1 - x0, 2),
                        "height": round(max(y1 - y0, fs), 2),
                        "transform": [fs, 0, 0, fs, round(x0, 2), round(y0, 2)],
                        "fontName": cur_font,
                        "hasEOL": False,
                    })

                for child in elem:
                    if isinstance(child, LTChar):
                        ch_size = round(float(child.size), 1)
                        ch_font = str(child.fontname)
                        ch_y0 = round(float(child.y0), 1)
                        if (
                            cur_chars
                            and (
                                abs(ch_size - cur_size) > 0.5
                                or abs(ch_y0 - cur_y0) > 1.5
                                or ch_font != cur_font
                            )
                        ):
                            flush()
                            cur_chars = []
                        if not cur_chars:
                            cur_font = ch_font
                            cur_size = ch_size
                            cur_y0 = ch_y0
                        cur_chars.append(child)
                    else:
                        # LTAnno space/newline
                        txt = child.get_text()
                        if txt == " " and cur_chars:
                            # keep space inside run by appending pseudo-char handled via next char x0
                            pass
                flush()
                # Better preserve spaces between words inside each run
                if runs:
                    # Re-extract full text per font/y cluster cleanly
                    items.extend(runs)
            elif hasattr(elem, "__iter__"):
                for child in elem:
                    visit(child)

        # Clean run extraction that preserves exact inter-word spaces
        def extract_lines_clean(elem: Any) -> None:
            if isinstance(elem, LTTextLine):
                raw_segments: list[dict[str, Any]] = []
                buf_text = ""
                buf_x0 = None
                buf_x1 = None
                buf_y0 = None
                buf_y1 = None
                buf_font = None
                buf_size = None

                def flush_seg() -> None:
                    nonlocal buf_text, buf_x0, buf_x1, buf_y0, buf_y1, buf_font, buf_size
                    if buf_text.strip() and buf_x0 is not None and buf_size is not None:
                        raw_segments.append({
                            "str": buf_text.rstrip("\n"),
                            "dir": "ltr",
                            "width": round(float(buf_x1) - float(buf_x0), 2),
                            "height": round(max(float(buf_y1) - float(buf_y0), float(buf_size)), 2),
                            "transform": [
                                round(float(buf_size), 2),
                                0,
                                0,
                                round(float(buf_size), 2),
                                round(float(buf_x0), 2),
                                round(float(buf_y0), 2),
                            ],
                            "fontName": str(buf_font),
                            "hasEOL": False,
                        })
                    buf_text = ""
                    buf_x0 = buf_x1 = buf_y0 = buf_y1 = buf_font = buf_size = None

                for child in elem:
                    if isinstance(child, LTChar):
                        ch_size = round(float(child.size), 1)
                        ch_font = str(child.fontname)
                        ch_y0 = round(float(child.y0), 1)
                        # Split on font size change, baseline jump, or large horizontal gap (columns/tables)
                        gap = (float(child.x0) - float(buf_x1)) if buf_x1 is not None else 0.0
                        if buf_size is not None and (
                            abs(ch_size - buf_size) > 0.6
                            or abs(ch_y0 - float(buf_y0)) > 1.8
                            or gap > max(float(buf_size) * 1.4, 14.0)
                        ):
                            flush_seg()
                        if buf_x0 is None:
                            buf_x0 = float(child.x0)
                            buf_y0 = float(child.y0)
                            buf_y1 = float(child.y1)
                            buf_font = ch_font
                            buf_size = ch_size
                        else:
                            buf_y0 = min(float(buf_y0), float(child.y0))
                            buf_y1 = max(float(buf_y1), float(child.y1))
                        buf_x1 = float(child.x1)
                        buf_text += child.get_text()
                    else:
                        t = child.get_text()
                        if t == " " and buf_text:
                            buf_text += " "
                flush_seg()
                items.extend(raw_segments)
            elif hasattr(elem, "__iter__"):
                for child in elem:
                    extract_lines_clean(child)

        extract_lines_clean(page_layout)
        pages_out.append({
            "pageNumber": page_idx,
            "width": round(width, 2),
            "height": round(height, 2),
            "rotation": 0,
            "items": items,
        })
    return pages_out


def main() -> None:
    book_pdf = FIXTURES_DIR / "single-column-book.pdf"
    edge_pdf = FIXTURES_DIR / "edge-cases.pdf"

    book_gt = build_single_column_book(book_pdf)
    edge_gt = build_edge_cases(edge_pdf)

    book_items = extract_pdfjs_like_items(book_pdf)
    edge_items = extract_pdfjs_like_items(edge_pdf)

    (FIXTURES_DIR / "ground-truth.json").write_text(
        json.dumps(
            {
                "singleColumnBook": book_gt,
                "edgeCases": edge_gt,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    (FIXTURES_DIR / "extracted-items.json").write_text(
        json.dumps(
            {
                "singleColumnBook": book_items,
                "edgeCases": edge_items,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"Generated {book_pdf.name} ({book_pdf.stat().st_size} bytes)")
    print(f"Generated {edge_pdf.name} ({edge_pdf.stat().st_size} bytes)")
    print(f"Extracted {sum(len(p['items']) for p in book_items)} text items from book fixture")
    print(f"Extracted {sum(len(p['items']) for p in edge_items)} text items from edge-case fixture")


if __name__ == "__main__":
    main()
