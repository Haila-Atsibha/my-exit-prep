"use client";

import { useEffect, useState } from "react";
import { User, Department, PortalDocument, Course } from "./types";
import AuthForm from "./components/AuthForm";
import AdminDashboard from "./components/AdminDashboard";
import StudentDashboard from "./components/StudentDashboard";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export default function Home() {
  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");

  const [departments, setDepartments] = useState<Department[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [documents, setDocuments] = useState<PortalDocument[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);

  const [loading, setLoading] = useState(true);

  async function api(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers || {});
    if (!headers.get("Content-Type") && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
    if (token) headers.set("Authorization", `Bearer ${token}`);

    const res = await fetch(`${API}${path}`, { ...init, headers });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || "Request failed");
    return body;
  }

  useEffect(() => {
    const stored = localStorage.getItem("exitprep_token");
    if (stored) setToken(stored);
    else setLoading(false);
  }, []);

  useEffect(() => {
    if (token) localStorage.setItem("exitprep_token", token);
    else localStorage.removeItem("exitprep_token");
  }, [token]);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    api("/auth/me")
      .then((data) => setUser(data.user))
      .catch(() => {
        setToken("");
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, [token]);

  const loadBaseData = () => {
    if (!user) return;
    Promise.all([api("/departments"), api("/courses"), api("/documents")])
      .then(([depData, coursesData, docsData]) => {
        setDepartments(depData.departments || []);
        setCourses(coursesData.courses || []);
        setDocuments(docsData.documents || []);
      })
      .catch((e: Error) => setError(e.message));
  };

  const loadAdminData = () => {
    if (user?.role === "admin") {
      api("/admin/users")
        .then((data) => setAllUsers(data.users || []))
        .catch((e: Error) => setError(e.message));
    }
  };

  useEffect(() => {
    loadBaseData();
    loadAdminData();
  }, [user]);

  function handleLogin(loggedUser: User, loggedToken: string) {
    setToken(loggedToken);
    setUser(loggedUser);
  }

  function logout() {
    setToken("");
    setUser(null);
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-fade-in text-center flex flex-col items-center">
          <div className="w-10 h-10 border-4 border-slate-200 border-t-indigo-600 rounded-full animate-spin mb-4"></div>
          <p className="text-slate-500 font-medium">Loading Portal...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthForm onLogin={handleLogin} api={api} />;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-indigo-600 text-white rounded-lg flex items-center justify-center font-bold shadow-sm">
              E
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              ExitPrep
            </h1>
          </div>
          
          <div className="flex items-center gap-6">
            <div className="hidden sm:block text-sm text-slate-500">
              Welcome back, <span className="text-slate-900 font-semibold">{user.name}</span>
              <span className="mx-2 text-slate-300">•</span>
              <span className="text-indigo-600 font-semibold capitalize bg-indigo-50 px-2 py-0.5 rounded-md">{user.role}</span>
            </div>
            <button onClick={logout} className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors">
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
        {error && (
          <div className="mb-6 p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 animate-fade-in flex items-center gap-3 shadow-sm">
            <svg className="w-5 h-5 text-red-400" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z" clipRule="evenodd" /></svg>
            {error}
          </div>
        )}

        {user.role === "admin" ? (
          <AdminDashboard 
            departments={departments} 
            courses={courses}
            documents={documents}
            allUsers={allUsers} 
            api={api} 
            onDepartmentsUpdated={loadBaseData}
            onDocumentsUpdated={loadBaseData}
            onUsersUpdated={loadAdminData}
          />
        ) : (
          <StudentDashboard 
            departments={departments} 
            courses={courses}
            documents={documents} 
            api={api} 
          />
        )}
      </main>
    </div>
  );
}
