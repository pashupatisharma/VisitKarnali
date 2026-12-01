// Types mirroring the TourismAPI DTOs. Enums are serialised as strings by the API.

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export type ContentStatus = 'Draft' | 'PendingApproval' | 'Published' | 'Rejected' | 'Archived';
export type DestinationCategory = 'Religious' | 'Historical' | 'Cultural' | 'Archaeological' | 'Natural' | 'Adventure' | 'Recreational' | 'Other';
export type HomestayStatus = 'PendingApproval' | 'Approved' | 'Rejected' | 'Suspended';
export type RoomStatus = 'Available' | 'Unavailable';
export type BookingStatus = 'Pending' | 'Confirmed' | 'Rejected' | 'Cancelled' | 'CheckedIn' | 'Completed';
export type PaymentStatus = 'Unpaid' | 'Paid' | 'PartiallyPaid' | 'Refunded';
export type ReviewStatus = 'Pending' | 'Approved' | 'Rejected';
export type InquiryStatus = 'New' | 'Replied' | 'Closed';
export type ComplaintStatus = 'Submitted' | 'UnderReview' | 'ReturnedForClarification' | 'Rejected' | 'Assigned' | 'InProgress' | 'Resolved' | 'Closed';
export type MediaType = 'Photo' | 'Video';
export type EventType = 'Event' | 'Festival' | 'Promotion' | 'Exhibition';
export type PostType = 'News' | 'Notice' | 'Article' | 'Blog' | 'Page';

// ---------- Auth ----------
export interface UserInfo {
  id: number;
  fullName: string;
  username: string;
  email: string;
  phone?: string;
  role: string;
  roleDisplayName: string;
  permissions: string[];
  preferredLanguage: string;
  mustChangePassword: boolean;
}

export interface AuthResponse {
  accessToken: string;
  accessTokenExpiresUtc: string;
  refreshToken: string;
  refreshTokenExpiresUtc: string;
  user: UserInfo;
}

// ---------- Tourism ----------
export interface DestinationListItem {
  id: number;
  nameEnglish: string;
  nameNepali?: string;
  slug: string;
  category: DestinationCategory;
  shortDescription?: string;
  coverImage?: string;
  latitude?: number;
  longitude?: number;
  address?: string;
  isFeatured: boolean;
  viewCount: number;
  status: ContentStatus;
  createdAt: string;
}

export interface MediaDto {
  id: number;
  fileType: MediaType;
  filePath?: string;
  thumbnailPath?: string;
  videoUrl?: string;
  caption?: string;
  captionNepali?: string;
}

export interface NearbyItem {
  id: number;
  name: string;
  slug?: string;
  type: string;
  image?: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
}

export interface DestinationDetail extends Omit<DestinationListItem, 'createdAt'> {
  description?: string;
  descriptionNepali?: string;
  history?: string;
  religiousImportance?: string;
  culturalSignificance?: string;
  transportation?: string;
  contactDetails?: string;
  openingHours?: string;
  entryFee?: string;
  wardNo?: number;
  reviewRemarks?: string;
  metaTitle?: string;
  metaDescription?: string;
  createdAt: string;
  updatedAt?: string;
  photos: MediaDto[];
  videos: MediaDto[];
  nearbyAttractions: NearbyItem[];
  nearbyHomestays: NearbyItem[];
  upcomingEvents: EventListItem[];
  shareUrl: string;
}

export interface PackageDto {
  id: number;
  titleEnglish: string;
  titleNepali?: string;
  slug: string;
  description?: string;
  descriptionNepali?: string;
  durationDays: number;
  price?: number;
  inclusions?: string;
  exclusions?: string;
  itinerary?: string;
  destinationIds: number[];
  contactInfo?: string;
  coverImage?: string;
  isFeatured: boolean;
  status: ContentStatus;
}

export interface LocalProductDto {
  id: number;
  type: 'Cuisine' | 'Handicraft';
  nameEnglish: string;
  nameNepali?: string;
  description?: string;
  descriptionNepali?: string;
  whereToFind?: string;
  image?: string;
  displayOrder: number;
  status: ContentStatus;
}

export interface TransportDto {
  id: number;
  mode: string;
  title: string;
  route?: string;
  description?: string;
  schedule?: string;
  fare?: string;
  contactNo?: string;
  displayOrder: number;
  isActive: boolean;
}

export interface EmergencyContactDto {
  id: number;
  category: string;
  name: string;
  nameNepali?: string;
  phone: string;
  alternatePhone?: string;
  address?: string;
  displayOrder: number;
  isActive: boolean;
}

export interface MapMarker {
  type: 'destination' | 'homestay' | 'event';
  id: number;
  name: string;
  nameNepali?: string;
  slug?: string;
  category?: string;
  latitude: number;
  longitude: number;
  image?: string;
  extra?: string;
}

export interface SearchResultItem {
  type: string;
  id: number;
  title: string;
  titleNepali?: string;
  slug?: string;
  summary?: string;
  image?: string;
}

// ---------- Homestay ----------
export interface HomestayListItem {
  id: number;
  propertyName: string;
  propertyNameNepali?: string;
  slug: string;
  ownerName: string;
  address: string;
  municipalityWard?: number;
  coverImage?: string;
  facilities: string[];
  minPrice?: number;
  roomCount: number;
  maxCapacity: number;
  averageRating: number;
  reviewCount: number;
  latitude?: number;
  longitude?: number;
  isFeatured: boolean;
  status: HomestayStatus;
  createdAt: string;
}

export interface RoomDto {
  id: number;
  homestayId: number;
  roomName: string;
  roomType: string;
  capacity: number;
  price: number;
  facilities: string[];
  description?: string;
  image?: string;
  status: RoomStatus;
}

export interface ReviewDto {
  id: number;
  homestayId: number;
  homestayName?: string;
  reviewerName: string;
  rating: number;
  title?: string;
  comment?: string;
  status: ReviewStatus;
  ownerResponse?: string;
  createdAt: string;
}

export interface HomestayDetail {
  id: number;
  propertyName: string;
  propertyNameNepali?: string;
  slug: string;
  ownerUserId?: number;
  ownerName: string;
  contactNo: string;
  email?: string;
  address: string;
  municipalityWard?: number;
  description?: string;
  descriptionNepali?: string;
  facilities: string[];
  houseRules?: string;
  registrationNumber?: string;
  latitude?: number;
  longitude?: number;
  coverImage?: string;
  isFeatured: boolean;
  status: HomestayStatus;
  verificationRemarks?: string;
  approvedAt?: string;
  averageRating: number;
  reviewCount: number;
  viewCount: number;
  minPrice?: number;
  rooms: RoomDto[];
  photos: MediaDto[];
  videos: MediaDto[];
  recentReviews: ReviewDto[];
  ratingBreakdown: Record<string, number>;
  createdAt: string;
}

export interface BookedRange {
  bookingId?: number;
  checkIn: string;
  checkOut: string;
  status: BookingStatus;
}

export interface RoomAvailability {
  roomId: number;
  roomName: string;
  roomType: string;
  capacity: number;
  price: number;
  status: RoomStatus;
  isAvailableForRange: boolean;
  bookedRanges: BookedRange[];
}

export interface BookingDto {
  id: number;
  bookingNumber: string;
  homestayId: number;
  homestayName: string;
  homestayContact?: string;
  roomId: number;
  roomName: string;
  roomType: string;
  touristUserId?: number;
  guestName: string;
  contact: string;
  email?: string;
  nationality?: string;
  numberOfGuests: number;
  checkIn: string;
  checkOut: string;
  nights: number;
  pricePerNight: number;
  totalAmount: number;
  specialRequest?: string;
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
  paymentMethod?: string;
  paymentReference?: string;
  ownerRemarks?: string;
  alternativeSuggestion?: string;
  respondedAt?: string;
  checkedInAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  canReview: boolean;
  createdAt: string;
}

export interface BookingCreatedResponse {
  booking: BookingDto;
  accessCode: string;
}

// ---------- Events / content ----------
export interface EventListItem {
  id: number;
  eventName: string;
  eventNameNepali?: string;
  slug: string;
  eventType: EventType;
  startDate: string;
  endDate?: string;
  venue?: string;
  image?: string;
  isFeatured: boolean;
  status: ContentStatus;
}

export interface EventDetail extends EventListItem {
  destinationId?: number;
  destinationName?: string;
  description?: string;
  descriptionNepali?: string;
  latitude?: number;
  longitude?: number;
  organizer?: string;
  contactInfo?: string;
  allowRegistration: boolean;
  maxParticipants?: number;
  registeredCount: number;
  gallery: MediaDto[];
}

export interface BannerDto {
  id: number;
  title: string;
  titleNepali?: string;
  subtitle?: string;
  image: string;
  linkUrl?: string;
  buttonText?: string;
  displayOrder: number;
  startDate?: string;
  endDate?: string;
  isActive: boolean;
}

export interface GalleryItemDto {
  id: number;
  fileType: MediaType;
  filePath?: string;
  thumbnailPath?: string;
  videoUrl?: string;
  caption?: string;
  captionNepali?: string;
  displayOrder: number;
  isPublished: boolean;
  fileSize: number;
  albumId?: number;
  destinationId?: number;
  homestayId?: number;
  eventId?: number;
  createdAt: string;
}

export interface AlbumDto {
  id: number;
  name: string;
  nameNepali?: string;
  description?: string;
  coverImage?: string;
  displayOrder: number;
  isPublished: boolean;
  photoCount: number;
  videoCount: number;
}

export interface PostListItem {
  id: number;
  postType: PostType;
  title: string;
  titleNepali?: string;
  slug: string;
  summary?: string;
  image?: string;
  author?: string;
  status: ContentStatus;
  publishedAt?: string;
  isPinned: boolean;
  viewCount: number;
}

export interface PostDetail extends PostListItem {
  body?: string;
  bodyNepali?: string;
  tags: string[];
  metaTitle?: string;
  metaDescription?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface DownloadDto {
  id: number;
  title: string;
  titleNepali?: string;
  category?: string;
  filePath: string;
  originalFileName: string;
  contentType: string;
  fileSize: number;
  downloadCount: number;
  isPublished: boolean;
  createdAt: string;
}

export interface SettingDto {
  key: string;
  value?: string;
  group: string;
  isPublic: boolean;
}

// ---------- Engagement ----------
export interface InquiryDto {
  id: number;
  name: string;
  email: string;
  phone?: string;
  country?: string;
  subject: string;
  message: string;
  homestayId?: number;
  homestayName?: string;
  destinationId?: number;
  destinationName?: string;
  status: InquiryStatus;
  reply?: string;
  repliedAt?: string;
  createdAt: string;
}

export interface ComplaintUpdateDto {
  status: ComplaintStatus;
  remarks?: string;
  updatedByName?: string;
  timestampUtc: string;
}

export interface ComplaintDto {
  id: number;
  trackingNumber: string;
  citizenName: string;
  email?: string;
  phone: string;
  address?: string;
  title: string;
  description: string;
  category: string;
  priority: string;
  hasAttachment: boolean;
  latitude?: number;
  longitude?: number;
  status: ComplaintStatus;
  reviewRemarks?: string;
  assignedDepartment?: string;
  assignedToUserId?: number;
  assignedToName?: string;
  assignedAt?: string;
  resolutionDetails?: string;
  resolvedAt?: string;
  closedAt?: string;
  feedbackRating?: number;
  feedbackComment?: string;
  createdAt: string;
  timeline: ComplaintUpdateDto[];
}

export interface NotificationDto {
  id: number;
  title: string;
  message: string;
  type: string;
  link?: string;
  isRead: boolean;
  createdUtc: string;
}

// ---------- Admin ----------
export interface UserListItem {
  id: number;
  fullName: string;
  username: string;
  email: string;
  phone?: string;
  role: string;
  roleDisplayName: string;
  isActive: boolean;
  isLockedOut: boolean;
  lastLoginAt?: string;
  createdAt: string;
}

export interface RoleDto {
  id: number;
  name: string;
  displayName: string;
  description?: string;
  isSystem: boolean;
  userCount: number;
  permissions: string[];
}

export interface PermissionDto {
  id: number;
  code: string;
  name: string;
  module: string;
}

export interface LabelValue { label: string; value: number; }
export interface SeriesPoint { period: string; value: number; }
export interface CalendarEntry { date: string; type: string; title: string; referenceId?: number; }

export interface DashboardSummary {
  totalVisitors: number;
  visitorsToday: number;
  totalBookings: number;
  totalHomestays: number;
  totalDestinations: number;
  totalEvents: number;
  totalUsers: number;
  revenueThisMonth: number;
  pending: {
    homestayApprovals: number;
    bookingRequests: number;
    openComplaints: number;
    newInquiries: number;
    pendingReviews: number;
    contentAwaitingApproval: number;
  };
  recentBookings: BookingDto[];
  recentComplaints: { id: number; trackingNumber: string; title: string; status: string; priority: string; createdAt: string }[];
  bookingsLast12Months: SeriesPoint[];
  visitorsLast30Days: SeriesPoint[];
  bookingsByStatus: LabelValue[];
  destinationsByCategory: LabelValue[];
  calendar: CalendarEntry[];
}

export interface OwnerDashboard {
  homestays: number;
  rooms: number;
  pendingRequests: number;
  upcomingCheckIns: number;
  currentGuests: number;
  revenueThisMonth: number;
  averageRating: number;
  reviewCount: number;
  newInquiries: number;
  recentBookings: BookingDto[];
  calendar: CalendarEntry[];
  bookingsLast12Months: SeriesPoint[];
}

export interface PublicStats {
  destinations: number;
  homestays: number;
  rooms: number;
  upcomingEvents: number;
  visitorsThisYear: number;
  guestsHosted: number;
  averageHomestayRating: number;
}

export interface AuditLogDto {
  id: number;
  userId?: number;
  username?: string;
  action: string;
  entityName: string;
  entityId?: string;
  changes?: string;
  ipAddress?: string;
  timestampUtc: string;
}

export interface LoginHistoryDto {
  id: number;
  userId?: number;
  username: string;
  success: boolean;
  failureReason?: string;
  ipAddress?: string;
  userAgent?: string;
  timestampUtc: string;
}

export interface BackupFileInfo {
  fileName: string;
  kind: string;
  sizeBytes: number;
  createdUtc: string;
}

export interface UploadResult {
  url: string;
  thumbnailUrl?: string;
  fileName: string;
  contentType: string;
  size: number;
}

export type Lookups = Record<string, { value: number; name: string }[] | string[]>;
