'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useEffect, useRef, useState } from 'react';
import { CheckCircle, KeyRound, Smartphone, UserPlus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { SITE } from '@/lib/content';
import { cn } from '@/lib/utils';

type Mode = 'login' | 'signup';
/** details → otp → (login with an unknown number only) profile → done */
type Step = 'details' | 'otp' | 'profile' | 'done';

const INPUT =
  'w-full rounded-xl border border-kedar-navy/15 bg-kedar-cream/50 px-4 py-3 text-sm outline-none focus:border-kedar-gold';
const LABEL = 'mb-1 block text-sm font-medium text-kedar-navy';
/** How long the "welcome" confirmation stays before moving on */
const WELCOME_MS = 1600;

function digitsOnly(value: string, max: number) {
  return value.replace(/\D/g, '').slice(0, max);
}

function AuthForm() {
  const { requestOtp, verifyOtp, user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromCart = searchParams.get('from') === 'cart';
  // Where the visitor was when asked to log in; only a page of this site is accepted
  const nextParam = searchParams.get('next') ?? '';
  const next = /^\/(?![\/\\])/.test(nextParam) && !nextParam.startsWith('/login') ? nextParam : null;
  const afterLogin = next
    ? `${next}${next.includes('?') ? '&' : '?'}cart=open`
    : searchParams.get('from') === 'prebook' ? '/prebook' : fromCart ? '/?cart=open' : '/';
  /** Name of the product the visitor tried to add before being asked to log in */
  const [pendingItem, setPendingItem] = useState('');

  const [mode, setMode] = useState<Mode>(searchParams.get('mode') === 'signup' ? 'signup' : 'login');
  const [step, setStep] = useState<Step>('details');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [resendIn, setResendIn] = useState(0);
  /** Only a local development API returns the code; the live one sends it by SMS alone. */
  const [devCode, setDevCode] = useState('');
  const [welcome, setWelcome] = useState<{ name: string; isNew: boolean } | null>(null);
  /** True once this form starts a sign-in, so the welcome message is shown before leaving */
  const signingIn = useRef(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('kedar-foundation-pending-add');
      const name = raw ? (JSON.parse(raw) as { product?: { name?: string } }).product?.name : '';
      if (name) setPendingItem(name);
    } catch {
      // nothing waiting
    }
  }, []);

  // Someone already logged in has nothing to do here
  useEffect(() => {
    if (user && !signingIn.current) router.replace(afterLogin);
  }, [user, router, afterLogin]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  useEffect(() => {
    if (!welcome) return;
    const timer = setTimeout(() => router.push(afterLogin), WELCOME_MS);
    return () => clearTimeout(timer);
  }, [welcome, router, afterLogin]);

  function switchMode(next: Mode) {
    setMode(next);
    setStep('details');
    setOtp('');
    setDevCode('');
    setError('');
    setNotice('');
  }

  async function sendOtp() {
    setError('');
    setNotice('');
    if (mode === 'signup' && name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    setLoading(true);
    try {
      const res = await requestOtp(phone);
      setDevCode(res.devCode ?? '');
      setOtp('');
      setResendIn(res.resendInSec ?? 60);
      if (res.alreadySent) {
        setNotice('We sent a code to this number a moment ago. Please enter that code.');
      }
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  /** Checks the code; a new number is signed up with the name given (asked first if we do not have it). */
  async function verify(withProfile: boolean) {
    setError('');
    setNotice('');
    setLoading(true);
    signingIn.current = true;
    try {
      const res = await verifyOtp({
        phone,
        otp,
        ...(withProfile ? { name: name.trim(), city: city.trim() || undefined } : {}),
      });
      if (res.needsProfile || !res.user) {
        signingIn.current = false;
        setStep('profile');
        return;
      }
      setWelcome({ name: res.user.name, isNew: res.isNewCustomer });
      setStep('done');
    } catch (err) {
      signingIn.current = false;
      const msg = err instanceof Error ? err.message : 'Could not verify the OTP.';
      setError(msg);
      // The code ran out while the name was being filled in
      if (step === 'profile' && /otp/i.test(msg)) setStep('otp');
    } finally {
      setLoading(false);
    }
  }

  function submitOtp(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp)) {
      setError('Enter the 6-digit OTP sent to your mobile.');
      return;
    }
    void verify(mode === 'signup');
  }

  function submitProfile(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    void verify(true);
  }

  function changeNumber() {
    setStep('details');
    setOtp('');
    setDevCode('');
    setError('');
    setNotice('');
  }

  const Icon = step === 'done' ? CheckCircle : step === 'otp' ? KeyRound : mode === 'signup' || step === 'profile' ? UserPlus : Smartphone;
  const title =
    step === 'done'
      ? welcome?.isNew
        ? 'Account created'
        : 'Login successful'
      : step === 'otp'
        ? 'Enter OTP'
        : step === 'profile'
          ? 'Almost done'
          : mode === 'signup'
            ? 'Create your account'
            : 'Login';
  const subtitle =
    step === 'done'
      ? ''
      : step === 'otp'
        ? `We sent a 6-digit code to +91 ${phone}.`
        : step === 'profile'
          ? 'This number is not registered yet. Tell us your name to create your account.'
          : mode === 'signup'
            ? 'Just your name and mobile number. No password — we verify your number with an OTP.'
            : pendingItem
              ? 'Enter your mobile number to continue. No password needed.'
              : fromCart
              ? 'Enter your mobile number to place your order. No password needed.'
              : 'Enter your mobile number and we will text you a one-time code. No password needed.';

  const errorBox = error && (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
  );

  const nameField = (
    <div>
      <label htmlFor="name" className={LABEL}>Full name</label>
      <input
        id="name"
        type="text"
        autoComplete="name"
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        className={INPUT}
      />
    </div>
  );

  const cityField = (
    <div>
      <label htmlFor="city" className={LABEL}>
        City <span className="font-normal text-kedar-navy/45">(optional)</span>
      </label>
      <input
        id="city"
        type="text"
        autoComplete="address-level2"
        value={city}
        onChange={(e) => setCity(e.target.value)}
        className={INPUT}
      />
      <p className="mt-1 text-xs text-kedar-navy/55">Your full delivery address is asked only when you order.</p>
    </div>
  );

  return (
    <section className="section-padding min-h-[70vh]">
      <div className="section-container mx-auto max-w-md">
        <div className="card">
          <div className="mb-6 text-center">
            <div
              className={cn(
                'mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full',
                step === 'done' ? 'bg-emerald-100' : 'bg-kedar-gold/15',
              )}
            >
              <Icon className={cn('h-7 w-7', step === 'done' ? 'text-emerald-600' : 'text-kedar-gold-dark')} />
            </div>
            <h1 className="font-serif text-2xl font-bold text-kedar-navy">{title}</h1>
            {subtitle && <p className="mt-2 text-sm text-kedar-navy/65">{subtitle}</p>}
          </div>

          {pendingItem && step !== 'done' && (
            <p className="mb-5 rounded-lg bg-kedar-gold/15 px-3 py-2 text-center text-sm text-kedar-navy/80">
              Log in or sign up to add <strong className="font-semibold text-kedar-navy">{pendingItem}</strong> to
              your cart.
            </p>
          )}

          {step === 'details' && (
            <div className="mb-6 flex rounded-full border border-kedar-navy/10 bg-kedar-cream/50 p-1" role="tablist">
              {(['login', 'signup'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={mode === tab}
                  onClick={() => switchMode(tab)}
                  className={cn(
                    'flex-1 rounded-full py-2 text-sm font-medium transition-all',
                    mode === tab ? 'bg-kedar-navy text-white shadow-sm' : 'text-kedar-navy/60 hover:text-kedar-navy',
                  )}
                >
                  {tab === 'login' ? 'Login' : 'Sign Up'}
                </button>
              ))}
            </div>
          )}

          {step === 'details' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendOtp();
              }}
              className="space-y-4"
              noValidate
            >
              {mode === 'signup' && nameField}
              <div>
                <label htmlFor="phone" className={LABEL}>Mobile number</label>
                <div className="flex items-stretch gap-2">
                  <span className="flex items-center rounded-xl border border-kedar-navy/15 bg-kedar-cream/50 px-3 text-sm text-kedar-navy/70">
                    +91
                  </span>
                  <input
                    id="phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    autoFocus={mode === 'login'}
                    placeholder="10-digit mobile number"
                    value={phone}
                    onChange={(e) => setPhone(digitsOnly(e.target.value, 10))}
                    className={INPUT}
                  />
                </div>
                {mode === 'login' && (
                  <p className="mt-1 text-xs text-kedar-navy/55">
                    Already our customer? Use the number our team has on record to see your account.
                  </p>
                )}
              </div>
              {mode === 'signup' && cityField}
              {errorBox}
              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading ? 'Sending OTP…' : 'Send OTP'}
              </button>
              <p className="text-center text-sm text-kedar-navy/60">
                {mode === 'login' ? 'New here?' : 'Already have an account?'}{' '}
                <button
                  type="button"
                  onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}
                  className="font-medium text-kedar-gold-dark hover:underline"
                >
                  {mode === 'login' ? 'Create an account' : 'Login'}
                </button>
              </p>
            </form>
          )}

          {step === 'otp' && (
            <form onSubmit={submitOtp} className="space-y-4" noValidate>
              {notice && (
                <p className="rounded-lg bg-kedar-cream/80 px-3 py-2 text-sm text-kedar-navy/75">{notice}</p>
              )}
              <div>
                <label htmlFor="otp" className={LABEL}>6-digit OTP</label>
                <input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  placeholder="••••••"
                  value={otp}
                  onChange={(e) => setOtp(digitsOnly(e.target.value, 6))}
                  className={`${INPUT} text-center text-lg tracking-[0.5em]`}
                />
                {devCode && (
                  <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Test mode — no SMS is sent on this computer. Your OTP is <strong>{devCode}</strong>.
                  </p>
                )}
              </div>
              {errorBox}
              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading ? 'Verifying…' : mode === 'signup' ? 'Verify & Create Account' : 'Verify & Login'}
              </button>
              <div className="flex items-center justify-between text-sm">
                <button type="button" onClick={changeNumber} className="font-medium text-kedar-gold-dark hover:underline">
                  Change number
                </button>
                {resendIn > 0 ? (
                  <span className="text-kedar-navy/55">Resend OTP in {resendIn}s</span>
                ) : (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void sendOtp()}
                    className="font-medium text-kedar-gold-dark hover:underline"
                  >
                    Resend OTP
                  </button>
                )}
              </div>
            </form>
          )}

          {step === 'profile' && (
            <form onSubmit={submitProfile} className="space-y-4" noValidate>
              {nameField}
              {cityField}
              <p className="rounded-lg bg-kedar-cream/70 px-3 py-2 text-xs text-kedar-navy/65">
                Mobile number +91 {phone} is verified.
              </p>
              {errorBox}
              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading ? 'Creating account…' : 'Create Account & Continue'}
              </button>
              <button type="button" onClick={changeNumber} className="w-full text-sm font-medium text-kedar-gold-dark hover:underline">
                Use a different number
              </button>
            </form>
          )}

          {step === 'done' && welcome && (
            <div className="text-center" role="status">
              <p className="text-lg text-kedar-navy">
                {welcome.isNew ? 'Welcome,' : 'Welcome back,'}{' '}
                <strong className="font-semibold">{welcome.name}</strong>
              </p>
              <p className="mt-1 text-sm text-kedar-navy/65">+91 {phone} · verified</p>
              {mode === 'signup' && !welcome.isNew && (
                <p className="mt-3 rounded-lg bg-kedar-cream/80 px-3 py-2 text-xs text-kedar-navy/70">
                  This number already had an account, so we logged you in to it.
                </p>
              )}
              {pendingItem && (
                <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {pendingItem} has been added to your cart.
                </p>
              )}
              <p className="mt-4 text-xs text-kedar-navy/50">Taking you to {fromCart ? 'your cart' : afterLogin === '/prebook' ? 'your pre-booking' : 'the store'}…</p>
            </div>
          )}

          {step !== 'done' && (
            <p className="mt-6 text-center text-xs text-kedar-navy/50">
              Not receiving the OTP? Call {SITE.phone} and our team will help.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="section-padding text-center text-kedar-navy/60">Loading…</div>}>
      <AuthForm />
    </Suspense>
  );
}
