import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';

type AuthMode = 'signin' | 'signup' | 'reset';

export default function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function switchMode(next: AuthMode) {
    setMode(next);
    setError('');
    setMessage('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');

    try {
      const supabase = getSupabaseClient();
      const trimmedEmail = email.trim();

      if (mode === 'reset') {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          trimmedEmail,
          { redirectTo: window.location.origin }
        );
        if (resetError) throw resetError;
        setMessage(
          'Password reset link sent. Check your inbox (and spam folder) to set a new password.'
        );
        return;
      }

      if (mode === 'signup') {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: { data: { full_name: name.trim() } },
        });
        if (signUpError) throw signUpError;
        if (!data.session) {
          setMessage(
            'Account created. Check your email to confirm your address, then sign in.'
          );
        }
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      if (signInError) throw signInError;
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Unable to complete your request. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-visual" aria-label="About CiviFix">
        <a className="brand auth-brand" href="#signin">
          <span className="brand-mark">c</span>
          <span>
            <b>civifix</b>
            <small>CIVIC ISSUE PORTAL</small>
          </span>
        </a>

        <div className="auth-message">
          <span className="auth-kicker">
            <i /> BENGALURU CIVIC ACTION · 3 ACTIVE WARDS
          </span>

          <h1>
            Report local issues.
            <br />
            <em>Track real progress.</em>
          </h1>

          <p>
            Flag road hazards, uncollected waste, streetlight faults, and
            drainage issues with a photo and map pin—then follow every ward
            update until completion.
          </p>

          <div className="auth-illustration" aria-hidden="true">
            <CivicCityIllustration />
          </div>

          <div className="auth-how-it-works">
            <div className="how-step">
              <span className="how-num">01</span>
              <div>
                <b>Report</b>
                <span>Snap a photo & pin the exact spot</span>
              </div>
            </div>
            <div className="how-arrow" aria-hidden="true">
              <ArrowRight size={16} />
            </div>
            <div className="how-step">
              <span className="how-num">02</span>
              <div>
                <b>Track</b>
                <span>Auto-routed to the right ward team</span>
              </div>
            </div>
            <div className="how-arrow" aria-hidden="true">
              <ArrowRight size={16} />
            </div>
            <div className="how-step">
              <span className="how-num">03</span>
              <div>
                <b>Resolved</b>
                <span>Follow live status & ward rankings</span>
              </div>
            </div>
          </div>
        </div>

        <div className="auth-footer">
          <MapPin size={15} />
          <span>
            Pilot wards: Koramangala (151) · HSR Layout (174) · BTM Layout (176)
          </span>
        </div>
      </section>

      <section id="signin" className="auth-form-side">
        <div className="auth-card">
          <div className="auth-overline">CIVIFIX ACCOUNT</div>
          <h2>
            {mode === 'signin'
              ? 'Welcome back'
              : mode === 'signup'
                ? 'Create your account'
                : 'Reset your password'}
          </h2>
          <p className="auth-subtitle">
            {mode === 'signin'
              ? 'Sign in as a citizen or ward supervisor to access your portal.'
              : mode === 'signup'
                ? 'Register as a community member to report and track local issues.'
                : 'Enter the email address for your account and we will send a reset link.'}
          </p>

          {mode !== 'reset' && (
            <div className="auth-tabs" role="tablist" aria-label="Account mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                className={mode === 'signin' ? 'selected' : ''}
                onClick={() => switchMode('signin')}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                className={mode === 'signup' ? 'selected' : ''}
                onClick={() => switchMode('signup')}
              >
                Create account
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-fields">
            {mode === 'signup' && (
              <label>
                <span>Full name</span>
                <input
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                />
              </label>
            )}

            <label>
              <span>Email address</span>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>

            {mode !== 'reset' && (
              <label>
                <span className="label-row">
                  <span>Password</span>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      className="inline-link"
                      onClick={() => switchMode('reset')}
                    >
                      Forgot password?
                    </button>
                  )}
                </span>
                <span className="password-wrap">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={
                      mode === 'signin' ? 'current-password' : 'new-password'
                    }
                    minLength={8}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    aria-label={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </span>
              </label>
            )}

            {error && (
              <div className="auth-alert error" role="alert">
                {error}
              </div>
            )}
            {message && (
              <div className="auth-alert success" role="status">
                <CheckCircle2 size={16} />
                <span>{message}</span>
              </div>
            )}

            <button
              type="submit"
              className="primary-button auth-submit"
              disabled={busy}
            >
              {busy ? (
                <>
                  <Loader2 size={18} className="spin" />
                  <span>Please wait…</span>
                </>
              ) : mode === 'signin' ? (
                <>
                  <span>Sign In</span>
                  <ArrowRight size={17} />
                </>
              ) : mode === 'signup' ? (
                <>
                  <span>Create Account</span>
                  <ArrowRight size={17} />
                </>
              ) : (
                <>
                  <KeyRound size={17} />
                  <span>Send Reset Link</span>
                </>
              )}
            </button>

            {mode === 'reset' && (
              <button
                type="button"
                className="ghost-button auth-back"
                onClick={() => switchMode('signin')}
              >
                <ArrowLeft size={16} />
                <span>Back to Sign In</span>
              </button>
            )}
          </form>

          <div className="auth-privacy">
            <ShieldCheck size={17} />
            <span>
              Role-protected access: citizens see their own reports while the
              assigned ward supervisor manages ward queues.
            </span>
          </div>
        </div>

        <p className="auth-demo-note">
          CiviFix is a civic reporting platform not yet connected to a municipal
          office. For immediate emergencies, call local emergency services
          directly.
        </p>
      </section>
    </main>
  );
}

function CivicCityIllustration() {
  return (
    <svg
      viewBox="0 0 480 185"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="city-svg"
    >
      <rect
        x="1"
        y="1"
        width="478"
        height="183"
        rx="14"
        fill="#162952"
        stroke="rgba(148, 163, 184, 0.22)"
      />
      {/* Subtle coordinate grid */}
      <path
        d="M1 138H479M1 95H479M120 1V184M240 1V184M360 1V184"
        stroke="rgba(148, 163, 184, 0.08)"
        strokeDasharray="4 4"
      />
      {/* City buildings silhouette */}
      <rect x="28" y="64" width="44" height="74" rx="4" fill="#1E3A6E" />
      <rect x="38" y="76" width="8" height="8" rx="1.5" fill="#60A5FA" fillOpacity="0.45" />
      <rect x="54" y="76" width="8" height="8" rx="1.5" fill="#60A5FA" fillOpacity="0.25" />
      <rect x="38" y="94" width="8" height="8" rx="1.5" fill="#60A5FA" fillOpacity="0.25" />
      <rect x="54" y="94" width="8" height="8" rx="1.5" fill="#60A5FA" fillOpacity="0.45" />

      <rect x="82" y="42" width="54" height="96" rx="4" fill="#23437D" />
      <rect x="94" y="56" width="10" height="8" rx="1.5" fill="#93C5FD" fillOpacity="0.5" />
      <rect x="114" y="56" width="10" height="8" rx="1.5" fill="#93C5FD" fillOpacity="0.3" />
      <rect x="94" y="74" width="10" height="8" rx="1.5" fill="#93C5FD" fillOpacity="0.3" />
      <rect x="114" y="74" width="10" height="8" rx="1.5" fill="#93C5FD" fillOpacity="0.5" />
      <rect x="94" y="92" width="10" height="8" rx="1.5" fill="#93C5FD" fillOpacity="0.4" />
      <rect x="114" y="92" width="10" height="8" rx="1.5" fill="#93C5FD" fillOpacity="0.2" />

      {/* Community park trees */}
      <circle cx="170" cy="112" r="16" fill="#0F766E" fillOpacity="0.85" />
      <rect x="168" y="122" width="4" height="16" fill="#0D9488" />
      <circle cx="196" cy="118" r="12" fill="#14B8A6" fillOpacity="0.6" />
      <rect x="194.5" y="124" width="3" height="14" fill="#0D9488" />

      {/* Midground buildings */}
      <rect x="292" y="54" width="48" height="84" rx="4" fill="#1E3A6E" />
      <rect x="304" y="68" width="9" height="8" rx="1.5" fill="#93C5FD" fillOpacity="0.4" />
      <rect x="320" y="68" width="9" height="8" rx="1.5" fill="#93C5FD" fillOpacity="0.4" />
      <rect x="304" y="86" width="9" height="8" rx="1.5" fill="#93C5FD" fillOpacity="0.25" />
      <rect x="320" y="86" width="9" height="8" rx="1.5" fill="#93C5FD" fillOpacity="0.5" />

      <rect x="350" y="74" width="40" height="64" rx="4" fill="#23437D" />
      <rect x="402" y="48" width="50" height="90" rx="4" fill="#1E3A6E" />
      <rect x="414" y="62" width="10" height="8" rx="1.5" fill="#60A5FA" fillOpacity="0.45" />
      <rect x="432" y="62" width="10" height="8" rx="1.5" fill="#60A5FA" fillOpacity="0.25" />
      <rect x="414" y="80" width="10" height="8" rx="1.5" fill="#60A5FA" fillOpacity="0.3" />
      <rect x="432" y="80" width="10" height="8" rx="1.5" fill="#60A5FA" fillOpacity="0.5" />

      {/* Streetlight */}
      <path d="M276 138V82H260" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="258" cy="84" r="4" fill="#FBBF24" />
      <circle cx="258" cy="84" r="11" fill="#FBBF24" fillOpacity="0.18" />

      {/* Road surface */}
      <rect x="1" y="138" width="478" height="46" rx="0" fill="#0B162E" />
      <path
        d="M24 161H68M94 161H138M164 161H208M272 161H316M342 161H386M412 161H456"
        stroke="rgba(226, 232, 240, 0.25)"
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* Active location pin over road */}
      <ellipse cx="238" cy="158" rx="18" ry="6" fill="#2447D8" fillOpacity="0.35" />
      <path
        d="M238 96C226.4 96 217 105.4 217 117C217 131.6 238 154 238 154C238 154 259 131.6 259 117C259 105.4 249.6 96 238 96Z"
        fill="#2447D8"
        stroke="#FFFFFF"
        strokeWidth="2.5"
      />
      <circle cx="238" cy="117" r="7.5" fill="#FFFFFF" />

      {/* Verified status floating chip */}
      <rect
        x="294"
        y="18"
        width="160"
        height="34"
        rx="10"
        fill="#0F1E3D"
        stroke="rgba(45, 212, 191, 0.45)"
      />
      <circle cx="312" cy="35" r="5" fill="#14B8A6" />
      <text
        x="325"
        y="39"
        fill="#E2E8F0"
        fontFamily="Inter, sans-serif"
        fontSize="11"
        fontWeight="600"
      >
        Ward 151 · Verified Pin
      </text>
    </svg>
  );
}
