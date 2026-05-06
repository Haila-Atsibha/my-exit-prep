import { FormEvent, useState } from "react";
import { User } from "../types";

type Props = {
  onLogin: (user: User, token: string) => void;
  api: (path: string, init?: RequestInit) => Promise<any>;
};

export default function AuthForm({ onLogin, api }: Props) {
  const [isRegister, setIsRegister] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    const fd = new FormData(event.currentTarget);
    const payload = {
      name: fd.get("name"),
      department: fd.get("department"),
      email: fd.get("email"),
      password: fd.get("password"),
    };
    try {
      const path = isRegister ? "/auth/register" : "/auth/login";
      const data = await api(path, { method: "POST", body: JSON.stringify(payload) });
      onLogin(data.user, data.token);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 card p-10 animate-fade-in shadow-xl shadow-slate-200/50">
        
        <div className="text-center">
          <div className="mx-auto w-12 h-12 bg-indigo-600 text-white rounded-xl flex items-center justify-center font-bold text-2xl shadow-sm mb-6">
            E
          </div>
          <h2 className="text-3xl font-bold tracking-tight text-slate-900">
            {isRegister ? "Create an account" : "Welcome back"}
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            {isRegister ? "Join ExitPrep to ace your exams" : "Enter your credentials to access your portal"}
          </p>
        </div>

        <form className="mt-8 space-y-5" onSubmit={onAuthSubmit}>
          {isRegister && (
            <div className="animate-fade-in delay-100 space-y-4">
              <div>
                <label className="block text-sm font-medium leading-6 text-slate-900 mb-1">Full Name</label>
                <input name="name" required placeholder="John Doe" className="input-field" />
              </div>
              <div>
                <label className="block text-sm font-medium leading-6 text-slate-900 mb-1">Department</label>
                <input name="department" required placeholder="e.g. Computer Science" className="input-field" />
              </div>
            </div>
          )}
          
          <div className="animate-fade-in delay-100">
            <label className="block text-sm font-medium leading-6 text-slate-900 mb-1">Email address</label>
            <input name="email" type="email" required placeholder="you@example.com" className="input-field" />
          </div>
          
          <div className="animate-fade-in delay-200">
            <label className="block text-sm font-medium leading-6 text-slate-900 mb-1">Password</label>
            <input name="password" type="password" required placeholder="••••••••" className="input-field" />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm animate-fade-in flex items-start gap-2">
              <svg className="w-5 h-5 flex-shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z" clipRule="evenodd" /></svg>
              <span>{error}</span>
            </div>
          )}

          <div className="animate-fade-in delay-300 pt-2">
            <button type="submit" disabled={loading} className="btn-primary w-full py-3 text-base">
              {loading ? "Processing..." : isRegister ? "Create Account" : "Sign In"}
            </button>
          </div>
        </form>

        <div className="animate-fade-in delay-300 mt-6 text-center">
          <button 
            type="button" 
            onClick={() => { setIsRegister((v) => !v); setError(""); }} 
            className="text-sm font-semibold text-indigo-600 hover:text-indigo-500 transition-colors"
          >
            {isRegister ? "Already have an account? Sign in" : "Don't have an account? Sign up"}
          </button>
        </div>

        {!isRegister && (
          <div className="mt-8 pt-6 border-t border-slate-200">
            <p className="text-xs text-center text-slate-400">
              Admin login: <span className="font-mono text-slate-500">admin@exitprep.com / admin123</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
