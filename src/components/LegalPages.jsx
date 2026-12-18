import React, { useEffect } from "react";

/*
  Legal pages for ConfirmSeats — original text written for this app.
  Structure follows the common travel-booking pattern (a short consent
  line in the login box linking to these three pages), but every word
  below is written for ConfirmSeats's own rules: the Rs. 20 ConfirmSeats fee,
  the 10-minute seat lock, the 2-hour cancellation rule and the
  operator model of this app. Nothing is copied from another site.
*/

export function LegalPageShell({ title, updated, onBack, children }) {
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="text-xs font-bold text-brand-teal hover:underline"
      >
        &larr; Back to home
      </button>
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-5">
        <h2 className="text-2xl font-black text-brand-navy border-b border-slate-200 pb-3">
          {title}
        </h2>
        <p className="text-[11px] text-slate-400">
          Last updated: {updated}. ConfirmSeats is a bus-seat booking
          platform for the Purvanchal Expressway, Uttar Pradesh, India.
          ConfirmSeats is a proprietorship owned by Raghavendra Nath Chaturvedi.
        </p>
        <div className="space-y-5 text-sm text-slate-600 leading-relaxed">
          {children}
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div>
      <h4 className="font-bold text-slate-900 text-sm mb-1">{title}</h4>
      {children}
    </div>
  );
}

export function TermsOfUse({ onNavigate }) {
  return (
    <>
      <Section title="1. Who we are">
        <p>
          ConfirmSeats (&ldquo;we&rdquo;, &ldquo;us&rdquo;) is a booking
          platform that lets passengers reserve seats on buses and vans
          running on the Purvanchal Expressway. ConfirmSeats is an
          intermediary and facilitator: it connects passengers with bus
          operators. The bus operator — not ConfirmSeats — provides the
          actual transport service, drives the vehicle, and is
          responsible for the journey itself.
        </p>
      </Section>
      <Section title="2. Your account">
        <p>
          You must provide accurate and complete information when you
          create an account, and keep it up to date. You are responsible
          for keeping your login details secret and for everything done
          through your account. You must be 18 years or older to create
          an account. If you book a seat for someone else, you confirm
          that you have their permission to share their details with us.
        </p>
      </Section>
      <Section title="3. Using the platform">
        <p>
          Use ConfirmSeats only for lawful travel bookings. You must not
          misuse the platform, make false bookings, resell seats, copy
          or scrape our content, or try to interfere with the service.
          Seats are for personal travel only unless an operator has
          agreed otherwise.
        </p>
      </Section>
      <Section title="4. Bookings are governed by the Terms of Service">
        <p>
          Every booking made through ConfirmSeats is also governed by our
          Terms of Service, which cover fares, the booking fee,
          cancellation and refunds. By making a booking you accept those
          terms as well.
        </p>
      </Section>
      <Section title="5. Suspension and termination">
        <p>
          We may suspend or close an account that breaks these terms,
          gives false information, misuses the platform, or fails to pay
          for a booking. We may also refuse service where we reasonably
          believe the platform is being used for fraud.
        </p>
      </Section>
      <Section title="6. Our content">
        <p>
          The ConfirmSeats name, logo, design and content belong to us.
          You may not copy, reproduce or use them for any other purpose
          without our written permission.
        </p>
      </Section>
      <Section title="7. Changes to these terms">
        <p>
          We may update these terms from time to time. The version shown
          on this page is the current one. If you keep using ConfirmSeats
          after a change, you accept the updated terms.
        </p>
      </Section>
      <Section title="8. Governing law">
        <p>
          These terms are governed by the laws of India. Any dispute
          will be subject to the courts at Lucknow, Uttar Pradesh.
        </p>
      </Section>
      <Section title="9. Contact us">
        <p>
          For questions about these terms, use the Support section in the
          ConfirmSeats app or email us at{" "}
          <a href="mailto:support@confirmseats.in" className="text-brand-teal font-bold hover:underline">
            support@confirmseats.in
          </a>
          .
        </p>
      </Section>
      <div className="border-t border-slate-200 pt-4 text-[13px]">
        See also:{" "}
        {onNavigate ? (
          <button
            type="button"
            onClick={() => onNavigate("DISCLAIMER")}
            className="text-brand-teal font-bold hover:underline"
          >
            Disclaimer
          </button>
        ) : (
          "Disclaimer"
        )}
      </div>
    </>
  );
}

export function Disclaimer() {
  return (
    <>
      <Section title="1. ConfirmSeats is a facilitator, not the transport provider">
        <p>
          ConfirmSeats is a booking platform that connects passengers with
          bus operators on the Purvanchal Expressway. The bus operator —
          not ConfirmSeats — provides the actual transport service, drives
          the vehicle, and is responsible for the journey itself, the
          condition of the vehicle, and passenger safety during the trip.
        </p>
      </Section>
      <Section title="2. Information shown on the platform">
        <p>
          Fares, departure and arrival timings, seat availability,
          boarding and dropping points, and operator details shown on
          ConfirmSeats are as provided by the operators. They may change
          without notice. Prices and seat availability are not guaranteed
          until your booking is confirmed, and the fare shown to you
          before payment is the fare for that booking.
        </p>
      </Section>
      <Section title="3. Live tracking and live status are indicative only">
        <p>
          Live bus status and tracking shown in the app are indicative
          only. They depend on data shared by the operator and on the
          operator&rsquo;s device and network connection, so they may be
          delayed, incomplete or unavailable at times.
        </p>
      </Section>
      <Section title="4. No guarantee that a trip will run on time, or at all">
        <p>
          ConfirmSeats does not guarantee that a trip will run on time or
          at all. Delays, diversions and cancellations are the
          operator&rsquo;s responsibility. If the operator cancels a trip
          or the vehicle breaks down, the refund rules in our Terms of
          Service apply — please read the Terms of Service for the
          cancellation and refund policy.
        </p>
      </Section>
      <Section title="5. Information is provided in good faith, without warranty">
        <p>
          The information on this platform is provided in good faith, but
          without any warranty that it is complete or accurate. We ask
          passengers to verify trip details — route, timings, boarding
          point and fare — with the operator before travelling.
        </p>
      </Section>
      <Section title="6. Third-party services">
        <p>
          Payments are processed by a third-party payment gateway, and
          maps and location features are provided by third-party services.
          These services are not operated by ConfirmSeats, and their own
          terms and privacy policies apply to their use.
        </p>
      </Section>
      <Section title="7. Limitation of liability">
        <p>
          ConfirmSeats&rsquo;s liability for any booking is limited to
          the platform fee amount paid for that booking. ConfirmSeats is not
          liable for losses caused by delays, cancellations, missed
          buses, or the operator&rsquo;s actions or omissions.
        </p>
      </Section>
      <Section title="8. Governing law">
        <p>
          This disclaimer is governed by the laws of India. Any dispute
          will be subject to the courts at Lucknow, Uttar Pradesh.
        </p>
      </Section>
    </>
  );
}

export function TermsOfService() {
  return (
    <>
      <Section title="1. How booking works">
        <p>
          Search for a trip, choose your seats, and pay a flat &#8377;20
          per passenger ConfirmSeats platform fee online to confirm the
          booking. The operator&rsquo;s full fare is paid directly to
          the operator or conductor when you board. Once you proceed to select seats, your seats are
          locked for 10 minutes. If you do not confirm the booking
          within those 10 minutes, the lock expires and the seats are
          released for other passengers.
        </p>
      </Section>
      <Section title="2. Fares">
        <p>
          Fares are calculated by distance: &#8377;1.20 per kilometre plus
          a &#8377;50 base fare, rounded to the nearest &#8377;10. An
          operator may set a different fare for a specific trip; the
          fare shown to you before payment is the fare for that booking.
          Prices and seat availability are not guaranteed until your
          booking is confirmed.
        </p>
      </Section>
      <Section title="3. The Rs. 20 ConfirmSeats fee">
        <p>
          The &#8377;20 per passenger fee is paid online to ConfirmSeats
          through the payment method shown at checkout. It is separate
          from the operator fare and is not subtracted from it. The
          operator&rsquo;s full fare is collected by the operator on
          boarding, and the operator is responsible for reporting that
          collection.
        </p>
      </Section>
      <Section title="4. Cancellation by you">
        <p>
          If you cancel more than 2 hours before the scheduled departure
          from your boarding point, your &#8377;20 platform fee is refunded
          minus a &#8377;10 processing fee. If you cancel within 2 hours
          of departure, or you do not board the bus, the platform fee is
          not refunded.
        </p>
      </Section>
      <Section title="5. Cancellation by the operator">
        <p>
          If the operator cancels the trip or the vehicle breaks down, your
          &#8377;20 platform fee is refunded in full (100%) by
          ConfirmSeats. Refunds are made
          to the original payment method within 7 working days.
        </p>
      </Section>
      <Section title="6. Operator responsibilities">
        <p>
          Only verified operators may publish trips on ConfirmSeats.
          Operators must run the trip as published, keep their driving
          licence, vehicle permit, fitness certificate and insurance
          valid, and inform passengers of any delay or cancellation.
          Operators collect their full fare on boarding.
        </p>
      </Section>
      <Section title="7. Passenger responsibilities">
        <p>
          Reach your boarding point on time. Carry a valid photo ID if
          the operator asks for one. Follow the operator&rsquo;s rules on
          board, including luggage and seating rules. ConfirmSeats is not
          responsible for a missed bus if you arrive late.
        </p>
      </Section>
      <Section title="8. Delays">
        <p>
          If a trip is delayed, the operator should inform passengers
          and ConfirmSeats will show the live status wherever it is
          available. ConfirmSeats is not liable for delays caused by
          traffic, weather, road conditions or the operator.
        </p>
      </Section>
      <Section title="9. Our responsibility">
        <p>
          ConfirmSeats is the booking facilitator. The operator is
          responsible for the journey, the vehicle and passenger safety
          during the trip. ConfirmSeats&rsquo;s liability for any booking
          is limited to the platform fee amount paid for that booking.
        </p>
      </Section>
      <Section title="10. Operator trip publishing">
        <p>
          The operator receives
          their full fare from passengers at boarding; ConfirmSeats
          charges passengers a separate &#8377;20 per passenger
          platform fee online.
        </p>
      </Section>
      <Section title="11. Governing law">
        <p>
          These terms are governed by the laws of India. Any dispute
          will be subject to the courts at Lucknow, Uttar Pradesh.
        </p>
      </Section>
    </>
  );
}

export function PrivacyPolicy() {
  return (
    <>
      <Section title="1. What data we collect">
        <p>
          To run bookings we collect your name, email address, phone
          number and booking details (route, seats, fare and booking
          reference). If you upload a profile photo, we store that
          photo. Operators also provide business details, a driving
          licence, the last 4 digits of their Aadhaar number for
          verification, and vehicle documents (registration, permit,
          fitness certificate and insurance). Our service providers
          (Firebase/Google) also process technical data such as device
          and browser information when you use the app. We do not
          collect your full Aadhaar number, passport or banking
          passwords.
        </p>
      </Section>
      <Section title="2. Why we collect it">
        <p>
          We use your data to confirm and manage bookings, show you your
          tickets, contact you about your trip, prevent misuse and fraud,
          and improve the service. We do not use your data for any
          purpose unrelated to running ConfirmSeats.
        </p>
      </Section>
      <Section title="3. How we store it">
        <p>
          Your account details are stored in our secure cloud database
          (Firebase, operated by Google). Your profile photo, if you
          upload one, is stored with our image provider (Cloudinary).
          Booking details are stored on your device so the app can show
          your bookings quickly. We protect stored data with the
          security measures provided by these services.
        </p>
      </Section>
      <Section title="4. Who we share it with">
        <p>
          We share your booking details with the bus operator of your
          trip, so they can confirm your seat. We share payment details
          only with the payment gateway that processes your platform fee.
          Your data is processed by our service providers (Firebase /
          Google and Cloudinary) to run the app. We do not sell or rent
          your personal data to anyone. We disclose data to legal
          authorities only where the law requires it.
        </p>
      </Section>
      <Section title="5. Your rights (DPDP Act, 2023)">
        <p>
          Under India&rsquo;s Digital Personal Data Protection Act, 2023,
          you can ask to see, correct or delete your personal data. You
          can update your name and phone from your Profile in the app,
          and ask for data deletion through the Support section. If you
          withdraw consent for us to use your data, we may no longer be
          able to confirm or manage your bookings.
        </p>
      </Section>
      <Section title="6. Cookies and local storage">
        <p>
          The app uses only essential browser storage: to keep you
          signed in, remember your language and notification settings,
          and hold your temporary seat lock. We do not use advertising
          cookies.
        </p>
      </Section>
      <Section title="7. Children">
        <p>
          ConfirmSeats is for users aged 18 years or older. We do not
          knowingly collect data from children.
        </p>
      </Section>
      <Section title="8. Changes to this policy">
        <p>
          We may update this policy from time to time. The version shown
          on this page is the current one. If you keep using ConfirmSeats
          after a change, you accept the updated policy.
        </p>
      </Section>
      <Section title="9. Contact us">
        <p>
          For questions about your data, use the Support section in the
          ConfirmSeats app or email us at{" "}
          <a href="mailto:support@confirmseats.in" className="text-brand-teal font-bold hover:underline">
            support@confirmseats.in
          </a>
          .
        </p>
      </Section>
    </>
  );
}
