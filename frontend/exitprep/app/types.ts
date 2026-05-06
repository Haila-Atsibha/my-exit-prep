export type Role = "admin" | "student";
export type User = { id: string; name: string; email: string; role: Role; department?: string };
export type Department = { id: string; name: string };
export type Course = { id: string; title: string; code: string; departmentId: string };
export type PortalDocument = {
  id: string;
  title: string;
  filename: string;
  originalName: string;
  departmentId: string;
  courseId: string;
  aiNote?: string;
  aiNoteSource?: string;
  aiNoteUpdatedAt?: string;
  aiQuestions?: any[];
};
export type ExamQuestion = { id: string; question: string; options: string[] };
export type ExamResult = { score: number; total: number; percent: number };
