import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, Upload, X } from "lucide-react";
import { AVATAR_PRESETS, useApp } from "../context/AppContext";
import { TIMEZONE_OPTIONS, type TimeFormatMode } from "../lib/localization";
import type { CurrencyCode, PrimaryInvestorStyle } from "../types/market";

const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2MB

const PRIMARY_STYLES: PrimaryInvestorStyle[] = [
  "Long-Term Investor",
  "Swing Trader",
  "Intraday",
];

const CURRENCY_OPTIONS: Array<{ code: CurrencyCode; label: string }> = [
  { code: "USD", label: "USD ($)" },
  { code: "INR", label: "INR (₹)" },
  { code: "EUR", label: "EUR (€)" },
];

function makeInitialsAvatarSvg(initials: string, bg: string): string {
  const safe = initials.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "QP";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" fill="${bg}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Plus Jakarta Sans, sans-serif" font-size="46" font-weight="700">${safe}</text></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

export const EditProfileModal: React.FC = () => {
  const {
    profile,
    updateProfile,
    currency,
    setCurrency,
    timezone,
    setTimezone,
    timeFormat,
    setTimeFormat,
    detectedTimezone,
    editProfileOpen,
    setEditProfileOpen,
    showToast,
  } = useApp();

  const [name, setName] = useState(profile.name);
  const [handle, setHandle] = useState(profile.handle);
  const [bio, setBio] = useState(profile.bio);
  const [primaryStyle, setPrimaryStyle] = useState<PrimaryInvestorStyle>(
    profile.primaryInvestorStyle
  );
  const [preferredCurrency, setPreferredCurrency] = useState<CurrencyCode>(currency);
  const [preferredTimezone, setPreferredTimezone] = useState<string>(timezone);
  const [preferredTimeFormat, setPreferredTimeFormat] = useState<TimeFormatMode>(timeFormat);
  const [avatarPreview, setAvatarPreview] = useState<string>(profile.avatar);
  const [avatarScale, setAvatarScale] = useState<number>(1);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editProfileOpen) {
      setName(profile.name);
      setHandle(profile.handle);
      setBio(profile.bio);
      setPrimaryStyle(profile.primaryInvestorStyle);
      setPreferredCurrency(currency);
      setPreferredTimezone(timezone);
      setPreferredTimeFormat(timeFormat);
      setAvatarPreview(profile.avatar);
      setAvatarScale(1);
      setUploadError(null);
    }
  }, [editProfileOpen, profile, currency, timezone, timeFormat]);

  if (!editProfileOpen) return null;

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2);

  const geometricPresets = [
    { id: "geo-emerald", label: "Emerald Monogram", src: makeInitialsAvatarSvg(initials || "QP", "#059669") },
    { id: "geo-blue", label: "Cobalt Monogram", src: makeInitialsAvatarSvg(initials || "QP", "#2563EB") },
    { id: "geo-slate", label: "Obsidian Monogram", src: makeInitialsAvatarSvg(initials || "QP", "#334155") },
  ];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setUploadError("Please upload a PNG, JPG, WEBP, or GIF image.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError("Image must be under 2 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        // Resize cleanly to 256x256 square canvas so localStorage persistence is crisp and lightweight
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const size = 256;
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            const minSide = Math.min(img.width, img.height);
            const sx = (img.width - minSide) / 2;
            const sy = (img.height - minSide) / 2;
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
            setAvatarPreview(canvas.toDataURL("image/jpeg", 0.88));
          } else {
            setAvatarPreview(reader.result as string);
          }
        };
        img.onerror = () => setUploadError("Could not process selected image.");
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCopyUid = () => {
    navigator.clipboard?.writeText(profile.uid).catch(() => {});
    setCopiedUid(true);
    showToast(`Copied Unique ID ${profile.uid}`);
    setTimeout(() => setCopiedUid(false), 1800);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim() || profile.name;
    const rawHandle = handle.trim() || profile.handle;
    const cleanHandle = rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`;

    const mergedStyles = [
      primaryStyle,
      ...profile.investorStyles.filter((s) => !PRIMARY_STYLES.includes(s as PrimaryInvestorStyle)),
    ];

    updateProfile({
      name: cleanName,
      handle: cleanHandle,
      bio: bio.trim(),
      avatar: avatarPreview,
      primaryInvestorStyle: primaryStyle,
      investorStyles: mergedStyles,
    });
    setCurrency(preferredCurrency);
    setTimezone(preferredTimezone);
    setTimeFormat(preferredTimeFormat);
    setEditProfileOpen(false);
    showToast("Profile & regional preferences saved");
  };

  return (
    <div
      className="qp-backdrop-enter fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-profile-title"
      onClick={() => setEditProfileOpen(false)}
    >
      <div
        className="qp-responsive-modal w-full max-w-xl rounded-t-2xl md:rounded-xl border-t md:border qp-border-strong qp-surface shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col pb-safe md:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Bottom-Sheet Handle */}
        <div className="md:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
          <span className="h-1 w-10 rounded-full bg-[var(--qp-border-strong)]" />
        </div>

        <div className="px-5 py-4 border-b qp-border flex items-center justify-between">
          <div>
            <h2 id="edit-profile-title" className="font-display font-bold text-base qp-text">
              Edit Investor Profile
            </h2>
            <div className="flex items-center gap-2 text-xs qp-text-muted mt-0.5">
              <span>Permanent Unique ID:</span>
              <span className="font-mono font-semibold qp-text">{profile.uid}</span>
              <button
                type="button"
                onClick={handleCopyUid}
                className="inline-flex items-center gap-1 qp-bull hover:underline"
              >
                {copiedUid ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedUid ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEditProfileOpen(false)}
            className="qp-tactile h-10 w-10 md:h-8 md:w-8 rounded-md flex items-center justify-center qp-text-muted hover:qp-text hover:bg-[var(--qp-surface-hover)]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-5 overflow-y-auto">
          {/* Avatar Upload + Framing + Presets */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 pb-5 border-b qp-border">
            <div className="flex flex-col items-center gap-2 shrink-0">
              <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-[var(--qp-accent)] qp-surface-2 flex items-center justify-center">
                <img
                  src={avatarPreview}
                  alt="Profile preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform"
                  style={{ transform: `scale(${avatarScale})` }}
                />
              </div>
              <input
                type="range"
                min={1}
                max={1.4}
                step={0.05}
                value={avatarScale}
                onChange={(e) => setAvatarScale(Number(e.target.value))}
                className="w-24 accent-emerald-500 cursor-pointer"
                aria-label="Avatar framing zoom"
              />
            </div>

            <div className="flex-1 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 px-3 rounded-md border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-text inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5 qp-bull" />
                  Upload Picture
                </button>
                <span className="text-[11px] qp-text-muted">PNG, JPG, WEBP up to 2 MB</span>
              </div>

              {uploadError && <div className="text-xs qp-bear">{uploadError}</div>}

              <div>
                <div className="text-[11px] qp-text-muted mb-1.5">Or choose a preset avatar</div>
                <div className="flex flex-wrap items-center gap-2">
                  {[...AVATAR_PRESETS, ...geometricPresets].map((preset) => {
                    const selected = avatarPreview === preset.src;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setAvatarPreview(preset.src);
                          setAvatarScale(1);
                        }}
                        title={preset.label}
                        className={`w-10 h-10 rounded-full overflow-hidden border-2 transition-colors ${
                          selected ? "border-[var(--qp-accent)]" : "border-transparent hover:border-[var(--qp-border-strong)]"
                        }`}
                      >
                        <img
                          src={preset.src}
                          alt={preset.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Display Name & Username */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium qp-text-secondary mb-1">
                Display Name
              </label>
              <input
                type="text"
                maxLength={50}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-9 px-3 text-sm rounded-md border qp-border qp-surface-2 qp-text focus:outline-none focus:border-[var(--qp-accent)]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium qp-text-secondary mb-1">
                Username / Handle
              </label>
              <input
                type="text"
                maxLength={30}
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono rounded-md border qp-border qp-surface-2 qp-text focus:outline-none focus:border-[var(--qp-accent)]"
                required
              />
            </div>
          </div>

          {/* Bio */}
          <div>
            <label className="block text-xs font-medium qp-text-secondary mb-1">Bio</label>
            <textarea
              rows={2}
              maxLength={220}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Share your investing focus, preferred sectors, or strategy..."
              className="w-full p-3 text-xs sm:text-sm rounded-md border qp-border qp-surface-2 qp-text focus:outline-none focus:border-[var(--qp-accent)]"
            />
          </div>

          {/* Investor Style */}
          <div>
            <label className="block text-xs font-medium qp-text-secondary mb-1.5">
              Investor Style
            </label>
            <div className="grid grid-cols-3 gap-2">
              {PRIMARY_STYLES.map((st) => {
                const active = primaryStyle === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPrimaryStyle(st)}
                    className={`py-2 px-2.5 rounded-md border text-xs font-medium transition-colors ${
                      active
                        ? "border-[var(--qp-accent)] qp-surface-2 qp-text font-semibold"
                        : "qp-border qp-text-muted hover:qp-text"
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Preferred Currency */}
          <div>
            <label className="block text-xs font-medium qp-text-secondary mb-1.5">
              Preferred Display Currency
            </label>
            <div className="grid grid-cols-3 gap-2">
              {CURRENCY_OPTIONS.map((c) => {
                const active = preferredCurrency === c.code;
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setPreferredCurrency(c.code)}
                    className={`py-2 px-2.5 rounded-md border text-xs font-mono font-medium transition-colors ${
                      active
                        ? "border-[var(--qp-accent)] qp-surface-2 qp-text font-semibold"
                        : "qp-border qp-text-muted hover:qp-text"
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Regional Timezone & Clock Format Override */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium qp-text-secondary mb-1">
                Display Timezone
              </label>
              <select
                value={preferredTimezone}
                onChange={(e) => setPreferredTimezone(e.target.value)}
                className="w-full h-9 px-2.5 text-xs rounded-md border qp-border qp-surface-2 qp-text"
              >
                {!TIMEZONE_OPTIONS.some((t) => t.id === detectedTimezone) && (
                  <option value={detectedTimezone}>Auto-Detected ({detectedTimezone})</option>
                )}
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz.id} value={tz.id}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium qp-text-secondary mb-1">
                Clock Format
              </label>
              <div className="grid grid-cols-2 gap-1 p-0.5 h-9 rounded-md border qp-border qp-surface-2">
                {(["12h", "24h"] as TimeFormatMode[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setPreferredTimeFormat(fmt)}
                    className={`rounded text-xs font-mono font-medium ${
                      preferredTimeFormat === fmt
                        ? "qp-surface qp-text border qp-border"
                        : "qp-text-muted hover:qp-text"
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t qp-border flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setEditProfileOpen(false)}
              className="qp-tactile min-h-[44px] sm:min-h-[36px] h-11 sm:h-9 px-4 rounded-md text-xs font-medium qp-text-muted hover:qp-text"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="qp-tactile min-h-[44px] sm:min-h-[36px] h-11 sm:h-9 px-5 rounded-md text-xs font-semibold"
              style={{ backgroundColor: "var(--qp-accent)", color: "var(--qp-accent-contrast)" }}
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
