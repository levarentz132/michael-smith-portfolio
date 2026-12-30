import React from 'react';
import { ArrowLeft, FileText, Mail, Phone, MapPin, ShieldAlert, Scale } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useSEO } from '../hooks/useSEO';

export const TermsOfServicePage: React.FC = () => {
  const navigate = useNavigate();

  useSEO({
    title: 'Terms of Service | HighlanderStay',
    description:
      'Official Terms of Service for HighlanderStay (https://highlanderstay.com), covering property rentals, boarding houses, short-stay transit bookings, Chatwoot customer support, and TikTok integration.',
    keywords: 'HighlanderStay terms of service, terms and conditions, TikTok integration terms, Indonesia property rental terms',
    canonicalUrl: 'https://highlanderstay.com/terms-of-service',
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
            to="/privacy-policy"
            className="text-xs font-semibold uppercase tracking-wider text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            Privacy Policy →
          </Link>
        </div>

        <div className="border border-stroke bg-surface rounded-3xl p-6 md:p-10 shadow-xl text-left">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-muted font-bold">
                HighlanderStay Legal &amp; Compliance
              </p>
              <h1 className="text-2xl md:text-4xl font-display font-bold">Terms of Service</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted mb-8 pb-4 border-b border-white/10">
            <span>Effective Date: <strong className="text-text-primary">December 30, 2026</strong></span>
            <span>•</span>
            <span>Last Updated: <strong className="text-text-primary">December 30, 2026</strong></span>
            <span>•</span>
            <span>Jurisdiction: <strong className="text-text-primary">Republic of Indonesia</strong></span>
          </div>

          <div className="space-y-8 text-sm leading-relaxed text-muted">
            <section className="space-y-2.5">
              <h2 className="text-base font-bold text-text-primary">1. Acceptance of Terms</h2>
              <p>
                By accessing or using the <strong>HighlanderStay</strong> website (<code>https://highlanderstay.com</code>), mobile application (<code>com.highlanderstay.app</code>), booking portals, or customer support channels (<code>https://chatwoot.highlanderstay.com</code>), you agree to be bound by these Terms of Service (&quot;Terms&quot;) and our{' '}
                <Link to="/privacy-policy" className="text-amber-400 underline">
                  Privacy Policy
                </Link>
                . If you do not agree to these Terms, you must not access or use our services.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-bold text-text-primary">2. Description of Services</h2>
              <p>
                HighlanderStay provides online property listings, room reservations, tenant management, and customer support services for residential property rentals, monthly boarding houses (<em>kos-kosan</em>), and short-stay transit accommodations (3, 6, 12, and 24-hour stays) operating in Indonesia, including West Jakarta and Palembang.
              </p>
              <p>
                We also operate an internal omnichannel customer support platform (<code>https://chatwoot.highlanderstay.com</code>) to manage guest and tenant inquiries across supported communication channels.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-bold text-text-primary">3. User &amp; Account Responsibilities</h2>
              <p>When creating an account, booking a room, or contacting HighlanderStay, you agree to:</p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Provide accurate, complete, and up-to-date information (including valid contact details, verified WhatsApp number, and valid government-issued ID / NIK where required for check-in);</li>
                <li>Keep your account credentials confidential and notify us immediately of any unauthorized access;</li>
                <li>Comply with all property house rules, occupancy limits, check-in/check-out schedules, and payment terms displayed during booking;</li>
                <li>Submit payments strictly through official HighlanderStay payment channels and authorized payment gateways listed on <code>https://highlanderstay.com</code>.</li>
              </ul>
              <p>
                Internal administrative accounts and third-party channel integrations (including TikTok authentication) may only be accessed and managed by authorized HighlanderStay personnel.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                <span>4. Prohibited Activities</span>
              </h2>
              <p>You agree not to:</p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Use our website, booking system, or support channels for any unlawful, fraudulent, or unauthorized purpose;</li>
                <li>Submit false identities, forged identification documents, or fraudulent payment proofs;</li>
                <li>Attempt to bypass security controls, scrape, reverse-engineer, disrupt, or overload <code>https://highlanderstay.com</code> or <code>https://chatwoot.highlanderstay.com</code>;</li>
                <li>Send spam, abusive content, malware, or automated bulk messages to our support channels;</li>
                <li>Impersonate HighlanderStay, its staff, or its official social media accounts.</li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-bold text-text-primary">5. Third-Party Integrations (TikTok &amp; Other Platforms)</h2>
              <p>
                HighlanderStay integrates with third-party platforms and APIs—including <strong>TikTok Login Kit</strong> (<code>user.info.basic</code>), Meta (WhatsApp, Instagram, Facebook), and licensed payment gateways—to support official account authentication, customer service operations, and online payments.
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Our TikTok integration is used exclusively by authorized HighlanderStay staff/administrators to authenticate HighlanderStay&apos;s official TikTok account, verify account ownership, and support guest/tenant inquiry management via <code>https://chatwoot.highlanderstay.com</code>.</li>
                <li>Your use of TikTok or any other third-party platform remains governed by that third party&apos;s own Terms of Service and Privacy Policy.</li>
                <li>HighlanderStay is not responsible for service interruptions, API changes, or outages caused by third-party platforms.</li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-bold text-text-primary">6. Intellectual Property</h2>
              <p>
                All content on <code>https://highlanderstay.com</code>—including text, logos, trademarks, branding, photography, UI design, and software—is owned by HighlanderStay or its licensors and protected under Indonesian and international intellectual property laws. You may not copy, reproduce, distribute, or commercially exploit any content without our prior written consent.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-bold text-text-primary">7. Limitation of Liability</h2>
              <p>
                To the maximum extent permitted by applicable law, our website and digital services are provided on an <strong>&quot;as is&quot;</strong> and <strong>&quot;as available&quot;</strong> basis without warranties of any kind. HighlanderStay shall not be liable for any indirect, incidental, special, consequential, or punitive damages, including loss of data, loss of profits, or temporary service unavailability. Our total aggregate liability for any claim arising out of a reservation or digital service shall not exceed the total amount actually paid by you to HighlanderStay for the specific booking giving rise to the claim.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-bold text-text-primary">8. Termination</h2>
              <p>
                We reserve the right to suspend or terminate your access to our website, account, or booking services at our sole discretion, with or without prior notice, if you violate these Terms, violate property house rules, engage in fraudulent activity, or pose a security or legal risk to HighlanderStay, our staff, or other guests. Provisions regarding Intellectual Property, Limitation of Liability, and Governing Law shall survive termination.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                <Scale className="w-4 h-4 text-amber-400" />
                <span>9. Governing Law</span>
              </h2>
              <p>
                These Terms of Service and any dispute arising out of or relating to them shall be governed by and construed in accordance with the <strong>laws of the Republic of Indonesia</strong>, without regard to conflict-of-law principles. Any disputes that cannot be resolved amicably shall be settled under the jurisdiction of the competent courts in <strong>West Jakarta, Indonesia</strong>.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-bold text-text-primary">10. Changes to Terms</h2>
              <p>
                HighlanderStay may update these Terms of Service at any time. Updated Terms will be posted on <code>https://highlanderstay.com/terms-of-service</code> with a revised &quot;Last Updated&quot; date. Continued use of our services after updates constitutes acceptance of the revised Terms.
              </p>
            </section>

            <section className="space-y-3 pt-4 border-t border-white/10">
              <h2 className="text-base font-bold text-text-primary">11. Contact Information</h2>
              <p>For questions or legal notices regarding these Terms of Service, please contact HighlanderStay:</p>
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
