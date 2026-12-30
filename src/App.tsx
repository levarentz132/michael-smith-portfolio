import { useState, useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { LoadingScreen } from './components/LoadingScreen';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { SelectedWorks } from './components/SelectedWorks';
import { Banner } from './components/Banner';
import { Journal } from './components/Journal';
import { Explorations } from './components/Explorations';
import { Stats } from './components/Stats';
import { Footer } from './components/Footer';
import { BookingModal } from './components/BookingModal';
import { BookingCartModal } from './components/BookingCartModal';
import { LoginModal } from './components/LoginModal';
import { TenantProfileModal } from './components/TenantProfileModal';
import { PaymentReturnModal } from './components/PaymentReturnModal';
import { PropertyPage } from './components/PropertyPage';
import { ArticlePage } from './components/ArticlePage';
import { ResortPage } from './components/ResortPage';
import { MapSelectorPage } from './components/MapSelectorPage';
import { PrivacyPolicyPage } from './components/PrivacyPolicyPage';
import { TermsOfServicePage } from './components/TermsOfServicePage';
import { CatalogPage } from './components/CatalogPage';
import { CartPage } from './components/CartPage';
import { TransitPage } from './components/TransitPage';
import { MyTransitBookingsPage } from './components/MyTransitBookingsPage';
import { TransitDashboardPage } from './components/TransitDashboardPage';
import { isTransitDashboardSubdomain } from './transitApi';
import { FavoritesPage } from './components/FavoritesPage';
import { ProfilePage } from './components/ProfilePage';
import { MyLeasesPage } from './components/MyLeasesPage';
import { InvoicesPage } from './components/InvoicesPage';
import { MaintenancePage } from './components/MaintenancePage';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileAppHome } from './components/MobileAppHome';
import { FavoritesModal } from './components/FavoritesModal';
import { SettingsModal } from './components/SettingsModal';
import { AppWalkthroughModal } from './components/AppWalkthroughModal';
import { FeedbackModal } from './components/FeedbackModal';
import { ForceUpdateModal } from './components/ForceUpdateModal';
import { ShoppingCart } from 'lucide-react';
import { fetchSettings, fetchProperties, slugify, logoutTenant, fetchCart, clearCartToken } from './api';
import type { UserSession, Property, WebsiteSettings } from './api';
import { useSEO } from './hooks/useSEO';
import { useCapacitor } from './hooks/useCapacitor';
import { initNativeNotificationSystem } from './utils/liveChat';
import { initPushNotifications } from './utils/pushNotifications';
import { initTheme } from './utils/theme';

function App() {
  const [isLoading, setIsLoading] = useState(() => {
    try {
      if (typeof window !== 'undefined') {
        const isRoot = window.location.pathname === '/' || window.location.pathname === '';
        const alreadyLoaded = sessionStorage.getItem('hs_loaded');
        if (!isRoot || alreadyLoaded) {
          return false;
        }
      }
    } catch {
      return false;
    }
    return true;
  });
  const [activeSection, setActiveSection] = useState('home');
  const [bookingOpen, setBookingOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [forceUpdateRequired, setForceUpdateRequired] = useState(false);
  const [allProperties, setAllProperties] = useState<Property[]>([]);
  const [cartCount, setCartCount] = useState(0);
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [paymentReturnOpen, setPaymentReturnOpen] = useState(false);
  const [paymentReturnInvoiceId, setPaymentReturnInvoiceId] = useState<number | null>(null);
  const [paymentReturnOrderId, setPaymentReturnOrderId] = useState<number | null>(null);
  const [paymentReturnReference, setPaymentReturnReference] = useState<string | null>(null);
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [userSession, setUserSession] = useState<UserSession | null>(() => {
    const savedSession = localStorage.getItem('userSession');
    if (savedSession) {
      try {
        return JSON.parse(savedSession);
      } catch (e) {
        console.error('Error parsing userSession from localStorage', e);
      }
    }
    return null;
  });
  const navigate = useNavigate();
  const location = useLocation();

  // Handle native Android hardware back button
  const handleNativeBackPress = useCallback(() => {
    if (forceUpdateRequired) { return true; }
    if (feedbackOpen) { setFeedbackOpen(false); return true; }
    if (settingsOpen) { setSettingsOpen(false); return true; }
    if (walkthroughOpen) { setWalkthroughOpen(false); return true; }
    if (paymentReturnOpen) { setPaymentReturnOpen(false); return true; }
    if (favoritesOpen) { setFavoritesOpen(false); return true; }
    if (profileOpen) { setProfileOpen(false); return true; }
    if (loginOpen) { setLoginOpen(false); return true; }
    if (cartOpen) { setCartOpen(false); return true; }
    if (bookingOpen) { setBookingOpen(false); return true; }
    return false;
  }, [forceUpdateRequired, feedbackOpen, settingsOpen, walkthroughOpen, paymentReturnOpen, favoritesOpen, profileOpen, loginOpen, cartOpen, bookingOpen]);

  useCapacitor(handleNativeBackPress);

  // Init Theme and Auto-launch Walkthrough on first run
  useEffect(() => {
    initTheme();
    try {
      const done = localStorage.getItem('hs_walkthrough_completed');
      if (!done) {
        setWalkthroughOpen(true);
      }
    } catch {}
  }, []);

  // Global event listeners for modals triggered from anywhere
  useEffect(() => {
    const openSettingsHandler = () => setSettingsOpen(true);
    const openFeedbackHandler = () => setFeedbackOpen(true);
    const openWalkthroughHandler = () => setWalkthroughOpen(true);

    window.addEventListener('hs-open-settings', openSettingsHandler);
    window.addEventListener('hs-open-feedback', openFeedbackHandler);
    window.addEventListener('hs-open-walkthrough', openWalkthroughHandler);

    return () => {
      window.removeEventListener('hs-open-settings', openSettingsHandler);
      window.removeEventListener('hs-open-feedback', openFeedbackHandler);
      window.removeEventListener('hs-open-walkthrough', openWalkthroughHandler);
    };
  }, []);

  // SEO optimization for Home Page
  useSEO({
    title: 'Highlanderstay | Kamar Kos & Apartemen Premium di Jakarta',
    description: 'Temukan rumah kos dan apartemen modern premium untuk disewa. Ruang tinggal indah yang dirancang untuk kenyamanan dan gaya hidup modern.',
    keywords: 'co-living, rumah kos, kos, sewa apartemen, Jakarta, kamar mewah, hunian sementara, hunian mahasiswa',
    canonicalUrl: 'https://highlanderstay.com/',
    enabled: location.pathname === '/'
  });

  // Initialize Android Native & FCM Push notification systems
  useEffect(() => {
    initNativeNotificationSystem();
    initPushNotifications();
  }, []);

  // Load branding settings and all properties for global modals
  useEffect(() => {
    const loadInitialData = async () => {
      try {
        const [settingsData, propsData] = await Promise.all([
          fetchSettings().catch(() => null),
          fetchProperties().catch(() => []),
        ]);
        if (settingsData) setSettings(settingsData);
        if (Array.isArray(propsData)) setAllProperties(propsData);
      } catch (err) {
        console.error('Failed to load website settings or properties', err);
      }
    };
    loadInitialData();
  }, []);

  // Sync Cart Count
  const refreshCartCount = useCallback(async (e?: any) => {
    if (e?.detail?.count !== undefined && typeof e.detail.count === 'number') {
      setCartCount(e.detail.count);
      return;
    }
    try {
      const res = await fetchCart();
      setCartCount(res.cart?.count || 0);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshCartCount();

    // Listen to focus, custom, and storage events to keep cart count instantly updated everywhere
    window.addEventListener('focus', refreshCartCount);
    window.addEventListener('cart-updated', refreshCartCount);
    window.addEventListener('storage', refreshCartCount);

    return () => {
      window.removeEventListener('focus', refreshCartCount);
      window.removeEventListener('cart-updated', refreshCartCount);
      window.removeEventListener('storage', refreshCartCount);
    };
  }, [userSession, refreshCartCount]);

  // Google OAuth Callback Return detection (?auth_token=...&user=...)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const authToken = params.get('auth_token');
    const userParam = params.get('user');

    if (authToken) {
      localStorage.setItem('authToken', authToken);
      if (userParam) {
        try {
          const parsedUser = JSON.parse(decodeURIComponent(userParam));
          const session: UserSession = {
            role: 'tenant',
            id: parsedUser.id,
            name: parsedUser.name || 'Penyewa',
            email: parsedUser.email || '',
            phone: parsedUser.phone || '',
            token: authToken,
            phone_verified: Boolean(parsedUser.phone_verified ?? true),
            phone_verified_at: parsedUser.phone_verified_at || new Date().toISOString(),
            is_active: Boolean(parsedUser.is_active ?? true),
            has_tenant_profile: true,
            tenant: parsedUser.tenant || null
          };
          localStorage.setItem('userSession', JSON.stringify(session));
          setUserSession(session);
        } catch (e) {
          console.warn('Error parsing Google OAuth user redirect:', e);
        }
      }
      navigate(location.pathname, { replace: true });
    }
  }, [location.search, location.pathname, navigate]);

  // DOKU Callback / Return URL detection (/portal/billing, ?status=finish, ?order_id=..., ?reference=...)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const status = params.get('status');
    const invoiceIdParam = params.get('invoice_id');
    const orderIdParam = params.get('order_id');
    const referenceParam = params.get('reference');
    const isDokuPath = location.pathname === '/portal/billing' || location.pathname === '/billing';
    const isDokuReturn = 
      isDokuPath || 
      status === 'finish' || 
      status === 'success' || 
      status === 'pending' || 
      Boolean(invoiceIdParam && (status || params.get('checkout'))) ||
      Boolean(orderIdParam || referenceParam);

    if (isDokuReturn) {
      let resolvedInvoiceId: number | null = invoiceIdParam ? parseInt(invoiceIdParam, 10) : null;
      let resolvedOrderId: number | null = orderIdParam ? parseInt(orderIdParam, 10) : null;
      let resolvedReference: string | null = referenceParam || null;

      try {
        const saved = sessionStorage.getItem('pending_doku_checkout');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.invoiceId && !resolvedInvoiceId) resolvedInvoiceId = parsed.invoiceId;
          if (parsed.orderId && !resolvedOrderId) resolvedOrderId = parsed.orderId;
          if (parsed.reference && !resolvedReference) resolvedReference = parsed.reference;
        }
      } catch (e) {
        // ignore
      }

      setPaymentReturnInvoiceId(resolvedInvoiceId);
      setPaymentReturnOrderId(resolvedOrderId);
      setPaymentReturnReference(resolvedReference);
      setPaymentReturnOpen(true);

      // Clean up URL parameters cleanly without page refresh
      const cleanPath = isDokuPath ? '/' : location.pathname;
      window.history.replaceState({}, document.title, cleanPath);
    }
  }, [location.pathname, location.search]);

  // Track active section on scroll
  useEffect(() => {
    if (isLoading) return;

    const handleScroll = () => {
      const scrollPosition = window.scrollY + window.innerHeight / 3;

      const sections = ['home', 'work', 'resume', 'contact'];
      for (const section of sections) {
        const el = document.getElementById(section);
        if (el) {
          const top = el.offsetTop;
          const height = el.offsetHeight;

          if (scrollPosition >= top && scrollPosition < top + height) {
            setActiveSection(section);
          }
        }
      }
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isLoading]);

  const handleNavClick = (sectionId: string) => {
    if (sectionId === 'resort') {
      navigate('/resort');
      return;
    }

    if (sectionId === 'transit') {
      navigate('/transit');
      return;
    }

    if (sectionId === 'map' || sectionId === 'lokasi' || sectionId === 'peta') {
      navigate('/map');
      return;
    }

    if (sectionId === 'work' || sectionId === 'katalog' || sectionId === 'portfolio') {
      navigate('/katalog');
      return;
    }

    if (sectionId === 'cart' || sectionId === 'keranjang') {
      navigate('/cart');
      return;
    }

    if (sectionId === 'portal' || sectionId === 'login' || sectionId === 'akun' || sectionId === 'profil') {
      navigate('/akun');
      return;
    }

    if (location.pathname !== '/') {
      navigate('/');
      setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
          setActiveSection(sectionId);
        }
      }, 150);
      return;
    }

    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
      setActiveSection(sectionId);
    }
  };

  const handleLogout = async () => {
    try {
      const token = localStorage.getItem('authToken');
      if (token) {
        await logoutTenant(token);
      }
    } catch (e) {
      console.warn('Logout API error:', e);
    }
    clearCartToken(userSession);
    localStorage.removeItem('userSession');
    localStorage.removeItem('authToken');
    sessionStorage.removeItem('pending_doku_checkout');
    setUserSession(null);
    setCartCount(0);
    setProfileOpen(false);
  };

  const handleLoginSuccess = (session: UserSession) => {
    localStorage.setItem('userSession', JSON.stringify(session));
    if (session.token) {
      localStorage.setItem('authToken', session.token);
    }
    setUserSession(session);
    setLoginOpen(false);
    setTimeout(() => {
      refreshCartCount();
    }, 100);
  };

  // Dedicated Transit Dashboard Subdomain Mode (e.g. transit.highlanderstay.com)
  if (isTransitDashboardSubdomain()) {
    return <TransitDashboardPage />;
  }

  const isTransitAdminRoute =
    location.pathname.startsWith('/transit-admin') ||
    location.pathname.startsWith('/transit-dashboard');

  return (
    <>
      <Routes>
        {/* Public Transit Booking & Online DOKU Payment Page (+ clean path-based DOKU callbacks) */}
        <Route
          path="/transit"
          element={
            <TransitPage
              settings={settings}
              session={userSession}
              cartCount={cartCount}
              onLogout={handleLogout}
              onLoginClick={() => navigate('/akun')}
              onSessionUpdate={(updated) => setUserSession(updated)}
            />
          }
        />
        <Route
          path="/transit/payment-return/:reference"
          element={
            <TransitPage
              settings={settings}
              session={userSession}
              cartCount={cartCount}
              onLogout={handleLogout}
              onLoginClick={() => navigate('/akun')}
              onSessionUpdate={(updated) => setUserSession(updated)}
            />
          }
        />
        <Route
          path="/transit/payment-cancel/:reference"
          element={
            <TransitPage
              settings={settings}
              session={userSession}
              cartCount={cartCount}
              onLogout={handleLogout}
              onLoginClick={() => navigate('/akun')}
              onSessionUpdate={(updated) => setUserSession(updated)}
            />
          }
        />

        {/* Dedicated User Transit Bookings Dashboard Route */}
        <Route
          path="/pesanan-transit"
          element={
            <MyTransitBookingsPage
              session={userSession}
              onLoginSuccess={handleLoginSuccess}
              onLogout={handleLogout}
              settings={settings}
            />
          }
        />
        <Route path="/transit-saya" element={<Navigate to="/pesanan-transit" replace />} />

        {/* Dedicated Transit Admin Dashboard Route (also auto-loaded on transit.* subdomain) */}
        <Route path="/transit-admin" element={<TransitDashboardPage />} />
        <Route path="/transit-dashboard" element={<TransitDashboardPage />} />

        {/* Dedicated Catalog Route */}
        <Route path="/katalog" element={<CatalogPage settings={settings} cartCount={cartCount} />} />
        <Route path="/kamar" element={<Navigate to="/katalog" replace />} />

        {/* Dedicated Shopping Cart Route */}
        <Route
          path="/cart"
          element={
            <CartPage
              settings={settings}
              session={userSession}
              properties={allProperties}
              onLogout={handleLogout}
              onLoginClick={() => navigate('/akun')}
              onCartChange={refreshCartCount}
            />
          }
        />
        <Route path="/keranjang" element={<Navigate to="/cart" replace />} />

        {/* Dedicated Favorites Route */}
        <Route path="/favorit" element={<FavoritesPage settings={settings} />} />
        <Route path="/favorites" element={<Navigate to="/favorit" replace />} />

        {/* Dedicated Tenant Leases (Kos Saya) Route */}
        <Route 
          path="/sewa" 
          element={
            <MyLeasesPage
              session={userSession}
              onLoginSuccess={handleLoginSuccess}
              onLogout={handleLogout}
              settings={settings}
            />
          } 
        />
        <Route path="/kos-saya" element={<Navigate to="/sewa" replace />} />

        {/* Dedicated Invoices & Billing Route */}
        <Route 
          path="/tagihan" 
          element={
            <InvoicesPage
              session={userSession}
              onLoginSuccess={handleLoginSuccess}
              onLogout={handleLogout}
              settings={settings}
            />
          } 
        />
        <Route path="/billing" element={<Navigate to="/tagihan" replace />} />
        <Route path="/portal/billing" element={<Navigate to="/tagihan" replace />} />

        {/* Dedicated Maintenance & Complaints Route */}
        <Route 
          path="/komplain" 
          element={
            <MaintenancePage
              session={userSession}
              onLoginSuccess={handleLoginSuccess}
              onLogout={handleLogout}
              settings={settings}
            />
          } 
        />
        <Route path="/kendala" element={<Navigate to="/komplain" replace />} />
        <Route path="/tiket" element={<Navigate to="/komplain" replace />} />
        <Route path="/bantuan" element={<Navigate to="/komplain" replace />} />

        {/* Dedicated Tenant Profile & Account Routes */}
        <Route 
          path="/akun" 
          element={
            <ProfilePage
              session={userSession}
              onLoginSuccess={handleLoginSuccess}
              onLogout={handleLogout}
              onSessionUpdate={(updated) => setUserSession(updated)}
              settings={settings}
            />
          } 
        />
        <Route 
          path="/profil" 
          element={
            <ProfilePage
              session={userSession}
              onLoginSuccess={handleLoginSuccess}
              onLogout={handleLogout}
              onSessionUpdate={(updated) => setUserSession(updated)}
              settings={settings}
            />
          } 
        />
        <Route 
          path="/portal" 
          element={
            <ProfilePage
              session={userSession}
              onLoginSuccess={handleLoginSuccess}
              onLogout={handleLogout}
              onSessionUpdate={(updated) => setUserSession(updated)}
              settings={settings}
            />
          } 
        />
        <Route path="/login" element={<Navigate to="/akun" replace />} />
        <Route path="/register" element={<Navigate to="/akun" replace />} />

        {/* Map & Nearest Property Selector Route */}
        <Route 
          path="/map" 
          element={
            <MapSelectorPage 
              settings={settings} 
              session={userSession}
              onLoginSuccess={handleLoginSuccess}
            />
          } 
        />
        <Route path="/peta" element={<Navigate to="/map" replace />} />
        <Route path="/lokasi" element={<Navigate to="/map" replace />} />

        {/* Property Details Route */}
        <Route path="/property/:idSlug" element={<PropertyPage />} />

        {/* Article Details Route */}
        <Route path="/panduan/:idSlug" element={<ArticlePage />} />

        {/* Resort Page Route */}
        <Route path="/resort" element={<ResortPage />} />

        {/* Privacy Policy & Terms of Service Routes (Meta / TikTok / Google Play) */}
        <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
        <Route path="/terms-of-service" element={<TermsOfServicePage />} />
        <Route path="/terms" element={<Navigate to="/terms-of-service" replace />} />

        {/* DOKU Hosted Checkout Callback Return Routes */}
        <Route path="/portal/billing" element={<Navigate to="/tagihan" replace />} />
        <Route path="/billing" element={<Navigate to="/tagihan" replace />} />

      {/* Landing Page Route */}
      <Route path="/" element={
        <AnimatePresence mode="wait">
          {isLoading ? (
            <LoadingScreen 
              onComplete={() => {
                try {
                  sessionStorage.setItem('hs_loaded', '1');
                } catch {}
                setIsLoading(false);
              }} 
              logoImage={settings?.logo_image || ''}
              key="loader" 
            />
          ) : (
            <motion.div
              key="content"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.8, ease: "easeOut" }}
              className="w-full relative min-h-screen bg-bg"
            >
              {/* Mobile-Only Dedicated App Home Feed (Mamikos Layout) */}
              <div className="md:hidden">
                <MobileAppHome 
                  settings={settings}
                  onOpenLiveChat={() => {
                    const evt = new CustomEvent('hs-open-chat');
                    window.dispatchEvent(evt);
                  }}
                  onOpenFavorites={() => navigate('/favorit')}
                  onOpenPortal={() => navigate('/akun')}
                  onOpenSettings={() => setSettingsOpen(true)}
                  cartCount={cartCount}
                  onOpenCart={() => navigate('/cart')}
                />
              </div>

              {/* Desktop View: Preserved Luxury Portfolio Experience */}
              <div className="hidden md:block">
                {/* Navbar */}
                <Navbar 
                  activeSection={activeSection} 
                  onNavClick={handleNavClick} 
                  session={userSession}
                  onLogout={handleLogout}
                  onLoginClick={() => navigate('/akun')}
                  onProfileClick={() => navigate('/akun')}
                  onCartClick={() => navigate('/cart')}
                  onOpenSettings={() => setSettingsOpen(true)}
                  cartCount={cartCount}
                  settings={settings}
                />

                {/* Sections */}
                <main>
                  {/* Hero Section */}
                  <Hero 
                    onSeeWorksClick={() => handleNavClick('work')} 
                    onReachOutClick={() => navigate('/katalog')} 
                  />

                  {/* Banner Section */}
                  <Banner onCtaClick={() => navigate('/katalog')} settings={settings} />

                  {/* Selected Works Section */}
                  <SelectedWorks 
                    onPropertyClick={(id, title) => navigate(`/property/${id}-${slugify(title)}`)} 
                  />

                  {/* Journal Section */}
                  <Journal />

                  {/* Explorations (Parallax Gallery) Section */}
                  <Explorations settings={settings} />

                  {/* Stats Section */}
                  <Stats />
                </main>

                {/* Footer / Contact Section */}
                <Footer settings={settings} />
              </div>

              {/* Booking Form Modal */}
              <BookingModal 
                isOpen={bookingOpen} 
                property={selectedProperty} 
                onClose={() => {
                  setBookingOpen(false);
                  setSelectedProperty(null);
                  refreshCartCount();
                }} 
                onOpenCart={() => {
                  setBookingOpen(false);
                  setSelectedProperty(null);
                  navigate('/cart');
                }}
              />

              {/* Standalone Booking Cart Modal */}
              <BookingCartModal
                isOpen={cartOpen}
                properties={allProperties}
                settings={settings}
                onClose={() => {
                  setCartOpen(false);
                  refreshCartCount();
                }}
                onSelectRooms={() => {
                  handleNavClick('work');
                }}
              />

              {/* Login / Register / OTP Modal */}
              <LoginModal
                isOpen={loginOpen}
                onClose={() => setLoginOpen(false)}
                onLoginSuccess={handleLoginSuccess}
              />

              {/* Tenant Profile & Phone Verification Modal */}
              <TenantProfileModal
                isOpen={profileOpen}
                onClose={() => setProfileOpen(false)}
                session={userSession}
                onLogout={handleLogout}
                onSessionUpdate={(updated) => setUserSession(updated)}
              />

              {/* Favorites / Saved Kos Modal */}
              <FavoritesModal
                isOpen={favoritesOpen}
                onClose={() => setFavoritesOpen(false)}
                properties={allProperties}
                onPropertyClick={(id, title) => navigate(`/property/${id}-${slugify(title)}`)}
              />

              {/* DOKU Hosted Checkout Return & Verification Modal */}
              <PaymentReturnModal
                isOpen={paymentReturnOpen}
                onClose={() => {
                  setPaymentReturnOpen(false);
                  refreshCartCount();
                }}
                token={userSession?.token}
                invoiceId={paymentReturnInvoiceId}
                orderId={paymentReturnOrderId}
                reference={paymentReturnReference}
                onPaymentSuccess={() => {
                  refreshCartCount();
                  setProfileOpen(true);
                }}
                onOpenTenantPortal={() => {
                  setPaymentReturnOpen(false);
                  refreshCartCount();
                  setProfileOpen(true);
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      } />
      </Routes>

      {/* Mobile bottom spacer so fixed bottom navbar never blocks page content */}
      {!location.pathname.startsWith('/property') && location.pathname !== '/map' && (
        <div className="md:hidden h-24 bg-[#07090e] shrink-0" aria-hidden="true" />
      )}

      {/* Mobile App Bottom Navigation Bar (Sticky on all pages except Property Detail & Transit Admin) */}
      {!location.pathname.startsWith('/property') && !isTransitAdminRoute && (
        <MobileBottomNav
          userSession={userSession}
          isProfileOpen={profileOpen}
          isLoginOpen={loginOpen}
          isFavoritesOpen={favoritesOpen}
          onProfileClick={() => navigate('/akun')}
          onLoginClick={() => navigate('/akun')}
          onCatalogClick={() => navigate('/katalog')}
          onFavoritesClick={() => navigate('/favorit')}
        />
      )}

      {/* Unpaid Cart Floating Reminder Toast */}
      <AnimatePresence>
        {cartCount > 0 && !isTransitAdminRoute && location.pathname !== '/cart' && !cartOpen && !bookingOpen && !paymentReturnOpen && !loginOpen && !profileOpen && !favoritesOpen && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 300, damping: 25 }}
            className={`fixed ${location.pathname.startsWith('/property') ? 'bottom-40' : 'bottom-24'} sm:bottom-6 left-4 right-4 sm:left-auto sm:right-24 z-40 max-w-sm`}
          >
            <div 
              onClick={() => navigate('/cart')}
              className="group flex items-center justify-between gap-3 bg-surface/95 backdrop-blur-xl border border-amber-500/50 rounded-2xl p-3 shadow-2xl shadow-black/60 cursor-pointer hover:border-amber-400 hover:scale-[1.02] transition-all duration-200"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative flex size-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/40 shrink-0">
                  <ShoppingCart size={17} />
                  <span className="absolute -top-1 -right-1 size-4 rounded-full bg-amber-500 text-bg text-[10px] font-bold flex items-center justify-center animate-pulse">
                    {cartCount}
                  </span>
                </div>
                <div className="text-left min-w-0">
                  <p className="text-xs font-bold text-text-primary truncate">
                    {cartCount} Kamar Menunggu Pembayaran
                  </p>
                  <p className="text-[10px] text-muted truncate">
                    Klik untuk selesaikan pembayaran
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate('/cart');
                }}
                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-bg font-bold text-[11px] uppercase tracking-wider shrink-0 hover:from-amber-400 hover:to-amber-500 transition-all shadow"
              >
                Bayar →
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Settings Modal (Theme, Language, Notifications, Walkthrough Replay, Feedback) */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onReplayWalkthrough={() => {
          setSettingsOpen(false);
          setWalkthroughOpen(true);
        }}
        onOpenFeedback={() => {
          setSettingsOpen(false);
          setFeedbackOpen(true);
        }}
      />

      {/* Dynamic First-Time / Onboarding Walkthrough Tour */}
      <AppWalkthroughModal
        isOpen={walkthroughOpen}
        onClose={() => setWalkthroughOpen(false)}
      />

      {/* User In-App Feedback & Suggestion Modal */}
      <FeedbackModal
        isOpen={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        userEmail={userSession?.email}
        userName={userSession?.name}
      />

      {/* Native Android Mandatory Force-Update Gate */}
      <ForceUpdateModal onForceUpdateChange={setForceUpdateRequired} />
    </>
  );
}

export default App;
