// ConfirmSeats — UP 75-district master list + road corridors (14 Dec 2026).
// DATA ONLY: enabledInFromTo stays true ONLY for the current 8 cities
// (LKO, AYD, AZM, MAU, GZP, BUI, GKP, VNS). Every other district is
// arranged in at least one corridor below, in true road order, but
// stays DISABLED in From/To until a real car runs that route and
// the route is added to ROUTES in routes.js. Source: district list
// cross-checked with iaseth/data-for-india (GitHub) + UP 75
// districts / 18 divisions; lat/lng from OpenStreetMap Nominatim
// (free, ODbL) for nearest-point search; corridor order follows the major
// highways/expressways between district headquarters.

import { distanceKm, boardingPointsFor, BOARDING_POINT_COORDS } from "./routes.js";

export const CITY_MASTER_LIST = [
  { id: "AYD", name: "Ayodhya", district: "Ayodhya", nameHi: "अयोध्या", division: "Ayodhya", lat: 26.7991, lng: 82.2052, enabledInFromTo: true },
  { id: "AZM", name: "Azamgarh", district: "Azamgarh", nameHi: "आजमगढ़", division: "Azamgarh", lat: 26.0654, lng: 83.1844, enabledInFromTo: true },
  { id: "BUI", name: "Ballia", district: "Ballia", nameHi: "बलिया", division: "Azamgarh", lat: 25.7557, lng: 84.1503, enabledInFromTo: true },
  { id: "GZP", name: "Ghazipur", district: "Ghazipur", nameHi: "गाजीपुर", division: "Varanasi", lat: 25.5874, lng: 83.5904, enabledInFromTo: true },
  { id: "GKP", name: "Gorakhpur", district: "Gorakhpur", nameHi: "गोरखपुर", division: "Gorakhpur", lat: 26.76, lng: 83.3668, enabledInFromTo: true },
  { id: "LKO", name: "Lucknow", district: "Lucknow", nameHi: "लखनऊ", division: "Lucknow", lat: 26.8381, lng: 80.9346, enabledInFromTo: true },
  { id: "MAU", name: "Mau", district: "Mau", nameHi: "मऊ", division: "Azamgarh", lat: 25.9381, lng: 83.5634, enabledInFromTo: true },
  { id: "VNS", name: "Varanasi", district: "Varanasi", nameHi: "वाराणसी", division: "Varanasi", lat: 25.3356, lng: 83.0076, enabledInFromTo: true },
  { id: "UP-AGRA", name: "Agra", district: "Agra", nameHi: "आगरा", division: "Agra", lat: 27.1753, lng: 78.0098, enabledInFromTo: false },
  { id: "UP-AMBEDKAR-NAGAR", name: "Akbarpur", district: "Ambedkar Nagar", nameHi: "अंबेडकर नगर", division: "Ayodhya", lat: 26.4201, lng: 82.5383, enabledInFromTo: false },
  { id: "UP-KANPUR-DEHAT", name: "Akbarpur", district: "Kanpur Dehat", nameHi: "कानपुर देहात", division: "Kanpur", lat: 26.4399, lng: 80.0174, enabledInFromTo: false },
  { id: "UP-ALIGARH", name: "Aligarh", district: "Aligarh", nameHi: "अलीगढ़", division: "Aligarh", lat: 27.8815, lng: 78.069, enabledInFromTo: false },
  { id: "UP-AMROHA", name: "Amroha", district: "Amroha", nameHi: "अमरोहा", division: "Moradabad", lat: 28.8922, lng: 78.4744, enabledInFromTo: false },
  { id: "UP-AURAIYA", name: "Auraiya", district: "Auraiya", nameHi: "औरैया", division: "Kanpur", lat: 26.5201, lng: 79.4714, enabledInFromTo: false },
  { id: "UP-BAGPAT", name: "Bagpat", district: "Bagpat", nameHi: "बागपत", division: "Meerut", lat: 29.0375, lng: 77.3063, enabledInFromTo: false },
  { id: "UP-BAHRAICH", name: "Bahraich", district: "Bahraich", nameHi: "बहराइच", division: "Devipatan", lat: 27.5752, lng: 81.5954, enabledInFromTo: false },
  { id: "UP-BALRAMPUR", name: "Balrampur", district: "Balrampur", nameHi: "बलरामपुर", division: "Devipatan", lat: 27.4156, lng: 82.161, enabledInFromTo: false },
  { id: "UP-BANDA", name: "Banda", district: "Banda", nameHi: "बांदा", division: "Chitrakoot Dham", lat: 25.4775, lng: 80.3349, enabledInFromTo: false },
  { id: "UP-BARABANKI", name: "Barabanki", district: "Barabanki", nameHi: "बाराबंकी", division: "Ayodhya", lat: 26.9274, lng: 81.1948, enabledInFromTo: false },
  { id: "UP-BAREILLY", name: "Bareilly", district: "Bareilly", nameHi: "बरेली", division: "Bareilly", lat: 28.4582, lng: 79.4047, enabledInFromTo: false },
  { id: "UP-BASTI", name: "Basti", district: "Basti", nameHi: "बस्ती", division: "Basti", lat: 26.8154, lng: 82.7699, enabledInFromTo: false },
  { id: "UP-BHADOHI", name: "Bhadohi", district: "Bhadohi", nameHi: "भदोही", division: "Vindhyachal", lat: 25.3941, lng: 82.5701, enabledInFromTo: false },
  { id: "UP-SHRAVASTI", name: "Bhinga", district: "Shravasti", nameHi: "श्रावस्ती", division: "Devipatan", lat: 27.6634, lng: 81.8844, enabledInFromTo: false },
  { id: "UP-BIJNOR", name: "Bijnor", district: "Bijnor", nameHi: "बिजनौर", division: "Moradabad", lat: 29.3695, lng: 78.1371, enabledInFromTo: false },
  { id: "UP-BUDAUN", name: "Budaun", district: "Budaun", nameHi: "बदायूं", division: "Bareilly", lat: 28.0367, lng: 79.1234, enabledInFromTo: false },
  { id: "UP-BULANDSHAHR", name: "Bulandshahr", district: "Bulandshahr", nameHi: "बुलंदशहर", division: "Meerut", lat: 28.4057, lng: 77.8543, enabledInFromTo: false },
  { id: "UP-CHANDAULI", name: "Chandauli", district: "Chandauli", nameHi: "चंदौली", division: "Varanasi", lat: 25.2657, lng: 83.4065, enabledInFromTo: false },
  { id: "UP-CHITRAKOOT", name: "Chitrakoot", district: "Chitrakoot", nameHi: "चित्रकूट", division: "Chitrakoot Dham", lat: 25.2158, lng: 80.9164, enabledInFromTo: false },
  { id: "UP-DEORIA", name: "Deoria", district: "Deoria", nameHi: "देवरिया", division: "Gorakhpur", lat: 26.6667, lng: 83.75, enabledInFromTo: false },
  { id: "UP-ETAH", name: "Etah", district: "Etah", nameHi: "एटा", division: "Aligarh", lat: 27.5722, lng: 78.654, enabledInFromTo: false },
  { id: "UP-ETAWAH", name: "Etawah", district: "Etawah", nameHi: "इटावा", division: "Kanpur", lat: 26.8195, lng: 79.0601, enabledInFromTo: false },
  { id: "UP-FARRUKHABAD", name: "Farrukhabad", district: "Farrukhabad", nameHi: "फर्रुखाबाद", division: "Kanpur", lat: 27.3895, lng: 79.5791, enabledInFromTo: false },
  { id: "UP-FATEHPUR", name: "Fatehpur", district: "Fatehpur", nameHi: "फतेहपुर", division: "Prayagraj", lat: 25.9168, lng: 80.8017, enabledInFromTo: false },
  { id: "UP-FIROZABAD", name: "Firozabad", district: "Firozabad", nameHi: "फिरोजाबाद", division: "Agra", lat: 27.1528, lng: 78.3991, enabledInFromTo: false },
  { id: "UP-AMETHI", name: "Gauriganj", district: "Amethi", nameHi: "अमेठी", division: "Ayodhya", lat: 26.2658, lng: 81.6992, enabledInFromTo: false },
  { id: "UP-GHAZIABAD", name: "Ghaziabad", district: "Ghaziabad", nameHi: "गाजियाबाद", division: "Meerut", lat: 28.6712, lng: 77.412, enabledInFromTo: false },
  { id: "UP-GONDA", name: "Gonda", district: "Gonda", nameHi: "गोंडा", division: "Devipatan", lat: 27.1335, lng: 81.962, enabledInFromTo: false },
  { id: "UP-HAMIRPUR", name: "Hamirpur", district: "Hamirpur", nameHi: "हमीरपुर", division: "Chitrakoot Dham", lat: 25.9382, lng: 80.0303, enabledInFromTo: false },
  { id: "UP-HAPUR", name: "Hapur", district: "Hapur", nameHi: "हापुड़", division: "Meerut", lat: 28.7395, lng: 77.8352, enabledInFromTo: false },
  { id: "UP-HARDOI", name: "Hardoi", district: "Hardoi", nameHi: "हरदोई", division: "Lucknow", lat: 27.3966, lng: 80.1253, enabledInFromTo: false },
  { id: "UP-HATHRAS", name: "Hathras", district: "Hathras", nameHi: "हाथरस", division: "Aligarh", lat: 27.5976, lng: 78.0545, enabledInFromTo: false },
  { id: "UP-JAUNPUR", name: "Jaunpur", district: "Jaunpur", nameHi: "जौनपुर", division: "Varanasi", lat: 25.7472, lng: 82.689, enabledInFromTo: false },
  { id: "UP-JHANSI", name: "Jhansi", district: "Jhansi", nameHi: "झांसी", division: "Jhansi", lat: 25.4502, lng: 78.58, enabledInFromTo: false },
  { id: "UP-KANNAUJ", name: "Kannauj", district: "Kannauj", nameHi: "कन्नौज", division: "Kanpur", lat: 27.0281, lng: 79.9249, enabledInFromTo: false },
  { id: "UP-KANPUR-NAGAR", name: "Kanpur", district: "Kanpur Nagar", nameHi: "कानपुर नगर", division: "Kanpur", lat: 26.4609, lng: 80.3218, enabledInFromTo: false },
  { id: "UP-KASGANJ", name: "Kasganj", district: "Kasganj", nameHi: "कासगंज", division: "Aligarh", lat: 27.8842, lng: 78.6339, enabledInFromTo: false },
  { id: "UP-SANT-KABIR-NAGAR", name: "Khalilabad", district: "Sant Kabir Nagar", nameHi: "संत कबीर नगर", division: "Basti", lat: 26.7751, lng: 83.0542, enabledInFromTo: false },
  { id: "UP-LAKHIMPUR-KHERI", name: "Lakhimpur", district: "Lakhimpur Kheri", nameHi: "लखीमपुर खीरी", division: "Lucknow", lat: 27.9851, lng: 80.7538, enabledInFromTo: false },
  { id: "UP-LALITPUR", name: "Lalitpur", district: "Lalitpur", nameHi: "ललितपुर", division: "Jhansi", lat: 24.6936, lng: 78.4179, enabledInFromTo: false },
  { id: "UP-MAHARAJGANJ", name: "Maharajganj", district: "Maharajganj", nameHi: "महाराजगंज", division: "Gorakhpur", lat: 27.1445, lng: 83.5623, enabledInFromTo: false },
  { id: "UP-MAHOBA", name: "Mahoba", district: "Mahoba", nameHi: "महोबा", division: "Chitrakoot Dham", lat: 25.2887, lng: 79.8792, enabledInFromTo: false },
  { id: "UP-MAINPURI", name: "Mainpuri", district: "Mainpuri", nameHi: "मैनपुरी", division: "Agra", lat: 27.2271, lng: 79.0272, enabledInFromTo: false },
  { id: "UP-KAUSHAMBI", name: "Manjhanpur", district: "Kaushambi", nameHi: "कौशांबी", division: "Prayagraj", lat: 25.3998, lng: 81.3319, enabledInFromTo: false },
  { id: "UP-MATHURA", name: "Mathura", district: "Mathura", nameHi: "मथुरा", division: "Agra", lat: 27.4956, lng: 77.6856, enabledInFromTo: false },
  { id: "UP-MEERUT", name: "Meerut", district: "Meerut", nameHi: "मेरठ", division: "Meerut", lat: 28.9963, lng: 77.7062, enabledInFromTo: false },
  { id: "UP-MIRZAPUR", name: "Mirzapur", district: "Mirzapur", nameHi: "मिर्जापुर", division: "Vindhyachal", lat: 25.1016, lng: 82.6258, enabledInFromTo: false },
  { id: "UP-MORADABAD", name: "Moradabad", district: "Moradabad", nameHi: "मुरादाबाद", division: "Moradabad", lat: 28.8335, lng: 78.7733, enabledInFromTo: false },
  { id: "UP-MUZAFFARNAGAR", name: "Muzaffarnagar", district: "Muzaffarnagar", nameHi: "मुजफ्फरनगर", division: "Saharanpur", lat: 29.4662, lng: 77.6962, enabledInFromTo: false },
  { id: "UP-SIDDHARTHNAGAR", name: "Naugarh", district: "Siddharthnagar", nameHi: "सिद्धार्थनगर", division: "Basti", lat: 27.2748, lng: 83.0885, enabledInFromTo: false },
  { id: "UP-GAUTAM-BUDDHA-NAGAR", name: "Noida", district: "Gautam Buddha Nagar", nameHi: "गौतम बुद्ध नगर", division: "Meerut", lat: 28.5706, lng: 77.3272, enabledInFromTo: false },
  { id: "UP-JALAUN", name: "Orai", district: "Jalaun", nameHi: "जालौन", division: "Jhansi", lat: 25.936, lng: 79.4243, enabledInFromTo: false },
  { id: "UP-KUSHINAGAR", name: "Padrauna", district: "Kushinagar", nameHi: "कुशीनगर", division: "Gorakhpur", lat: 26.8976, lng: 83.9827, enabledInFromTo: false },
  { id: "UP-PILIBHIT", name: "Pilibhit", district: "Pilibhit", nameHi: "पीलीभीत", division: "Bareilly", lat: 28.6295, lng: 79.8054, enabledInFromTo: false },
  { id: "UP-PRATAPGARH", name: "Pratapgarh", district: "Pratapgarh", nameHi: "प्रतापगढ़", division: "Prayagraj", lat: 25.8974, lng: 81.9374, enabledInFromTo: false },
  { id: "UP-PRAYAGRAJ", name: "Prayagraj", district: "Prayagraj", nameHi: "प्रयागराज", division: "Prayagraj", lat: 25.4381, lng: 81.8338, enabledInFromTo: false },
  { id: "UP-RAEBARELI", name: "Raebareli", district: "Raebareli", nameHi: "रायबरेली", division: "Lucknow", lat: 26.2535, lng: 81.1754, enabledInFromTo: false },
  { id: "UP-RAMPUR", name: "Rampur", district: "Rampur", nameHi: "रामपुर", division: "Moradabad", lat: 28.8014, lng: 79.0284, enabledInFromTo: false },
  { id: "UP-SONBHADRA", name: "Robertsganj", district: "Sonbhadra", nameHi: "सोनभद्र", division: "Vindhyachal", lat: 24.6266, lng: 83.2403, enabledInFromTo: false },
  { id: "UP-SAHARANPUR", name: "Saharanpur", district: "Saharanpur", nameHi: "सहारनपुर", division: "Saharanpur", lat: 29.9637, lng: 77.5427, enabledInFromTo: false },
  { id: "UP-SAMBHAL", name: "Sambhal", district: "Sambhal", nameHi: "संभल", division: "Moradabad", lat: 28.5852, lng: 78.5709, enabledInFromTo: false },
  { id: "UP-SHAHJAHANPUR", name: "Shahjahanpur", district: "Shahjahanpur", nameHi: "शाहजहांपुर", division: "Bareilly", lat: 27.8934, lng: 79.9049, enabledInFromTo: false },
  { id: "UP-SHAMLI", name: "Shamli", district: "Shamli", nameHi: "शामली", division: "Saharanpur", lat: 29.4483, lng: 77.3088, enabledInFromTo: false },
  { id: "UP-SITAPUR", name: "Sitapur", district: "Sitapur", nameHi: "सीतापुर", division: "Lucknow", lat: 27.5616, lng: 80.684, enabledInFromTo: false },
  { id: "UP-SULTANPUR", name: "Sultanpur", district: "Sultanpur", nameHi: "सुल्तानपुर", division: "Ayodhya", lat: 26.2589, lng: 82.0717, enabledInFromTo: false },
  { id: "UP-UNNAO", name: "Unnao", district: "Unnao", nameHi: "उन्नाव", division: "Lucknow", lat: 26.5436, lng: 80.4871, enabledInFromTo: false },
];

export const ENABLED_CITY_IDS = CITY_MASTER_LIST.filter((c) => c.enabledInFromTo).map((c) => c.id);

// Major UP road corridors; stops are district ids in road order
// (either direction). Operational routes live in routes.js ROUTES;
// a corridor becomes bookable only when copied there + enabled.
export const UP_CORRIDORS = [
  { id: "purvanchal-main", name: "Lucknow - Ayodhya - Azamgarh - Mau - Ghazipur - Ballia", stops: ["LKO", "UP-BARABANKI", "AYD", "UP-AMBEDKAR-NAGAR", "AZM", "MAU", "GZP", "BUI"] },
  { id: "gorakhpur-branch", name: "Lucknow - Ayodhya - Basti - Gorakhpur - Deoria - Kushinagar", stops: ["LKO", "UP-BARABANKI", "AYD", "UP-BASTI", "UP-SANT-KABIR-NAGAR", "GKP", "UP-DEORIA", "UP-KUSHINAGAR"] },
  { id: "varanasi-branch", name: "Lucknow - Ayodhya - Azamgarh - Varanasi", stops: ["LKO", "AYD", "AZM", "VNS"] },
  { id: "lucknow-kanpur-agra-delhi", name: "Lucknow - Kanpur - Etawah - Agra - Mathura - Noida - Ghaziabad", stops: ["LKO", "UP-UNNAO", "UP-KANPUR-NAGAR", "UP-KANPUR-DEHAT", "UP-AURAIYA", "UP-ETAWAH", "UP-FIROZABAD", "UP-AGRA", "UP-MATHURA", "UP-GAUTAM-BUDDHA-NAGAR", "UP-GHAZIABAD"] },
  { id: "agra-aligarh-delhi", name: "Agra - Hathras - Aligarh - Bulandshahr - Ghaziabad", stops: ["UP-AGRA", "UP-HATHRAS", "UP-ALIGARH", "UP-BULANDSHAHR", "UP-GHAZIABAD"] },
  { id: "aligarh-etah-mainpuri", name: "Aligarh - Etah - Mainpuri - Etawah", stops: ["UP-ALIGARH", "UP-ETAH", "UP-MAINPURI", "UP-ETAWAH"] },
  { id: "kasganj-etah", name: "Kasganj - Etah", stops: ["UP-KASGANJ", "UP-ETAH"] },
  { id: "meerut-saharanpur", name: "Ghaziabad - Meerut - Muzaffarnagar - Shamli - Saharanpur", stops: ["UP-GHAZIABAD", "UP-MEERUT", "UP-MUZAFFARNAGAR", "UP-SHAMLI", "UP-SAHARANPUR"] },
  { id: "bagpat-shamli", name: "Ghaziabad - Bagpat - Shamli", stops: ["UP-GHAZIABAD", "UP-BAGPAT", "UP-SHAMLI"] },
  { id: "lucknow-bareilly-moradabad-delhi", name: "Lucknow - Hardoi - Shahjahanpur - Bareilly - Rampur - Moradabad - Amroha - Hapur - Ghaziabad", stops: ["LKO", "UP-HARDOI", "UP-SHAHJAHANPUR", "UP-BAREILLY", "UP-RAMPUR", "UP-MORADABAD", "UP-AMROHA", "UP-HAPUR", "UP-GHAZIABAD"] },
  { id: "moradabad-bijnor", name: "Moradabad - Bijnor", stops: ["UP-MORADABAD", "UP-BIJNOR"] },
  { id: "moradabad-sambhal-budaun-bareilly", name: "Moradabad - Sambhal - Budaun - Bareilly", stops: ["UP-MORADABAD", "UP-SAMBHAL", "UP-BUDAUN", "UP-BAREILLY"] },
  { id: "bareilly-pilibhit", name: "Bareilly - Pilibhit", stops: ["UP-BAREILLY", "UP-PILIBHIT"] },
  { id: "lucknow-sitapur-lakhimpur", name: "Lucknow - Sitapur - Lakhimpur Kheri", stops: ["LKO", "UP-SITAPUR", "UP-LAKHIMPUR-KHERI"] },
  { id: "lucknow-prayagraj-varanasi", name: "Lucknow - Raebareli - Pratapgarh - Prayagraj - Bhadohi - Varanasi - Chandauli", stops: ["LKO", "UP-RAEBARELI", "UP-PRATAPGARH", "UP-PRAYAGRAJ", "UP-BHADOHI", "VNS", "UP-CHANDAULI"] },
  { id: "kanpur-fatehpur-prayagraj", name: "Kanpur - Fatehpur - Kaushambi - Prayagraj", stops: ["UP-KANPUR-NAGAR", "UP-FATEHPUR", "UP-KAUSHAMBI", "UP-PRAYAGRAJ"] },
  { id: "kanpur-kannauj-farrukhabad", name: "Kanpur - Kannauj - Farrukhabad - Mainpuri", stops: ["UP-KANPUR-NAGAR", "UP-KANNAUJ", "UP-FARRUKHABAD", "UP-MAINPURI"] },
  { id: "prayagraj-mirzapur-sonbhadra", name: "Prayagraj - Mirzapur - Sonbhadra", stops: ["UP-PRAYAGRAJ", "UP-MIRZAPUR", "UP-SONBHADRA"] },
  { id: "varanasi-jaunpur-azamgarh", name: "Varanasi - Jaunpur - Azamgarh", stops: ["VNS", "UP-JAUNPUR", "AZM"] },
  { id: "lucknow-sultanpur-jaunpur-varanasi", name: "Lucknow - Sultanpur - Jaunpur - Varanasi", stops: ["LKO", "UP-SULTANPUR", "UP-JAUNPUR", "VNS"] },
  { id: "raebareli-amethi-sultanpur", name: "Raebareli - Amethi - Sultanpur", stops: ["UP-RAEBARELI", "UP-AMETHI", "UP-SULTANPUR"] },
  { id: "gorakhpur-maharajganj", name: "Gorakhpur - Maharajganj", stops: ["GKP", "UP-MAHARAJGANJ"] },
  { id: "basti-siddharthnagar-maharajganj", name: "Basti - Siddharthnagar - Maharajganj", stops: ["UP-BASTI", "UP-SIDDHARTHNAGAR", "UP-MAHARAJGANJ"] },
  { id: "lucknow-gonda-bahraich", name: "Lucknow - Barabanki - Gonda - Bahraich", stops: ["LKO", "UP-BARABANKI", "UP-GONDA", "UP-BAHRAICH"] },
  { id: "gonda-balrampur-shravasti-bahraich", name: "Gonda - Balrampur - Shravasti - Bahraich", stops: ["UP-GONDA", "UP-BALRAMPUR", "UP-SHRAVASTI", "UP-BAHRAICH"] },
  { id: "bundelkhand", name: "Jhansi - Jalaun - Hamirpur - Mahoba - Banda - Chitrakoot", stops: ["UP-JHANSI", "UP-JALAUN", "UP-HAMIRPUR", "UP-MAHOBA", "UP-BANDA", "UP-CHITRAKOOT"] },
  { id: "lalitpur-jhansi", name: "Lalitpur - Jhansi", stops: ["UP-LALITPUR", "UP-JHANSI"] },
  { id: "kanpur-hamirpur", name: "Kanpur - Hamirpur", stops: ["UP-KANPUR-NAGAR", "UP-HAMIRPUR"] },
  { id: "chandauli-ghazipur", name: "Chandauli - Ghazipur", stops: ["UP-CHANDAULI", "GZP"] },
];

// Corridors (with stop index) that contain a district id.
export function corridorsForCity(cityId) {
  return UP_CORRIDORS.filter((c) => c.stops.includes(cityId)).map((c) => ({
    corridor: c,
    index: c.stops.indexOf(cityId),
  }));
}

// From/To search (14 Dec 2026, user refinement): the opened field
// shows only these popular enabled cities; typing searches ALL 75
// districts. Non-enabled districts stay visible in search results
// (marked "cars do not run from here yet") and picking one selects
// the nearest enabled city instead — they never become a bookable
// From/To until a real car runs there.
export const POPULAR_CITY_IDS = ["LKO", "AYD", "AZM", "MAU", "GZP", "VNS"];

// Partial match across all 75 districts by English name, district
// name or Hindi name. Enabled cities come first so bookable places
// stay at the top; the rest keep master-list order.
export function searchMasterList(query) {
  const raw = (query || "").trim();
  const q = raw.toLowerCase();
  if (!q) return [];
  // Old district names people still type (15 Dec 2026): Faizabad is
  // now Ayodhya district.
  const ALIASES = { faizabad: "ayodhya", "फ़ैज़ाबाद": "ayodhya", "फैजाबाद": "ayodhya" };
  const aliasTarget = ALIASES[q] || ALIASES[raw];
  const matches = CITY_MASTER_LIST.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.district.toLowerCase().includes(q) ||
      c.nameHi.includes(raw) ||
      (aliasTarget && c.district.toLowerCase() === aliasTarget),
  );
  return [
    ...matches.filter((c) => c.enabledInFromTo),
    ...matches.filter((c) => !c.enabledInFromTo),
  ];
}

// Nearest enabled city (with approx km) for a non-enabled place, so
// the passenger can book from the closest point where cars run.
// Coordinates are baked in from OpenStreetMap — no live geocoding.
export function nearestEnabledCity(place) {
  if (!place) return null;
  let best = null;
  for (const c of CITY_MASTER_LIST) {
    if (!c.enabledInFromTo) continue;
    const km = distanceKm([place.lat, place.lng], [c.lat, c.lng]);
    if (km !== null && (!best || km < best.km)) best = { city: c, km };
  }
  return best;
}


// Boarding/nearest points for the 67 non-enabled districts (14 Dec
// 2026, user: "nearest point bhi district ke 3-4 har zilla ke").
// Four standard pickup points per district headquarters town — bus
// stand, railway station, main chauraha, highway point — seeded so
// the district is data-ready the day a car starts running there.
// HONEST NOTE: these are the standard pickup categories, not
// verified famous-point names for every town; the operator confirms
// or replaces them with the real points when the district is enabled
// (same as enabled cities, where operators can write their own).
// Coordinates: bus stand / railway station from OpenStreetMap
// Nominatim where found near the town (66 of 134 lookups);
// the rest use the district-headquarters centre already in the
// master list — close enough for approximate nearest distance,
// labelled approximate in the UI. No Google API.
export const DISTRICT_POINTS = {
  "UP-AGRA": [
    { name: "Agra Bus Stand", nameHi: "आगरा बस स्टैंड", lat: 27.1589, lng: 78.0013 },
    { name: "Agra Railway Station", nameHi: "आगरा रेलवे स्टेशन", lat: 27.159, lng: 77.99 },
    { name: "Agra Main Chauraha", nameHi: "आगरा मुख्य चौराहा", lat: 27.1753, lng: 78.0098 },
    { name: "Agra Highway Point", nameHi: "आगरा हाईवे पॉइंट", lat: 27.1753, lng: 78.0098 },
  ],
  "UP-AMBEDKAR-NAGAR": [
    { name: "Akbarpur Bus Stand", nameHi: "अंबेडकर नगर बस स्टैंड", lat: 26.4201, lng: 82.5383 },
    { name: "Akbarpur Railway Station", nameHi: "अंबेडकर नगर रेलवे स्टेशन", lat: 26.4297, lng: 82.5393 },
    { name: "Akbarpur Main Chauraha", nameHi: "अंबेडकर नगर मुख्य चौराहा", lat: 26.4201, lng: 82.5383 },
    { name: "Akbarpur Highway Point", nameHi: "अंबेडकर नगर हाईवे पॉइंट", lat: 26.4201, lng: 82.5383 },
  ],
  "UP-KANPUR-DEHAT": [
    { name: "Akbarpur Bus Stand", nameHi: "कानपुर देहात बस स्टैंड", lat: 26.4399, lng: 80.0174 },
    { name: "Akbarpur Railway Station", nameHi: "कानपुर देहात रेलवे स्टेशन", lat: 26.4399, lng: 80.0174 },
    { name: "Akbarpur Main Chauraha", nameHi: "कानपुर देहात मुख्य चौराहा", lat: 26.4399, lng: 80.0174 },
    { name: "Akbarpur Highway Point", nameHi: "कानपुर देहात हाईवे पॉइंट", lat: 26.4399, lng: 80.0174 },
  ],
  "UP-ALIGARH": [
    { name: "Aligarh Bus Stand", nameHi: "अलीगढ़ बस स्टैंड", lat: 27.8815, lng: 78.069 },
    { name: "Aligarh Railway Station", nameHi: "अलीगढ़ रेलवे स्टेशन", lat: 27.8888, lng: 78.0747 },
    { name: "Aligarh Main Chauraha", nameHi: "अलीगढ़ मुख्य चौराहा", lat: 27.8815, lng: 78.069 },
    { name: "Aligarh Highway Point", nameHi: "अलीगढ़ हाईवे पॉइंट", lat: 27.8815, lng: 78.069 },
  ],
  "UP-AMROHA": [
    { name: "Amroha Bus Stand", nameHi: "अमरोहा बस स्टैंड", lat: 28.8922, lng: 78.4744 },
    { name: "Amroha Railway Station", nameHi: "अमरोहा रेलवे स्टेशन", lat: 28.8922, lng: 78.4744 },
    { name: "Amroha Main Chauraha", nameHi: "अमरोहा मुख्य चौराहा", lat: 28.8922, lng: 78.4744 },
    { name: "Amroha Highway Point", nameHi: "अमरोहा हाईवे पॉइंट", lat: 28.8922, lng: 78.4744 },
  ],
  "UP-AURAIYA": [
    { name: "Auraiya Bus Stand", nameHi: "औरैया बस स्टैंड", lat: 26.5201, lng: 79.4714 },
    { name: "Auraiya Railway Station", nameHi: "औरैया रेलवे स्टेशन", lat: 26.5201, lng: 79.4714 },
    { name: "Auraiya Main Chauraha", nameHi: "औरैया मुख्य चौराहा", lat: 26.5201, lng: 79.4714 },
    { name: "Auraiya Highway Point", nameHi: "औरैया हाईवे पॉइंट", lat: 26.5201, lng: 79.4714 },
  ],
  "UP-BAGPAT": [
    { name: "Bagpat Bus Stand", nameHi: "बागपत बस स्टैंड", lat: 29.0375, lng: 77.3063 },
    { name: "Bagpat Railway Station", nameHi: "बागपत रेलवे स्टेशन", lat: 29.0375, lng: 77.3063 },
    { name: "Bagpat Main Chauraha", nameHi: "बागपत मुख्य चौराहा", lat: 29.0375, lng: 77.3063 },
    { name: "Bagpat Highway Point", nameHi: "बागपत हाईवे पॉइंट", lat: 29.0375, lng: 77.3063 },
  ],
  "UP-BAHRAICH": [
    { name: "Bahraich Bus Stand", nameHi: "बहराइच बस स्टैंड", lat: 27.5752, lng: 81.5954 },
    { name: "Bahraich Railway Station", nameHi: "बहराइच रेलवे स्टेशन", lat: 27.5821, lng: 81.6074 },
    { name: "Bahraich Main Chauraha", nameHi: "बहराइच मुख्य चौराहा", lat: 27.5752, lng: 81.5954 },
    { name: "Bahraich Highway Point", nameHi: "बहराइच हाईवे पॉइंट", lat: 27.5752, lng: 81.5954 },
  ],
  "UP-BALRAMPUR": [
    { name: "Balrampur Bus Stand", nameHi: "बलरामपुर बस स्टैंड", lat: 27.4156, lng: 82.161 },
    { name: "Balrampur Railway Station", nameHi: "बलरामपुर रेलवे स्टेशन", lat: 27.4156, lng: 82.161 },
    { name: "Balrampur Main Chauraha", nameHi: "बलरामपुर मुख्य चौराहा", lat: 27.4156, lng: 82.161 },
    { name: "Balrampur Highway Point", nameHi: "बलरामपुर हाईवे पॉइंट", lat: 27.4156, lng: 82.161 },
  ],
  "UP-BANDA": [
    { name: "Banda Bus Stand", nameHi: "बांदा बस स्टैंड", lat: 25.4775, lng: 80.3349 },
    { name: "Banda Railway Station", nameHi: "बांदा रेलवे स्टेशन", lat: 25.4775, lng: 80.3349 },
    { name: "Banda Main Chauraha", nameHi: "बांदा मुख्य चौराहा", lat: 25.4775, lng: 80.3349 },
    { name: "Banda Highway Point", nameHi: "बांदा हाईवे पॉइंट", lat: 25.4775, lng: 80.3349 },
  ],
  "UP-BARABANKI": [
    { name: "Barabanki Bus Stand", nameHi: "बाराबंकी बस स्टैंड", lat: 26.9274, lng: 81.1948 },
    { name: "Barabanki Railway Station", nameHi: "बाराबंकी रेलवे स्टेशन", lat: 26.9341, lng: 81.1787 },
    { name: "Barabanki Main Chauraha", nameHi: "बाराबंकी मुख्य चौराहा", lat: 26.9274, lng: 81.1948 },
    { name: "Barabanki Highway Point", nameHi: "बाराबंकी हाईवे पॉइंट", lat: 26.9274, lng: 81.1948 },
  ],
  "UP-BAREILLY": [
    { name: "Bareilly Bus Stand", nameHi: "बरेली बस स्टैंड", lat: 28.4582, lng: 79.4047 },
    { name: "Bareilly Railway Station", nameHi: "बरेली रेलवे स्टेशन", lat: 28.3381, lng: 79.4103 },
    { name: "Bareilly Main Chauraha", nameHi: "बरेली मुख्य चौराहा", lat: 28.4582, lng: 79.4047 },
    { name: "Bareilly Highway Point", nameHi: "बरेली हाईवे पॉइंट", lat: 28.4582, lng: 79.4047 },
  ],
  "UP-BASTI": [
    { name: "Basti Bus Stand", nameHi: "बस्ती बस स्टैंड", lat: 26.8154, lng: 82.7699 },
    { name: "Basti Railway Station", nameHi: "बस्ती रेलवे स्टेशन", lat: 26.8154, lng: 82.7699 },
    { name: "Basti Main Chauraha", nameHi: "बस्ती मुख्य चौराहा", lat: 26.8154, lng: 82.7699 },
    { name: "Basti Highway Point", nameHi: "बस्ती हाईवे पॉइंट", lat: 26.8154, lng: 82.7699 },
  ],
  "UP-BHADOHI": [
    { name: "Bhadohi Bus Stand", nameHi: "भदोही बस स्टैंड", lat: 25.3941, lng: 82.5701 },
    { name: "Bhadohi Railway Station", nameHi: "भदोही रेलवे स्टेशन", lat: 25.395, lng: 82.5587 },
    { name: "Bhadohi Main Chauraha", nameHi: "भदोही मुख्य चौराहा", lat: 25.3941, lng: 82.5701 },
    { name: "Bhadohi Highway Point", nameHi: "भदोही हाईवे पॉइंट", lat: 25.3941, lng: 82.5701 },
  ],
  "UP-SHRAVASTI": [
    { name: "Bhinga Bus Stand", nameHi: "श्रावस्ती बस स्टैंड", lat: 27.6634, lng: 81.8844 },
    { name: "Bhinga Railway Station", nameHi: "श्रावस्ती रेलवे स्टेशन", lat: 27.6634, lng: 81.8844 },
    { name: "Bhinga Main Chauraha", nameHi: "श्रावस्ती मुख्य चौराहा", lat: 27.6634, lng: 81.8844 },
    { name: "Bhinga Highway Point", nameHi: "श्रावस्ती हाईवे पॉइंट", lat: 27.6634, lng: 81.8844 },
  ],
  "UP-BIJNOR": [
    { name: "Bijnor Bus Stand", nameHi: "बिजनौर बस स्टैंड", lat: 29.3695, lng: 78.1371 },
    { name: "Bijnor Railway Station", nameHi: "बिजनौर रेलवे स्टेशन", lat: 29.3857, lng: 78.1468 },
    { name: "Bijnor Main Chauraha", nameHi: "बिजनौर मुख्य चौराहा", lat: 29.3695, lng: 78.1371 },
    { name: "Bijnor Highway Point", nameHi: "बिजनौर हाईवे पॉइंट", lat: 29.3695, lng: 78.1371 },
  ],
  "UP-BUDAUN": [
    { name: "Budaun Bus Stand", nameHi: "बदायूं बस स्टैंड", lat: 28.0367, lng: 79.1234 },
    { name: "Budaun Railway Station", nameHi: "बदायूं रेलवे स्टेशन", lat: 28.0286, lng: 79.137 },
    { name: "Budaun Main Chauraha", nameHi: "बदायूं मुख्य चौराहा", lat: 28.0367, lng: 79.1234 },
    { name: "Budaun Highway Point", nameHi: "बदायूं हाईवे पॉइंट", lat: 28.0367, lng: 79.1234 },
  ],
  "UP-BULANDSHAHR": [
    { name: "Bulandshahr Bus Stand", nameHi: "बुलंदशहर बस स्टैंड", lat: 28.4057, lng: 77.8543 },
    { name: "Bulandshahr Railway Station", nameHi: "बुलंदशहर रेलवे स्टेशन", lat: 28.3931, lng: 77.848 },
    { name: "Bulandshahr Main Chauraha", nameHi: "बुलंदशहर मुख्य चौराहा", lat: 28.4057, lng: 77.8543 },
    { name: "Bulandshahr Highway Point", nameHi: "बुलंदशहर हाईवे पॉइंट", lat: 28.4057, lng: 77.8543 },
  ],
  "UP-CHANDAULI": [
    { name: "Chandauli Bus Stand", nameHi: "चंदौली बस स्टैंड", lat: 25.2657, lng: 83.4065 },
    { name: "Chandauli Railway Station", nameHi: "चंदौली रेलवे स्टेशन", lat: 25.261, lng: 83.2677 },
    { name: "Chandauli Main Chauraha", nameHi: "चंदौली मुख्य चौराहा", lat: 25.2657, lng: 83.4065 },
    { name: "Chandauli Highway Point", nameHi: "चंदौली हाईवे पॉइंट", lat: 25.2657, lng: 83.4065 },
  ],
  "UP-CHITRAKOOT": [
    { name: "Chitrakoot Bus Stand", nameHi: "चित्रकूट बस स्टैंड", lat: 25.2136, lng: 80.8796 },
    { name: "Chitrakoot Railway Station", nameHi: "चित्रकूट रेलवे स्टेशन", lat: 25.2158, lng: 80.9164 },
    { name: "Chitrakoot Main Chauraha", nameHi: "चित्रकूट मुख्य चौराहा", lat: 25.2158, lng: 80.9164 },
    { name: "Chitrakoot Highway Point", nameHi: "चित्रकूट हाईवे पॉइंट", lat: 25.2158, lng: 80.9164 },
  ],
  "UP-DEORIA": [
    { name: "Deoria Bus Stand", nameHi: "देवरिया बस स्टैंड", lat: 26.6667, lng: 83.75 },
    { name: "Deoria Railway Station", nameHi: "देवरिया रेलवे स्टेशन", lat: 26.508, lng: 83.782 },
    { name: "Deoria Main Chauraha", nameHi: "देवरिया मुख्य चौराहा", lat: 26.6667, lng: 83.75 },
    { name: "Deoria Highway Point", nameHi: "देवरिया हाईवे पॉइंट", lat: 26.6667, lng: 83.75 },
  ],
  "UP-ETAH": [
    { name: "Etah Bus Stand", nameHi: "एटा बस स्टैंड", lat: 27.5722, lng: 78.654 },
    { name: "Etah Railway Station", nameHi: "एटा रेलवे स्टेशन", lat: 27.5722, lng: 78.654 },
    { name: "Etah Main Chauraha", nameHi: "एटा मुख्य चौराहा", lat: 27.5722, lng: 78.654 },
    { name: "Etah Highway Point", nameHi: "एटा हाईवे पॉइंट", lat: 27.5722, lng: 78.654 },
  ],
  "UP-ETAWAH": [
    { name: "Etawah Bus Stand", nameHi: "इटावा बस स्टैंड", lat: 26.8195, lng: 79.0601 },
    { name: "Etawah Railway Station", nameHi: "इटावा रेलवे स्टेशन", lat: 26.7869, lng: 79.0209 },
    { name: "Etawah Main Chauraha", nameHi: "इटावा मुख्य चौराहा", lat: 26.8195, lng: 79.0601 },
    { name: "Etawah Highway Point", nameHi: "इटावा हाईवे पॉइंट", lat: 26.8195, lng: 79.0601 },
  ],
  "UP-FARRUKHABAD": [
    { name: "Farrukhabad Bus Stand", nameHi: "फर्रुखाबाद बस स्टैंड", lat: 27.3895, lng: 79.5791 },
    { name: "Farrukhabad Railway Station", nameHi: "फर्रुखाबाद रेलवे स्टेशन", lat: 27.3825, lng: 79.5716 },
    { name: "Farrukhabad Main Chauraha", nameHi: "फर्रुखाबाद मुख्य चौराहा", lat: 27.3895, lng: 79.5791 },
    { name: "Farrukhabad Highway Point", nameHi: "फर्रुखाबाद हाईवे पॉइंट", lat: 27.3895, lng: 79.5791 },
  ],
  "UP-FATEHPUR": [
    { name: "Fatehpur Bus Stand", nameHi: "फतेहपुर बस स्टैंड", lat: 25.9168, lng: 80.8017 },
    { name: "Fatehpur Railway Station", nameHi: "फतेहपुर रेलवे स्टेशन", lat: 25.9168, lng: 80.8017 },
    { name: "Fatehpur Main Chauraha", nameHi: "फतेहपुर मुख्य चौराहा", lat: 25.9168, lng: 80.8017 },
    { name: "Fatehpur Highway Point", nameHi: "फतेहपुर हाईवे पॉइंट", lat: 25.9168, lng: 80.8017 },
  ],
  "UP-FIROZABAD": [
    { name: "Firozabad Bus Stand", nameHi: "फिरोजाबाद बस स्टैंड", lat: 27.1528, lng: 78.3991 },
    { name: "Firozabad Railway Station", nameHi: "फिरोजाबाद रेलवे स्टेशन", lat: 27.1479, lng: 78.3864 },
    { name: "Firozabad Main Chauraha", nameHi: "फिरोजाबाद मुख्य चौराहा", lat: 27.1528, lng: 78.3991 },
    { name: "Firozabad Highway Point", nameHi: "फिरोजाबाद हाईवे पॉइंट", lat: 27.1528, lng: 78.3991 },
  ],
  "UP-AMETHI": [
    { name: "Gauriganj Bus Stand", nameHi: "अमेठी बस स्टैंड", lat: 26.2658, lng: 81.6992 },
    { name: "Gauriganj Railway Station", nameHi: "अमेठी रेलवे स्टेशन", lat: 26.2039, lng: 81.6863 },
    { name: "Gauriganj Main Chauraha", nameHi: "अमेठी मुख्य चौराहा", lat: 26.2658, lng: 81.6992 },
    { name: "Gauriganj Highway Point", nameHi: "अमेठी हाईवे पॉइंट", lat: 26.2658, lng: 81.6992 },
  ],
  "UP-GHAZIABAD": [
    { name: "Ghaziabad Bus Stand", nameHi: "गाजियाबाद बस स्टैंड", lat: 28.6692, lng: 77.4158 },
    { name: "Ghaziabad Railway Station", nameHi: "गाजियाबाद रेलवे स्टेशन", lat: 28.6726, lng: 77.4137 },
    { name: "Ghaziabad Main Chauraha", nameHi: "गाजियाबाद मुख्य चौराहा", lat: 28.6712, lng: 77.412 },
    { name: "Ghaziabad Highway Point", nameHi: "गाजियाबाद हाईवे पॉइंट", lat: 28.6712, lng: 77.412 },
  ],
  "UP-GONDA": [
    { name: "Gonda Bus Stand", nameHi: "गोंडा बस स्टैंड", lat: 27.1335, lng: 81.962 },
    { name: "Gonda Railway Station", nameHi: "गोंडा रेलवे स्टेशन", lat: 27.1546, lng: 81.9774 },
    { name: "Gonda Main Chauraha", nameHi: "गोंडा मुख्य चौराहा", lat: 27.1335, lng: 81.962 },
    { name: "Gonda Highway Point", nameHi: "गोंडा हाईवे पॉइंट", lat: 27.1335, lng: 81.962 },
  ],
  "UP-HAMIRPUR": [
    { name: "Hamirpur Bus Stand", nameHi: "हमीरपुर बस स्टैंड", lat: 25.9382, lng: 80.0303 },
    { name: "Hamirpur Railway Station", nameHi: "हमीरपुर रेलवे स्टेशन", lat: 26.0162, lng: 80.1903 },
    { name: "Hamirpur Main Chauraha", nameHi: "हमीरपुर मुख्य चौराहा", lat: 25.9382, lng: 80.0303 },
    { name: "Hamirpur Highway Point", nameHi: "हमीरपुर हाईवे पॉइंट", lat: 25.9382, lng: 80.0303 },
  ],
  "UP-HAPUR": [
    { name: "Hapur Bus Stand", nameHi: "हापुड़ बस स्टैंड", lat: 28.7395, lng: 77.8352 },
    { name: "Hapur Railway Station", nameHi: "हापुड़ रेलवे स्टेशन", lat: 28.7395, lng: 77.779 },
    { name: "Hapur Main Chauraha", nameHi: "हापुड़ मुख्य चौराहा", lat: 28.7395, lng: 77.8352 },
    { name: "Hapur Highway Point", nameHi: "हापुड़ हाईवे पॉइंट", lat: 28.7395, lng: 77.8352 },
  ],
  "UP-HARDOI": [
    { name: "Hardoi Bus Stand", nameHi: "हरदोई बस स्टैंड", lat: 27.3966, lng: 80.1253 },
    { name: "Hardoi Railway Station", nameHi: "हरदोई रेलवे स्टेशन", lat: 27.4001, lng: 80.1475 },
    { name: "Hardoi Main Chauraha", nameHi: "हरदोई मुख्य चौराहा", lat: 27.3966, lng: 80.1253 },
    { name: "Hardoi Highway Point", nameHi: "हरदोई हाईवे पॉइंट", lat: 27.3966, lng: 80.1253 },
  ],
  "UP-HATHRAS": [
    { name: "Hathras Bus Stand", nameHi: "हाथरस बस स्टैंड", lat: 27.5976, lng: 78.0545 },
    { name: "Hathras Railway Station", nameHi: "हाथरस रेलवे स्टेशन", lat: 27.6246, lng: 78.1373 },
    { name: "Hathras Main Chauraha", nameHi: "हाथरस मुख्य चौराहा", lat: 27.5976, lng: 78.0545 },
    { name: "Hathras Highway Point", nameHi: "हाथरस हाईवे पॉइंट", lat: 27.5976, lng: 78.0545 },
  ],
  "UP-JAUNPUR": [
    { name: "Jaunpur Bus Stand", nameHi: "जौनपुर बस स्टैंड", lat: 25.7472, lng: 82.689 },
    { name: "Jaunpur Railway Station", nameHi: "जौनपुर रेलवे स्टेशन", lat: 25.7613, lng: 82.6994 },
    { name: "Jaunpur Main Chauraha", nameHi: "जौनपुर मुख्य चौराहा", lat: 25.7472, lng: 82.689 },
    { name: "Jaunpur Highway Point", nameHi: "जौनपुर हाईवे पॉइंट", lat: 25.7472, lng: 82.689 },
  ],
  "UP-JHANSI": [
    { name: "Jhansi Bus Stand", nameHi: "झांसी बस स्टैंड", lat: 25.4459, lng: 78.5896 },
    { name: "Jhansi Railway Station", nameHi: "झांसी रेलवे स्टेशन", lat: 25.444, lng: 78.5534 },
    { name: "Jhansi Main Chauraha", nameHi: "झांसी मुख्य चौराहा", lat: 25.4502, lng: 78.58 },
    { name: "Jhansi Highway Point", nameHi: "झांसी हाईवे पॉइंट", lat: 25.4502, lng: 78.58 },
  ],
  "UP-KANNAUJ": [
    { name: "Kannauj Bus Stand", nameHi: "कन्नौज बस स्टैंड", lat: 27.0281, lng: 79.9249 },
    { name: "Kannauj Railway Station", nameHi: "कन्नौज रेलवे स्टेशन", lat: 27.0281, lng: 79.9249 },
    { name: "Kannauj Main Chauraha", nameHi: "कन्नौज मुख्य चौराहा", lat: 27.0281, lng: 79.9249 },
    { name: "Kannauj Highway Point", nameHi: "कन्नौज हाईवे पॉइंट", lat: 27.0281, lng: 79.9249 },
  ],
  "UP-KANPUR-NAGAR": [
    { name: "Kanpur Bus Stand", nameHi: "कानपुर नगर बस स्टैंड", lat: 26.4609, lng: 80.3218 },
    { name: "Kanpur Railway Station", nameHi: "कानपुर नगर रेलवे स्टेशन", lat: 26.4539, lng: 80.3512 },
    { name: "Kanpur Main Chauraha", nameHi: "कानपुर नगर मुख्य चौराहा", lat: 26.4609, lng: 80.3218 },
    { name: "Kanpur Highway Point", nameHi: "कानपुर नगर हाईवे पॉइंट", lat: 26.4609, lng: 80.3218 },
  ],
  "UP-KASGANJ": [
    { name: "Kasganj Bus Stand", nameHi: "कासगंज बस स्टैंड", lat: 27.8842, lng: 78.6339 },
    { name: "Kasganj Railway Station", nameHi: "कासगंज रेलवे स्टेशन", lat: 27.802, lng: 78.6461 },
    { name: "Kasganj Main Chauraha", nameHi: "कासगंज मुख्य चौराहा", lat: 27.8842, lng: 78.6339 },
    { name: "Kasganj Highway Point", nameHi: "कासगंज हाईवे पॉइंट", lat: 27.8842, lng: 78.6339 },
  ],
  "UP-SANT-KABIR-NAGAR": [
    { name: "Khalilabad Bus Stand", nameHi: "संत कबीर नगर बस स्टैंड", lat: 26.7751, lng: 83.0542 },
    { name: "Khalilabad Railway Station", nameHi: "संत कबीर नगर रेलवे स्टेशन", lat: 26.7751, lng: 83.0542 },
    { name: "Khalilabad Main Chauraha", nameHi: "संत कबीर नगर मुख्य चौराहा", lat: 26.7751, lng: 83.0542 },
    { name: "Khalilabad Highway Point", nameHi: "संत कबीर नगर हाईवे पॉइंट", lat: 26.7751, lng: 83.0542 },
  ],
  "UP-LAKHIMPUR-KHERI": [
    { name: "Lakhimpur Bus Stand", nameHi: "लखीमपुर खीरी बस स्टैंड", lat: 27.9851, lng: 80.7538 },
    { name: "Lakhimpur Railway Station", nameHi: "लखीमपुर खीरी रेलवे स्टेशन", lat: 27.9471, lng: 80.7773 },
    { name: "Lakhimpur Main Chauraha", nameHi: "लखीमपुर खीरी मुख्य चौराहा", lat: 27.9851, lng: 80.7538 },
    { name: "Lakhimpur Highway Point", nameHi: "लखीमपुर खीरी हाईवे पॉइंट", lat: 27.9851, lng: 80.7538 },
  ],
  "UP-LALITPUR": [
    { name: "Lalitpur Bus Stand", nameHi: "ललितपुर बस स्टैंड", lat: 24.6976, lng: 78.4151 },
    { name: "Lalitpur Railway Station", nameHi: "ललितपुर रेलवे स्टेशन", lat: 24.6879, lng: 78.3957 },
    { name: "Lalitpur Main Chauraha", nameHi: "ललितपुर मुख्य चौराहा", lat: 24.6936, lng: 78.4179 },
    { name: "Lalitpur Highway Point", nameHi: "ललितपुर हाईवे पॉइंट", lat: 24.6936, lng: 78.4179 },
  ],
  "UP-MAHARAJGANJ": [
    { name: "Maharajganj Bus Stand", nameHi: "महाराजगंज बस स्टैंड", lat: 27.1445, lng: 83.5623 },
    { name: "Maharajganj Railway Station", nameHi: "महाराजगंज रेलवे स्टेशन", lat: 27.1445, lng: 83.5623 },
    { name: "Maharajganj Main Chauraha", nameHi: "महाराजगंज मुख्य चौराहा", lat: 27.1445, lng: 83.5623 },
    { name: "Maharajganj Highway Point", nameHi: "महाराजगंज हाईवे पॉइंट", lat: 27.1445, lng: 83.5623 },
  ],
  "UP-MAHOBA": [
    { name: "Mahoba Bus Stand", nameHi: "महोबा बस स्टैंड", lat: 25.2887, lng: 79.8792 },
    { name: "Mahoba Railway Station", nameHi: "महोबा रेलवे स्टेशन", lat: 25.3064, lng: 79.8503 },
    { name: "Mahoba Main Chauraha", nameHi: "महोबा मुख्य चौराहा", lat: 25.2887, lng: 79.8792 },
    { name: "Mahoba Highway Point", nameHi: "महोबा हाईवे पॉइंट", lat: 25.2887, lng: 79.8792 },
  ],
  "UP-MAINPURI": [
    { name: "Mainpuri Bus Stand", nameHi: "मैनपुरी बस स्टैंड", lat: 27.2271, lng: 79.0272 },
    { name: "Mainpuri Railway Station", nameHi: "मैनपुरी रेलवे स्टेशन", lat: 27.2167, lng: 79.0337 },
    { name: "Mainpuri Main Chauraha", nameHi: "मैनपुरी मुख्य चौराहा", lat: 27.2271, lng: 79.0272 },
    { name: "Mainpuri Highway Point", nameHi: "मैनपुरी हाईवे पॉइंट", lat: 27.2271, lng: 79.0272 },
  ],
  "UP-KAUSHAMBI": [
    { name: "Manjhanpur Bus Stand", nameHi: "कौशांबी बस स्टैंड", lat: 25.3998, lng: 81.3319 },
    { name: "Manjhanpur Railway Station", nameHi: "कौशांबी रेलवे स्टेशन", lat: 25.3998, lng: 81.3319 },
    { name: "Manjhanpur Main Chauraha", nameHi: "कौशांबी मुख्य चौराहा", lat: 25.3998, lng: 81.3319 },
    { name: "Manjhanpur Highway Point", nameHi: "कौशांबी हाईवे पॉइंट", lat: 25.3998, lng: 81.3319 },
  ],
  "UP-MATHURA": [
    { name: "Mathura Bus Stand", nameHi: "मथुरा बस स्टैंड", lat: 27.4956, lng: 77.6856 },
    { name: "Mathura Railway Station", nameHi: "मथुरा रेलवे स्टेशन", lat: 27.4801, lng: 77.6738 },
    { name: "Mathura Main Chauraha", nameHi: "मथुरा मुख्य चौराहा", lat: 27.4956, lng: 77.6856 },
    { name: "Mathura Highway Point", nameHi: "मथुरा हाईवे पॉइंट", lat: 27.4956, lng: 77.6856 },
  ],
  "UP-MEERUT": [
    { name: "Meerut Bus Stand", nameHi: "मेरठ बस स्टैंड", lat: 28.9963, lng: 77.7062 },
    { name: "Meerut Railway Station", nameHi: "मेरठ रेलवे स्टेशन", lat: 29.0163, lng: 77.6871 },
    { name: "Meerut Main Chauraha", nameHi: "मेरठ मुख्य चौराहा", lat: 28.9963, lng: 77.7062 },
    { name: "Meerut Highway Point", nameHi: "मेरठ हाईवे पॉइंट", lat: 28.9963, lng: 77.7062 },
  ],
  "UP-MIRZAPUR": [
    { name: "Mirzapur Bus Stand", nameHi: "मिर्जापुर बस स्टैंड", lat: 25.1359, lng: 82.5732 },
    { name: "Mirzapur Railway Station", nameHi: "मिर्जापुर रेलवे स्टेशन", lat: 25.135, lng: 82.5684 },
    { name: "Mirzapur Main Chauraha", nameHi: "मिर्जापुर मुख्य चौराहा", lat: 25.1016, lng: 82.6258 },
    { name: "Mirzapur Highway Point", nameHi: "मिर्जापुर हाईवे पॉइंट", lat: 25.1016, lng: 82.6258 },
  ],
  "UP-MORADABAD": [
    { name: "Moradabad Bus Stand", nameHi: "मुरादाबाद बस स्टैंड", lat: 28.8335, lng: 78.7733 },
    { name: "Moradabad Railway Station", nameHi: "मुरादाबाद रेलवे स्टेशन", lat: 28.8314, lng: 78.7654 },
    { name: "Moradabad Main Chauraha", nameHi: "मुरादाबाद मुख्य चौराहा", lat: 28.8335, lng: 78.7733 },
    { name: "Moradabad Highway Point", nameHi: "मुरादाबाद हाईवे पॉइंट", lat: 28.8335, lng: 78.7733 },
  ],
  "UP-MUZAFFARNAGAR": [
    { name: "Muzaffarnagar Bus Stand", nameHi: "मुजफ्फरनगर बस स्टैंड", lat: 29.4662, lng: 77.6962 },
    { name: "Muzaffarnagar Railway Station", nameHi: "मुजफ्फरनगर रेलवे स्टेशन", lat: 29.47, lng: 77.7082 },
    { name: "Muzaffarnagar Main Chauraha", nameHi: "मुजफ्फरनगर मुख्य चौराहा", lat: 29.4662, lng: 77.6962 },
    { name: "Muzaffarnagar Highway Point", nameHi: "मुजफ्फरनगर हाईवे पॉइंट", lat: 29.4662, lng: 77.6962 },
  ],
  "UP-SIDDHARTHNAGAR": [
    { name: "Naugarh Bus Stand", nameHi: "सिद्धार्थनगर बस स्टैंड", lat: 27.2748, lng: 83.0885 },
    { name: "Naugarh Railway Station", nameHi: "सिद्धार्थनगर रेलवे स्टेशन", lat: 27.2748, lng: 83.0885 },
    { name: "Naugarh Main Chauraha", nameHi: "सिद्धार्थनगर मुख्य चौराहा", lat: 27.2748, lng: 83.0885 },
    { name: "Naugarh Highway Point", nameHi: "सिद्धार्थनगर हाईवे पॉइंट", lat: 27.2748, lng: 83.0885 },
  ],
  "UP-GAUTAM-BUDDHA-NAGAR": [
    { name: "Noida Bus Stand", nameHi: "गौतम बुद्ध नगर बस स्टैंड", lat: 28.5706, lng: 77.3272 },
    { name: "Noida Railway Station", nameHi: "गौतम बुद्ध नगर रेलवे स्टेशन", lat: 28.6283, lng: 77.375 },
    { name: "Noida Main Chauraha", nameHi: "गौतम बुद्ध नगर मुख्य चौराहा", lat: 28.5706, lng: 77.3272 },
    { name: "Noida Highway Point", nameHi: "गौतम बुद्ध नगर हाईवे पॉइंट", lat: 28.5706, lng: 77.3272 },
  ],
  "UP-JALAUN": [
    { name: "Orai Bus Stand", nameHi: "जालौन बस स्टैंड", lat: 25.936, lng: 79.4243 },
    { name: "Orai Railway Station", nameHi: "जालौन रेलवे स्टेशन", lat: 25.9828, lng: 79.4598 },
    { name: "Orai Main Chauraha", nameHi: "जालौन मुख्य चौराहा", lat: 25.936, lng: 79.4243 },
    { name: "Orai Highway Point", nameHi: "जालौन हाईवे पॉइंट", lat: 25.936, lng: 79.4243 },
  ],
  "UP-KUSHINAGAR": [
    { name: "Padrauna Bus Stand", nameHi: "कुशीनगर बस स्टैंड", lat: 26.8976, lng: 83.9827 },
    { name: "Padrauna Railway Station", nameHi: "कुशीनगर रेलवे स्टेशन", lat: 26.8976, lng: 83.9827 },
    { name: "Padrauna Main Chauraha", nameHi: "कुशीनगर मुख्य चौराहा", lat: 26.8976, lng: 83.9827 },
    { name: "Padrauna Highway Point", nameHi: "कुशीनगर हाईवे पॉइंट", lat: 26.8976, lng: 83.9827 },
  ],
  "UP-PILIBHIT": [
    { name: "Pilibhit Bus Stand", nameHi: "पीलीभीत बस स्टैंड", lat: 28.6295, lng: 79.8054 },
    { name: "Pilibhit Railway Station", nameHi: "पीलीभीत रेलवे स्टेशन", lat: 28.6157, lng: 79.8124 },
    { name: "Pilibhit Main Chauraha", nameHi: "पीलीभीत मुख्य चौराहा", lat: 28.6295, lng: 79.8054 },
    { name: "Pilibhit Highway Point", nameHi: "पीलीभीत हाईवे पॉइंट", lat: 28.6295, lng: 79.8054 },
  ],
  "UP-PRATAPGARH": [
    { name: "Pratapgarh Bus Stand", nameHi: "प्रतापगढ़ बस स्टैंड", lat: 25.8974, lng: 81.9374 },
    { name: "Pratapgarh Railway Station", nameHi: "प्रतापगढ़ रेलवे स्टेशन", lat: 25.9116, lng: 82.0008 },
    { name: "Pratapgarh Main Chauraha", nameHi: "प्रतापगढ़ मुख्य चौराहा", lat: 25.8974, lng: 81.9374 },
    { name: "Pratapgarh Highway Point", nameHi: "प्रतापगढ़ हाईवे पॉइंट", lat: 25.8974, lng: 81.9374 },
  ],
  "UP-PRAYAGRAJ": [
    { name: "Prayagraj Bus Stand", nameHi: "प्रयागराज बस स्टैंड", lat: 25.4381, lng: 81.8338 },
    { name: "Prayagraj Railway Station", nameHi: "प्रयागराज रेलवे स्टेशन", lat: 25.4454, lng: 81.826 },
    { name: "Prayagraj Main Chauraha", nameHi: "प्रयागराज मुख्य चौराहा", lat: 25.4381, lng: 81.8338 },
    { name: "Prayagraj Highway Point", nameHi: "प्रयागराज हाईवे पॉइंट", lat: 25.4381, lng: 81.8338 },
  ],
  "UP-RAEBARELI": [
    { name: "Raebareli Bus Stand", nameHi: "रायबरेली बस स्टैंड", lat: 26.226, lng: 81.2343 },
    { name: "Raebareli Railway Station", nameHi: "रायबरेली रेलवे स्टेशन", lat: 26.2535, lng: 81.1754 },
    { name: "Raebareli Main Chauraha", nameHi: "रायबरेली मुख्य चौराहा", lat: 26.2535, lng: 81.1754 },
    { name: "Raebareli Highway Point", nameHi: "रायबरेली हाईवे पॉइंट", lat: 26.2535, lng: 81.1754 },
  ],
  "UP-RAMPUR": [
    { name: "Rampur Bus Stand", nameHi: "रामपुर बस स्टैंड", lat: 28.8014, lng: 79.0284 },
    { name: "Rampur Railway Station", nameHi: "रामपुर रेलवे स्टेशन", lat: 28.7785, lng: 79.0232 },
    { name: "Rampur Main Chauraha", nameHi: "रामपुर मुख्य चौराहा", lat: 28.8014, lng: 79.0284 },
    { name: "Rampur Highway Point", nameHi: "रामपुर हाईवे पॉइंट", lat: 28.8014, lng: 79.0284 },
  ],
  "UP-SONBHADRA": [
    { name: "Robertsganj Bus Stand", nameHi: "सोनभद्र बस स्टैंड", lat: 24.6266, lng: 83.2403 },
    { name: "Robertsganj Railway Station", nameHi: "सोनभद्र रेलवे स्टेशन", lat: 24.6832, lng: 83.0781 },
    { name: "Robertsganj Main Chauraha", nameHi: "सोनभद्र मुख्य चौराहा", lat: 24.6266, lng: 83.2403 },
    { name: "Robertsganj Highway Point", nameHi: "सोनभद्र हाईवे पॉइंट", lat: 24.6266, lng: 83.2403 },
  ],
  "UP-SAHARANPUR": [
    { name: "Saharanpur Bus Stand", nameHi: "सहारनपुर बस स्टैंड", lat: 29.9637, lng: 77.5427 },
    { name: "Saharanpur Railway Station", nameHi: "सहारनपुर रेलवे स्टेशन", lat: 29.9615, lng: 77.5412 },
    { name: "Saharanpur Main Chauraha", nameHi: "सहारनपुर मुख्य चौराहा", lat: 29.9637, lng: 77.5427 },
    { name: "Saharanpur Highway Point", nameHi: "सहारनपुर हाईवे पॉइंट", lat: 29.9637, lng: 77.5427 },
  ],
  "UP-SAMBHAL": [
    { name: "Sambhal Bus Stand", nameHi: "संभल बस स्टैंड", lat: 28.5852, lng: 78.5709 },
    { name: "Sambhal Railway Station", nameHi: "संभल रेलवे स्टेशन", lat: 28.5972, lng: 78.5685 },
    { name: "Sambhal Main Chauraha", nameHi: "संभल मुख्य चौराहा", lat: 28.5852, lng: 78.5709 },
    { name: "Sambhal Highway Point", nameHi: "संभल हाईवे पॉइंट", lat: 28.5852, lng: 78.5709 },
  ],
  "UP-SHAHJAHANPUR": [
    { name: "Shahjahanpur Bus Stand", nameHi: "शाहजहांपुर बस स्टैंड", lat: 27.8934, lng: 79.9049 },
    { name: "Shahjahanpur Railway Station", nameHi: "शाहजहांपुर रेलवे स्टेशन", lat: 27.8934, lng: 79.9049 },
    { name: "Shahjahanpur Main Chauraha", nameHi: "शाहजहांपुर मुख्य चौराहा", lat: 27.8934, lng: 79.9049 },
    { name: "Shahjahanpur Highway Point", nameHi: "शाहजहांपुर हाईवे पॉइंट", lat: 27.8934, lng: 79.9049 },
  ],
  "UP-SHAMLI": [
    { name: "Shamli Bus Stand", nameHi: "शामली बस स्टैंड", lat: 29.4483, lng: 77.3088 },
    { name: "Shamli Railway Station", nameHi: "शामली रेलवे स्टेशन", lat: 29.4449, lng: 77.3167 },
    { name: "Shamli Main Chauraha", nameHi: "शामली मुख्य चौराहा", lat: 29.4483, lng: 77.3088 },
    { name: "Shamli Highway Point", nameHi: "शामली हाईवे पॉइंट", lat: 29.4483, lng: 77.3088 },
  ],
  "UP-SITAPUR": [
    { name: "Sitapur Bus Stand", nameHi: "सीतापुर बस स्टैंड", lat: 27.5616, lng: 80.684 },
    { name: "Sitapur Railway Station", nameHi: "सीतापुर रेलवे स्टेशन", lat: 27.5574, lng: 80.6994 },
    { name: "Sitapur Main Chauraha", nameHi: "सीतापुर मुख्य चौराहा", lat: 27.5616, lng: 80.684 },
    { name: "Sitapur Highway Point", nameHi: "सीतापुर हाईवे पॉइंट", lat: 27.5616, lng: 80.684 },
  ],
  "UP-SULTANPUR": [
    { name: "Sultanpur Bus Stand", nameHi: "सुल्तानपुर बस स्टैंड", lat: 26.2589, lng: 82.0717 },
    { name: "Sultanpur Railway Station", nameHi: "सुल्तानपुर रेलवे स्टेशन", lat: 26.2652, lng: 82.067 },
    { name: "Sultanpur Main Chauraha", nameHi: "सुल्तानपुर मुख्य चौराहा", lat: 26.2589, lng: 82.0717 },
    { name: "Sultanpur Highway Point", nameHi: "सुल्तानपुर हाईवे पॉइंट", lat: 26.2589, lng: 82.0717 },
  ],
  "UP-UNNAO": [
    { name: "Unnao Bus Stand", nameHi: "उन्नाव बस स्टैंड", lat: 26.5436, lng: 80.4871 },
    { name: "Unnao Railway Station", nameHi: "उन्नाव रेलवे स्टेशन", lat: 26.5492, lng: 80.4874 },
    { name: "Unnao Main Chauraha", nameHi: "उन्नाव मुख्य चौराहा", lat: 26.5436, lng: 80.4871 },
    { name: "Unnao Highway Point", nameHi: "उन्नाव हाईवे पॉइंट", lat: 26.5436, lng: 80.4871 },
  ],
};

export function districtPointsFor(cityId) {
  return DISTRICT_POINTS[cityId] || [];
}

// Nearest ENABLED boarding point (with its city and approx km) for a
// non-enabled place — suggestions resolve to a real pickup point,
// not just a city name.
export function nearestEnabledPoint(place) {
  if (!place) return null;
  let best = null;
  for (const c of CITY_MASTER_LIST) {
    if (!c.enabledInFromTo) continue;
    for (const point of boardingPointsFor(c.id)) {
      const coord = BOARDING_POINT_COORDS[c.id]?.[point] || [c.lat, c.lng];
      const km = distanceKm([place.lat, place.lng], coord);
      if (km !== null && (!best || km < best.km)) best = { city: c, point, km };
    }
  }
  return best;
}
