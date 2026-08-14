export default function Terms() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold text-body mb-2">Terms & Conditions</h1>
      <p className="text-secondary text-sm mb-10">Last updated: {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>

      <div className="prose prose-sm max-w-none space-y-8 text-body">

        <section>
          <h2 className="text-lg font-bold mb-2">1. Acceptance of Terms</h2>
          <p className="text-secondary leading-relaxed">By accessing or using Sonthillu ("the Platform"), you agree to be bound by these Terms & Conditions. If you do not agree, please do not use the Platform.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">2. Platform Description</h2>
          <p className="text-secondary leading-relaxed">Sonthillu is an online real estate marketplace operated by Sonthillu that showcases residential and commercial properties. All listings on the Platform are sourced, curated, and published exclusively by Sonthillu. Sonthillu does not accept, publish, or host property listings submitted directly by members of the public. Visitors may browse available properties and contact Sonthillu to express interest, request more information, or arrange a viewing.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">3. User Accounts</h2>
          <p className="text-secondary leading-relaxed">You may create an account to save properties, send inquiries, and communicate with Sonthillu about listed properties. You are responsible for maintaining the confidentiality of your account credentials and for all activity that occurs under your account. You agree to provide accurate and truthful information during registration.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">4. Listings & Content Accuracy</h2>
          <p className="text-secondary leading-relaxed">Property listings displayed on the Platform are prepared and published by Sonthillu based on information available to us at the time of listing. While we take reasonable care to keep listing details, images, and pricing accurate and up to date, property availability, pricing, and specifications may change without notice. Sonthillu reserves the right to add, edit, or remove any listing at its discretion.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">5. Inquiries & Communication</h2>
          <p className="text-secondary leading-relaxed">Users may contact Sonthillu through the inquiry form, call button, or contact page to express interest in a listed property. By submitting an inquiry, you consent to Sonthillu or its representatives contacting you regarding that property. Sonthillu may facilitate communication between interested parties but is not a party to, and does not guarantee the outcome of, any property transaction.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">6. Prohibited Conduct</h2>
          <p className="text-secondary leading-relaxed mb-2">You agree not to:</p>
          <ul className="list-disc pl-5 space-y-1 text-secondary">
            <li>Use the Platform for any unlawful purpose.</li>
            <li>Submit false, misleading, or spam inquiries.</li>
            <li>Harass, threaten, or abuse Sonthillu staff or representatives.</li>
            <li>Attempt to scrape, reverse-engineer, or copy the Platform or its listings.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">7. Disclaimers</h2>
          <p className="text-secondary leading-relaxed">While Sonthillu curates all listings on the Platform, we do not independently verify every ownership claim, legal title, or third-party representation related to a property. We are not a party to any transaction between buyers, tenants, and property owners. Users are advised to independently verify all property information before making any decisions.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">8. Limitation of Liability</h2>
          <p className="text-secondary leading-relaxed">To the maximum extent permitted by law, Sonthillu shall not be liable for any indirect, incidental, or consequential damages arising from use of the Platform, including losses from property transactions facilitated through the Platform.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">9. Termination</h2>
          <p className="text-secondary leading-relaxed">Sonthillu may suspend or terminate your account at any time for violation of these Terms. You may delete your account at any time by contacting us.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">10. Governing Law</h2>
          <p className="text-secondary leading-relaxed">These Terms are governed by the laws of India. Any disputes shall be subject to the exclusive jurisdiction of courts in Hyderabad, Telangana.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">11. Contact</h2>
          <p className="text-secondary leading-relaxed">For questions about these Terms, contact us at <a href="mailto:support@sonthillu.com" className="text-primary hover:underline">support@sonthillu.com</a>.</p>
        </section>

      </div>
    </div>
  )
}
