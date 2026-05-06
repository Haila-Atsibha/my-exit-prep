import { FormEvent, useState } from "react";
import { Department, PortalDocument, Course } from "../types";

type Props = {
  departments: Department[];
  courses: Course[];
  documents: PortalDocument[];
  api: (path: string, init?: RequestInit) => Promise<unknown>;
  onDepartmentsUpdated: () => void;
  onDocumentsUpdated: () => void;
  allUsers?: any[];
  onUsersUpdated?: () => void;
};

export default function AdminDashboard({
  departments,
  courses,
  documents,
  api,
  onDepartmentsUpdated,
  onDocumentsUpdated,
}: Props) {
  const [activePage, setActivePage] = useState<"dashboard" | "departments" | "courses" | "documents" | "past-exams">("dashboard");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [addingDepartment, setAddingDepartment] = useState(false);
  const [addingCourse, setAddingCourse] = useState(false);
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const [uploadingExam, setUploadingExam] = useState(false);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState("");
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const departmentNameById = Object.fromEntries(departments.map((d) => [d.id, d.name]));
  const courseById = Object.fromEntries(courses.map((c) => [c.id, c]));

  const navItems = [
    { id: "dashboard", label: "Dashboard", icon: "📊" },
    { id: "departments", label: "Departments", icon: "🏢" },
    { id: "courses", label: "Courses", icon: "📚" },
    { id: "documents", label: "Documents", icon: "📁" },
    { id: "past-exams", label: "Past Exams", icon: "📝" },
  ] as const;

  function StatCard({
    title,
    value,
    hint,
    icon,
    onClick,
  }: {
    title: string;
    value: string | number;
    hint: string;
    icon: string;
    onClick?: () => void;
  }) {
    const clickable = typeof onClick === "function";
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={!clickable}
        className={`card p-6 flex justify-between items-start text-left transition-all duration-200 ${clickable ? "hover:border-indigo-300 hover:shadow-md cursor-pointer" : "cursor-default"}`}
      >
        <div>
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{value}</p>
          <p className="mt-1 text-sm text-slate-400">{hint}</p>
        </div>
        <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-xl flex-shrink-0">
          {icon}
        </div>
      </button>
    );
  }

  async function addCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fd = new FormData(form);
    const departmentId = String(fd.get("departmentId") || "").trim();
    const title = String(fd.get("title") || "").trim();
    const code = String(fd.get("code") || "").trim();
    if (!departmentId || !title || !code) return;

    setError("");
    setSuccess("");
    setAddingCourse(true);
    try {
      await api("/admin/courses", { method: "POST", body: JSON.stringify({ departmentId, title, code }) });
      onDepartmentsUpdated();
      setSuccess("Course added successfully.");
      form.reset();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAddingCourse(false);
    }
  }

  async function addDepartment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fd = new FormData(form);
    const name = String(fd.get("name") || "").trim();
    if (!name) return;

    setError("");
    setSuccess("");
    setAddingDepartment(true);
    try {
      await api("/admin/departments", { method: "POST", body: JSON.stringify({ name }) });
      onDepartmentsUpdated();
      setSuccess("Department added successfully.");
      form.reset();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAddingDepartment(false);
    }
  }

  async function uploadDepartmentDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fd = new FormData(form);
    const title = String(fd.get("title") || "").trim();
    const departmentId = String(fd.get("departmentId") || "").trim();
    if (!title || !departmentId) return;

    setError("");
    setSuccess("");
    setUploadingDocument(true);
    try {
      await api("/admin/documents", { method: "POST", body: fd });
      onDocumentsUpdated();
      setSuccess("Document uploaded to department successfully.");
      form.reset();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploadingDocument(false);
    }
  }

  async function uploadPastExam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fd = new FormData(form);
    const departmentId = String(fd.get("departmentId") || "").trim();
    if (!departmentId) return;

    setError("");
    setSuccess("");
    setUploadingExam(true);
    try {
      await api("/admin/past-exams", { method: "POST", body: fd });
      setSuccess("Past Exit Exam uploaded and parsed successfully.");
      form.reset();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploadingExam(false);
    }
  }

  return (
    <div className="animate-fade-in flex flex-col md:flex-row gap-8 relative items-start">
      {/* Mobile Menu Button */}
      <div className="md:hidden w-full flex justify-between items-center card p-4 mb-4">
        <h2 className="text-lg font-bold text-indigo-600">Admin Panel</h2>
        <button 
          onClick={() => setIsDrawerOpen(true)} 
          className="btn-secondary py-2 px-3 text-xs"
        >
          ☰ Menu
        </button>
      </div>

      {/* Mobile Drawer Overlay */}
      {isDrawerOpen && (
        <div 
          onClick={() => setIsDrawerOpen(false)}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-40 md:hidden"
        />
      )}

      {/* Sidebar */}
      <aside 
        className={`fixed md:sticky top-0 md:top-24 left-0 h-full md:h-[calc(100vh-8rem)] w-64 bg-white md:bg-transparent md:border-none border-r border-slate-200 z-50 md:z-0 transition-transform duration-300 ${isDrawerOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full md:translate-x-0 md:shadow-none"}`}
      >
        <div className="p-6 h-full overflow-y-auto">
          <div className="flex justify-between items-center mb-6 md:hidden">
            <h3 className="font-bold text-indigo-600">Menu</h3>
            <button onClick={() => setIsDrawerOpen(false)} className="text-slate-400 hover:text-slate-600 text-2xl leading-none">&times;</button>
          </div>
          
          <h3 className="hidden md:block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-4">Admin Menu</h3>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActivePage(item.id as any);
                    setIsDrawerOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive 
                      ? "bg-indigo-50 text-indigo-700" 
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span className="text-lg">{item.icon}</span>
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </aside>

      {/* Main Content Area */}
      <section className="flex-1 min-w-0 w-full">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Admin Control Center</h2>
            <p className="mt-1 text-slate-500">Manage departments, courses, documents, and exams.</p>
          </div>
          <div className="flex gap-3">
            <button className="btn-secondary text-xs" onClick={() => setActivePage("documents")}>
              Upload Docs
            </button>
            <button className="btn-secondary text-xs" onClick={() => setActivePage("past-exams")}>
              Upload Exam
            </button>
          </div>
        </div>

        {/* Notifications */}
        {error && (
          <div className="mb-6 p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 animate-fade-in flex items-center gap-3">
             <svg className="w-5 h-5 text-red-400" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z" clipRule="evenodd" /></svg>
            {error}
          </div>
        )}
        {success && (
          <div className="mb-6 p-4 rounded-lg bg-green-50 border border-green-200 text-green-700 animate-fade-in flex items-center gap-3">
             <svg className="w-5 h-5 text-green-500" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clipRule="evenodd" /></svg>
            {success}
          </div>
        )}

        {/* Dashboard View */}
        {activePage === "dashboard" && (
          <div className="animate-fade-in space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              <StatCard title="Departments" value={departments.length} hint="Academic departments" icon="🏢" onClick={() => setActivePage("departments")} />
              <StatCard title="Courses" value={courses.length} hint="Organized courses" icon="📚" onClick={() => setActivePage("courses")} />
              <StatCard title="Documents" value={documents.length} hint="Study materials" icon="📁" onClick={() => setActivePage("documents")} />
              <StatCard title="Exit Exams" value="AI" hint="Master question banks" icon="📝" onClick={() => setActivePage("past-exams")} />
            </div>

            <div className="card p-6">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-slate-900">Quick Actions</h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <button className="text-left p-4 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50 transition-colors group" onClick={() => setActivePage("documents")}>
                  <p className="font-semibold text-slate-900 group-hover:text-indigo-700">Upload Material</p>
                  <p className="text-xs text-slate-500 mt-1">Add PDFs or Docs for courses</p>
                </button>
                <button className="text-left p-4 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50 transition-colors group" onClick={() => setActivePage("past-exams")}>
                  <p className="font-semibold text-slate-900 group-hover:text-indigo-700">Upload Past Exam</p>
                  <p className="text-xs text-slate-500 mt-1">AI parses MCQs automatically</p>
                </button>
                <button className="text-left p-4 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50 transition-colors group" onClick={() => setActivePage("courses")}>
                  <p className="font-semibold text-slate-900 group-hover:text-indigo-700">Add Course</p>
                  <p className="text-xs text-slate-500 mt-1">Create a new course entry</p>
                </button>
              </div>
            </div>

            <div className="card">
              <div className="p-6 border-b border-slate-200 flex justify-between items-center">
                <h3 className="font-bold text-slate-900">Recent Materials</h3>
                <button className="text-sm font-medium text-indigo-600 hover:text-indigo-500" onClick={() => setActivePage("documents")}>View all</button>
              </div>
              <ul className="divide-y divide-slate-100">
                {documents.slice(0, 5).map((doc) => {
                  const course = courseById[doc.courseId];
                  return (
                    <li key={doc.id} className="p-4 sm:px-6 hover:bg-slate-50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{doc.title}</p>
                        <p className="text-sm text-slate-500 mt-1 truncate">
                          {course?.title || "Unknown Course"}{course?.code ? ` • ${course.code}` : ""}
                        </p>
                      </div>
                      <div className="flex-shrink-0">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-800">
                          {doc.originalName || doc.filename}
                        </span>
                      </div>
                    </li>
                  );
                })}
                {documents.length === 0 && (
                  <li className="p-6 text-center text-slate-500">No documents uploaded yet.</li>
                )}
              </ul>
            </div>
          </div>
        )}

        {/* Departments View */}
        {activePage === "departments" && (
          <div className="animate-fade-in space-y-6">
            <h2 className="text-xl font-bold text-slate-900">Departments</h2>
            <form onSubmit={addDepartment} className="card p-6 flex flex-col sm:flex-row gap-4 items-end bg-indigo-50/50 border-indigo-100">
              <div className="flex-1 w-full">
                <label className="block text-sm font-medium text-slate-700 mb-1">New Department Name</label>
                <input name="name" required placeholder="e.g. Computer Science" className="input-field" />
              </div>
              <button className="btn-primary w-full sm:w-auto" disabled={addingDepartment}>
                {addingDepartment ? "Adding..." : "Add Department"}
              </button>
            </form>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {departments.map((department) => (
                <div key={department.id} className="card p-6 hover:shadow-md transition-shadow group cursor-pointer border-l-4 border-l-indigo-500">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-indigo-50 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">🏢</div>
                    <div>
                      <h3 className="font-semibold text-slate-900">{department.name}</h3>
                      <p className="text-xs text-slate-500 mt-1">Manage resources</p>
                    </div>
                  </div>
                </div>
              ))}
              {departments.length === 0 && <p className="text-slate-500 col-span-full">No departments yet.</p>}
            </div>
          </div>
        )}

        {/* Courses View */}
        {activePage === "courses" && (
          <div className="animate-fade-in space-y-6">
            <h2 className="text-xl font-bold text-slate-900">Courses</h2>
            <form onSubmit={addCourse} className="card p-6 flex flex-col md:flex-row gap-4 items-end bg-indigo-50/50 border-indigo-100">
              <div className="flex-1 w-full">
                <label className="block text-sm font-medium text-slate-700 mb-1">Department</label>
                <select name="departmentId" required className="input-field">
                  <option value="">Select Department</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div className="flex-1 w-full">
                <label className="block text-sm font-medium text-slate-700 mb-1">Course Title</label>
                <input name="title" required placeholder="e.g. Data Structures" className="input-field" />
              </div>
              <div className="w-full md:w-32">
                <label className="block text-sm font-medium text-slate-700 mb-1">Code</label>
                <input name="code" required placeholder="CS201" className="input-field" />
              </div>
              <button className="btn-primary w-full md:w-auto" disabled={addingCourse}>
                {addingCourse ? "Adding..." : "Add Course"}
              </button>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {courses.map((course) => (
                <div key={course.id} className="card p-6 hover:shadow-md transition-shadow group cursor-pointer border-l-4 border-l-emerald-500">
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform flex-shrink-0">📚</div>
                    <div>
                      <h3 className="font-semibold text-slate-900">{course.title}</h3>
                      <p className="text-sm text-slate-500 mt-1 font-mono">{course.code}</p>
                      <p className="text-xs text-slate-400 mt-1 line-clamp-1">{departmentNameById[course.departmentId]}</p>
                    </div>
                  </div>
                </div>
              ))}
              {courses.length === 0 && <p className="text-slate-500 col-span-full">No courses yet.</p>}
            </div>
          </div>
        )}

        {/* Documents View */}
        {activePage === "documents" && (
          <div className="animate-fade-in space-y-6">
            <h2 className="text-xl font-bold text-slate-900">Study Materials</h2>
            
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
              {departments.map((department) => {
                const isSelected = selectedDepartmentId === department.id;
                return (
                  <button
                    key={department.id}
                    onClick={() => setSelectedDepartmentId(department.id)}
                    className={`card p-4 text-left transition-all ${isSelected ? 'ring-2 ring-indigo-600 bg-indigo-50 border-transparent' : 'hover:border-indigo-300'}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center ${isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                        {isSelected ? '✓' : '📁'}
                      </div>
                      <p className={`font-semibold ${isSelected ? 'text-indigo-900' : 'text-slate-700'}`}>{department.name}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedDepartmentId && (
              <form onSubmit={uploadDepartmentDocument} className="card p-6 bg-slate-50/50 space-y-4 max-w-2xl">
                <h3 className="font-semibold text-slate-900 border-b border-slate-200 pb-2">
                  Upload Document to {departmentNameById[selectedDepartmentId]}
                </h3>
                <input type="hidden" name="departmentId" value={selectedDepartmentId} />
                
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Course</label>
                  <select name="courseId" required className="input-field">
                    <option value="">Select Course</option>
                    {courses.filter(c => c.departmentId === selectedDepartmentId).map(c => (
                      <option key={c.id} value={c.id}>{c.title} ({c.code})</option>
                    ))}
                  </select>
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Document Title</label>
                  <input name="title" required placeholder="e.g. Chapter 1 Notes" className="input-field" />
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">AI Context (Optional)</label>
                  <textarea name="aiContext" placeholder="Add a short note to guide the AI when generating quizzes/notes." className="input-field" rows={3}></textarea>
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">File</label>
                  <input name="document" type="file" required className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 transition-all border border-slate-200 rounded-lg bg-white" />
                </div>
                
                <div className="pt-2">
                  <button className="btn-primary w-full sm:w-auto" disabled={uploadingDocument}>
                    {uploadingDocument ? "Uploading..." : "Upload Document"}
                  </button>
                </div>
              </form>
            )}

            <div className="card overflow-hidden">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Title</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider hidden sm:table-cell">Course</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider hidden md:table-cell">Filename</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-slate-200">
                  {documents
                    .filter((doc) => (selectedDepartmentId ? doc.departmentId === selectedDepartmentId : true))
                    .map((doc) => (
                      <tr key={doc.id} className="hover:bg-slate-50">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <p className="text-sm font-medium text-slate-900">{doc.title}</p>
                          <p className="text-xs text-slate-500 sm:hidden mt-1">{courseById[doc.courseId]?.title}</p>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap hidden sm:table-cell">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-800">
                            {courseById[doc.courseId]?.code || "Unknown"}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500 hidden md:table-cell">
                          {doc.originalName || doc.filename}
                        </td>
                      </tr>
                    ))}
                  {documents.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-6 py-8 text-center text-sm text-slate-500">No documents found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Past Exams View */}
        {activePage === "past-exams" && (
          <div className="animate-fade-in space-y-6">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Department Exit Exams</h2>
              <p className="mt-1 text-slate-500 text-sm max-w-2xl">Upload a master Past Exit Exam document. The AI will instantly parse it into structured MCQs for the 3-hour exam mode.</p>
            </div>
            
            <form onSubmit={uploadPastExam} className="card p-8 max-w-2xl bg-indigo-50/30 border-indigo-100">
              <div className="space-y-5">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Target Department</label>
                  <select name="departmentId" required className="input-field">
                    <option value="">Select Department</option>
                    {departments.map(d => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Exam Document (PDF/Word)</label>
                  <input name="document" type="file" required className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 transition-all border border-slate-200 rounded-lg bg-white" accept=".pdf,.txt,.md,.docx" />
                </div>
                
                <div className="pt-4 border-t border-slate-200">
                  <button className="btn-primary w-full" disabled={uploadingExam}>
                    {uploadingExam ? (
                      <span className="flex items-center gap-2">
                        <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                        Parsing PDF with AI...
                      </span>
                    ) : "Upload & Parse Exam"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}
