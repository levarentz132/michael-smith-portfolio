import React, { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Clock,
  Building2,
  CalendarCheck,
  DollarSign,
  Plus,
  Edit3,
  Trash2,
  RefreshCw,
  LogOut,
  Search,
  CheckCircle2,
  XCircle,
  MessageCircle,
  ExternalLink,
  Upload,
  X,
  Lock,
  ShieldCheck,
  Sparkles,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  getTransitAdminSession,
  saveTransitAdminSession,
  clearTransitAdminSession,
  loginTransitAdmin,
  fetchTransitRooms,
  createTransitRoom,
  updateTransitRoom,
  deleteTransitRoom,
  uploadTransitRoomImage,
  fetchTransitBookings,
  updateTransitBooking,
  deleteTransitBooking,
  fetchTransitAdminStats,
  type TransitAdminSession,
  type TransitRoom,
  type TransitBooking,
  type TransitAdminStats,
} from '../transitApi';

function formatRp(n: number | undefined | null): string {
  if (!n || isNaN(n)) return 'Rp 0';
  return `Rp ${Number(n).toLocaleString('id-ID')}`;
}

const STATUS_META: Record<
  TransitBooking['status'],
  { label: string; cls: string }
> = {
  pending: { label: 'Pending', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  confirmed: { label: 'Dikonfirmasi', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  checked_in: { label: 'Check-In', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  checked_out: { label: 'Check-Out', cls: 'bg-slate-500/20 text-slate-300 border-slate-500/30' },
  cancelled: { label: 'Dibatalkan', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
};

const EMPTY_ROOM_FORM = {
  name: '',
  location: 'Jakarta Barat',
  address: '',
  room_type: 'Deluxe Transit',
  capacity: 2,
  size_sqm: 20,
  price_3h: 120000,
  price_6h: 175000,
  price_12h: 240000,
  price_24h: 320000,
  image: '',
  facilitiesText: 'AC Dingin, WiFi Cepat, Kamar Mandi Dalam, Water Heater, Smart TV',
  description: '',
  whatsapp_number: '6281234567890',
  is_available: true,
  is_featured: false,
  sort_order: 0,
};

export const TransitDashboardPage: React.FC = () => {
  const [adminSession, setAdminSession] = useState<TransitAdminSession | null>(() =>
    getTransitAdminSession()
  );

  // Login form state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Dashboard state
  const [activeTab, setActiveTab] = useState<'bookings' | 'rooms'>('bookings');
  const [stats, setStats] = useState<TransitAdminStats | null>(null);
  const [rooms, setRooms] = useState<TransitRoom[]>([]);
  const [bookings, setBookings] = useState<TransitBooking[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Booking filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [durationFilter, setDurationFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Room Add/Edit modal
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<TransitRoom | null>(null);
  const [roomForm, setRoomForm] = useState(EMPTY_ROOM_FORM);
  const [savingRoom, setSavingRoom] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const handleLogout = () => {
    clearTransitAdminSession();
    setAdminSession(null);
  };

  const loadAllData = useCallback(async () => {
    if (!adminSession?.token) return;
    setLoadingData(true);
    try {
      const [statsRes, roomsRes, bookingsRes] = await Promise.all([
        fetchTransitAdminStats(adminSession.token),
        fetchTransitRooms(true),
        fetchTransitBookings(adminSession.token, {
          status: statusFilter,
          payment_status: paymentFilter,
          duration_hours: durationFilter,
          search: searchQuery,
        }),
      ]);
      setStats(statsRes);
      setRooms(roomsRes);
      setBookings(bookingsRes);
    } catch (err: any) {
      if (String(err.message || '').toLowerCase().includes('sesi admin')) {
        handleLogout();
      } else {
        showToast(err.message || 'Gagal memuat data dashboard.');
      }
    } finally {
      setLoadingData(false);
    }
  }, [adminSession?.token, statusFilter, paymentFilter, durationFilter, searchQuery]);

  useEffect(() => {
    if (adminSession?.token) {
      loadAllData();
    }
  }, [adminSession?.token, loadAllData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);
    try {
      const session = await loginTransitAdmin(username.trim(), password);
      saveTransitAdminSession(session);
      setAdminSession(session);
    } catch (err: any) {
      setLoginError(err.message || 'Login gagal. Periksa username & password admin.');
    } finally {
      setLoginLoading(false);
    }
  };

  const openCreateRoom = () => {
    setEditingRoom(null);
    setRoomForm(EMPTY_ROOM_FORM);
    setRoomModalOpen(true);
  };

  const openEditRoom = (room: TransitRoom) => {
    setEditingRoom(room);
    setRoomForm({
      name: room.name,
      location: room.location,
      address: room.address || '',
      room_type: room.room_type || 'Deluxe Transit',
      capacity: room.capacity || 2,
      size_sqm: room.size_sqm || 20,
      price_3h: room.price_3h || 0,
      price_6h: room.price_6h || 0,
      price_12h: room.price_12h || 0,
      price_24h: room.price_24h || 0,
      image: room.image || '',
      facilitiesText: (room.facilities || []).join(', '),
      description: room.description || '',
      whatsapp_number: room.whatsapp_number || '6281234567890',
      is_available: room.is_available,
      is_featured: room.is_featured,
      sort_order: room.sort_order || 0,
    });
    setRoomModalOpen(true);
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const url = await uploadTransitRoomImage(file);
      setRoomForm((prev) => ({ ...prev, image: url }));
      showToast('Foto kamar berhasil diunggah.');
    } catch (err: any) {
      showToast(err.message || 'Gagal mengunggah foto.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminSession?.token) return;
    setSavingRoom(true);
    try {
      const facilities = roomForm.facilitiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const payload = {
        name: roomForm.name.trim(),
        location: roomForm.location.trim(),
        address: roomForm.address.trim(),
        room_type: roomForm.room_type.trim(),
        capacity: Number(roomForm.capacity),
        size_sqm: Number(roomForm.size_sqm),
        price_3h: Number(roomForm.price_3h),
        price_6h: Number(roomForm.price_6h),
        price_12h: Number(roomForm.price_12h),
        price_24h: Number(roomForm.price_24h),
        image: roomForm.image.trim(),
        images: roomForm.image.trim() ? [roomForm.image.trim()] : [],
        facilities,
        description: roomForm.description.trim(),
        whatsapp_number: roomForm.whatsapp_number.trim(),
        is_available: roomForm.is_available,
        is_featured: roomForm.is_featured,
        sort_order: Number(roomForm.sort_order),
      };

      if (editingRoom) {
        await updateTransitRoom(adminSession.token, editingRoom.id, payload);
        showToast('Kamar transit berhasil diperbarui.');
      } else {
        await createTransitRoom(adminSession.token, payload);
        showToast('Kamar transit baru berhasil ditambahkan.');
      }
      setRoomModalOpen(false);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal menyimpan kamar transit.');
    } finally {
      setSavingRoom(false);
    }
  };

  const handleToggleRoomAvailable = async (room: TransitRoom) => {
    if (!adminSession?.token) return;
    try {
      await updateTransitRoom(adminSession.token, room.id, {
        is_available: !room.is_available,
      });
      showToast(`${room.name} ditandai ${!room.is_available ? 'Tersedia' : 'Penuh'}.`);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal mengubah ketersediaan kamar.');
    }
  };

  const handleDeleteRoom = async (room: TransitRoom) => {
    if (!adminSession?.token) return;
    if (!confirm(`Hapus kamar transit "${room.name}"?`)) return;
    try {
      await deleteTransitRoom(adminSession.token, room.id);
      showToast('Kamar transit dihapus.');
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal menghapus kamar.');
    }
  };

  const handleBookingUpdate = async (
    booking: TransitBooking,
    updates: Partial<Pick<TransitBooking, 'status' | 'payment_status'>>
  ) => {
    if (!adminSession?.token) return;
    try {
      await updateTransitBooking(adminSession.token, booking.id, updates);
      showToast(`Pesanan ${booking.reference} diperbarui.`);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal memperbarui pesanan.');
    }
  };

  const handleDeleteBooking = async (booking: TransitBooking) => {
    if (!adminSession?.token) return;
    if (!confirm(`Hapus permanen pesanan ${booking.reference}?`)) return;
    try {
      await deleteTransitBooking(adminSession.token, booking.id);
      showToast('Pesanan dihapus.');
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal menghapus pesanan.');
    }
  };

  // --- LOGIN VIEW ---
  if (!adminSession) {
    return (
      <div className="min-h-screen bg-[#070a12] text-white flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-[#0e1424] border border-white/10 rounded-3xl p-6 sm:p-8 shadow-2xl"
        >
          <div className="flex items-center gap-3 mb-6">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-400">
              <Clock size={22} />
            </div>
            <div>
              <h1 className="text-lg font-black text-white">Transit Dashboard</h1>
              <p className="text-xs text-slate-400">HighlanderStay • 3h / 6h / 12h / 24h Manager</p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="text-xs font-bold text-slate-300 block mb-1.5">Username / Email Admin</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-300 block mb-1.5">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {loginError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loginLoading ? <RefreshCw size={14} className="animate-spin" /> : <Lock size={14} />}
              <span>{loginLoading ? 'Memverifikasi...' : 'Masuk ke Transit Dashboard'}</span>
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              <ShieldCheck size={13} className="text-emerald-400" />
              Admin Only
            </span>
            <a
              href="https://highlanderstay.com/transit"
              target="_blank"
              rel="noopener noreferrer"
              className="text-amber-400 hover:text-amber-300 font-semibold flex items-center gap-1"
            >
              <span>Halaman Publik Transit</span>
              <ExternalLink size={11} />
            </a>
          </div>
        </motion.div>
      </div>
    );
  }

  // --- DASHBOARD VIEW ---
  return (
    <div className="min-h-screen bg-[#070a12] text-white pb-20">
      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-4 right-4 z-[90] px-4 py-2.5 rounded-2xl bg-slate-900 border border-amber-400/40 text-amber-300 text-xs font-bold shadow-2xl"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Navigation */}
      <header className="sticky top-0 z-40 bg-[#0b101d]/95 backdrop-blur-xl border-b border-white/10 px-4 sm:px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-400 shrink-0">
              <Clock size={18} />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-black text-white truncate flex items-center gap-2">
                <span>HighlanderStay Transit Dashboard</span>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/30 text-[10px] font-bold text-amber-300">
                  3h • 6h • 12h • 24h
                </span>
              </h1>
              <p className="text-[11px] text-slate-400 truncate">
                Login sebagai <strong className="text-slate-200">{adminSession.admin.name}</strong> ({window.location.hostname})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/transit"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-slate-200 hidden sm:flex items-center gap-1.5"
            >
              <ExternalLink size={13} />
              <span>Lihat Halaman Transit</span>
            </a>
            <button
              type="button"
              onClick={loadAllData}
              className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-amber-300 cursor-pointer"
              title="Refresh Data"
            >
              <RefreshCw size={15} className={loadingData ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut size={13} />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
              <span>Total Pendapatan (Lunas)</span>
              <DollarSign size={15} className="text-emerald-400" />
            </div>
            <p className="text-lg sm:text-xl font-black text-emerald-400">
              {formatRp(stats?.total_revenue)}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Hari ini: <strong className="text-slate-200">{formatRp(stats?.today_revenue)}</strong>
            </p>
          </div>

          <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
              <span>Menunggu Konfirmasi</span>
              <Clock size={15} className="text-amber-400" />
            </div>
            <p className="text-lg sm:text-xl font-black text-amber-400">
              {stats?.pending_bookings ?? 0}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Total pesanan: <strong className="text-slate-200">{stats?.total_bookings ?? 0}</strong> ({stats?.today_bookings ?? 0} hari ini)
            </p>
          </div>

          <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
              <span>Sedang Check-In</span>
              <CalendarCheck size={15} className="text-sky-400" />
            </div>
            <p className="text-lg sm:text-xl font-black text-sky-400">
              {stats?.active_checkins ?? 0}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Confirmed: <strong className="text-slate-200">{stats?.confirmed_bookings ?? 0}</strong> • Selesai: <strong className="text-slate-200">{stats?.completed_bookings ?? 0}</strong>
            </p>
          </div>

          <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
              <span>Kamar Transit Siap</span>
              <Building2 size={15} className="text-purple-400" />
            </div>
            <p className="text-lg sm:text-xl font-black text-white">
              {stats?.available_rooms ?? 0} <span className="text-xs text-slate-400 font-normal">/ {stats?.total_rooms ?? 0}</span>
            </p>
            <div className="flex items-center gap-1.5 mt-1.5 text-[10px] text-slate-300">
              <span className="px-1.5 py-0.5 rounded bg-white/5">3h: {stats?.breakdown?.['3h'] ?? 0}</span>
              <span className="px-1.5 py-0.5 rounded bg-white/5">6h: {stats?.breakdown?.['6h'] ?? 0}</span>
              <span className="px-1.5 py-0.5 rounded bg-white/5">12h: {stats?.breakdown?.['12h'] ?? 0}</span>
              <span className="px-1.5 py-0.5 rounded bg-white/5">24h: {stats?.breakdown?.['24h'] ?? 0}</span>
            </div>
          </div>
        </div>

        {/* Tab Switcher + Primary Action */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex bg-[#0e1424] border border-white/10 p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => setActiveTab('bookings')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'bookings'
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <CalendarCheck size={14} />
              <span>Pesanan Transit ({bookings.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rooms')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'rooms'
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Building2 size={14} />
              <span>Kelola Kamar &amp; Harga ({rooms.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={openCreateRoom}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-amber-500/20 cursor-pointer"
          >
            <Plus size={15} />
            <span>Tambah Kamar Transit</span>
          </button>
        </div>

        {/* TAB 1: BOOKINGS */}
        {activeTab === 'bookings' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 bg-[#0e1424] border border-white/10 rounded-2xl p-3">
              <div className="relative flex items-center bg-white/[0.05] rounded-xl px-3 py-2">
                <Search size={14} className="text-slate-400 mr-2 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari kode, nama, WA, kamar..."
                  className="w-full bg-transparent text-xs text-white focus:outline-none"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white focus:outline-none"
              >
                <option value="all" className="bg-[#0e1424]">Semua Status</option>
                <option value="pending" className="bg-[#0e1424]">Pending</option>
                <option value="confirmed" className="bg-[#0e1424]">Dikonfirmasi</option>
                <option value="checked_in" className="bg-[#0e1424]">Check-In</option>
                <option value="checked_out" className="bg-[#0e1424]">Check-Out</option>
                <option value="cancelled" className="bg-[#0e1424]">Dibatalkan</option>
              </select>

              <select
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white focus:outline-none"
              >
                <option value="all" className="bg-[#0e1424]">Semua Pembayaran</option>
                <option value="unpaid" className="bg-[#0e1424]">Belum Bayar</option>
                <option value="paid" className="bg-[#0e1424]">Lunas</option>
              </select>

              <select
                value={durationFilter}
                onChange={(e) => setDurationFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white focus:outline-none"
              >
                <option value="all" className="bg-[#0e1424]">Semua Durasi</option>
                <option value="3" className="bg-[#0e1424]">3 Jam</option>
                <option value="6" className="bg-[#0e1424]">6 Jam</option>
                <option value="12" className="bg-[#0e1424]">12 Jam</option>
                <option value="24" className="bg-[#0e1424]">24 Jam</option>
              </select>
            </div>

            {bookings.length === 0 ? (
              <div className="py-16 text-center bg-[#0e1424] border border-white/10 rounded-3xl p-6">
                <CalendarCheck size={34} className="text-slate-600 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-300">Belum ada pesanan transit</p>
                <p className="text-xs text-slate-500 mt-1">
                  Pesanan baru dari halaman /transit akan otomatis muncul di sini.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {bookings.map((b) => {
                  const meta = STATUS_META[b.status] || STATUS_META.pending;
                  const cleanPhone = String(b.guest_phone || '').replace(/[^0-9]/g, '').replace(/^0/, '62');
                  return (
                    <div
                      key={b.id}
                      className="bg-[#0e1424] border border-white/10 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-white/10 text-amber-300">
                            {b.reference}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.cls}`}>
                            {meta.label}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              b.payment_status === 'paid'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                            }`}
                          >
                            {b.payment_status === 'paid' ? 'LUNAS' : 'BELUM BAYAR'}
                          </span>
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300">
                            {b.duration_hours} JAM
                          </span>
                        </div>

                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <h3 className="text-sm font-bold text-white">{b.guest_name}</h3>
                          <span className="text-xs text-slate-400">{b.guest_phone}</span>
                          <span className="text-xs text-amber-400 font-bold">{formatRp(b.amount)}</span>
                        </div>

                        <p className="text-xs text-slate-300">
                          <strong>{b.room_name}</strong> • Check-In:{' '}
                          <strong className="text-white">
                            {b.check_in_date} {b.check_in_time}
                          </strong>
                          {b.check_out_at ? ` → Out: ${b.check_out_at}` : ''}
                        </p>
                        {b.notes && <p className="text-[11px] text-slate-400 italic">Catatan: {b.notes}</p>}
                      </div>

                      {/* Quick Actions */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            handleBookingUpdate(b, {
                              payment_status: b.payment_status === 'paid' ? 'unpaid' : 'paid',
                            })
                          }
                          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                            b.payment_status === 'paid'
                              ? 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                              : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                          }`}
                        >
                          {b.payment_status === 'paid' ? 'Set Unpaid' : 'Tandai Lunas'}
                        </button>

                        {b.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleBookingUpdate(b, { status: 'confirmed' })}
                            className="px-2.5 py-1.5 rounded-xl bg-sky-500/20 border border-sky-500/40 text-sky-300 text-[11px] font-bold cursor-pointer hover:bg-sky-500/30"
                          >
                            Konfirmasi
                          </button>
                        )}
                        {(b.status === 'pending' || b.status === 'confirmed') && (
                          <button
                            type="button"
                            onClick={() => handleBookingUpdate(b, { status: 'checked_in' })}
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-[11px] font-black cursor-pointer hover:bg-emerald-400"
                          >
                            Check-In
                          </button>
                        )}
                        {b.status === 'checked_in' && (
                          <button
                            type="button"
                            onClick={() => handleBookingUpdate(b, { status: 'checked_out' })}
                            className="px-2.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-[11px] font-black cursor-pointer hover:bg-amber-300"
                          >
                            Check-Out
                          </button>
                        )}
                        {b.status !== 'cancelled' && b.status !== 'checked_out' && (
                          <button
                            type="button"
                            onClick={() => handleBookingUpdate(b, { status: 'cancelled' })}
                            className="p-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                            title="Batalkan Pesanan"
                          >
                            <XCircle size={15} />
                          </button>
                        )}
                        {cleanPhone && (
                          <a
                            href={`https://wa.me/${cleanPhone}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25"
                            title="Chat WhatsApp Tamu"
                          >
                            <MessageCircle size={15} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteBooking(b)}
                          className="p-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                          title="Hapus Pesanan"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: ROOMS */}
        {activeTab === 'rooms' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {rooms.map((room) => (
              <div
                key={room.id}
                className="bg-[#0e1424] border border-white/10 rounded-3xl overflow-hidden flex flex-col"
              >
                <div className="relative h-44 bg-slate-900">
                  <img
                    src={
                      room.image ||
                      'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=900&q=80'
                    }
                    alt={room.name}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-black ${
                        room.is_available
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-rose-500 text-white'
                      }`}
                    >
                      {room.is_available ? 'TERSEDIA' : 'PENUH / NONAKTIF'}
                    </span>
                    {room.is_featured && (
                      <span className="px-2 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center gap-0.5">
                        <Sparkles size={10} />
                        Featured
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col">
                  <h3 className="text-sm font-bold text-white">{room.name}</h3>
                  <p className="text-[11px] text-slate-400 mb-3">
                    {room.location} • {room.room_type}
                  </p>

                  <div className="grid grid-cols-2 gap-1.5 text-[11px] mb-4">
                    <div className="p-2 rounded-xl bg-white/[0.04] border border-white/5">
                      <span className="text-slate-400 block text-[10px]">3 Jam</span>
                      <strong className="text-amber-300">{formatRp(room.price_3h)}</strong>
                    </div>
                    <div className="p-2 rounded-xl bg-white/[0.04] border border-white/5">
                      <span className="text-slate-400 block text-[10px]">6 Jam</span>
                      <strong className="text-amber-300">{formatRp(room.price_6h)}</strong>
                    </div>
                    <div className="p-2 rounded-xl bg-white/[0.04] border border-white/5">
                      <span className="text-slate-400 block text-[10px]">12 Jam</span>
                      <strong className="text-amber-300">{formatRp(room.price_12h)}</strong>
                    </div>
                    <div className="p-2 rounded-xl bg-white/[0.04] border border-white/5">
                      <span className="text-slate-400 block text-[10px]">24 Jam</span>
                      <strong className="text-amber-300">{formatRp(room.price_24h)}</strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 mt-auto pt-3 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => handleToggleRoomAvailable(room)}
                      className={`flex-1 py-2 rounded-xl text-[11px] font-bold border cursor-pointer ${
                        room.is_available
                          ? 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                          : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      {room.is_available ? 'Tandai Penuh' : 'Aktifkan'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditRoom(room)}
                      className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                      title="Edit Kamar"
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRoom(room)}
                      className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                      title="Hapus Kamar"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* ADD / EDIT ROOM MODAL */}
      <AnimatePresence>
        {roomModalOpen && (
          <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-[#0e1424] border border-white/15 rounded-3xl p-5 sm:p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
                <h2 className="text-base font-bold text-white">
                  {editingRoom ? 'Edit Kamar Transit' : 'Tambah Kamar Transit Baru'}
                </h2>
                <button
                  type="button"
                  onClick={() => setRoomModalOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSaveRoom} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Nama Kamar *</label>
                    <input
                      type="text"
                      required
                      value={roomForm.name}
                      onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })}
                      placeholder="Suite Transit 101 — Greenville"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Tipe Kamar</label>
                    <input
                      type="text"
                      value={roomForm.room_type}
                      onChange={(e) => setRoomForm({ ...roomForm, room_type: e.target.value })}
                      placeholder="Deluxe Queen / Studio"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Lokasi / Area</label>
                    <input
                      type="text"
                      value={roomForm.location}
                      onChange={(e) => setRoomForm({ ...roomForm, location: e.target.value })}
                      placeholder="Jakarta Barat"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Nomor WhatsApp Admin</label>
                    <input
                      type="text"
                      value={roomForm.whatsapp_number}
                      onChange={(e) => setRoomForm({ ...roomForm, whatsapp_number: e.target.value })}
                      placeholder="6281234567890"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-300 block mb-1">Alamat Lengkap</label>
                  <input
                    type="text"
                    value={roomForm.address}
                    onChange={(e) => setRoomForm({ ...roomForm, address: e.target.value })}
                    placeholder="Jl. ..."
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                {/* 4 Package Prices */}
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25">
                  <p className="text-[11px] font-black text-amber-300 uppercase tracking-wider mb-2.5">
                    Tarif Paket Transit (Rupiah)
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold text-slate-300 block mb-1">3 Jam</label>
                      <input
                        type="number"
                        min={0}
                        value={roomForm.price_3h}
                        onChange={(e) => setRoomForm({ ...roomForm, price_3h: Number(e.target.value) })}
                        className="w-full px-2.5 py-2 rounded-xl bg-black/40 border border-white/10 text-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-300 block mb-1">6 Jam</label>
                      <input
                        type="number"
                        min={0}
                        value={roomForm.price_6h}
                        onChange={(e) => setRoomForm({ ...roomForm, price_6h: Number(e.target.value) })}
                        className="w-full px-2.5 py-2 rounded-xl bg-black/40 border border-white/10 text-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-300 block mb-1">12 Jam</label>
                      <input
                        type="number"
                        min={0}
                        value={roomForm.price_12h}
                        onChange={(e) => setRoomForm({ ...roomForm, price_12h: Number(e.target.value) })}
                        className="w-full px-2.5 py-2 rounded-xl bg-black/40 border border-white/10 text-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-300 block mb-1">24 Jam</label>
                      <input
                        type="number"
                        min={0}
                        value={roomForm.price_24h}
                        onChange={(e) => setRoomForm({ ...roomForm, price_24h: Number(e.target.value) })}
                        className="w-full px-2.5 py-2 rounded-xl bg-black/40 border border-white/10 text-white font-bold"
                      />
                    </div>
                  </div>
                </div>

                {/* Specs */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Kapasitas (Orang)</label>
                    <input
                      type="number"
                      min={1}
                      value={roomForm.capacity}
                      onChange={(e) => setRoomForm({ ...roomForm, capacity: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Luas (m²)</label>
                    <input
                      type="number"
                      min={1}
                      value={roomForm.size_sqm}
                      onChange={(e) => setRoomForm({ ...roomForm, size_sqm: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Urutan</label>
                    <input
                      type="number"
                      value={roomForm.sort_order}
                      onChange={(e) => setRoomForm({ ...roomForm, sort_order: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                </div>

                {/* Image URL + File Upload */}
                <div>
                  <label className="font-bold text-slate-300 block mb-1">Foto Kamar (URL atau Upload)</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={roomForm.image}
                      onChange={(e) => setRoomForm({ ...roomForm, image: e.target.value })}
                      placeholder="https://... atau upload file"
                      className="flex-1 px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                    <label className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-amber-300 font-bold flex items-center gap-1.5 cursor-pointer shrink-0">
                      {uploadingImg ? <RefreshCw size={14} className="animate-spin" /> : <Upload size={14} />}
                      <span>Upload</span>
                      <input type="file" accept="image/*" onChange={handleImageFileChange} className="hidden" />
                    </label>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-300 block mb-1">Fasilitas (pisahkan dengan koma)</label>
                  <input
                    type="text"
                    value={roomForm.facilitiesText}
                    onChange={(e) => setRoomForm({ ...roomForm, facilitiesText: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-300 block mb-1">Deskripsi</label>
                  <textarea
                    rows={3}
                    value={roomForm.description}
                    onChange={(e) => setRoomForm({ ...roomForm, description: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                  />
                </div>

                <div className="flex items-center gap-5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={roomForm.is_available}
                      onChange={(e) => setRoomForm({ ...roomForm, is_available: e.target.checked })}
                      className="accent-amber-400"
                    />
                    <span className="font-bold text-slate-200">Tersedia untuk dipesan</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={roomForm.is_featured}
                      onChange={(e) => setRoomForm({ ...roomForm, is_featured: e.target.checked })}
                      className="accent-amber-400"
                    />
                    <span className="font-bold text-slate-200">Tandai Favorit</span>
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setRoomModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-white/5 text-slate-300 font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingRoom}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {savingRoom ? <RefreshCw size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                    <span>{editingRoom ? 'Simpan Perubahan' : 'Simpan Kamar'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
