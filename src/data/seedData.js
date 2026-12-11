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

export const OP_VEHICLE_TYPES = [
      { label: 'AC Seater Coach (2x2)', layout: '2x2' },
      { label: 'Mini Bus (2x2)', layout: '2x2' },
      { label: 'Tempo Traveller (Executive)', layout: '2x1' },
      { label: 'Passenger Van (Maxi Cab)', layout: '1x2' }
    ];
export const OP_DL_TYPES = [
      { id: 'LMV-TR', label: 'LMV Transport (vans, Tempo Traveller)' },
      { id: 'HMV-TR', label: 'HMV / HPMV Transport (buses, coaches)' }
    ];
export const OP_DOC_LABELS = {
      dl: 'Driving licence',
      rc: 'Registration Certificate (RC)',
      permit: 'Route / tourist permit',
      fitness: 'Fitness certificate',
      insurance: 'Insurance policy'
    };
export const EMPTY_OP_FORM = {
      businessName: '', dob: '',
      dlNumber: '', dlName: '', dlType: 'LMV-TR', dlRto: '', dlValidUpto: '', psvBadge: '',
      aadhaar: '',
      vehReg: '', vehCategory: 'AC Seater Coach (2x2)', vehModel: '', vehYear: '', vehCapacity: '',
      rcOwner: '', permitNo: '', permitValidUpto: '', fitnessValidUpto: '', insuranceValidUpto: '',
      docs: { dl: null, rc: null, permit: null, fitness: null, insurance: null },
      consent: false
    };


