export default function RefundPolicy() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold text-body mb-2">Refund Policy</h1>
      <p className="text-secondary text-sm mb-10">Last updated: {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>

      <div className="space-y-8 text-body">

        <section>
          <h2 className="text-lg font-bold mb-2">Overview</h2>
          <p className="text-secondary leading-relaxed">At Sonthillu, we want you to be satisfied with your purchase. This Refund Policy outlines the conditions under which refunds are issued for listing fees paid on the Platform.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">Eligible for Refund</h2>
          <p className="text-secondary leading-relaxed mb-3">You may request a refund in the following circumstances:</p>
          <div className="space-y-3">
            {[
              { title: 'Technical failure', desc: 'Payment was charged but the listing or credits were not added to your account due to a technical error on our end.' },
              { title: 'Duplicate payment', desc: 'You were charged more than once for the same listing or plan due to a payment processing error.' },
              { title: 'Listing rejected', desc: 'Your listing was rejected by our moderation team for reasons outside your control (e.g., a platform error), and you have not violated our Terms & Conditions.' },
            ].map(({ title, desc }) => (
              <div key={title} className="border border-border rounded-xl p-4 bg-white">
                <div className="font-semibold text-body mb-1">{title}</div>
                <div className="text-secondary text-sm">{desc}</div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">Not Eligible for Refund</h2>
          <p className="text-secondary leading-relaxed mb-2">Refunds will not be issued in the following cases:</p>
          <ul className="list-disc pl-5 space-y-2 text-secondary">
            <li>The listing was successfully published but you changed your mind.</li>
            <li>The property was sold, leased, or withdrawn after the listing was published.</li>
            <li>The listing was removed due to a violation of our Terms & Conditions.</li>
            <li>Pro Plan credits that have been partially used.</li>
            <li>Requests made more than 7 days after the payment date.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">How to Request a Refund</h2>
          <p className="text-secondary leading-relaxed">To request a refund, email us at <a href="mailto:support@sonthillu.com" className="text-primary hover:underline">support@sonthillu.com</a> within 7 days of payment with:</p>
          <ul className="list-disc pl-5 space-y-1 text-secondary mt-2">
            <li>Your registered email address</li>
            <li>Razorpay payment ID (found in your payment confirmation email)</li>
            <li>Reason for the refund request</li>
          </ul>
          <p className="text-secondary leading-relaxed mt-3">We will review your request within 3–5 business days and respond via email.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">Refund Processing</h2>
          <p className="text-secondary leading-relaxed">Approved refunds will be processed to the original payment method within 5–7 business days. The exact timing depends on your bank or payment provider. Sonthillu is not responsible for delays caused by third-party payment processors.</p>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-2">Contact Us</h2>
          <p className="text-secondary leading-relaxed">For refund requests or queries, reach us at <a href="mailto:support@sonthillu.com" className="text-primary hover:underline">support@sonthillu.com</a>.</p>
        </section>

      </div>
    </div>
  )
}
