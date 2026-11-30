"use client";

import React, { useState } from "react";
import { X, AlertCircle, CheckCircle2 } from "lucide-react";
import { useAuthStore } from "@/store/useAuthStore";
import { useCircuitStore } from "@/store/useCircuitStore";
import { getTranslation } from "@/i18n/translations";
import { Modal, Alert, Button, Input, Label, Separator } from "@/components/ui";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  customMessage?: string;
  onSuccess?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  customMessage,
  onSuccess,
}) => {
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);

  const { theme, locale } = useCircuitStore();
  const {
    signInWithEmail,
    signUpWithEmail,
    signInWithOAuth,
    resetPasswordForEmail,
    isLoading,
    error: authError,
    clearError,
  } = useAuthStore();

  const isDark = theme === "dark";
  const t = getTranslation(locale).auth;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setResetSuccessMessage(null);
    clearError();

    if (!email || !email.includes("@")) {
      setLocalError("Please enter a valid email address.");
      return;
    }

    if (mode === "forgot") {
      const res = await resetPasswordForEmail(email);
      if (res.success) {
        setResetSuccessMessage(t.resetSent);
      }
      return;
    }

    if (!password || password.length < 6) {
      setLocalError("Password must be at least 6 characters.");
      return;
    }

    if (mode === "signin") {
      const res = await signInWithEmail(email, password);
      if (res.success) {
        onSuccess?.();
        onClose();
      }
    } else {
      const res = await signUpWithEmail(email, password);
      if (res.success) {
        onSuccess?.();
        onClose();
      }
    }
  };

  const handleOAuth = async (provider: "google" | "github") => {
    setLocalError(null);
    setResetSuccessMessage(null);
    clearError();
    const res = await signInWithOAuth(provider);
    if (res.success) {
      onSuccess?.();
      onClose();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClassName="max-w-[390px]"
      className="p-7 relative"
    >
      {/* Subtle close button */}
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onClose}
        className="absolute top-4 right-4 text-muted-foreground"
        title="Close"
        aria-label="Close"
      >
        <X className="w-4 h-4" />
      </Button>

      {/* Header */}
      <div className="text-center mb-6">
        <h2 className="text-xl font-bold tracking-tight text-foreground">
          {mode === "signin"
            ? t.welcomeBack
            : mode === "signup"
            ? t.createAccount
            : t.resetTitle}
        </h2>
        <p className="text-xs mt-1.5 text-muted-foreground">
          {mode === "signin"
            ? t.loginSubtitle
            : mode === "signup"
            ? t.createAccountSubtitle
            : t.resetSubtitle}
        </p>
      </div>

      {/* Custom Context Message (e.g. for Forking) */}
      {customMessage && (
        <Alert variant="info" icon={<CheckCircle2 className="w-4 h-4 text-muted-foreground" />} className="mb-4 py-2">
          {customMessage}
        </Alert>
      )}

      {/* Success message */}
      {resetSuccessMessage && (
        <Alert variant="success" icon={<CheckCircle2 className="w-4 h-4" />} className="mb-4 py-2">
          {resetSuccessMessage}
        </Alert>
      )}

      {/* Error message */}
      {(localError || authError) && (
        <Alert variant="error" icon={<AlertCircle className="w-4 h-4" />} className="mb-4 py-2">
          {localError || authError}
        </Alert>
      )}

        {/* Social Logins: Google & GitHub (shown on signin & signup) */}
        {mode !== "forgot" && (
          <>
            <div className="space-y-2.5">
              {/* Google Login */}
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => handleOAuth("google")}
                disabled={isLoading}
                className="w-full text-xs font-semibold gap-2.5 shadow-flat"
              >
                {/* Clean Google Vector */}
                <svg
                  className="w-4 h-4 fill-current shrink-0"
                  viewBox="0 0 24 24"
                >
                  <path d="M12.24 10.285V13.4h6.887C18.2 16.1 15.645 18 12.24 18c-3.315 0-6-2.685-6-6s2.685-6 6-6c1.47 0 2.815.535 3.86 1.415l2.42-2.42C16.89 3.48 14.7 2.6 12.24 2.6 7.055 2.6 2.85 6.805 2.85 12s4.205 9.4 9.39 9.4c5.42 0 9.02-3.81 9.02-9.18 0-.665-.07-1.3-.19-1.935H12.24z" />
                </svg>
                <span>
                  {mode === "signin" ? t.loginWithGoogle : t.signupWithGoogle}
                </span>
              </Button>

              {/* GitHub Login */}
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => handleOAuth("github")}
                disabled={isLoading}
                className="w-full text-xs font-semibold gap-2.5 shadow-flat"
              >
                <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                  <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
                </svg>
                <span>
                  {mode === "signin" ? t.loginWithGithub : t.signupWithGithub}
                </span>
              </Button>
            </div>

            {/* Divider */}
            <div className="relative flex items-center justify-center my-5">
              <Separator />
              <span className="absolute px-3 text-[11px] font-normal bg-surface text-subtle-foreground">
                {t.orDivider}
              </span>
            </div>
          </>
        )}

        {/* Email & Password Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="auth-email-input" className="text-xs font-semibold text-foreground">
              {t.emailLabel}
            </Label>
            <Input
              id="auth-email-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.emailPlaceholder}
              required
            />
          </div>

          {mode !== "forgot" && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="auth-password-input" className="text-xs font-semibold text-foreground">
                  {t.passwordLabel}
                </Label>
                {mode === "signin" && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("forgot");
                      setLocalError(null);
                      setResetSuccessMessage(null);
                    }}
                    className="text-[11px] font-medium transition-colors hover:underline text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {t.forgotPassword}
                  </button>
                )}
              </div>
              <Input
                id="auth-password-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={isLoading}
            className="w-full mt-2 text-xs font-semibold"
          >
            {isLoading
              ? "Loading..."
              : mode === "signin"
              ? t.loginBtn
              : mode === "signup"
              ? t.signupBtn
              : t.sendResetLink}
          </Button>
        </form>

        {/* Footer info */}
        <div className="mt-6 text-center text-xs text-muted-foreground">
          {mode === "signin" ? (
            <>
              {t.noAccount}{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setLocalError(null);
                  setResetSuccessMessage(null);
                }}
                className="underline underline-offset-3 font-medium transition-colors text-foreground hover:opacity-80 cursor-pointer"
              >
                {t.signUp}
              </button>
            </>
          ) : mode === "signup" ? (
            <>
              {t.haveAccount}{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setLocalError(null);
                  setResetSuccessMessage(null);
                }}
                className="underline underline-offset-3 font-medium transition-colors text-foreground hover:opacity-80 cursor-pointer"
              >
                {t.signIn}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setLocalError(null);
                setResetSuccessMessage(null);
              }}
              className="underline underline-offset-3 font-medium transition-colors text-foreground hover:opacity-80 cursor-pointer"
            >
              {t.rememberPassword || "Remember password? Login"}
            </button>
          )}
        </div>
      </Modal>
  );
};
