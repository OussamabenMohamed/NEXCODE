"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, User as UserIcon } from "lucide-react";
import { Alert, Badge, Button, Card, LoadingState, PageHeader } from "@/components/ui";
import { Input } from "@/components/form";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

const labelClass = "type-label";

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
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <LoadingState message="Loading profile..." />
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
      <PageHeader
        title="Your Profile"
        description="Manage your participant information shown to competition organizers."
        actions={
          <Badge variant="brand">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {user.role}
          </Badge>
        }
      />

      <div className="grid gap-6">
        <Card>
          <div className="flex flex-wrap items-center gap-4 border-b border-line pb-5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand-fg">
              <UserIcon className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="type-section-title">{user.full_name}</p>
              <p className="font-mono text-sm text-ink-muted">
                @{user.username} · {user.email}
              </p>
            </div>
          </div>

          <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className={labelClass}>Account Status</dt>
              <dd
                className={`mt-1 font-semibold ${
                  user.is_active ? "text-success-fg" : "text-danger-fg"
                }`}
              >
                {user.is_active ? "Active" : "Deactivated"}
              </dd>
            </div>
            <div>
              <dt className={labelClass}>Member Since</dt>
              <dd className="mt-1 font-medium text-ink">
                {new Date(user.created_at).toLocaleDateString()}
              </dd>
            </div>
          </dl>
        </Card>

        <Card>
          <h2 className="mb-4 type-section-title">Edit Details</h2>

          {statusMessage && (
            <Alert variant="success" className="mb-4">
              {statusMessage}
            </Alert>
          )}

          {error && (
            <Alert variant="danger" className="mb-4">
              {error}
            </Alert>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <Input
              id="profileFullName"
              name="full_name"
              type="text"
              label="Full name"
              autoComplete="name"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                id="profileUniversity"
                name="university"
                type="text"
                label="University"
                autoComplete="organization"
                required
                minLength={2}
                value={university}
                onChange={(e) => setUniversity(e.target.value)}
              />
              <Input
                id="profileClass"
                name="class_name"
                type="text"
                label="Class / Cohort"
                required
                value={className}
                onChange={(e) => setClassName(e.target.value)}
              />
            </div>

            <Button type="submit" loading={saving}>
              {saving ? "Saving..." : "Save Changes"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
