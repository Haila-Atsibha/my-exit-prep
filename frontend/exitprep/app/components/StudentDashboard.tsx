import { useRef, useState, useEffect } from "react";
import { Department, PortalDocument, ExamQuestion, ExamResult, Course } from "../types";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

type Props = {
  departments: Department[];
  courses: Course[];
  documents: PortalDocument[];
  api: (path: string, init?: RequestInit) => Promise<unknown>;
};

export default function StudentDashboard({ departments, courses, documents, api }: Props) {
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [examId, setExamId] = useState<string>("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [examResult, setExamResult] = useState<ExamResult | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const [error, setError] = useState("");
  const [loadingExam, setLoadingExam] = useState(false);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [examDeptId, setExamDeptId] = useState("");
  const [view, setView] = useState<"overview" | "department" | "ai-notes-departments" | "ai-notes-courses" | "ai-notes-view" | "ai-quizzes-departments" | "ai-quizzes-courses" | "ai-quizzes-view">("overview");
  const [loadingNoteId, setLoadingNoteId] = useState("");
  const [notesByDocumentId, setNotesByDocumentId] = useState<Record<string, string>>({});
  const [loadingQuizId, setLoadingQuizId] = useState("");
  const [quizQuestions, setQuizQuestions] = useState<Record<string, any[]>>({});
  const [quizAnswers, setQuizAnswers] = useState<Record<string, Record<number, string>>>({});
  const [expandedQuizDocs, setExpandedQuizDocs] = useState<Record<string, boolean>>({});
  const coursesSectionRef = useRef<HTMLDivElement | null>(null);

  const departmentById = Object.fromEntries(departments.map((d) => [d.id, d.name]));
  const coursesForSelectedDepartment = selectedDepartmentId
    ? courses.filter((course) => course.departmentId === selectedDepartmentId)
    : [];
  const materialsForSelectedCourse = selectedCourseId
    ? documents.filter((document) => document.departmentId === selectedDepartmentId && document.courseId === selectedCourseId)
    : [];
  const selectedCourse = courses.find((course) => course.id === selectedCourseId);

  function selectDepartment(departmentId: string) {
    setSelectedDepartmentId(departmentId);
    setSelectedCourseId("");
    setView("department");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function goBack() {
    setView("overview");
    setSelectedDepartmentId("");
    setSelectedCourseId("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function selectCourse(courseId: string) {
    setSelectedCourseId(courseId);
    coursesSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function loadNote(documentId: string): Promise<boolean> {
    if (notesByDocumentId[documentId]) return true;
    try {
      setLoadingNoteId(documentId);
      const data: any = await api(`/documents/${documentId}/ai-note`);
      if (data.error) throw new Error(data.error);
      const note = String(data.aiNote || "No AI note available for this document.");
      setNotesByDocumentId((prev) => ({ ...prev, [documentId]: note }));
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setLoadingNoteId("");
    }
  }

  useEffect(() => {
    if (timeLeft > 0 && !examResult && questions.length > 0) {
      timerRef.current = setTimeout(() => setTimeLeft(timeLeft - 1), 1000);
    } else if (timeLeft === 0 && questions.length > 0 && !examResult) {
      submitExam();
    }
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [timeLeft, examResult, questions]);

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h > 0 ? h + ':' : ''}${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  async function loadExam(deptId?: string) {
    try {
      setLoadingExam(true);
      setError("");
      const url = deptId ? `/exam/questions?departmentId=${deptId}` : `/exam/questions`;
      const data: any = await api(url);
      setQuestions(data.questions || []);
      setExamId(data.examId || "");
      setAnswers({});
      setExamResult(null);
      setTimeLeft((data.durationMinutes || 180) * 60);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingExam(false);
    }
  }

  async function submitExam() {
    try {
      setLoadingExam(true);
      setError("");
      const data = await api("/exam/submit", { method: "POST", body: JSON.stringify({ answers, examId }) });
      setExamResult(data as ExamResult);
      if (timerRef.current) clearTimeout(timerRef.current);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingExam(false);
    }
  }

  async function loadQuiz(documentId: string): Promise<boolean> {
    if (quizQuestions[documentId]) return true;
    try {
      setLoadingQuizId(documentId);
      const data: any = await api(`/documents/${documentId}/ai-questions`);
      if (data.error) throw new Error(data.error);
      setQuizQuestions((prev) => ({ ...prev, [documentId]: data.questions || [] }));
      setExpandedQuizDocs((prev) => ({ ...prev, [documentId]: true }));
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setLoadingQuizId("");
    }
  }

  async function regenerateQuiz(documentId: string): Promise<boolean> {
    try {
      setLoadingQuizId(documentId);
      const data: any = await api(`/documents/${documentId}/ai-questions?regenerate=1`);
      if (data.error) throw new Error(data.error);
      setQuizQuestions((prev) => ({ ...prev, [documentId]: data.questions || [] }));
      setQuizAnswers((prev) => ({ ...prev, [documentId]: {} }));
      setExpandedQuizDocs((prev) => ({ ...prev, [documentId]: true }));
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setLoadingQuizId("");
    }
  }

  function handleQuizAnswer(docId: string, qIdx: number, selectedOp: string) {
    setQuizAnswers((prev) => ({
      ...prev,
      [docId]: {
        ...(prev[docId] || {}),
        [qIdx]: selectedOp
      }
    }));
  }

  if (view === "ai-notes-departments") {
    return (
      <div className="animate-fade-in delay-100 max-w-5xl mx-auto">
        <button onClick={goBack} className="text-sm font-medium text-slate-500 hover:text-slate-900 mb-6 flex items-center gap-2">
          <span>&larr;</span> Back to Overview
        </button>
        <div className="card p-8 sm:p-10 mb-8 border-t-4 border-t-indigo-500">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-2">
            AI Notes Library
          </h2>
          <p className="text-slate-500 mb-8">Select a department to browse its courses and auto-generated notes.</p>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
            {departments.map((department) => (
              <button
                key={department.id}
                type="button"
                onClick={() => {
                  setSelectedDepartmentId(department.id);
                  setView("ai-notes-courses");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="card p-8 flex flex-col items-center justify-center gap-4 hover:shadow-md hover:border-indigo-300 transition-all group"
              >
                <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-3xl group-hover:scale-110 transition-transform">
                  🏢
                </div>
                <p className="font-semibold text-slate-900 text-lg text-center">{department.name}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (view === "ai-notes-courses") {
    return (
      <div className="animate-fade-in delay-100 max-w-5xl mx-auto">
        <button onClick={() => { setView("ai-notes-departments"); setSelectedDepartmentId(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="text-sm font-medium text-slate-500 hover:text-slate-900 mb-6 flex items-center gap-2">
          <span>&larr;</span> Back to Departments
        </button>
        <div className="card p-8 sm:p-10 mb-8 border-t-4 border-t-indigo-500">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-2">
            {departmentById[selectedDepartmentId]} - Courses
          </h2>
          <p className="text-slate-500 mb-8">Select a course to view all its AI-generated study notes.</p>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
            {coursesForSelectedDepartment.map(course => (
              <button
                key={course.id}
                onClick={async () => {
                  setSelectedCourseId(course.id);
                  setView("ai-notes-view");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="card p-6 text-left hover:shadow-md hover:border-indigo-300 transition-all group"
              >
                <h3 className="font-bold text-slate-900 text-lg mb-1 group-hover:text-indigo-600 transition-colors">{course.title}</h3>
                <p className="text-slate-500 text-sm font-mono">{course.code}</p>
              </button>
            ))}
            {coursesForSelectedDepartment.length === 0 && (
              <p className="text-slate-500 col-span-full">No courses found for this department.</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (view === "ai-notes-view") {
    const courseDocs = documents.filter(d => d.courseId === selectedCourseId);
    return (
      <div className="animate-fade-in delay-100 max-w-5xl mx-auto">
        {error && <div className="mb-6 p-4 rounded-lg bg-red-50 border border-red-200 text-red-700">{error}</div>}
        <button onClick={() => { setView("ai-notes-courses"); setSelectedCourseId(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="text-sm font-medium text-slate-500 hover:text-slate-900 mb-6 flex items-center gap-2">
          <span>&larr;</span> Back to Courses
        </button>
        <div className="card p-8 sm:p-10 mb-8 border-t-4 border-t-indigo-500">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-2">
            {selectedCourse?.title} - AI Notes
          </h2>
          <p className="text-slate-500 mb-8">Comprehensive study notes generated from course materials.</p>
          
          <div className="space-y-8">
            {courseDocs.length === 0 ? (
               <p className="text-slate-500 text-center py-12">No materials available for this course yet.</p>
            ) : courseDocs.map(document => {
               const noteContent = notesByDocumentId[document.id] || document.aiNote || "No AI note available for this document.";
               return (
                <div key={document.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                  <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
                    <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                      <span className="text-xl">📄</span> {document.title}
                    </h3>
                  </div>
                  <div className="p-6 sm:p-8">
                    {loadingNoteId === document.id ? (
                      <div className="flex items-center justify-center py-12 gap-3 text-slate-500">
                        <svg className="animate-spin h-5 w-5 text-indigo-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                        Generating AI note...
                      </div>
                    ) : (!noteContent || noteContent === "No AI note available for this document.") ? (
                      <div className="text-center py-12">
                        <p className="text-slate-500 mb-4">No AI note generated yet for this document.</p>
                        <button onClick={() => loadNote(document.id)} className="btn-primary">Generate Note</button>
                      </div>
                    ) : (
                      <div className="prose prose-slate max-w-none">
                        <ReactMarkdown 
                          remarkPlugins={[remarkGfm]}
                          components={{
                            ul: ({node, ...props}) => <ul className="list-disc pl-5 mb-4 space-y-1 text-slate-700" {...props} />,
                            ol: ({node, ...props}) => <ol className="list-decimal pl-5 mb-4 space-y-1 text-slate-700" {...props} />,
                            h1: ({node, ...props}) => <h1 className="text-2xl font-bold text-slate-900 mt-8 mb-4" {...props} />,
                            h2: ({node, ...props}) => <h2 className="text-xl font-bold text-slate-900 mt-6 mb-3 border-b border-slate-100 pb-2" {...props} />,
                            h3: ({node, ...props}) => <h3 className="text-lg font-bold text-slate-900 mt-4 mb-2" {...props} />,
                            p: ({node, ...props}) => <p className="mb-4 text-slate-700 leading-relaxed" {...props} />,
                            strong: ({node, ...props}) => <strong className="font-semibold text-slate-900" {...props} />,
                            blockquote: ({node, ...props}) => <blockquote className="border-l-4 border-indigo-200 pl-4 italic text-slate-600 my-4 bg-indigo-50/50 py-2 pr-4 rounded-r-lg" {...props} />
                          }}
                        >
                          {noteContent}
                        </ReactMarkdown>
                      </div>
                    )}
                  </div>
                </div>
               );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (view === "ai-quizzes-departments") {
    return (
      <div className="animate-fade-in delay-100 max-w-5xl mx-auto">
        <button onClick={goBack} className="text-sm font-medium text-slate-500 hover:text-slate-900 mb-6 flex items-center gap-2">
          <span>&larr;</span> Back to Overview
        </button>
        <div className="card p-8 sm:p-10 mb-8 border-t-4 border-t-indigo-500">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-2">
            AI Practice Quizzes
          </h2>
          <p className="text-slate-500 mb-8">Select a department to find practice quizzes.</p>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
            {departments.map((department) => (
              <button
                key={department.id}
                type="button"
                onClick={() => {
                  setSelectedDepartmentId(department.id);
                  setView("ai-quizzes-courses");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="card p-8 flex flex-col items-center justify-center gap-4 hover:shadow-md hover:border-indigo-300 transition-all group"
              >
                <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-3xl group-hover:scale-110 transition-transform">
                  🏢
                </div>
                <p className="font-semibold text-slate-900 text-lg text-center">{department.name}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (view === "ai-quizzes-courses") {
    return (
      <div className="animate-fade-in delay-100 max-w-5xl mx-auto">
        <button onClick={() => { setView("ai-quizzes-departments"); setSelectedDepartmentId(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="text-sm font-medium text-slate-500 hover:text-slate-900 mb-6 flex items-center gap-2">
          <span>&larr;</span> Back to Departments
        </button>
        <div className="card p-8 sm:p-10 mb-8 border-t-4 border-t-indigo-500">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-2">
            {departmentById[selectedDepartmentId]} - Quizzes
          </h2>
          <p className="text-slate-500 mb-8">Select a course to take interactive quizzes.</p>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
            {coursesForSelectedDepartment.map(course => (
              <button
                key={course.id}
                onClick={async () => {
                  setSelectedCourseId(course.id);
                  setView("ai-quizzes-view");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="card p-6 text-left hover:shadow-md hover:border-indigo-300 transition-all group"
              >
                <h3 className="font-bold text-slate-900 text-lg mb-1 group-hover:text-indigo-600 transition-colors">{course.title}</h3>
                <p className="text-slate-500 text-sm font-mono">{course.code}</p>
              </button>
            ))}
            {coursesForSelectedDepartment.length === 0 && (
              <p className="text-slate-500 col-span-full">No courses found for this department.</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (view === "ai-quizzes-view") {
    const courseDocs = documents.filter(d => d.courseId === selectedCourseId);
    return (
      <div className="animate-fade-in delay-100 max-w-5xl mx-auto">
        {error && <div className="mb-6 p-4 rounded-lg bg-red-50 border border-red-200 text-red-700">{error}</div>}
        <button onClick={() => { setView("ai-quizzes-courses"); setSelectedCourseId(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="text-sm font-medium text-slate-500 hover:text-slate-900 mb-6 flex items-center gap-2">
          <span>&larr;</span> Back to Courses
        </button>
        <div className="card p-8 sm:p-10 mb-8 border-t-4 border-t-indigo-500">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-2">
            {selectedCourse?.title} - Practice Quizzes
          </h2>
          <p className="text-slate-500 mb-8">Interactive quizzes generated from course materials and real past exit exams.</p>
          
          <div className="space-y-6">
            {courseDocs.length === 0 ? (
               <p className="text-slate-500 text-center py-12">No materials available for this course yet.</p>
            ) : courseDocs.map(document => {
               const docQuestions = quizQuestions[document.id] || document.aiQuestions;
               const hasQuestions = !!docQuestions && docQuestions.length > 0;
               return (
                <div key={document.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                  <details
                    open={!!expandedQuizDocs[document.id]}
                    onToggle={(e) => {
                      const isOpen = (e.currentTarget as HTMLDetailsElement).open;
                      setExpandedQuizDocs((prev) => ({ ...prev, [document.id]: isOpen }));
                    }}
                    className="group"
                  >
                    <summary className="bg-slate-50 hover:bg-slate-100 px-6 py-4 cursor-pointer flex items-center justify-between transition-colors list-none">
                      <div className="flex items-center gap-3 truncate pr-4">
                        <span className="text-xl flex-shrink-0">📝</span>
                        <span className="font-semibold text-slate-900 truncate">{document.title}</span>
                        <span className="text-sm text-slate-500 flex-shrink-0 bg-slate-200 px-2.5 py-0.5 rounded-full font-medium">
                          {hasQuestions ? `${docQuestions.length} Q` : "No quiz"}
                        </span>
                      </div>

                      <div className="flex items-center gap-4 flex-shrink-0">
                        {loadingQuizId === document.id ? (
                          <span className="text-sm text-indigo-600 font-medium animate-pulse">Generating...</span>
                        ) : !hasQuestions ? (
                          <button
                            onClick={(ev) => {
                              ev.preventDefault();
                              ev.stopPropagation();
                              loadQuiz(document.id);
                            }}
                            className="btn-primary py-1.5 px-3 text-xs"
                          >
                            Generate
                          </button>
                        ) : (
                          <button
                            onClick={(ev) => {
                              ev.preventDefault();
                              ev.stopPropagation();
                              regenerateQuiz(document.id);
                            }}
                            className="btn-secondary py-1.5 px-3 text-xs"
                          >
                            Regenerate
                          </button>
                        )}
                        <span className="text-slate-400 group-open:rotate-180 transition-transform">
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                        </span>
                      </div>
                    </summary>

                    <div className="p-6 sm:p-8 border-t border-slate-200">
                      {loadingQuizId === document.id ? (
                        <div className="flex items-center justify-center py-8 gap-3 text-slate-500">
                          <svg className="animate-spin h-5 w-5 text-indigo-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                          Generating intelligent quiz...
                        </div>
                      ) : !hasQuestions ? (
                        <div className="text-center py-8">
                          <p className="text-slate-500">Click <strong className="text-slate-900">Generate</strong> to create a practice quiz for this material.</p>
                        </div>
                      ) : (
                        <div className="space-y-10">
                          {docQuestions.map((q, idx) => {
                            const answeredOp = quizAnswers[document.id]?.[idx];
                            const isAnswered = !!answeredOp;
                            
                            return (
                              <div key={idx} className="relative">
                                {q.isPastExam && (
                                  <div className="absolute -top-3 -right-3 bg-indigo-600 text-white text-xs font-bold px-3 py-1 rounded-full shadow-sm z-10">
                                    ⭐ Real Exit Exam Question
                                  </div>
                                )}
                                <p className="font-semibold text-lg text-slate-900 mb-4 leading-snug">
                                  <span className="text-slate-400 mr-2">{idx + 1}.</span>{q.question}
                                </p>
                                
                                <div className={`flex flex-col gap-3 ${isAnswered ? 'mb-4' : ''}`}>
                                  {q.options.map((op: string, opIdx: number) => {
                                    const isCorrect = op === q.answer;
                                    const isSelected = answeredOp === op;
                                    let btnClass = "text-left p-4 rounded-xl border transition-all duration-200 ";
                                    
                                    if (isAnswered) {
                                      if (isCorrect) {
                                        btnClass += "bg-emerald-50 border-emerald-500 text-emerald-900 shadow-sm";
                                      } else if (isSelected && !isCorrect) {
                                        btnClass += "bg-red-50 border-red-300 text-red-900";
                                      } else {
                                        btnClass += "bg-white border-slate-200 text-slate-500 opacity-60";
                                      }
                                    } else {
                                      btnClass += "bg-white border-slate-200 text-slate-700 hover:border-indigo-400 hover:bg-indigo-50/50 cursor-pointer shadow-sm hover:shadow";
                                    }
                                    
                                    return (
                                      <button
                                        key={`doc-${document.id}-q-${idx}-op-${opIdx}`}
                                        onClick={() => !isAnswered && handleQuizAnswer(document.id, idx, op)}
                                        disabled={isAnswered}
                                        className={btnClass}
                                      >
                                        <div className="flex items-start gap-3">
                                          <div className={`flex-shrink-0 w-6 h-6 rounded-full border flex items-center justify-center text-xs mt-0.5 ${
                                            isAnswered && isCorrect ? 'bg-emerald-500 border-emerald-500 text-white' : 
                                            isAnswered && isSelected && !isCorrect ? 'bg-red-500 border-red-500 text-white' : 
                                            'border-slate-300 text-slate-500'
                                          }`}>
                                            {isAnswered && isCorrect ? '✓' : isAnswered && isSelected && !isCorrect ? '×' : String.fromCharCode(65 + opIdx)}
                                          </div>
                                          <span className="leading-relaxed">{op}</span>
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                                
                                {isAnswered && (
                                  <div className="animate-fade-in bg-indigo-50 border-l-4 border-indigo-500 p-4 rounded-r-lg">
                                    <p className="text-slate-700 text-sm leading-relaxed">
                                      <strong className="text-indigo-900 font-semibold block mb-1">Explanation:</strong> 
                                      {q.explanation || "No explanation provided."}
                                    </p>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </details>
                </div>
               );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (view === "department") {
    return (
      <div className="animate-fade-in delay-100 max-w-5xl mx-auto">
        {error && <div className="mb-6 p-4 rounded-lg bg-red-50 border border-red-200 text-red-700">{error}</div>}
        
        <button onClick={goBack} className="text-sm font-medium text-slate-500 hover:text-slate-900 mb-6 flex items-center gap-2">
          <span>&larr;</span> Back to Overview
        </button>
        
        <div className="card p-8 sm:p-10 mb-8 border-t-4 border-t-indigo-500">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-2">
            {departmentById[selectedDepartmentId]} Department
          </h2>
          <p className="text-slate-500 mb-8">Explore your courses and materials below.</p>
          
          <div ref={coursesSectionRef}>
            <h3 className="text-lg font-bold text-slate-900 mb-4">Your Courses</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 mb-8">
              {coursesForSelectedDepartment.map((course) => {
                const isSelected = selectedCourseId === course.id;
                return (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => selectCourse(course.id)}
                    className={`text-left p-4 rounded-xl border transition-all duration-200 ${
                      isSelected 
                        ? 'bg-indigo-50 border-indigo-500 shadow-sm ring-1 ring-indigo-500' 
                        : 'bg-white border-slate-200 hover:border-indigo-300 hover:shadow-sm'
                    }`}
                  >
                    <p className={`font-semibold mb-1 ${isSelected ? 'text-indigo-900' : 'text-slate-900'}`}>{course.title}</p>
                    <p className={`text-xs font-mono ${isSelected ? 'text-indigo-700' : 'text-slate-500'}`}>{course.code}</p>
                  </button>
                );
              })}
              {coursesForSelectedDepartment.length === 0 && (
                <p className="text-slate-500 col-span-full">No courses yet for {departmentById[selectedDepartmentId]}.</p>
              )}
            </div>
            
            <h3 className="text-lg font-bold text-slate-900 mb-4">Course Materials</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {materialsForSelectedCourse.map((document) => (
                <div key={document.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div>
                    <p className="font-semibold text-slate-900 leading-snug line-clamp-2">{document.title}</p>
                    <p className="text-sm text-slate-500 mt-1">
                      {selectedCourse?.title || "Course Material"}
                    </p>
                  </div>
                  <a className="btn-secondary w-full text-xs" href={`${API}/uploads/${document.filename}`} target="_blank" rel="noreferrer">
                    Open Document
                  </a>
                </div>
              ))}
              {!selectedCourseId && coursesForSelectedDepartment.length > 0 && (
                <p className="text-slate-500 bg-slate-50 rounded-xl p-6 text-center col-span-full border border-dashed border-slate-300">
                  Select a course above to view its materials.
                </p>
              )}
              {selectedCourseId && materialsForSelectedCourse.length === 0 && (
                <p className="text-slate-500 bg-slate-50 rounded-xl p-6 text-center col-span-full border border-dashed border-slate-300">
                  No materials uploaded for this course yet.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in delay-100 space-y-8 max-w-6xl mx-auto">
      {error && <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700">{error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="card p-8 flex flex-col justify-between border-t-4 border-t-emerald-500 shadow-md">
          <div>
            <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-xl flex items-center justify-center text-2xl mb-4">🧠</div>
            <h2 className="text-2xl font-bold text-slate-900">AI Study Notes</h2>
            <p className="text-slate-500 mt-2 leading-relaxed">Access deeply detailed, auto-generated study notes for your courses. Let the AI distill complex materials into readable guides.</p>
          </div>
          <button onClick={() => { setView("ai-notes-departments"); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="btn-primary w-max mt-6">
            Browse AI Notes
          </button>
        </div>

        <div className="card p-8 flex flex-col justify-between border-t-4 border-t-indigo-500 shadow-md">
          <div>
            <div className="w-12 h-12 bg-indigo-100 text-indigo-600 rounded-xl flex items-center justify-center text-2xl mb-4">✍️</div>
            <h2 className="text-2xl font-bold text-slate-900">AI Practice Quizzes</h2>
            <p className="text-slate-500 mt-2 leading-relaxed">Take instant-feedback quizzes generated from your materials and real past exit exams to test your knowledge.</p>
          </div>
          <button onClick={() => { setView("ai-quizzes-departments"); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="btn-primary w-max mt-6">
            Browse AI Quizzes
          </button>
        </div>
      </div>

      <div className="card p-8 sm:p-10">
        <h2 className="text-xl font-bold text-slate-900 mb-6">Choose Your Department</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {departments.map((department) => (
            <button
              key={department.id}
              type="button"
              onClick={() => selectDepartment(department.id)}
              className="card p-6 flex flex-col items-center text-center hover:shadow-md hover:border-indigo-300 transition-all group border-b-4 border-b-transparent hover:border-b-indigo-500"
            >
              <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-3xl group-hover:scale-110 transition-transform mb-4">
                🏢
              </div>
              <p className="font-bold text-lg text-slate-900">{department.name}</p>
              <p className="text-sm text-slate-500 mt-1">Explore courses</p>
            </button>
          ))}
        </div>
      </div>

      <div className="card p-8 sm:p-10 border border-slate-200 bg-white relative overflow-hidden">
        <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
          <svg className="w-48 h-48 text-indigo-900" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2L1 12h3v9h6v-6h4v6h6v-9h3L12 2z"/></svg>
        </div>
        
        <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">ExitPrep Exam Mode</h2>
            <p className="text-slate-500 mt-1 max-w-lg leading-relaxed">Simulate the real Exit Exam environment. Take a full 3-hour comprehensive exam for your department.</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
            <select
              value={examDeptId}
              onChange={(e) => setExamDeptId(e.target.value)}
              className="input-field max-w-xs"
            >
              <option value="">My Default Department</option>
              {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <button onClick={() => loadExam(examDeptId)} className="btn-primary whitespace-nowrap" disabled={loadingExam}>
              {loadingExam ? "Loading..." : questions.length > 0 ? "Restart Exam" : "Start 3-Hour Exam"}
            </button>
          </div>
        </div>

        {questions.length > 0 && !examResult && (
          <div className="animate-fade-in delay-200 space-y-8 mt-12 border-t border-slate-200 pt-10 relative z-10">
            <div className="sticky top-20 z-30 bg-white/90 backdrop-blur-md p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-center gap-3 w-max mx-auto">
              <svg className={`w-6 h-6 ${timeLeft < 300 ? 'text-red-500 animate-pulse' : 'text-indigo-600'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
              <span className={`font-mono text-xl font-bold tracking-wider ${timeLeft < 300 ? 'text-red-600' : 'text-slate-900'}`}>
                {formatTime(timeLeft)}
              </span>
            </div>
            
            <div className="max-w-3xl mx-auto space-y-8">
              {questions.map((q, idx) => (
                <div key={q.id} className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm">
                  <p className="font-semibold text-lg text-slate-900 mb-6 leading-relaxed">
                    <span className="text-slate-400 mr-2">{idx + 1}.</span>
                    {q.question}
                  </p>
                  <div className="space-y-3">
                    {q.options.map((op, opIdx) => {
                      const isSelected = answers[q.id] === op;
                      return (
                        <label 
                          key={`${q.id}-op-${opIdx}`} 
                          className={`flex items-start gap-4 p-4 rounded-xl border transition-all cursor-pointer ${
                            isSelected 
                              ? 'bg-indigo-50 border-indigo-500 ring-1 ring-indigo-500 shadow-sm' 
                              : 'bg-white border-slate-200 hover:border-indigo-300 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center h-6">
                            <input
                              type="radio"
                              name={q.id}
                              value={op}
                              checked={isSelected}
                              onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: op }))}
                              className="w-5 h-5 text-indigo-600 bg-white border-slate-300 focus:ring-indigo-600 focus:ring-2"
                            />
                          </div>
                          <span className={`leading-relaxed ${isSelected ? 'text-indigo-900 font-medium' : 'text-slate-700'}`}>
                            {op}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
              
              <div className="flex justify-end pt-6">
                <button onClick={submitExam} className="btn-primary py-4 px-8 text-lg w-full sm:w-auto shadow-lg shadow-indigo-600/20" disabled={loadingExam}>
                  {loadingExam ? "Submitting..." : "Submit Exam & View Results"}
                </button>
              </div>
            </div>
          </div>
        )}

        {examResult && (
          <div className="animate-fade-in max-w-2xl mx-auto mt-12 bg-white rounded-2xl border-2 border-emerald-500 overflow-hidden shadow-xl shadow-emerald-500/10">
            <div className="bg-emerald-500 p-8 text-center text-white">
              <div className="w-20 h-20 bg-white/20 rounded-full flex items-center justify-center text-4xl mx-auto mb-4 backdrop-blur-sm">
                🏆
              </div>
              <h3 className="text-2xl font-bold mb-1">Exam Completed</h3>
              <p className="text-emerald-100">Here is how you performed.</p>
            </div>
            
            <div className="p-8 text-center">
              <div className="text-7xl font-black text-slate-900 tracking-tighter my-6">
                {examResult.percent}<span className="text-4xl text-slate-400 font-bold">%</span>
              </div>
              <p className="text-lg text-slate-600 mb-8">
                You scored <strong className="text-slate-900">{examResult.score}</strong> out of <strong className="text-slate-900">{examResult.total}</strong> correct.
              </p>
              
              <button onClick={loadExam} className="btn-secondary w-full py-3">
                Take Another Exam
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
