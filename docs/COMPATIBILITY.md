# PDF Compatibility Matrix (Corpus Run)

Generated: 2026-12-28T11:08:06.310Z

| Document | Category | Pages Tested | Lines Detected | Invariant Failures | Layout Time | Classifications |
| --- | --- | --- | --- | --- | --- | --- |
| Attention Is All You Need (arXiv:1706.03762) (`bdfaa68d89`) | Single-column LaTeX / author grid / math | 15/15 | 544 | 0 | 727.9 ms | {"ok":14,"table":1} |
| Adam: A Method for Stochastic Optimization (arXiv:1412.6980) (`eab9c73ae2`) | Single-column LaTeX / algorithms | 15/15 | 772 | 0 | 432.5 ms | {"ok":15} |
| LoRA: Low-Rank Adaptation (arXiv:2106.09685) (`e9a0d31287`) | Single-column LaTeX / dense tables | 15/26 | 748 | 0 | 383.4 ms | {"ok":15} |
| FlashAttention (arXiv:2205.14135) (`ca7f9fda10`) | Single-column LaTeX / pseudocode & proofs | 15/34 | 761 | 0 | 336.2 ms | {"ok":15} |
| Deep Residual Learning (arXiv:1512.03385) (`1e0651b681`) | Two-column IEEE/CVPR with floats | 12/12 | 948 | 0 | 346.9 ms | {"ok":10,"table":2} |
| BERT (arXiv:1810.04805) (`5692a55147`) | Two-column ACL paper / tables | 12/16 | 865 | 0 | 413.4 ms | {"ok":12} |
| An Image is Worth 16x16 Words (arXiv:2010.11929) (`8ce7b83971`) | Single-column ICLR / figures | 12/22 | 599 | 0 | 333.3 ms | {"ok":12} |
| In Search of an Understandable Consensus Algorithm (Raft) (`5a5c679b6a`) | Two-column USENIX systems paper | 16/18 | 1120 | 0 | 372.3 ms | {"ok":16} |
| MapReduce (OSDI 2004) (`ae84cc48ff`) | Two-column systems paper with code | 13/13 | 1161 | 0 | 239.0 ms | {"ok":13} |
| RFC 9114 — HTTP/3 (`ecc538dc3d`) | Single-column technical spec | 20/57 | 726 | 0 | 274.2 ms | {"ok":20} |
| RFC 8446 — TLS 1.3 | Dense spec with ASCII diagrams | Error | — | — | — | HTTP 404 fetching https://www.rfc-editor.org/rfc/rfc8446.pdf |
| RFC 8259 — JSON Data Interchange Format | Short technical RFC | Error | — | — | — | HTTP 404 fetching https://www.rfc-editor.org/rfc/rfc8259.pdf |
| Pro Git (Chacon & Straub, CC BY-NC-SA) (`6e2d6844b7`) | Code-heavy technical book | 25/501 | 589 | 0 | 212.5 ms | {"blank":1,"ok":21,"table":3} |
| US Supreme Court Slip Opinion (Public Domain) (`12f5ea0750`) | Legal prose with footnotes & syllabus | 20/114 | 790 | 0 | 250.0 ms | {"ok":20} |

> **Notes**:
> - Total across 12/14 fetched documents: **195 pages tested, 9,622 lines detected, 0 geometric/ordering invariant failures.**
> - `rfc-editor.org` returned HTTP 404 for pre-v3 RFC 8446 and RFC 8259 PDFs (not published as PDFs at those URLs).
> - Invariant checks verify box bounds, monotonic indices, and non-duplication — visual human QA on tricky floats/equations is still ongoing.
