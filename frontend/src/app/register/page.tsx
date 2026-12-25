"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { Alert, Button, Card } from "@/components/ui";
import { Input, PasswordInput } from "@/components/form";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [university, setUniversity] = useState("");
  const [className, setClassName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmError(null);

    if (password !== confirmPassword) {
      setConfirmError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await register({
        full_name: fullName,
        username,
        email,
        university,
        class_name: className,
        password,
      });
      router.push("/dashboard");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Unable to reach the server. Please verify the backend is running.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-xl flex-col justify-center px-4 py-12 sm:px-6">
      <Card padding="lg">
        <div className="mb-6">
          <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand-fg">
            <UserPlus className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="type-page-title">Create Participant Account</h1>
          <p className="mt-1 type-body">
            Register with your university details to join individual coding competitions.
          </p>
        </div>

        {error && (
          <Alert variant="danger" className="mb-5">
            {error}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            id="fullName"
            name="full_name"
            type="text"
            label="Full name"
            autoComplete="name"
            required
            minLength={2}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Amina Benali"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="username"
              name="username"
              type="text"
              label="Username"
              autoComplete="username"
              required
              minLength={3}
              maxLength={32}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="amina_cs"
              className="font-mono"
            />
            <Input
              id="email"
              name="email"
              type="email"
              label="University email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="amina@univ.edu"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="university"
              name="university"
              type="text"
              label="University"
              autoComplete="organization"
              required
              minLength={2}
              value={university}
              onChange={(e) => setUniversity(e.target.value)}
              placeholder="Faculty of Sciences"
            />
            <Input
              id="className"
              name="class_name"
              type="text"
              label="Class / Cohort"
              required
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="L2 Computer Science"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <PasswordInput
              id="password"
              name="password"
              label="Password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setConfirmError(null);
              }}
              placeholder="Minimum 8 characters"
              requirements={[
                { label: "At least 8 characters", met: password.length >= 8 },
                { label: "Passwords match", met: confirmPassword.length > 0 && password === confirmPassword },
              ]}
            />
            <PasswordInput
              id="confirmPassword"
              name="confirm_password"
              label="Confirm password"
              autoComplete="new-password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setConfirmError(null);
              }}
              placeholder="Repeat password"
              error={confirmError}
            />
          </div>

          <Button type="submit" size="lg" fullWidth loading={submitting} className="mt-2">
            {submitting ? "Creating account..." : "Create Account"}
          </Button>
        </form>

        <p className="mt-6 text-center type-body">
          Already registered?{" "}
          <Link
            href="/login"
            className="rounded-sm font-semibold text-brand-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
}
