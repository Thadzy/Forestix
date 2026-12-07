# LESSONS (Opus → Sonnet handoff) — WoodSense

- **อ่าน Canva ที่แชร์แบบ canva.link:** เปิดด้วย built-in browser → `get_page_text` ได้แค่หน้าที่เปิดอยู่ (editor). ทำ: คลิก thumbnail หน้าที่ต้องการ (find "Page N") แล้วค่อย `get_page_text`; ผลใหญ่จะถูกเซฟเป็น JSON → `cp` ออกมาก่อนแล้วใช้ `python -I` แปลง (path ใน `.claude/projects/...` ยาวเกิน MAX_PATH ทำให้ python เปิดตรงไม่ได้)
- ลิงก์ Product Requirements จริงคือ multi-design 19 หน้า; ส่วน "Firm" อยู่หน้า 19 (ไม่ใช่ 15)
- **Google Doc ใหญ่:** `read_doc` เกินลิมิต → ไฟล์ JSON → cp แล้วแตก tabs/paragraph/table ด้วย python (สคริปต์ดู PROGRESS 2026-12-06) ได้ `reference/team_plan.txt`
- **Codex บนเครื่องนี้:** ต้องใช้ `-s danger-full-access` (workspace-write ออก npm registry ไม่ได้); คุม scope ด้วย prompt + review diff
- Forestix: schema จริงอยู่ที่ `data/train/pipeline_out/predictions.json`; logic สถานะที่ `src/forestix/decision.py`; quota ที่ `pipeline.py` (GREEN=area×900, RED=0, AMBER=null)
