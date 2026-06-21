export default function Terms() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold text-body mb-2">Terms & Conditions</h1>
      <p className="text-secondary text-sm mb-10">Last updated: {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>

      <div className="prose prose-sm max-w-none space-y-8 text-body">

        <section>
          <h2 className="text-lg font-bold mb-2">1. Acceptance of Terms</h2>
          <p className="text-secondary leading-relaxed">By accessing or using XReal ("the Platform"), you agree to be bound by these Terms & Conditions. If you do not agree, please do not use the Platform.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">2. Platform Description</h2>
          <p className="text-secondary leading-relaxed">XReal is an online real estate marketplace that allows property owners, sellers, and agents to list residential and commercial properties, and allows buyers and tenants to discover and inquire about those properties.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">3. User Accounts</h2>
          <p className="text-secondary leading-relaxed">You must create an account to post listings or send inquiries. You are responsible for maintaining the confidentiality of your account credentials and for all activity that occurs under your account. You agree to provide accurate and truthful information during registration.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">4. Listing Guidelines</h2>
          <p className="text-secondary leading-relaxed mb-2">When posting a property listing, you agree that:</p>
          <ul className="list-disc pl-5 space-y-1 text-secondary">
            <li>You are the owner, authorized agent, or have permission to list the property.</li>
            <li>All information provided is accurate, complete, and not misleading.</li>
            <li>Photos uploaded are genuine and represent the property being listed.</li>
            <li>You will not post duplicate, fake, or spam listings.</li>
            <li>You will update or remove listings once a property is sold or leased.</li>
          </ul>
          <p className="text-secondary leading-relaxed mt-2">XReal reserves the right to remove any listing that violates these guidelines without refund.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">5. Pricing & Payments</h2>
          <p className="text-secondary leading-relaxed">Your first listing is free. Additional listings require payment as per the pricing displayed on the Platform. All payments are processed securely through Razorpay. Prices are inclusive of applicable taxes unless stated otherwise. XReal reserves the right to modify pricing with reasonable notice.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">6. Prohibited Conduct</h2>
          <p className="text-secondary leading-relaxed mb-2">You agree not to:</p>
          <ul className="list-disc pl-5 space-y-1 text-secondary">
            <li>Post false, fraudulent, or misleading property information.</li>
            <li>Use the Platform for any unlawful purpose.</li>
            <li>Harass, threaten, or abuse other users.</li>
            <li>Attempt to scrape, reverse-engineer, or copy the Platform.</li>
            <li>Circumvent payment requirements.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">7. Disclaimers</h2>
          <p className="text-secondary leading-relaxed">XReal is a listing platform and does not verify the accuracy of property details, ownership claims, or pricing. We are not a party to any transaction between buyers and sellers. Users are advised to independently verify all property information before making any decisions.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">8. Limitation of Liability</h2>
          <p className="text-secondary leading-relaxed">To the maximum extent permitted by law, XReal shall not be liable for any indirect, incidental, or consequential damages arising from use of the Platform, including losses from property transactions facilitated through the Platform.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">9. Termination</h2>
          <p className="text-secondary leading-relaxed">XReal may suspend or terminate your account at any time for violation of these Terms. You may delete your account at any time by contacting us.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">10. Governing Law</h2>
          <p className="text-secondary leading-relaxed">These Terms are governed by the laws of India. Any disputes shall be subject to the exclusive jurisdiction of courts in Hyderabad, Telangana.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">11. Contact</h2>
          <p className="text-secondary leading-relaxed">For questions about these Terms, contact us at <a href="mailto:support@xreal.in" className="text-primary hover:underline">support@xreal.in</a>.</p>
        </section>

      </div>
    </div>
  )
}
