(() => {
  'use strict';

  const THEME_KEY = 'threads_theme_v1';
  const LANG_KEY = 'threads_lang_v1';
  const LOCAL_INTROS_KEY = 'threads_intros_local_v1';
  const MY_THREADS_KEY = 'threads_intros_my_threads_v1';
  const IDENTITY_KEY = 'threads_intros_identity_v1';
  const DEFAULT_RELAY_URL = 'https://threads-zk-relay.xthreads.workers.dev';

  // Complete ISO 3166-1 alpha-2 country list (all 195 sovereign countries) — rendered in EN & AR via Intl.DisplayNames
  const ISO_COUNTRIES = [
    'AD','AE','AF','AG','AL','AM','AO','AR','AT','AU','AZ','BA','BB','BD','BE','BF','BG','BH','BI','BJ',
    'BN','BO','BR','BS','BT','BW','BY','BZ','CA','CD','CF','CG','CH','CI','CL','CM','CN','CO','CR','CU',
    'CV','CY','CZ','DE','DJ','DK','DM','DO','DZ','EC','EE','EG','ER','ES','ET','FI','FJ','FM','FR','GA',
    'GB','GD','GE','GH','GM','GN','GQ','GR','GT','GW','GY','HN','HR','HT','HU','ID','IE','IL','IN','IQ',
    'IR','IS','IT','JM','JO','JP','KE','KG','KH','KI','KM','KN','KP','KR','KW','KZ','LA','LB','LC','LI',
    'LK','LR','LS','LT','LU','LV','LY','MA','MC','MD','ME','MG','MH','MK','ML','MM','MN','MR','MT','MU',
    'MV','MW','MX','MY','MZ','NA','NE','NG','NI','NL','NO','NP','NR','NZ','OM','PA','PE','PG','PH','PK',
    'PL','PS','PT','PW','PY','QA','RO','RS','RU','RW','SA','SB','SC','SD','SE','SG','SI','SK','SL','SM',
    'SN','SO','SR','SS','ST','SV','SY','SZ','TD','TG','TH','TJ','TL','TM','TN','TO','TR','TT','TV','TZ',
    'UA','UG','US','UY','UZ','VA','VC','VE','VN','VU','WS','YE','ZA','ZM','ZW'
  ];

  // Standardized major cities per ISO country (no small villages for privacy & typo-free filtering)
  const CITIES_BY_COUNTRY = {
    AD: ['Andorra la Vella', 'Escaldes-Engordany'],
    AE: ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Al Ain'],
    AF: ['Kabul', 'Kandahar', 'Herat', 'Mazar-i-Sharif', 'Jalalabad'],
    AG: ['St. John\'s'],
    AL: ['Tirana', 'Durrës', 'Vlorë', 'Shkodër', 'Elbasan', 'Korçë'],
    AM: ['Yerevan', 'Gyumri', 'Vanadzor'],
    AO: ['Luanda', 'Huambo', 'Lobito', 'Benguela'],
    AR: ['Buenos Aires', 'Córdoba', 'Rosario', 'Mendoza', 'La Plata'],
    AT: ['Vienna', 'Graz', 'Linz', 'Salzburg', 'Innsbruck'],
    AU: ['Sydney', 'Melbourne', 'Brisbane', 'Perth', 'Adelaide', 'Canberra'],
    AZ: ['Baku', 'Ganja', 'Sumqayit'],
    BA: ['Sarajevo', 'Banja Luka', 'Tuzla', 'Zenica', 'Mostar'],
    BB: ['Bridgetown'],
    BD: ['Dhaka', 'Chattogram', 'Khulna', 'Sylhet', 'Rajshahi'],
    BE: ['Brussels', 'Antwerp', 'Ghent', 'Charleroi', 'Liège', 'Bruges'],
    BF: ['Ouagadougou', 'Bobo-Dioulasso'],
    BG: ['Sofia', 'Plovdiv', 'Varna', 'Burgas', 'Ruse'],
    BH: ['Manama', 'Muharraq', 'Riffa'],
    BI: ['Bujumbura', 'Gitega'],
    BJ: ['Cotonou', 'Porto-Novo', 'Parakou'],
    BN: ['Bandar Seri Begawan'],
    BO: ['La Paz', 'Santa Cruz', 'Cochabamba', 'Sucre'],
    BR: ['São Paulo', 'Rio de Janeiro', 'Brasília', 'Salvador', 'Curitiba', 'Fortaleza'],
    BS: ['Nassau', 'Freeport'],
    BT: ['Thimphu', 'Phuntsholing'],
    BW: ['Gaborone', 'Francistown'],
    BY: ['Minsk', 'Gomel', 'Mogilev', 'Vitebsk', 'Grodno'],
    BZ: ['Belize City', 'Belmopan'],
    CA: ['Toronto', 'Montreal', 'Vancouver', 'Calgary', 'Ottawa', 'Edmonton', 'Mississauga'],
    CD: ['Kinshasa', 'Lubumbashi', 'Mbuji-Mayi', 'Goma'],
    CF: ['Bangui'],
    CG: ['Brazzaville', 'Pointe-Noire'],
    CH: ['Zurich', 'Geneva', 'Basel', 'Bern', 'Lausanne'],
    CI: ['Abidjan', 'Yamoussoukro', 'Bouaké'],
    CL: ['Santiago', 'Valparaíso', 'Concepción', 'Antofagasta'],
    CM: ['Douala', 'Yaoundé', 'Garoua', 'Bamenda'],
    CN: ['Beijing', 'Shanghai', 'Guangzhou', 'Shenzhen', 'Chengdu', 'Wuhan'],
    CO: ['Bogotá', 'Medellín', 'Cali', 'Barranquilla', 'Cartagena'],
    CR: ['San José', 'Alajuela', 'Cartago'],
    CU: ['Havana', 'Santiago de Cuba', 'Camagüey'],
    CV: ['Praia', 'Mindelo'],
    CY: ['Nicosia', 'Limassol', 'Larnaca', 'Paphos'],
    CZ: ['Prague', 'Brno', 'Ostrava', 'Plzeň'],
    DE: ['Berlin', 'Hamburg', 'Munich', 'Cologne', 'Frankfurt', 'Stuttgart', 'Düsseldorf', 'Leipzig', 'Dortmund', 'Essen', 'Bremen', 'Hannover', 'Nuremberg', 'Dresden'],
    DJ: ['Djibouti City'],
    DK: ['Copenhagen', 'Aarhus', 'Odense', 'Aalborg', 'Esbjerg', 'Randers', 'Kolding', 'Horsens', 'Vejle', 'Roskilde'],
    DM: ['Roseau'],
    DO: ['Santo Domingo', 'Santiago', 'La Romana'],
    DZ: ['Algiers', 'Oran', 'Constantine', 'Annaba', 'Blida'],
    EC: ['Quito', 'Guayaquil', 'Cuenca'],
    EE: ['Tallinn', 'Tartu', 'Narva'],
    EG: ['Cairo', 'Alexandria', 'Giza', 'Mansoura', 'Tanta', 'Aswan'],
    ER: ['Asmara', 'Keren', 'Massawa'],
    ES: ['Madrid', 'Barcelona', 'Valencia', 'Seville', 'Bilbao', 'Malaga'],
    ET: ['Addis Ababa', 'Dire Dawa', 'Mekelle', 'Gondar', 'Bahir Dar'],
    FI: ['Helsinki', 'Espoo', 'Tampere', 'Turku', 'Oulu'],
    FJ: ['Suva', 'Lautoka', 'Nadi'],
    FM: ['Palikir', 'Weno'],
    FR: ['Paris', 'Lyon', 'Marseille', 'Toulouse', 'Nice', 'Nantes', 'Strasbourg', 'Lille', 'Bordeaux'],
    GA: ['Libreville', 'Port-Gentil'],
    GB: ['London', 'Birmingham', 'Manchester', 'Leeds', 'Glasgow', 'Liverpool', 'Edinburgh', 'Bristol', 'Sheffield'],
    GD: ['St. George\'s'],
    GE: ['Tbilisi', 'Batumi', 'Kutaisi'],
    GH: ['Accra', 'Kumasi', 'Tamale', 'Takoradi'],
    GM: ['Banjul', 'Serekunda'],
    GN: ['Conakry', 'Nzérékoré', 'Kankan'],
    GQ: ['Malabo', 'Bata'],
    GR: ['Athens', 'Thessaloniki', 'Patras', 'Heraklion'],
    GT: ['Guatemala City', 'Quetzaltenango', 'Escuintla'],
    GW: ['Bissau'],
    GY: ['Georgetown'],
    HN: ['Tegucigalpa', 'San Pedro Sula'],
    HR: ['Zagreb', 'Split', 'Rijeka', 'Osijek'],
    HT: ['Port-au-Prince', 'Cap-Haïtien'],
    HU: ['Budapest', 'Debrecen', 'Szeged', 'Miskolc'],
    ID: ['Jakarta', 'Surabaya', 'Bandung', 'Medan', 'Makassar', 'Yogyakarta'],
    IE: ['Dublin', 'Cork', 'Limerick', 'Galway'],
    IL: ['Tel Aviv', 'Haifa', 'Nazareth', 'Jaffa', 'Beersheba'],
    IN: ['Delhi', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Chennai', 'Kolkata', 'Pune'],
    IQ: ['Baghdad', 'Basra', 'Mosul', 'Erbil', 'Sulaymaniyah', 'Najaf', 'Karbala'],
    IR: ['Tehran', 'Mashhad', 'Isfahan', 'Shiraz', 'Tabriz'],
    IS: ['Reykjavík', 'Kópavogur', 'Akureyri'],
    IT: ['Rome', 'Milan', 'Naples', 'Turin', 'Florence', 'Bologna'],
    JM: ['Kingston', 'Montego Bay'],
    JO: ['Amman', 'Irbid', 'Zarqa', 'Aqaba', 'Madaba', 'Salt'],
    JP: ['Tokyo', 'Osaka', 'Yokohama', 'Nagoya', 'Kyoto', 'Sapporo'],
    KE: ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru'],
    KG: ['Bishkek', 'Osh'],
    KH: ['Phnom Penh', 'Siem Reap', 'Battambang'],
    KI: ['Tarawa'],
    KM: ['Moroni'],
    KN: ['Basseterre'],
    KP: ['Pyongyang'],
    KR: ['Seoul', 'Busan', 'Incheon', 'Daegu', 'Daejeon'],
    KW: ['Kuwait City', 'Hawalli', 'Salmiya'],
    KZ: ['Almaty', 'Astana', 'Shymkent'],
    LA: ['Vientiane', 'Luang Prabang', 'Pakse'],
    LB: ['Beirut', 'Tripoli', 'Sidon', 'Tyre', 'Zahle'],
    LC: ['Castries'],
    LI: ['Vaduz', 'Schaan'],
    LK: ['Colombo', 'Kandy', 'Galle'],
    LR: ['Monrovia'],
    LS: ['Maseru'],
    LT: ['Vilnius', 'Kaunas', 'Klaipėda'],
    LU: ['Luxembourg City', 'Esch-sur-Alzette'],
    LV: ['Riga', 'Daugavpils', 'Liepāja'],
    LY: ['Tripoli', 'Benghazi', 'Misrata'],
    MA: ['Casablanca', 'Rabat', 'Marrakesh', 'Fes', 'Tangier', 'Agadir'],
    MC: ['Monaco'],
    MD: ['Chișinău', 'Bălți'],
    ME: ['Podgorica', 'Nikšić', 'Budva'],
    MG: ['Antananarivo', 'Toamasina'],
    MH: ['Majuro'],
    MK: ['Skopje', 'Bitola', 'Tetovo'],
    ML: ['Bamako', 'Sikasso', 'Mopti'],
    MM: ['Yangon', 'Mandalay', 'Naypyidaw'],
    MN: ['Ulaanbaatar', 'Erdenet'],
    MR: ['Nouakchott', 'Nouadhibou', 'Rosso'],
    MT: ['Valletta', 'Birkirkara', 'Sliema'],
    MU: ['Port Louis', 'Curepipe'],
    MV: ['Malé'],
    MW: ['Lilongwe', 'Blantyre'],
    MX: ['Mexico City', 'Guadalajara', 'Monterrey', 'Puebla', 'Tijuana'],
    MY: ['Kuala Lumpur', 'George Town', 'Johor Bahru', 'Shah Alam', 'Kota Kinabalu'],
    MZ: ['Maputo', 'Beira', 'Nampula'],
    NA: ['Windhoek', 'Walvis Bay'],
    NE: ['Niamey', 'Zinder', 'Maradi'],
    NG: ['Lagos', 'Abuja', 'Kano', 'Ibadan', 'Port Harcourt'],
    NI: ['Managua', 'León', 'Granada'],
    NL: ['Amsterdam', 'Rotterdam', 'The Hague', 'Utrecht', 'Eindhoven', 'Groningen', 'Tilburg', 'Breda'],
    NO: ['Oslo', 'Bergen', 'Trondheim', 'Stavanger', 'Drammen', 'Kristiansand'],
    NP: ['Kathmandu', 'Pokhara', 'Lalitpur'],
    NR: ['Yaren'],
    NZ: ['Auckland', 'Wellington', 'Christchurch', 'Hamilton'],
    OM: ['Muscat', 'Salalah', 'Sohar'],
    PA: ['Panama City', 'Colón', 'David'],
    PE: ['Lima', 'Arequipa', 'Trujillo', 'Cusco'],
    PG: ['Port Moresby', 'Lae'],
    PH: ['Manila', 'Quezon City', 'Cebu City', 'Davao City'],
    PK: ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Peshawar', 'Multan'],
    PL: ['Warsaw', 'Kraków', 'Wrocław', 'Gdańsk', 'Poznań'],
    PS: ['Jerusalem', 'Ramallah', 'Nablus', 'Hebron', 'Bethlehem', 'Gaza', 'Jenin'],
    PT: ['Lisbon', 'Porto', 'Braga', 'Coimbra'],
    PW: ['Ngerulmud', 'Koror'],
    PY: ['Asunción', 'Ciudad del Este'],
    QA: ['Doha', 'Al Wakrah', 'Al Khor'],
    RO: ['Bucharest', 'Cluj-Napoca', 'Timișoara', 'Iași', 'Constanța'],
    RS: ['Belgrade', 'Novi Sad', 'Niš', 'Kragujevac'],
    RU: ['Moscow', 'Saint Petersburg', 'Kazan', 'Novosibirsk', 'Yekaterinburg'],
    RW: ['Kigali', 'Butare'],
    SA: ['Riyadh', 'Jeddah', 'Mecca', 'Medina', 'Dammam', 'Khobar', 'Abha'],
    SB: ['Honiara'],
    SC: ['Victoria'],
    SD: ['Khartoum', 'Omdurman', 'Port Sudan'],
    SE: ['Stockholm', 'Gothenburg', 'Malmö', 'Uppsala', 'Västerås', 'Örebro', 'Linköping', 'Helsingborg'],
    SG: ['Singapore'],
    SI: ['Ljubljana', 'Maribor', 'Celje'],
    SK: ['Bratislava', 'Košice', 'Prešov'],
    SL: ['Freetown', 'Bo'],
    SM: ['San Marino'],
    SN: ['Dakar', 'Touba', 'Thiès'],
    SO: ['Mogadishu', 'Hargeisa', 'Kismayo', 'Bosaso'],
    SR: ['Paramaribo'],
    SS: ['Juba', 'Malakal'],
    ST: ['São Tomé'],
    SV: ['San Salvador', 'Santa Ana'],
    SY: ['Aleppo', 'Damascus', 'Homs', 'Hama', 'Idlib', 'Latakia', 'Tartus', 'Daraa', 'Deir ez-Zor', 'Raqqa', 'Qamishli', 'Hasakah', 'As-Suwayda', 'Quneitra'],
    SZ: ['Mbabane', 'Manzini'],
    TD: ['N\'Djamena', 'Moundou'],
    TG: ['Lomé', 'Sokodé'],
    TH: ['Bangkok', 'Chiang Mai', 'Phuket', 'Pattaya'],
    TJ: ['Dushanbe', 'Khujand'],
    TL: ['Dili'],
    TM: ['Ashgabat', 'Türkmenabat'],
    TN: ['Tunis', 'Sfax', 'Sousse', 'Kairouan'],
    TO: ['Nuku\'alofa'],
    TR: ['Istanbul', 'Ankara', 'Izmir', 'Gaziantep', 'Bursa', 'Mersin', 'Adana', 'Konya', 'Antalya', 'Şanlıurfa', 'Hatay'],
    TT: ['Port of Spain', 'San Fernando'],
    TV: ['Funafuti'],
    TZ: ['Dar es Salaam', 'Dodoma', 'Arusha', 'Mwanza', 'Zanzibar City'],
    UA: ['Kyiv', 'Kharkiv', 'Odesa', 'Lviv', 'Dnipro'],
    UG: ['Kampala', 'Entebbe', 'Gulu'],
    US: ['New York', 'Chicago', 'Houston', 'Los Angeles', 'Detroit', 'Dearborn', 'Dallas', 'Washington', 'Boston', 'San Francisco'],
    UY: ['Montevideo', 'Salto'],
    UZ: ['Tashkent', 'Samarkand', 'Bukhara', 'Namangan'],
    VA: ['Vatican City'],
    VC: ['Kingstown'],
    VE: ['Caracas', 'Maracaibo', 'Valencia'],
    VN: ['Ho Chi Minh City', 'Hanoi', 'Da Nang'],
    VU: ['Port Vila'],
    WS: ['Apia'],
    YE: ['Sanaa', 'Aden', 'Taiz', 'Mukalla'],
    ZA: ['Johannesburg', 'Cape Town', 'Durban', 'Pretoria'],
    ZM: ['Lusaka', 'Kitwe', 'Ndola'],
    ZW: ['Harare', 'Bulawayo'],
  };

  function getCountryName(code, locale = lang) {
    const norm = String(code || '').trim().toUpperCase();
    if (!norm) return '';
    if (norm.length === 2 && typeof Intl !== 'undefined' && Intl.DisplayNames) {
      try {
        const dn = new Intl.DisplayNames([locale === 'ar' ? 'ar' : 'en'], { type: 'region' });
        return dn.of(norm) || norm;
      } catch {
        return norm;
      }
    }
    return code;
  }

  const COPY = {
    en: {
      navTitle: 'Family Introductions',
      tabBrowse: 'Browse',
      tabMy: 'My Threads',
      heroTitle: 'Vouched Family Introductions',
      heroSub:
        'Open to browse. Every listed profile is mutually signed by the family (Person ↔ Wali) and verified by a Trusted Village Coordinator / Imam / Elder.',
      addBtn: '+ Add Profile',
      promises: [
        '✓ Open to browse · Auto-deleted after 6 months (or delete anytime)',
        '✓ Zero photos & zero identifiable info on women\'s listings',
        '✓ Mutual Family sign-off (Person ↔ Wali) required',
        '✓ Trusted Coordinator / Imam / Elder verification required',
      ],
      searchPlaceholder: 'Search any city, country, or profession...',
      all: 'All',
      men: 'Men',
      women: 'Women (Anonymous)',
      allCountries: 'All Countries',
      allCities: 'All Cities',
      yearsOld: 'yrs',
      anonBadge: 'Anonymous · Family-Filtered',
      messageBtn: 'Send Private Inquiry',
      requestFamilyBtn: 'Request Family Intro',
      noResults: 'No verified profiles listed yet.',
      myTitle: 'My Family Threads',
      mySub: 'Your private family introduction threads and incoming encrypted inquiries.',
      myEmpty: 'No family threads yet. Tap "+ Add Profile" to start one.',
      backBtn: '← Back',
      sendWali: 'Send to Wali to Sign',
      sendVoucher: 'Send to Voucher to Sign',
      waliSigned: '✓ Wali signed:',
      voucherSigned: '✓ Voucher signed:',
      verifiedOk: '✓ Verified — Nothing altered',
      verifiedBad: '⚠ Warning — Record was altered',
      msgPlaceholder: 'Write a private message to your family…',
      sendBtn: 'Send',
      createTitle: 'Create Family Introduction',
      createGuideline:
        '⚠️ Guideline: ONLY this card is copied to the public list once verified — everyone can see it. Do NOT share phone numbers, addresses, or real names/photos for women. All messages after this stay 100% private between you and your Wali.',
      createSubmit: 'Create Private Thread',
      cancel: 'Cancel',
    },
    ar: {
      navTitle: 'التعارف العائلي',
      tabBrowse: 'تصفّح',
      tabMy: 'محادثاتي',
      heroTitle: 'تعارف عائلي موثّق',
      heroSub:
        'التصفّح مفتوح للجميع. كل ملف منشور موقّع بالتراضي من العائلة (الشخص ↔ الولي) وموثّق من منسّق / إمام / كبير عائلة موثّق.',
      addBtn: '+ إضافة ملف',
      promises: [
        '✓ التصفّح مفتوح للجميع · يُحذف الملف تلقائياً بعد 6 أشهر (أو في أي وقت)',
        '✓ بدون صور أو معلومات شخصية لملفات النساء',
        '✓ يتطلب توقيعاً متبادلاً للعائلة (الشخص ↔ الولي)',
        '✓ يتطلب توثيق منسّق / إمام / كبير عائلة موثّق',
      ],
      searchPlaceholder: 'ابحث عن أي مدينة أو دولة أو مهنة...',
      all: 'الكل',
      men: 'رجال',
      women: 'نساء (مجهول الهوية)',
      allCountries: 'كل الدول',
      allCities: 'كل المدن',
      yearsOld: 'سنة',
      anonBadge: 'مجهول الهوية · بإشراف الأهل',
      messageBtn: 'إرسال طلب تعارف خاص',
      requestFamilyBtn: 'طلب تعارف عبر الأهل',
      noResults: 'لا توجد ملفات موثّقة منشورة بعد.',
      myTitle: 'محادثات التعارف الخاصة بي',
      mySub: 'محادثات التعارف العائلية الخاصة وطلبات التعارف المشفّرة الواردة.',
      myEmpty: 'لا توجد محادثات بعد. اضغط «+ إضافة ملف» للبدء.',
      backBtn: '← رجوع',
      sendWali: 'إرسال للولي للتوقيع',
      sendVoucher: 'إرسال للموثّق للتوقيع',
      waliSigned: '✓ وقّع الولي:',
      voucherSigned: '✓ وقّع الموثّق:',
      verifiedOk: '✓ موثّق — لم يتم التعديل',
      verifiedBad: '⚠ تحذير — تم تعديل السجل',
      msgPlaceholder: 'اكتب رسالة خاصة لعائلتك…',
      sendBtn: 'إرسال',
      createTitle: 'إنشاء بطاقة تعارف عائلية',
      createGuideline:
        '⚠️ تنبيه: هذه البطاقة فقط هي التي تُنشر في القائمة العامة بعد توثيقها (ويمكن للجميع رؤيتها). لا تكتب أرقام هواتف أو عناوين أو أسماء/صور حقيقية للنساء. جميع الرسائل التالية تبقى سرّية 100% بينك وبين الولي.',
      createSubmit: 'إنشاء المحادثة الخاصة',
      cancel: 'إلغاء',
    },
  };

  let lang = detectLang();
  let activeView = 'browse'; // 'browse' | 'my' | 'thread'
  let prevListView = 'my';
  let genderFilter = 'all';
  let countryFilter = 'all';
  let cityFilter = 'all';
  let searchQuery = '';
  let dataset = { version: 1, profiles: [] };
  let myThreads = [];
  let activeThreadId = null;
  let activeInquiryProfile = null;
  let trustedVouchersCache = null;
  let pendingIdentityCallback = null;
  let syncTimer = null;
  let syncInFlight = false;
  let toastTimer = null;

  const el = {
    navHomeLink: document.getElementById('nav-home-link'),
    tabMy: document.getElementById('tab-my'),
    langToggle: document.getElementById('intro-lang-toggle'),
    themeToggle: document.getElementById('intro-theme-toggle'),

    viewBrowse: document.getElementById('view-browse'),
    viewMy: document.getElementById('view-my'),
    viewThread: document.getElementById('view-thread'),

    heroTitle: document.getElementById('hero-title'),
    heroSubtitle: document.getElementById('hero-subtitle'),
    addProfileBtn: document.getElementById('add-profile-btn'),
    privacyPromises: document.getElementById('privacy-promises'),
    search: document.getElementById('intro-search'),
    genderFilters: document.getElementById('gender-filters'),
    countryFilter: document.getElementById('country-filter'),
    cityFilter: document.getElementById('city-filter'),
    grid: document.getElementById('intro-grid'),

    myTitle: document.getElementById('my-title'),
    mySubtitle: document.getElementById('my-subtitle'),
    myAddBtn: document.getElementById('my-add-btn'),
    myThreadsList: document.getElementById('my-threads-list'),

    threadBackBtn: document.getElementById('thread-back-btn'),
    threadTitle: document.getElementById('thread-title'),
    threadSubtitle: document.getElementById('thread-subtitle'),
    threadVerifiedPill: document.getElementById('thread-verified-pill'),
    threadDeleteBtn: document.getElementById('thread-delete-btn'),
    threadActionRow: document.getElementById('thread-action-row'),
    threadVerifyBanner: document.getElementById('thread-verify-banner'),
    threadVerifyText: document.getElementById('thread-verify-text'),
    threadVerifyBtn: document.getElementById('thread-verify-btn'),
    threadInquiriesBox: document.getElementById('thread-inquiries-box'),
    threadInquiriesSummary: document.getElementById('thread-inquiries-summary'),
    threadInquiriesList: document.getElementById('thread-inquiries-list'),
    threadMessages: document.getElementById('thread-messages'),
    threadComposer: document.getElementById('thread-composer'),
    threadInput: document.getElementById('thread-input'),
    threadSendBtn: document.getElementById('thread-send-btn'),

    createModal: document.getElementById('create-modal'),
    createCloseBtn: document.getElementById('create-close-btn'),
    createCancelBtn: document.getElementById('create-cancel-btn'),
    createForm: document.getElementById('create-form'),
    createTitle: document.getElementById('create-modal-title'),
    createSubmitBtn: document.getElementById('create-submit-btn'),
    cPostedBy: document.getElementById('c-postedby'),
    cGender: document.getElementById('c-gender'),
    cName: document.getElementById('c-name'),
    cAge: document.getElementById('c-age'),
    cCountry: document.getElementById('c-country'),
    cCity: document.getElementById('c-city'),
    cReloc: document.getElementById('c-reloc'),
    cProf: document.getElementById('c-prof'),
    cValues: document.getElementById('c-values'),

    idModal: document.getElementById('id-modal'),
    myIdBtn: document.getElementById('my-id-btn'),
    idCloseBtn: document.getElementById('id-close-btn'),
    idCancelBtn: document.getElementById('id-cancel-btn'),
    idForm: document.getElementById('id-form'),
    idName: document.getElementById('id-name'),
    idRole: document.getElementById('id-role'),
    idFpBox: document.getElementById('id-fp-box'),
    idFpLbl: document.getElementById('id-fp-lbl'),
    idFpCode: document.getElementById('id-fp-code'),
    idDeviceInfo: document.getElementById('id-device-info'),
    idCopyBtn: document.getElementById('id-copy-btn'),

    inquiryModal: document.getElementById('inquiry-modal'),
    inquiryCloseBtn: document.getElementById('inquiry-close-btn'),
    inquiryCancelBtn: document.getElementById('inquiry-cancel-btn'),
    inquiryForm: document.getElementById('inquiry-form'),
    inquiryTitle: document.getElementById('inquiry-modal-title'),
    inquirySub: document.getElementById('inquiry-modal-sub'),
    inqNameLabel: document.getElementById('inq-name-label'),
    inqTextLabel: document.getElementById('inq-text-label'),
    inqName: document.getElementById('inq-name'),
    inqText: document.getElementById('inq-text'),
    inquirySubmitBtn: document.getElementById('inquiry-submit-btn'),

    installBanner: document.getElementById('install-banner'),
    installTitle: document.getElementById('install-banner-title'),
    installDesc: document.getElementById('install-banner-desc'),
    installNowBtn: document.getElementById('install-now-btn'),
    installDismissBtn: document.getElementById('install-dismiss-btn'),

    toast: document.getElementById('intro-toast'),
  };
  let deferredInstallPrompt = null;

  function createId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function detectLang() {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === 'en' || saved === 'ar') return saved;
    } catch {
      // ignore
    }
    return navigator.language && navigator.language.toLowerCase().startsWith('ar') ? 'ar' : 'en';
  }

  function c(key) {
    return (COPY[lang] && COPY[lang][key]) || COPY.en[key] || key;
  }

  function showToast(msg, ms = 3600) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, ms);
  }

  function formatTime(ts) {
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {
      saved = null;
    }
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', saved || (prefersDark ? 'dark' : 'light'));
  }

  function toggleTheme() {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
  }

  function loadMyThreads() {
    try {
      const raw = localStorage.getItem(MY_THREADS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      myThreads = Array.isArray(parsed) ? parsed : [];
    } catch {
      myThreads = [];
    }
  }

  function saveMyThreads() {
    try {
      localStorage.setItem(MY_THREADS_KEY, JSON.stringify(myThreads));
    } catch {
      // ignore
    }
    updateMyTabCount();
  }

  function getActiveThread() {
    return myThreads.find((t) => t.id === activeThreadId) || null;
  }

  function updateMyTabCount() {
    const count = myThreads.length;
    el.tabMy.textContent = count > 0 ? `${c('tabMy')} (${count})` : c('tabMy');
  }

  async function getDeviceSummary() {
    const ua = navigator.userAgent || '';
    const browser = /SamsungBrowser/i.test(ua)
      ? 'Samsung Internet'
      : /OPR|Opera/i.test(ua)
        ? 'Opera'
        : /DuckDuckGo/i.test(ua)
          ? 'DuckDuckGo'
          : /EdgA?|EdgiOS|Edge/i.test(ua)
            ? 'Edge'
            : /Firefox|FxiOS/i.test(ua)
              ? 'Firefox'
              : (navigator.brave && typeof navigator.brave.isBrave === 'function')
                ? 'Brave'
                : /Chrome|CriOS/i.test(ua)
                  ? 'Chrome'
                  : /Safari/i.test(ua)
                    ? 'Safari'
                    : 'Browser';

    let model = '';
    let platform = '';
    let osVersion = '';
    if (navigator.userAgentData && typeof navigator.userAgentData.getHighEntropyValues === 'function') {
      try {
        const hints = await navigator.userAgentData.getHighEntropyValues(['model', 'platform', 'platformVersion']);
        if (hints && hints.model) model = String(hints.model).trim();
        if (hints && hints.platform) platform = String(hints.platform).trim();
        if (hints && hints.platformVersion) osVersion = String(hints.platformVersion).trim().replace(/\.0+$/, '');
      } catch {
        // ignore
      }
    }
    if (!model) {
      const androidMatch = ua.match(/Android[^;]*;\s*([^;)]+?)(?:\s+Build\/|\))/i);
      if (androidMatch && androidMatch[1] && androidMatch[1].trim() !== 'K') {
        model = androidMatch[1].trim();
      } else if (/iPhone/i.test(ua)) {
        model = 'iPhone';
      } else if (/iPad/i.test(ua)) {
        model = 'iPad';
      } else if (/Macintosh/i.test(ua)) {
        model = 'Mac';
      } else if (/Windows/i.test(ua)) {
        model = 'Windows PC';
      } else if (/Android/i.test(ua)) {
        model = 'Android Phone';
      } else {
        model = 'Unknown Device';
      }
    }
    if (!platform) {
      platform = /Android/i.test(ua)
        ? 'Android'
        : /iPhone|iPad|iPod/i.test(ua)
          ? 'iOS'
          : /Macintosh/i.test(ua)
            ? 'macOS'
            : /Windows/i.test(ua)
              ? 'Windows'
              : 'Web';
    }
    if (!osVersion) {
      const aVer = ua.match(/Android\s+([0-9.]+)/i);
      const iVer = ua.match(/OS\s+([0-9_]+)\s+like Mac OS X/i);
      const mVer = ua.match(/Mac OS X\s+([0-9_]+)/i);
      const wVer = ua.match(/Windows NT\s+([0-9.]+)/i);
      if (aVer) osVersion = aVer[1];
      else if (iVer) osVersion = iVer[1].replace(/_/g, '.');
      else if (mVer) osVersion = mVer[1].replace(/_/g, '.');
      else if (wVer) osVersion = wVer[1];
    }
    const osLabel = osVersion ? `${platform} ${osVersion}` : platform;
    return { model, os: osLabel, browser, label: `${model} · ${osLabel} · ${browser}` };
  }

  async function loadStoredIdentity() {
    // 1. Check dedicated intros identity
    try {
      const raw = localStorage.getItem(IDENTITY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.privateJwk && parsed.fingerprint) return parsed;
      }
    } catch {
      // ignore
    }
    // 2. Reuse existing Threads cryptographic identity if present (same 12-char ID for coordinators!)
    if (window.ThreadsStorage && window.ThreadsStorage.getMeta) {
      try {
        const shared = await window.ThreadsStorage.getMeta('identity');
        if (shared && shared.privateJwk && shared.fingerprint) {
          localStorage.setItem(IDENTITY_KEY, JSON.stringify(shared));
          return shared;
        }
      } catch {
        // ignore
      }
    }
    return null;
  }

  async function saveIdentity(identity) {
    try {
      localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
    } catch {
      // ignore
    }
  }

  async function requireNamedIdentity(callback) {
    const existing = await loadStoredIdentity();
    if (existing && existing.displayName && existing.displayName !== 'Anonymous') {
      await callback(existing);
      return;
    }
    pendingIdentityCallback = callback;
    el.idName.value = (existing && existing.displayName) || '';
    el.idRole.value = (existing && existing.role) || '';
    el.idModal.hidden = false;
    requestAnimationFrame(() => el.idName.focus());
  }

  async function loadTrustedVouchers() {
    if (Array.isArray(trustedVouchersCache)) return trustedVouchersCache;
    try {
      const res = await fetch(`./vouchers.json?_=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        trustedVouchersCache = Array.isArray(data && data.vouchers) ? data.vouchers : [];
        return trustedVouchersCache;
      }
    } catch {
      // ignore offline
    }
    return [];
  }

  async function findTrustedVoucher(fp) {
    const norm = String(fp || '').trim().toUpperCase();
    if (!norm) return null;
    const list = await loadTrustedVouchers();
    return list.find((v) => v && String(v.fingerprint || '').trim().toUpperCase() === norm) || null;
  }

  function switchView(view, { pushHash = true } = {}) {
    activeView = view;
    if (view === 'browse' || view === 'my') prevListView = view;
    el.viewBrowse.hidden = view !== 'browse';
    el.viewMy.hidden = view !== 'my';
    el.viewThread.hidden = view !== 'thread';
    el.tabMy.classList.toggle('is-active', view === 'my' || view === 'thread');
    if (view === 'my') renderMyThreads();
    if (view === 'thread') renderActiveThread();

    if (pushHash && window.history && window.history.pushState) {
      const targetHash =
        view === 'my'
          ? '#/my-threads'
          : view === 'thread' && activeThreadId
            ? `#/my-threads/${encodeURIComponent(activeThreadId)}`
            : '';
      if ((window.location.hash || '') !== targetHash) {
        const cleanUrl = `${window.location.pathname}${window.location.search}${targetHash}`;
        window.history.pushState(null, '', cleanUrl);
      }
    }
  }

  async function applyRouteFromHash() {
    const hash = window.location.hash || '';
    if (/[#&](?:live|record)=/.test(hash)) {
      await handleHashInvite();
      return;
    }
    const threadMatch = hash.match(/^#\/my-threads\/([^/?#]+)$/);
    if (threadMatch) {
      const id = decodeURIComponent(threadMatch[1]);
      if (myThreads.some((t) => t.id === id)) {
        activeThreadId = id;
        switchView('thread', { pushHash: false });
        return;
      }
      switchView('my', { pushHash: false });
      return;
    }
    if (hash === '#/my-threads') {
      switchView('my', { pushHash: false });
      return;
    }
    switchView('browse', { pushHash: false });
  }

  function applyLang() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    el.langToggle.textContent = lang === 'ar' ? 'EN' : 'AR';
    if (el.myIdBtn) el.myIdBtn.textContent = lang === 'ar' ? 'هويّتي' : 'My ID';
    updateMyTabCount();
    el.heroTitle.textContent = c('heroTitle');
    el.heroSubtitle.textContent = c('heroSub');
    el.addProfileBtn.textContent = c('addBtn');
    el.myAddBtn.textContent = c('addBtn');
    el.myTitle.textContent = c('myTitle');
    el.mySubtitle.textContent = c('mySub');
    el.search.placeholder = c('searchPlaceholder');
    el.threadBackBtn.textContent = c('backBtn');
    el.threadInput.placeholder = c('msgPlaceholder');
    el.threadSendBtn.textContent = c('sendBtn');
    el.createTitle.textContent = c('createTitle');
    el.createSubmitBtn.textContent = c('createSubmit');
    el.createCancelBtn.textContent = c('cancel');

    el.privacyPromises.innerHTML = '';
    for (const p of c('promises')) {
      const chip = document.createElement('span');
      chip.className = 'participant-chip';
      chip.textContent = p;
      el.privacyPromises.appendChild(chip);
    }
    populateCountrySelect();
  }

  function populateCountrySelect() {
    if (!el.cCountry) return;
    const prev = el.cCountry.value;
    const items = ISO_COUNTRIES.map((code) => ({
      code,
      label: getCountryName(code, lang),
    })).sort((a, b) => a.label.localeCompare(b.label, lang === 'ar' ? 'ar' : 'en'));
    el.cCountry.innerHTML = '';
    const blank = document.createElement('option');
    blank.value = '';
    blank.textContent = lang === 'ar' ? 'اختر الدولة…' : 'Select country…';
    el.cCountry.appendChild(blank);
    for (const item of items) {
      const opt = document.createElement('option');
      opt.value = item.code;
      opt.textContent = item.label;
      el.cCountry.appendChild(opt);
    }
    if (prev) el.cCountry.value = prev;
  }

  function updateCitySelect(countryCode) {
    if (!el.cCity) return;
    const code = String(countryCode || '').trim().toUpperCase();
    const isAr = lang === 'ar';
    el.cCity.innerHTML = '';
    if (!code) {
      el.cCity.disabled = true;
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = isAr ? 'اختر الدولة أولاً…' : 'Select country first…';
      el.cCity.appendChild(opt);
      return;
    }
    el.cCity.disabled = false;
    const list = CITIES_BY_COUNTRY[code] || [];
    const blank = document.createElement('option');
    blank.value = '';
    blank.textContent = isAr ? 'اختر أقرب مدينة رئيسية…' : 'Select nearest major city…';
    el.cCity.appendChild(blank);
    for (const city of list) {
      const opt = document.createElement('option');
      opt.value = city;
      opt.textContent = city;
      el.cCity.appendChild(opt);
    }
  }

  function getProfileCountryCode(p) {
    if (p && p.countryCode) return String(p.countryCode).trim().toUpperCase();
    if (p && p.country) return String(p.country).trim().toUpperCase();
    const loc = (p && (p[lang] || p.en) && (p[lang] || p.en).location) || '';
    const parts = loc.split(/[,،-]/).map((s) => s.trim()).filter(Boolean);
    return (parts.length > 1 ? parts[parts.length - 1] : parts[0] || '').toUpperCase();
  }

  function renderFilters() {
    el.genderFilters.innerHTML = '';
    for (const val of ['all', 'men', 'women']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `entry-pill${genderFilter === val ? ' is-active' : ''}`;
      btn.textContent = c(val);
      btn.addEventListener('click', () => {
        genderFilter = val;
        renderFilters();
        renderGrid();
      });
      el.genderFilters.appendChild(btn);
    }

    if (el.countryFilter) {
      const codes = new Set();
      for (const p of dataset.profiles || []) {
        if (!p || !p.waliConfirmed || !p.waliFingerprint || !p.coordinatorConfirmed || !p.coordinatorFingerprint) {
          continue;
        }
        const code = getProfileCountryCode(p);
        if (code) codes.add(code);
      }
      const sorted = Array.from(codes)
        .map((code) => ({ code, label: getCountryName(code, lang) }))
        .sort((a, b) => a.label.localeCompare(b.label, lang === 'ar' ? 'ar' : 'en'));
      el.countryFilter.innerHTML = '';
      const allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = c('allCountries');
      el.countryFilter.appendChild(allOpt);
      for (const item of sorted) {
        const opt = document.createElement('option');
        opt.value = item.code;
        opt.textContent = item.label;
        el.countryFilter.appendChild(opt);
      }
      el.countryFilter.value = sorted.some((it) => it.code === countryFilter) ? countryFilter : 'all';
    }

    if (el.cityFilter) {
      if (countryFilter === 'all') {
        el.cityFilter.hidden = true;
        cityFilter = 'all';
      } else {
        const cities = new Set();
        for (const p of dataset.profiles || []) {
          if (!p || !p.waliConfirmed || !p.waliFingerprint || !p.coordinatorConfirmed || !p.coordinatorFingerprint) {
            continue;
          }
          if (getProfileCountryCode(p) !== countryFilter) continue;
          if (p.city) cities.add(String(p.city).trim());
        }
        const sortedCities = Array.from(cities).sort((a, b) => a.localeCompare(b));
        el.cityFilter.innerHTML = '';
        const allOpt = document.createElement('option');
        allOpt.value = 'all';
        allOpt.textContent = c('allCities');
        el.cityFilter.appendChild(allOpt);
        for (const ct of sortedCities) {
          const opt = document.createElement('option');
          opt.value = ct.toLowerCase();
          opt.textContent = ct;
          el.cityFilter.appendChild(opt);
        }
        el.cityFilter.hidden = sortedCities.length === 0;
        el.cityFilter.value = sortedCities.some((ct) => ct.toLowerCase() === cityFilter) ? cityFilter : 'all';
      }
    }
  }

  function renderGrid() {
    const q = searchQuery.trim().toLowerCase();
    const list = (dataset.profiles || []).filter((p) => {
      if (!p || !p.waliConfirmed || !p.waliFingerprint) return false;
      if (!p.coordinatorConfirmed || !p.coordinatorFingerprint) return false;
      if (genderFilter !== 'all' && (p.gender || 'men') !== genderFilter) return false;
      const pCode = getProfileCountryCode(p);
      if (countryFilter !== 'all' && pCode !== countryFilter) return false;
      if (cityFilter !== 'all' && String(p.city || '').trim().toLowerCase() !== cityFilter) return false;
      if (!q) return true;
      const loc = p[lang] || p.en;
      const cnEn = getCountryName(pCode, 'en');
      const cnAr = getCountryName(pCode, 'ar');
      const hay = `${loc.name} ${p.city || ''} ${p.country || ''} ${cnEn} ${cnAr} ${loc.location} ${loc.origin} ${loc.profession} ${loc.summary} ${p.vouchedBy || ''}`.toLowerCase();
      return hay.includes(q);
    });

    el.grid.innerHTML = '';
    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'media-empty';
      empty.textContent = c('noResults');
      el.grid.appendChild(empty);
      return;
    }

    for (const p of list) {
      const loc = p[lang] || p.en;
      const card = document.createElement('article');
      card.className = 'intro-card';

      const top = document.createElement('div');
      top.className = 'intro-top';
      const head = document.createElement('div');
      const name = document.createElement('h2');
      name.className = 'intro-name';
      name.textContent = `${loc.name} · ${p.age} ${c('yearsOld')}`;
      const meta = document.createElement('div');
      meta.className = 'intro-meta';
      const locLabel = lang === 'ar' ? 'الموقع' : 'Location';
      const relocLabel = lang === 'ar' ? 'الانتقال' : 'Open to relocate';
      const showOrigin =
        loc.origin && loc.origin.trim().toLowerCase() !== String(loc.location || '').trim().toLowerCase();
      meta.textContent = showOrigin
        ? `${locLabel}: ${loc.location} · ${relocLabel}: ${loc.origin}`
        : `${locLabel}: ${loc.location}`;
      head.append(name, meta);
      top.appendChild(head);

      if (p.anonymous || p.gender === 'women') {
        const ab = document.createElement('span');
        ab.className = 'privacy-badge';
        ab.textContent = c('anonBadge');
        top.appendChild(ab);
      }

      const prof = document.createElement('div');
      prof.className = 'intro-prof';
      prof.textContent = loc.profession;

      const summary = document.createElement('p');
      summary.className = 'intro-summary';
      summary.textContent = loc.summary;

      const trust = document.createElement('div');
      trust.className = 'privacy-promises';
      trust.style.marginTop = '0';

      const coordChip = document.createElement('span');
      coordChip.className = 'trust-tier-badge is-trusted';
      coordChip.textContent =
        lang === 'ar'
          ? `✓ الموثّق: ${p.coordinatorName || p.vouchedBy}`
          : `✓ Voucher: ${p.coordinatorName || p.vouchedBy}`;
      trust.appendChild(coordChip);

      const waliChip = document.createElement('span');
      waliChip.className = 'trust-tier-badge is-trusted';
      waliChip.textContent =
        lang === 'ar'
          ? `✓ الولي: ${p.waliName || 'موقّع'}`
          : `✓ Wali: ${p.waliName || 'Signed'}`;
      trust.appendChild(waliChip);

      const actions = document.createElement('div');
      actions.className = 'intro-actions';
      const inqBtn = document.createElement('button');
      inqBtn.type = 'button';
      inqBtn.className = 'btn btn-primary small-btn';
      inqBtn.textContent = p.anonymous || p.gender === 'women' ? c('requestFamilyBtn') : c('messageBtn');
      inqBtn.addEventListener('click', () => openInquiryModal(p, loc));
      actions.appendChild(inqBtn);

      card.append(top, prof, summary, trust, actions);
      el.grid.appendChild(card);
    }
  }

  function renderMyThreads() {
    el.myThreadsList.innerHTML = '';
    if (myThreads.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'media-empty';
      empty.textContent = c('myEmpty');
      el.myThreadsList.appendChild(empty);
      return;
    }

    const sorted = [...myThreads].sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
    for (const th of sorted) {
      const row = document.createElement('div');
      row.className = 'my-row';
      row.addEventListener('click', () => {
        activeThreadId = th.id;
        switchView('thread');
      });

      const main = document.createElement('div');
      main.className = 'my-row-main';
      const title = document.createElement('div');
      title.className = 'my-row-title';
      title.textContent = th.title;
      const sub = document.createElement('div');
      sub.className = 'my-row-sub';
      sub.textContent = `${(th.messages || []).length} entries · ${formatTime(th.updatedAt || th.createdAt)}`;

      const badges = document.createElement('div');
      badges.className = 'my-row-badges';

      if (th.isMatchChat) {
        const bMatch = document.createElement('span');
        const accepted = th.matchStatus === 'active' || (th.messages || []).length > 1;
        bMatch.className = `trust-tier-badge ${accepted ? 'is-trusted' : 'is-unvouched'}`;
        bMatch.textContent = accepted
          ? lang === 'ar'
            ? '👥 محادثة ثلاثية نشطة (مع الولي)'
            : '👥 3-Person Chat Active (with Wali)'
          : lang === 'ar'
            ? '⏳ بانتظار قبول العائلة'
            : '⏳ Waiting for family to accept';
        badges.appendChild(bMatch);
      } else {
        const m = th.introMeta || {};
        const bWali = document.createElement('span');
        bWali.className = `trust-tier-badge ${m.waliConfirmed ? 'is-trusted' : 'is-unvouched'}`;
        bWali.textContent = m.waliConfirmed
          ? `${c('waliSigned')} ${m.waliName}`
          : lang === 'ar'
            ? '⏳ بانتظار الولي'
            : '⏳ Waiting for Wali';
        badges.appendChild(bWali);

        const bCoord = document.createElement('span');
        bCoord.className = `trust-tier-badge ${m.coordinatorConfirmed ? 'is-trusted' : 'is-unvouched'}`;
        bCoord.textContent = m.coordinatorConfirmed
          ? `${c('voucherSigned')} ${m.coordinatorName}`
          : lang === 'ar'
            ? '⏳ بانتظار الموثّق'
            : '⏳ Waiting for Voucher';
        badges.appendChild(bCoord);

        if (th.listedOnBoard) {
          const bLive = document.createElement('span');
          bLive.className = 'trust-tier-badge is-trusted';
          bLive.textContent = lang === 'ar' ? '✓ منشور' : '✓ Live';
          badges.appendChild(bLive);
        }

        const inqCount = Array.isArray(th.donorInbox) ? th.donorInbox.length : 0;
        if (inqCount > 0) {
          const bInq = document.createElement('span');
          bInq.className = 'participant-chip';
          bInq.textContent = `📥 ${inqCount}`;
          badges.appendChild(bInq);
        }
      }

      main.append(title, sub, badges);
      row.appendChild(main);
      el.myThreadsList.appendChild(row);
    }
  }

  async function renderActiveThread() {
    const thread = getActiveThread();
    if (!thread) {
      switchView('my');
      return;
    }

    const isAr = lang === 'ar';
    const myId = await loadStoredIdentity();
    const myFp = myId ? myId.fingerprint : '';
    const waliFp = thread.isMatchChat
      ? thread.waliFingerprint || ''
      : (thread.introMeta && thread.introMeta.waliFingerprint) || '';
    const ownerFp = thread.isMatchChat
      ? thread.ownerFingerprint || ''
      : (thread.messages[0] && thread.messages[0].author && thread.messages[0].author.fingerprint) || '';
    const isFamilyMember = Boolean(myFp && ((waliFp && myFp === waliFp) || (ownerFp && myFp === ownerFp)));
    const canDeleteThread = Boolean(
      thread.closedByWali ||
      thread.coordinatorSnapshotOnly ||
      (!waliFp && !thread.isMatchChat) ||
      isFamilyMember
    );
    if (el.threadDeleteBtn) {
      el.threadDeleteBtn.hidden = !canDeleteThread;
    }

    el.threadTitle.textContent = thread.title;
    el.threadSubtitle.textContent = isAr
      ? `سجل محمي · ${(thread.messages || []).length} إدخالات`
      : `Tamper-proof record · ${(thread.messages || []).length} entries`;

    // Verify hash chain and update pill directly under subtitle
    el.threadVerifiedPill.classList.remove('is-broken');
    el.threadVerifiedPill.textContent = c('verifiedOk');
    window.ThreadsChain.verifyThreadChain(thread)
      .then((res) => {
        if (activeThreadId !== thread.id) return;
        if (res.valid) {
          el.threadVerifiedPill.classList.remove('is-broken');
          el.threadVerifiedPill.textContent = c('verifiedOk');
        } else {
          el.threadVerifiedPill.classList.add('is-broken');
          el.threadVerifiedPill.textContent = c('verifiedBad');
        }
      })
      .catch(() => {});

    // Simple 2-button action row for profile threads, or 3-person participant strip for match chats
    el.threadActionRow.innerHTML = '';
    const m = thread.introMeta || {};
    if (thread.isMatchChat) {
      el.threadActionRow.hidden = false;
      const chip = document.createElement('span');
      const accepted = thread.matchStatus === 'active' || (thread.messages || []).length > 1;
      const closed = Boolean(thread.closedByWali);
      chip.className = `trust-tier-badge ${closed ? 'is-unvouched' : accepted ? 'is-trusted' : 'is-unvouched'}`;
      const participantsText = Array.isArray(thread.matchParticipants) && thread.matchParticipants.length > 0
        ? thread.matchParticipants.join(' · ')
        : thread.title;
      chip.textContent = closed
        ? isAr
          ? `🔒 تم إغلاق المحادثة من قِبل ${thread.closedByWaliName || 'العائلة'} — نسخة محلية للقراءة فقط`
          : `🔒 Closed by ${thread.closedByWaliName || 'Family'} — read-only local snapshot`
        : accepted
          ? isAr
            ? `👥 محادثة ثلاثية مشفّرة: ${participantsText}`
            : `👥 3-Person Encrypted Chat: ${participantsText}`
          : isAr
            ? '⏳ تم إرسال الطلب — بانتظار قبول العائلة لفتح المحادثة الثلاثية'
            : '⏳ Request sent — waiting for family & Wali to accept';
      el.threadActionRow.appendChild(chip);

      if (accepted && !closed) {
        const ruleChip = document.createElement('span');
        ruleChip.className = 'participant-chip';
        ruleChip.textContent = isAr
          ? '🛡️ صاحب الملف أو الولي يمكنه إغلاق المحادثة (تبقى جميع الرسائل السابقة ظاهرة)'
          : '🛡️ Person or Wali can close this chat (all prior messages stay visible)';
        el.threadActionRow.appendChild(ruleChip);
      }
    } else if (!thread.coordinatorSnapshotOnly) {
      el.threadActionRow.hidden = false;
      if (m.waliConfirmed) {
        const chip = document.createElement('span');
        chip.className = 'trust-tier-badge is-trusted';
        chip.textContent = `${c('waliSigned')} ${m.waliName}`;
        el.threadActionRow.appendChild(chip);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'intro-step-btn';
        btn.textContent = c('sendWali');
        btn.addEventListener('click', () => handleShareInvite('wali'));
        el.threadActionRow.appendChild(btn);
      }

      if (m.coordinatorConfirmed) {
        const chip = document.createElement('span');
        chip.className = 'trust-tier-badge is-trusted';
        chip.textContent = `${c('voucherSigned')} ${m.coordinatorName}`;
        el.threadActionRow.appendChild(chip);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'intro-step-btn';
        btn.textContent = c('sendVoucher');
        btn.addEventListener('click', () => handleShareInvite('voucher'));
        el.threadActionRow.appendChild(btn);
      }

      if (thread.listedOnBoard && thread.deleteToken && isFamilyMember) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-ghost small-btn';
        delBtn.style.color = 'var(--danger)';
        delBtn.style.marginInlineStart = 'auto';
        delBtn.textContent = isAr ? 'إلغاء النشر وإغلاق' : 'Unlist & Close';
        delBtn.addEventListener('click', () => handleUnlistProfile(thread));
        el.threadActionRow.appendChild(delBtn);
      }
    } else {
      el.threadActionRow.hidden = true;
    }

    // Verification banner for invited Wali or Voucher
    if (thread.waliInvited && !thread.waliConfirmedByMe) {
      el.threadVerifyBanner.hidden = false;
      el.threadVerifyText.textContent = isAr
        ? '👨‍👩‍👧 تمت دعوتك للتوقيع كولي أمر / عائلة. راجع البطاقة ثم اضغط «تأكيد وتوقيع».'
        : '👨‍👩‍👧 You were invited to sign as Wali / Family. Review the card and tap "Confirm & Sign".';
      el.threadVerifyBtn.textContent = isAr ? '✓ تأكيد وتوقيع' : '✓ Confirm & Sign';
    } else if (thread.vouchInvited && !thread.vouchedByMe) {
      el.threadVerifyBanner.hidden = false;
      el.threadVerifyText.textContent = isAr
        ? '🛡️ لقطة توثيق للموثّق فقط — تظهر البطاقة #1 فقط (الرسائل الخاصة بين الطرفين معزولة تماماً). اضغط «توثيق ونشر الملف».'
        : '🛡️ Voucher Verification Snapshot — Only Card #1 is shown (private family messages are never shared with you). Tap "Verify & List Profile".';
      el.threadVerifyBtn.textContent = isAr ? '✓ توثيق ونشر الملف' : '✓ Verify & List Profile';
    } else {
      el.threadVerifyBanner.hidden = true;
    }

    // Hide composer on Voucher snapshot-only view or threads closed by Wali
    el.threadComposer.hidden = Boolean(thread.coordinatorSnapshotOnly || thread.closedByWali);

    // Incoming family inquiries (only for Person + Wali, never Voucher)
    const inbox = !thread.coordinatorSnapshotOnly && Array.isArray(thread.donorInbox) ? thread.donorInbox : [];
    if (inbox.length > 0) {
      el.threadInquiriesBox.hidden = false;
      el.threadInquiriesSummary.textContent = isAr
        ? `📥 طلبات التعارف الواردة (${inbox.length})`
        : `📥 Incoming Family Inquiries (${inbox.length})`;
      el.threadInquiriesList.innerHTML = '';
      for (const item of inbox) {
        const row = document.createElement('div');
        row.className = 'donor-inbox-item';
        row.style.display = 'flex';
        row.style.flexDirection = 'column';
        row.style.gap = '6px';
        const hdr = document.createElement('div');
        hdr.className = 'donor-inbox-meta';
        hdr.textContent = `${item.senderName || 'Inquiry'} · ${formatTime(item.receivedAt || item.createdAt)}`;
        const body = document.createElement('div');
        body.className = 'donor-inbox-text';
        body.textContent = item.text;
        row.append(hdr, body);

        if (item.matchSync && item.matchSync.channelId && item.matchSync.syncKey) {
          const existingMatch = myThreads.find((x) => x.id === item.matchThreadId);
          const chatBtn = document.createElement('button');
          chatBtn.type = 'button';
          chatBtn.className = 'btn btn-primary small-btn';
          chatBtn.style.alignSelf = 'flex-start';
          chatBtn.textContent = existingMatch
            ? isAr
              ? 'فتح المحادثة الثلاثية ←'
              : 'Open 3-Person Chat →'
            : isAr
              ? `قبول وبدء محادثة ثلاثية مع ${item.senderName || ''}`
              : `Start 3-Person Chat with ${item.senderName || 'Sender'}`;
          chatBtn.addEventListener('click', () => handleAcceptInquiry(thread, item));
          row.appendChild(chatBtn);
        }

        el.threadInquiriesList.appendChild(row);
      }
    } else {
      el.threadInquiriesBox.hidden = true;
    }

    // Render messages
    el.threadMessages.innerHTML = '';
    for (const msg of thread.messages || []) {
      const card = document.createElement('div');
      const isMine = myFp && msg.author && msg.author.fingerprint === myFp;
      card.className = `msg-card${msg.kind === 'cosign' ? ' is-cosign' : msg.kind === 'system' ? ' is-system' : isMine ? ' is-mine' : ''}`;

      if (msg.author && msg.author.displayName && msg.kind !== 'system') {
        const auth = document.createElement('div');
        auth.className = 'msg-author';
        auth.textContent = msg.author.displayName;
        card.appendChild(auth);
      }

      const txt = document.createElement('div');
      txt.textContent = msg.text || '';
      card.appendChild(txt);

      const meta = document.createElement('div');
      meta.className = 'msg-meta';
      meta.textContent = `${msg.index ? `#${msg.index} · ` : ''}${formatTime(msg.createdAt)}`;
      card.appendChild(meta);

      el.threadMessages.appendChild(card);
    }
    el.threadMessages.scrollTop = el.threadMessages.scrollHeight;
  }

  async function handleCreateSubmit(e) {
    e.preventDefault();
    const postedBy = el.cPostedBy.value;
    const gender = el.cGender.value === 'women' ? 'women' : 'men';
    const nameVal = el.cName.value.trim();
    const ageVal = el.cAge.value.trim();
    const countryCode = el.cCountry.value.trim().toUpperCase();
    const countryEn = getCountryName(countryCode, 'en');
    const countryAr = getCountryName(countryCode, 'ar');
    const cityVal = el.cCity.value.trim();
    const locationEn = `${cityVal}, ${countryEn}`;
    const locationAr = `${cityVal}، ${countryAr}`;
    const relocVal = el.cReloc.value.trim();
    const profVal = el.cProf.value.trim();
    const valuesVal = el.cValues.value.trim();
    const waliVal = '';
    const coordVal = '';
    if (!nameVal || !ageVal || !countryCode || !cityVal || !profVal || !valuesVal) return;

    el.createModal.hidden = true;
    await requireNamedIdentity(async (identity) => {
      const now = Date.now();
      const threadId = createId();
      const listingId = `intro-${threadId.slice(0, 8)}`;

      const cardText =
        `--- Family Introduction (Card #1) ---\n` +
        `Posted By: ${postedBy}\n` +
        `Type: ${gender === 'women' ? 'Woman (Anonymous)' : 'Man'}\n` +
        `Name / Code: ${nameVal}\n` +
        `Age: ${ageVal}\n` +
        `City: ${cityVal}\n` +
        `Country: ${countryEn} (${countryCode})\n` +
        `Relocation: ${relocVal}\n` +
        `Education & Profession: ${profVal}\n` +
        `Values & Expectations: ${valuesVal}` +
        (waliVal ? `\nWali / Family: ${waliVal}` : '') +
        (coordVal ? `\nVoucher / Coordinator: ${coordVal}` : '');

      const thread = {
        id: threadId,
        title: `${nameVal} · ${cityVal}, ${countryEn}`,
        color: '#e11d48',
        verifiable: true,
        listingCategory: 'intro',
        listingId,
        listedOnBoard: false,
        createdAt: now,
        updatedAt: now,
        messages: [],
        anchors: [],
      };
      thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);

      const firstNode = await window.ThreadsChain.createSignedNode({
        thread,
        identity,
        text: cardText,
        attachments: [],
        kind: 'message',
        id: createId(),
      });
      thread.messages.push(firstNode);

      const creatorVoucher = await findTrustedVoucher(identity.fingerprint);
      const coordinatorConfirmed = Boolean(creatorVoucher);
      const coordinatorLabel = creatorVoucher ? creatorVoucher.name || identity.displayName : coordVal;

      let inquiryChannelId = '';
      let inquiryKey = '';
      try {
        await window.ThreadsSync.ensureThreadSyncMeta(thread, DEFAULT_RELAY_URL);
        if (!thread.sync.inquiryKey) {
          thread.sync.inquiryKey = window.ThreadsCrypto.generateSyncKeyB64Url();
        }
        inquiryChannelId = thread.sync.channelId || '';
        inquiryKey = thread.sync.inquiryKey || '';
      } catch {
        // offline fallback
      }

      thread.introMeta = {
        gender,
        coordinatorName: coordinatorLabel,
        coordinatorConfirmed,
        coordinatorFingerprint: coordinatorConfirmed ? identity.fingerprint : '',
        waliName: waliVal,
        waliConfirmed: false,
        waliFingerprint: '',
      };

      const deleteToken = window.ThreadsCrypto.generateSyncKeyB64Url();
      const deleteTokenHash = await window.ThreadsCrypto.sha256Hex(deleteToken);
      thread.deleteToken = deleteToken;

      thread.pendingIntroItem = {
        id: listingId,
        gender,
        anonymous: gender === 'women',
        city: cityVal,
        country: countryEn,
        countryCode,
        age: ageVal,
        coordinatorName: coordinatorLabel,
        coordinatorConfirmed,
        coordinatorFingerprint: coordinatorConfirmed ? identity.fingerprint : '',
        vouchedBy: coordinatorLabel || 'Pending Voucher',
        waliName: waliVal,
        waliConfirmed: false,
        waliRequired: true,
        voucherFingerprint: coordinatorConfirmed ? identity.fingerprint : '',
        signerFingerprint: identity.fingerprint,
        deleteTokenHash,
        timestamped: true,
        ...(inquiryChannelId && inquiryKey ? { inquiryChannelId, inquiryKey } : {}),
        en: { name: nameVal, location: locationEn, origin: relocVal, profession: profVal, summary: valuesVal },
        ar: { name: nameVal, location: locationAr, origin: relocVal, profession: profVal, summary: valuesVal },
      };

      const isAr = lang === 'ar';
      const notice = await window.ThreadsChain.createSignedNode({
        thread,
        identity,
        text: coordinatorConfirmed
          ? isAr
            ? '⏳ تم حفظ الملف (لم يُنشر بعد). اضغط «إرسال للولي للتوقيع» بالأعلى لإتمام النشر.'
            : '⏳ Profile saved (not listed yet). Tap "Send to Wali to Sign" above to publish.'
          : isAr
            ? '⏳ تم حفظ الملف (لم يُنشر بعد). للنشر، اضغط «إرسال للولي للتوقيع» و«إرسال للموثّق للتوقيع» بالأعلى.'
            : '⏳ Profile saved (not listed yet). To list it, tap "Send to Wali to Sign" and "Send to Voucher to Sign" above.',
        attachments: [],
        kind: 'system',
        id: createId(),
      });
      thread.messages.push(notice);
      thread.updatedAt = notice.createdAt;

      myThreads.unshift(thread);
      activeThreadId = thread.id;
      saveMyThreads();
      if (thread.sync) {
        window.ThreadsSync.pushThread(thread).catch(() => {});
      }
      el.createForm.reset();
      switchView('thread');
      showToast(isAr ? '✓ تم إنشاء المحادثة الخاصة!' : '✓ Private family thread created!');
    });
  }

  async function handleShareInvite(role) {
    const thread = getActiveThread();
    if (!thread) return;
    const isAr = lang === 'ar';
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    let inviteLink = '';

    if (role === 'voucher') {
      // Snapshot of Node #1 ONLY — never shares syncKey, writeToken, or private messages!
      const snapshotThread = {
        id: thread.id,
        title: thread.title,
        color: thread.color,
        verifiable: true,
        genesisHash: thread.genesisHash,
        createdAt: thread.createdAt,
        updatedAt: thread.messages[0] ? thread.messages[0].createdAt : thread.createdAt,
        listingCategory: 'intro',
        listingId: thread.listingId,
        listedOnBoard: false,
        introMeta: thread.introMeta,
        pendingIntroItem: thread.pendingIntroItem,
        coordinatorSnapshotOnly: true,
        anchors: [],
        messages: thread.messages.slice(0, 1),
      };
      try {
        const enc = await window.ThreadsChain.encodeThreadForLink(snapshotThread);
        if (enc && enc.fitsInUrl && enc.encoded) {
          inviteLink = `${baseUrl}#record=${enc.encoded}&vouch=1`;
        }
      } catch {
        inviteLink = '';
      }
    } else {
      try {
        await window.ThreadsSync.ensureThreadSyncMeta(thread, DEFAULT_RELAY_URL);
        await window.ThreadsSync.pushThread(thread);
        saveMyThreads();
        const liveUrl = window.ThreadsSync.createLiveActionLink(baseUrl, thread, { includeWrite: true });
        if (liveUrl) inviteLink = `${liveUrl}&wali=1`;
      } catch {
        inviteLink = '';
      }
    }

    if (!inviteLink) {
      showToast(isAr ? 'تعذّر إنشاء الرابط — تأكد من الاتصال.' : 'Could not create link — check connection.');
      return;
    }

    const msg =
      role === 'voucher'
        ? isAr
          ? `مرحباً، أحتاج توثيقك كموثّق/منسّق معتمد لملف التعارف "${thread.title}". افتح الرابط واضغط «توثيق ونشر الملف» (الرسائل الخاصة معزولة):\n${inviteLink}`
          : `Hi, could you please verify & vouch for "${thread.title}" on Family Introductions? Open this link and tap "Verify & List Profile" (private messages are never shared):\n${inviteLink}`
        : isAr
          ? `مرحباً، تمت دعوتك للتوقيع كولي أمر / عائلة على ملف التعارف "${thread.title}". افتح الرابط واضغط «تأكيد وتوقيع»:\n${inviteLink}`
          : `Hi, you are invited to sign as Wali / Family on "${thread.title}". Open this private link and tap "Confirm & Sign":\n${inviteLink}`;

    if (navigator.share) {
      try {
        await navigator.share({ title: thread.title, text: msg, url: inviteLink });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(msg);
      showToast(
        role === 'voucher'
          ? isAr
            ? '✓ تم نسخ رابط التوثيق — أرسله للموثّق عبر واتساب!'
            : '✓ Voucher link copied — paste into WhatsApp!'
          : isAr
            ? '✓ تم نسخ رابط الولي — أرسله عبر واتساب!'
            : '✓ Wali link copied — paste into WhatsApp!',
        4500
      );
    } catch {
      window.prompt(isAr ? 'انسخ الرابط:' : 'Copy link:', msg);
    }
  }

  async function handleConfirmSign() {
    const thread = getActiveThread();
    if (!thread) return;
    await requireNamedIdentity(async (identity) => {
      const isAr = lang === 'ar';
      const node = await window.ThreadsChain.createSignedNode({
        thread,
        identity,
        text: `Signed off on this profile up to entry #${thread.messages.length}`,
        attachments: [],
        kind: 'cosign',
        id: createId(),
      });
      thread.messages.push(node);
      thread.updatedAt = node.createdAt;
      thread.introMeta = { ...(thread.introMeta || {}) };

      const signerLabel = identity.role ? `${identity.displayName} (${identity.role})` : identity.displayName;
      const trustedVoucher = await findTrustedVoucher(identity.fingerprint);
      let toastMsg = isAr ? `✓ تم التوقيع باسم ${identity.displayName}` : `✓ Signed as ${identity.displayName}`;

      if (trustedVoucher) {
        thread.vouchedByMe = true;
        thread.introMeta.coordinatorConfirmed = true;
        thread.introMeta.coordinatorName = trustedVoucher.name || signerLabel;
        thread.introMeta.coordinatorFingerprint = identity.fingerprint;
      } else if (thread.vouchInvited && !thread.introMeta.coordinatorConfirmed) {
        thread.vouchedByMe = true;
        toastMsg = isAr
          ? `⚠ معرّفك (${identity.fingerprint}) غير مسجّل بعد في قائمة الموثّقين — لا يمكن النشر قبل تسجيله.`
          : `⚠ Your ID (${identity.fingerprint}) is not registered as a Trusted Voucher yet — cannot publish until registered.`;
      }

      if (thread.waliInvited && !thread.introMeta.waliConfirmed) {
        thread.waliConfirmedByMe = true;
        thread.introMeta.waliConfirmed = true;
        thread.introMeta.waliName = signerLabel;
        thread.introMeta.waliFingerprint = identity.fingerprint;
      }

      const readyToPublish =
        Boolean(thread.introMeta.waliConfirmed) &&
        Boolean(thread.introMeta.waliFingerprint) &&
        Boolean(thread.introMeta.coordinatorConfirmed) &&
        Boolean(thread.introMeta.coordinatorFingerprint);

      if (readyToPublish && thread.pendingIntroItem && !thread.listedOnBoard) {
        const finalItem = {
          ...thread.pendingIntroItem,
          waliConfirmed: true,
          waliName: thread.introMeta.waliName,
          waliFingerprint: thread.introMeta.waliFingerprint,
          coordinatorConfirmed: true,
          coordinatorName: thread.introMeta.coordinatorName,
          coordinatorFingerprint: thread.introMeta.coordinatorFingerprint,
          vouchedBy: thread.introMeta.coordinatorName,
          voucherFingerprint: thread.introMeta.coordinatorFingerprint,
        };
        try {
          const pRes = await fetch(`${DEFAULT_RELAY_URL}/board/intros`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ item: finalItem }),
          });
          if (pRes.ok) {
            thread.listedOnBoard = true;
            delete thread.pendingIntroItem;
            toastMsg = isAr
              ? '✓ تم التوثيق والنشر في قائمة التعارف العائلي!'
              : '✓ Verified & published to Family Introductions!';
            await fetchRemoteProfiles();
            renderGrid();
          }
        } catch {
          // ignore offline
        }
      }

      saveMyThreads();
      if (thread.sync && !thread.coordinatorSnapshotOnly) {
        window.ThreadsSync.pushThread(thread).catch(() => {});
      }
      renderActiveThread();
      showToast(toastMsg, 5000);
    });
  }

  async function handleSendMessage(e) {
    e.preventDefault();
    const thread = getActiveThread();
    if (!thread || thread.coordinatorSnapshotOnly) return;
    const text = el.threadInput.value.trim();
    if (!text) return;
    el.threadInput.value = '';
    await requireNamedIdentity(async (identity) => {
      const node = await window.ThreadsChain.createSignedNode({
        thread,
        identity,
        text,
        attachments: [],
        kind: 'message',
        id: createId(),
      });
      thread.messages.push(node);
      thread.updatedAt = node.createdAt;
      saveMyThreads();
      if (thread.sync) {
        window.ThreadsSync.pushThread(thread).catch(() => {});
      }
      renderActiveThread();
    });
  }

  async function handleHashInvite() {
    const hash = window.location.hash || '';
    const liveMatch = hash.match(/[#&]live=([^&]+)/);
    const recMatch = hash.match(/[#&]record=([^&]+)/);
    if (!liveMatch && !recMatch) return;

    const isLive = Boolean(liveMatch);
    const encoded = isLive ? liveMatch[1] : recMatch[1];
    const isWaliInvite = /[&#]wali=1\b/.test(hash);
    const isVouchInvite = /[&#]vouch=1\b/.test(hash);

    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, '', window.location.pathname);
    }

    try {
      const bundle = isLive
        ? await window.ThreadsSync.joinFromLiveLink(encoded)
        : await window.ThreadsChain.decodeThreadFromLink(encoded);
      const res = await window.ThreadsChain.validateIncomingSignedThread(bundle, myThreads);
      const t = res.thread;
      if (isLive && bundle.thread && bundle.thread.sync) t.sync = bundle.thread.sync;
      if (bundle.thread) {
        if (bundle.thread.listingId) t.listingId = bundle.thread.listingId;
        if (bundle.thread.listingCategory) t.listingCategory = bundle.thread.listingCategory;
        if (bundle.thread.introMeta) t.introMeta = bundle.thread.introMeta;
        if (bundle.thread.pendingIntroItem) t.pendingIntroItem = bundle.thread.pendingIntroItem;
        if (bundle.thread.deleteToken && !bundle.thread.coordinatorSnapshotOnly) {
          t.deleteToken = bundle.thread.deleteToken;
        }
        if (bundle.thread.listedOnBoard !== undefined) t.listedOnBoard = bundle.thread.listedOnBoard;
        if (bundle.thread.coordinatorSnapshotOnly) t.coordinatorSnapshotOnly = true;
      }
      if (isWaliInvite) t.waliInvited = true;
      if (isVouchInvite) t.vouchInvited = true;

      const idx = myThreads.findIndex((x) => x.id === t.id);
      if (idx >= 0) myThreads[idx] = t;
      else myThreads.unshift(t);
      activeThreadId = t.id;
      saveMyThreads();
      switchView('thread');
    } catch (err) {
      showToast((err && err.message) || 'Could not open invite link');
    }
  }

  async function pollSyncedThreads() {
    if (syncInFlight || document.visibilityState !== 'visible') return;
    const synced = myThreads.filter((t) => t.verifiable && t.sync && !t.coordinatorSnapshotOnly);
    if (synced.length === 0) return;
    syncInFlight = true;
    try {
      let changed = false;
      for (const thread of synced) {
        // Check if Voucher published this profile via snapshot
        if (thread.pendingIntroItem && !thread.listedOnBoard && thread.listingId) {
          try {
            const bRes = await fetch(`${DEFAULT_RELAY_URL}/board/intros?_=${Date.now()}`, { cache: 'no-store' });
            if (bRes.ok) {
              const bData = await bRes.json();
              const match = Array.isArray(bData.items)
                ? bData.items.find((it) => it && it.id === thread.listingId && it.coordinatorConfirmed)
                : null;
              if (match) {
                thread.introMeta = {
                  ...(thread.introMeta || {}),
                  coordinatorConfirmed: true,
                  coordinatorName: match.coordinatorName || 'Voucher',
                  coordinatorFingerprint: match.coordinatorFingerprint || '',
                };
                thread.listedOnBoard = true;
                delete thread.pendingIntroItem;
                changed = true;
                showToast(`✓ Profile verified & published by ${thread.introMeta.coordinatorName}!`, 5000);
              }
            }
          } catch {
            // ignore
          }
        }

        // Pull private family inquiries
        if (thread.sync.writeToken && window.ThreadsSync.pullInboxInquiries) {
          try {
            const items = await window.ThreadsSync.pullInboxInquiries(thread);
            const prevLen = Array.isArray(thread.donorInbox) ? thread.donorInbox.length : 0;
            if (items.length !== prevLen) {
              thread.donorInbox = items;
              changed = true;
            }
          } catch {
            // ignore
          }
        }

        // Pull live family messages / Wali signature / accepted 3-person match chats
        try {
          const pullRes = await window.ThreadsSync.pullThread(thread);
          if (pullRes && pullRes.changed && pullRes.bundle) {
            const merged = await window.ThreadsChain.validateIncomingSignedThread(pullRes.bundle, myThreads);
            if (merged.action === 'merge') {
              merged.thread.sync = { ...thread.sync, lastVersion: pullRes.version || thread.sync.lastVersion };
              if (merged.thread.isMatchChat && (merged.thread.messages || []).length > 1) {
                merged.thread.matchStatus = 'active';
              }
              if (pullRes.bundle.thread) {
                if (pullRes.bundle.thread.waliFingerprint) {
                  merged.thread.waliFingerprint = pullRes.bundle.thread.waliFingerprint;
                }
                if (pullRes.bundle.thread.ownerFingerprint) {
                  merged.thread.ownerFingerprint = pullRes.bundle.thread.ownerFingerprint;
                }
                if (pullRes.bundle.thread.waliName) {
                  merged.thread.waliName = pullRes.bundle.thread.waliName;
                }
                if (Array.isArray(pullRes.bundle.thread.matchParticipants)) {
                  merged.thread.matchParticipants = pullRes.bundle.thread.matchParticipants;
                }
                if (pullRes.bundle.thread.closedByWali) {
                  merged.thread.closedByWali = true;
                  merged.thread.closedByWaliName = pullRes.bundle.thread.closedByWaliName || 'Wali';
                }
              }
              if (pullRes.bundle.thread && pullRes.bundle.thread.introMeta) {
                merged.thread.introMeta = { ...(thread.introMeta || {}), ...pullRes.bundle.thread.introMeta };
              }
              if (pullRes.bundle.thread && Array.isArray(pullRes.bundle.thread.acceptedMatches)) {
                merged.thread.acceptedMatches = pullRes.bundle.thread.acceptedMatches;
              }
              if (pullRes.bundle.thread && pullRes.bundle.thread.listedOnBoard) {
                merged.thread.listedOnBoard = true;
                delete merged.thread.pendingIntroItem;
              }
              const idx = myThreads.findIndex((x) => x.id === merged.thread.id);
              if (idx >= 0) myThreads[idx] = merged.thread;
              changed = true;
            }
          }
        } catch {
          // ignore
        }

        // Auto-join any 3-person match chats accepted by the other family member (Person ↔ Wali)
        if (Array.isArray(thread.acceptedMatches)) {
          for (const am of thread.acceptedMatches) {
            if (!am || !am.matchThreadId || !am.matchSync || myThreads.some((x) => x.id === am.matchThreadId)) {
              continue;
            }
            try {
              const mPull = await window.ThreadsSync.pullThread({
                verifiable: true,
                sync: { ...am.matchSync, lastVersion: 0 },
              });
              if (mPull && mPull.bundle && mPull.bundle.thread) {
                const mRes = await window.ThreadsChain.validateIncomingSignedThread(mPull.bundle, myThreads);
                const mt = mRes.thread;
                mt.sync = { ...am.matchSync, readOnly: false, lastVersion: mPull.version || 0 };
                mt.isMatchChat = true;
                mt.matchStatus = 'active';
                mt.matchParticipants = am.matchParticipants || [];
                mt.waliFingerprint = am.waliFingerprint || (thread.introMeta && thread.introMeta.waliFingerprint) || '';
                mt.ownerFingerprint = am.ownerFingerprint || (thread.messages[0] && thread.messages[0].author && thread.messages[0].author.fingerprint) || '';
                mt.waliName = am.waliName || (thread.introMeta && thread.introMeta.waliName) || '';
                myThreads.unshift(mt);
                changed = true;
                showToast(
                  lang === 'ar'
                    ? `👥 تمت إضافتك كولي إلى محادثة ثلاثية: ${mt.title}`
                    : `👥 Added to 3-person chat: ${mt.title}`,
                  5000
                );
              }
            } catch {
              // ignore
            }
          }
        }
      }
      if (changed) {
        saveMyThreads();
        if (activeView === 'thread') renderActiveThread();
        if (activeView === 'my') renderMyThreads();
      }
    } finally {
      syncInFlight = false;
    }
  }

  function openInquiryModal(profile, loc) {
    activeInquiryProfile = profile;
    const isAr = lang === 'ar';
    el.inquiryTitle.textContent = isAr ? `إرسال طلب تعارف خاص إلى ${loc.name}` : `Send Private Inquiry to ${loc.name}`;
    el.inquirySub.textContent = isAr
      ? 'لا حاجة لرقم هاتف أو بريد إلكتروني — إذا قبلت العائلة طلبك ستُفتح محادثة ثلاثية مشفّرة (أنت + الشخص + الولي) هنا تلقائياً.'
      : 'No phone number or email needed — if the family accepts, a private 3-person encrypted chat (you + person + Wali) opens here automatically.';
    el.inqNameLabel.textContent = isAr ? 'الاسم والمدينة' : 'Your Name & City';
    el.inqTextLabel.textContent = isAr
      ? 'نبذة مختصرة عنك (بدون رقم هاتف أو بريد)'
      : 'Short Introduction (no contact info needed)';
    el.inquiryCancelBtn.textContent = c('cancel');
    el.inquirySubmitBtn.textContent = isAr ? 'إرسال الطلب المشفّر' : 'Send Encrypted Request';
    el.inquirySubmitBtn.disabled = false;
    el.inqName.value = '';
    el.inqText.value = '';
    el.inquiryModal.hidden = false;
    requestAnimationFrame(() => el.inqName.focus());
  }

  async function handleAcceptInquiry(parentThread, item) {
    if (!item || !item.matchSync || !item.matchSync.channelId || !item.matchSync.syncKey) return;
    const existing = myThreads.find((x) => x.id === item.matchThreadId);
    if (existing) {
      activeThreadId = existing.id;
      switchView('thread');
      return;
    }

    await requireNamedIdentity(async (identity) => {
      const isAr = lang === 'ar';
      try {
        const pullRes = await window.ThreadsSync.pullThread({
          verifiable: true,
          sync: { ...item.matchSync, lastVersion: 0 },
        });
        if (!pullRes || !pullRes.bundle || !pullRes.bundle.thread) {
          throw new Error(isAr ? 'تعذّر فتح المحادثة الثلاثية.' : 'Could not load match thread.');
        }
        const validated = await window.ThreadsChain.validateIncomingSignedThread(pullRes.bundle, myThreads);
        const matchThread = validated.thread;
        matchThread.sync = { ...item.matchSync, readOnly: false, lastVersion: pullRes.version || 0 };
        matchThread.isMatchChat = true;
        matchThread.matchStatus = 'active';
        const waliName = (parentThread.introMeta && parentThread.introMeta.waliName) || 'Wali';
        const waliFp = (parentThread.introMeta && parentThread.introMeta.waliFingerprint) || '';
        const ownerFp = (parentThread.messages[0] && parentThread.messages[0].author && parentThread.messages[0].author.fingerprint) || '';
        const profileName = parentThread.title.split(' · ')[0] || parentThread.title;
        matchThread.waliName = waliName;
        matchThread.waliFingerprint = waliFp;
        matchThread.ownerFingerprint = ownerFp;
        matchThread.matchParticipants = [profileName, `Wali: ${waliName}`, item.senderName || 'Sender'];

        const welcomeNode = await window.ThreadsChain.createSignedNode({
          thread: matchThread,
          identity,
          text: isAr
            ? `✓ قبل ${identity.displayName} طلب التعارف — بدأت المحادثة الثلاثية المشفّرة (${matchThread.matchParticipants.join(' · ')}). ملاحظة للجميع: يمكن لصاحب الملف أو الولي (${waliName}) إغلاق المحادثة في أي وقت (مع بقاء جميع الرسائل السابقة ظاهرة كنسخة محلية للقراءة فقط).`
            : `✓ ${identity.displayName} accepted the introduction — Private 3-person encrypted chat started (${matchThread.matchParticipants.join(' · ')}). Note to all 3: Either the Person or Wali (${waliName}) can close this chat anytime (all prior messages stay visible as a read-only local snapshot).`,
          attachments: [],
          kind: 'system',
          id: createId(),
        });
        matchThread.messages.push(welcomeNode);
        matchThread.updatedAt = welcomeNode.createdAt;

        await window.ThreadsSync.pushThread(matchThread);
        myThreads.unshift(matchThread);

        // Share matchSync inside parentThread so the Wali (or Person) is automatically added to the 3-person chat!
        parentThread.acceptedMatches = Array.isArray(parentThread.acceptedMatches)
          ? parentThread.acceptedMatches.filter((x) => x && x.matchThreadId !== matchThread.id)
          : [];
        parentThread.acceptedMatches.unshift({
          matchThreadId: matchThread.id,
          matchSync: item.matchSync,
          title: matchThread.title,
          matchParticipants: matchThread.matchParticipants,
          waliName,
          waliFingerprint: waliFp,
          ownerFingerprint: ownerFp,
          acceptedBy: identity.displayName,
          acceptedAt: Date.now(),
        });
        if (parentThread.sync && !parentThread.coordinatorSnapshotOnly) {
          window.ThreadsSync.pushThread(parentThread).catch(() => {});
        }

        activeThreadId = matchThread.id;
        saveMyThreads();
        switchView('thread');
        showToast(
          isAr
            ? '✓ بدأت المحادثة الثلاثية (أنت + الولي + المُرسل)!'
            : '✓ 3-person chat started (Receiver + Wali + Sender)!',
          4500
        );
      } catch (err) {
        showToast((err && err.message) || 'Could not start 3-person chat');
      }
    });
  }

  async function handleInquirySubmit(e) {
    e.preventDefault();
    if (!activeInquiryProfile || !activeInquiryProfile.inquiryChannelId || !activeInquiryProfile.inquiryKey) return;
    const senderName = el.inqName.value.trim();
    const text = el.inqText.value.trim();
    if (!senderName || !text) return;

    const isAr = lang === 'ar';
    el.inquirySubmitBtn.disabled = true;
    el.inquirySubmitBtn.textContent = isAr ? 'جارٍ التشفير والإرسال…' : 'Encrypting & Sending…';
    try {
      // Ensure sender has a local cryptographic identity so they can chat directly once accepted
      let senderIdentity = await loadStoredIdentity();
      if (!senderIdentity) {
        senderIdentity = await window.ThreadsCrypto.generateSigningIdentity(senderName, '');
        await saveIdentity(senderIdentity);
      }

      const loc = activeInquiryProfile[lang] || activeInquiryProfile.en || { name: 'Profile' };
      const now = Date.now();
      const matchThreadId = createId();
      const matchThread = {
        id: matchThreadId,
        title: `${senderName} ↔ ${loc.name}`,
        color: '#10b981',
        verifiable: true,
        isMatchChat: true,
        matchStatus: 'pending',
        listingCategory: 'match',
        createdAt: now,
        updatedAt: now,
        messages: [],
        anchors: [],
      };
      matchThread.genesisHash = await window.ThreadsChain.computeGenesisHash(matchThread);
      const introNode = await window.ThreadsChain.createSignedNode({
        thread: matchThread,
        identity: senderIdentity,
        text,
        attachments: [],
        kind: 'message',
        id: createId(),
      });
      matchThread.messages.push(introNode);

      await window.ThreadsSync.ensureThreadSyncMeta(matchThread, DEFAULT_RELAY_URL);
      await window.ThreadsSync.pushThread(matchThread);

      const envelope = await window.ThreadsCrypto.encryptJSONWithRawKey(activeInquiryProfile.inquiryKey, {
        senderName,
        senderFp: senderIdentity.fingerprint,
        text,
        createdAt: now,
        matchThreadId: matchThread.id,
        matchSync: {
          relayUrl: matchThread.sync.relayUrl,
          channelId: matchThread.sync.channelId,
          syncKey: matchThread.sync.syncKey,
          writeToken: matchThread.sync.writeToken,
        },
      });
      const res = await fetch(`${DEFAULT_RELAY_URL}/inbox/${encodeURIComponent(activeInquiryProfile.inquiryChannelId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ envelope }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Request failed (${res.status})`);
      }

      myThreads.unshift(matchThread);
      saveMyThreads();
      el.inquiryModal.hidden = true;
      activeInquiryProfile = null;
      showToast(
        isAr
          ? '✓ تم إرسال طلبك! راقب «محادثاتي» — عند قبول العائلة ستُفتح المحادثة الثلاثية تلقائياً.'
          : '✓ Request sent! Check "My Threads" — once the family accepts, your 3-person chat opens automatically.',
        5500
      );
    } catch (err) {
      showToast((err && err.message) || 'Could not send inquiry');
    } finally {
      el.inquirySubmitBtn.disabled = false;
      el.inquirySubmitBtn.textContent = isAr ? 'إرسال الطلب المشفّر' : 'Send Encrypted Request';
    }
  }

  async function fetchRemoteProfiles() {
    let remoteProfiles = null;
    try {
      const rRes = await fetch(`${DEFAULT_RELAY_URL}/board/intros?_=${Date.now()}`, { cache: 'no-store' });
      if (rRes.ok) {
        const rData = await rRes.json();
        if (Array.isArray(rData.items)) remoteProfiles = rData.items;
      }
    } catch {
      remoteProfiles = null;
    }

    if (remoteProfiles !== null) {
      dataset = { version: 1, profiles: remoteProfiles };
      try {
        localStorage.setItem(LOCAL_INTROS_KEY, JSON.stringify(dataset));
      } catch {
        // ignore
      }
    } else {
      try {
        const raw = localStorage.getItem(LOCAL_INTROS_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        dataset = parsed && Array.isArray(parsed.profiles) ? parsed : { version: 1, profiles: [] };
      } catch {
        dataset = { version: 1, profiles: [] };
      }
    }
  }

  async function handleUnlistProfile(thread, { skipConfirm = false } = {}) {
    if (!thread || !thread.listingId || !thread.deleteToken) return false;
    const isAr = lang === 'ar';
    if (!skipConfirm) {
      const ok = window.confirm(
        isAr
          ? `هل تريد حذف ملف "${thread.title}" من قائمة التعارف العائلي؟`
          : `Delete "${thread.title}" from the public Family Introductions list?`
      );
      if (!ok) return false;
    }
    try {
      const res = await fetch(`${DEFAULT_RELAY_URL}/board/intros/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: thread.listingId, deleteToken: thread.deleteToken }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Delete failed (${res.status})`);
      }
      thread.listedOnBoard = false;
      saveMyThreads();
      if (thread.sync && !thread.coordinatorSnapshotOnly) {
        window.ThreadsSync.pushThread(thread).catch(() => {});
      }
      await fetchRemoteProfiles();
      renderGrid();
      if (activeView === 'thread') renderActiveThread();
      showToast(isAr ? '✓ تم حذف الملف من القائمة العامة.' : '✓ Profile deleted from the public list.');
      return true;
    } catch (err) {
      showToast((err && err.message) || 'Could not delete profile');
      return false;
    }
  }

  async function init() {
    initTheme();
    loadMyThreads();
    applyLang();
    renderFilters();

    if (el.navHomeLink) {
      el.navHomeLink.addEventListener('click', (e) => {
        e.preventDefault();
        switchView('browse');
      });
    }
    el.tabMy.addEventListener('click', () => switchView('my'));
    el.themeToggle.addEventListener('click', toggleTheme);
    el.langToggle.addEventListener('click', () => {
      lang = lang === 'ar' ? 'en' : 'ar';
      try {
        localStorage.setItem(LANG_KEY, lang);
      } catch {
        // ignore
      }
      applyLang();
      renderFilters();
      renderGrid();
      if (activeView === 'my') renderMyThreads();
      if (activeView === 'thread') renderActiveThread();
    });

    el.search.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderGrid();
    });
    if (el.countryFilter) {
      el.countryFilter.addEventListener('change', (e) => {
        countryFilter = e.target.value;
        cityFilter = 'all';
        renderFilters();
        renderGrid();
      });
    }
    if (el.cityFilter) {
      el.cityFilter.addEventListener('change', (e) => {
        cityFilter = e.target.value;
        renderGrid();
      });
    }

    const openCreate = () => {
      el.createModal.hidden = false;
      requestAnimationFrame(() => el.cName.focus());
    };
    el.addProfileBtn.addEventListener('click', openCreate);
    el.myAddBtn.addEventListener('click', openCreate);
    el.createCloseBtn.addEventListener('click', () => (el.createModal.hidden = true));
    el.createCancelBtn.addEventListener('click', () => (el.createModal.hidden = true));
    el.createModal.addEventListener('click', (e) => {
      if (e.target === el.createModal) el.createModal.hidden = true;
    });
    el.createForm.addEventListener('submit', handleCreateSubmit);
    if (el.cCountry) {
      el.cCountry.addEventListener('change', (e) => updateCitySelect(e.target.value));
    }

    if (el.myIdBtn) {
      el.myIdBtn.addEventListener('click', async () => {
        pendingIdentityCallback = null;
        let existing = await loadStoredIdentity();
        if (!existing) {
          existing = await window.ThreadsCrypto.generateSigningIdentity('Coordinator', '');
          await saveIdentity(existing);
        }
        const dev = await getDeviceSummary();
        const isAr = lang === 'ar';
        el.idName.value = existing.displayName === 'Coordinator' ? '' : existing.displayName || '';
        el.idRole.value = existing.role || '';
        if (el.idFpBox && el.idFpCode) {
          el.idFpCode.textContent = existing.fingerprint;
          if (el.idFpLbl) el.idFpLbl.textContent = isAr ? 'المفتاح العام (12 خانة):' : 'Public ID (12-char):';
          if (el.idDeviceInfo) {
            el.idDeviceInfo.textContent = isAr ? `الجهاز: ${dev.label}` : `Device: ${dev.label}`;
          }
          if (el.idCopyBtn) {
            el.idCopyBtn.textContent = isAr ? 'نسخ المفتاح العام ومعلومات الجهاز' : 'Copy Public ID & Device Info';
          }
          el.idFpBox.hidden = false;
        }
        el.idModal.hidden = false;
      });
    }
    if (el.idCopyBtn) {
      el.idCopyBtn.addEventListener('click', async () => {
        const fp = (el.idFpCode && el.idFpCode.textContent.trim()) || '';
        if (!fp) return;
        const dev = await getDeviceSummary();
        const nameVal = (el.idName && el.idName.value.trim()) || '';
        const roleVal = (el.idRole && el.idRole.value.trim()) || '';
        const voucherObj = {
          fingerprint: fp.toLowerCase(),
          name: nameVal,
          role: roleVal,
          region: '',
          device: dev.model,
          os: dev.os,
          browser: dev.browser,
          verifiedBy: '',
          publicProofUrl: '',
          verifiedAt: new Date().toISOString().slice(0, 10),
        };
        const copyBlock = JSON.stringify(voucherObj, null, 2);
        try {
          await navigator.clipboard.writeText(copyBlock);
          showToast(
            lang === 'ar'
              ? `✓ تم نسخ بيانات الموثّق (${dev.model})`
              : `✓ Copied voucher JSON (${dev.model})`
          );
        } catch {
          window.prompt(lang === 'ar' ? 'انسخ المعلومات:' : 'Copy JSON:', copyBlock);
        }
      });
    }
    el.idCloseBtn.addEventListener('click', () => (el.idModal.hidden = true));
    el.idCancelBtn.addEventListener('click', () => (el.idModal.hidden = true));
    el.idForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = el.idName.value.trim();
      const role = el.idRole.value.trim();
      if (!name) return;
      let existing = await loadStoredIdentity();
      if (!existing) {
        existing = await window.ThreadsCrypto.generateSigningIdentity(name, role);
      } else {
        existing = { ...existing, displayName: name, role };
      }
      await saveIdentity(existing);
      el.idModal.hidden = true;
      const cb = pendingIdentityCallback;
      pendingIdentityCallback = null;
      if (cb) await cb(existing);
    });

    el.threadBackBtn.addEventListener('click', () => switchView(prevListView));
    el.threadVerifyBtn.addEventListener('click', handleConfirmSign);
    el.threadComposer.addEventListener('submit', handleSendMessage);
    el.threadDeleteBtn.addEventListener('click', async () => {
      const th = getActiveThread();
      if (!th) return;
      const isAr = lang === 'ar';
      const myId = await loadStoredIdentity();
      const myFp = myId ? myId.fingerprint : '';
      const waliFp = th.isMatchChat
        ? th.waliFingerprint || ''
        : (th.introMeta && th.introMeta.waliFingerprint) || '';
      const ownerFp = th.isMatchChat
        ? th.ownerFingerprint || ''
        : (th.messages[0] && th.messages[0].author && th.messages[0].author.fingerprint) || '';
      const isFamilyMember = Boolean(myFp && ((waliFp && myFp === waliFp) || (ownerFp && myFp === ownerFp)));
      if (!th.closedByWali && !th.coordinatorSnapshotOnly && (waliFp || th.isMatchChat) && !isFamilyMember) {
        showToast(isAr ? 'فقط صاحب الملف أو الولي يمكنه إغلاق هذه المحادثة.' : 'Only the Person or Wali can close this chat.');
        return;
      }
      const promptMsg = th.listedOnBoard && th.deleteToken
        ? isAr
          ? `إلغاء نشر "${th.title}" من القائمة العامة وإغلاقه؟`
          : `Unlist "${th.title}" from Browse and close it?`
        : th.isMatchChat && !th.closedByWali
          ? isAr
            ? `إغلاق المحادثة الثلاثية "${th.title}" للجميع؟ (يحتفظ كل طرف بنسخة محلية للقراءة فقط)`
            : `Close 3-person chat "${th.title}" for all 3 parties? (Each person keeps a read-only local snapshot.)`
          : isAr
            ? `إزالة النسخة المحلية من "${th.title}" من هذا الجهاز؟`
            : `Remove local snapshot of "${th.title}" from this device?`;
      if (!window.confirm(promptMsg)) return;

      // Notify all participants when the Person or Wali closes a synced thread
      if (th.sync && !th.coordinatorSnapshotOnly && !th.closedByWali && myId) {
        const closerRole = myFp === waliFp ? (isAr ? `الولي (${myId.displayName})` : `Wali (${myId.displayName})`) : myId.displayName;
        try {
          const closeNode = await window.ThreadsChain.createSignedNode({
            thread: th,
            identity: myId,
            text: isAr
              ? `🔒 تم إغلاق هذه المحادثة من قِبل ${closerRole} — نسخة محلية للقراءة فقط.`
              : `🔒 This chat was closed by ${closerRole} — read-only local snapshot.`,
            attachments: [],
            kind: 'system',
            id: createId(),
          });
          th.messages.push(closeNode);
          th.closedByWali = true;
          th.closedByWaliName = closerRole;
          th.updatedAt = closeNode.createdAt;
          await window.ThreadsSync.pushThread(th);
        } catch {
          // ignore offline
        }
      }

      if (th.listedOnBoard && th.deleteToken) {
        await handleUnlistProfile(th, { skipConfirm: true });
      }
      myThreads = myThreads.filter((x) => x.id !== th.id);
      activeThreadId = null;
      saveMyThreads();
      switchView('my');
    });

    el.inquiryCloseBtn.addEventListener('click', () => (el.inquiryModal.hidden = true));
    el.inquiryCancelBtn.addEventListener('click', () => (el.inquiryModal.hidden = true));
    el.inquiryModal.addEventListener('click', (e) => {
      if (e.target === el.inquiryModal) el.inquiryModal.hidden = true;
    });
    el.inquiryForm.addEventListener('submit', handleInquirySubmit);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        el.createModal.hidden = true;
        el.idModal.hidden = true;
        el.inquiryModal.hidden = true;
      }
    });

    window.addEventListener('hashchange', applyRouteFromHash);
    window.addEventListener('popstate', applyRouteFromHash);

    // Register Service Worker so Android Chrome installs as a real App Tray WebAPK
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const forceInstallPrompt = new URLSearchParams(window.location.search).get('install') === '1';
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent || '');

    const showInstallBanner = () => {
      if (isStandalone || !el.installBanner) return;
      const isAr = lang === 'ar';
      el.installTitle.textContent = isAr ? 'تثبيت تطبيق التعارف العائلي' : 'Install Family Introductions';
      if (deferredInstallPrompt) {
        el.installDesc.textContent = isAr
          ? 'أضفه مباشرةً إلى قائمة التطبيقات والشاشة الرئيسية بضغطة واحدة.'
          : 'Add directly to your App Tray & Home Screen in one tap.';
        el.installNowBtn.textContent = isAr ? 'تثبيت التطبيق' : 'Install App';
        el.installNowBtn.hidden = false;
      } else if (isIos) {
        el.installDesc.textContent = isAr
          ? 'في سفاري: اضغط زر المشاركة (⬆️) بالأسفل ثم اختر «إضافة إلى الشاشة الرئيسية».'
          : 'In Safari: tap Share (⬆️) at the bottom, then tap "Add to Home Screen".';
        el.installNowBtn.hidden = true;
      } else {
        el.installDesc.textContent = isAr
          ? 'افتح قائمة المتصفح (⋮) واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'
          : 'Open browser menu (⋮) and tap "Install app" or "Add to Home screen".';
        el.installNowBtn.hidden = true;
      }
      el.installBanner.hidden = false;
    };

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (forceInstallPrompt || /android|mobile/i.test(navigator.userAgent || '')) {
        showInstallBanner();
      }
    });

    if (forceInstallPrompt && !isStandalone) {
      showInstallBanner();
    }

    if (el.installNowBtn) {
      el.installNowBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice.catch(() => null);
        deferredInstallPrompt = null;
        if (choice && choice.outcome === 'accepted') {
          el.installBanner.hidden = true;
          showToast(lang === 'ar' ? '✓ جارٍ التثبيت في قائمة التطبيقات!' : '✓ Installing to your App Tray!');
        }
      });
    }
    if (el.installDismissBtn) {
      el.installDismissBtn.addEventListener('click', () => (el.installBanner.hidden = true));
    }

    await fetchRemoteProfiles();
    renderFilters();
    renderGrid();
    await applyRouteFromHash();
    pollSyncedThreads();
    syncTimer = setInterval(pollSyncedThreads, 8000);
  }

  init();
})();
