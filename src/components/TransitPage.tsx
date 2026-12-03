import React, { useEffect, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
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
} from 'lucide-react';
import { Navbar } from './Navbar';
import { useSEO } from '../hooks/useSEO';
import type { WebsiteSettings, UserSession } from '../api';
import {
  fetchTransitRooms,
  createTransitBooking,
  type TransitRoom,
  type TransitBooking,
} from '../transitApi';

interface TransitPageProps {
  settings?: WebsiteSettings | null;
  session?: UserSession | null;
  cartCount?: number;
  onLogout?: () => void;
  onLoginClick?: () => void;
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
}) => {
  const navigate = useNavigate();

  const [rooms, setRooms] = useState<TransitRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedDuration, setSelectedDuration] = useState<3 | 6 | 12 | 24>(6);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('Semua Lokasi');

  // Booking modal state
  const [bookingRoom, setBookingRoom] = useState<TransitRoom | null>(null);
  const [bookingDuration, setBookingDuration] = useState<3 | 6 | 12 | 24>(6);
  const [guestName, setGuestName] = useState(session?.name || '');
  const [guestPhone, setGuestPhone] = useState(session?.phone || '');
  const [guestEmail, setGuestEmail] = useState(session?.email || '');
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
  const [paymentMethod, setPaymentMethod] = useState<'whatsapp' | 'transfer' | 'cash'>('whatsapp');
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
    fetchTransitRooms(false)
      .then((data) => {
        if (active) {
          setRooms(data);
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

  const locations = useMemo(() => {
    const set = new Set<string>();
    rooms.forEach((r) => {
      if (r.location) set.add(r.location);
    });
    return ['Semua Lokasi', ...Array.from(set)];
  }, [rooms]);

  const filteredRooms = useMemo(() => {
    return rooms.filter((r) => {
      if (selectedLocation !== 'Semua Lokasi' && r.location !== selectedLocation) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${r.name} ${r.location} ${r.address} ${r.room_type} ${r.facilities.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rooms, selectedLocation, searchQuery]);

  const openBookingModal = (room: TransitRoom, dur: 3 | 6 | 12 | 24) => {
    setBookingRoom(room);
    setBookingDuration(dur);
    setCreatedResult(null);
    setFormError(null);
    if (!guestName && session?.name) setGuestName(session.name);
    if (!guestPhone && session?.phone) setGuestPhone(session.phone);
    if (!guestEmail && session?.email) setGuestEmail(session.email);
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingRoom) return;
    setFormError(null);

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
        duration_hours: bookingDuration,
        check_in_date: checkInDate,
        check_in_time: checkInTime,
        payment_method: paymentMethod,
        notes: notes.trim() || undefined,
      });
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

  const activeBookingPrice = bookingRoom ? getPriceForDuration(bookingRoom, bookingDuration) : 0;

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
        <Link
          to="/katalog"
          className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-[11px] font-bold text-slate-200 shrink-0"
        >
          Bulanan
        </Link>
      </div>

      {/* Hero Banner */}
      <section className="relative pt-6 md:pt-28 pb-8 px-4 sm:px-6 max-w-6xl mx-auto">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#121826] via-[#0d121f] to-[#1a1408] border border-amber-500/20 p-6 sm:p-10 shadow-2xl">
          <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
          <div className="relative z-10 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-bold uppercase tracking-wider mb-4">
              <Zap size={12} />
              <span>Fleksibel Check-In 24/7 • Tanpa Deposit</span>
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

        {/* Rooms Grid */}
        <div className="mt-8">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-muted">
              <RefreshCw size={28} className="text-amber-400 animate-spin" />
              <p className="text-sm">Memuat daftar kamar transit...</p>
            </div>
          ) : errorMsg ? (
            <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm text-center">
              {errorMsg}
            </div>
          ) : filteredRooms.length === 0 ? (
            <div className="py-16 text-center bg-surface/50 border border-white/10 rounded-3xl p-6">
              <Building2 size={36} className="text-amber-400/60 mx-auto mb-3" />
              <h3 className="text-base font-bold text-white mb-1">Belum Ada Kamar Transit Ditemukan</h3>
              <p className="text-xs text-muted">Coba ubah filter lokasi atau kata kunci pencarian Anda.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredRooms.map((room) => {
                const activePrice = getPriceForDuration(room, selectedDuration);
                return (
                  <motion.div
                    key={room.id}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="group bg-surface/90 border border-white/10 hover:border-amber-400/40 rounded-3xl overflow-hidden shadow-xl flex flex-col transition-all"
                  >
                    {/* Room Photo */}
                    <div className="relative h-52 overflow-hidden bg-slate-900">
                      <img
                        src={
                          room.image ||
                          'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1000&q=80'
                        }
                        alt={room.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#090d16] via-transparent to-black/30" />

                      <div className="absolute top-3 left-3 flex items-center gap-1.5">
                        <span className="px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[10px] font-bold text-white">
                          {room.room_type}
                        </span>
                        {room.is_featured && (
                          <span className="px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center gap-1">
                            <Sparkles size={10} />
                            Favorit
                          </span>
                        )}
                      </div>

                      <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
                        <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-200 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full">
                          <MapPin size={11} className="text-amber-400" />
                          <span className="truncate max-w-[170px]">{room.location}</span>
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

                    {/* Room Info */}
                    <div className="p-4 sm:p-5 flex-1 flex flex-col">
                      <h3 className="text-base font-bold text-white leading-snug mb-1">
                        {room.name}
                      </h3>
                      {room.address && (
                        <p className="text-[11px] text-muted line-clamp-1 mb-3">{room.address}</p>
                      )}

                      <div className="flex items-center gap-3 text-[11px] text-slate-300 mb-3">
                        <span className="flex items-center gap-1">
                          <Users size={13} className="text-amber-400" />
                          Maks {room.capacity} Tamu
                        </span>
                        <span className="flex items-center gap-1">
                          <Maximize2 size={13} className="text-amber-400" />
                          {room.size_sqm} m²
                        </span>
                      </div>

                      {/* Facilities Pills */}
                      {room.facilities.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mb-4">
                          {room.facilities.slice(0, 4).map((fac, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded-lg bg-white/[0.05] border border-white/10 text-[10px] text-slate-300"
                            >
                              {fac}
                            </span>
                          ))}
                          {room.facilities.length > 4 && (
                            <span className="px-2 py-0.5 rounded-lg bg-white/[0.04] text-[10px] text-amber-300 font-semibold">
                              +{room.facilities.length - 4} lainnya
                            </span>
                          )}
                        </div>
                      )}

                      {/* 4-Tier Transit Price Matrix */}
                      <div className="grid grid-cols-2 gap-2 mb-4 mt-auto">
                        {DURATIONS.map((d) => {
                          const p = getPriceForDuration(room, d.hours);
                          const isCurrent = selectedDuration === d.hours;
                          return (
                            <button
                              key={d.hours}
                              type="button"
                              disabled={!p || p <= 0}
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
                        onClick={() => openBookingModal(room, selectedDuration)}
                        className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 active:scale-95 transition-all cursor-pointer"
                      >
                        Pesan Transit {selectedDuration} Jam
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
                  <p className="text-[11px] text-slate-400 truncate max-w-[280px]">{bookingRoom.name}</p>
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

                  <a
                    href={`https://wa.me/${(createdResult.whatsapp_number || settings?.whatsapp_number || '6281234567890').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                      `Halo Admin Highlanderstay Transit,\n\nSaya telah memesan kamar transit:\n• Kode: ${createdResult.booking.reference}\n• Kamar: ${createdResult.booking.room_name}\n• Paket: ${createdResult.booking.duration_hours} Jam\n• Check-In: ${createdResult.booking.check_in_date} jam ${createdResult.booking.check_in_time}\n• Nama: ${createdResult.booking.guest_name}\n• Total: ${formatRp(createdResult.booking.amount)}\n\nMohon konfirmasi untuk check-in.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
                  >
                    <MessageCircle size={16} />
                    <span>Konfirmasi &amp; Bayar via WhatsApp</span>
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

                  {/* Guest Details */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1 mb-1">
                        <User size={12} className="text-amber-400" />
                        Nama Tamu *
                      </label>
                      <input
                        type="text"
                        required
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="Nama lengkap Anda"
                        className="w-full px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1 mb-1">
                        <Phone size={12} className="text-amber-400" />
                        Nomor WhatsApp *
                      </label>
                      <input
                        type="tel"
                        required
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        placeholder="0812xxxxxxxx"
                        className="w-full px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>

                  {/* Payment Method */}
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1 mb-1.5">
                      <CreditCard size={12} className="text-amber-400" />
                      Metode Pembayaran
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'whatsapp', label: 'Konfirmasi WA' },
                        { id: 'transfer', label: 'Transfer / QRIS' },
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
                      disabled={submitting || activeBookingPrice <= 0}
                      className="px-6 py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 disabled:opacity-50 cursor-pointer flex items-center gap-2"
                    >
                      {submitting ? <RefreshCw size={14} className="animate-spin" /> : <ShieldCheck size={15} />}
                      <span>{submitting ? 'Memproses...' : 'Booking Sekarang'}</span>
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
