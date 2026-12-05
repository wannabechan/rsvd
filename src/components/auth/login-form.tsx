"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { ButtonSpinner } from "@/components/ui/button-spinner";
import {
  isValidEmail,
  LOGIN_CODE_CONFIRM_LABEL,
  LOGIN_CODE_REQUEST_LABEL,
  LOGIN_EMAIL_REENTER_LABEL,
  LOGIN_PASSWORD_CHOICE_LABEL,
  PASSWORD_LOGIN_LOCKED_PLACEHOLDER,
  PASSWORD_LOGIN_MAX_ATTEMPTS,
  PASSWORD_RESET_LABEL,
  type LoginStep,
} from "@/domain/auth";
import { consumeAuthIntent } from "@/lib/auth-intent";
import { markFreshPhoneVerifyPrompt } from "@/lib/phone-verify-prompt-storage";
import { routes } from "@/lib/routes";
import { useVirtualKeyboardOpen } from "@/lib/use-virtual-keyboard-open";

const CODE_PLACEHOLDER = "이메일 발송된 6자리 숫자";
const ERROR_DISMISS_MS = 5000;

export function LoginForm() {
  const router = useRouter();
  const {
    requestCode,
    loginByCode,
    loginByPassword,
    setupPassword,
    checkCanUsePasswordLogin,
  } = useAuth();

  const [step, setStep] = useState<LoginStep>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [passwordFailCount, setPasswordFailCount] = useState(0);
  const [passwordLocked, setPasswordLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    "request-code" | "choose-password" | "password-reset" | null
  >(null);
  const errorTimerRef = useRef<number | null>(null);
  const keyboardOpen = useVirtualKeyboardOpen();
  const [emailFocused, setEmailFocused] = useState(false);
  // Android Chrome (resizes-content) + iOS: hide while typing in the email field
  // or whenever the virtual keyboard occludes the viewport.
  const hideEmailHint =
    step === "email" && (keyboardOpen || emailFocused);

  function clearError() {
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current);
      errorTimerRef.current = null;
    }
    setError(null);
  }

  useEffect(() => {
    return () => {
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
    };
  }, []);

  function showError(message: string) {
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current);
    }
    setError(message);
    errorTimerRef.current = window.setTimeout(() => {
      setError(null);
      errorTimerRef.current = null;
    }, ERROR_DISMISS_MS);
  }

  function finishLogin() {
    // Drop any pre-login intent, except returning to a scanned owner invite.
    const intent = consumeAuthIntent();
    // Home shows the phone prompt even inside the 3-hour quiet period.
    markFreshPhoneVerifyPrompt();
    if (
      intent?.type === "path" &&
      intent.path.startsWith(routes.candidateInvite(""))
    ) {
      router.replace(intent.path);
      return;
    }
    router.replace(routes.spaceList);
  }

  async function handleRequestCodeLogin() {
    clearError();
    if (!isValidEmail(email)) {
      showError("올바른 이메일을 입력해 주세요.");
      return;
    }

    setPending(true);
    setPendingAction("request-code");
    const result = await requestCode(email);
    setPending(false);
    setPendingAction(null);

    if (!result.ok) {
      showError(result.error);
      return;
    }

    setCode("");
    setStep("code");
  }

  async function handleChoosePassword() {
    clearError();
    if (!isValidEmail(email)) {
      showError("올바른 이메일을 입력해 주세요.");
      return;
    }

    setPending(true);
    setPendingAction("choose-password");
    const status = await checkCanUsePasswordLogin(email);
    if (!status.ok) {
      setPending(false);
      setPendingAction(null);
      showError(status.error);
      return;
    }

    if (status.hasPassword) {
      setPending(false);
      setPendingAction(null);
      setPassword("");
      setPasswordFailCount(0);
      setPasswordLocked(false);
      setStep("password");
      return;
    }

    const result = await requestCode(email);
    setPending(false);
    setPendingAction(null);

    if (!result.ok) {
      showError(result.error);
      return;
    }

    setCode("");
    setPassword("");
    setStep("password-setup");
  }

  async function handleVerifyCode() {
    clearError();
    setPending(true);
    const result = await loginByCode(email, code);
    setPending(false);

    if (!result.ok) {
      showError(result.error);
      return;
    }

    finishLogin();
  }

  async function handlePasswordLogin() {
    if (passwordLocked) {
      return;
    }
    clearError();
    setPending(true);
    const result = await loginByPassword(email, password);
    setPending(false);

    if (!result.ok) {
      if (result.code === "invalid_password") {
        const nextFails = passwordFailCount + 1;
        setPasswordFailCount(nextFails);
        if (nextFails >= PASSWORD_LOGIN_MAX_ATTEMPTS) {
          setPasswordLocked(true);
          setPassword("");
        }
      }
      showError(result.error);
      return;
    }

    setPasswordFailCount(0);
    setPasswordLocked(false);
    finishLogin();
  }

  async function handlePasswordReset() {
    clearError();
    setPending(true);
    setPendingAction("password-reset");
    const result = await requestCode(email);
    setPending(false);
    setPendingAction(null);

    if (!result.ok) {
      showError(result.error);
      return;
    }

    setCode("");
    setPassword("");
    setPasswordFailCount(0);
    setPasswordLocked(false);
    setStep("password-setup");
  }

  async function handlePasswordSetup() {
    clearError();
    setPending(true);
    const result = await setupPassword(email, code, password);
    setPending(false);

    if (!result.ok) {
      showError(result.error);
      return;
    }

    finishLogin();
  }

  const emailFilled = email.trim().length > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-rsvd-surface">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-8 pb-4">
        <label className="block text-sm font-medium text-rsvd-text" htmlFor="login-email">
          이메일 로그인
        </label>
        <input
          id="login-email"
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          disabled={step !== "email" || pending}
          onChange={(event) => setEmail(event.target.value)}
          onFocus={() => {
            setEmailFocused(true);
            clearError();
          }}
          onBlur={() => setEmailFocused(false)}
          placeholder="name@example.com"
          className={`auth-input auth-input-email mt-2 w-full rounded-2xl border border-rsvd-border px-3.5 py-3 text-sm text-rsvd-text placeholder:text-rsvd-text-muted disabled:text-rsvd-text-muted ${
            emailFilled ? "bg-rsvd-tint disabled:bg-rsvd-tint" : "bg-rsvd-surface disabled:bg-rsvd-bg"
          }`}
        />

        {step === "code" ? (
          <div className="mt-5">
            <label className="block text-sm font-medium text-rsvd-text" htmlFor="login-code">
              로그인 코드
            </label>
            <input
              id="login-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              disabled={pending}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder={CODE_PLACEHOLDER}
              className="auth-input mt-2 w-full rounded-2xl border border-rsvd-border bg-rsvd-surface px-3.5 py-3 text-sm text-rsvd-text placeholder:text-rsvd-text-muted"
            />
          </div>
        ) : null}

        {step === "password" ? (
          <div className="mt-5">
            <label className="block text-sm font-medium text-rsvd-text" htmlFor="login-password">
              비밀번호
            </label>
            <div className="relative mt-2">
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                disabled={pending || passwordLocked}
                onChange={(event) => setPassword(event.target.value)}
                onFocus={clearError}
                placeholder={
                  passwordLocked
                    ? PASSWORD_LOGIN_LOCKED_PLACEHOLDER
                    : "비밀번호 입력"
                }
                className={`auth-input w-full rounded-2xl border border-rsvd-border bg-rsvd-surface py-3 text-sm text-rsvd-text placeholder:text-rsvd-text-muted disabled:bg-rsvd-bg disabled:text-rsvd-text-muted ${
                  passwordLocked ? "pl-3.5 pr-24" : "px-3.5"
                }`}
              />
              {passwordLocked ? (
                <button
                  type="button"
                  disabled={pending}
                  aria-busy={pendingAction === "password-reset"}
                  onClick={handlePasswordReset}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-xs font-medium text-rsvd-brand transition hover:text-rsvd-brand-strong disabled:text-rsvd-disabled-text"
                >
                  {PASSWORD_RESET_LABEL}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {step === "password-setup" ? (
          <div className="mt-5 space-y-4">
            <div>
              <label className="block text-sm font-medium text-rsvd-text" htmlFor="setup-code">
                로그인 코드
              </label>
              <input
                id="setup-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                disabled={pending}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="최초 설정 시 이메일 발송된 6자리 숫자 입력"
                className="auth-input mt-2 w-full rounded-2xl border border-rsvd-border bg-rsvd-surface px-3.5 py-3 text-sm text-rsvd-text placeholder:text-rsvd-text-muted"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-rsvd-text" htmlFor="setup-password">
                새 비밀번호
              </label>
              <input
                id="setup-password"
                type="password"
                autoComplete="new-password"
                value={password}
                disabled={pending}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="6자 이상"
                className="auth-input mt-2 w-full rounded-2xl border border-rsvd-border bg-rsvd-surface px-3.5 py-3 text-sm text-rsvd-text placeholder:text-rsvd-text-muted"
              />
            </div>
          </div>
        ) : null}

      </div>

      <div className="shrink-0 bg-rsvd-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex flex-col gap-3">
          {error ? (
            <p className="text-sm text-rsvd-danger" role="alert">
              {error}
            </p>
          ) : null}
          {step === "email" ? (
            <>
              {!hideEmailHint ? (
                <p className="text-sm text-rsvd-text-muted">
                  이메일 입력 후, 아래 중 한 가지를 선택하세요.
                </p>
              ) : null}
              <button
                type="button"
                disabled={pending}
                aria-busy={pendingAction === "request-code"}
                onClick={handleRequestCodeLogin}
                className="inline-flex h-11 w-full items-center justify-center rounded-full bg-rsvd-brand px-3 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text disabled:hover:bg-rsvd-disabled-bg"
              >
                {pendingAction === "request-code" ? (
                  <ButtonSpinner tone="on-brand" />
                ) : (
                  LOGIN_CODE_REQUEST_LABEL
                )}
              </button>
              <button
                type="button"
                disabled={pending}
                aria-busy={pendingAction === "choose-password"}
                onClick={handleChoosePassword}
                className="inline-flex h-11 w-full items-center justify-center rounded-full border border-rsvd-brand bg-rsvd-surface px-3 text-sm font-medium text-rsvd-brand transition hover:bg-rsvd-tint disabled:border-rsvd-disabled-bg disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text disabled:hover:bg-rsvd-disabled-bg"
              >
                {pendingAction === "choose-password" ? (
                  <ButtonSpinner tone="brand" />
                ) : (
                  LOGIN_PASSWORD_CHOICE_LABEL
                )}
              </button>
            </>
          ) : null}

          {step === "code" ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setStep("email");
                  setCode("");
                  clearError();
                }}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface px-3 text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg"
              >
                {LOGIN_EMAIL_REENTER_LABEL}
              </button>
              <button
                type="button"
                disabled={pending || code.length !== 6}
                onClick={handleVerifyCode}
                className="inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand px-3 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text disabled:hover:bg-rsvd-disabled-bg"
              >
                {LOGIN_CODE_CONFIRM_LABEL}
              </button>
            </div>
          ) : null}

          {step === "password" ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setStep("email");
                  setPassword("");
                  setPasswordFailCount(0);
                  setPasswordLocked(false);
                  clearError();
                }}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface px-3 text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg"
              >
                {LOGIN_EMAIL_REENTER_LABEL}
              </button>
              <button
                type="button"
                disabled={pending || passwordLocked || !password}
                onClick={handlePasswordLogin}
                className="inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand px-3 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text disabled:hover:bg-rsvd-disabled-bg"
              >
                {LOGIN_CODE_CONFIRM_LABEL}
              </button>
            </div>
          ) : null}

          {step === "password-setup" ? (
            <>
              <button
                type="button"
                disabled={pending || code.length !== 6 || !password}
                onClick={handlePasswordSetup}
                className="inline-flex h-11 items-center justify-center rounded-full bg-rsvd-brand px-3 text-sm font-medium text-rsvd-on-brand transition hover:bg-rsvd-brand-strong disabled:bg-rsvd-disabled-bg disabled:text-rsvd-disabled-text disabled:hover:bg-rsvd-disabled-bg"
              >
                비밀번호 설정 후 로그인
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setPassword("");
                  clearError();
                }}
                className="inline-flex h-11 items-center justify-center rounded-full border border-rsvd-border bg-rsvd-surface px-3 text-sm font-medium text-rsvd-text transition hover:bg-rsvd-bg"
              >
                이메일 다시 입력
              </button>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

