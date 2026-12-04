"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ShieldCheck, User as UserIcon } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export default function ProfilePage() {
  const router = useRouter();
  const { user, loading, updateProfile } = useAuth();

  const [fullName, setFullName] = useState("");
  const [university, setUniversity] = useState("");
  const [className, setClassName] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (user) {
      setFullName(user.full_name);
      setUniversity(user.university);
      setClassName(user.class_name);
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <Card>
          <p className="text-sm text-slate-500 dark:text-slate-400">Loading profile...</p>
        </Card>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    setError(null);
    try {
      await updateProfile({
        full_name: fullName,
        university,
        class_name: className,
      });
      setStatusMessage("Profile updated successfully.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Your Profile</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Manage your participant information shown to competition organizers.
          </p>
        </div>
        <Badge variant="brand">
          <ShieldCheck className="h-3.5 w-3.5" />
          {user.role}
        </Badge>
      </div>

      <div className="grid gap-6">
        <Card>
          <div className="flex flex-wrap items-center gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
              <UserIcon className="h-6 w-6" />
            </div>
            <div>
              <p className="text-lg font-bold text-slate-900 dark:text-white">{user.full_name}</p>
              <p className="font-mono text-sm text-slate-500 dark:text-slate-400">
                @{user.username} · {user.email}
              </p>
            </div>
          </div>

          <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Account Status
              </dt>
              <dd className="mt-1 font-semibold text-emerald-600 dark:text-emerald-400">
                {user.is_active ? "Active" : "Deactivated"}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Member Since
              </dt>
              <dd className="mt-1 font-medium text-slate-800 dark:text-slate-200">
                {new Date(user.created_at).toLocaleDateString()}
              </dd>
            </div>
          </dl>
        </Card>

        <Card>
          <h2 className="mb-4 text-lg font-bold text-slate-900 dark:text-white">Edit Details</h2>

          {statusMessage && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label htmlFor="profileFullName" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Full name
              </label>
              <input
                id="profileFullName"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="profileUniversity" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                  University
                </label>
                <input
                  id="profileUniversity"
                  type="text"
                  required
                  minLength={2}
                  value={university}
                  onChange={(e) => setUniversity(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="profileClass" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                  Class / Cohort
                </label>
                <input
                  id="profileClass"
                  type="text"
                  required
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </form>
        </Card>
      </div>
    </div>
  );
}
