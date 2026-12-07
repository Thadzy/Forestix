"use client";

import { Info } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";

export function DemoBanner() {
  return (
    <div className="demo-banner">
      <Info aria-hidden="true" />
      <span>ข้อมูลสาธิต — แปลงจาก Forestix train set + ข้อมูลจำลอง ไม่ใช่ข้อมูลธุรกิจจริง</span>
      <Dialog>
        <DialogTrigger className="demo-link">รายละเอียด</DialogTrigger>
        <DialogContent>
          <DialogTitle>ข้อมูลสาธิต</DialogTitle>
          <DialogDescription>แปลง Forestix มาจากชุดฝึก โมเดล Mock และข้อมูลเกษตรกร ธุรกรรม และผลตรวจโดยคนเป็นข้อมูลจำลอง</DialogDescription>
        </DialogContent>
      </Dialog>
    </div>
  );
}
