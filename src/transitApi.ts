import { Capacitor } from '@capacitor/core';

export interface TransitRoom {
  id: number;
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
  duration_hours: 3 | 6 | 12 | 24;
  check_in_date: string;
  check_in_time: string;
  check_out_at: string | null;
  amount: number;
  payment_method: string;
  payment_status: 'unpaid' | 'paid' | 'refunded';
  status: 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled';
  notes: string | null;
  created_at: string;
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

export interface TransitAdminSession {
  token: string;
  admin: {
    id: number;
    username: string;
    name: string;
    email: string;
    role: string;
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

export async function fetchTransitRooms(includeAll = false): Promise<TransitRoom[]> {
  const qs = includeAll ? '?includeAll=1' : '';
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/rooms${qs}`, {
    headers: { 'Accept': 'application/json' },
  });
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

export async function fetchTransitBookings(
  token: string,
  filters?: { status?: string; payment_status?: string; duration_hours?: string; search?: string }
): Promise<TransitBooking[]> {
  const params = new URLSearchParams();
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters?.payment_status && filters.payment_status !== 'all') params.set('payment_status', filters.payment_status);
  if (filters?.duration_hours && filters.duration_hours !== 'all') params.set('duration_hours', filters.duration_hours);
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
  payload: Partial<Pick<TransitBooking, 'status' | 'payment_status' | 'payment_method' | 'notes'>>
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

export async function fetchTransitAdminStats(token: string): Promise<TransitAdminStats> {
  const res = await fetch(`${TRANSIT_API_ORIGIN}/api/transit/admin/stats`, {
    headers: adminHeaders(token),
  });
  return parseJsonOrThrow<TransitAdminStats>(res, 'Gagal memuat statistik transit.');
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
