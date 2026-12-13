// --- PURVANCHAL EXPRESSWAY AUTHORIZED STOPS ---
    // Strict compliance: Only lawful interchanges, service plazas & toll plazas (No ramp/carriageway stopping)
export const AUTHORIZED_STOPS = [
      { id: 'LKO', name: 'Lucknow (Transport Nagar / Chander Nagar)', km: 0, sequence: 0, hub: 'Chander Nagar Depot' },
      { id: 'BBK', name: 'Barabanki Toll Plaza (Purvanchal Entry 1)', km: 38, sequence: 1, hub: 'Purvanchal Waypoint' },
      { id: 'AMH', name: 'Amethi / Inhauna Cut Waypoint', km: 82, sequence: 2, hub: 'Inhauna Rest Area' },
      { id: 'SLN', name: 'Sultanpur Interchange (Kurebhar)', km: 124, sequence: 3, hub: 'Kurebhar Service Plaza' },
      { id: 'AYD', name: 'Ayodhya Link Connector (Dhanepur Cut)', km: 168, sequence: 4, hub: 'Dhanepur Service Point' },
      { id: 'AKB', name: 'Ambedkar Nagar (Akbarpur Cut)', km: 215, sequence: 5, hub: 'Dostpur Toll Intercept' },
      { id: 'AZM', name: 'Azamgarh Bypass Junction (Salempur)', km: 278, sequence: 6, hub: 'Salempur Passenger Hub' },
      { id: 'MAU', name: 'Mau District Link (Kopaganj Cut)', km: 312, sequence: 7, hub: 'Mau Expressway Lounge' },
      { id: 'GZP', name: 'Ghazipur Terminal (Haidaria Final Exit)', km: 341, sequence: 8, hub: 'Haidaria Purvanchal Terminus' },
      { id: 'TND', name: 'Tanda Cut (point no. 221-222 )', km: 341, sequence: 9, hub: 'Purvanchal Terminus' }
    ];

    // Default search date (kept for compatibility with the existing App import).
export const DEMO_DATE = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10); // IST date (UTC+5:30) — toISOString() is UTC, so 00:00-05:30 IST it returned tomorrow
export const INITIAL_VEHICLES = [];

export const INITIAL_TRIPS = [];

    export const INITIAL_BOOKINGS = [];

    
export const ADMIN_EMAIL = 'rnc93056@gmail.com';

// Car model (13 Dec 2026): one car on Lucknow-Ghazipur, booked per seat
// or as a whole car. `seats` is passenger seats (driver excluded) and
// `layout` drives the car seat map: front passenger seat, then rear rows.
export const OP_VEHICLE_TYPES = [
      { label: 'Hatchback (4 seats)', layout: 'car4', seats: 4 },
      { label: 'Sedan (4 seats)', layout: 'car4', seats: 4 },
      { label: 'SUV / MUV (6 seats)', layout: 'car6', seats: 6 },
      { label: 'SUV / MUV (7 seats)', layout: 'car7', seats: 7 }
    ];
export const OP_DL_TYPES = [
      { id: 'LMV-TR', label: 'LMV Transport (commercial car)' }
    ];
export const OP_DOC_LABELS = {
      dl: 'Driving licence',
      rc: 'Registration Certificate (RC)',
      permit: 'Route / tourist permit',
      fitness: 'Fitness certificate',
      insurance: 'Insurance policy'
    };
// Operator signup collects only the account section; identity/vehicle
// details are added later from the operator portal after approval.
export const EMPTY_OP_FORM = {
      businessName: '',
      consent: false
    };


