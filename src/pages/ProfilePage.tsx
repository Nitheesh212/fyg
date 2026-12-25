import { motion } from 'framer-motion';
import { ArrowUpRight, BarChart3, Camera, Check, Loader2, LogOut } from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';

export function ProfilePage() {
  const navigate = useNavigate();
  const {
    user,
    profile,
    isLoading,
    isConfigured,
    updateProfile,
    uploadAvatar,
    signOut,
  } = useAuth();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!supabase || !user) {
      setIsAdmin(false);
      return;
    }
    let cancelled = false;
    void Promise.resolve(supabase.rpc('is_admin'))
      .then(({ data, error: rpcError }) => {
        if (!cancelled && !rpcError) {
          setIsAdmin(Boolean(data));
        }
      })
      .catch(() => {
        if (!cancelled) setIsAdmin(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (profile) {
      setUsername(profile.username);
      setDisplayName(profile.display_name);
      setBio(profile.bio);
      setAvatarUrl(profile.avatar_url);
    }
  }, [profile]);

  if (!isLoading && !user) {
    return (
      <main className="flex min-h-[82vh] items-center justify-center px-6 pt-24 pb-20">
        <div className="max-w-md border border-[#eae8e3]/[0.09] bg-[#0b0b0e] p-10 text-center">
          <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
            Profile
          </p>
          <h1 className="mt-3 font-serif text-[34px] leading-tight text-[#eae8e3]">
            Sign in to view your profile
          </h1>
          <p className="mt-3 text-[13px] leading-relaxed text-[#8e8d8a]">
            {isConfigured
              ? 'Manage your username, display name, avatar, and bio from a private member profile.'
              : 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local to enable member accounts.'}
          </p>
          <div className="mt-7 flex items-center justify-center gap-3">
            <Link
              to="/auth"
              className="rounded-full bg-[#eae8e3] px-5 py-2.5 text-[12px] font-medium text-[#080809] transition-colors hover:bg-white"
            >
              Sign in
            </Link>
            <Link
              to="/collections"
              className="rounded-full border border-[#eae8e3]/[0.16] px-5 py-2.5 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.35]"
            >
              Browse as guest
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const handleAvatarFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const { url, error: uploadErr } = await uploadAvatar(file);
      if (uploadErr) {
        setError(uploadErr);
      } else if (url) {
        setAvatarUrl(url);
        const saveRes = await updateProfile({
          username: username || profile?.username || 'player',
          display_name: displayName,
          bio,
          avatar_url: url,
        });
        if (saveRes.error) setError(saveRes.error);
        else {
          setSavedNotice(true);
          window.setTimeout(() => setSavedNotice(false), 2600);
        }
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);
    setSaving(true);
    try {
      const res = await updateProfile({
        username,
        display_name: displayName,
        bio,
        avatar_url: avatarUrl,
      });
      if (res.error) setError(res.error);
      else {
        setSavedNotice(true);
        window.setTimeout(() => setSavedNotice(false), 2800);
      }
    } finally {
      setSaving(false);
    }
  };

  const initialLetter = (displayName || username || user?.email || 'F')
    .charAt(0)
    .toUpperCase();

  return (
    <main className="min-h-screen px-6 pt-24 pb-28 md:px-10">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-2xl"
      >
        {/* Header */}
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#eae8e3]/[0.08] pb-8">
          <div>
            <p className="font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
              Member Profile
            </p>
            <h1 className="mt-2 font-serif text-[clamp(2.4rem,4.5vw,3.5rem)] leading-[0.98] tracking-[-0.025em] text-[#eae8e3]">
              {displayName || username || 'Your profile'}
            </h1>
            <p className="mt-2 font-mono text-[11px] text-[#787672]">
              {user?.email}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-2 rounded-full border border-[#eae8e3]/[0.2] bg-[#eae8e3]/[0.06] px-4 py-2 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.4]"
              >
                <BarChart3 className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>Analytics</span>
              </Link>
            )}

            <button
              type="button"
              onClick={async () => {
                await signOut();
                navigate('/');
              }}
              className="inline-flex items-center gap-2 rounded-full border border-[#eae8e3]/[0.14] px-4 py-2 text-[12px] text-[#8e8d8a] transition-colors hover:border-[#eae8e3]/[0.35] hover:text-[#eae8e3]"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>Sign out</span>
            </button>
          </div>
        </header>

        {/* Avatar & Editor Form */}
        <form onSubmit={handleSave} className="mt-10 space-y-7">
          <div className="flex flex-wrap items-center gap-6">
            <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-full border border-[#eae8e3]/[0.16] bg-[#141418]">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName || username}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center font-serif text-[34px] text-[#eae8e3]/80">
                  {initialLetter}
                </div>
              )}
            </div>

            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarFile}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-full border border-[#eae8e3]/[0.16] px-4 py-2 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.38] disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Camera className="h-3.5 w-3.5" strokeWidth={1.6} />
                )}
                <span>{uploading ? 'Uploading…' : 'Change avatar'}</span>
              </button>
              <p className="mt-2 text-[11.5px] text-[#787672]">
                PNG, JPG, or WebP up to 2 MB.
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="border border-rose-400/25 bg-rose-950/30 px-4 py-3 text-[12.5px] text-rose-200"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="profile-username"
                className="block font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase"
              >
                Unique Username
              </label>
              <input
                id="profile-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-2 w-full border border-[#eae8e3]/[0.12] bg-[#0c0c0f] px-3.5 py-2.5 text-[14px] text-[#eae8e3] focus:border-[#eae8e3]/[0.38] focus:outline-none"
              />
              <p className="mt-1.5 text-[11px] text-[#6c6b68]">
                3–24 chars: lowercase letters, numbers, underscores.
              </p>
            </div>

            <div>
              <label
                htmlFor="profile-display-name"
                className="block font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase"
              >
                Display Name
              </label>
              <input
                id="profile-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-2 w-full border border-[#eae8e3]/[0.12] bg-[#0c0c0f] px-3.5 py-2.5 text-[14px] text-[#eae8e3] focus:border-[#eae8e3]/[0.38] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <label
                htmlFor="profile-bio"
                className="block font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase"
              >
                Short Bio
              </label>
              <span className="font-mono text-[10px] tabular-nums text-[#6c6b68]">
                {bio.length}/280
              </span>
            </div>
            <textarea
              id="profile-bio"
              rows={3}
              maxLength={280}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="A few words about the games that stay with you…"
              className="mt-2 w-full resize-none border border-[#eae8e3]/[0.12] bg-[#0c0c0f] px-3.5 py-2.5 text-[14px] text-[#eae8e3] placeholder:text-[#565553] focus:border-[#eae8e3]/[0.38] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 border-t border-[#eae8e3]/[0.08] pt-6">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-full bg-[#eae8e3] px-6 py-2.5 text-[12.5px] font-medium text-[#080809] transition-colors hover:bg-white disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save profile</span>
            </button>

            <Link
              to="/collections"
              className="group inline-flex items-center gap-2 rounded-full border border-[#eae8e3]/[0.16] px-5 py-2.5 text-[12.5px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.38]"
            >
              <span>Go to Collections</span>
              <ArrowUpRight
                className="h-3.5 w-3.5 text-[#8e8d8a] transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#eae8e3]"
                strokeWidth={1.6}
              />
            </Link>

            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#eae8e3]/85">
                <Check className="h-3.5 w-3.5" strokeWidth={2} />
                Saved
              </span>
            )}
          </div>
        </form>
      </motion.div>
    </main>
  );
}
