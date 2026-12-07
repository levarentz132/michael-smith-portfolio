import { Capacitor } from '@capacitor/core';

export type RoomHousekeepingStatus = 'available' | 'occupied' | 'dirty' | 'maintenance';

export interface TransitBranch {
  id: number;
  name: string;
  city: string;
  address?: string;
  phone?: string;
  is_active: boolean;
  rooms_count?: number;
  admins_count?: number;
}

export interface TransitRoom {
  id: number;
  branch_id?: number | null;
  branch_name?: string | null;
  room_code?: string;
  room_status?: RoomHousekeepingStatus;
  name: string;
  slug: string;
  location: string;
  address: string;
  room_type: string;
  capacity: number;
  size_sqm: number;
  price_3h: number;
  price_6h: number;
  price_12h: number;
  price_24h: number;
  image: string;
  images: string[];
  facilities: string[];
  description: string;
  whatsapp_number: string;
  is_available: boolean;
  is_featured: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface TransitBooking {
  id: number;
  reference: string;
  room_id: number | null;
  room_name: string;
  location: string | null;
  guest_name: string;
  guest_phone: string;
  guest_email: string | null;
  guest_id_number?: string | null;
  duration_hours: number;
  check_in_date: string;
  check_in_time: string;
  check_out_at: string | null;
  actual_check_in?: string | null;
  actual_check_out?: string | null;
  amount: number;
  payment_method: string;
  payment_status: 'unpaid' | 'paid' | 'refunded';
  status: 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled';
  source?: 'website' | 'walk_in' | 'whatsapp' | 'phone' | string;
  handled_by?: string | null;
  notes: string | null;
  created_at: string;
  updated_at?: string;
}

export interface TransitAdminUser {
  id: number;
  username: string;
  name: string;
  email: string | null;
  role: 'owner' | 'admin' | 'cashier';
  branch_id?: number | null;
  branch_name?: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface TransitAdminStats {
  total_rooms: number;
  available_rooms: number;
  total_bookings: number;
  pending_bookings: number;
  confirmed_bookings: number;
  active_checkins: number;
  completed_bookings: number;
  total_revenue: number;
  today_bookings: number;
  today_revenue: number;
  breakdown: {
    '3h': number;
    '6h': number;
    '12h': number;
    '24h': number;
  };
}

export interface TransitReportData {
  summary: {
    total_bookings: number;
    paid_revenue: number;
    unpaid_revenue: number;
    avg_order_value: number;
    checked_in_count: number;
    checked_out_count: number;
    cancelled_count: number;
    walk_in_count: number;
    online_count: number;
  };
  by_duration: Array<{
    duration_hours: number;
    bookings: number;
    paid_revenue: number;
    gross_amount: number;
  }>;
  by_payment: Array<{
    payment_method: string;
    bookings: number;
    paid_revenue: number;
  }>;
  by_room: Array<{
    room_name: string;
    bookings: number;
    paid_revenue: number;
  }>;
  daily: Array<{
    day: string;
    bookings: number;
    paid_revenue: number;
  }>;
}

export interface TransitAdminSession {
  token: string;
  admin: {
    id: number;
    username: string;
    name: string;
    email: string;
    role: string;
    branch_id?: number | null;
    branch_name?: string | null;
  };
}

const isNative = typeof window !== 'undefined' && Capacitor.isNativePlatform();
const TRANSIT_API_ORIGIN = isNative ? 'https://highlanderstay.com' : '';

const STORAGE_KEY = 'hs_transit_admin_session';

export function getTransitAdminSession(): TransitAdminSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as TransitAdminSession;
  } catch {
    return null;
  }
}

export function saveTransitAdminSession(session: TransitAdminSession): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearTransitAdminSession(): void {
  localStorage.removeItem(STORAGE_KEY);
}

function adminHeaders(token: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'Authorization': `Bearer ${token}`,
    'X-Transit-Admin-Token': token,
  };
}

async function parseJsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    if (!res.ok) throw new Error(fallback);
  }
  if (!res.ok) {
    throw new Error(data?.error || data?.message || fallback);
  }
  return data as T;
}

export async function loginTransitAdmin(username: string, password: string): Promise<TransitAdminSession> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return parseJsonOrThrow<TransitAdminSession>(res, 'Gagal login ke Transit Dashboard.');
}

// --- Rooms ---
export async function fetchTransitRooms(
  includeAll = false,
  token?: string,
  branchId?: number | string | null
): Promise<TransitRoom[]> {
  const params = new URLSearchParams();
  if (includeAll) params.set('includeAll', '1');
  if (branchId && branchId !== 'all') params.set('branch_id', String(branchId));
  const qs = params.toString() ? `?${params.toString()}` : '';
  const headers: Record<string, string> = { 'Accept': 'application/json' };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
    headers['X-Transit-Admin-Token'] = token;
  }
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/rooms${qs}`, { headers });
  return parseJsonOrThrow<TransitRoom[]>(res, 'Gagal memuat daftar kamar transit.');
}

export async function createTransitRoom(
  token: string,
  payload: Partial<TransitRoom>
): Promise<TransitRoom> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/rooms`, {
    method: 'POST',
    headers: adminHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<TransitRoom>(res, 'Gagal menambahkan kamar transit.');
}

export async function updateTransitRoom(
  token: string,
  roomId: number,
  payload: Partial<TransitRoom>
): Promise<TransitRoom> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/rooms/${roomId}`, {
    method: 'PUT',
    headers: adminHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<TransitRoom>(res, 'Gagal memperbarui kamar transit.');
}

export async function updateTransitRoomStatus(
  token: string,
  roomId: number,
  room_status: RoomHousekeepingStatus,
  is_available?: boolean
): Promise<TransitRoom> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/rooms/${roomId}/status`, {
    method: 'PATCH',
    headers: adminHeaders(token),
    body: JSON.stringify({ room_status, is_available }),
  });
  return parseJsonOrThrow<TransitRoom>(res, 'Gagal mengubah status kamar.');
}

export async function deleteTransitRoom(token: string, roomId: number): Promise<void> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/rooms/${roomId}`, {
    method: 'DELETE',
    headers: adminHeaders(token),
  });
  await parseJsonOrThrow(res, 'Gagal menghapus kamar transit.');
}

export async function uploadTransitRoomImage(file: File): Promise<string> {
  const formData = new FormData();
  formData.append('image', file);
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/upload`, {
    method: 'POST',
    body: formData,
  });
  const data = await parseJsonOrThrow<{ url: string }>(res, 'Gagal mengunggah gambar.');
  return data.url.startsWith('http') || data.url.startsWith('/') ? data.url : `/${data.url}`;
}

// --- Bookings & Walk-In ---
export async function createTransitBooking(payload: {
  room_id: number;
  guest_name: string;
  guest_phone: string;
  guest_email?: string;
  duration_hours: 3 | 6 | 12 | 24;
  check_in_date: string;
  check_in_time: string;
  payment_method?: string;
  notes?: string;
}): Promise<{ success: boolean; booking: TransitBooking; whatsapp_number: string }> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal membuat pesanan transit.');
}

export async function createFrontDeskWalkIn(
  token: string,
  payload: {
    room_id: number;
    guest_name: string;
    guest_phone: string;
    guest_email?: string;
    guest_id_number?: string;
    duration_hours: 3 | 6 | 12 | 24;
    check_in_date?: string;
    check_in_time?: string;
    payment_method: string;
    payment_status: 'paid' | 'unpaid';
    status: 'pending' | 'confirmed' | 'checked_in';
    source: 'walk_in' | 'whatsapp' | 'phone';
    notes?: string;
  }
): Promise<TransitBooking> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/admin/walkin`, {
    method: 'POST',
    headers: adminHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<TransitBooking>(res, 'Gagal membuat reservasi front office.');
}

export async function fetchTransitBookings(
  token: string,
  filters?: { status?: string; payment_status?: string; duration_hours?: string; search?: string; branch_id?: number | string | null }
): Promise<TransitBooking[]> {
  const params = new URLSearchParams();
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters?.payment_status && filters.payment_status !== 'all') params.set('payment_status', filters.payment_status);
  if (filters?.duration_hours && filters.duration_hours !== 'all') params.set('duration_hours', filters.duration_hours);
  if (filters?.branch_id && filters.branch_id !== 'all') params.set('branch_id', String(filters.branch_id));
  if (filters?.search?.trim()) params.set('search', filters.search.trim());
  const qs = params.toString() ? `?${params.toString()}` : '';

  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/bookings${qs}`, {
    headers: adminHeaders(token),
  });
  return parseJsonOrThrow<TransitBooking[]>(res, 'Gagal memuat daftar pesanan transit.');
}

export async function updateTransitBooking(
  token: string,
  bookingId: number,
  payload: Partial<Pick<TransitBooking, 'status' | 'payment_status' | 'payment_method' | 'notes' | 'guest_id_number'>> & {
    extend_hours?: number;
  }
): Promise<TransitBooking> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/bookings/${bookingId}`, {
    method: 'PATCH',
    headers: adminHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<TransitBooking>(res, 'Gagal memperbarui pesanan transit.');
}

export async function deleteTransitBooking(token: string, bookingId: number): Promise<void> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/bookings/${bookingId}`, {
    method: 'DELETE',
    headers: adminHeaders(token),
  });
  await parseJsonOrThrow(res, 'Gagal menghapus pesanan transit.');
}

// --- Stats & Reports ---
export async function fetchTransitAdminStats(
  token: string,
  branchId?: number | string | null
): Promise<TransitAdminStats> {
  const qs = branchId && branchId !== 'all' ? `?branch_id=${branchId}` : '';
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/admin/stats${qs}`, {
    headers: adminHeaders(token),
  });
  return parseJsonOrThrow<TransitAdminStats>(res, 'Gagal memuat statistik transit.');
}

export async function fetchTransitReports(
  token: string,
  range?: { start_date?: string; end_date?: string; branch_id?: number | string | null }
): Promise<TransitReportData> {
  const params = new URLSearchParams();
  if (range?.start_date) params.set('start_date', range.start_date);
  if (range?.end_date) params.set('end_date', range.end_date);
  if (range?.branch_id && range.branch_id !== 'all') params.set('branch_id', String(range.branch_id));
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/admin/reports${qs}`, {
    headers: adminHeaders(token),
  });
  return parseJsonOrThrow<TransitReportData>(res, 'Gagal memuat laporan transit.');
}

// --- Branches ---
export async function fetchTransitBranches(token: string): Promise<TransitBranch[]> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/admin/branches`, {
    headers: adminHeaders(token),
  });
  return parseJsonOrThrow<TransitBranch[]>(res, 'Gagal memuat daftar cabang.');
}

export async function createTransitBranch(
  token: string,
  payload: { name: string; city?: string; address?: string; phone?: string }
): Promise<TransitBranch> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/admin/branches`, {
    method: 'POST',
    headers: adminHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<TransitBranch>(res, 'Gagal menambahkan cabang.');
}

export async function deleteTransitBranch(token: string, branchId: number): Promise<void> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/admin/branches/${branchId}`, {
    method: 'DELETE',
    headers: adminHeaders(token),
  });
  await parseJsonOrThrow(res, 'Gagal menghapus cabang.');
}

// --- Admin Users (Staff) ---
export async function fetchTransitAdminUsers(token: string): Promise<TransitAdminUser[]> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/admin/users`, {
    headers: adminHeaders(token),
  });
  return parseJsonOrThrow<TransitAdminUser[]>(res, 'Gagal memuat daftar user admin.');
}

export async function createTransitAdminUser(
  token: string,
  payload: { username: string; password: string; name: string; email?: string; role: 'owner' | 'admin' | 'cashier'; branch_id?: number | null }
): Promise<TransitAdminUser> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/admin/users`, {
    method: 'POST',
    headers: adminHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<TransitAdminUser>(res, 'Gagal menambahkan user admin.');
}

export async function updateTransitAdminUser(
  token: string,
  userId: number,
  payload: { name?: string; email?: string; role?: 'owner' | 'admin' | 'cashier'; branch_id?: number | null; is_active?: boolean; password?: string }
): Promise<TransitAdminUser> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/admin/users/${userId}`, {
    method: 'PUT',
    headers: adminHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<TransitAdminUser>(res, 'Gagal memperbarui user admin.');
}

export async function deleteTransitAdminUser(token: string, userId: number): Promise<void> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/admin/users/${userId}`, {
    method: 'DELETE',
    headers: adminHeaders(token),
  });
  await parseJsonOrThrow(res, 'Gagal menghapus user admin.');
}

export function isTransitDashboardSubdomain(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.startsWith('transit.') ||
    host.startsWith('transit-admin.') ||
    host.startsWith('transit-dashboard.')
  );
}
