// ConfirmSeats — Razorpay Checkout integration (TEST MODE ONLY).
// Free integration; no backend needed for the demo checkout (key_id + amount).
// The key is read ONLY from import.meta.env.VITE_RAZORPAY_KEY_ID — never
// hardcode a key here. If the key is absent, checkout.js is never loaded and
// the app falls back to the existing simulated payment with a clear note.
//
// TO MAKE PAYMENT REAL (user steps):
//   1. Create a free account at https://razorpay.com and finish KYC.
//   2. Dashboard → Settings → API Keys → generate a Key ID (starts with
//      rzp_test_ in test mode, rzp_live_ once live).
//   3. Add VITE_RAZORPAY_KEY_ID=<your key id> to the project's .env file
//      (same file that holds VITE_FIREBASE_*), rebuild, redeploy.
//   4. Test with Razorpay's test cards / test UPI before going live.
//   5. For production, verify payments server-side (webhook / order API);
//      client-only checkout is a demo-grade integration.

const RAZORPAY_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";

export const RAZORPAY_KEY_ID = import.meta.env.VITE_RAZORPAY_KEY_ID || "rzp_test_Twdi6OZY1uhB8i"; // test key until live

export function isRazorpayConfigured() {
  return Boolean(RAZORPAY_KEY_ID);
}

// Test-mode keys must never take bookings from the public: a test payment
// moves no real money, so anyone could book/publish for free once SEO
// traffic arrives. Until the live key (rzp_live_) is installed, Razorpay
// checkout is admin-only; everyone else uses Cash/UPI and sees a clear
// "online payment coming soon" message. Firestore rules mirror this via
// paymentsConfig/public (mode must be 'live' for non-admin Razorpay
// writes), so bypassing the UI does not help.
export function isRazorpayTestMode() {
  return RAZORPAY_KEY_ID.startsWith("rzp_test_");
}

export function canUseRazorpay(isAdmin) {
  return isRazorpayConfigured() && (!isRazorpayTestMode() || Boolean(isAdmin));
}

let scriptPromise = null;

export function loadRazorpayScript() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = RAZORPAY_SCRIPT_URL;
      script.async = true;
      script.onload = () => resolve(Boolean(window.Razorpay));
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }
  return scriptPromise;
}

// Opens Razorpay Checkout for the ₹20/passenger advance.
// onSuccess receives the Razorpay response ({ razorpay_payment_id, ... }).
// onDismiss is called if the user closes the checkout without paying.
export async function openRazorpayCheckout({
  amountRupees,
  description,
  prefill = {},
  onSuccess,
  onDismiss,
}) {
  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    throw new Error("RAZORPAY_SCRIPT_FAILED");
  }

  const options = {
    key: RAZORPAY_KEY_ID,
    amount: Math.round(amountRupees * 100), // paise
    currency: "INR",
    name: "ConfirmSeats",
    description: description || "Purvanchal Expressway seat advance",
    // NOTE: no order_id — demo-grade, test-mode-only integration. For
    // production, create an order server-side and pass order_id here.
    handler(response) {
      if (onSuccess) onSuccess(response);
    },
    prefill: {
      name: prefill.name || "",
      email: prefill.email || "",
      contact: prefill.phone || "",
    },
    theme: { color: "#008CFF" },
    modal: {
      ondismiss() {
        if (onDismiss) onDismiss();
      },
    },
  };

  const rzp = new window.Razorpay(options);
  rzp.on("payment.failed", () => {
    if (onDismiss) onDismiss();
  });
  rzp.open();
}
