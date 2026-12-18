import type { Metadata } from "next";
import { TeacherLogin } from "@/components/teacher/TeacherLogin";
import { TeacherView } from "@/components/teacher/TeacherView";
import { readStudySettings } from "@/config/study";
import { isTeacher, teacherViewOn } from "@/lib/server/teacherAuth";

export const metadata: Metadata = { title: "bugHunters: teacher view" };

export default async function TeacherPage({ searchParams }: PageProps<"/teacher">) {
  if (!(await isTeacher())) return <TeacherLogin on={teacherViewOn()} />;
  return <TeacherView periods={readStudySettings().periods} test={(await searchParams).test === "1"} />;
}
