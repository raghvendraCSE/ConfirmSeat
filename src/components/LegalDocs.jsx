import React from "react";

// Legal documents for ConfirmSeats — shown in the Policies view and linked
// from the MakeMyTrip-style consent line on the sign-up / log-in screen.
// English only, matching the Expressway Regulations page. Last updated
// 11 December 2026.

export const LEGAL_TABS = [
  { id: "regulations", label: "Regulations" },
  { id: "terms-use", label: "Terms of Use" },
  { id: "terms-service", label: "Terms of Service" },
  { id: "privacy", label: "Privacy Policy" },
  { id: "disclaimer", label: "Disclaimer" },
  // Phase 4 (Dec 2026): the tab renders <RefundPolicy /> in App.jsx, not a
  // LegalDocContent doc — see the POLICIES view branch for "refund-policy".
  { id: "refund-policy", label: "Refund Policy" },
];

const DOCS = {
  "terms-use": {
    title: "Terms of Use",
    intro:
      "These Terms of Use govern your access to and use of the ConfirmSeats website and app (the “Service”). By creating an account, signing in, or using the Service, you agree to these terms. If you do not agree, please do not use the Service.",
    sections: [
      [
        "What ConfirmSeats is",
        "ConfirmSeats is a booking platform that connects passengers with independent, verified bus and van operators running scheduled trips on the Purvanchal Expressway between Lucknow and Ghazipur. ConfirmSeats is a technology intermediary — it does not own or operate any vehicle, and it is not the transport operator for your journey.",
      ],
      [
        "Your account",
        "You must be at least 18 years old to create an account. You must provide accurate information (name, phone number and email) and keep your password secret. You are responsible for all activity on your account. One person may hold one account. We may suspend or close an account that uses false details, abuses the Service, or breaks these terms.",
      ],
      [
        "Using the Service",
        "You may search scheduled vehicles, reserve seats, pay the booking advance, track your trip, rate completed trips and contact support. You must board only at the authorised stop shown on your ticket. Boarding from the expressway carriageway, ramps or unauthorised kilometre stones is strictly prohibited. You must follow the operator's reasonable instructions during the journey.",
      ],
      [
        "Fair use",
        "Do not misuse the Service: no fake bookings, no bulk or automated (bot) access, no scraping, no attempts to break seat locking or payment flows, no abuse of staff, operators or other passengers, and no use of the Service for anything unlawful.",
      ],
      [
        "Content and intellectual property",
        "The ConfirmSeats name, logo, design and content of the Service belong to ConfirmSeats and may not be copied or reproduced without permission. Content you submit (such as ratings or support messages) may be used by us to run and improve the Service.",
      ],
      [
        "Availability",
        "We work to keep the Service available, but it may be interrupted for maintenance, updates or reasons beyond our control. We do not guarantee uninterrupted or error-free access.",
      ],
      [
        "Liability",
        "To the extent permitted by law, ConfirmSeats' total liability for any claim relating to the Service is limited to the amount you paid for the affected booking. Nothing in these terms limits liability that cannot be limited under Indian law.",
      ],
      [
        "Changes to these terms",
        "We may update these terms from time to time. The updated terms apply from the date they are published in the app. Continued use of the Service after an update means you accept the updated terms. Material changes will be highlighted in the app.",
      ],
      [
        "Governing law",
        "These terms are governed by the laws of India. The courts at Lucknow, Uttar Pradesh, shall have jurisdiction over any dispute arising from the Service.",
      ],
      [
        "Contact",
        "Questions about these terms can be raised through Help & Support inside the app.",
      ],
    ],
  },
  "terms-service": {
    title: "Terms of Service",
    intro:
      "These Terms of Service describe the booking service itself — fares, payments, seat locking, cancellations and refunds, operator obligations and boarding rules. They apply together with the Terms of Use.",
    sections: [
      [
        "The service",
        "ConfirmSeats lets you search scheduled passenger vehicles, reserve seats, hold seats while you complete a booking, pay the advance online or at boarding, track your trip, and rate completed trips. Seat availability and trip details are published by the operator and shown to you before you book.",
      ],
      [
        "Fares and the ₹20 advance",
        "The fare shown at booking is the total fare for your segment. Every online booking carries a flat ₹20 advance, payable online at booking time. Cash at boarding bookings carry no online advance. The ₹20 belongs entirely to the vehicle operator and is adjusted against your total fare — it is not a platform fee. The remaining balance is paid directly to the operator or conductor when you board.",
      ],
      [
        "Payment methods",
        "You can pay the advance online (Razorpay), pay the balance in cash at boarding, or pay by UPI where the operator has saved a UPI ID. Manual UPI bookings stay PENDING_VERIFICATION until the operator confirms or rejects the payment; a duplicate UTR for the same operator is not accepted. Always check the operator's UPI ID on your ticket before paying.",
      ],
      [
        "Seat lock",
        "When you select seats and proceed to checkout, those seats are locked for 10 minutes while you complete the booking. If the booking is not completed in time, the lock expires and the seats are released automatically for other passengers.",
      ],
      [
        "Cancellation and refunds",
        "If you cancel more than 2 hours before the scheduled departure from your boarding stop, your ₹20 advance is refunded minus a ₹10 processing fee. If you cancel within 2 hours of departure, or do not show up, the advance is non-refundable. If the operator cancels the trip or the vehicle breaks down, your advance is refunded 100%. Refunds go to your original payment method within 7 working days; bank processing time may vary.",
      ],
      [
        "Operator terms",
        "Operators publish trips only after identity, licence, vehicle RC, permit, fitness and insurance verification. Every approved operator receives one 14-day free trial for publishing trips; after the trial, publishing a trip costs a flat ₹49 per trip, including women-only trips, and the return trip costs the same again; published trips stay visible to passengers. Editing a trip is free; cancelling a trip does not refund the publish fee. Operators must keep their documents valid, publish accurate timings and fares, and honour confirmed bookings. False details lead to rejection or removal.",
      ],
      [
        "Boarding rules",
        "Board at the authorised stop printed on your ticket and reach the stop at least 10 minutes before departure. Your booking ID or ticket may be checked before boarding. Boarding from the expressway carriageway, acceleration ramps or unauthorised points is not allowed and may lead to cancellation of your booking without refund.",
      ],
      [
        "No-show and conduct",
        "If you do not board, the advance is forfeited. Abusive behaviour towards operators, conductors or fellow passengers, or repeated no-shows, may lead to suspension of your account.",
      ],
      [
        "Ratings",
        "You may rate a completed trip once per booking (1–5 stars, plus whether you felt safe). Ratings are shown to the operator as an average. Ratings that abuse the system may be removed.",
      ],
      [
        "Trip changes by the operator",
        "An operator may change or cancel a trip. If your trip is cancelled by the operator, you will be notified in the app and your advance will be refunded in full as per the cancellation section above.",
      ],
      [
        "Our role",
        "ConfirmSeats is an intermediary. Operators are independent businesses, and the journey itself is provided by the operator. Beyond the refund set out above, ConfirmSeats is not liable for delays, vehicle condition, or the operator's conduct.",
      ],
    ],
  },
  privacy: {
    title: "Privacy Policy",
    intro:
      "This policy explains what personal information ConfirmSeats collects, how it is used, what is shared, and the choices you have. By using the Service you agree to this policy.",
    sections: [
      [
        "What we collect",
        "When you create an account and book, we collect your name, phone number, email address and password (stored hashed, never in plain text), your bookings and trips, ratings and support messages. Operators additionally provide identity and licence details, an Aadhaar number (only the last 4 digits of the Aadhaar number are stored, and it is checked by the admin during operator approval), vehicle RC, permit, fitness and insurance details, and a UPI ID where applicable. When you use Track Bus we use your trip details and approximate device information to show the trip status.",
      ],
      [
        "How we use it",
        "Your information is used to run your bookings, verify operators, process payments, show your trips and tickets, provide safety and SOS features, answer support requests, improve the Service, and meet legal obligations.",
      ],
      [
        "What we share",
        "Your name and phone number are shared with the operator of your booked trip only, so they can identify you at boarding. Payment details go to the payment processor for that payment. Vehicle registration numbers are checked against official or licensed vehicle databases for verification. We share information with authorities only when legally required. We do not sell your personal information to anyone.",
      ],
      [
        "RC verification results",
        "When a vehicle RC is verified, we store the verification result (verified or not, vehicle class, and whether the vehicle is commercial) — not the vehicle owner's personal details.",
      ],
      [
        "Storage and security",
        "Data is stored with Firebase (Google Cloud) and protected by access controls. Passwords are never stored in plain text. Access to your data inside ConfirmSeats is limited to what is needed to run the Service and support you.",
      ],
      [
        "How long we keep it",
        "Booking records are kept while your account is active and as long as required by law or for accounting and safety records. You may ask for deletion through Help & Support; some records must be retained for legal or accounting reasons even after deletion.",
      ],
      [
        "Your rights",
        "You can view and correct your profile details in the app, and you can ask us to access, correct or delete your personal information through Help & Support. You can withdraw consent by deleting your account — the Service will then no longer be available to you.",
      ],
      [
        "Children",
        "The Service is for users aged 18 and above. We do not knowingly collect personal information from children.",
      ],
      [
        "Cookies and analytics",
        "We use only the session and security data needed to keep you signed in and the Service working. We do not use third-party advertising trackers.",
      ],
      [
        "Changes and contact",
        "This policy may be updated from time to time; the updated policy applies from the date it is published in the app. Questions about your privacy can be raised through Help & Support inside the app.",
      ],
    ],
  },
  disclaimer: {
    title: "Disclaimer",
    intro:
      "Please read this disclaimer carefully. It explains the limits of what ConfirmSeats provides and is responsible for.",
    sections: [
      [
        "ConfirmSeats is an intermediary",
        "ConfirmSeats is a technology platform that connects passengers with independent bus and van operators. It does not own, operate or control any vehicle, driver or conductor. The journey itself is provided by the operator, not by ConfirmSeats.",
      ],
      [
        "Accuracy of trip information",
        "Trip timings, routes, fares, seat availability and vehicle details are published by the operator and displayed as given. ConfirmSeats cannot guarantee that this information is complete, current or error-free, and the operator may change it.",
      ],
      [
        "Track Bus is an estimate",
        "The Track Bus feature shows an estimated trip status based on the published schedule. It is not live GPS tracking, and the actual arrival time may differ from the estimate.",
      ],
      [
        "Verification is not a guarantee",
        "Operator and vehicle verification reflects database records and documents at the time of checking. It is not a guarantee of the vehicle's condition, safety, roadworthiness or legal compliance on the day of travel.",
      ],
      [
        "Travel at your own risk",
        "Travel is at your own risk. Follow the operator's safety instructions, board only at authorised stops, and keep your belongings safe. ConfirmSeats is not responsible for loss, injury or delay arising from the journey itself.",
      ],
      [
        "Payments to operators",
        "Cash and UPI payments are made directly to the operator. Before paying by UPI, always confirm the operator's UPI ID shown on your ticket. ConfirmSeats is not responsible for payments made to a wrong UPI ID.",
      ],
      [
        "Limit of liability",
        "To the extent permitted by law, ConfirmSeats' liability for any booking is limited to the advance paid for that booking. ConfirmSeats is not liable for indirect or consequential losses, including missed connections or onward travel.",
      ],
      [
        "Third-party content",
        "Content, links or information provided by operators or other third parties are their responsibility, not ConfirmSeats'.",
      ],
    ],
  },
};

export default function LegalDocContent({ doc, L = (s) => s }) {
  const d = DOCS[doc];
  if (!d) return null;
  return (
    <div className="space-y-4 text-xs text-slate-600 leading-relaxed">
      <h3 className="text-lg font-bold text-brand-navy">{L(d.title)}</h3>
      <p className="text-slate-400">{L("Last updated: 11 December 2026")}</p>
      <p>{L(d.intro)}</p>
      {d.sections.map(([heading, text], i) => (
        <div key={i}>
          <h4 className="font-bold text-slate-900 text-sm mb-1">
            {i + 1}. {L(heading)}
          </h4>
          <p>{L(text)}</p>
        </div>
      ))}
    </div>
  );
}
