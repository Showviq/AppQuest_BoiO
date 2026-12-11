"use client";

// Edit profile (D-028): picture (cropped and resized on the device), display name, bio.
// Signed out there is nothing to edit: the demo profile stays as it is.

import { Camera, Trash2, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { type CropResult, ImageCropper, pickImage } from "@/components/image-cropper";
import { type MeUser, setMe, useMe } from "@/components/me-store";
import { useToast } from "@/components/toast";
import { Avatar, BackButton, Button, Counter, EmptyState, Field, PageTitle, Skeleton, buttonClass, field, textareaField } from "@/components/ui";
import { BIO_MAX, DISPLAY_NAME, countChars } from "@/lib/limits";

export default function EditProfile() {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const me = useMe();
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Fill the form once the user has loaded.
  useEffect(() => {
    if (!me || loaded) return;
    setName(me.name ?? "");
    setBio(me.bio ?? "");
    setLoaded(true);
  }, [me, loaded]);

  if (me === undefined)
    return (
      <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="flex flex-col gap-4 pt-14">
        <Skeleton className="mx-auto size-24 rounded-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );

  if (me === null)
    return (
      <>
        <BackButton />
        <PageTitle>{t("Edit profile", "প্রোফাইল সম্পাদনা")}</PageTitle>
        <EmptyState
          icon={UserRound}
          title={t("Sign in to edit your profile", "প্রোফাইল সম্পাদনা করতে সাইন ইন করুন")}
          action={
            <Link href="/login" className={buttonClass("primary")}>
              {t("Sign in", "সাইন ইন")}
            </Link>
          }
        />
      </>
    );

  const nameLen = countChars(name.trim());
  const nameOk = nameLen >= DISPLAY_NAME.min && nameLen <= DISPLAY_NAME.max;
  const bioOk = countChars(bio.trim()) <= BIO_MAX;
  const changed = name.trim() !== (me.name ?? "") || bio.trim() !== (me.bio ?? "");

  const apply = (d: { user?: MeUser }) => {
    if (d.user) setMe(d.user);
  };

  const upload = async ({ blob, type }: CropResult) => {
    setUploading(true);
    try {
      const res = await fetch("/api/profile/avatar", { method: "POST", headers: { "Content-Type": type }, body: blob });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.code);
      apply(d);
      setFile(null);
      toast(t("Picture updated", "ছবি বদলানো হয়েছে"), "success");
    } catch (e) {
      toast(
        (e as Error).message === "size"
          ? t("That picture is too large. Try zooming out less.", "ছবিটি অনেক বড়। আবার চেষ্টা করুন।")
          : t("Picture not saved. Please try again.", "ছবি সংরক্ষণ হয়নি। আবার চেষ্টা করুন।"),
        "error",
      );
    } finally {
      setUploading(false);
    }
  };

  const remove = async () => {
    setRemoving(true);
    try {
      const res = await fetch("/api/profile/avatar", { method: "DELETE" });
      if (!res.ok) throw new Error();
      apply(await res.json());
      toast(t("Picture removed", "ছবি সরানো হয়েছে"), "success");
    } catch {
      toast(t("Something went wrong. Please try again.", "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।"), "error");
    } finally {
      setRemoving(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameOk || !bioOk || saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), bio: bio.trim() }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          d.code === "name"
            ? t("Name: 2–40 characters.", "নাম: ২–৪০ অক্ষর।")
            : d.code === "bio"
              ? t("Bio is too long.", "পরিচিতি অনেক লম্বা।")
              : t("Something went wrong. Please try again.", "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।"),
        );
        return;
      }
      apply(d);
      toast(t("Profile saved", "প্রোফাইল সংরক্ষিত"), "success");
      router.push("/profile");
    } catch {
      setError(t("Couldn’t reach Boi-O. Please try again.", "বই-ও-তে পৌঁছানো যায়নি। আবার চেষ্টা করুন।"));
    } finally {
      setSaving(false);
    }
  };

  const shownName = name.trim() || me.name || t("Reader", "পাঠক");

  return (
    <>
      <BackButton href="/profile" />
      <PageTitle>{t("Edit profile", "প্রোফাইল সম্পাদনা")}</PageTitle>

      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={async () => {
            const f = await pickImage();
            if (f) setFile(f);
          }}
          aria-label={t("Change picture", "ছবি বদলান")}
          className="group relative rounded-full"
        >
          <Avatar name={shownName} src={me.avatar} size="lg" />
          <span className="absolute -bottom-1 -right-1 grid size-9 place-items-center rounded-full border-2 border-bg bg-forest text-on-forest shadow-sm transition group-hover:brightness-110">
            <Camera size={16} aria-hidden />
          </span>
        </button>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              const f = await pickImage();
              if (f) setFile(f);
            }}
          >
            {me.avatar ? t("Change picture", "ছবি বদলান") : t("Add picture", "ছবি যোগ করুন")}
          </Button>
          {me.avatar && (
            <Button variant="ghost" size="sm" className="text-danger hover:bg-danger-soft" onClick={remove} loading={removing}>
              {!removing && <Trash2 size={15} aria-hidden />} {t("Remove", "সরান")}
            </Button>
          )}
        </div>
      </div>

      <form onSubmit={save} className="mt-6 flex flex-col gap-5">
        <Field
          label={t("Name", "নাম")}
          aside={<Counter value={name.trim()} max={DISPLAY_NAME.max} />}
          error={name && !nameOk ? t("2–40 characters", "২–৪০ অক্ষর") : undefined}
        >
          {(a) => <input {...a} className={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />}
        </Field>
        <Field label={t("Bio", "পরিচিতি")} aside={<Counter value={bio.trim()} max={BIO_MAX} />}>
          {(a) => (
            <textarea
              {...a}
              className={textareaField}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={t("A line about you and what you read", "আপনার আর আপনার পড়া নিয়ে এক লাইন")}
              rows={4}
            />
          )}
        </Field>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" disabled={!nameOk || !bioOk || !changed} loading={saving}>
          {t("Save", "সংরক্ষণ")}
        </Button>
      </form>

      <ImageCropper file={file} onCancel={() => !uploading && setFile(null)} onDone={upload} busy={uploading} title={t("Profile picture", "প্রোফাইল ছবি")} />
    </>
  );
}
