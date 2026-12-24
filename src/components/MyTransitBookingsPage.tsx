import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  CheckCircle2,
  RefreshCw,
  Calendar,
  MapPin,
  Sparkles,
  AlertCircle,
  ExternalLink,
  User,
  IdCard,
  Building2,
  Copy,
  Check,
  Ticket,
  Wallet,
  MessageCircle,
} from 'lucide-react';
import { Navbar } from './Navbar';
import { LoginModal } from './LoginModal';
import { useSEO } from '../hooks/useSEO';
import type { UserSession, WebsiteSettings } from '../api';
import {
  fetchMyTransitBookings,
  createTransitDokuCheckout,
  fetchTransitBookingStatus,
  fetchTransitPaymentConfig,
  type TransitBooking,
} from '../transitApi';

interface MyTransitBookingsPageProps {
  session: UserSession | null;
  onLoginSuccess: (session: UserSession) => void;
  onLogout: () => void;
  settings?: WebsiteSettings | null;
}

function formatRp(n: number | undefined | null): string {
  if (!n || isNaN(n)) return 'Rp 0';
  return `Rp ${Number(n).toLocaleString('id-ID')}`;
}

const STATUS_META: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Menunggu', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  confirmed: { label: 'Terkonfirmasi', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  checked_in: { label: 'Sedang Check-In', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  checked_out: { label: 'Selesai', cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
  cancelled: { label: 'Dibatalkan', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
};

export const MyTransitBookingsPage: React.FC<MyTransitBookingsPageProps> = ({
  session,
  onLoginSuccess,
  onLogout,
  settings,
}) => {
  const navigate = useNavigate();
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [bookings, setBookings] = useState<TransitBooking[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'unpaid' | 'active' | 'done'>('all');
  const [payingRef, setPayingRef] = useState<string | null>(null);
  const [checkingRef, setCheckingRef] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);
  const [dokuConfigured, setDokuConfigured] = useState(false);

  useEffect(() => {
    fetchTransitPaymentConfig()
      .then((cfg) => setDokuConfigured(Boolean(cfg?.doku_configured)))
      .catch(() => setDokuConfigured(false));
  }, []);

  useSEO({
    title: 'Dashboard Transit Saya | Highlanderstay',
    description: 'Dashboard khusus pengguna untuk memantau pesanan kamar transit 3, 6, 12, dan 24 jam, pembayaran DOKU, dan e-ticket check-in.',
    canonicalUrl: 'https://highlanderstay.com/pesanan-transit',
    enabled: true,
  });

  const loadBookings = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchMyTransitBookings({
        phone: session.phone,
        email: session.email,
      });
      setBookings(data);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memuat riwayat pesanan transit.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (session) {
      loadBookings();
    }
  }, [session, loadBookings]);

  const handlePayViaDoku = async (reference: string) => {
    setPayingRef(reference);
    setErrorMsg(null);
    try {
      const checkout = await createTransitDokuCheckout(reference);
      if (checkout.already_paid) {
        await loadBookings();
        return;
      }
      if (checkout.payment_url) {
        window.location.href = checkout.payment_url;
        return;
      }
      throw new Error('Link pembayaran DOKU tidak tersedia.');
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membuka halaman pembayaran DOKU.');
    } finally {
      setPayingRef(null);
    }
  };

  const handleCheckStatus = async (reference: string) => {
    setCheckingRef(reference);
    try {
      await fetchTransitBookingStatus(reference);
      await loadBookings();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memperbarui status pembayaran.');
    } finally {
      setCheckingRef(null);
    }
  };

  const handleCopyRef = (ref: string) => {
    navigator.clipboard?.writeText(ref).catch(() => {});
    setCopiedRef(ref);
    setTimeout(() => setCopiedRef(null), 1800);
  };

  const buildAdminWhatsappUrl = (b: TransitBooking) => {
    const pickValidWa = (raw?: string | null) => {
      const digits = String(raw || '').replace(/\D/g, '');
      if (digits.length < 9 || digits === '6281234567890' || digits === '628123456789') return '';
      if (digits.startsWith('0')) return `62${digits.slice(1)}`;
      if (digits.startsWith('8')) return `62${digits}`;
      return digits;
    };
    const waNumber =
      pickValidWa(b.whatsapp_number) ||
      pickValidWa(settings?.whatsapp_number) ||
      '6281806236581';
    const text = `Halo Admin Highlanderstay Transit,\n\nSaya ingin menanyakan / konfirmasi pesanan transit saya:\n• Kode Booking: ${b.reference}\n• Cabang/Kamar: ${b.location || b.room_name}\n• Paket: ${b.duration_hours} Jam\n• Check-In: ${b.check_in_date} jam ${b.check_in_time}\n• Status Pembayaran: ${b.payment_status === 'paid' ? 'LUNAS' : 'BELUM LUNAS'}\n• Nama: ${b.guest_name}\n\nMohon bantuannya ya Kak.`;
    return `https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`;
  };

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (filter === 'unpaid') return b.payment_status !== 'paid' && b.status !== 'cancelled';
      if (filter === 'active') return ['confirmed', 'checked_in'].includes(b.status) || b.payment_status === 'paid';
      if (filter === 'done') return ['checked_out', 'cancelled'].includes(b.status);
      return true;
    });
  }, [bookings, filter]);

  const unpaidBookings = bookings.filter((b) => b.payment_status !== 'paid' && b.status !== 'cancelled');
  const unpaidTotal = unpaidBookings.reduce((sum, b) => sum + Number(b.amount || 0), 0);
  const activeTicket = bookings.find(
    (b) => b.payment_status === 'paid' && ['confirmed', 'checked_in', 'pending'].includes(b.status)
  );
  const activeCount = bookings.filter((b) => ['confirmed', 'checked_in'].includes(b.status)).length;
  const totalPaidSpent = bookings
    .filter((b) => b.payment_status === 'paid')
    .reduce((sum, b) => sum + Number(b.amount || 0), 0);

  return (
    <div className="min-h-screen bg-[#070a12] text-text-primary flex flex-col font-sans">
      <Navbar
        activeSection="transit"
        onNavClick={(sec) => {
          if (sec === 'home') navigate('/');
          else if (sec === 'work' || sec === 'katalog') navigate('/katalog');
          else if (sec === 'transit') navigate('/transit');
          else if (sec === 'map') navigate('/map');
          else if (sec === 'resort') navigate('/resort');
          else if (sec === 'cart') navigate('/cart');
          else navigate('/akun');
        }}
        session={session}
        onLogout={onLogout}
        onLoginClick={() => setLoginModalOpen(true)}
        onProfileClick={() => navigate('/akun')}
        onCartClick={() => navigate('/cart')}
        settings={settings}
      />

      <main className="flex-1 w-full max-w-5xl mx-auto pt-20 sm:pt-24 md:pt-28 pb-28 px-3.5 sm:px-6 space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Link
              to="/akun"
              className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-amber-400 transition-all"
              title="Kembali ke Akun"
            >
              <ArrowLeft size={18} />
            </Link>
            <div>
              <h1 className="text-lg sm:text-2xl font-black text-white flex items-center gap-2">
                <Clock size={20} className="text-amber-400" />
                <span>Dashboard Transit Saya</span>
              </h1>
              <p className="text-xs text-slate-400">
                Kelola reservasi transit, e-ticket check-in, dan pembayaran DOKU Anda.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {session && (
              <button
                type="button"
                onClick={loadBookings}
                className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
                title="Refresh"
              >
                <RefreshCw size={15} className={loading ? 'animate-spin text-amber-400' : ''} />
              </button>
            )}
            <Link
              to="/transit"
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-lg shadow-amber-500/20"
            >
              <Sparkles size={14} />
              <span>Booking Transit Baru</span>
            </Link>
          </div>
        </div>

        {/* Mode Switcher: Kos Bulanan vs Dashboard Transit */}
        <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-slate-900/90 border border-slate-800">
          <Link
            to="/sewa"
            className="py-2.5 px-3 rounded-xl bg-transparent hover:bg-emerald-500/15 text-slate-300 hover:text-emerald-300 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Building2 size={14} className="text-emerald-400" />
            <span>Dashboard Kos Bulanan</span>
          </Link>
          <div className="py-2.5 px-3 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-black flex items-center justify-center gap-2">
            <Clock size={14} />
            <span>Dashboard Transit</span>
          </div>
        </div>

        {!session ? (
          <div className="p-8 rounded-3xl bg-slate-900/80 border border-slate-800 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
              <User size={26} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Masuk ke Dashboard Transit Anda</h2>
              <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                Login ke akun Highlanderstay Anda untuk memantau e-ticket check-in, riwayat reservasi transit, dan pembayaran DOKU.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              className="px-6 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              Masuk Sekarang
            </button>
          </div>
        ) : (
          <>
            {/* Active Transit E-Ticket Spotlight */}
            {activeTicket && (
              <div className="p-5 rounded-3xl bg-gradient-to-br from-emerald-500/15 via-slate-900 to-amber-500/10 border border-emerald-500/35 shadow-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 flex items-center justify-center">
                      <Ticket size={18} />
                    </div>
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 block">
                        E-Ticket Transit Aktif
                      </span>
                      <h2 className="text-sm sm:text-base font-black text-white">
                        {activeTicket.location || activeTicket.room_name} • Paket {activeTicket.duration_hours} Jam
                      </h2>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyRef(activeTicket.reference)}
                    className="px-3 py-1.5 rounded-xl bg-black/40 border border-amber-400/40 text-amber-300 font-mono text-xs font-black flex items-center gap-1.5 cursor-pointer hover:bg-black/60"
                  >
                    <span>{activeTicket.reference}</span>
                    {copiedRef === activeTicket.reference ? (
                      <Check size={13} className="text-emerald-400" />
                    ) : (
                      <Copy size={13} />
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-black/30 border border-white/5">
                    <span className="text-[10px] text-slate-400 block">Check-In</span>
                    <strong className="text-white">{activeTicket.check_in_date} • {activeTicket.check_in_time}</strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/30 border border-white/5">
                    <span className="text-[10px] text-slate-400 block">Estimasi Check-Out</span>
                    <strong className="text-white">{activeTicket.check_out_at || '-'}</strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/30 border border-white/5">
                    <span className="text-[10px] text-slate-400 block">NIK Terdaftar</span>
                    <strong className="font-mono text-white">{activeTicket.guest_id_number || '-'}</strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/30 border border-white/5">
                    <span className="text-[10px] text-slate-400 block">Status Pembayaran</span>
                    <strong className="text-emerald-400">✓ LUNAS ({formatRp(activeTicket.amount)})</strong>
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <a
                    href={buildAdminWhatsappUrl(activeTicket)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <MessageCircle size={14} />
                    <span>Hubungi Admin (WA)</span>
                  </a>
                </div>
              </div>
            )}

            {/* 4 Dashboard KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800">
                <span className="text-[10px] text-slate-400 block">Total Pesanan Transit</span>
                <strong className="text-xl font-black text-white">{bookings.length}</strong>
              </div>
              <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800">
                <span className="text-[10px] text-slate-400 block">Aktif / Terkonfirmasi</span>
                <strong className="text-xl font-black text-emerald-400">{activeCount}</strong>
              </div>
              <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800">
                <span className="text-[10px] text-slate-400 block">Menunggu Pembayaran</span>
                <strong className="text-xl font-black text-amber-400">{unpaidBookings.length}</strong>
                {unpaidTotal > 0 && (
                  <span className="text-[10px] text-amber-300/80 block mt-0.5">{formatRp(unpaidTotal)}</span>
                )}
              </div>
              <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-slate-400">Total Transaksi Lunas</span>
                  <Wallet size={13} className="text-sky-400" />
                </div>
                <strong className="text-base sm:text-lg font-black text-sky-300 block mt-0.5">
                  {formatRp(totalPaidSpent)}
                </strong>
              </div>
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'all', label: `Semua (${bookings.length})` },
                { id: 'unpaid', label: `Menunggu Bayar (${unpaidBookings.length})` },
                { id: 'active', label: 'Lunas / Aktif' },
                { id: 'done', label: 'Selesai' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id as any)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                    filter === t.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Booking Cards */}
            {loading ? (
              <div className="py-16 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                <RefreshCw size={24} className="animate-spin text-amber-400" />
                <span>Memuat pesanan transit Anda...</span>
              </div>
            ) : filteredBookings.length === 0 ? (
              <div className="p-8 rounded-3xl bg-slate-900/60 border border-slate-800 text-center space-y-3">
                <Building2 size={34} className="text-amber-400/60 mx-auto" />
                <h3 className="text-sm font-bold text-white">Belum Ada Pesanan Transit</h3>
                <p className="text-xs text-slate-400">
                  Butuh kamar istirahat singkat 3, 6, 12, atau 24 jam? Pesan langsung dengan pembayaran instan DOKU.
                </p>
                <Link
                  to="/transit"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs"
                >
                  <Clock size={14} />
                  <span>Cari Cabang Transit</span>
                </Link>
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredBookings.map((b) => {
                  const stMeta = STATUS_META[b.status] || STATUS_META.pending;
                  const isPaid = b.payment_status === 'paid';
                  return (
                    <div
                      key={b.id}
                      className="p-4 sm:p-5 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-xl space-y-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleCopyRef(b.reference)}
                              className="font-mono text-xs font-black text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer hover:bg-amber-500/20"
                              title="Salin kode booking"
                            >
                              <span>{b.reference}</span>
                              {copiedRef === b.reference ? (
                                <Check size={11} className="text-emerald-400" />
                              ) : (
                                <Copy size={11} />
                              )}
                            </button>
                            <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${stMeta.cls}`}>
                              {stMeta.label}
                            </span>
                            <span
                              className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${
                                isPaid
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                              }`}
                            >
                              {isPaid ? '✓ LUNAS' : 'BELUM LUNAS'}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-white mt-2">
                            {b.location || b.room_name}
                          </h3>
                          <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <MapPin size={11} className="text-amber-400" />
                            <span>Paket Transit {b.duration_hours} Jam</span>
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 block">Total Tagihan</span>
                          <strong className="text-lg font-black text-amber-400">{formatRp(b.amount)}</strong>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-3 rounded-2xl bg-black/30 border border-white/5 text-xs">
                        <div className="flex items-center gap-2 text-slate-300">
                          <Calendar size={13} className="text-amber-400 shrink-0" />
                          <span>
                            Check-In: <strong className="text-white">{b.check_in_date} • {b.check_in_time}</strong>
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-300">
                          <Clock size={13} className="text-sky-400 shrink-0" />
                          <span>
                            Check-Out: <strong className="text-white">{b.check_out_at || '-'}</strong>
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-300">
                          <IdCard size={13} className="text-emerald-400 shrink-0" />
                          <span>
                            NIK: <strong className="font-mono text-white">{b.guest_id_number || '-'}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-slate-400">
                          Metode: <strong className="text-slate-200 uppercase">{b.payment_method || 'DOKU'}</strong>
                        </span>

                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={buildAdminWhatsappUrl(b)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-bold text-xs inline-flex items-center gap-1.5 transition-colors"
                          >
                            <MessageCircle size={13} />
                            <span>Hubungi Admin</span>
                          </a>

                          {!isPaid && b.status !== 'cancelled' ? (
                            <>
                              <button
                                type="button"
                                disabled={checkingRef === b.reference}
                                onClick={() => handleCheckStatus(b.reference)}
                                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 cursor-pointer disabled:opacity-50"
                              >
                                {checkingRef === b.reference ? 'Mengecek...' : 'Cek Status'}
                              </button>
                              {dokuConfigured && (
                                <button
                                  type="button"
                                  disabled={payingRef === b.reference}
                                  onClick={() => handlePayViaDoku(b.reference)}
                                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  {payingRef === b.reference ? (
                                    <RefreshCw size={13} className="animate-spin" />
                                  ) : (
                                    <ExternalLink size={13} />
                                  )}
                                  <span>{payingRef === b.reference ? 'Membuka DOKU...' : 'Bayar via DOKU'}</span>
                                </button>
                              )}
                            </>
                          ) : isPaid ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                              <CheckCircle2 size={14} />
                              <span>Siap Check-In</span>
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      <LoginModal
        isOpen={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        onLoginSuccess={(s) => {
          onLoginSuccess(s);
          setLoginModalOpen(false);
        }}
      />
    </div>
  );
};
