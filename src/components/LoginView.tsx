import { useState } from 'react';
import {
  Eye,
  EyeOff,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import {
  registerWithEmail,
  resetUserPassword,
  signInWithEmail,
  signInWithGoogle,
} from '../firebase';

interface LoginViewProps {
  defaultEmail?: string;
  onSignIn: (user: { name: string; email: string; isFirebase: boolean }) => void;
}

function formatFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return 'Invalid email or password.';
  }
  if (code === 'auth/user-not-found') {
    return 'No account found with this email. Switch to Sign Up to create one.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists.';
  }
  if (code === 'auth/weak-password') {
    return 'Password should be at least 6 characters.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not yet added under Firebase Console > Authentication > Settings > Authorized domains. Add it there, or continue via Demo Workspace Mode below.`;
  }
  if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
    return 'Sign-in providers are not enabled yet in Firebase Console > Authentication > Sign-in method. Enable Email/Password and Google there, or continue via Demo Workspace Mode below.';
  }
  if (code === 'auth/popup-blocked' || code === 'auth/popup-closed-by-user') {
    return 'Sign-in popup was blocked or closed. Try Email/Password or Demo Workspace Mode.';
  }
  return err instanceof Error ? err.message : 'Authentication failed.';
}

export function LoginView({ defaultEmail = '', onSignIn }: LoginViewProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError('Please enter your email address and password.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const user =
        mode === 'signin'
          ? await signInWithEmail(email.trim(), password)
          : await registerWithEmail(fullName.trim(), email.trim(), password);
      onSignIn({
        name: user.displayName || user.email?.split('@')[0] || 'Workspace User',
        email: user.email || email.trim(),
        isFirebase: true,
      });
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const user = await signInWithGoogle();
      onSignIn({
        name: user.displayName || user.email?.split('@')[0] || 'Google User',
        email: user.email || '',
        isFirebase: true,
      });
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      setError('Enter your email address first to receive a password reset link.');
      return;
    }
    setError(null);
    try {
      await resetUserPassword(email.trim());
      setNotice(`Password reset email sent to ${email.trim()}.`);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    }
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
              <div className="text-[11px] text-blue-100/80">1,000-page chunked parsing &amp; OCR</div>
            </div>
            <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl p-4 space-y-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-300" />
              <div className="text-xs font-semibold">Excel &amp; CSV</div>
              <div className="text-[11px] text-blue-100/80">Multi-sheet ledger reconciliation</div>
            </div>
            <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl p-4 space-y-2">
              <ImageIcon className="w-5 h-5 text-amber-300" />
              <div className="text-xs font-semibold">Vision OCR</div>
              <div className="text-[11px] text-blue-100/80">JPG, PNG &amp; multi-frame TIFF</div>
            </div>
            <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl p-4 space-y-2">
              <ShieldCheck className="w-5 h-5 text-cyan-300" />
              <div className="text-xs font-semibold">Firebase Connected</div>
              <div className="text-[11px] text-blue-100/80">Auth, Firestore sync &amp; Analytics</div>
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

        {/* Right Sign-In / Sign-Up Card */}
        <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center bg-white">
          <div className="max-w-sm w-full mx-auto space-y-5">
            <div className="text-center space-y-1.5">
              <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center mx-auto text-blue-600">
                <Sparkles className="w-5 h-5" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900">
                {mode === 'signin' ? 'Welcome Back!' : 'Create Account'}
              </h1>
              <p className="text-xs text-slate-500">
                {mode === 'signin'
                  ? 'Sign in with Firebase Authentication (docintelli)'
                  : 'Register a new workspace operator account'}
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                {error}
              </div>
            )}
            {notice && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">
                {notice}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'signup' && (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Full Name</span>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ahmad Kobir"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Email Address</span>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Password</span>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full pl-9 pr-10 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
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
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => void handleForgotPassword()}
                    className="text-blue-600 hover:underline font-medium"
                  >
                    Forgot password?
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm disabled:opacity-50"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'signin'
                  ? 'Sign In'
                  : 'Create Account'}
              </button>
            </form>

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-slate-200" />
              <span className="flex-shrink mx-3 text-[11px] text-slate-400">or continue with</span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleGoogleSignIn()}
              className="w-full py-2 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <span>Continue with Google (Firebase Auth)</span>
            </button>

            <div className="text-center text-xs text-slate-600">
              {mode === 'signin' ? (
                <>
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setError(null);
                    }}
                    className="text-blue-600 font-semibold hover:underline"
                  >
                    Sign Up
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setError(null);
                    }}
                    className="text-blue-600 font-semibold hover:underline"
                  >
                    Sign In
                  </button>
                </>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 text-center">
              <button
                type="button"
                onClick={() =>
                  onSignIn({
                    name: 'Ahmad Kobir',
                    email: 'ahmadkobir51423@gmail.com',
                    isFirebase: false,
                  })
                }
                className="text-xs font-medium text-slate-500 hover:text-blue-600 transition-colors"
              >
                Continue in Demo Workspace Mode →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
