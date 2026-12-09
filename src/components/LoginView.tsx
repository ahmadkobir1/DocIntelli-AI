import { useState } from 'react';
import { Eye, EyeOff, FileCheck2, FileSpreadsheet, FileText, Image as ImageIcon, Lock, Mail, ShieldCheck, Sparkles } from 'lucide-react';

interface LoginViewProps {
  defaultEmail?: string;
  onSignIn: (user: { name: string; email: string }) => void;
}

export function LoginView({ defaultEmail = 'ahmadkobir@docintelli.ai', onSignIn }: LoginViewProps) {
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('••••••••••••');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError('Please enter your email address and password.');
      return;
    }
    setError(null);
    const localName = email.split('@')[0]?.replace(/[._-]/g, ' ') || 'Workspace Admin';
    const formattedName = localName
      .split(' ')
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
    onSignIn({ name: formattedName || 'Ahmad Kobir', email: email.trim() });
  };

  return (
    <div className="min-h-screen bg-[#081A42] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl rounded-2xl overflow-hidden shadow-2xl border border-blue-900/60 bg-white grid grid-cols-1 lg:grid-cols-12">
        {/* Left Visual Showcase Panel */}
        <div className="lg:col-span-6 bg-gradient-to-br from-[#0A1F4D] via-[#123682] to-[#1D4ED8] text-white p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden">
          <div className="space-y-2 relative z-10">
            <div className="inline-flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/25 border border-blue-300/30 flex items-center justify-center">
                <FileCheck2 className="w-5 h-5 text-cyan-200" />
              </div>
              <div>
                <div className="text-xl font-bold tracking-tight">DocIntelli</div>
                <div className="text-xs text-blue-200">AI-Powered Document Intelligence System</div>
              </div>
            </div>
          </div>

          <div className="my-10 relative z-10 grid grid-cols-2 gap-3.5 max-w-sm">
            <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl p-4 space-y-2">
              <FileText className="w-5 h-5 text-rose-300" />
              <div className="text-xs font-semibold">PDF Pipelines</div>
              <div className="text-[11px] text-blue-100/80">1,000-page chunked parsing & OCR</div>
            </div>
            <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl p-4 space-y-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-300" />
              <div className="text-xs font-semibold">Excel & CSV</div>
              <div className="text-[11px] text-blue-100/80">Multi-sheet ledger reconciliation</div>
            </div>
            <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl p-4 space-y-2">
              <ImageIcon className="w-5 h-5 text-amber-300" />
              <div className="text-xs font-semibold">Vision OCR</div>
              <div className="text-[11px] text-blue-100/80">JPG, PNG & multi-frame TIFF</div>
            </div>
            <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl p-4 space-y-2">
              <ShieldCheck className="w-5 h-5 text-cyan-300" />
              <div className="text-xs font-semibold">Cross-Verify</div>
              <div className="text-[11px] text-blue-100/80">PDF–PDF & PDF–Excel audit</div>
            </div>
          </div>

          <div className="space-y-1 relative z-10">
            <div className="text-xs font-medium text-cyan-200">
              Automate · Validate · Search · Analyze
            </div>
            <p className="text-sm text-blue-100/90">
              Smarter Documents, Greater Productivity.
            </p>
          </div>
        </div>

        {/* Right Sign-In Card */}
        <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center bg-white">
          <div className="max-w-sm w-full mx-auto space-y-6">
            <div className="text-center space-y-1.5">
              <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center mx-auto text-blue-600">
                <Sparkles className="w-5 h-5" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900">Welcome Back!</h1>
              <p className="text-xs text-slate-500">Sign in to your DocIntelli workspace</p>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Email Address</span>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Password</span>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  Remember me
                </label>
                <button
                  type="button"
                  onClick={() => onSignIn({ name: 'Ahmad Kobir', email: 'ahmadkobir51423@gmail.com' })}
                  className="text-blue-600 hover:underline font-medium"
                >
                  Use Demo Admin
                </button>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm"
              >
                Sign In
              </button>
            </form>

            <div className="pt-2 border-t border-slate-100 text-center">
              <button
                type="button"
                onClick={() => onSignIn({ name: 'Ahmad Kobir', email: 'ahmadkobir51423@gmail.com' })}
                className="text-xs font-medium text-slate-600 hover:text-blue-600 transition-colors"
              >
                Enter Workspace Directly as Ahmad Kobir →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
