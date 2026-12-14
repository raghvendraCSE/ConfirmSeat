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
