// ConfirmSeats — UP 75-district master list + road corridors (14 Dec 2026).
// DATA ONLY: enabledInFromTo stays true ONLY for the current 8 cities
// (LKO, AYD, AZM, MAU, GZP, BUI, GKP, VNS). Every other district is
// arranged in at least one corridor below, in true road order, but
// stays DISABLED in From/To until a real car runs that route and
// the route is added to ROUTES in routes.js. Source: district list
// cross-checked with iaseth/data-for-india (GitHub) + UP 75
// districts / 18 divisions; corridor order follows the major
// highways/expressways between district headquarters.

export const CITY_MASTER_LIST = [
  { id: "AYD", name: "Ayodhya", district: "Ayodhya", nameHi: "अयोध्या", division: "Ayodhya", enabledInFromTo: true },
  { id: "AZM", name: "Azamgarh", district: "Azamgarh", nameHi: "आजमगढ़", division: "Azamgarh", enabledInFromTo: true },
  { id: "BUI", name: "Ballia", district: "Ballia", nameHi: "बलिया", division: "Azamgarh", enabledInFromTo: true },
  { id: "GZP", name: "Ghazipur", district: "Ghazipur", nameHi: "गाजीपुर", division: "Varanasi", enabledInFromTo: true },
  { id: "GKP", name: "Gorakhpur", district: "Gorakhpur", nameHi: "गोरखपुर", division: "Gorakhpur", enabledInFromTo: true },
  { id: "LKO", name: "Lucknow", district: "Lucknow", nameHi: "लखनऊ", division: "Lucknow", enabledInFromTo: true },
  { id: "MAU", name: "Mau", district: "Mau", nameHi: "मऊ", division: "Azamgarh", enabledInFromTo: true },
  { id: "VNS", name: "Varanasi", district: "Varanasi", nameHi: "वाराणसी", division: "Varanasi", enabledInFromTo: true },
  { id: "UP-AGRA", name: "Agra", district: "Agra", nameHi: "आगरा", division: "Agra", enabledInFromTo: false },
  { id: "UP-AMBEDKAR-NAGAR", name: "Akbarpur", district: "Ambedkar Nagar", nameHi: "अंबेडकर नगर", division: "Ayodhya", enabledInFromTo: false },
  { id: "UP-KANPUR-DEHAT", name: "Akbarpur", district: "Kanpur Dehat", nameHi: "कानपुर देहात", division: "Kanpur", enabledInFromTo: false },
  { id: "UP-ALIGARH", name: "Aligarh", district: "Aligarh", nameHi: "अलीगढ़", division: "Aligarh", enabledInFromTo: false },
  { id: "UP-AMROHA", name: "Amroha", district: "Amroha", nameHi: "अमरोहा", division: "Moradabad", enabledInFromTo: false },
  { id: "UP-AURAIYA", name: "Auraiya", district: "Auraiya", nameHi: "औरैया", division: "Kanpur", enabledInFromTo: false },
  { id: "UP-BAGPAT", name: "Bagpat", district: "Bagpat", nameHi: "बागपत", division: "Meerut", enabledInFromTo: false },
  { id: "UP-BAHRAICH", name: "Bahraich", district: "Bahraich", nameHi: "बहराइच", division: "Devipatan", enabledInFromTo: false },
  { id: "UP-BALRAMPUR", name: "Balrampur", district: "Balrampur", nameHi: "बलरामपुर", division: "Devipatan", enabledInFromTo: false },
  { id: "UP-BANDA", name: "Banda", district: "Banda", nameHi: "बांदा", division: "Chitrakoot Dham", enabledInFromTo: false },
  { id: "UP-BARABANKI", name: "Barabanki", district: "Barabanki", nameHi: "बाराबंकी", division: "Ayodhya", enabledInFromTo: false },
  { id: "UP-BAREILLY", name: "Bareilly", district: "Bareilly", nameHi: "बरेली", division: "Bareilly", enabledInFromTo: false },
  { id: "UP-BASTI", name: "Basti", district: "Basti", nameHi: "बस्ती", division: "Basti", enabledInFromTo: false },
  { id: "UP-BHADOHI", name: "Bhadohi", district: "Bhadohi", nameHi: "भदोही", division: "Vindhyachal", enabledInFromTo: false },
  { id: "UP-SHRAVASTI", name: "Bhinga", district: "Shravasti", nameHi: "श्रावस्ती", division: "Devipatan", enabledInFromTo: false },
  { id: "UP-BIJNOR", name: "Bijnor", district: "Bijnor", nameHi: "बिजनौर", division: "Moradabad", enabledInFromTo: false },
  { id: "UP-BUDAUN", name: "Budaun", district: "Budaun", nameHi: "बदायूं", division: "Bareilly", enabledInFromTo: false },
  { id: "UP-BULANDSHAHR", name: "Bulandshahr", district: "Bulandshahr", nameHi: "बुलंदशहर", division: "Meerut", enabledInFromTo: false },
  { id: "UP-CHANDAULI", name: "Chandauli", district: "Chandauli", nameHi: "चंदौली", division: "Varanasi", enabledInFromTo: false },
  { id: "UP-CHITRAKOOT", name: "Chitrakoot", district: "Chitrakoot", nameHi: "चित्रकूट", division: "Chitrakoot Dham", enabledInFromTo: false },
  { id: "UP-DEORIA", name: "Deoria", district: "Deoria", nameHi: "देवरिया", division: "Gorakhpur", enabledInFromTo: false },
  { id: "UP-ETAH", name: "Etah", district: "Etah", nameHi: "एटा", division: "Aligarh", enabledInFromTo: false },
  { id: "UP-ETAWAH", name: "Etawah", district: "Etawah", nameHi: "इटावा", division: "Kanpur", enabledInFromTo: false },
  { id: "UP-FARRUKHABAD", name: "Farrukhabad", district: "Farrukhabad", nameHi: "फर्रुखाबाद", division: "Kanpur", enabledInFromTo: false },
  { id: "UP-FATEHPUR", name: "Fatehpur", district: "Fatehpur", nameHi: "फतेहपुर", division: "Prayagraj", enabledInFromTo: false },
  { id: "UP-FIROZABAD", name: "Firozabad", district: "Firozabad", nameHi: "फिरोजाबाद", division: "Agra", enabledInFromTo: false },
  { id: "UP-AMETHI", name: "Gauriganj", district: "Amethi", nameHi: "अमेठी", division: "Ayodhya", enabledInFromTo: false },
  { id: "UP-GHAZIABAD", name: "Ghaziabad", district: "Ghaziabad", nameHi: "गाजियाबाद", division: "Meerut", enabledInFromTo: false },
  { id: "UP-GONDA", name: "Gonda", district: "Gonda", nameHi: "गोंडा", division: "Devipatan", enabledInFromTo: false },
  { id: "UP-HAMIRPUR", name: "Hamirpur", district: "Hamirpur", nameHi: "हमीरपुर", division: "Chitrakoot Dham", enabledInFromTo: false },
  { id: "UP-HAPUR", name: "Hapur", district: "Hapur", nameHi: "हापुड़", division: "Meerut", enabledInFromTo: false },
  { id: "UP-HARDOI", name: "Hardoi", district: "Hardoi", nameHi: "हरदोई", division: "Lucknow", enabledInFromTo: false },
  { id: "UP-HATHRAS", name: "Hathras", district: "Hathras", nameHi: "हाथरस", division: "Aligarh", enabledInFromTo: false },
  { id: "UP-JAUNPUR", name: "Jaunpur", district: "Jaunpur", nameHi: "जौनपुर", division: "Varanasi", enabledInFromTo: false },
  { id: "UP-JHANSI", name: "Jhansi", district: "Jhansi", nameHi: "झांसी", division: "Jhansi", enabledInFromTo: false },
  { id: "UP-KANNAUJ", name: "Kannauj", district: "Kannauj", nameHi: "कन्नौज", division: "Kanpur", enabledInFromTo: false },
  { id: "UP-KANPUR-NAGAR", name: "Kanpur", district: "Kanpur Nagar", nameHi: "कानपुर नगर", division: "Kanpur", enabledInFromTo: false },
  { id: "UP-KASGANJ", name: "Kasganj", district: "Kasganj", nameHi: "कासगंज", division: "Aligarh", enabledInFromTo: false },
  { id: "UP-SANT-KABIR-NAGAR", name: "Khalilabad", district: "Sant Kabir Nagar", nameHi: "संत कबीर नगर", division: "Basti", enabledInFromTo: false },
  { id: "UP-LAKHIMPUR-KHERI", name: "Lakhimpur", district: "Lakhimpur Kheri", nameHi: "लखीमपुर खीरी", division: "Lucknow", enabledInFromTo: false },
  { id: "UP-LALITPUR", name: "Lalitpur", district: "Lalitpur", nameHi: "ललितपुर", division: "Jhansi", enabledInFromTo: false },
  { id: "UP-MAHARAJGANJ", name: "Maharajganj", district: "Maharajganj", nameHi: "महाराजगंज", division: "Gorakhpur", enabledInFromTo: false },
  { id: "UP-MAHOBA", name: "Mahoba", district: "Mahoba", nameHi: "महोबा", division: "Chitrakoot Dham", enabledInFromTo: false },
  { id: "UP-MAINPURI", name: "Mainpuri", district: "Mainpuri", nameHi: "मैनपुरी", division: "Agra", enabledInFromTo: false },
  { id: "UP-KAUSHAMBI", name: "Manjhanpur", district: "Kaushambi", nameHi: "कौशांबी", division: "Prayagraj", enabledInFromTo: false },
  { id: "UP-MATHURA", name: "Mathura", district: "Mathura", nameHi: "मथुरा", division: "Agra", enabledInFromTo: false },
  { id: "UP-MEERUT", name: "Meerut", district: "Meerut", nameHi: "मेरठ", division: "Meerut", enabledInFromTo: false },
  { id: "UP-MIRZAPUR", name: "Mirzapur", district: "Mirzapur", nameHi: "मिर्जापुर", division: "Vindhyachal", enabledInFromTo: false },
  { id: "UP-MORADABAD", name: "Moradabad", district: "Moradabad", nameHi: "मुरादाबाद", division: "Moradabad", enabledInFromTo: false },
  { id: "UP-MUZAFFARNAGAR", name: "Muzaffarnagar", district: "Muzaffarnagar", nameHi: "मुजफ्फरनगर", division: "Saharanpur", enabledInFromTo: false },
  { id: "UP-SIDDHARTHNAGAR", name: "Naugarh", district: "Siddharthnagar", nameHi: "सिद्धार्थनगर", division: "Basti", enabledInFromTo: false },
  { id: "UP-GAUTAM-BUDDHA-NAGAR", name: "Noida", district: "Gautam Buddha Nagar", nameHi: "गौतम बुद्ध नगर", division: "Meerut", enabledInFromTo: false },
  { id: "UP-JALAUN", name: "Orai", district: "Jalaun", nameHi: "जालौन", division: "Jhansi", enabledInFromTo: false },
  { id: "UP-KUSHINAGAR", name: "Padrauna", district: "Kushinagar", nameHi: "कुशीनगर", division: "Gorakhpur", enabledInFromTo: false },
  { id: "UP-PILIBHIT", name: "Pilibhit", district: "Pilibhit", nameHi: "पीलीभीत", division: "Bareilly", enabledInFromTo: false },
  { id: "UP-PRATAPGARH", name: "Pratapgarh", district: "Pratapgarh", nameHi: "प्रतापगढ़", division: "Prayagraj", enabledInFromTo: false },
  { id: "UP-PRAYAGRAJ", name: "Prayagraj", district: "Prayagraj", nameHi: "प्रयागराज", division: "Prayagraj", enabledInFromTo: false },
  { id: "UP-RAEBARELI", name: "Raebareli", district: "Raebareli", nameHi: "रायबरेली", division: "Lucknow", enabledInFromTo: false },
  { id: "UP-RAMPUR", name: "Rampur", district: "Rampur", nameHi: "रामपुर", division: "Moradabad", enabledInFromTo: false },
  { id: "UP-SONBHADRA", name: "Robertsganj", district: "Sonbhadra", nameHi: "सोनभद्र", division: "Vindhyachal", enabledInFromTo: false },
  { id: "UP-SAHARANPUR", name: "Saharanpur", district: "Saharanpur", nameHi: "सहारनपुर", division: "Saharanpur", enabledInFromTo: false },
  { id: "UP-SAMBHAL", name: "Sambhal", district: "Sambhal", nameHi: "संभल", division: "Moradabad", enabledInFromTo: false },
  { id: "UP-SHAHJAHANPUR", name: "Shahjahanpur", district: "Shahjahanpur", nameHi: "शाहजहांपुर", division: "Bareilly", enabledInFromTo: false },
  { id: "UP-SHAMLI", name: "Shamli", district: "Shamli", nameHi: "शामली", division: "Saharanpur", enabledInFromTo: false },
  { id: "UP-SITAPUR", name: "Sitapur", district: "Sitapur", nameHi: "सीतापुर", division: "Lucknow", enabledInFromTo: false },
  { id: "UP-SULTANPUR", name: "Sultanpur", district: "Sultanpur", nameHi: "सुल्तानपुर", division: "Ayodhya", enabledInFromTo: false },
  { id: "UP-UNNAO", name: "Unnao", district: "Unnao", nameHi: "उन्नाव", division: "Lucknow", enabledInFromTo: false },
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
