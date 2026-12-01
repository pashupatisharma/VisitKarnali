import { Injectable, Pipe, PipeTransform, inject, signal } from '@angular/core';

export type Lang = 'en' | 'ne';

const ne: Record<string, string> = {
  // Navigation
  'nav.home': 'गृहपृष्ठ',
  'nav.destinations': 'गन्तव्यहरू',
  'nav.homestays': 'होमस्टे',
  'nav.events': 'कार्यक्रमहरू',
  'nav.gallery': 'ग्यालरी',
  'nav.map': 'नक्सा',
  'nav.travelInfo': 'यात्रा जानकारी',
  'nav.news': 'समाचार',
  'nav.about': 'हाम्रो बारेमा',
  'nav.contact': 'सम्पर्क',
  'nav.login': 'लगइन',
  'nav.register': 'दर्ता',
  'nav.logout': 'लगआउट',
  'nav.myAccount': 'मेरो खाता',
  'nav.dashboard': 'ड्यासबोर्ड',
  'nav.religiousSites': 'धार्मिक स्थलहरू',
  'nav.historicalSites': 'ऐतिहासिक स्थलहरू',
  'nav.festivals': 'चाडपर्वहरू',
  'nav.videos': 'भिडियो ग्यालरी',
  'nav.packages': 'पर्यटन प्याकेज',
  'nav.bookingStatus': 'बुकिङ स्थिति',
  'nav.complaint': 'गुनासो',
  'nav.downloads': 'डाउनलोड',
  // Home
  'home.heroTitle': 'कर्णालीको सुन्दरता पत्ता लगाउनुहोस्',
  'home.heroSubtitle': 'सम्पदा • संस्कृति • प्रकृति • साहसिक',
  'home.searchPlaceholder': 'गन्तव्य, होमस्टे वा कार्यक्रम खोज्नुहोस्',
  'home.explore': 'अन्वेषण गर्नुहोस्',
  'home.featuredDestinations': 'विशेष गन्तव्यहरू',
  'home.featuredHomestays': 'विशेष होमस्टेहरू',
  'home.upcomingEvents': 'आगामी कार्यक्रमहरू',
  'home.localCuisine': 'स्थानीय परिकार',
  'home.photoGallery': 'फोटो ग्यालरी',
  'home.videoGallery': 'भिडियो ग्यालरी',
  'home.statistics': 'पर्यटन तथ्याङ्क',
  'home.latestNews': 'ताजा समाचार तथा सूचना',
  'stats.destinations': 'गन्तव्य',
  'stats.homestays': 'होमस्टे',
  'stats.rooms': 'कोठा',
  'stats.events': 'आगामी कार्यक्रम',
  'stats.visitors': 'यस वर्षका आगन्तुक',
  'stats.guests': 'आतिथ्य पाएका पाहुना',
  // Common
  'common.viewDetails': 'विवरण हेर्नुहोस्',
  'common.viewAll': 'सबै हेर्नुहोस्',
  'common.search': 'खोज्नुहोस्',
  'common.all': 'सबै',
  'common.loading': 'लोड हुँदैछ...',
  'common.noResults': 'कुनै नतिजा फेला परेन।',
  'common.submit': 'पेश गर्नुहोस्',
  'common.cancel': 'रद्द गर्नुहोस्',
  'common.save': 'सुरक्षित गर्नुहोस्',
  'common.back': 'पछाडि',
  'common.share': 'सेयर गर्नुहोस्',
  'common.perNight': 'प्रति रात',
  'common.from': 'देखि',
  'common.location': 'स्थान',
  'common.description': 'विवरण',
  'common.contact': 'सम्पर्क',
  'common.address': 'ठेगाना',
  'common.phone': 'फोन',
  'common.email': 'इमेल',
  'common.name': 'नाम',
  'common.message': 'सन्देश',
  'common.subject': 'विषय',
  'common.category': 'वर्ग',
  'common.date': 'मिति',
  'common.status': 'स्थिति',
  'common.reviews': 'समीक्षाहरू',
  'common.rating': 'मूल्याङ्कन',
  'common.facilities': 'सुविधाहरू',
  'common.map': 'नक्सा',
  'common.photos': 'फोटोहरू',
  'common.videos': 'भिडियोहरू',
  'common.guests': 'पाहुना',
  'common.nights': 'रात',
  'common.total': 'जम्मा',
  'common.price': 'मूल्य',
  'common.capacity': 'क्षमता',
  'common.nearby': 'नजिकैका',
  'common.directions': 'बाटो देखाउनुहोस्',
  'common.previous': 'अघिल्लो',
  'common.next': 'अर्को',
  // Destination
  'dest.history': 'इतिहास',
  'dest.religious': 'धार्मिक महत्त्व',
  'dest.cultural': 'सांस्कृतिक महत्त्व',
  'dest.transport': 'यातायात',
  'dest.openingHours': 'खुल्ने समय',
  'dest.entryFee': 'प्रवेश शुल्क',
  'dest.nearbyAttractions': 'नजिकैका आकर्षणहरू',
  'dest.nearbyHomestays': 'नजिकैका होमस्टेहरू',
  // Homestay
  'hs.owner': 'सञ्चालक',
  'hs.rooms': 'उपलब्ध कोठाहरू',
  'hs.availability': 'उपलब्धता क्यालेन्डर',
  'hs.bookNow': 'अहिले बुक गर्नुहोस्',
  'hs.houseRules': 'घर नियमहरू',
  'hs.checkIn': 'चेक-इन',
  'hs.checkOut': 'चेक-आउट',
  'hs.minRating': 'न्यूनतम मूल्याङ्कन',
  'hs.priceRange': 'मूल्य दायरा',
  'hs.sendInquiry': 'सोधपुछ पठाउनुहोस्',
  'booking.title': 'होमस्टे बुकिङ',
  'booking.guestName': 'पाहुनाको नाम',
  'booking.nationality': 'राष्ट्रियता',
  'booking.special': 'विशेष अनुरोध',
  'booking.submitted': 'तपाईंको बुकिङ अनुरोध पेश भयो',
  'booking.accessCode': 'पहुँच कोड',
  'booking.number': 'बुकिङ नम्बर',
  'booking.lookup': 'बुकिङ खोज्नुहोस्',
  'booking.review': 'समीक्षा लेख्नुहोस्',
  // Complaint
  'complaint.submit': 'गुनासो दर्ता गर्नुहोस्',
  'complaint.track': 'गुनासो ट्र्याक गर्नुहोस्',
  'complaint.trackingNumber': 'ट्र्याकिङ नम्बर',
  // Footer
  'footer.quickLinks': 'छिटो लिङ्कहरू',
  'footer.contactUs': 'हामीलाई सम्पर्क गर्नुहोस्',
  'footer.followUs': 'हामीलाई पछ्याउनुहोस्',
  'footer.privacy': 'गोपनीयता नीति',
  'footer.terms': 'नियम तथा सर्तहरू',
  'footer.rights': 'सर्वाधिकार सुरक्षित।',
  'footer.emergency': 'आपतकालीन सम्पर्क',
  'footer.explore': 'अन्वेषण',
  'footer.photoCredits': 'तस्बिर श्रेय',
  'footer.listHomestay': 'आफ्नो होमस्टे दर्ता गर्नुहोस्',
  'footer.planEyebrow': 'यात्राको योजना',
  'footer.planTitle': 'कर्णालीमा तपाईंको अर्को यात्रा पर्खिरहेको छ',
  'footer.planText': 'स्थानीय होमस्टेमा बस्नुहोस्, हिमाली ताल र सम्पदा घुम्नुहोस् र कर्णालीको संस्कृति अनुभव गर्नुहोस्।',
  'footer.about': 'कर्णाली प्रदेशको आधिकारिक पर्यटन तथा होमस्टे बुकिङ पोर्टल।',
  // Home (redesign)
  'home.bookStay': 'होमस्टे बुक गर्नुहोस्',
  'home.eyebrow': 'कर्णाली प्रदेश · नेपाल',
  'home.destinationsLead': 'हिमाली ताल, ऐतिहासिक स्थल र प्राकृतिक सौन्दर्य — कर्णालीका उत्कृष्ट गन्तव्यहरू।',
  'home.homestaysLead': 'नगरपालिकाबाट प्रमाणित घरहरूमा स्थानीय परिवारसँग बस्नुहोस्।',
  'home.eventsLead': 'चाडपर्व, मेला र सांस्कृतिक कार्यक्रमहरूमा सहभागी हुनुहोस्।',
  'home.galleryLead': 'कर्णालीका क्षणहरू — तस्बिर र भिडियोमा।',
  'home.whyEyebrow': 'किन कर्णाली?',
  'home.whyTitle': 'इतिहास, आस्था र आतिथ्यको भूमि',
  'why.heritage': 'प्राचीन सम्पदा',
  'why.heritageText': 'सुर्खेतको काक्रेविहार र डोल्पाका पुराना गुम्बाहरूको भ्रमण गर्नुहोस्।',
  'why.homestay': 'प्रामाणिक होमस्टे',
  'why.homestayText': 'स्थानीय परिवारको न्यानो आतिथ्य र घरेलु खाना।',
  'why.culture': 'जीवन्त संस्कृति',
  'why.cultureText': 'चाडपर्व, मेला र परम्परागत कला-संस्कृति।',
  'why.nature': 'हिमाली प्रकृति',
  'why.natureText': 'रारा ताल, शे-फोक्सुण्डो र कर्णाली नदी।',
  'home.ownerEyebrow': 'होमस्टे सञ्चालकहरूका लागि',
  'home.ownerTitle': 'आफ्नो घरलाई पर्यटकसम्म पुर्‍याउनुहोस्',
  'home.ownerText': 'नगरपालिकाको आधिकारिक पोर्टलमा निःशुल्क दर्ता गर्नुहोस्, बुकिङ व्यवस्थापन गर्नुहोस् र पाहुनाको समीक्षा पाउनुहोस्।',
  'home.ownerBtn': 'होमस्टे दर्ता गर्नुहोस्',
  'home.verified': 'प्रमाणित',
  'home.from': 'देखि',
};

const en: Record<string, string> = {
  'nav.home': 'Home', 'nav.destinations': 'Destinations', 'nav.homestays': 'Homestays', 'nav.events': 'Events',
  'nav.gallery': 'Gallery', 'nav.map': 'Map', 'nav.travelInfo': 'Travel Info', 'nav.news': 'News', 'nav.about': 'About',
  'nav.contact': 'Contact', 'nav.login': 'Login', 'nav.register': 'Register', 'nav.logout': 'Logout',
  'nav.myAccount': 'My Account', 'nav.dashboard': 'Dashboard', 'nav.religiousSites': 'Religious Sites',
  'nav.historicalSites': 'Historical Sites', 'nav.festivals': 'Festivals', 'nav.videos': 'Video Gallery',
  'nav.packages': 'Tour Packages', 'nav.bookingStatus': 'Booking Status', 'nav.complaint': 'Complaints', 'nav.downloads': 'Downloads',
  'home.heroTitle': 'Discover the Beauty of Karnali', 'home.heroSubtitle': 'Heritage • Culture • Nature • Adventure',
  'home.searchPlaceholder': 'Search destinations, homestays or events', 'home.explore': 'Explore Now',
  'home.featuredDestinations': 'Featured Destinations', 'home.featuredHomestays': 'Featured Homestays',
  'home.upcomingEvents': 'Upcoming Events', 'home.localCuisine': 'Local Cuisine & Handicrafts', 'home.photoGallery': 'Photo Gallery',
  'home.videoGallery': 'Video Gallery', 'home.statistics': 'Tourism Statistics', 'home.latestNews': 'Latest News & Notices',
  'stats.destinations': 'Destinations', 'stats.homestays': 'Homestays', 'stats.rooms': 'Rooms', 'stats.events': 'Upcoming Events',
  'stats.visitors': 'Visitors this year', 'stats.guests': 'Guests hosted',
  'common.viewDetails': 'View Details', 'common.viewAll': 'View all', 'common.search': 'Search', 'common.all': 'All',
  'common.loading': 'Loading...', 'common.noResults': 'No results found.', 'common.submit': 'Submit', 'common.cancel': 'Cancel',
  'common.save': 'Save', 'common.back': 'Back', 'common.share': 'Share', 'common.perNight': 'per night', 'common.from': 'from',
  'common.location': 'Location', 'common.description': 'Description', 'common.contact': 'Contact', 'common.address': 'Address',
  'common.phone': 'Phone', 'common.email': 'Email', 'common.name': 'Name', 'common.message': 'Message', 'common.subject': 'Subject',
  'common.category': 'Category', 'common.date': 'Date', 'common.status': 'Status', 'common.reviews': 'Reviews',
  'common.rating': 'Rating', 'common.facilities': 'Facilities', 'common.map': 'Map', 'common.photos': 'Photos',
  'common.videos': 'Videos', 'common.guests': 'Guests', 'common.nights': 'nights', 'common.total': 'Total', 'common.price': 'Price',
  'common.capacity': 'Capacity', 'common.nearby': 'Nearby', 'common.directions': 'Get directions', 'common.previous': 'Previous', 'common.next': 'Next',
  'dest.history': 'History', 'dest.religious': 'Religious Importance', 'dest.cultural': 'Cultural Significance',
  'dest.transport': 'Transportation', 'dest.openingHours': 'Opening hours', 'dest.entryFee': 'Entry fee',
  'dest.nearbyAttractions': 'Nearby Attractions', 'dest.nearbyHomestays': 'Nearby Homestays',
  'hs.owner': 'Hosted by', 'hs.rooms': 'Available Rooms', 'hs.availability': 'Availability Calendar', 'hs.bookNow': 'Book Now',
  'hs.houseRules': 'House rules', 'hs.checkIn': 'Check-in', 'hs.checkOut': 'Check-out', 'hs.minRating': 'Minimum rating',
  'hs.priceRange': 'Price range', 'hs.sendInquiry': 'Send inquiry',
  'booking.title': 'Book a Homestay', 'booking.guestName': 'Guest name', 'booking.nationality': 'Nationality',
  'booking.special': 'Special requests', 'booking.submitted': 'Your booking request has been submitted',
  'booking.accessCode': 'Access code', 'booking.number': 'Booking number', 'booking.lookup': 'Find booking', 'booking.review': 'Write a review',
  'complaint.submit': 'Register a Complaint', 'complaint.track': 'Track a Complaint', 'complaint.trackingNumber': 'Tracking number',
  'footer.quickLinks': 'Quick Links', 'footer.contactUs': 'Contact Us', 'footer.followUs': 'Follow Us', 'footer.privacy': 'Privacy Policy',
  'footer.terms': 'Terms & Conditions', 'footer.rights': 'All Rights Reserved.', 'footer.emergency': 'Emergency Contacts',
  'footer.explore': 'Explore', 'footer.photoCredits': 'Photo credits', 'footer.listHomestay': 'List your homestay', 'footer.planEyebrow': 'Plan your trip',
  'footer.planTitle': 'Your next journey starts in Karnali',
  'footer.planText': 'Stay with local families, explore Himalayan lakes and heritage, and experience the culture of Karnali.',
  'footer.about': 'The official tourism and homestay booking portal of Karnali Province.',
  'home.bookStay': 'Book a Stay', 'home.eyebrow': 'Karnali Province · Nepal',
  'home.destinationsLead': 'Himalayan lakes, historic sites and natural beauty — the best places to visit in Karnali.',
  'home.homestaysLead': 'Stay with local families in municipality-verified homes.',
  'home.eventsLead': 'Join festivals, fairs and cultural celebrations throughout the year.',
  'home.galleryLead': 'Moments from Karnali, in pictures and video.',
  'home.whyEyebrow': 'Why Karnali?', 'home.whyTitle': 'A land of history, faith and hospitality',
  'why.heritage': 'Ancient heritage', 'why.heritageText': 'Visit the Kakrebihar temple ruins in Surkhet and the old monasteries of Dolpa.',
  'why.homestay': 'Authentic homestays', 'why.homestayText': 'Warm hospitality and home-cooked meals with local families.',
  'why.culture': 'Living culture', 'why.cultureText': 'Festivals, fairs and traditional arts all year round.',
  'why.nature': 'Himalayan nature', 'why.natureText': 'Rara Lake, Shey Phoksundo and the wild Karnali River.',
  'home.ownerEyebrow': 'For homestay owners', 'home.ownerTitle': 'Open your home to travellers',
  'home.ownerText': 'Register for free on the official municipality portal, manage bookings and collect guest reviews.',
  'home.ownerBtn': 'Register your homestay', 'home.verified': 'Verified', 'home.from': 'from',
};

@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly lang = signal<Lang>(this.initial());

  setLang(lang: Lang) {
    this.lang.set(lang);
    document.documentElement.lang = lang;
    try { localStorage.setItem('rt.lang', lang); } catch { /* ignore */ }
  }

  toggle() {
    this.setLang(this.lang() === 'en' ? 'ne' : 'en');
  }

  t(key: string): string {
    const dict = this.lang() === 'ne' ? ne : en;
    return dict[key] ?? en[key] ?? key;
  }

  /** Picks the Nepali variant of a bilingual field when Nepali is active and it has a value. */
  pick(english?: string | null, nepali?: string | null): string {
    return (this.lang() === 'ne' && nepali) ? nepali : (english ?? '');
  }

  private initial(): Lang {
    try { return (localStorage.getItem('rt.lang') as Lang) || 'en'; } catch { return 'en'; }
  }
}

/** {{ 'nav.home' | t }} – impure so it re-evaluates when the language signal changes. */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  private i18n = inject(I18nService);
  transform(key: string): string {
    return this.i18n.t(key);
  }
}

/** {{ english | bi: nepali }} – bilingual field selection. */
@Pipe({ name: 'bi', pure: false })
export class BilingualPipe implements PipeTransform {
  private i18n = inject(I18nService);
  transform(english?: string | null, nepali?: string | null): string {
    return this.i18n.pick(english, nepali);
  }
}
