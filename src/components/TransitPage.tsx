import React, { useEffect, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link, useNavigate, useSearchParams, useParams, useLocation } from 'react-router-dom';
import {
  Clock,
  MapPin,
  Users,
  Maximize2,
  CheckCircle2,
  Search,
  Sparkles,
  ArrowLeft,
  Calendar,
  MessageCircle,
  ShieldCheck,
  X,
  RefreshCw,
  Building2,
  Zap,
  Phone,
  User,
  FileText,
  CreditCard,
  ExternalLink,
  AlertCircle,
  IdCard,
  LogIn,
} from 'lucide-react';
import { Navbar } from './Navbar';
import { useSEO } from '../hooks/useSEO';
import { sendPhoneOtp, verifyPhoneOtp, updateTenantProfile, type WebsiteSettings, type UserSession } from '../api';
import {
  fetchTransitRooms,
  createTransitBooking,
  createTransitDokuCheckout,
  fetchTransitBookingStatus,
  fetchTransitPaymentConfig,
  fetchPublicTransitPricingRules,
  resolveDynamicTransitPrice,
  sendTransitWhatsappOtp,
  verifyTransitWhatsappOtp,
  type TransitRoom,
  type TransitBooking,
  type TransitPricingRule,
} from '../transitApi';

interface TransitPageProps {
  settings?: WebsiteSettings | null;
  session?: UserSession | null;
  cartCount?: number;
  onLogout?: () => void;
  onLoginClick?: () => void;
  onSessionUpdate?: (updated: UserSession) => void;
}

const DURATIONS: Array<{ hours: 3 | 6 | 12 | 24; label: string; tag: string }> = [
  { hours: 3, label: '3 Jam', tag: 'Singkat' },
  { hours: 6, label: '6 Jam', tag: 'Populer' },
  { hours: 12, label: '12 Jam', tag: 'Half Day' },
  { hours: 24, label: '24 Jam', tag: 'Full Day' },
];

function formatRp(n: number | undefined | null): string {
  if (!n || isNaN(n)) return 'Rp 0';
  return `Rp ${Number(n).toLocaleString('id-ID')}`;
}

function getPriceForDuration(room: TransitRoom, hours: 3 | 6 | 12 | 24): number {
  if (hours === 3) return room.price_3h;
  if (hours === 6) return room.price_6h;
  if (hours === 12) return room.price_12h;
  return room.price_24h;
}

function computeCheckOutPreview(dateStr: string, timeStr: string, hours: number): string {
  if (!dateStr || !timeStr) return '-';
  try {
    const start = new Date(`${dateStr}T${timeStr}:00`);
    if (isNaN(start.getTime())) return '-';
    const end = new Date(start.getTime() + hours * 60 * 60 * 1000);
    const pad = (v: number) => String(v).padStart(2, '0');
    return `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())} • ${pad(end.getHours())}:${pad(end.getMinutes())}`;
  } catch {
    return '-';
  }
}

export const TransitPage: React.FC<TransitPageProps> = ({
  settings,
  session = null,
  cartCount = 0,
  onLogout,
  onLoginClick,
  onSessionUpdate,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { reference: pathReference } = useParams<{ reference?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const [rooms, setRooms] = useState<TransitRoom[]>([]);
  const [pricingRules, setPricingRules] = useState<TransitPricingRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedDuration, setSelectedDuration] = useState<3 | 6 | 12 | 24>(6);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('Semua Cabang');

  // Payment return modal state (after returning from DOKU Checkout)
  const [paymentReturnState, setPaymentReturnState] = useState<{
    open: boolean;
    loading: boolean;
    reference: string;
    cancelled: boolean;
    booking: TransitBooking | null;
    dokuMode?: string;
    error?: string | null;
  }>({
    open: false,
    loading: false,
    reference: '',
    cancelled: false,
    booking: null,
    error: null,
  });
  const [retryingDoku, setRetryingDoku] = useState(false);

  // Booking modal state
  const [bookingRoom, setBookingRoom] = useState<TransitRoom | null>(null);
  const [bookingDuration, setBookingDuration] = useState<3 | 6 | 12 | 24>(6);
  const [guestName, setGuestName] = useState(session?.name || '');
  const [guestPhone, setGuestPhone] = useState(session?.phone || '');
  const [guestEmail, setGuestEmail] = useState(session?.email || '');
  const [guestNik, setGuestNik] = useState(
    String((session?.tenant as any)?.id_card_number || '').replace(/\D/g, '').slice(0, 16)
  );
  // Inline WhatsApp OTP Authentication state
  const [waPhoneInput, setWaPhoneInput] = useState(session?.phone || '');
  const [waOtpCode, setWaOtpCode] = useState('');
  const [waOtpSent, setWaOtpSent] = useState(false);
  const [waOtpChannel, setWaOtpChannel] = useState<'openkos' | 'local'>('local');
  const [waDebugOtp, setWaDebugOtp] = useState<string | null>(null);
  const [waSendingOtp, setWaSendingOtp] = useState(false);
  const [waVerifyingOtp, setWaVerifyingOtp] = useState(false);
  const [waOtpCountdown, setWaOtpCountdown] = useState(0);
  const [waOtpError, setWaOtpError] = useState<string | null>(null);
  const [waOtpSuccess, setWaOtpSuccess] = useState<string | null>(null);
  const [checkInDate, setCheckInDate] = useState(() => {
    const d = new Date();
    const pad = (v: number) => String(v).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  const [checkInTime, setCheckInTime] = useState(() => {
    const d = new Date();
    d.setHours(d.getHours() + 1, 0, 0, 0);
    return `${String(d.getHours()).padStart(2, '0')}:00`;
  });
  const [dokuConfigured, setDokuConfigured] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'doku' | 'whatsapp' | 'cash'>('whatsapp');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    booking: TransitBooking;
    whatsapp_number: string;
  } | null>(null);

  useSEO({
    title: 'Kamar Transit 3, 6, 12 & 24 Jam | Highlanderstay',
    description:
      'Pesan kamar transit nyaman, privat, dan bersih untuk 3 jam, 6 jam, 12 jam, atau 24 jam di Jakarta. Check-in fleksibel 24/7 di Highlanderstay.',
    keywords: 'kamar transit, sewa kamar 3 jam, kamar transit 6 jam, kamar 12 jam, kamar 24 jam, highlanderstay transit',
    canonicalUrl: 'https://highlanderstay.com/transit',
    enabled: true,
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      fetchTransitRooms(false),
      fetchPublicTransitPricingRules().catch(() => [] as TransitPricingRule[]),
      fetchTransitPaymentConfig().catch(() => ({ doku_configured: false, doku_env: 'production' })),
    ])
      .then(([data, rules, payCfg]) => {
        if (active) {
          setRooms(data);
          setPricingRules(rules);
          setDokuConfigured(Boolean(payCfg?.doku_configured));
          setPaymentMethod(payCfg?.doku_configured ? 'doku' : 'whatsapp');
          setErrorMsg(null);
        }
      })
      .catch((err) => {
        if (active) setErrorMsg(err.message || 'Gagal memuat kamar transit.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const checkPaymentStatus = async (ref: string, cancelled = false) => {
    setPaymentReturnState({
      open: true,
      loading: true,
      reference: ref,
      cancelled,
      booking: null,
      error: null,
    });
    try {
      const res = await fetchTransitBookingStatus(ref);
      setPaymentReturnState({
        open: true,
        loading: false,
        reference: ref,
        cancelled,
        booking: res.booking,
        dokuMode: res.doku_mode,
        error: null,
      });
    } catch (err: any) {
      setPaymentReturnState({
        open: true,
        loading: false,
        reference: ref,
        cancelled,
        booking: null,
        error: err.message || 'Gagal memverifikasi status pembayaran.',
      });
    }
  };

  // Detect return from DOKU Checkout (both clean path /transit/payment-return/:ref and query params)
  useEffect(() => {
    if (pathReference) {
      const isCancelled = location.pathname.includes('/payment-cancel/');
      checkPaymentStatus(pathReference, isCancelled);
      navigate('/transit', { replace: true });
      return;
    }
    const isReturn = searchParams.get('payment_return') === '1';
    const ref = searchParams.get('reference');
    const cancelled = searchParams.get('cancelled') === '1';
    if (isReturn && ref) {
      checkPaymentStatus(ref, cancelled);
      setSearchParams({}, { replace: true });
    }
  }, [pathReference, location.pathname, searchParams, setSearchParams, navigate]);

  const handlePayViaDoku = async (reference: string) => {
    setRetryingDoku(true);
    setFormError(null);
    try {
      const checkout = await createTransitDokuCheckout(reference);
      if (checkout.already_paid) {
        await checkPaymentStatus(reference, false);
        return;
      }
      if (checkout.payment_url) {
        window.location.href = checkout.payment_url;
        return;
      }
      throw new Error('Link pembayaran DOKU tidak tersedia.');
    } catch (err: any) {
      setFormError(err.message || 'Gagal membuka pembayaran DOKU.');
      setPaymentReturnState((prev) => ({ ...prev, error: err.message || 'Gagal membuka DOKU.' }));
    } finally {
      setRetryingDoku(false);
    }
  };

  const locations = useMemo(() => {
    const set = new Set<string>();
    rooms.forEach((r) => {
      const label = r.branch_name || r.location;
      if (label) set.add(label);
    });
    return ['Semua Cabang', ...Array.from(set)];
  }, [rooms]);

  const filteredBranches = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        branchName: string;
        location: string;
        address: string;
        roomType: string;
        sampleRoom: TransitRoom;
        availableRoom: TransitRoom | null;
        availableCount: number;
        totalCount: number;
      }
    >();

    rooms.forEach((r) => {
      const key = r.branch_id ? `branch-${r.branch_id}` : `loc-${r.branch_name || r.location || 'umum'}`;
      const branchName = r.branch_name || r.location || 'Highlanderstay Transit';
      const isReady = Boolean(r.is_available && (!r.room_status || r.room_status === 'available'));

      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          branchName,
          location: r.location || branchName,
          address: r.address || '',
          roomType: r.room_type || 'Kamar Transit',
          sampleRoom: r,
          availableRoom: isReady ? r : null,
          availableCount: isReady ? 1 : 0,
          totalCount: 1,
        });
      } else {
        existing.totalCount += 1;
        if (isReady) {
          existing.availableCount += 1;
          if (!existing.availableRoom) existing.availableRoom = r;
        }
        if (r.is_featured && !existing.sampleRoom.is_featured) {
          existing.sampleRoom = r;
        }
      }
    });

    return Array.from(map.values()).filter((b) => {
      if (selectedLocation !== 'Semua Cabang' && b.branchName !== selectedLocation) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${b.branchName} ${b.location} ${b.address} ${b.roomType} ${b.sampleRoom.facilities.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rooms, selectedLocation, searchQuery]);

  const hasConnectedWhatsapp = Boolean(
    session?.phone && session.phone.replace(/\D/g, '').length >= 8
  );
  const isWhatsappAuthenticated = Boolean(hasConnectedWhatsapp && session?.phone_verified);

  // Countdown timer for WhatsApp OTP resend
  useEffect(() => {
    if (waOtpCountdown <= 0) return;
    const t = setInterval(() => setWaOtpCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [waOtpCountdown]);

  // Sync guest form fields whenever user session updates
  useEffect(() => {
    if (session) {
      setGuestName(session.name || '');
      setGuestPhone(session.phone || '');
      setWaPhoneInput((prev) => prev || session.phone || '');
      setGuestEmail(session.email || '');
      const existingNik = String((session.tenant as any)?.id_card_number || '').replace(/\D/g, '').slice(0, 16);
      if (existingNik) setGuestNik(existingNik);
    }
  }, [session]);

  const handleSendWaOtp = async () => {
    const cleanPhone = waPhoneInput.replace(/\D/g, '');
    if (cleanPhone.length < 9 || cleanPhone.length > 15) {
      setWaOtpError('Masukkan nomor WhatsApp yang valid (contoh: 081234567890).');
      return;
    }
    setWaOtpError(null);
    setWaOtpSuccess(null);
    setWaDebugOtp(null);
    setWaSendingOtp(true);
    try {
      // If user has an OpenKos token and phone already matches account, try OpenKos WhatsApp OTP first
      if (session?.token && session.phone && session.phone.replace(/\D/g, '') === cleanPhone) {
        try {
          const okRes = await sendPhoneOtp(
            { login: waPhoneInput.trim(), channel: 'whatsapp' },
            session.token
          );
          setWaOtpChannel('openkos');
          setWaOtpSent(true);
          setWaOtpCountdown(60);
          setWaOtpSuccess(okRes.message || 'Kode OTP telah dikirim ke WhatsApp Anda.');
          return;
        } catch {
          // Fallback to Transit WhatsApp OTP endpoint below
        }
      }

      const res = await sendTransitWhatsappOtp(waPhoneInput.trim());
      setWaOtpChannel('local');
      setWaOtpSent(true);
      setWaOtpCountdown(30);
      setWaOtpSuccess(res.message);
      if (res.debug_otp) setWaDebugOtp(res.debug_otp);
    } catch (err: any) {
      setWaOtpError(err.message || 'Gagal mengirim kode OTP WhatsApp.');
    } finally {
      setWaSendingOtp(false);
    }
  };

  const handleVerifyWaOtp = async () => {
    const cleanCode = waOtpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setWaOtpError('Masukkan 6 digit kode OTP WhatsApp.');
      return;
    }
    setWaOtpError(null);
    setWaVerifyingOtp(true);
    try {
      let verifiedPhone = waPhoneInput.trim();
      let verifiedAt = new Date().toISOString();

      if (waOtpChannel === 'openkos' && session?.token) {
        const { session: verifiedSession, response } = await verifyPhoneOtp(
          { login: waPhoneInput.trim(), code: cleanCode, channel: 'whatsapp' },
          session.token
        );
        verifiedPhone = verifiedSession.phone || verifiedPhone;
        verifiedAt = response.user?.phone_verified_at || verifiedAt;
      } else {
        const res = await verifyTransitWhatsappOtp(waPhoneInput.trim(), cleanCode);
        verifiedPhone = res.phone || verifiedPhone;
        verifiedAt = res.phone_verified_at || verifiedAt;
        // Best-effort sync phone to tenant profile if logged in with token
        if (session?.token) {
          updateTenantProfile({ phone: verifiedPhone }, session.token).catch(() => {});
        }
      }

      if (session) {
        const updatedSession: UserSession = {
          ...session,
          phone: verifiedPhone,
          phone_verified: true,
          phone_verified_at: verifiedAt,
        };
        localStorage.setItem('userSession', JSON.stringify(updatedSession));
        onSessionUpdate?.(updatedSession);
      }

      setGuestPhone(verifiedPhone);
      setWaOtpSent(false);
      setWaOtpCode('');
      setWaDebugOtp(null);
      setWaOtpSuccess('Nomor WhatsApp berhasil terautentikasi!');
    } catch (err: any) {
      setWaOtpError(err.message || 'Kode OTP salah atau kadaluarsa.');
    } finally {
      setWaVerifyingOtp(false);
    }
  };

  const openBookingModal = (room: TransitRoom, dur: 3 | 6 | 12 | 24) => {
    setBookingRoom(room);
    setBookingDuration(dur);
    setCreatedResult(null);
    setFormError(null);
    setWaOtpError(null);
    setWaOtpSuccess(null);
    if (session) {
      setGuestName(session.name || '');
      setGuestPhone(session.phone || '');
      setWaPhoneInput(session.phone || '');
      setGuestEmail(session.email || '');
      const existingNik = String((session.tenant as any)?.id_card_number || '').replace(/\D/g, '').slice(0, 16);
      if (existingNik && !guestNik) setGuestNik(existingNik);
    }
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingRoom) return;
    setFormError(null);

    if (!session) {
      setFormError('Silakan login ke akun Anda terlebih dahulu untuk membuat pesanan transit.');
      return;
    }

    if (!isWhatsappAuthenticated) {
      setFormError('Nomor WhatsApp wajib disambungkan dan diverifikasi OTP terlebih dahulu.');
      return;
    }

    const cleanNik = guestNik.replace(/\D/g, '');
    if (cleanNik.length !== 16) {
      setFormError('NIK KTP wajib diisi lengkap 16 digit angka.');
      return;
    }

    if (!guestName.trim() || !guestPhone.trim()) {
      setFormError('Nama lengkap dan nomor WhatsApp wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createTransitBooking({
        room_id: bookingRoom.id,
        guest_name: guestName.trim(),
        guest_phone: guestPhone.trim(),
        guest_email: guestEmail.trim() || undefined,
        guest_id_number: cleanNik,
        duration_hours: bookingDuration,
        check_in_date: checkInDate,
        check_in_time: checkInTime,
        payment_method: paymentMethod,
        notes: notes.trim() || undefined,
      });

      if (paymentMethod === 'doku') {
        const checkout = await createTransitDokuCheckout(res.booking.reference);
        if (checkout.payment_url) {
          window.location.href = checkout.payment_url;
          return;
        }
      }

      setCreatedResult({ booking: res.booking, whatsapp_number: res.whatsapp_number });
    } catch (err: any) {
      setFormError(err.message || 'Gagal mengirim pesanan transit.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNavClick = (sec: string) => {
    if (sec === 'work' || sec === 'katalog') navigate('/katalog');
    else if (sec === 'map') navigate('/map');
    else if (sec === 'resort') navigate('/resort');
    else if (sec === 'transit') navigate('/transit');
    else if (sec === 'cart') navigate('/cart');
    else if (sec === 'portal' || sec === 'akun') navigate('/akun');
    else navigate('/');
  };

  const activeBookingPriceInfo = useMemo(() => {
    if (!bookingRoom) return { price: 0, appliedRuleName: null as string | null };
    return resolveDynamicTransitPrice(
      bookingRoom,
      bookingDuration,
      checkInDate,
      checkInTime,
      pricingRules
    );
  }, [bookingRoom, bookingDuration, checkInDate, checkInTime, pricingRules]);

  const activeBookingPrice = activeBookingPriceInfo.price;

  return (
    <div className="min-h-screen bg-bg text-text-primary pb-28">
      {/* Desktop Navbar */}
      <div className="hidden md:block">
        <Navbar
          activeSection="transit"
          onNavClick={handleNavClick}
          session={session}
          onLogout={onLogout || (() => navigate('/'))}
          onLoginClick={onLoginClick || (() => navigate('/akun'))}
          onProfileClick={() => navigate('/akun')}
          onCartClick={() => navigate('/cart')}
          cartCount={cartCount}
          settings={settings}
        />
      </div>

      {/* Mobile Top Header */}
      <div className="md:hidden sticky top-0 z-40 bg-[#07090e]/95 backdrop-blur-xl border-b border-white/10 px-3.5 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 rounded-xl bg-white/[0.06] text-white active:scale-95"
            aria-label="Kembali"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm font-black text-white flex items-center gap-1.5 truncate">
              <Clock size={15} className="text-amber-400 shrink-0" />
              <span>Kamar Transit</span>
            </h1>
            <p className="text-[10px] text-slate-400 truncate">3 Jam • 6 Jam • 12 Jam • 24 Jam</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Link
            to="/pesanan-transit"
            className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black flex items-center gap-1 shadow-md shadow-amber-500/20"
          >
            <FileText size={12} />
            <span>Pesanan Saya</span>
          </Link>
          <Link
            to="/katalog"
            className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-[11px] font-bold text-slate-200"
          >
            Bulanan
          </Link>
        </div>
      </div>

      {/* Hero Banner */}
      <section className="relative pt-6 md:pt-28 pb-8 px-4 sm:px-6 max-w-6xl mx-auto">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#121826] via-[#0d121f] to-[#1a1408] border border-amber-500/20 p-6 sm:p-10 shadow-2xl">
          <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 mb-4">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-bold uppercase tracking-wider">
                  <Zap size={12} />
                  <span>Fleksibel Check-In 24/7 • Tanpa Deposit</span>
                </div>
              </div>
              <h1 className="text-2xl sm:text-4xl lg:text-5xl font-display font-medium text-white leading-tight mb-3">
                Kamar Transit Nyaman <span className="italic text-amber-400">3, 6, 12 &amp; 24 Jam</span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-6">
                Butuh tempat istirahat singkat, ruang kerja tenang, atau transit sebelum perjalanan? Pilih durasi fleksibel dengan kamar bersih, AC dingin, dan privasi penuh.
              </p>

              {/* Interactive Duration Selector Pills */}
              <div className="flex flex-wrap items-center gap-2">
                {DURATIONS.map((d) => {
                  const isSelected = selectedDuration === d.hours;
                  return (
                    <button
                      key={d.hours}
                      type="button"
                      onClick={() => setSelectedDuration(d.hours)}
                      className={`px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer active:scale-95 ${
                        isSelected
                          ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 shadow-lg shadow-amber-500/25'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 border border-white/10'
                      }`}
                    >
                      <Clock size={14} />
                      <span>Paket {d.label}</span>
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded-full uppercase ${
                          isSelected ? 'bg-slate-950/20 text-slate-950' : 'bg-white/10 text-amber-300'
                        }`}
                      >
                        {d.tag}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Direct CTA to User Transit Dashboard */}
            <div className="flex flex-col sm:flex-row lg:flex-col gap-2 shrink-0">
              <Link
                to="/pesanan-transit"
                className="px-5 py-3.5 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/10 transition-all active:scale-95"
              >
                <FileText size={15} />
                <span>Lihat Pesanan Transit Saya →</span>
              </Link>
              <Link
                to="/akun"
                className="px-5 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/10 border border-white/10 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition-all"
              >
                <User size={14} className="text-amber-400" />
                <span>Dashboard Akun</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Search & Location Filter Bar */}
        <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 flex items-center bg-surface/90 border border-white/10 rounded-2xl px-3.5 py-2.5 focus-within:border-amber-400 transition-colors">
            <Search size={16} className="text-amber-400 mr-2.5 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kamar transit, lokasi, atau fasilitas..."
              className="w-full bg-transparent text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
            {locations.map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => setSelectedLocation(loc)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  selectedLocation === loc
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-surface/80 text-slate-300 border border-white/10 hover:bg-white/10'
                }`}
              >
                {loc}
              </button>
            ))}
          </div>
        </div>

        {/* Branch Cards Grid (1 Card per Cabang with Remaining Room Count) */}
        <div className="mt-8">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-muted">
              <RefreshCw size={28} className="text-amber-400 animate-spin" />
              <p className="text-sm">Memuat daftar cabang transit...</p>
            </div>
          ) : errorMsg ? (
            <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm text-center">
              {errorMsg}
            </div>
          ) : filteredBranches.length === 0 ? (
            <div className="py-16 text-center bg-surface/50 border border-white/10 rounded-3xl p-6">
              <Building2 size={36} className="text-amber-400/60 mx-auto mb-3" />
              <h3 className="text-base font-bold text-white mb-1">Belum Ada Cabang Transit Ditemukan</h3>
              <p className="text-xs text-muted">Coba ubah filter cabang atau kata kunci pencarian Anda.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredBranches.map((branch) => {
                const room = branch.availableRoom || branch.sampleRoom;
                const activePriceInfo = resolveDynamicTransitPrice(
                  room,
                  selectedDuration,
                  checkInDate,
                  checkInTime,
                  pricingRules
                );
                const activePrice = activePriceInfo.price;
                const isSoldOut = branch.availableCount <= 0;

                return (
                  <motion.div
                    key={branch.key}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="group bg-surface/90 border border-white/10 hover:border-amber-400/40 rounded-3xl overflow-hidden shadow-xl flex flex-col transition-all"
                  >
                    {/* Branch Photo */}
                    <div className="relative h-56 overflow-hidden bg-slate-900">
                      <img
                        src={
                          room.image ||
                          'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1000&q=80'
                        }
                        alt={branch.branchName}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#090d16] via-transparent to-black/30" />

                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[10px] font-bold text-white">
                            {branch.roomType}
                          </span>
                          {room.is_featured && (
                            <span className="px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center gap-1">
                              <Sparkles size={10} />
                              Favorit
                            </span>
                          )}
                        </div>

                        {/* Remaining Rooms Availability Badge */}
                        <span
                          className={`px-3 py-1 rounded-full backdrop-blur-md border text-[11px] font-black shadow-md ${
                            isSoldOut
                              ? 'bg-rose-500/85 border-rose-400 text-white'
                              : branch.availableCount <= 3
                              ? 'bg-amber-500/90 border-amber-300 text-slate-950'
                              : 'bg-emerald-500/90 border-emerald-300 text-slate-950'
                          }`}
                        >
                          {isSoldOut ? 'Kamar Penuh' : `Tersisa ${branch.availableCount} Kamar`}
                        </span>
                      </div>

                      <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
                        <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-200 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full">
                          <MapPin size={11} className="text-amber-400" />
                          <span className="truncate max-w-[190px]">{branch.location}</span>
                        </div>
                        <div className="text-right bg-black/75 backdrop-blur-md border border-amber-400/40 px-3 py-1.5 rounded-xl">
                          <span className="text-[9px] uppercase tracking-wider text-amber-300 font-bold block">
                            Paket {selectedDuration} Jam
                          </span>
                          <span className="text-sm font-black text-white">
                            {formatRp(activePrice)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Branch Info */}
                    <div className="p-5 flex-1 flex flex-col">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <h3 className="text-lg font-black text-white leading-snug">
                          {branch.branchName}
                        </h3>
                      </div>
                      {branch.address && (
                        <p className="text-xs text-muted line-clamp-1 mb-3">{branch.address}</p>
                      )}

                      <div className="flex items-center gap-3 text-[11px] text-slate-300 mb-3 flex-wrap">
                        <span className="flex items-center gap-1">
                          <Users size={13} className="text-amber-400" />
                          Maks {room.capacity} Tamu
                        </span>
                        <span className="flex items-center gap-1">
                          <Maximize2 size={13} className="text-amber-400" />
                          {room.size_sqm} m²
                        </span>
                        <span className="flex items-center gap-1 text-emerald-300 font-bold">
                          <Building2 size={13} className="text-emerald-400" />
                          {isSoldOut ? '0 kamar tersedia' : `${branch.availableCount} kamar siap check-in`}
                        </span>
                      </div>

                      {/* Facilities Pills */}
                      {room.facilities.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mb-4">
                          {room.facilities.slice(0, 5).map((fac, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded-lg bg-white/[0.05] border border-white/10 text-[10px] text-slate-300"
                            >
                              {fac}
                            </span>
                          ))}
                          {room.facilities.length > 5 && (
                            <span className="px-2 py-0.5 rounded-lg bg-white/[0.04] text-[10px] text-amber-300 font-semibold">
                              +{room.facilities.length - 5} lainnya
                            </span>
                          )}
                        </div>
                      )}

                      {/* 4-Tier Transit Price Matrix */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4 mt-auto">
                        {DURATIONS.map((d) => {
                          const p = resolveDynamicTransitPrice(
                            room,
                            d.hours,
                            checkInDate,
                            checkInTime,
                            pricingRules
                          ).price;
                          const isCurrent = selectedDuration === d.hours;
                          return (
                            <button
                              key={d.hours}
                              type="button"
                              disabled={isSoldOut || !p || p <= 0}
                              onClick={() => openBookingModal(room, d.hours)}
                              className={`p-2 rounded-xl border text-left transition-all cursor-pointer active:scale-95 disabled:opacity-40 ${
                                isCurrent
                                  ? 'bg-amber-500/15 border-amber-400/60'
                                  : 'bg-white/[0.03] border-white/10 hover:border-amber-400/40'
                              }`}
                            >
                              <span className="text-[10px] text-slate-400 font-semibold block">
                                {d.label}
                              </span>
                              <span className="text-xs font-extrabold text-white">
                                {p > 0 ? formatRp(p) : '-'}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        disabled={isSoldOut}
                        onClick={() => openBookingModal(room, selectedDuration)}
                        className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {isSoldOut
                          ? 'Semua Kamar Terisi'
                          : `Pesan Transit ${selectedDuration} Jam`}
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Instant Transit Booking Modal */}
      <AnimatePresence>
        {bookingRoom && (
          <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0, y: 40, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 30, scale: 0.98 }}
              className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-[#0e1424] border border-white/15 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <Clock size={17} className="text-amber-400" />
                    <span>{createdResult ? 'Pesanan Transit Terbuat' : 'Pesan Kamar Transit'}</span>
                  </h2>
                  <p className="text-[11px] text-amber-300 font-semibold truncate max-w-[280px]">
                    {bookingRoom.branch_name || bookingRoom.location}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Nomor unit kamar dialokasikan otomatis saat check-in
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setBookingRoom(null)}
                  className="w-8 h-8 rounded-full bg-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {createdResult ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center">
                    <CheckCircle2 size={36} className="text-emerald-400 mx-auto mb-2" />
                    <h3 className="text-sm font-bold text-white">Pesanan Berhasil Dicatat!</h3>
                    <p className="text-xs text-slate-300 mt-1">
                      Silakan kirim konfirmasi ke WhatsApp admin untuk aktivasi check-in instan.
                    </p>
                  </div>

                  <div className="bg-black/30 border border-white/10 rounded-2xl p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Kode Referensi</span>
                      <span className="font-mono font-bold text-amber-300">{createdResult.booking.reference}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Kamar</span>
                      <span className="font-semibold text-white">{createdResult.booking.room_name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Paket Durasi</span>
                      <span className="font-bold text-amber-400">{createdResult.booking.duration_hours} Jam</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Check-In</span>
                      <span className="font-semibold text-white">
                        {createdResult.booking.check_in_date} • {createdResult.booking.check_in_time}
                      </span>
                    </div>
                    {createdResult.booking.check_out_at && (
                      <div className="flex justify-between">
                        <span className="text-slate-400">Estimasi Check-Out</span>
                        <span className="font-semibold text-slate-200">{createdResult.booking.check_out_at}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-2 border-t border-white/10 text-sm">
                      <span className="font-bold text-white">Total Biaya</span>
                      <span className="font-black text-amber-400">{formatRp(createdResult.booking.amount)}</span>
                    </div>
                  </div>

                  {dokuConfigured && (
                    <button
                      type="button"
                      disabled={retryingDoku}
                      onClick={() => handlePayViaDoku(createdResult.booking.reference)}
                      className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer disabled:opacity-50"
                    >
                      {retryingDoku ? <RefreshCw size={15} className="animate-spin" /> : <CreditCard size={16} />}
                      <span>{retryingDoku ? 'Membuka DOKU...' : 'Bayar Online via DOKU (QRIS / VA)'}</span>
                    </button>
                  )}

                  <a
                    href={`https://wa.me/${(createdResult.whatsapp_number || settings?.whatsapp_number || '6281234567890').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                      `Halo Admin Highlanderstay Transit,\n\nSaya telah memesan kamar transit:\n• Kode: ${createdResult.booking.reference}\n• Kamar: ${createdResult.booking.room_name}\n• Paket: ${createdResult.booking.duration_hours} Jam\n• Check-In: ${createdResult.booking.check_in_date} jam ${createdResult.booking.check_in_time}\n• Nama: ${createdResult.booking.guest_name}\n• Total: ${formatRp(createdResult.booking.amount)}\n\nMohon konfirmasi untuk check-in.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2"
                  >
                    <MessageCircle size={15} />
                    <span>Konfirmasi via WhatsApp</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => setBookingRoom(null)}
                    className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-300 cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitBooking} className="space-y-4">
                  {/* Duration Picker */}
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block mb-2">
                      Pilih Paket Durasi
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {DURATIONS.map((d) => {
                        const p = getPriceForDuration(bookingRoom, d.hours);
                        const active = bookingDuration === d.hours;
                        return (
                          <button
                            key={d.hours}
                            type="button"
                            disabled={!p || p <= 0}
                            onClick={() => setBookingDuration(d.hours)}
                            className={`p-2 rounded-xl border text-center transition-all cursor-pointer disabled:opacity-40 ${
                              active
                                ? 'bg-amber-400 text-slate-950 border-amber-300 font-black shadow'
                                : 'bg-white/[0.04] text-slate-200 border-white/10 hover:border-amber-400/50'
                            }`}
                          >
                            <span className="text-xs block font-bold">{d.label}</span>
                            <span className={`text-[10px] block ${active ? 'text-slate-900' : 'text-amber-300'}`}>
                              {p > 0 ? `${Math.round(p / 1000)}k` : '-'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Date & Time */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1 mb-1">
                        <Calendar size={12} className="text-amber-400" />
                        Tanggal Check-In
                      </label>
                      <input
                        type="date"
                        required
                        value={checkInDate}
                        onChange={(e) => setCheckInDate(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1 mb-1">
                        <Clock size={12} className="text-amber-400" />
                        Jam Check-In
                      </label>
                      <input
                        type="time"
                        required
                        value={checkInTime}
                        onChange={(e) => setCheckInTime(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-[11px] text-slate-300 flex items-center justify-between">
                    <span>Estimasi Check-Out ({bookingDuration} Jam):</span>
                    <strong className="text-amber-300">
                      {computeCheckOutPreview(checkInDate, checkInTime, bookingDuration)}
                    </strong>
                  </div>

                  {/* User Account & WhatsApp Guard + Guest Details */}
                  {!session ? (
                    <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/35 space-y-3 text-center">
                      <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center mx-auto">
                        <LogIn size={20} />
                      </div>
                      <div>
                        <p className="text-xs font-black text-white">Login Diperlukan untuk Booking Transit</p>
                        <p className="text-[11px] text-slate-300 mt-1">
                          Data pemesan otomatis diambil dari akun Anda dan pesanan akan tersimpan di menu <strong>Pesanan Transit</strong>.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setBookingRoom(null);
                          if (onLoginClick) onLoginClick();
                          else navigate('/akun');
                        }}
                        className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs cursor-pointer"
                      >
                        Masuk / Daftar Akun
                      </button>
                    </div>
                  ) : (
                    <>
                      {!isWhatsappAuthenticated && (
                        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 space-y-3">
                          <div className="flex items-start gap-2 text-xs">
                            <ShieldCheck size={16} className="text-amber-400 shrink-0 mt-0.5" />
                            <div>
                              <p className="font-black text-white">Autentikasi Nomor WhatsApp (Wajib)</p>
                              <p className="text-[11px] text-slate-300 mt-0.5">
                                {hasConnectedWhatsapp
                                  ? 'Nomor WhatsApp Anda belum terverifikasi. Kirim kode OTP 6 digit untuk mengautentikasi nomor Anda.'
                                  : 'Masukkan dan verifikasi nomor WhatsApp Anda dengan kode OTP 6 digit sebelum booking.'}
                              </p>
                            </div>
                          </div>

                          <div className="flex gap-2">
                            <input
                              type="tel"
                              value={waPhoneInput}
                              onChange={(e) => setWaPhoneInput(e.target.value)}
                              placeholder="0812xxxxxxxx"
                              className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                            />
                            <button
                              type="button"
                              disabled={waSendingOtp || waOtpCountdown > 0}
                              onClick={handleSendWaOtp}
                              className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              {waSendingOtp
                                ? 'Mengirim...'
                                : waOtpCountdown > 0
                                ? `Kirim Ulang (${waOtpCountdown}s)`
                                : waOtpSent
                                ? 'Kirim Ulang OTP'
                                : 'Kirim OTP WA'}
                            </button>
                          </div>

                          {waOtpSent && (
                            <div className="space-y-2 pt-1">
                              {waDebugOtp && (
                                <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center justify-between">
                                  <span>OTP Testing Lokal:</span>
                                  <strong className="font-mono text-sm tracking-widest text-white">{waDebugOtp}</strong>
                                </div>
                              )}
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={6}
                                  value={waOtpCode}
                                  onChange={(e) => setWaOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                  placeholder="Masukkan 6 digit kode OTP"
                                  className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-amber-400/50 text-xs font-mono tracking-widest text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                                />
                                <button
                                  type="button"
                                  disabled={waVerifyingOtp || waOtpCode.length !== 6}
                                  onClick={handleVerifyWaOtp}
                                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] cursor-pointer disabled:opacity-50"
                                >
                                  {waVerifyingOtp ? 'Cek...' : 'Verifikasi'}
                                </button>
                              </div>
                            </div>
                          )}

                          {waOtpSuccess && (
                            <p className="text-[11px] text-emerald-300 font-semibold">{waOtpSuccess}</p>
                          )}
                          {waOtpError && (
                            <p className="text-[11px] text-rose-300 font-semibold">{waOtpError}</p>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1 mb-1">
                            <User size={12} className="text-amber-400" />
                            Nama Tamu (Sesuai Akun) *
                          </label>
                          <input
                            type="text"
                            required
                            readOnly
                            value={guestName}
                            className="w-full px-3 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-slate-200 cursor-not-allowed"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                              <Phone size={12} className="text-amber-400" />
                              Nomor WhatsApp *
                            </label>
                            {isWhatsappAuthenticated && (
                              <span className="text-[9px] font-black text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 rounded-full">
                                ✓ Terautentikasi
                              </span>
                            )}
                          </div>
                          <input
                            type="tel"
                            required
                            readOnly
                            value={guestPhone || 'Belum terautentikasi'}
                            className={`w-full px-3 py-2.5 rounded-xl border text-xs cursor-not-allowed ${
                              isWhatsappAuthenticated
                                ? 'bg-white/[0.04] border-emerald-500/30 text-emerald-300 font-semibold'
                                : 'bg-rose-500/10 border-rose-500/40 text-rose-300 font-bold'
                            }`}
                          />
                        </div>
                      </div>

                      {/* Mandatory 16-digit NIK KTP */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                            <IdCard size={12} className="text-amber-400" />
                            NIK KTP (Wajib 16 Digit) *
                          </label>
                          <span
                            className={`text-[10px] font-mono font-bold ${
                              guestNik.length === 16 ? 'text-emerald-400' : 'text-amber-300'
                            }`}
                          >
                            {guestNik.length}/16 digit
                          </span>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          required
                          maxLength={16}
                          value={guestNik}
                          onChange={(e) => setGuestNik(e.target.value.replace(/\D/g, '').slice(0, 16))}
                          placeholder="Masukkan 16 digit NIK sesuai KTP"
                          className="w-full px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    </>
                  )}

                  {/* Payment Method */}
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1 mb-1.5">
                      <CreditCard size={12} className="text-amber-400" />
                      Metode Pembayaran
                    </label>
                    <div className={`grid gap-2 ${dokuConfigured ? 'grid-cols-3' : 'grid-cols-2'}`}>
                      {[
                        ...(dokuConfigured ? [{ id: 'doku', label: 'DOKU (QRIS / VA)' }] : []),
                        { id: 'whatsapp', label: 'Konfirmasi WA' },
                        { id: 'cash', label: 'Bayar di Lokasi' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setPaymentMethod(m.id as any)}
                          className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                            paymentMethod === m.id
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                              : 'bg-white/[0.04] border-white/10 text-slate-300'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    {paymentMethod === 'doku' && (
                      <p className="text-[10px] text-emerald-300/90 mt-1.5">
                        ✓ Pembayaran instan via DOKU Checkout (QRIS, Virtual Account BCA/Mandiri/BNI/BRI, E-Wallet).
                      </p>
                    )}
                  </div>

                  {/* Notes */}
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1 mb-1">
                      <FileText size={12} className="text-amber-400" />
                      Catatan Tambahan (Opsional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Misal: minta extra bantal, datang jam 15:30"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  {formError && (
                    <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                      {formError}
                    </div>
                  )}

                  {/* Summary & Submit */}
                  <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                        Total ({bookingDuration} Jam)
                      </span>
                      <span className="text-lg font-black text-amber-400">
                        {formatRp(activeBookingPrice)}
                      </span>
                    </div>
                    <button
                      type="submit"
                      disabled={
                        submitting ||
                        activeBookingPrice <= 0 ||
                        !session ||
                        !isWhatsappAuthenticated ||
                        guestNik.length !== 16
                      }
                      className="px-6 py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 disabled:opacity-50 cursor-pointer flex items-center gap-2"
                    >
                      {submitting ? <RefreshCw size={14} className="animate-spin" /> : <ShieldCheck size={15} />}
                      <span>
                        {submitting
                          ? 'Memproses...'
                          : paymentMethod === 'doku'
                          ? 'Bayar via DOKU'
                          : 'Booking Sekarang'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* DOKU Payment Return & Verification Modal */}
      <AnimatePresence>
        {paymentReturnState.open && (
          <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 20 }}
              className="w-full max-w-md bg-[#0e1424] border border-white/15 rounded-3xl p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <CreditCard size={16} className="text-amber-400" />
                  <span>Status Pembayaran Transit</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setPaymentReturnState((p) => ({ ...p, open: false }))}
                  className="w-8 h-8 rounded-full bg-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              {paymentReturnState.loading ? (
                <div className="py-10 text-center space-y-3">
                  <RefreshCw size={28} className="text-amber-400 animate-spin mx-auto" />
                  <p className="text-xs text-slate-300">Memverifikasi pembayaran DOKU Anda...</p>
                </div>
              ) : paymentReturnState.booking ? (
                <>
                  {paymentReturnState.booking.payment_status === 'paid' ? (
                    <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-center">
                      <CheckCircle2 size={40} className="text-emerald-400 mx-auto mb-2" />
                      <h4 className="text-base font-black text-white">Pembayaran Lunas!</h4>
                      <p className="text-xs text-emerald-200 mt-1">
                        Kamar transit Anda sudah terkonfirmasi. Tunjukkan kode referensi ini saat check-in.
                      </p>
                    </div>
                  ) : (
                    <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-center">
                      <AlertCircle size={36} className="text-amber-400 mx-auto mb-2" />
                      <h4 className="text-sm font-black text-white">
                        {paymentReturnState.cancelled ? 'Pembayaran Dibatalkan' : 'Menunggu Pembayaran'}
                      </h4>
                      <p className="text-xs text-slate-300 mt-1">
                        Pesanan Anda masih tersimpan. Anda dapat melanjutkan pembayaran via DOKU sekarang.
                      </p>
                    </div>
                  )}

                  <div className="bg-black/30 border border-white/10 rounded-2xl p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Kode Booking</span>
                      <span className="font-mono font-black text-amber-300">
                        {paymentReturnState.booking.reference}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Kamar</span>
                      <span className="font-bold text-white">{paymentReturnState.booking.room_name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Tamu</span>
                      <span className="font-semibold text-white">{paymentReturnState.booking.guest_name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Check-In</span>
                      <span className="text-slate-200">
                        {paymentReturnState.booking.check_in_date} • {paymentReturnState.booking.check_in_time}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Status Pembayaran</span>
                      <span
                        className={`font-black uppercase ${
                          paymentReturnState.booking.payment_status === 'paid'
                            ? 'text-emerald-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {paymentReturnState.booking.payment_status === 'paid' ? 'LUNAS' : 'BELUM LUNAS'}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-white/10 text-sm">
                      <span className="font-bold text-white">Total</span>
                      <span className="font-black text-amber-400">
                        {formatRp(paymentReturnState.booking.amount)}
                      </span>
                    </div>
                  </div>

                  {paymentReturnState.booking.payment_status !== 'paid' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={retryingDoku}
                        onClick={() => handlePayViaDoku(paymentReturnState.booking!.reference)}
                        className="flex-1 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <ExternalLink size={14} />
                        <span>{retryingDoku ? 'Membuka...' : 'Bayar via DOKU'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => checkPaymentStatus(paymentReturnState.booking!.reference, false)}
                        className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
                      >
                        Cek Ulang
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setPaymentReturnState((p) => ({ ...p, open: false }));
                      navigate('/pesanan-transit');
                    }}
                    className="w-full py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-bold text-emerald-300 cursor-pointer"
                  >
                    Lihat di Pesanan Transit Saya
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentReturnState((p) => ({ ...p, open: false }))}
                    className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-300 cursor-pointer"
                  >
                    Tutup
                  </button>
                </>
              ) : (
                <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300 text-center">
                  {paymentReturnState.error || 'Data pesanan tidak ditemukan.'}
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
