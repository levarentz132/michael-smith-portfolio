import React, { useEffect, useState, useCallback, useMemo } from 'react';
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
  Eye,
  EyeOff,
  LayoutGrid,
  BarChart3,
  Users,
  KeyRound,
  Wrench,
  Printer,
  Download,
  UserPlus,
  LogIn,
  SprayCan,
  PlusCircle,
  Receipt,
  History,
} from 'lucide-react';
import {
  getTransitAdminSession,
  saveTransitAdminSession,
  clearTransitAdminSession,
  loginTransitAdmin,
  fetchTransitAdminMe,
  fetchTransitRooms,
  createTransitRoom,
  updateTransitRoom,
  updateTransitRoomStatus,
  deleteTransitRoom,
  uploadTransitRoomImage,
  fetchTransitBookings,
  createFrontDeskWalkIn,
  updateTransitBooking,
  deleteTransitBooking,
  fetchTransitAdminStats,
  fetchTransitReports,
  fetchTransitAdminUsers,
  createTransitAdminUser,
  updateTransitAdminUser,
  deleteTransitAdminUser,
  fetchTransitBranches,
  createTransitBranch,
  updateTransitBranch,
  deleteTransitBranch,
  fetchTransitPricingRules,
  createTransitPricingRule,
  updateTransitPricingRule,
  deleteTransitPricingRule,
  resolveDynamicTransitPrice,
  type TransitAdminSession,
  type TransitRoom,
  type TransitBooking,
  type TransitAdminStats,
  type TransitReportData,
  type TransitAdminUser,
  type TransitBranch,
  type TransitPricingRule,
  type RoomHousekeepingStatus,
} from '../transitApi';

function formatRp(n: number | undefined | null): string {
  if (!n || isNaN(n)) return 'Rp 0';
  return `Rp ${Number(n).toLocaleString('id-ID')}`;
}

function todayStr(): string {
  const d = new Date();
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function daysAgoStr(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function currentTimeStr(): string {
  const d = new Date();
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type DashboardTab = 'front_office' | 'reservations' | 'history' | 'rooms' | 'reports' | 'admins';

const STATUS_META: Record<TransitBooking['status'], { label: string; cls: string }> = {
  pending: { label: 'Pending', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  confirmed: { label: 'Confirmed', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  checked_in: { label: 'In-House (Check-In)', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  checked_out: { label: 'Checked-Out', cls: 'bg-slate-500/20 text-slate-300 border-slate-500/30' },
  cancelled: { label: 'Cancelled', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
};

const ROOM_STATUS_META: Record<
  RoomHousekeepingStatus,
  { label: string; badgeCls: string; borderCls: string; dotCls: string }
> = {
  available: {
    label: 'Ready / Clean',
    badgeCls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    borderCls: 'border-emerald-500/30 hover:border-emerald-400/60',
    dotCls: 'bg-emerald-400',
  },
  occupied: {
    label: 'Occupied (In-House)',
    badgeCls: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    borderCls: 'border-sky-500/40 hover:border-sky-400/70',
    dotCls: 'bg-sky-400',
  },
  dirty: {
    label: 'Dirty (Housekeeping)',
    badgeCls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    borderCls: 'border-amber-500/40 hover:border-amber-400/70',
    dotCls: 'bg-amber-400',
  },
  maintenance: {
    label: 'Maintenance / OOO',
    badgeCls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    borderCls: 'border-rose-500/30 hover:border-rose-400/60',
    dotCls: 'bg-rose-400',
  },
};

const EMPTY_ROOM_FORM = {
  branch_id: '' as string | number,
  room_code: '',
  room_status: 'available' as RoomHousekeepingStatus,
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

const EMPTY_WALKIN_FORM = {
  room_id: 0,
  guest_name: '',
  guest_phone: '',
  guest_email: '',
  guest_id_number: '',
  duration_hours: 3 as 3 | 6 | 12 | 24,
  check_in_date: todayStr(),
  check_in_time: currentTimeStr(),
  payment_method: 'qris',
  payment_status: 'paid' as 'paid' | 'unpaid',
  status: 'checked_in' as 'pending' | 'confirmed' | 'checked_in',
  source: 'walk_in' as 'walk_in' | 'whatsapp' | 'phone',
  notes: '',
  custom_amount: '' as string | number,
  promo_reason: '',
};

const EMPTY_ADMIN_FORM = {
  username: '',
  name: '',
  email: '',
  role: 'admin' as 'owner' | 'admin' | 'cashier',
  branch_id: '' as string | number,
  password: '',
  is_active: true,
};

const EMPTY_PRICING_FORM = {
  name: '',
  branch_id: '' as string | number,
  room_id: '' as string | number,
  day_type: 'all' as 'all' | 'weekday' | 'weekend',
  start_time: '18:00',
  end_time: '06:00',
  price_3h: '' as string | number,
  price_6h: '' as string | number,
  price_12h: '' as string | number,
  price_24h: '' as string | number,
  priority: 10,
  is_active: true,
};

export const TransitDashboardPage: React.FC = () => {
  const [adminSession, setAdminSession] = useState<TransitAdminSession | null>(() =>
    getTransitAdminSession()
  );

  // Login form
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Navigation & global data
  const [activeTab, setActiveTab] = useState<DashboardTab>('front_office');
  const [stats, setStats] = useState<TransitAdminStats | null>(null);
  const [rooms, setRooms] = useState<TransitRoom[]>([]);
  const [bookings, setBookings] = useState<TransitBooking[]>([]);
  const [adminUsers, setAdminUsers] = useState<TransitAdminUser[]>([]);
  const [branches, setBranches] = useState<TransitBranch[]>([]);
  const [pricingRules, setPricingRules] = useState<TransitPricingRule[]>([]);
  const [pricingModalOpen, setPricingModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<TransitPricingRule | null>(null);
  const [pricingForm, setPricingForm] = useState(EMPTY_PRICING_FORM);
  const [savingRule, setSavingRule] = useState(false);
  const [branchPriceDrafts, setBranchPriceDrafts] = useState<
    Record<string, { price_3h: number; price_6h: number; price_12h: number; price_24h: number }>
  >({});
  const [branchWaDrafts, setBranchWaDrafts] = useState<Record<string, string>>({});
  const [savingBranchPriceKey, setSavingBranchPriceKey] = useState<string | null>(null);
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('all');
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchCity, setNewBranchCity] = useState('Jakarta Barat');
  const [savingBranch, setSavingBranch] = useState(false);
  const [reportData, setReportData] = useState<TransitReportData | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Reservation & History filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [durationFilter, setDurationFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [promoReasonFilter, setPromoReasonFilter] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | 'checked_out' | 'cancelled'>('all');
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const [historyPromoReasonFilter, setHistoryPromoReasonFilter] = useState('');
  const [uploadingBranchImageKey, setUploadingBranchImageKey] = useState<string | null>(null);

  // Report date & time range
  const [reportStart, setReportStart] = useState(() => daysAgoStr(30));
  const [reportEnd, setReportEnd] = useState(() => todayStr());
  const [reportStartTime, setReportStartTime] = useState('00:00');
  const [reportEndTime, setReportEndTime] = useState('23:59');

  // Modals
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<TransitRoom | null>(null);
  const [roomForm, setRoomForm] = useState(EMPTY_ROOM_FORM);
  const [savingRoom, setSavingRoom] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);

  const [walkInModalOpen, setWalkInModalOpen] = useState(false);
  const [walkInForm, setWalkInForm] = useState(EMPTY_WALKIN_FORM);
  const [savingWalkIn, setSavingWalkIn] = useState(false);

  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<TransitAdminUser | null>(null);
  const [adminForm, setAdminForm] = useState(EMPTY_ADMIN_FORM);
  const [savingAdmin, setSavingAdmin] = useState(false);

  const [receiptBooking, setReceiptBooking] = useState<TransitBooking | null>(null);
  const [historyRoom, setHistoryRoom] = useState<TransitRoom | null>(null);
  const [checkInModalBooking, setCheckInModalBooking] = useState<TransitBooking | null>(null);
  const [checkInDateInput, setCheckInDateInput] = useState<string>('');
  const [checkInTimeInput, setCheckInTimeInput] = useState<string>('');
  const [savingCheckIn, setSavingCheckIn] = useState<boolean>(false);
  const [extendTimeBooking, setExtendTimeBooking] = useState<TransitBooking | null>(null);
  const [extendTimeHours, setExtendTimeHours] = useState<number>(3);
  const [savingExtendTime, setSavingExtendTime] = useState(false);

  // Admin-Only Edit History / Payment Modal
  const [editingHistoryBooking, setEditingHistoryBooking] = useState<TransitBooking | null>(null);
  const [savingHistoryEdit, setSavingHistoryEdit] = useState(false);
  const [historyEditForm, setHistoryEditForm] = useState({
    guest_name: '',
    guest_phone: '',
    guest_email: '',
    guest_id_number: '',
    amount: 0,
    payment_method: 'qris',
    payment_status: 'paid' as TransitBooking['payment_status'],
    status: 'checked_out' as TransitBooking['status'],
    duration_hours: 3,
    check_in_date: '',
    check_in_time: '',
    check_out_at: '',
    promo_reason: '',
    notes: '',
  });

  const openEditHistoryBooking = (b: TransitBooking) => {
    if (!isManager) return;
    setEditingHistoryBooking(b);
    setHistoryEditForm({
      guest_name: b.guest_name || '',
      guest_phone: b.guest_phone || '',
      guest_email: b.guest_email || '',
      guest_id_number: b.guest_id_number || '',
      amount: Number(b.amount || 0),
      payment_method: b.payment_method || 'qris',
      payment_status: b.payment_status || 'paid',
      status: b.status || 'checked_out',
      duration_hours: Number(b.duration_hours || 3),
      check_in_date: b.check_in_date || '',
      check_in_time: b.check_in_time || '',
      check_out_at: b.check_out_at || '',
      promo_reason: b.promo_reason || '',
      notes: b.notes || '',
    });
  };

  const handleSaveHistoryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminSession?.token || !editingHistoryBooking || !isManager) return;
    setSavingHistoryEdit(true);
    try {
      await updateTransitBooking(adminSession.token, editingHistoryBooking.id, {
        guest_name: historyEditForm.guest_name.trim(),
        guest_phone: historyEditForm.guest_phone.trim(),
        guest_email: historyEditForm.guest_email.trim() || null,
        guest_id_number: historyEditForm.guest_id_number.trim() || null,
        amount: Number(historyEditForm.amount || 0),
        payment_method: historyEditForm.payment_method,
        payment_status: historyEditForm.payment_status,
        status: historyEditForm.status,
        duration_hours: Number(historyEditForm.duration_hours || 3),
        check_in_date: historyEditForm.check_in_date,
        check_in_time: historyEditForm.check_in_time,
        check_out_at: historyEditForm.check_out_at.trim() || null,
        promo_reason: historyEditForm.promo_reason.trim() || null,
        notes: historyEditForm.notes.trim() || null,
      });
      showToast(`Riwayat transaksi ${editingHistoryBooking.reference} berhasil diperbarui.`);
      setEditingHistoryBooking(null);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal memperbarui riwayat transaksi.');
    } finally {
      setSavingHistoryEdit(false);
    }
  };

  const openExtendTimeModal = (booking: TransitBooking) => {
    setExtendTimeBooking(booking);
    setExtendTimeHours(3);
  };

  const handleConfirmExtendTime = async () => {
    if (!extendTimeBooking || !extendTimeHours || extendTimeHours <= 0) return;
    setSavingExtendTime(true);
    try {
      await handleBookingUpdate(extendTimeBooking, { extend_hours: extendTimeHours });
      setExtendTimeBooking(null);
    } finally {
      setSavingExtendTime(false);
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const handleLogout = () => {
    clearTransitAdminSession();
    setAdminSession(null);
  };

  const isManager = adminSession
    ? ['owner', 'admin'].includes(String(adminSession.admin.role || '').toLowerCase())
    : false;

  const effectiveBranchFilter = adminSession?.admin.branch_id
    ? String(adminSession.admin.branch_id)
    : selectedBranchFilter;

  const loadAllData = useCallback(async () => {
    if (!adminSession?.token) return;
    setLoadingData(true);
    try {
      // Sync live admin role & branch assignment from DB so branch restrictions take effect immediately
      let activeBranchId = adminSession.admin.branch_id ? Number(adminSession.admin.branch_id) : null;
      try {
        const meRes = await fetchTransitAdminMe(adminSession.token);
        if (meRes?.admin) {
          const liveBranchId = meRes.admin.branch_id ? Number(meRes.admin.branch_id) : null;
          const liveBranchName = meRes.admin.branch_name || null;
          const liveRole = meRes.admin.role || adminSession.admin.role;
          activeBranchId = liveBranchId;
          if (
            liveBranchId !== (adminSession.admin.branch_id ? Number(adminSession.admin.branch_id) : null) ||
            liveBranchName !== (adminSession.admin.branch_name || null) ||
            liveRole !== adminSession.admin.role
          ) {
            const updatedSession: TransitAdminSession = {
              ...adminSession,
              admin: {
                ...adminSession.admin,
                role: liveRole,
                branch_id: liveBranchId,
                branch_name: liveBranchName,
              },
            };
            saveTransitAdminSession(updatedSession);
            setAdminSession(updatedSession);
          }
        }
      } catch (meErr: any) {
        if (String(meErr?.message || '').toLowerCase().includes('sesi admin')) {
          handleLogout();
          return;
        }
      }

      const branchParam = activeBranchId
        ? String(activeBranchId)
        : effectiveBranchFilter !== 'all'
          ? effectiveBranchFilter
          : undefined;
      const results = await Promise.allSettled([
        fetchTransitAdminStats(adminSession.token, branchParam),
        fetchTransitRooms(true, adminSession.token, branchParam),
        fetchTransitBookings(adminSession.token, {
          status: statusFilter,
          payment_status: paymentFilter,
          duration_hours: durationFilter,
          search: searchQuery,
          branch_id: branchParam,
        }),
        isManager ? fetchTransitAdminUsers(adminSession.token) : Promise.resolve([]),
        isManager
          ? fetchTransitReports(adminSession.token, {
              start_date: reportStart || undefined,
              end_date: reportEnd || undefined,
              start_time: reportStartTime || undefined,
              end_time: reportEndTime || undefined,
              branch_id: branchParam,
            })
          : Promise.resolve(null),
        fetchTransitBranches(adminSession.token),
        fetchTransitPricingRules(adminSession.token, branchParam),
      ]);

      const authError = results.find(
        (r): r is PromiseRejectedResult =>
          r.status === 'rejected' &&
          String(r.reason?.message || '').toLowerCase().includes('sesi admin')
      );
      if (authError) {
        handleLogout();
        return;
      }

      if (results[0].status === 'fulfilled') setStats(results[0].value);
      if (results[1].status === 'fulfilled') {
        const fetchedRooms = results[1].value;
        setRooms(
          activeBranchId
            ? fetchedRooms.filter((r) => Number(r.branch_id) === activeBranchId)
            : fetchedRooms
        );
      }
      if (results[2].status === 'fulfilled') setBookings(results[2].value);
      if (results[3].status === 'fulfilled') setAdminUsers(results[3].value);
      if (results[4].status === 'fulfilled' && results[4].value) setReportData(results[4].value);
      if (results[5].status === 'fulfilled') {
        const fetchedBranches = results[5].value;
        setBranches(
          activeBranchId
            ? fetchedBranches.filter((b) => Number(b.id) === activeBranchId)
            : fetchedBranches
        );
      }
      if (results[6].status === 'fulfilled') setPricingRules(results[6].value);

      const firstErr = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (firstErr) {
        showToast(firstErr.reason?.message || 'Sebagian data gagal dimuat.');
      }
    } finally {
      setLoadingData(false);
    }
  }, [adminSession?.token, isManager, effectiveBranchFilter, statusFilter, paymentFilter, durationFilter, searchQuery, reportStart, reportEnd, reportStartTime, reportEndTime]);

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

  // Map room_id -> active checked-in booking for Front Office live rack
  const activeBookingByRoomId = useMemo(() => {
    const map = new Map<number, TransitBooking>();
    bookings.forEach((b) => {
      if (b.status === 'checked_in' && b.room_id) {
        if (!map.has(b.room_id)) map.set(b.room_id, b);
      }
    });
    return map;
  }, [bookings]);

  const roomStatusCounts = useMemo(() => {
    const counts = { available: 0, occupied: 0, dirty: 0, maintenance: 0 };
    rooms.forEach((r) => {
      const st: RoomHousekeepingStatus = activeBookingByRoomId.has(r.id)
        ? 'occupied'
        : (r.room_status || (r.is_available ? 'available' : 'maintenance'));
      counts[st] = (counts[st] || 0) + 1;
    });
    return counts;
  }, [rooms, activeBookingByRoomId]);

  // Group rooms by branch for Front Office grouped table view
  const groupedRoomsByBranch = useMemo(() => {
    const groups = new Map<string, { key: string; name: string; branchId: number | null; rooms: TransitRoom[] }>();
    rooms.forEach((r) => {
      const key = r.branch_id ? `branch-${r.branch_id}` : 'branch-unassigned';
      const name = r.branch_name || (r.branch_id ? `Cabang #${r.branch_id}` : 'Cabang Lainnya / Umum');
      if (!groups.has(key)) {
        groups.set(key, { key, name, branchId: r.branch_id ?? null, rooms: [] });
      }
      groups.get(key)!.rooms.push(r);
    });
    return Array.from(groups.values()).sort((a, b) => {
      if (a.branchId === null && b.branchId !== null) return 1;
      if (a.branchId !== null && b.branchId === null) return -1;
      return (a.branchId || 0) - (b.branchId || 0);
    });
  }, [rooms]);

  // --- Walk-In / Front Desk Booking ---
  const openWalkInModal = (preselectedRoomId?: number) => {
    const defaultRoom = preselectedRoomId || rooms.find((r) => r.is_available)?.id || rooms[0]?.id || 0;
    setWalkInForm({
      ...EMPTY_WALKIN_FORM,
      room_id: defaultRoom,
      check_in_date: todayStr(),
      check_in_time: currentTimeStr(),
    });
    setWalkInModalOpen(true);
  };

  const handleSaveWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminSession?.token || !walkInForm.room_id) return;
    setSavingWalkIn(true);
    try {
      await createFrontDeskWalkIn(adminSession.token, {
        ...walkInForm,
        custom_amount: walkInForm.custom_amount !== '' ? Number(walkInForm.custom_amount) : null,
        promo_reason: walkInForm.promo_reason.trim() || undefined,
      });
      showToast(
        walkInForm.status === 'checked_in'
          ? 'Tamu berhasil Check-In!'
          : 'Reservasi baru berhasil dicatat.'
      );
      setWalkInModalOpen(false);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal menyimpan reservasi.');
    } finally {
      setSavingWalkIn(false);
    }
  };

  // --- Room Management ---
  const openCreateRoom = () => {
    setEditingRoom(null);
    setRoomForm({
      ...EMPTY_ROOM_FORM,
      branch_id: adminSession?.admin.branch_id || (selectedBranchFilter !== 'all' ? selectedBranchFilter : ''),
      room_code: `TR-${String(rooms.length + 1).padStart(3, '0')}`,
    });
    setRoomModalOpen(true);
  };

  const openEditRoom = (room: TransitRoom) => {
    setEditingRoom(room);
    setRoomForm({
      branch_id: room.branch_id || '',
      room_code: room.room_code || `TR-${String(room.id).padStart(3, '0')}`,
      room_status: room.room_status || 'available',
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

  const handleBranchImageUpload = async (
    group: { key: string; name: string; branchId: number | null; rooms: TransitRoom[] },
    file: File
  ) => {
    if (!adminSession?.token || group.rooms.length === 0) return;
    setUploadingBranchImageKey(group.key);
    try {
      const url = await uploadTransitRoomImage(file);
      await Promise.all(
        group.rooms.map((room) =>
          updateTransitRoom(adminSession.token, room.id, {
            ...room,
            image: url,
            images: Array.from(new Set([url, ...(Array.isArray(room.images) ? room.images : [])])),
          })
        )
      );
      showToast(`Foto ${group.name} berhasil diterapkan ke ${group.rooms.length} kamar.`);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal mengunggah foto cabang.');
    } finally {
      setUploadingBranchImageKey(null);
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
        branch_id: roomForm.branch_id ? Number(roomForm.branch_id) : null,
        room_code: roomForm.room_code.trim(),
        room_status: roomForm.room_status,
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

  const handleChangeRoomStatus = async (room: TransitRoom, nextStatus: RoomHousekeepingStatus) => {
    if (!adminSession?.token) return;
    try {
      await updateTransitRoomStatus(
        adminSession.token,
        room.id,
        nextStatus,
        nextStatus !== 'maintenance'
      );
      showToast(`Status ${room.room_code || room.name} → ${ROOM_STATUS_META[nextStatus].label}`);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal mengubah status kamar.');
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

  const getBranchPriceDraft = (group: { key: string; rooms: TransitRoom[] }) => {
    if (branchPriceDrafts[group.key]) return branchPriceDrafts[group.key];
    const sample = group.rooms[0];
    return {
      price_3h: sample?.price_3h ?? 0,
      price_6h: sample?.price_6h ?? 0,
      price_12h: sample?.price_12h ?? 0,
      price_24h: sample?.price_24h ?? 0,
    };
  };

  const hasBranchPriceMismatch = (group: { rooms: TransitRoom[] }) => {
    if (group.rooms.length <= 1) return false;
    const first = group.rooms[0];
    return group.rooms.some(
      (r) =>
        Number(r.price_3h) !== Number(first.price_3h) ||
        Number(r.price_6h) !== Number(first.price_6h) ||
        Number(r.price_12h) !== Number(first.price_12h) ||
        Number(r.price_24h) !== Number(first.price_24h)
    );
  };

  const getBranchCurrentWa = (group: { key: string; rooms: TransitRoom[] }) => {
    const branchId = group.rooms[0]?.branch_id ? Number(group.rooms[0].branch_id) : null;
    const branchObj = branchId ? branches.find((b) => Number(b.id) === branchId) : null;
    const branchPhone = String(branchObj?.phone || '').trim();
    const roomWa = String(group.rooms[0]?.whatsapp_number || '').trim();
    return branchPhone || roomWa || '';
  };

  const getBranchWaDraft = (group: { key: string; rooms: TransitRoom[] }) => {
    if (branchWaDrafts[group.key] !== undefined) return branchWaDrafts[group.key];
    return getBranchCurrentWa(group);
  };

  const isBranchWaDirty = (group: { key: string; rooms: TransitRoom[] }) => {
    if (branchWaDrafts[group.key] === undefined) return false;
    return branchWaDrafts[group.key].trim() !== getBranchCurrentWa(group).trim();
  };

  const isBranchPriceDirty = (group: { key: string; rooms: TransitRoom[] }) => {
    if (isBranchWaDirty(group)) return true;
    const d = branchPriceDrafts[group.key];
    if (!d) return hasBranchPriceMismatch(group);
    return group.rooms.some(
      (r) =>
        Number(d.price_3h) !== Number(r.price_3h) ||
        Number(d.price_6h) !== Number(r.price_6h) ||
        Number(d.price_12h) !== Number(r.price_12h) ||
        Number(d.price_24h) !== Number(r.price_24h)
    );
  };

  const updateBranchPriceDraftField = (
    group: { key: string; rooms: TransitRoom[] },
    field: 'price_3h' | 'price_6h' | 'price_12h' | 'price_24h',
    value: number
  ) => {
    const cur = getBranchPriceDraft(group);
    setBranchPriceDrafts((prev) => ({
      ...prev,
      [group.key]: { ...cur, [field]: value },
    }));
  };

  const handleSaveBranchPrice = async (group: { key: string; name: string; rooms: TransitRoom[] }) => {
    if (!adminSession?.token || group.rooms.length === 0) return;
    const d = getBranchPriceDraft(group);
    const waDraft = getBranchWaDraft(group).trim();
    const waChanged = isBranchWaDirty(group);
    const branchId = group.rooms[0]?.branch_id ? Number(group.rooms[0].branch_id) : null;

    setSavingBranchPriceKey(group.key);
    try {
      if (waChanged && branchId) {
        await updateTransitBranch(adminSession.token, branchId, { phone: waDraft });
      }
      await Promise.all(
        group.rooms.map((room) =>
          updateTransitRoom(adminSession.token, room.id, {
            price_3h: Number(d.price_3h || 0),
            price_6h: Number(d.price_6h || 0),
            price_12h: Number(d.price_12h || 0),
            price_24h: Number(d.price_24h || 0),
            ...(waChanged && waDraft ? { whatsapp_number: waDraft } : {}),
          })
        )
      );
      setBranchPriceDrafts((prev) => {
        const next = { ...prev };
        delete next[group.key];
        return next;
      });
      setBranchWaDrafts((prev) => {
        const next = { ...prev };
        delete next[group.key];
        return next;
      });
      showToast(
        waChanged
          ? `Tarif & WhatsApp (${waDraft || '-'}) untuk ${group.name} berhasil diperbarui.`
          : `Tarif ${group.rooms.length} kamar di ${group.name} berhasil diperbarui.`
      );
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal menyimpan pengaturan cabang.');
    } finally {
      setSavingBranchPriceKey(null);
    }
  };

  // --- Booking Workflow Actions ---
  const openCheckInModal = (booking: TransitBooking) => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const nowDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const nowTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

    // If booking is already checked_in, default to its current check-in time;
    // otherwise if guest is checking in early (now < scheduled), default to actual current time
    let defaultDate = booking.check_in_date || nowDate;
    let defaultTime = booking.check_in_time || nowTime;
    if (booking.status !== 'checked_in') {
      const scheduled = new Date(`${booking.check_in_date}T${booking.check_in_time}:00`);
      if (!isNaN(scheduled.getTime()) && now.getTime() < scheduled.getTime()) {
        defaultDate = nowDate;
        defaultTime = nowTime;
      }
    }

    setCheckInDateInput(defaultDate);
    setCheckInTimeInput(defaultTime);
    setCheckInModalBooking(booking);
  };

  const computeProjectedCheckOut = (dateStr: string, timeStr: string, durationHours: number): string => {
    if (!dateStr || !timeStr) return '-';
    const dt = new Date(`${dateStr}T${timeStr}:00`);
    if (isNaN(dt.getTime())) return '-';
    const end = new Date(dt.getTime() + Number(durationHours || 3) * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())} ${pad(end.getHours())}:${pad(end.getMinutes())}`;
  };

  const handleConfirmCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminSession?.token || !checkInModalBooking) return;
    setSavingCheckIn(true);
    try {
      const isAlreadyCheckedIn = checkInModalBooking.status === 'checked_in';
      await updateTransitBooking(adminSession.token, checkInModalBooking.id, {
        status: 'checked_in',
        check_in_date: checkInDateInput,
        check_in_time: checkInTimeInput,
        adjust_to_checkin_time: true,
      });
      const projectedOut = computeProjectedCheckOut(
        checkInDateInput,
        checkInTimeInput,
        checkInModalBooking.duration_hours
      );
      showToast(
        isAlreadyCheckedIn
          ? `Jam Check-In ${checkInModalBooking.guest_name} diubah ke ${checkInTimeInput} (Check-Out ${projectedOut}).`
          : `${checkInModalBooking.guest_name} berhasil Check-In (${checkInTimeInput} → Check-Out ${projectedOut}).`
      );
      setCheckInModalBooking(null);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal memproses Check-In.');
    } finally {
      setSavingCheckIn(false);
    }
  };

  const handleBookingUpdate = async (
    booking: TransitBooking,
    updates: Partial<Pick<TransitBooking, 'status' | 'payment_status'>> & {
      extend_hours?: number;
      check_in_date?: string;
      check_in_time?: string;
      adjust_to_checkin_time?: boolean;
    }
  ) => {
    if (!adminSession?.token) return;
    try {
      await updateTransitBooking(adminSession.token, booking.id, updates);
      if (updates.extend_hours) {
        showToast(`Durasi ${booking.reference} diperpanjang +${updates.extend_hours} jam.`);
      } else if (updates.status === 'checked_in') {
        showToast(`${booking.guest_name} berhasil Check-In! Kamar ditandai Occupied.`);
      } else if (updates.status === 'checked_out') {
        showToast(`${booking.guest_name} Check-Out! Kamar ditandai Dirty (Housekeeping).`);
      } else {
        showToast(`Pesanan ${booking.reference} diperbarui.`);
      }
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

  // --- Admin Users Management ---
  const openCreateAdmin = () => {
    setEditingAdmin(null);
    setAdminForm(EMPTY_ADMIN_FORM);
    setAdminModalOpen(true);
  };

  const openEditAdmin = (u: TransitAdminUser) => {
    setEditingAdmin(u);
    setAdminForm({
      username: u.username,
      name: u.name,
      email: u.email || '',
      role: u.role || 'admin',
      branch_id: u.branch_id || '',
      password: '',
      is_active: u.is_active,
    });
    setAdminModalOpen(true);
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminSession?.token || !newBranchName.trim()) return;
    setSavingBranch(true);
    try {
      await createTransitBranch(adminSession.token, {
        name: newBranchName.trim(),
        city: newBranchCity.trim() || 'Jakarta',
      });
      setNewBranchName('');
      showToast('Cabang baru berhasil ditambahkan.');
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal menambah cabang.');
    } finally {
      setSavingBranch(false);
    }
  };

  const handleDeleteBranch = async (b: TransitBranch) => {
    if (!adminSession?.token) return;
    if (!confirm(`Hapus cabang "${b.name}"? Admin & kamar cabang ini akan diset ke Semua Cabang.`)) return;
    try {
      await deleteTransitBranch(adminSession.token, b.id);
      showToast('Cabang dihapus.');
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal menghapus cabang.');
    }
  };

  // --- Dynamic Pricing Rules Handlers ---
  const openCreatePricingRule = () => {
    setEditingRule(null);
    setPricingForm({
      ...EMPTY_PRICING_FORM,
      branch_id: adminSession?.admin.branch_id || (selectedBranchFilter !== 'all' ? selectedBranchFilter : ''),
    });
    setPricingModalOpen(true);
  };

  const openEditPricingRule = (rule: TransitPricingRule) => {
    setEditingRule(rule);
    setPricingForm({
      name: rule.name,
      branch_id: rule.branch_id || '',
      room_id: rule.room_id || '',
      day_type: rule.day_type || 'all',
      start_time: rule.start_time || '00:00',
      end_time: rule.end_time || '23:59',
      price_3h: rule.price_3h || '',
      price_6h: rule.price_6h || '',
      price_12h: rule.price_12h || '',
      price_24h: rule.price_24h || '',
      priority: rule.priority || 10,
      is_active: rule.is_active,
    });
    setPricingModalOpen(true);
  };

  const handleSavePricingRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminSession?.token) return;
    setSavingRule(true);
    try {
      const payload = {
        name: pricingForm.name.trim(),
        branch_id: pricingForm.branch_id ? Number(pricingForm.branch_id) : null,
        room_id: pricingForm.room_id ? Number(pricingForm.room_id) : null,
        day_type: pricingForm.day_type,
        start_time: pricingForm.start_time,
        end_time: pricingForm.end_time,
        price_3h: pricingForm.price_3h ? Number(pricingForm.price_3h) : null,
        price_6h: pricingForm.price_6h ? Number(pricingForm.price_6h) : null,
        price_12h: pricingForm.price_12h ? Number(pricingForm.price_12h) : null,
        price_24h: pricingForm.price_24h ? Number(pricingForm.price_24h) : null,
        priority: Number(pricingForm.priority || 10),
        is_active: pricingForm.is_active,
      };
      if (editingRule) {
        await updateTransitPricingRule(adminSession.token, editingRule.id, payload);
        showToast('Aturan harga diperbarui.');
      } else {
        await createTransitPricingRule(adminSession.token, payload);
        showToast('Aturan harga baru ditambahkan.');
      }
      setPricingModalOpen(false);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal menyimpan aturan harga.');
    } finally {
      setSavingRule(false);
    }
  };

  const handleTogglePricingRule = async (rule: TransitPricingRule) => {
    if (!adminSession?.token) return;
    try {
      await updateTransitPricingRule(adminSession.token, rule.id, { is_active: !rule.is_active });
      showToast(`Aturan "${rule.name}" ${!rule.is_active ? 'diaktifkan' : 'dinonaktifkan'}.`);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal mengubah status aturan harga.');
    }
  };

  const handleDeletePricingRule = async (rule: TransitPricingRule) => {
    if (!adminSession?.token) return;
    if (!confirm(`Hapus aturan harga "${rule.name}"?`)) return;
    try {
      await deleteTransitPricingRule(adminSession.token, rule.id);
      showToast('Aturan harga dihapus.');
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal menghapus aturan harga.');
    }
  };

  const handleSaveAdminUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminSession?.token) return;
    setSavingAdmin(true);
    try {
      const branchIdVal = adminForm.branch_id ? Number(adminForm.branch_id) : null;
      if (editingAdmin) {
        await updateTransitAdminUser(adminSession.token, editingAdmin.id, {
          name: adminForm.name.trim(),
          email: adminForm.email.trim(),
          role: adminForm.role,
          branch_id: branchIdVal,
          is_active: adminForm.is_active,
          password: adminForm.password.trim() || undefined,
        });
        showToast(`User admin "${adminForm.name}" diperbarui.`);
      } else {
        await createTransitAdminUser(adminSession.token, {
          username: adminForm.username.trim(),
          name: adminForm.name.trim(),
          email: adminForm.email.trim() || undefined,
          role: adminForm.role,
          branch_id: branchIdVal,
          password: adminForm.password,
        });
        showToast(`User admin "${adminForm.username}" ditambahkan.`);
      }
      setAdminModalOpen(false);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal menyimpan user admin.');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleToggleAdminActive = async (u: TransitAdminUser) => {
    if (!adminSession?.token) return;
    if (u.id === adminSession.admin.id) {
      showToast('Tidak dapat menonaktifkan akun sendiri.');
      return;
    }
    try {
      await updateTransitAdminUser(adminSession.token, u.id, { is_active: !u.is_active });
      showToast(`Akun ${u.username} ${!u.is_active ? 'diaktifkan' : 'dinonaktifkan'}.`);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal mengubah status user admin.');
    }
  };

  const handleDeleteAdminUser = async (u: TransitAdminUser) => {
    if (!adminSession?.token) return;
    if (!confirm(`Hapus akun admin "${u.username}" (${u.name})?`)) return;
    try {
      await deleteTransitAdminUser(adminSession.token, u.id);
      showToast('Akun admin dihapus.');
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || 'Gagal menghapus akun admin.');
    }
  };

  // --- Export CSV Report (strictly matches selected date + time range & Lunas revenue) ---
  const handleExportCSV = () => {
    const exportList = reportData?.bookings ?? [];
    if (exportList.length === 0) {
      showToast('Tidak ada data transaksi pada rentang tanggal & jam yang dipilih.');
      return;
    }

    const headers = [
      'Reference',
      'Room',
      'Guest Name',
      'Phone',
      'ID/KTP',
      'Source',
      'Duration (Hours)',
      'Check-In Date',
      'Check-In Time',
      'Check-Out',
      'Standard Price (IDR)',
      'Final Amount (IDR)',
      'Paid Revenue (IDR)',
      'Custom Promo',
      'Promo Reason',
      'Payment Method',
      'Payment Status',
      'Status',
      'Handled By',
      'Created At',
    ];

    let totalPaidRevenue = 0;
    let totalPaidCount = 0;

    const rows = exportList.map((b) => {
      const isPaidValid =
        String(b.payment_status || '').trim().toLowerCase() === 'paid' &&
        String(b.status || '').trim().toLowerCase() !== 'cancelled';
      const paidVal = isPaidValid ? Number(b.amount || 0) : 0;
      if (isPaidValid) {
        totalPaidRevenue += paidVal;
        totalPaidCount += 1;
      }
      return [
        b.reference,
        b.room_name,
        b.guest_name,
        b.guest_phone,
        b.guest_id_number || '',
        b.source || 'website',
        b.duration_hours,
        b.check_in_date,
        b.check_in_time,
        b.check_out_at || '',
        b.original_amount ?? b.amount,
        b.amount,
        paidVal,
        b.is_custom_price ? 'YES' : 'NO',
        b.promo_reason || '',
        b.payment_method,
        b.payment_status,
        b.status,
        b.handled_by || '',
        b.created_at,
      ];
    });

    const summaryRow = [
      'TOTAL PENDAPATAN LUNAS',
      `Periode: ${reportStart || 'Semua'} ${reportStartTime} s/d ${reportEnd || todayStr()} ${reportEndTime}`,
      `${totalPaidCount} Transaksi Lunas / ${exportList.length} Total`,
      '', '', '', '', '', '', '', '', '',
      totalPaidRevenue,
      '', '', '', 'paid', '', '', '',
    ];

    const csv = [headers, ...rows, summaryRow]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const sTimeTag = (reportStartTime || '00:00').replace(':', '');
    const eTimeTag = (reportEndTime || '23:59').replace(':', '');
    a.download = `transit-report-${reportStart || 'all'}_${sTimeTag}-to-${reportEnd || todayStr()}_${eTimeTag}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Laporan CSV (${exportList.length} transaksi, Lunas: ${formatRp(totalPaidRevenue)}) berhasil diunduh.`);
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
              <h1 className="text-lg font-black text-white">Transit Front Office PMS</h1>
              <p className="text-xs text-slate-400">HighlanderStay • 3h / 6h / 12h / 24h Dashboard</p>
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
              <span>{loginLoading ? 'Memverifikasi...' : 'Masuk ke Front Office'}</span>
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              <ShieldCheck size={13} className="text-emerald-400" />
              Admin &amp; Front Office Only
            </span>
            <a
              href="https://highlanderstay.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-amber-400 hover:text-amber-300 font-semibold flex items-center gap-1"
            >
              <span>HighlanderStay.com</span>
              <ExternalLink size={11} />
            </a>
          </div>
        </motion.div>
      </div>
    );
  }

  const activeReservationBookings = bookings.filter((b) => {
    if (!['pending', 'confirmed', 'checked_in'].includes(b.status)) return false;
    if (promoReasonFilter.trim()) {
      const prq = promoReasonFilter.trim().toLowerCase();
      if (!String(b.promo_reason || '').toLowerCase().includes(prq)) return false;
    }
    return true;
  });
  const historyBookings = bookings.filter((b) =>
    ['checked_out', 'cancelled'].includes(b.status)
  );
  const filteredHistoryBookings = historyBookings.filter((b) => {
    if (historyStatusFilter !== 'all' && b.status !== historyStatusFilter) return false;
    if (historyPromoReasonFilter.trim()) {
      const prq = historyPromoReasonFilter.trim().toLowerCase();
      if (!String(b.promo_reason || '').toLowerCase().includes(prq)) return false;
    }
    if (historySearchQuery.trim()) {
      const q = historySearchQuery.toLowerCase();
      const hay = `${b.reference} ${b.guest_name} ${b.guest_phone} ${b.room_name} ${b.guest_id_number || ''} ${b.promo_reason || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const allNavItems: Array<{ id: DashboardTab; label: string; shortLabel: string; icon: React.ComponentType<any>; badge?: number; managerOnly?: boolean }> = [
    { id: 'front_office', label: 'Front Office', shortLabel: 'Front', icon: LayoutGrid, badge: roomStatusCounts.occupied || undefined },
    { id: 'reservations', label: 'Booking & Reservasi', shortLabel: 'Booking', icon: CalendarCheck, badge: activeReservationBookings.length || undefined },
    { id: 'history', label: 'History', shortLabel: 'History', icon: History, badge: historyBookings.length || undefined },
    { id: 'rooms', label: 'Room Management', shortLabel: 'Rooms', icon: Building2, badge: rooms.length || undefined, managerOnly: true },
    { id: 'reports', label: 'Reports', shortLabel: 'Reports', icon: BarChart3, managerOnly: true },
    { id: 'admins', label: 'Admin Users', shortLabel: 'Admins', icon: Users, badge: adminUsers.length || undefined, managerOnly: true },
  ];
  const navItems = isManager ? allNavItems : allNavItems.filter((n) => !n.managerOnly);

  const selectedWalkInRoom = rooms.find((r) => r.id === Number(walkInForm.room_id));
  const walkInPriceResult = selectedWalkInRoom
    ? resolveDynamicTransitPrice(
        selectedWalkInRoom,
        walkInForm.duration_hours,
        walkInForm.check_in_date,
        walkInForm.check_in_time,
        pricingRules
      )
    : { price: 0, appliedRuleName: null };
  const walkInPrice = walkInPriceResult.price;

  return (
    <div className="min-h-screen bg-[#070a12] text-white flex flex-col lg:flex-row">
      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-4 right-4 z-[95] px-4 py-2.5 rounded-2xl bg-slate-900 border border-amber-400/40 text-amber-300 text-xs font-bold shadow-2xl"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* DESKTOP SIDEBAR */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#0b101d] border-r border-white/10 p-4 sticky top-0 h-screen">
        <div className="flex items-center gap-3 px-2 py-2 mb-6">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-400 shrink-0">
            <Clock size={20} />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-black text-white truncate">Transit PMS</h1>
            <p className="text-[10px] text-amber-300 font-semibold truncate">Front Office • 3/6/12/24h</p>
          </div>
        </div>

        {/* Logged-in Admin Profile Card */}
        <div className="mb-5 p-3 rounded-2xl bg-white/[0.04] border border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 font-black text-xs flex items-center justify-center shrink-0">
              {(adminSession.admin.name || adminSession.admin.username || 'A').slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate">{adminSession.admin.name}</p>
              <p className="text-[10px] text-slate-400 truncate">
                @{adminSession.admin.username} • <span className="uppercase text-amber-300 font-bold">{adminSession.admin.role}</span>
              </p>
            </div>
          </div>
        </div>

        {/* Sidebar Navigation */}
        <nav className="space-y-1 flex-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
                    : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon size={16} />
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                      active ? 'bg-slate-950/20 text-slate-950' : 'bg-white/10 text-amber-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-white/10 space-y-2">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut size={13} />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-40 bg-[#0b101d]/95 backdrop-blur-xl border-b border-white/10 px-4 sm:px-6 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-black text-white truncate">
                  {navItems.find((n) => n.id === activeTab)?.label}
                </h2>
                {adminSession.admin.branch_id ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                    {adminSession.admin.branch_name || `Cabang #${adminSession.admin.branch_id}`}
                  </span>
                ) : (
                  <select
                    value={selectedBranchFilter}
                    onChange={(e) => setSelectedBranchFilter(e.target.value)}
                    className="px-2 py-0.5 rounded-lg bg-white/[0.08] border border-white/15 text-[11px] font-bold text-amber-300 focus:outline-none"
                    title="Filter Cabang"
                  >
                    <option value="all" className="bg-[#0e1424] text-white">Semua Cabang</option>
                    {branches.map((b) => (
                      <option key={b.id} value={String(b.id)} className="bg-[#0e1424] text-white">
                        {b.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Admin: <strong className="text-amber-300">{adminSession.admin.name}</strong> ({adminSession.admin.role})
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openWalkInModal()}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 cursor-pointer"
              >
                <LogIn size={14} />
                <span className="hidden sm:inline">Walk-In Check-In</span>
                <span className="sm:hidden">Walk-In</span>
              </button>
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
                className="lg:hidden p-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 cursor-pointer"
                title="Keluar"
              >
                <LogOut size={15} />
              </button>
            </div>
          </div>
        </header>

        <main className="p-3 sm:p-6 pb-24 lg:pb-10 space-y-4 sm:space-y-6 max-w-7xl w-full mx-auto">
          {/* TOP KPI SUMMARY STRIP */}
          <div className={`grid gap-3 ${isManager ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-2'}`}>
            {isManager && (
              <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-4">
                <div className="flex items-center justify-between text-slate-400 text-[11px] mb-1.5">
                  <span>Pendapatan Lunas</span>
                  <DollarSign size={14} className="text-emerald-400" />
                </div>
                <p className="text-base sm:text-xl font-black text-emerald-400">
                  {formatRp(stats?.total_revenue)}
                </p>
                <p className="text-[10px] text-slate-400 mt-1">
                  Hari ini: <strong className="text-slate-200">{formatRp(stats?.today_revenue)}</strong>
                </p>
              </div>
            )}

            <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-4">
              <div className="flex items-center justify-between text-slate-400 text-[11px] mb-1.5">
                <span>Tamu In-House</span>
                <KeyRound size={14} className="text-sky-400" />
              </div>
              <p className="text-base sm:text-xl font-black text-sky-400">
                {stats?.active_checkins ?? 0} Kamar
              </p>
              <p className="text-[10px] text-slate-400 mt-1">
                Dirty: <strong className="text-amber-300">{roomStatusCounts.dirty}</strong> • Ready:{' '}
                <strong className="text-emerald-300">{roomStatusCounts.available}</strong>
              </p>
            </div>

            <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-4">
              <div className="flex items-center justify-between text-slate-400 text-[11px] mb-1.5">
                <span>Pending Reservasi</span>
                <Clock size={14} className="text-amber-400" />
              </div>
              <p className="text-base sm:text-xl font-black text-amber-400">
                {stats?.pending_bookings ?? 0}
              </p>
              <p className="text-[10px] text-slate-400 mt-1">
                Confirmed: <strong className="text-slate-200">{stats?.confirmed_bookings ?? 0}</strong> • Hari ini:{' '}
                <strong className="text-slate-200">{stats?.today_bookings ?? 0}</strong>
              </p>
            </div>

            {isManager && (
              <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-4">
                <div className="flex items-center justify-between text-slate-400 text-[11px] mb-1.5">
                  <span>Admin Transit Aktif</span>
                  <Users size={14} className="text-purple-400" />
                </div>
                <p className="text-base sm:text-xl font-black text-white">
                  {adminUsers.filter((u) => u.is_active).length}{' '}
                  <span className="text-xs font-normal text-slate-400">/ {adminUsers.length} Staff</span>
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('admins')}
                  className="text-[10px] text-amber-400 hover:text-amber-300 font-bold mt-1 cursor-pointer"
                >
                  Kelola User Admin →
                </button>
              </div>
            )}
          </div>

          {/* ==================== TAB 1: FRONT OFFICE (LIVE ROOM RACK) ==================== */}
          {activeTab === 'front_office' && (
            <div className="space-y-4">
              {/* Status Legend Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[#0e1424] border border-white/10 rounded-2xl p-3">
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 text-xs">
                  {(Object.keys(ROOM_STATUS_META) as RoomHousekeepingStatus[]).map((st) => (
                    <span
                      key={st}
                      className={`px-2 py-1 rounded-xl border text-[10px] sm:text-[11px] font-bold flex items-center justify-between sm:justify-start gap-1.5 ${ROOM_STATUS_META[st].badgeCls}`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${ROOM_STATUS_META[st].dotCls}`} />
                        <span className="truncate">{ROOM_STATUS_META[st].label.split(' ')[0]}</span>
                      </span>
                      <strong>({roomStatusCounts[st]})</strong>
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => openWalkInModal()}
                  className="w-full sm:w-auto justify-center px-3.5 py-2 sm:py-1.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Check-In Cepat</span>
                </button>
              </div>

              {/* Grouped Front Office Tables by Branch */}
              <div className="space-y-5">
                {groupedRoomsByBranch.map((group) => {
                  const gReady = group.rooms.filter((r) => {
                    const st = activeBookingByRoomId.has(r.id) ? 'occupied' : (r.room_status || (r.is_available ? 'available' : 'maintenance'));
                    return st === 'available';
                  }).length;
                  const gOccupied = group.rooms.filter((r) => activeBookingByRoomId.has(r.id) || r.room_status === 'occupied').length;
                  const gDirty = group.rooms.filter((r) => !activeBookingByRoomId.has(r.id) && r.room_status === 'dirty').length;
                  const nowDate = todayStr();
                  const nowTime = currentTimeStr();

                  return (
                    <div
                      key={group.key}
                      className="bg-[#0e1424] border border-white/10 rounded-2xl overflow-hidden shadow-xl"
                    >
                      {/* Branch Group Header */}
                      <div className="px-4 py-3 bg-white/[0.04] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Building2 size={16} className="text-amber-400 shrink-0" />
                          <h3 className="text-sm font-black text-white">{group.name}</h3>
                          <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-300">
                            {group.rooms.length} Kamar
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] font-bold">
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            Ready: {gReady}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                            In-House: {gOccupied}
                          </span>
                          {gDirty > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              Dirty: {gDirty}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Branch Rooms Table */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse min-w-[760px]">
                          <thead>
                            <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400 bg-black/20">
                              <th className="py-2.5 px-3.5 font-bold">Kamar</th>
                              <th className="py-2.5 px-2.5 font-bold">Status</th>
                              <th className="py-2.5 px-3 font-bold">Tamu Aktif / Tarif Live (3h • 6h • 12h • 24h)</th>
                              <th className="py-2.5 px-3.5 font-bold text-right">Aksi Front Office</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.06] text-xs">
                            {group.rooms.map((room) => {
                              const activeGuest = activeBookingByRoomId.get(room.id);
                              const effectiveStatus: RoomHousekeepingStatus = activeGuest
                                ? 'occupied'
                                : (room.room_status || (room.is_available ? 'available' : 'maintenance'));
                              const meta = ROOM_STATUS_META[effectiveStatus];
                              const roomOrdersCount = bookings.filter(
                                (b) => b.room_id === room.id || b.room_name === room.name
                              ).length;

                              const p3 = resolveDynamicTransitPrice(room, 3, nowDate, nowTime, pricingRules);
                              const p6 = resolveDynamicTransitPrice(room, 6, nowDate, nowTime, pricingRules);
                              const p12 = resolveDynamicTransitPrice(room, 12, nowDate, nowTime, pricingRules);
                              const p24 = resolveDynamicTransitPrice(room, 24, nowDate, nowTime, pricingRules);
                              const activeRuleLabel =
                                p3.appliedRuleName || p6.appliedRuleName || p12.appliedRuleName || p24.appliedRuleName;

                              return (
                                <tr
                                  key={room.id}
                                  className={`transition-colors ${
                                    effectiveStatus === 'occupied'
                                      ? 'bg-sky-500/[0.05]'
                                      : effectiveStatus === 'dirty'
                                      ? 'bg-amber-500/[0.04]'
                                      : 'hover:bg-white/[0.02]'
                                  }`}
                                >
                                  <td className="py-2.5 px-3.5">
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-[11px] font-black px-2 py-0.5 rounded-lg bg-white/10 text-amber-300 shrink-0">
                                        {room.room_code || `TR-${String(room.id).padStart(3, '0')}`}
                                      </span>
                                      <div className="min-w-0">
                                        <p className="font-bold text-white truncate max-w-[180px]">{room.name}</p>
                                        <p className="text-[10px] text-slate-400 truncate max-w-[180px]">{room.room_type}</p>
                                      </div>
                                    </div>
                                  </td>

                                  <td className="py-2.5 px-2.5">
                                    <span
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-black whitespace-nowrap ${meta.badgeCls}`}
                                    >
                                      <span className={`w-1.5 h-1.5 rounded-full ${meta.dotCls}`} />
                                      <span>{meta.label.split(' ')[0]}</span>
                                    </span>
                                  </td>

                                  <td className="py-2.5 px-3">
                                    {effectiveStatus === 'occupied' && activeGuest ? (
                                      <div className="space-y-0.5">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <strong className="text-white">{activeGuest.guest_name}</strong>
                                          <span className="font-mono text-[10px] text-sky-300">{activeGuest.reference}</span>
                                          <span
                                            className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${
                                              activeGuest.payment_status === 'paid'
                                                ? 'bg-emerald-500/20 text-emerald-300'
                                                : 'bg-rose-500/20 text-rose-300'
                                            }`}
                                          >
                                            {activeGuest.payment_status === 'paid' ? 'LUNAS' : 'UNPAID'}
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-slate-300">
                                          <strong className="text-amber-300">{activeGuest.duration_hours} Jam</strong> • Out:{' '}
                                          <strong className="text-white">{activeGuest.check_out_at || '-'}</strong> •{' '}
                                          <strong className="text-emerald-300">{formatRp(activeGuest.amount)}</strong>
                                        </p>
                                      </div>
                                    ) : (
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {activeRuleLabel && (
                                          <span className="px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-500/30 text-purple-300 text-[9px] font-bold">
                                            ⚡ {activeRuleLabel}
                                          </span>
                                        )}
                                        <span className="px-2 py-0.5 rounded-lg bg-white/[0.04] text-[10px] text-slate-300">
                                          3h: <strong className="text-amber-300">{Math.round(p3.price / 1000)}k</strong>
                                        </span>
                                        <span className="px-2 py-0.5 rounded-lg bg-white/[0.04] text-[10px] text-slate-300">
                                          6h: <strong className="text-amber-300">{Math.round(p6.price / 1000)}k</strong>
                                        </span>
                                        <span className="px-2 py-0.5 rounded-lg bg-white/[0.04] text-[10px] text-slate-300">
                                          12h: <strong className="text-amber-300">{Math.round(p12.price / 1000)}k</strong>
                                        </span>
                                        <span className="px-2 py-0.5 rounded-lg bg-white/[0.04] text-[10px] text-slate-300">
                                          24h: <strong className="text-amber-300">{Math.round(p24.price / 1000)}k</strong>
                                        </span>
                                      </div>
                                    )}
                                  </td>

                                  <td className="py-2.5 px-3.5 text-right">
                                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                      {effectiveStatus === 'available' && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => openWalkInModal(room.id)}
                                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <LogIn size={12} />
                                            <span>Walk-In</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleChangeRoomStatus(room, 'dirty')}
                                            className="px-2 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <SprayCan size={12} />
                                            <span>Bersihkan</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleChangeRoomStatus(room, 'maintenance')}
                                            className="px-2 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/25 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <Wrench size={12} />
                                            <span>Maint.</span>
                                          </button>
                                        </>
                                      )}

                                      {effectiveStatus === 'occupied' && activeGuest && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => handleBookingUpdate(activeGuest, { status: 'checked_out' })}
                                            className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] cursor-pointer"
                                          >
                                            Check-Out
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => openExtendTimeModal(activeGuest)}
                                            className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <PlusCircle size={12} />
                                            <span>Add Time</span>
                                          </button>
                                          {activeGuest.payment_status !== 'paid' && (
                                            <button
                                              type="button"
                                              onClick={() => handleBookingUpdate(activeGuest, { payment_status: 'paid' })}
                                              className="px-2 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold cursor-pointer"
                                            >
                                              Lunas
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => setReceiptBooking(activeGuest)}
                                            className="p-1.5 rounded-lg bg-white/10 text-slate-200 hover:text-white cursor-pointer"
                                            title="Struk"
                                          >
                                            <Receipt size={13} />
                                          </button>
                                        </>
                                      )}

                                      {effectiveStatus === 'occupied' && !activeGuest && (
                                        <button
                                          type="button"
                                          onClick={() => handleChangeRoomStatus(room, 'dirty')}
                                          className="px-2.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px] cursor-pointer"
                                        >
                                          Kosongkan → Bersihkan
                                        </button>
                                      )}

                                      {effectiveStatus === 'dirty' && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => handleChangeRoomStatus(room, 'available')}
                                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <CheckCircle2 size={12} />
                                            <span>Selesai Bersihkan</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleChangeRoomStatus(room, 'maintenance')}
                                            className="px-2 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px] font-bold cursor-pointer"
                                          >
                                            Maint.
                                          </button>
                                        </>
                                      )}

                                      {effectiveStatus === 'maintenance' && (
                                        <button
                                          type="button"
                                          onClick={() => handleChangeRoomStatus(room, 'available')}
                                          className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] cursor-pointer"
                                        >
                                          Selesai Maint. → Ready
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        onClick={() => setHistoryRoom(room)}
                                        className="px-2 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                        title="History Pesanan Kamar"
                                      >
                                        <History size={12} className="text-amber-300" />
                                        <span>History ({roomOrdersCount})</span>
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== TAB 2: BOOKING & RESERVATION ==================== */}
          {activeTab === 'reservations' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 grid grid-cols-2 lg:grid-cols-5 gap-2 bg-[#0e1424] border border-white/10 rounded-2xl p-2.5 sm:p-3">
                  <div className="col-span-2 lg:col-span-1 relative flex items-center bg-white/[0.05] rounded-xl px-3 py-2">
                    <Search size={14} className="text-slate-400 mr-2 shrink-0" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari kode, nama, WA, kamar..."
                      className="w-full bg-transparent text-xs text-white focus:outline-none"
                    />
                  </div>
                  <div className="col-span-2 lg:col-span-1 relative flex items-center bg-purple-500/[0.08] border border-purple-500/25 rounded-xl px-3 py-2">
                    <Search size={14} className="text-purple-300 mr-2 shrink-0" />
                    <input
                      type="text"
                      value={promoReasonFilter}
                      onChange={(e) => setPromoReasonFilter(e.target.value)}
                      placeholder="Filter alasan promo..."
                      className="w-full bg-transparent text-xs text-white placeholder-purple-200/60 focus:outline-none"
                    />
                    {promoReasonFilter && (
                      <button
                        type="button"
                        onClick={() => setPromoReasonFilter('')}
                        className="text-purple-300 hover:text-white ml-1 cursor-pointer"
                        title="Hapus filter alasan promo"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white focus:outline-none"
                  >
                    <option value="all" className="bg-[#0e1424]">Semua Aktif</option>
                    <option value="pending" className="bg-[#0e1424]">Pending</option>
                    <option value="confirmed" className="bg-[#0e1424]">Confirmed</option>
                    <option value="checked_in" className="bg-[#0e1424]">Checked-In (In-House)</option>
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
              </div>

              {activeReservationBookings.length === 0 ? (
                <div className="py-16 text-center bg-[#0e1424] border border-white/10 rounded-3xl p-6">
                  <CalendarCheck size={34} className="text-slate-600 mx-auto mb-2" />
                  <p className="text-sm font-bold text-slate-300">Belum ada reservasi aktif</p>
                  <p className="text-xs text-slate-500 mt-1">Pesanan yang sudah Check-Out atau dibatalkan ada di tab History.</p>
                  <button
                    type="button"
                    onClick={() => openWalkInModal()}
                    className="mt-4 px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-black text-xs cursor-pointer"
                  >
                    + Buat Reservasi / Walk-In
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {activeReservationBookings.map((b) => {
                    const meta = STATUS_META[b.status] || STATUS_META.pending;
                    const cleanPhone = String(b.guest_phone || '').replace(/[^0-9]/g, '').replace(/^0/, '62');
                    return (
                      <div
                        key={b.id}
                        className="bg-[#0e1424] border border-white/10 rounded-2xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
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
                              {b.payment_status === 'paid' ? 'LUNAS' : 'BELUM BAYAR'} ({b.payment_method})
                            </span>
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300">
                              {b.duration_hours} JAM
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 text-slate-400 uppercase">
                              {b.source || 'website'}
                            </span>
                            {Boolean(b.is_custom_price) && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/40 text-purple-300">
                                Custom Promo
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <h3 className="text-sm font-bold text-white">{b.guest_name}</h3>
                            <span className="text-xs text-slate-400">{b.guest_phone}</span>
                            {b.guest_id_number && (
                              <span className="text-[11px] text-slate-400">KTP: {b.guest_id_number}</span>
                            )}
                            <span className="text-xs text-amber-400 font-black">
                              {formatRp(b.amount)}
                              {Boolean(b.is_custom_price) && b.original_amount && b.original_amount !== b.amount && (
                                <span className="ml-1.5 text-[10px] text-slate-500 line-through font-normal">
                                  {formatRp(b.original_amount)}
                                </span>
                              )}
                            </span>
                          </div>
                          {b.promo_reason && (
                            <p className="text-[11px] text-purple-300">Alasan Promo: {b.promo_reason}</p>
                          )}

                          <p className="text-xs text-slate-300">
                            <strong>{b.room_name}</strong> • In:{' '}
                            <strong className="text-white">
                              {b.check_in_date} {b.check_in_time}
                            </strong>
                            {b.check_out_at ? ` → Out: ${b.check_out_at}` : ''}
                            {b.handled_by ? ` • Petugas: ${b.handled_by}` : ''}
                          </p>
                          {b.notes && <p className="text-[11px] text-slate-400 italic">Catatan: {b.notes}</p>}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {(b.payment_status !== 'paid' || isManager) && (
                            <button
                              type="button"
                              onClick={() =>
                                handleBookingUpdate(b, {
                                  payment_status: b.payment_status === 'paid' ? 'unpaid' : 'paid',
                                })
                              }
                              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                                b.payment_status === 'paid'
                                  ? 'bg-white/5 border-white/10 text-slate-300'
                                  : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                              }`}
                            >
                              {b.payment_status === 'paid' ? 'Set Unpaid' : 'Tandai Lunas'}
                            </button>
                          )}

                          {b.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => handleBookingUpdate(b, { status: 'confirmed' })}
                              className="px-2.5 py-1.5 rounded-xl bg-sky-500/20 border border-sky-500/40 text-sky-300 text-[11px] font-bold cursor-pointer"
                            >
                              Konfirmasi
                            </button>
                          )}
                          {(b.status === 'pending' || b.status === 'confirmed') && (
                            <button
                              type="button"
                              onClick={() => openCheckInModal(b)}
                              className="px-2.5 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-[11px] font-black cursor-pointer"
                            >
                              Check-In
                            </button>
                          )}
                          {b.status === 'checked_in' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openCheckInModal(b)}
                                className="px-2.5 py-1.5 rounded-xl bg-white/10 border border-white/15 text-slate-200 hover:text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                title="Sesuaikan Jam Check-In / Early Check-In"
                              >
                                <Clock size={12} />
                                <span>Ubah Jam</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleBookingUpdate(b, { status: 'checked_out' })}
                                className="px-2.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-[11px] font-black cursor-pointer"
                              >
                                Check-Out
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setReceiptBooking(b)}
                            className="p-1.5 rounded-xl bg-white/10 text-slate-200 hover:text-white cursor-pointer"
                            title="Cetak / Lihat Struk"
                          >
                            <Receipt size={15} />
                          </button>
                          {b.status !== 'cancelled' && b.status !== 'checked_out' && (
                            <button
                              type="button"
                              onClick={() => handleBookingUpdate(b, { status: 'cancelled' })}
                              className="p-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 cursor-pointer"
                              title="Batalkan"
                            >
                              <XCircle size={15} />
                            </button>
                          )}
                          {cleanPhone && (
                            <a
                              href={`https://wa.me/${cleanPhone}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300"
                              title="Chat WA Tamu"
                            >
                              <MessageCircle size={15} />
                            </a>
                          )}
                          {isManager && (
                            <button
                              type="button"
                              onClick={() => handleDeleteBooking(b)}
                              className="p-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 2B: HISTORY (CHECKED-OUT & CANCELLED) ==================== */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 grid grid-cols-1 sm:grid-cols-4 gap-2 bg-[#0e1424] border border-white/10 rounded-2xl p-2.5 sm:p-3">
                  <div className="sm:col-span-2 relative flex items-center bg-white/[0.05] rounded-xl px-3 py-2">
                    <Search size={14} className="text-slate-400 mr-2 shrink-0" />
                    <input
                      type="text"
                      value={historySearchQuery}
                      onChange={(e) => setHistorySearchQuery(e.target.value)}
                      placeholder="Cari riwayat: kode booking, nama tamu, WA, NIK, kamar, promo..."
                      className="w-full bg-transparent text-xs text-white focus:outline-none"
                    />
                  </div>
                  <div className="relative flex items-center bg-purple-500/[0.08] border border-purple-500/25 rounded-xl px-3 py-2">
                    <Search size={14} className="text-purple-300 mr-2 shrink-0" />
                    <input
                      type="text"
                      value={historyPromoReasonFilter}
                      onChange={(e) => setHistoryPromoReasonFilter(e.target.value)}
                      placeholder="Filter alasan promo..."
                      className="w-full bg-transparent text-xs text-white placeholder-purple-200/60 focus:outline-none"
                    />
                    {historyPromoReasonFilter && (
                      <button
                        type="button"
                        onClick={() => setHistoryPromoReasonFilter('')}
                        className="text-purple-300 hover:text-white ml-1 cursor-pointer"
                        title="Hapus filter alasan promo"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  <select
                    value={historyStatusFilter}
                    onChange={(e) => setHistoryStatusFilter(e.target.value as 'all' | 'checked_out' | 'cancelled')}
                    className="px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white focus:outline-none"
                  >
                    <option value="all" className="bg-[#0e1424]">Semua History ({historyBookings.length})</option>
                    <option value="checked_out" className="bg-[#0e1424]">Checked-Out (Selesai)</option>
                    <option value="cancelled" className="bg-[#0e1424]">Cancelled (Dibatalkan)</option>
                  </select>
                </div>
              </div>

              {filteredHistoryBookings.length === 0 ? (
                <div className="py-16 text-center bg-[#0e1424] border border-white/10 rounded-3xl p-6">
                  <History size={34} className="text-slate-600 mx-auto mb-2" />
                  <p className="text-sm font-bold text-slate-300">Belum ada riwayat pesanan</p>
                  <p className="text-xs text-slate-500 mt-1">Pesanan yang sudah Check-Out atau dibatalkan akan tampil di sini.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredHistoryBookings.map((b) => {
                    const meta = STATUS_META[b.status] || STATUS_META.checked_out;
                    const cleanPhone = String(b.guest_phone || '').replace(/[^0-9]/g, '').replace(/^0/, '62');
                    return (
                      <div
                        key={b.id}
                        className="bg-[#0e1424] border border-white/10 rounded-2xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4 opacity-95"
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
                              {b.payment_status === 'paid' ? 'LUNAS' : 'BELUM BAYAR'} ({b.payment_method})
                            </span>
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300">
                              {b.duration_hours} JAM
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 text-slate-400 uppercase">
                              {b.source || 'website'}
                            </span>
                            {Boolean(b.is_custom_price) && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/40 text-purple-300">
                                Custom Promo
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <h3 className="text-sm font-bold text-white">{b.guest_name}</h3>
                            <span className="text-xs text-slate-400">{b.guest_phone}</span>
                            {b.guest_id_number && (
                              <span className="text-[11px] text-slate-400">KTP: {b.guest_id_number}</span>
                            )}
                            <span className="text-xs text-amber-400 font-black">
                              {formatRp(b.amount)}
                            </span>
                          </div>
                          {b.promo_reason && (
                            <p className="text-[11px] text-purple-300">Alasan Promo: {b.promo_reason}</p>
                          )}

                          <p className="text-xs text-slate-300">
                            <strong>{b.room_name}</strong> • In:{' '}
                            <strong className="text-white">
                              {b.check_in_date} {b.check_in_time}
                            </strong>
                            {b.check_out_at ? ` → Out: ${b.check_out_at}` : ''}
                            {b.handled_by ? ` • Petugas: ${b.handled_by}` : ''}
                          </p>
                          {b.notes && <p className="text-[11px] text-slate-400 italic">Catatan: {b.notes}</p>}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {isManager && (
                            <button
                              type="button"
                              onClick={() => openEditHistoryBooking(b)}
                              className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              title="Edit Riwayat & Pembayaran (Admin Only)"
                            >
                              <Edit3 size={13} />
                              <span>Edit</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setReceiptBooking(b)}
                            className="px-2.5 py-1.5 rounded-xl bg-white/10 text-slate-200 hover:text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="Cetak / Lihat Struk"
                          >
                            <Receipt size={13} />
                            <span>Struk</span>
                          </button>
                          {cleanPhone && (
                            <a
                              href={`https://wa.me/${cleanPhone}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300"
                              title="Chat WA Tamu"
                            >
                              <MessageCircle size={15} />
                            </a>
                          )}
                          {isManager && (
                            <button
                              type="button"
                              onClick={() => handleDeleteBooking(b)}
                              className="p-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 3: ROOM MANAGEMENT (MANAGER ONLY) ==================== */}
          {activeTab === 'rooms' && isManager && (
            <div className="space-y-5">
              {/* Dynamic Pricing Rules Panel (Hours / Weekday / Weekend) */}
              <div className="bg-[#0e1424] border border-purple-500/25 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Clock size={15} className="text-purple-400" />
                      <span>Aturan Harga Dinamis (Jam / Weekday / Weekend)</span>
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Otomatis ubah tarif 3h/6h/12h/24h pada rentang jam tertentu (misal malam 18:00–06:00) atau hari Weekday/Weekend.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openCreatePricingRule}
                    className="px-3.5 py-2 rounded-xl bg-purple-500 hover:bg-purple-400 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Tambah Aturan Harga</span>
                  </button>
                </div>

                {pricingRules.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">
                    Belum ada aturan harga khusus. Semua kamar menggunakan tarif dasar masing-masing.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {pricingRules.map((rule) => (
                      <div
                        key={rule.id}
                        className={`p-3 rounded-2xl border flex flex-col justify-between gap-2 ${
                          rule.is_active
                            ? 'bg-purple-500/10 border-purple-500/30'
                            : 'bg-white/[0.02] border-white/10 opacity-60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h4 className="text-xs font-bold text-white truncate">{rule.name}</h4>
                              <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-bold text-amber-300 uppercase">
                                {rule.day_type === 'weekend' ? 'Weekend (Sab-Min)' : rule.day_type === 'weekday' ? 'Weekday (Sen-Jum)' : 'Setiap Hari'}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-[9px] font-mono text-sky-300">
                                {rule.start_time}–{rule.end_time}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-400 mt-1">
                              {rule.room_code ? `Kamar ${rule.room_code}` : (rule.branch_name || 'Semua Cabang')} • Prioritas {rule.priority}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleTogglePricingRule(rule)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                                rule.is_active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-slate-400'
                              }`}
                            >
                              {rule.is_active ? 'Aktif' : 'Off'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditPricingRule(rule)}
                              className="p-1 rounded-lg bg-amber-500/15 text-amber-300 cursor-pointer"
                            >
                              <Edit3 size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePricingRule(rule)}
                              className="p-1 rounded-lg bg-rose-500/15 text-rose-300 cursor-pointer"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-1 text-center text-[10px]">
                          <div className="p-1 rounded-lg bg-black/30">
                            <span className="text-slate-400 block text-[9px]">3h</span>
                            <strong className="text-amber-300">{rule.price_3h ? `${Math.round(rule.price_3h / 1000)}k` : '-'}</strong>
                          </div>
                          <div className="p-1 rounded-lg bg-black/30">
                            <span className="text-slate-400 block text-[9px]">6h</span>
                            <strong className="text-amber-300">{rule.price_6h ? `${Math.round(rule.price_6h / 1000)}k` : '-'}</strong>
                          </div>
                          <div className="p-1 rounded-lg bg-black/30">
                            <span className="text-slate-400 block text-[9px]">12h</span>
                            <strong className="text-amber-300">{rule.price_12h ? `${Math.round(rule.price_12h / 1000)}k` : '-'}</strong>
                          </div>
                          <div className="p-1 rounded-lg bg-black/30">
                            <span className="text-slate-400 block text-[9px]">24h</span>
                            <strong className="text-amber-300">{rule.price_24h ? `${Math.round(rule.price_24h / 1000)}k` : '-'}</strong>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Branch-Level Pricing, Photo & WhatsApp Table (1 Row per Cabang) */}
              <div className="bg-[#0e1424] border border-white/10 rounded-2xl overflow-hidden shadow-xl">
                <div className="px-4 py-3 bg-white/[0.04] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-white flex items-center gap-2">
                      <Building2 size={15} className="text-amber-400" />
                      <span>Atur Harga Standar, Foto &amp; WhatsApp per Cabang</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Ubah 1 kali per cabang — foto tempat, nomor WhatsApp konfirmasi, &amp; tarif otomatis diterapkan ke seluruh kamar di cabang tersebut.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openCreateRoom}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={15} />
                    <span>Tambah Kamar</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[980px]">
                    <thead>
                      <tr className="bg-black/20 border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                        <th className="py-2.5 px-4 font-bold">Foto Tempat</th>
                        <th className="py-2.5 px-4 font-bold">Cabang</th>
                        <th className="py-2.5 px-2 font-bold text-emerald-300">WhatsApp Konfirmasi</th>
                        <th className="py-2.5 px-2 font-bold text-amber-300">3 Jam (Rp)</th>
                        <th className="py-2.5 px-2 font-bold text-amber-300">6 Jam (Rp)</th>
                        <th className="py-2.5 px-2 font-bold text-amber-300">12 Jam (Rp)</th>
                        <th className="py-2.5 px-2 font-bold text-amber-300">24 Jam (Rp)</th>
                        <th className="py-2.5 px-4 font-bold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] text-xs">
                      {groupedRoomsByBranch.map((group) => {
                        const draft = getBranchPriceDraft(group);
                        const waDraft = getBranchWaDraft(group);
                        const waDirty = isBranchWaDirty(group);
                        const mismatch = hasBranchPriceMismatch(group);
                        const dirty = isBranchPriceDirty(group);
                        const isSavingThis = savingBranchPriceKey === group.key;
                        const isUploadingBranchImg = uploadingBranchImageKey === group.key;
                        const sample = group.rooms[0];
                        const branchImage = group.rooms.find((r) => r.image)?.image || '';

                        return (
                          <tr
                            key={group.key}
                            className={`transition-colors ${
                              dirty ? 'bg-amber-500/[0.06]' : 'hover:bg-white/[0.02]'
                            }`}
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <div className="w-16 h-11 rounded-lg overflow-hidden bg-black/40 border border-white/10 shrink-0 flex items-center justify-center">
                                  {branchImage ? (
                                    <img
                                      src={branchImage}
                                      alt={group.name}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <Building2 size={16} className="text-slate-600" />
                                  )}
                                </div>
                                <label
                                  className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-all ${
                                    isUploadingBranchImg
                                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-300 opacity-75 pointer-events-none'
                                      : 'bg-white/[0.06] hover:bg-amber-500/15 border-white/15 hover:border-amber-400/40 text-amber-300'
                                  }`}
                                  title="Upload 1 Foto untuk seluruh cabang ini"
                                >
                                  {isUploadingBranchImg ? (
                                    <RefreshCw size={12} className="animate-spin" />
                                  ) : (
                                    <Upload size={12} />
                                  )}
                                  <span>{isUploadingBranchImg ? '...' : 'Upload'}</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleBranchImageUpload(group, f);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              </div>
                            </td>

                            <td className="py-3 px-4">
                              <p className="font-black text-white">{group.name}</p>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[10px] text-slate-400">
                                  {group.rooms.length} Kamar
                                </span>
                                {mismatch && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">
                                    Tarif kamar belum seragam
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-2">
                              <input
                                type="tel"
                                value={waDraft}
                                onChange={(e) =>
                                  setBranchWaDrafts((prev) => ({ ...prev, [group.key]: e.target.value }))
                                }
                                placeholder="62812xxxxxxxx"
                                className={`w-36 px-2.5 py-1.5 rounded-lg border text-xs font-bold font-mono focus:outline-none ${
                                  waDirty
                                    ? 'bg-emerald-500/15 border-emerald-400 text-emerald-200'
                                    : waDraft === '6281234567890' || !waDraft
                                    ? 'bg-rose-500/10 border-rose-500/40 text-rose-200 focus:border-emerald-400'
                                    : 'bg-black/35 border-white/10 text-emerald-300 focus:border-emerald-400'
                                }`}
                              />
                            </td>

                            {(['price_3h', 'price_6h', 'price_12h', 'price_24h'] as const).map((field) => (
                              <td key={field} className="py-3 px-2">
                                <input
                                  type="number"
                                  min={0}
                                  step={5000}
                                  value={draft[field]}
                                  onChange={(e) =>
                                    updateBranchPriceDraftField(group, field, Number(e.target.value))
                                  }
                                  className={`w-28 px-2.5 py-1.5 rounded-lg border text-xs font-bold font-mono focus:outline-none ${
                                    sample && Number(draft[field]) !== Number(sample[field])
                                      ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                                      : 'bg-black/35 border-white/10 text-white focus:border-amber-400'
                                  }`}
                                />
                              </td>
                            ))}

                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                disabled={isSavingThis || !dirty}
                                onClick={() => handleSaveBranchPrice(group)}
                                className={`px-3.5 py-2 rounded-xl font-black text-[11px] inline-flex items-center gap-1.5 transition-all ${
                                  dirty
                                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20 cursor-pointer'
                                    : 'bg-white/[0.06] text-slate-500 cursor-not-allowed'
                                } disabled:opacity-60`}
                              >
                                {isSavingThis ? (
                                  <RefreshCw size={12} className="animate-spin" />
                                ) : (
                                  <CheckCircle2 size={12} />
                                )}
                                <span>
                                  {isSavingThis
                                    ? 'Menyimpan...'
                                    : mismatch
                                    ? 'Samakan & Simpan'
                                    : 'Simpan Cabang'}
                                </span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Room List Grouped by Branch */}
              <div className="space-y-4">
                {groupedRoomsByBranch.map((group) => (
                  <div
                    key={group.key}
                    className="bg-[#0e1424] border border-white/10 rounded-2xl overflow-hidden shadow-xl"
                  >
                    <div className="px-4 py-2.5 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Building2 size={14} className="text-amber-400" />
                        <h4 className="text-xs font-black text-white">Daftar Kamar — {group.name}</h4>
                        <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-300">
                          {group.rooms.length} Kamar
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse min-w-[680px]">
                        <thead>
                          <tr className="bg-black/20 border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                            <th className="py-2.5 px-3.5 font-bold">Kamar</th>
                            <th className="py-2.5 px-2.5 font-bold">Status</th>
                            <th className="py-2.5 px-3 font-bold">Tarif Aktif (3h • 6h • 12h • 24h)</th>
                            <th className="py-2.5 px-3.5 font-bold text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06] text-xs">
                          {group.rooms.map((room) => {
                            const st = room.room_status || (room.is_available ? 'available' : 'maintenance');

                            return (
                              <tr key={room.id} className="hover:bg-white/[0.02] transition-colors">
                                <td className="py-2.5 px-3.5">
                                  <div className="flex items-center gap-2">
                                    <span className="px-2 py-0.5 rounded-lg bg-white/10 text-amber-300 font-mono text-[10px] font-black shrink-0">
                                      {room.room_code || `TR-${String(room.id).padStart(3, '0')}`}
                                    </span>
                                    <div className="min-w-0">
                                      <p className="font-bold text-white truncate max-w-[200px]">{room.name}</p>
                                      <p className="text-[10px] text-slate-400 truncate max-w-[200px]">
                                        {room.room_type}
                                      </p>
                                    </div>
                                  </div>
                                </td>

                                <td className="py-2.5 px-2.5">
                                  <select
                                    value={st}
                                    onChange={(e) =>
                                      handleChangeRoomStatus(room, e.target.value as RoomHousekeepingStatus)
                                    }
                                    className="px-2 py-1.5 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] font-bold text-white focus:outline-none"
                                  >
                                    <option value="available" className="bg-[#0e1424]">Ready</option>
                                    <option value="occupied" className="bg-[#0e1424]">Occupied</option>
                                    <option value="dirty" className="bg-[#0e1424]">Dirty</option>
                                    <option value="maintenance" className="bg-[#0e1424]">Maintenance</option>
                                  </select>
                                </td>

                                <td className="py-2.5 px-3">
                                  <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                                    <span className="px-2 py-0.5 rounded-lg bg-white/[0.04] text-slate-300">
                                      3h: <strong className="text-amber-300">{formatRp(room.price_3h)}</strong>
                                    </span>
                                    <span className="px-2 py-0.5 rounded-lg bg-white/[0.04] text-slate-300">
                                      6h: <strong className="text-amber-300">{formatRp(room.price_6h)}</strong>
                                    </span>
                                    <span className="px-2 py-0.5 rounded-lg bg-white/[0.04] text-slate-300">
                                      12h: <strong className="text-amber-300">{formatRp(room.price_12h)}</strong>
                                    </span>
                                    <span className="px-2 py-0.5 rounded-lg bg-white/[0.04] text-slate-300">
                                      24h: <strong className="text-amber-300">{formatRp(room.price_24h)}</strong>
                                    </span>
                                  </div>
                                </td>

                                <td className="py-2.5 px-3.5 text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openEditRoom(room)}
                                      className="p-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                                      title="Edit Detail Kamar"
                                    >
                                      <Edit3 size={14} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteRoom(room)}
                                      className="p-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                                      title="Hapus Kamar"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ==================== TAB 4: REPORTS & ANALYTICS (MANAGER ONLY) ==================== */}
          {activeTab === 'reports' && isManager && (
            <div className="space-y-5">
              {/* Filter Bar + Export CSV */}
              <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { label: 'Hari Ini', s: todayStr(), e: todayStr() },
                    { label: '7 Hari', s: daysAgoStr(7), e: todayStr() },
                    { label: '30 Hari', s: daysAgoStr(30), e: todayStr() },
                    { label: 'Semua', s: '', e: '' },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setReportStart(p.s);
                        setReportEnd(p.e);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                        reportStart === p.s && reportEnd === p.e
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-white/[0.06] text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                  <input
                    type="date"
                    value={reportStart}
                    onChange={(e) => setReportStart(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white"
                  />
                  <input
                    type="time"
                    value={reportStartTime}
                    onChange={(e) => setReportStartTime(e.target.value)}
                    title="Jam Mulai (WIB)"
                    className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white font-mono"
                  />
                  <span className="text-xs text-slate-400">s/d</span>
                  <input
                    type="date"
                    value={reportEnd}
                    onChange={(e) => setReportEnd(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white"
                  />
                  <input
                    type="time"
                    value={reportEndTime}
                    onChange={(e) => setReportEndTime(e.target.value)}
                    title="Jam Selesai (WIB)"
                    className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white font-mono"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={14} />
                  <span>Export CSV ({reportData?.bookings?.length ?? 0})</span>
                </button>
              </div>

              {/* Report Summary Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-[#0e1424] border border-emerald-500/30 rounded-2xl p-4">
                  <span className="text-[11px] text-slate-400 block">Pendapatan Lunas (Paid)</span>
                  <strong className="text-lg font-black text-emerald-400">
                    {formatRp(reportData?.summary.paid_revenue)}
                  </strong>
                  <span className="text-[10px] text-emerald-300/80 block mt-0.5">
                    {reportData?.summary.paid_count ?? 0} transaksi lunas
                  </span>
                </div>
                <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-4">
                  <span className="text-[11px] text-slate-400 block">Tagihan Belum Dibayar</span>
                  <strong className="text-lg font-black text-amber-400">
                    {formatRp(reportData?.summary.unpaid_revenue)}
                  </strong>
                </div>
                <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-4">
                  <span className="text-[11px] text-slate-400 block">Rata-Rata Transaksi</span>
                  <strong className="text-lg font-black text-white">
                    {formatRp(reportData?.summary.avg_order_value)}
                  </strong>
                </div>
                <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-4">
                  <span className="text-[11px] text-slate-400 block">Walk-In vs Online</span>
                  <strong className="text-lg font-black text-sky-400">
                    {reportData?.summary.walk_in_count ?? 0} / {reportData?.summary.online_count ?? 0}
                  </strong>
                </div>
              </div>

              {/* Breakdown Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* By Duration Package */}
                <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-white mb-4">Performa Paket Durasi (3h / 6h / 12h / 24h)</h3>
                  <div className="space-y-3">
                    {[3, 6, 12, 24].map((h) => {
                      const row = reportData?.by_duration.find((d) => d.duration_hours === h);
                      const count = row?.bookings || 0;
                      const rev = row?.paid_revenue || 0;
                      const maxRev = Math.max(1, ...(reportData?.by_duration.map((d) => d.paid_revenue) || [1]));
                      const pct = Math.round((rev / maxRev) * 100);
                      return (
                        <div key={h} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-200">
                              Paket {h} Jam <span className="text-slate-400 font-normal">({count} booking)</span>
                            </span>
                            <span className="font-black text-amber-300">{formatRp(rev)}</span>
                          </div>
                          <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* By Payment Method */}
                <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-white mb-4">Metode Pembayaran</h3>
                  {(!reportData?.by_payment || reportData.by_payment.length === 0) ? (
                    <p className="text-xs text-slate-500">Belum ada data transaksi pada periode ini.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {reportData.by_payment.map((pm) => (
                        <div
                          key={pm.payment_method}
                          className="p-3 rounded-xl bg-white/[0.04] border border-white/5 flex items-center justify-between text-xs"
                        >
                          <div>
                            <strong className="text-white uppercase">{pm.payment_method}</strong>
                            <span className="text-slate-400 ml-2">({pm.bookings} transaksi)</span>
                          </div>
                          <span className="font-black text-emerald-400">{formatRp(pm.paid_revenue)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Top Rooms & Daily Trend */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-white mb-3">Kamar Transit Terlaris</h3>
                  {(!reportData?.by_room || reportData.by_room.length === 0) ? (
                    <p className="text-xs text-slate-500">Belum ada data kamar pada periode ini.</p>
                  ) : (
                    <div className="space-y-2">
                      {reportData.by_room.map((r, idx) => (
                        <div
                          key={r.room_name}
                          className="p-2.5 rounded-xl bg-white/[0.03] flex items-center justify-between text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-5 h-5 rounded-full bg-amber-400/20 text-amber-300 font-black text-[10px] flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span className="text-slate-200 font-semibold truncate">{r.room_name}</span>
                          </div>
                          <div className="text-right shrink-0 ml-2">
                            <span className="text-amber-300 font-black block">{formatRp(r.paid_revenue)}</span>
                            <span className="text-[10px] text-slate-400">{r.bookings} booking</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-white mb-3">Rekap Harian</h3>
                  {(!reportData?.daily || reportData.daily.length === 0) ? (
                    <p className="text-xs text-slate-500">Belum ada rekap harian pada periode ini.</p>
                  ) : (
                    <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                      {reportData.daily.map((d) => (
                        <div
                          key={d.day}
                          className="p-2.5 rounded-xl bg-white/[0.03] flex items-center justify-between text-xs"
                        >
                          <span className="font-mono text-slate-300">{d.day}</span>
                          <span className="text-slate-400">{d.bookings} pesanan</span>
                          <span className="font-black text-emerald-400">{formatRp(d.paid_revenue)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB 5: ADMIN USERS (MANAGER ONLY) ==================== */}
          {activeTab === 'admins' && isManager && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0e1424] border border-white/10 rounded-2xl p-4">
                <div>
                  <h3 className="text-sm font-bold text-white">Daftar User Admin &amp; Penempatan Cabang</h3>
                  <p className="text-xs text-slate-400">
                    Tentukan cabang untuk tiap admin. Admin cabang hanya melihat kamar, reservasi, &amp; laporan cabangnya sendiri.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateAdmin}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus size={14} />
                  <span>Tambah User Admin</span>
                </button>
              </div>

              {/* Quick Branch Management Strip */}
              {!adminSession.admin.branch_id && (
                <div className="bg-[#0e1424] border border-white/10 rounded-2xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-300">Daftar Cabang Transit ({branches.length})</span>
                    <form onSubmit={handleCreateBranch} className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                      <input
                        type="text"
                        required
                        value={newBranchName}
                        onChange={(e) => setNewBranchName(e.target.value)}
                        placeholder="Nama cabang baru..."
                        className="flex-1 sm:w-44 px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                      />
                      <input
                        type="text"
                        value={newBranchCity}
                        onChange={(e) => setNewBranchCity(e.target.value)}
                        placeholder="Kota"
                        className="w-28 px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="submit"
                        disabled={savingBranch}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50"
                      >
                        + Cabang
                      </button>
                    </form>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {branches.map((b) => (
                      <div
                        key={b.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/[0.05] border border-white/10 text-[11px]"
                      >
                        <span className="font-bold text-white">{b.name}</span>
                        <span className="text-[10px] text-slate-400">
                          ({b.rooms_count || 0} kamar • {b.admins_count || 0} admin)
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteBranch(b)}
                          className="text-slate-500 hover:text-rose-400 cursor-pointer ml-0.5"
                          title="Hapus Cabang"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
                {adminUsers.map((u) => {
                  const isSelf = u.id === adminSession.admin.id;
                  return (
                    <div
                      key={u.id}
                      className={`bg-[#0e1424] border rounded-2xl p-3 sm:p-4 flex flex-col justify-between gap-3 ${
                        isSelf ? 'border-amber-400/50' : 'border-white/10'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
                        <div className="flex items-center justify-between sm:block">
                          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-amber-500/20 border border-amber-400/30 text-amber-300 font-black text-xs flex items-center justify-center shrink-0">
                            {(u.name || u.username).slice(0, 2).toUpperCase()}
                          </div>
                          {isSelf && (
                            <span className="sm:hidden px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black uppercase">
                              Anda
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h4 className="text-xs sm:text-sm font-bold text-white truncate">{u.name}</h4>
                            {isSelf && (
                              <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black uppercase">
                                Anda
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] sm:text-xs text-slate-400 truncate">@{u.username}</p>
                          {u.email && <p className="text-[10px] sm:text-[11px] text-slate-500 truncate">{u.email}</p>}
                          <div className="flex flex-wrap items-center gap-1 mt-1.5">
                            <span className="px-1.5 sm:px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[9px] sm:text-[10px] font-bold uppercase">
                              {u.role}
                            </span>
                            <span
                              className={`px-1.5 sm:px-2 py-0.5 rounded-full border text-[9px] sm:text-[10px] font-bold ${
                                u.is_active
                                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                  : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                              }`}
                            >
                              {u.is_active ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </div>
                          <div className="mt-1.5">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-lg border text-[9px] sm:text-[10px] font-bold truncate max-w-full ${
                                u.branch_id
                                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                  : 'bg-purple-500/15 border-purple-500/30 text-purple-300'
                              }`}
                            >
                              {u.branch_name || (u.branch_id ? `Cabang #${u.branch_id}` : 'Semua Cabang (Global)')}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditAdmin(u)}
                          className="w-full sm:flex-1 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] sm:text-xs font-bold text-slate-200 cursor-pointer"
                        >
                          Edit
                        </button>
                        {!isSelf && (
                          <div className="flex items-center gap-1.5 w-full sm:w-auto">
                            <button
                              type="button"
                              onClick={() => handleToggleAdminActive(u)}
                              className="flex-1 sm:flex-none px-2 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] sm:text-[11px] font-bold cursor-pointer"
                            >
                              {u.is_active ? 'Suspend' : 'Aktif'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAdminUser(u)}
                              className="p-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 cursor-pointer"
                              title="Hapus User"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR (Easy Thumb Navigation) */}
      <nav
        aria-label="Transit Admin Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-[#090d16]/95 backdrop-blur-xl border-t border-white/10 px-2 pt-1.5 pb-[calc(env(safe-area-inset-bottom,0px)+0.4rem)] shadow-[0_-8px_30px_rgba(0,0,0,0.85)]"
      >
        <div className={`grid gap-1 max-w-lg mx-auto ${isManager ? 'grid-cols-5' : 'grid-cols-2'}`}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-all cursor-pointer active:scale-95 ${
                  active
                    ? 'bg-amber-400/15 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="relative">
                  <Icon size={18} className={active ? 'text-amber-400' : ''} />
                  {item.badge !== undefined && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black flex items-center justify-center">
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className={`text-[10px] mt-1 font-bold truncate max-w-full ${active ? 'text-amber-300' : 'text-slate-400'}`}>
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ==================== MODAL: WALK-IN / NEW RESERVATION ==================== */}
      <AnimatePresence>
        {walkInModalOpen && (
          <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-[#0e1424] border border-white/15 rounded-3xl p-5 sm:p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <LogIn size={17} className="text-emerald-400" />
                  <span>Walk-In Check-In / Reservasi Front Office</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setWalkInModalOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSaveWalkIn} className="space-y-3.5 text-xs">
                <div>
                  <label className="font-bold text-slate-300 block mb-1">Pilih Kamar Transit *</label>
                  <select
                    required
                    value={walkInForm.room_id}
                    onChange={(e) => setWalkInForm({ ...walkInForm, room_id: Number(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id} className="bg-[#0e1424]">
                        [{r.room_code || `TR-${r.id}`}] {r.name} ({r.room_status || 'available'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-300 block mb-1">Paket Durasi *</label>
                  <div className="grid grid-cols-4 gap-2">
                    {([3, 6, 12, 24] as const).map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => setWalkInForm({ ...walkInForm, duration_hours: h })}
                        className={`py-2 rounded-xl border font-bold cursor-pointer ${
                          walkInForm.duration_hours === h
                            ? 'bg-amber-400 text-slate-950 border-amber-300'
                            : 'bg-white/[0.05] text-slate-200 border-white/10'
                        }`}
                      >
                        {h} Jam
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Nama Tamu *</label>
                    <input
                      type="text"
                      required
                      value={walkInForm.guest_name}
                      onChange={(e) => setWalkInForm({ ...walkInForm, guest_name: e.target.value })}
                      placeholder="Nama sesuai KTP"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">No. HP / WhatsApp *</label>
                    <input
                      type="tel"
                      required
                      value={walkInForm.guest_phone}
                      onChange={(e) => setWalkInForm({ ...walkInForm, guest_phone: e.target.value })}
                      placeholder="0812xxxxxxxx"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">No. KTP / Identitas</label>
                    <input
                      type="text"
                      value={walkInForm.guest_id_number}
                      onChange={(e) => setWalkInForm({ ...walkInForm, guest_id_number: e.target.value })}
                      placeholder="3173xxxxxxxxxxxx"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Sumber Pemesanan</label>
                    <select
                      value={walkInForm.source}
                      onChange={(e) => setWalkInForm({ ...walkInForm, source: e.target.value as any })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    >
                      <option value="walk_in" className="bg-[#0e1424]">Walk-In (Datang Langsung)</option>
                      <option value="whatsapp" className="bg-[#0e1424]">WhatsApp</option>
                      <option value="phone" className="bg-[#0e1424]">Telepon</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Tanggal Check-In</label>
                    <input
                      type="date"
                      value={walkInForm.check_in_date}
                      onChange={(e) => setWalkInForm({ ...walkInForm, check_in_date: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Jam Check-In</label>
                    <input
                      type="time"
                      value={walkInForm.check_in_time}
                      onChange={(e) => setWalkInForm({ ...walkInForm, check_in_time: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Status Awal</label>
                    <select
                      value={walkInForm.status}
                      onChange={(e) => setWalkInForm({ ...walkInForm, status: e.target.value as any })}
                      className="w-full px-2.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    >
                      <option value="checked_in" className="bg-[#0e1424]">Langsung Check-In</option>
                      <option value="confirmed" className="bg-[#0e1424]">Confirmed</option>
                      <option value="pending" className="bg-[#0e1424]">Pending</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Pembayaran</label>
                    <select
                      value={walkInForm.payment_method}
                      onChange={(e) => setWalkInForm({ ...walkInForm, payment_method: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    >
                      <option value="qris" className="bg-[#0e1424]">QRIS (Default)</option>
                      <option value="cash" className="bg-[#0e1424]">Cash / Tunai</option>
                      <option value="transfer" className="bg-[#0e1424]">Transfer Bank</option>
                      <option value="whatsapp" className="bg-[#0e1424]">WhatsApp</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Status Bayar</label>
                    <select
                      value={walkInForm.payment_status}
                      onChange={(e) => setWalkInForm({ ...walkInForm, payment_status: e.target.value as any })}
                      className="w-full px-2.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    >
                      <option value="paid" className="bg-[#0e1424]">Lunas (Paid)</option>
                      <option value="unpaid" className="bg-[#0e1424]">Belum Bayar</option>
                    </select>
                  </div>
                </div>

                {/* Optional Custom / Promo Price with Guardrail & Audit */}
                <div className="p-3 rounded-2xl bg-purple-500/10 border border-purple-500/25 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-purple-300 text-[11px]">
                      Harga Custom / Promo FO (Opsional)
                    </label>
                    {!isManager && walkInPrice > 0 && (
                      <span className="text-[10px] text-slate-400">
                        Min FO: <strong className="text-amber-300">{formatRp(Math.round(walkInPrice * 0.7))}</strong>
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={0}
                      value={walkInForm.custom_amount}
                      onChange={(e) => setWalkInForm({ ...walkInForm, custom_amount: e.target.value })}
                      placeholder={`Kosongkan = ${formatRp(walkInPrice)}`}
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-white font-bold"
                    />
                    <input
                      type="text"
                      required={walkInForm.custom_amount !== '' && Number(walkInForm.custom_amount) !== walkInPrice}
                      value={walkInForm.promo_reason}
                      onChange={(e) => setWalkInForm({ ...walkInForm, promo_reason: e.target.value })}
                      placeholder="Alasan promo (wajib jika custom)"
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-300 block mb-1">Catatan</label>
                  <input
                    type="text"
                    value={walkInForm.notes}
                    onChange={(e) => setWalkInForm({ ...walkInForm, notes: e.target.value })}
                    placeholder="Opsional..."
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                  />
                </div>

                <div className="pt-3 border-t border-white/10 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-slate-400 block uppercase">Total Tarif ({walkInForm.duration_hours} Jam)</span>
                    {walkInForm.custom_amount !== '' && Number(walkInForm.custom_amount) > 0 && Number(walkInForm.custom_amount) !== walkInPrice ? (
                      <div className="flex items-baseline gap-2">
                        <strong className="text-lg font-black text-purple-300">{formatRp(Number(walkInForm.custom_amount))}</strong>
                        <span className="text-xs text-slate-500 line-through">{formatRp(walkInPrice)}</span>
                      </div>
                    ) : (
                      <strong className="text-lg font-black text-amber-400">{formatRp(walkInPrice)}</strong>
                    )}
                    {walkInPriceResult.appliedRuleName && (
                      <span className="block text-[10px] text-purple-300 font-bold">
                        ⚡ {walkInPriceResult.appliedRuleName}
                      </span>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={savingWalkIn}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
                  >
                    {savingWalkIn ? 'Menyimpan...' : 'Simpan & Proses'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================== MODAL: ADD / EDIT ROOM ==================== */}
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
                  className="w-8 h-8 rounded-full bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSaveRoom} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Kode Kamar</label>
                    <input
                      type="text"
                      value={roomForm.room_code}
                      onChange={(e) => setRoomForm({ ...roomForm, room_code: e.target.value })}
                      placeholder="TR-101"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-300 block mb-1">Nama Kamar *</label>
                    <input
                      type="text"
                      required
                      value={roomForm.name}
                      onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })}
                      placeholder="Suite Transit 101 — Greenville"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Cabang</label>
                    <select
                      value={roomForm.branch_id}
                      disabled={Boolean(adminSession.admin.branch_id)}
                      onChange={(e) => setRoomForm({ ...roomForm, branch_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white disabled:opacity-60"
                    >
                      <option value="" className="bg-[#0e1424]">Tanpa Cabang / Umum</option>
                      {branches.map((b) => (
                        <option key={b.id} value={String(b.id)} className="bg-[#0e1424]">
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Tipe Kamar</label>
                    <input
                      type="text"
                      value={roomForm.room_type}
                      onChange={(e) => setRoomForm({ ...roomForm, room_type: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Lokasi / Area</label>
                    <input
                      type="text"
                      value={roomForm.location}
                      onChange={(e) => setRoomForm({ ...roomForm, location: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Status Kamar</label>
                    <select
                      value={roomForm.room_status}
                      onChange={(e) => setRoomForm({ ...roomForm, room_status: e.target.value as RoomHousekeepingStatus })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    >
                      <option value="available" className="bg-[#0e1424]">Ready / Clean</option>
                      <option value="occupied" className="bg-[#0e1424]">Occupied</option>
                      <option value="dirty" className="bg-[#0e1424]">Dirty</option>
                      <option value="maintenance" className="bg-[#0e1424]">Maintenance</option>
                    </select>
                  </div>
                </div>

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

                <div>
                  <label className="font-bold text-slate-300 block mb-1">Foto Kamar (URL atau Upload)</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={roomForm.image}
                      onChange={(e) => setRoomForm({ ...roomForm, image: e.target.value })}
                      placeholder="https://... atau klik Upload"
                      className="flex-1 px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                    <label className="px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-amber-300 font-bold flex items-center gap-1.5 cursor-pointer shrink-0">
                      {uploadingImg ? <RefreshCw size={14} className="animate-spin" /> : <Upload size={14} />}
                      <span>Upload</span>
                      <input type="file" accept="image/*" onChange={handleImageFileChange} className="hidden" />
                    </label>
                  </div>
                  {roomForm.image && (
                    <div className="mt-2 relative w-full h-36 rounded-xl overflow-hidden bg-black/40 border border-white/10">
                      <img
                        src={roomForm.image}
                        alt="Preview foto kamar"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Alamat Lengkap</label>
                    <input
                      type="text"
                      value={roomForm.address}
                      onChange={(e) => setRoomForm({ ...roomForm, address: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">WhatsApp Admin</label>
                    <input
                      type="text"
                      value={roomForm.whatsapp_number}
                      onChange={(e) => setRoomForm({ ...roomForm, whatsapp_number: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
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

                <div className="flex items-center gap-5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={roomForm.is_available}
                      onChange={(e) => setRoomForm({ ...roomForm, is_available: e.target.checked })}
                      className="accent-amber-400"
                    />
                    <span className="font-bold text-slate-200">Tampilkan di halaman publik</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={roomForm.is_featured}
                      onChange={(e) => setRoomForm({ ...roomForm, is_featured: e.target.checked })}
                      className="accent-amber-400"
                    />
                    <span className="font-bold text-slate-200">Favorit</span>
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setRoomModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-white/5 text-slate-300 font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingRoom}
                    className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-black uppercase cursor-pointer disabled:opacity-50"
                  >
                    {savingRoom ? 'Menyimpan...' : 'Simpan Kamar'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================== MODAL: ADD / EDIT ADMIN USER ==================== */}
      <AnimatePresence>
        {adminModalOpen && (
          <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="w-full max-w-md bg-[#0e1424] border border-white/15 rounded-3xl p-5 sm:p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
                <h2 className="text-base font-bold text-white">
                  {editingAdmin ? `Edit Admin: @${editingAdmin.username}` : 'Tambah User Admin Transit'}
                </h2>
                <button
                  type="button"
                  onClick={() => setAdminModalOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSaveAdminUser} className="space-y-3.5 text-xs">
                {!editingAdmin && (
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Username *</label>
                    <input
                      type="text"
                      required
                      value={adminForm.username}
                      onChange={(e) => setAdminForm({ ...adminForm, username: e.target.value })}
                      placeholder="frontoffice1"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                )}

                <div>
                  <label className="font-bold text-slate-300 block mb-1">Nama Lengkap *</label>
                  <input
                    type="text"
                    required
                    value={adminForm.name}
                    onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })}
                    placeholder="Staff Front Office"
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-300 block mb-1">Email (Opsional)</label>
                  <input
                    type="email"
                    value={adminForm.email}
                    onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })}
                    placeholder="staff@highlanderstay.com"
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Role</label>
                    <select
                      value={adminForm.role}
                      onChange={(e) => setAdminForm({ ...adminForm, role: e.target.value as any })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    >
                      <option value="owner" className="bg-[#0e1424]">Owner</option>
                      <option value="admin" className="bg-[#0e1424]">Admin</option>
                      <option value="cashier" className="bg-[#0e1424]">Cashier / Front Office</option>
                    </select>
                  </div>

                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Penempatan Cabang</label>
                    <select
                      value={adminForm.branch_id}
                      onChange={(e) => setAdminForm({ ...adminForm, branch_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    >
                      <option value="" className="bg-[#0e1424]">Semua Cabang (Global)</option>
                      {branches.map((b) => (
                        <option key={b.id} value={String(b.id)} className="bg-[#0e1424]">
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-300 block mb-1">
                    {editingAdmin ? 'Password Baru (kosongkan jika tidak diganti)' : 'Password *'}
                  </label>
                  <input
                    type="password"
                    required={!editingAdmin}
                    minLength={4}
                    value={adminForm.password}
                    onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })}
                    placeholder="Minimal 4 karakter"
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setAdminModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-white/5 text-slate-300 font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingAdmin}
                    className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-black uppercase cursor-pointer disabled:opacity-50"
                  >
                    {savingAdmin ? 'Menyimpan...' : 'Simpan User'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================== MODAL: ADD / EDIT DYNAMIC PRICING RULE ==================== */}
      <AnimatePresence>
        {pricingModalOpen && (
          <div className="fixed inset-0 z-[88] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-[#0e1424] border border-white/15 rounded-3xl p-5 sm:p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Clock size={16} className="text-purple-400" />
                  <span>{editingRule ? 'Edit Aturan Harga' : 'Tambah Aturan Harga Dinamis'}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setPricingModalOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSavePricingRule} className="space-y-3.5 text-xs">
                <div>
                  <label className="font-bold text-slate-300 block mb-1">Nama Aturan *</label>
                  <input
                    type="text"
                    required
                    value={pricingForm.name}
                    onChange={(e) => setPricingForm({ ...pricingForm, name: e.target.value })}
                    placeholder="Misal: Tarif Malam (18:00-06:00) atau Tarif Weekend"
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Berlaku di Cabang</label>
                    <select
                      value={pricingForm.branch_id}
                      disabled={Boolean(adminSession.admin.branch_id)}
                      onChange={(e) => setPricingForm({ ...pricingForm, branch_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white disabled:opacity-60"
                    >
                      <option value="" className="bg-[#0e1424]">Semua Cabang</option>
                      {branches.map((b) => (
                        <option key={b.id} value={String(b.id)} className="bg-[#0e1424]">
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Berlaku di Kamar</label>
                    <select
                      value={pricingForm.room_id}
                      onChange={(e) => setPricingForm({ ...pricingForm, room_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    >
                      <option value="" className="bg-[#0e1424]">Semua Kamar</option>
                      {rooms.map((r) => (
                        <option key={r.id} value={String(r.id)} className="bg-[#0e1424]">
                          {r.room_code || `TR-${r.id}`} — {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Hari</label>
                    <select
                      value={pricingForm.day_type}
                      onChange={(e) => setPricingForm({ ...pricingForm, day_type: e.target.value as any })}
                      className="w-full px-2.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    >
                      <option value="all" className="bg-[#0e1424]">Setiap Hari</option>
                      <option value="weekday" className="bg-[#0e1424]">Weekday (Sen–Jum)</option>
                      <option value="weekend" className="bg-[#0e1424]">Weekend (Sab–Min)</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Jam Mulai</label>
                    <input
                      type="time"
                      required
                      value={pricingForm.start_time}
                      onChange={(e) => setPricingForm({ ...pricingForm, start_time: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300 block mb-1">Jam Selesai</label>
                    <input
                      type="time"
                      required
                      value={pricingForm.end_time}
                      onChange={(e) => setPricingForm({ ...pricingForm, end_time: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-white"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-slate-400">
                  Tips: Mendukung jam lintas tengah malam (misal <strong>18:00</strong> s/d <strong>06:00</strong>) atau seharian penuh (<strong>00:00</strong> s/d <strong>23:59</strong>).
                </p>

                <div className="p-3.5 rounded-2xl bg-purple-500/10 border border-purple-500/25">
                  <p className="text-[11px] font-black text-purple-300 uppercase tracking-wider mb-2">
                    Harga Khusus (Kosongkan jika ikut harga normal)
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-slate-300 block mb-1">3 Jam</label>
                      <input
                        type="number"
                        min={0}
                        placeholder="Normal"
                        value={pricingForm.price_3h}
                        onChange={(e) => setPricingForm({ ...pricingForm, price_3h: e.target.value })}
                        className="w-full px-2 py-2 rounded-xl bg-black/40 border border-white/10 text-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-300 block mb-1">6 Jam</label>
                      <input
                        type="number"
                        min={0}
                        placeholder="Normal"
                        value={pricingForm.price_6h}
                        onChange={(e) => setPricingForm({ ...pricingForm, price_6h: e.target.value })}
                        className="w-full px-2 py-2 rounded-xl bg-black/40 border border-white/10 text-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-300 block mb-1">12 Jam</label>
                      <input
                        type="number"
                        min={0}
                        placeholder="Normal"
                        value={pricingForm.price_12h}
                        onChange={(e) => setPricingForm({ ...pricingForm, price_12h: e.target.value })}
                        className="w-full px-2 py-2 rounded-xl bg-black/40 border border-white/10 text-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-300 block mb-1">24 Jam</label>
                      <input
                        type="number"
                        min={0}
                        placeholder="Normal"
                        value={pricingForm.price_24h}
                        onChange={(e) => setPricingForm({ ...pricingForm, price_24h: e.target.value })}
                        className="w-full px-2 py-2 rounded-xl bg-black/40 border border-white/10 text-white font-bold"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <label className="font-bold text-slate-300">Prioritas:</label>
                    <input
                      type="number"
                      value={pricingForm.priority}
                      onChange={(e) => setPricingForm({ ...pricingForm, priority: Number(e.target.value) })}
                      className="w-16 px-2 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-white font-bold"
                    />
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pricingForm.is_active}
                      onChange={(e) => setPricingForm({ ...pricingForm, is_active: e.target.checked })}
                      className="accent-purple-400"
                    />
                    <span className="font-bold text-slate-200">Aktifkan Aturan</span>
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setPricingModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-white/5 text-slate-300 font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingRule}
                    className="px-5 py-2 rounded-xl bg-purple-500 hover:bg-purple-400 text-white font-black uppercase cursor-pointer disabled:opacity-50"
                  >
                    {savingRule ? 'Menyimpan...' : 'Simpan Aturan'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================== MODAL: ROOM ORDER HISTORY ==================== */}
      <AnimatePresence>
        {historyRoom && (() => {
          const roomOrders = bookings.filter(
            (b) => b.room_id === historyRoom.id || b.room_name === historyRoom.name
          );
          const roomPaidRevenue = roomOrders
            .filter((b) => b.payment_status === 'paid')
            .reduce((sum, b) => sum + Number(b.amount || 0), 0);

          return (
            <div className="fixed inset-0 z-[88] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
              <motion.div
                initial={{ opacity: 0, y: 30, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 20, scale: 0.98 }}
                className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#0e1424] border border-white/15 rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl"
              >
                <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-3 shrink-0">
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2 truncate">
                      <History size={17} className="text-amber-400 shrink-0" />
                      <span>History Pesanan — {historyRoom.room_code || `TR-${historyRoom.id}`}</span>
                    </h2>
                    <p className="text-[11px] text-slate-400 truncate">{historyRoom.name}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHistoryRoom(null)}
                    className="w-8 h-8 rounded-full bg-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X size={16} />
                  </button>
                </div>

                {/* Room History Summary */}
                <div className="grid grid-cols-2 gap-2.5 mb-4 shrink-0">
                  <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/10">
                    <span className="text-[10px] text-slate-400 block">Total Pesanan Kamar Ini</span>
                    <strong className="text-base font-black text-white">{roomOrders.length} Pesanan</strong>
                  </div>
                  <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/10">
                    <span className="text-[10px] text-slate-400 block">Total Pendapatan (Lunas)</span>
                    <strong className="text-base font-black text-emerald-400">{formatRp(roomPaidRevenue)}</strong>
                  </div>
                </div>

                {/* Orders List */}
                <div className="overflow-y-auto space-y-2.5 pr-1 flex-1">
                  {roomOrders.length === 0 ? (
                    <div className="py-12 text-center bg-white/[0.02] border border-white/5 rounded-2xl">
                      <History size={28} className="text-slate-600 mx-auto mb-2" />
                      <p className="text-xs font-bold text-slate-400">Belum ada riwayat pesanan di kamar ini.</p>
                    </div>
                  ) : (
                    roomOrders.map((b) => {
                      const stMeta = STATUS_META[b.status] || STATUS_META.pending;
                      return (
                        <div
                          key={b.id}
                          className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-white/10 text-amber-300">
                                {b.reference}
                              </span>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${stMeta.cls}`}>
                                {stMeta.label}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                  b.payment_status === 'paid'
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                }`}
                              >
                                {b.payment_status === 'paid' ? 'LUNAS' : 'UNPAID'} ({String(b.payment_method || '').toUpperCase()})
                              </span>
                            </div>
                            <p className="font-bold text-white">
                              {b.guest_name} <span className="font-normal text-slate-400">• {b.guest_phone}</span>
                            </p>
                            <p className="text-[11px] text-slate-300">
                              Paket <strong className="text-amber-300">{b.duration_hours} Jam</strong> • In:{' '}
                              <strong>{b.check_in_date} {b.check_in_time}</strong>
                              {b.check_out_at ? ` → Out: ${b.check_out_at}` : ''}
                            </p>
                            {b.handled_by && (
                              <p className="text-[10px] text-slate-500">Petugas: {b.handled_by}</p>
                            )}
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/10">
                            <strong className="text-sm font-black text-amber-400">{formatRp(b.amount)}</strong>
                            <button
                              type="button"
                              onClick={() => setReceiptBooking(b)}
                              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
                            >
                              <Receipt size={12} />
                              <span>Struk</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* ==================== MODAL: FRONT OFFICE RECEIPT / STRUK ==================== */}
      <AnimatePresence>
        {receiptBooking && (
          <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm bg-white text-slate-900 rounded-3xl p-6 shadow-2xl"
            >
              <div className="text-center border-b border-dashed border-slate-300 pb-4 mb-4">
                <h3 className="text-base font-black tracking-tight">HIGHLANDERSTAY TRANSIT</h3>
                <p className="text-[11px] text-slate-500">Bukti Pembayaran &amp; Check-In Front Office</p>
                <p className="font-mono text-xs font-bold mt-2 bg-slate-100 inline-block px-3 py-1 rounded-lg">
                  {receiptBooking.reference}
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Tamu</span>
                  <strong className="text-right">{receiptBooking.guest_name}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">No. HP</span>
                  <strong>{receiptBooking.guest_phone}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Kamar</span>
                  <strong className="text-right max-w-[190px]">{receiptBooking.room_name}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Paket Durasi</span>
                  <strong>{receiptBooking.duration_hours} Jam</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Check-In</span>
                  <strong>{receiptBooking.check_in_date} {receiptBooking.check_in_time}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Check-Out</span>
                  <strong>{receiptBooking.check_out_at || '-'}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Pembayaran</span>
                  <strong className="uppercase">
                    {receiptBooking.payment_method} ({receiptBooking.payment_status})
                  </strong>
                </div>
                <div className="flex justify-between pt-3 mt-2 border-t border-dashed border-slate-300 text-sm">
                  <span className="font-bold">TOTAL</span>
                  <span className="font-black text-base">{formatRp(receiptBooking.amount)}</span>
                </div>
              </div>

              <div className="mt-6 flex gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer size={14} />
                  <span>Cetak Struk</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptBooking(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* EARLY / CUSTOM CHECK-IN TIME MODAL */}
      <AnimatePresence>
        {checkInModalBooking && (() => {
          const b = checkInModalBooking;
          const now = new Date();
          const pad = (n: number) => String(n).padStart(2, '0');
          const nowDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
          const nowTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
          const scheduledDt = new Date(`${b.check_in_date}T${b.check_in_time}:00`);
          const isEarly = b.status !== 'checked_in' && !isNaN(scheduledDt.getTime()) && now.getTime() < scheduledDt.getTime();
          const projectedCheckOut = computeProjectedCheckOut(checkInDateInput, checkInTimeInput, b.duration_hours);

          return (
            <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 12 }}
                className="w-full max-w-md rounded-3xl bg-[#0e1424] border border-white/15 p-5 shadow-2xl"
              >
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <h3 className="text-base font-black text-white flex items-center gap-2">
                      <Clock size={18} className="text-emerald-400" />
                      <span>{b.status === 'checked_in' ? 'Sesuaikan Jam Check-In' : 'Konfirmasi Check-In'}</span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {b.guest_name} • {b.room_name} ({b.duration_hours} Jam)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCheckInModalBooking(null)}
                    className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>

                {isEarly && (
                  <div className="mb-4 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs leading-relaxed">
                    <strong className="text-amber-300 block mb-0.5">Early Check-In Terdeteksi</strong>
                    Tamu tiba lebih awal dari jadwal ({b.check_in_date} {b.check_in_time}). Jam Check-In &amp; Check-Out otomatis disesuaikan agar durasi tetap <strong>{b.duration_hours} jam</strong> sesuai pembayaran.
                  </div>
                )}

                <form onSubmit={handleConfirmCheckIn} className="space-y-4">
                  <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/10 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Status Pembayaran</span>
                      <span className={`font-black uppercase ${b.payment_status === 'paid' ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {b.payment_status === 'paid' ? 'Lunas (Paid)' : b.payment_status}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Jadwal Awal</span>
                      <span className="text-slate-200 font-semibold">{b.check_in_date} {b.check_in_time} → {b.check_out_at || '-'}</span>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCheckInDateInput(nowDate);
                        setCheckInTimeInput(nowTime);
                      }}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold hover:bg-emerald-500/25 cursor-pointer"
                    >
                      Pakai Waktu Sekarang ({nowTime})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCheckInDateInput(b.check_in_date);
                        setCheckInTimeInput(b.check_in_time);
                      }}
                      className="flex-1 py-2 px-3 rounded-xl bg-white/5 border border-white/15 text-slate-300 text-[11px] font-bold hover:bg-white/10 cursor-pointer"
                    >
                      Sesuai Jadwal ({b.check_in_time})
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">Tanggal Check-In</label>
                      <input
                        type="date"
                        required
                        value={checkInDateInput}
                        onChange={(e) => setCheckInDateInput(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">Jam Check-In</label>
                      <input
                        type="time"
                        required
                        value={checkInTimeInput}
                        onChange={(e) => setCheckInTimeInput(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-xs">
                    <span className="text-emerald-200 font-semibold">Check-Out Baru ({b.duration_hours} Jam)</span>
                    <strong className="text-emerald-300 font-mono">{projectedCheckOut}</strong>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setCheckInModalBooking(null)}
                      className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/15 text-slate-300 text-xs font-bold cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={savingCheckIn}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50"
                    >
                      {savingCheckIn ? 'Menyimpan...' : b.status === 'checked_in' ? 'Simpan Jam Baru' : 'Konfirmasi Check-In'}
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* Admin-Only Edit History / Payment Modal */}
      <AnimatePresence>
        {editingHistoryBooking && isManager && (
          <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[#0e1424] border border-amber-500/35 p-5 sm:p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <Edit3 size={16} className="text-amber-400" />
                    <span>Edit History &amp; Pembayaran (Admin)</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {editingHistoryBooking.reference} • {editingHistoryBooking.room_name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingHistoryBooking(null)}
                  className="w-8 h-8 rounded-full bg-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              <form onSubmit={handleSaveHistoryEdit} className="space-y-4 text-xs">
                {/* Guest Identity */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">Nama Tamu *</label>
                    <input
                      type="text"
                      required
                      value={historyEditForm.guest_name}
                      onChange={(e) => setHistoryEditForm((f) => ({ ...f, guest_name: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">No. HP / WhatsApp *</label>
                    <input
                      type="text"
                      required
                      value={historyEditForm.guest_phone}
                      onChange={(e) => setHistoryEditForm((f) => ({ ...f, guest_phone: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">Email (Opsional)</label>
                    <input
                      type="email"
                      value={historyEditForm.guest_email}
                      onChange={(e) => setHistoryEditForm((f) => ({ ...f, guest_email: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">NIK / KTP</label>
                    <input
                      type="text"
                      value={historyEditForm.guest_id_number}
                      onChange={(e) => setHistoryEditForm((f) => ({ ...f, guest_id_number: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 font-mono text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                {/* Payment Details */}
                <div className="p-3.5 rounded-2xl bg-amber-500/[0.06] border border-amber-500/25 space-y-3">
                  <p className="text-[11px] font-black text-amber-300 uppercase tracking-wider">Detail Pembayaran</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">Nominal (Rp) *</label>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        required
                        value={historyEditForm.amount}
                        onChange={(e) => setHistoryEditForm((f) => ({ ...f, amount: Number(e.target.value) }))}
                        className="w-full px-3 py-2 rounded-xl bg-black/40 border border-amber-400/50 font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">Metode Bayar</label>
                      <select
                        value={historyEditForm.payment_method}
                        onChange={(e) => setHistoryEditForm((f) => ({ ...f, payment_method: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-amber-400"
                      >
                        <option value="qris" className="bg-[#0e1424]">QRIS</option>
                        <option value="cash" className="bg-[#0e1424]">Cash / Tunai</option>
                        <option value="transfer" className="bg-[#0e1424]">Transfer Bank</option>
                        <option value="doku" className="bg-[#0e1424]">DOKU Online</option>
                        <option value="edc" className="bg-[#0e1424]">EDC / Kartu</option>
                        <option value="whatsapp" className="bg-[#0e1424]">WhatsApp</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">Status Pembayaran</label>
                      <select
                        value={historyEditForm.payment_status}
                        onChange={(e) =>
                          setHistoryEditForm((f) => ({
                            ...f,
                            payment_status: e.target.value as TransitBooking['payment_status'],
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-amber-400"
                      >
                        <option value="paid" className="bg-[#0e1424]">LUNAS (Paid)</option>
                        <option value="unpaid" className="bg-[#0e1424]">BELUM BAYAR (Unpaid)</option>
                        <option value="refunded" className="bg-[#0e1424]">REFUNDED</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Time & Status Details */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">Durasi (Jam)</label>
                    <input
                      type="number"
                      min={1}
                      max={168}
                      required
                      value={historyEditForm.duration_hours}
                      onChange={(e) =>
                        setHistoryEditForm((f) => ({ ...f, duration_hours: Math.max(1, Number(e.target.value) || 1) }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 font-mono text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">Tgl Check-In</label>
                    <input
                      type="date"
                      required
                      value={historyEditForm.check_in_date}
                      onChange={(e) => setHistoryEditForm((f) => ({ ...f, check_in_date: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">Jam Check-In</label>
                    <input
                      type="time"
                      required
                      value={historyEditForm.check_in_time}
                      onChange={(e) => setHistoryEditForm((f) => ({ ...f, check_in_time: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">Status Pesanan</label>
                    <select
                      value={historyEditForm.status}
                      onChange={(e) =>
                        setHistoryEditForm((f) => ({ ...f, status: e.target.value as TransitBooking['status'] }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-amber-400"
                    >
                      <option value="checked_out" className="bg-[#0e1424]">Checked-Out</option>
                      <option value="cancelled" className="bg-[#0e1424]">Cancelled</option>
                      <option value="checked_in" className="bg-[#0e1424]">Checked-In</option>
                      <option value="confirmed" className="bg-[#0e1424]">Confirmed</option>
                      <option value="pending" className="bg-[#0e1424]">Pending</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Waktu Check-Out (Format: YYYY-MM-DD HH:mm)
                  </label>
                  <input
                    type="text"
                    value={historyEditForm.check_out_at}
                    onChange={(e) => setHistoryEditForm((f) => ({ ...f, check_out_at: e.target.value }))}
                    placeholder="2026-12-17 18:00"
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 font-mono text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">Alasan Promo (Opsional)</label>
                    <input
                      type="text"
                      value={historyEditForm.promo_reason}
                      onChange={(e) => setHistoryEditForm((f) => ({ ...f, promo_reason: e.target.value }))}
                      placeholder="Misal: Diskon member / koreksi tarif"
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">Catatan</label>
                    <input
                      type="text"
                      value={historyEditForm.notes}
                      onChange={(e) => setHistoryEditForm((f) => ({ ...f, notes: e.target.value }))}
                      placeholder="Catatan tambahan..."
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setEditingHistoryBooking(null)}
                    className="flex-1 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-300 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingHistoryEdit}
                    className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-lg shadow-amber-500/20"
                  >
                    {savingHistoryEdit ? (
                      <RefreshCw size={13} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={14} />
                    )}
                    <span>{savingHistoryEdit ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Front Office Add Time Modal */}
      <AnimatePresence>
        {extendTimeBooking && (
          <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="w-full max-w-md rounded-3xl bg-[#0e1424] border border-sky-500/35 p-5 sm:p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <Clock size={16} className="text-sky-400" />
                    <span>Tambah Waktu (Add Time)</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {extendTimeBooking.guest_name} • {extendTimeBooking.room_name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setExtendTimeBooking(null)}
                  className="w-8 h-8 rounded-full bg-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="p-3 rounded-2xl bg-black/30 border border-white/5 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Durasi Saat Ini</span>
                  <strong className="text-white">{extendTimeBooking.duration_hours} Jam</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Check-Out Saat Ini</span>
                  <strong className="text-amber-300">{extendTimeBooking.check_out_at || '-'}</strong>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block mb-2">
                  Pilih Tambahan Durasi
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[1, 2, 3, 6, 12, 24].map((hrs) => {
                    const active = extendTimeHours === hrs;
                    return (
                      <button
                        key={hrs}
                        type="button"
                        onClick={() => setExtendTimeHours(hrs)}
                        className={`py-2.5 px-2 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                          active
                            ? 'bg-sky-400 text-slate-950 border-sky-300 shadow-md shadow-sky-500/20'
                            : 'bg-white/[0.04] text-slate-200 border-white/10 hover:border-sky-400/50'
                        }`}
                      >
                        +{hrs} Jam
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Atau Masukkan Custom Jam
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={72}
                    value={extendTimeHours}
                    onChange={(e) => setExtendTimeHours(Math.max(1, Number(e.target.value) || 1))}
                    className="w-28 px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-sm font-mono font-bold text-white focus:outline-none focus:border-sky-400"
                  />
                  <span className="text-xs text-slate-400">Jam tambahan (Total baru: {Number(extendTimeBooking.duration_hours) + Number(extendTimeHours || 0)} Jam)</span>
                </div>
              </div>

              {(() => {
                const targetRoom = rooms.find((r) => r.id === extendTimeBooking.room_id);
                if (!targetRoom) return null;
                const addHrs = Number(extendTimeHours || 0);
                const estExtra =
                  addHrs === 3
                    ? Number(targetRoom.price_3h || 0)
                    : addHrs === 6
                    ? Number(targetRoom.price_6h || 0)
                    : addHrs === 12
                    ? Number(targetRoom.price_12h || 0)
                    : addHrs === 24
                    ? Number(targetRoom.price_24h || 0)
                    : Math.round((Number(targetRoom.price_3h || 100000) / 3) * addHrs);
                return (
                  <div className="p-3 rounded-2xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-between text-xs">
                    <span className="text-sky-200">Estimasi Biaya Tambahan (+{addHrs} Jam)</span>
                    <strong className="text-sm font-black text-sky-300">{formatRp(estExtra)}</strong>
                  </div>
                );
              })()}

              <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setExtendTimeBooking(null)}
                  className="flex-1 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={savingExtendTime || !extendTimeHours || extendTimeHours <= 0}
                  onClick={handleConfirmExtendTime}
                  className="flex-1 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-lg shadow-sky-500/20"
                >
                  {savingExtendTime ? (
                    <RefreshCw size={13} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={14} />
                  )}
                  <span>{savingExtendTime ? 'Menyimpan...' : `Tambah +${extendTimeHours} Jam`}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
