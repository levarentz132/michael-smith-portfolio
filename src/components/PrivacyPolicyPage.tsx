import React from 'react';
import { ArrowLeft, Mail, ShieldCheck, Phone, MapPin, Database, Lock, UserCheck, Globe } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useSEO } from '../hooks/useSEO';

export const PrivacyPolicyPage: React.FC = () => {
  const navigate = useNavigate();

  useSEO({
    title: 'Privacy Policy | HighlanderStay',
    description:
      'Official Privacy Policy for HighlanderStay (https://highlanderstay.com), covering property rental, boarding house, transit booking, mobile app, Chatwoot customer support, and TikTok Login Kit integration.',
    keywords: 'HighlanderStay privacy policy, TikTok Login Kit privacy policy, Google Play privacy policy, data protection Indonesia',
    canonicalUrl: 'https://highlanderstay.com/privacy-policy',
  });

  return (
    <main className="min-h-screen bg-bg text-text-primary">
      <section className="max-w-3xl mx-auto px-6 py-10 md:py-16">
        <div className="flex items-center justify-between gap-4 mb-8">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted hover:text-text-primary transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Home
          </button>
          <Link
            to="/terms-of-service"
            className="text-xs font-semibold uppercase tracking-wider text-amber-400 hover:text-amber-300 transition-colors"
          >
            Terms of Service →
          </Link>
        </div>

        <div className="border border-stroke bg-surface rounded-3xl p-6 md:p-10 shadow-xl text-left">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-muted font-bold">
                HighlanderStay Legal &amp; Compliance
              </p>
              <h1 className="text-2xl md:text-4xl font-display font-bold">Privacy Policy</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted mb-8 pb-4 border-b border-white/10">
            <span>Effective Date: <strong className="text-text-primary">December 30, 2026</strong></span>
            <span>•</span>
            <span>Last Updated: <strong className="text-text-primary">December 30, 2026</strong></span>
            <span>•</span>
            <span>Applies to: <strong className="text-text-primary">highlanderstay.com &amp; com.highlanderstay.app</strong></span>
          </div>

          <div className="space-y-8 text-sm leading-relaxed text-muted">
            <p>
              <strong>HighlanderStay</strong> (&quot;we,&quot; &quot;our,&quot; or &quot;us&quot;) operates residential property rentals, boarding houses (<em>kos-kosan</em>), and short-stay transit accommodation services in Indonesia, including West Jakarta and Palembang, via our website (<code>https://highlanderstay.com</code>), mobile application (<code>com.highlanderstay.app</code>), and internal customer support platform (<code>https://chatwoot.highlanderstay.com</code>).
            </p>
            <p>
              This Privacy Policy explains how we collect, use, store, protect, and disclose information when you visit our website, book accommodation, communicate with our support team, or interact with our integrated third-party platforms, including TikTok.
            </p>

            <section className="space-y-3">
              <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                <Database className="w-4 h-4 text-amber-400" />
                <span>1. Information We Collect</span>
              </h2>
              <p>Depending on how you use HighlanderStay services, we may collect:</p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Account &amp; Booking Information:</strong> Full name, email address, WhatsApp/phone number, National Identification Number (NIK/KTP) where required for guest registration and compliance with Indonesian hospitality regulations, check-in/check-out schedules, and booking history.
                </li>
                <li>
                  <strong>Payment Information:</strong> Transaction references, payment status, payment method, and billing records processed through licensed third-party payment gateways. We do not store full credit card numbers or banking PINs on our servers.
                </li>
                <li>
                  <strong>Customer Support Communications:</strong> Messages, inquiries, attachments, and support tickets submitted via our website live chat, WhatsApp, Instagram, Facebook, TikTok, or our internal Chatwoot support portal (<code>https://chatwoot.highlanderstay.com</code>).
                </li>
                <li>
                  <strong>TikTok Account Data (Internal Staff / Official Account Authentication):</strong> When authorized HighlanderStay staff or administrators authenticate HighlanderStay&apos;s official TikTok account using <strong>TikTok Login Kit</strong> with the <code>user.info.basic</code> scope, we collect only basic TikTok profile information (such as Open ID, display name, and avatar URL) strictly to verify official account ownership and maintain our internal customer support integration.
                </li>
                <li>
                  <strong>Optional Mobile App Data (GPS &amp; Push Notifications):</strong> On our Android app (<code>com.highlanderstay.app</code>), optional real-time GPS location is used only when explicitly permitted to show nearby properties, and Firebase Cloud Messaging (FCM) device tokens are used solely to deliver booking and chat notifications.
                </li>
                <li>
                  <strong>Technical &amp; Usage Data:</strong> IP address, browser type, device information, pages visited, and timestamps collected automatically for security and troubleshooting.
                </li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                <Globe className="w-4 h-4 text-sky-400" />
                <span>2. How We Use Information</span>
              </h2>
              <p>We use collected information strictly for legitimate business and operational purposes:</p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Processing, confirming, and managing monthly boarding house (<em>kos-kosan</em>) and short-stay transit room reservations;</li>
                <li>Verifying guest identity, WhatsApp/phone ownership (via OTP), and check-in eligibility;</li>
                <li>Providing responsive customer support and managing guest/tenant inquiries through our internal Chatwoot platform (<code>https://chatwoot.highlanderstay.com</code>);</li>
                <li>Authenticating HighlanderStay&apos;s official TikTok account and verifying account ownership by authorized internal staff/administrators;</li>
                <li>Sending booking confirmations, payment receipts, check-in instructions, and service notifications;</li>
                <li>Preventing fraud, abuse, and unauthorized access, and complying with applicable laws of the Republic of Indonesia (including Law No. 27 of 2022 on Personal Data Protection / UU PDP).</li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>3. TikTok API &amp; Third-Party Services</span>
              </h2>
              <p>HighlanderStay integrates with trusted third-party platforms to deliver booking, payment, and customer support functionality:</p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>TikTok Login Kit (<code>user.info.basic</code>):</strong> Our TikTok API integration is used exclusively to authenticate HighlanderStay&apos;s official TikTok account and verify account ownership by authorized internal staff/administrators for our internal customer support system (<code>https://chatwoot.highlanderstay.com</code>). Basic profile data from TikTok is <strong>never sold, rented, or traded to third parties</strong> and is used solely for customer support operations and managing guest/tenant inquiries.
                </li>
                <li>
                  <strong>Chatwoot Customer Support:</strong> We operate a self-hosted Chatwoot instance at <code>https://chatwoot.highlanderstay.com</code> exclusively for internal customer service operations.
                </li>
                <li>
                  <strong>Payment Gateways &amp; Infrastructure:</strong> Licensed payment gateways (DOKU / Midtrans), Google Firebase (FCM push notifications), OpenStreetMap (maps), and Meta messaging APIs (WhatsApp / Instagram / Facebook) operating under their respective privacy policies.
                </li>
              </ul>
              <p>
                We <strong>never sell or rent</strong> your personal information to any third party for advertising or data-brokering purposes.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-400" />
                <span>4. Data Retention &amp; Security</span>
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>General Retention:</strong> We retain personal data only as long as necessary to fulfill booking, accounting, customer support, and Indonesian legal obligations, or until a valid deletion request is fulfilled.
                </li>
                <li>
                  <strong>TikTok Data Retention:</strong> OAuth tokens and basic profile identifiers retrieved through TikTok Login Kit (<code>user.info.basic</code>) are retained only while HighlanderStay&apos;s official TikTok account remains connected and are promptly deleted upon disconnection or revocation.
                </li>
                <li>
                  <strong>Security Safeguards:</strong> We apply HTTPS/TLS encryption in transit, role-based access control (RBAC) for internal staff, secure credential management, and routine server security updates.
                </li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-400" />
                <span>5. User Rights &amp; Data Deletion</span>
              </h2>
              <p>Under Indonesian Personal Data Protection Law (UU PDP) and platform policies, you have the right to:</p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Request access to the personal data we hold about you;</li>
                <li>Request correction or updates to inaccurate or incomplete personal data;</li>
                <li>Withdraw consent or revoke third-party permissions (for TikTok, you may revoke access anytime in TikTok Settings under <em>Security &amp; Permissions → Manage App Permissions</em>);</li>
                <li>Request deletion of your personal data from our systems.</li>
              </ul>
              <div className="p-4 rounded-2xl bg-black/25 border border-white/10 space-y-1.5">
                <p className="text-xs font-bold text-text-primary uppercase tracking-wider">How to Request Data Deletion</p>
                <p className="text-xs text-muted">
                  Email <a href="mailto:lorentz@highlanderstay.com" className="text-amber-400 underline">lorentz@highlanderstay.com</a> with the subject line <strong>&quot;Data Deletion Request — HighlanderStay&quot;</strong> and include your full name, registered phone/email (or TikTok username/Open ID, if applicable), and the data you wish to delete. We verify identity and complete deletion requests within <strong>14 business days</strong>.
                </p>
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-bold text-text-primary">6. Changes to This Policy</h2>
              <p>
                We may update this Privacy Policy periodically to reflect operational, technical, or regulatory changes. Any updates will be posted on this page with a revised &quot;Last Updated&quot; date. Continued use of our services constitutes acceptance of the updated Privacy Policy.
              </p>
            </section>

            <section className="space-y-3 pt-4 border-t border-white/10">
              <h2 className="text-base font-bold text-text-primary">7. Contact Information</h2>
              <p>If you have any questions or privacy requests, please contact HighlanderStay:</p>
              <div className="space-y-2 text-xs">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-text-primary">HighlanderStay</strong> — Prima Centre, Jl. Pergudangan No.1 Blk D5, RT.9/RW.2, Kedaung Kali Angke, Kecamatan Cengkareng, Kota Jakarta Barat, Daerah Khusus Ibukota Jakarta 11710, Indonesia
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-amber-400 shrink-0" />
                  <a href="mailto:lorentz@highlanderstay.com" className="text-amber-400 hover:underline font-semibold">
                    lorentz@highlanderstay.com
                  </a>
                </div>
                <div className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-text-primary font-semibold">+62 823-2092-2089 / +62 818-0623-6581</span>
                </div>
              </div>
            </section>
          </div>
        </div>
      </section>
    </main>
  );
};
