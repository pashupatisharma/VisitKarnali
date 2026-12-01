/** Declarative configuration for simple admin CRUD screens. */
export interface CrudField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'html' | 'number' | 'select' | 'checkbox' | 'date' | 'datetime' | 'image' | 'numberList';
  options?: string[];
  required?: boolean;
  col?: number;
  default?: unknown;
  hint?: string;
}

export interface CrudColumn {
  key: string;
  label: string;
  type?: 'text' | 'status' | 'image' | 'bool' | 'npr' | 'date';
}

export interface CrudConfig {
  title: string;
  icon: string;
  /** List endpoint (management view). */
  listUrl: string;
  /** Base URL for POST (create), PUT {base}/{id} and DELETE {base}/{id}. */
  baseUrl: string;
  paged: boolean;
  searchable?: boolean;
  columns: CrudColumn[];
  fields: CrudField[];
  uploadFolder: string;
  publicLink?: string;
}

const STATUS = ['Draft', 'PendingApproval', 'Published', 'Rejected', 'Archived'];

export const CRUD_CONFIGS: Record<string, CrudConfig> = {
  packages: {
    title: 'Tour Packages', icon: 'bi-suitcase-lg', listUrl: '/api/tourism/manage/packages', baseUrl: '/api/tourism/packages',
    paged: true, searchable: true, uploadFolder: 'packages', publicLink: '/packages',
    columns: [
      { key: 'coverImage', label: '', type: 'image' }, { key: 'titleEnglish', label: 'Title' }, { key: 'durationDays', label: 'Days' },
      { key: 'price', label: 'Price', type: 'npr' }, { key: 'isFeatured', label: 'Featured', type: 'bool' }, { key: 'status', label: 'Status', type: 'status' }
    ],
    fields: [
      { key: 'titleEnglish', label: 'Title (English)', type: 'text', required: true, col: 6 },
      { key: 'titleNepali', label: 'Title (Nepali)', type: 'text', col: 6 },
      { key: 'durationDays', label: 'Duration (days)', type: 'number', required: true, col: 3, default: 1 },
      { key: 'price', label: 'Price (NPR)', type: 'number', col: 3 },
      { key: 'status', label: 'Status', type: 'select', options: STATUS, col: 3, default: 'Draft' },
      { key: 'isFeatured', label: 'Featured', type: 'checkbox', col: 3 },
      { key: 'description', label: 'Description (English)', type: 'html', col: 6 },
      { key: 'descriptionNepali', label: 'Description (Nepali)', type: 'html', col: 6 },
      { key: 'itinerary', label: 'Itinerary', type: 'html', col: 12 },
      { key: 'inclusions', label: 'Inclusions', type: 'html', col: 6 },
      { key: 'exclusions', label: 'Exclusions', type: 'html', col: 6 },
      { key: 'destinationIds', label: 'Destination IDs', type: 'numberList', col: 6, hint: 'Comma-separated destination IDs' },
      { key: 'contactInfo', label: 'Contact info', type: 'text', col: 6 },
      { key: 'coverImage', label: 'Cover image', type: 'image', col: 12 },
    ]
  },
  products: {
    title: 'Local Cuisine & Handicrafts', icon: 'bi-basket', listUrl: '/api/tourism/manage/products', baseUrl: '/api/tourism/products',
    paged: false, uploadFolder: 'products', publicLink: '/travel-info',
    columns: [
      { key: 'image', label: '', type: 'image' }, { key: 'nameEnglish', label: 'Name' }, { key: 'type', label: 'Type' },
      { key: 'displayOrder', label: 'Order' }, { key: 'status', label: 'Status', type: 'status' }
    ],
    fields: [
      { key: 'type', label: 'Type', type: 'select', options: ['Cuisine', 'Handicraft'], col: 4, default: 'Cuisine' },
      { key: 'nameEnglish', label: 'Name (English)', type: 'text', required: true, col: 4 },
      { key: 'nameNepali', label: 'Name (Nepali)', type: 'text', col: 4 },
      { key: 'description', label: 'Description (English)', type: 'html', col: 6 },
      { key: 'descriptionNepali', label: 'Description (Nepali)', type: 'html', col: 6 },
      { key: 'whereToFind', label: 'Where to find', type: 'text', col: 6 },
      { key: 'displayOrder', label: 'Display order', type: 'number', col: 3, default: 0 },
      { key: 'status', label: 'Status', type: 'select', options: STATUS, col: 3, default: 'Published' },
      { key: 'image', label: 'Image', type: 'image', col: 12 },
    ]
  },
  transport: {
    title: 'Transportation Information', icon: 'bi-bus-front', listUrl: '/api/tourism/manage/transport', baseUrl: '/api/tourism/transport',
    paged: false, uploadFolder: 'transport', publicLink: '/travel-info',
    columns: [{ key: 'title', label: 'Title' }, { key: 'mode', label: 'Mode' }, { key: 'route', label: 'Route' }, { key: 'fare', label: 'Fare' }, { key: 'isActive', label: 'Active', type: 'bool' }],
    fields: [
      { key: 'mode', label: 'Mode', type: 'select', options: ['Bus', 'MicroBus', 'Taxi', 'Air', 'Rickshaw', 'Bicycle', 'Other'], col: 4, default: 'Bus' },
      { key: 'title', label: 'Title', type: 'text', required: true, col: 8 },
      { key: 'route', label: 'Route', type: 'text', col: 6 },
      { key: 'schedule', label: 'Schedule', type: 'text', col: 6 },
      { key: 'fare', label: 'Fare', type: 'text', col: 4 },
      { key: 'contactNo', label: 'Contact no.', type: 'text', col: 4 },
      { key: 'displayOrder', label: 'Display order', type: 'number', col: 2, default: 0 },
      { key: 'isActive', label: 'Active', type: 'checkbox', col: 2, default: true },
      { key: 'description', label: 'Description', type: 'html', col: 12 },
    ]
  },
  emergency: {
    title: 'Emergency Contacts', icon: 'bi-telephone-plus', listUrl: '/api/tourism/manage/emergency-contacts', baseUrl: '/api/tourism/emergency-contacts',
    paged: false, uploadFolder: 'misc', publicLink: '/travel-info',
    columns: [{ key: 'name', label: 'Name' }, { key: 'category', label: 'Category' }, { key: 'phone', label: 'Phone' }, { key: 'displayOrder', label: 'Order' }, { key: 'isActive', label: 'Active', type: 'bool' }],
    fields: [
      { key: 'category', label: 'Category', type: 'select', options: ['Police', 'TouristPolice', 'Hospital', 'Ambulance', 'FireBrigade', 'Municipality', 'Other'], col: 4, default: 'Police' },
      { key: 'name', label: 'Name (English)', type: 'text', required: true, col: 4 },
      { key: 'nameNepali', label: 'Name (Nepali)', type: 'text', col: 4 },
      { key: 'phone', label: 'Phone', type: 'text', required: true, col: 4 },
      { key: 'alternatePhone', label: 'Alternate phone', type: 'text', col: 4 },
      { key: 'displayOrder', label: 'Display order', type: 'number', col: 2, default: 0 },
      { key: 'isActive', label: 'Active', type: 'checkbox', col: 2, default: true },
      { key: 'address', label: 'Address', type: 'text', col: 12 },
    ]
  },
  banners: {
    title: 'Home Page Banners', icon: 'bi-images', listUrl: '/api/banners/manage', baseUrl: '/api/banners',
    paged: false, uploadFolder: 'banners', publicLink: '/',
    columns: [
      { key: 'image', label: '', type: 'image' }, { key: 'title', label: 'Title' }, { key: 'displayOrder', label: 'Order' },
      { key: 'startDate', label: 'From', type: 'date' }, { key: 'endDate', label: 'To', type: 'date' }, { key: 'isActive', label: 'Active', type: 'bool' }
    ],
    fields: [
      { key: 'title', label: 'Title (English)', type: 'text', required: true, col: 6 },
      { key: 'titleNepali', label: 'Title (Nepali)', type: 'text', col: 6 },
      { key: 'subtitle', label: 'Subtitle', type: 'text', col: 12 },
      { key: 'linkUrl', label: 'Link URL', type: 'text', col: 6 },
      { key: 'buttonText', label: 'Button text', type: 'text', col: 3 },
      { key: 'displayOrder', label: 'Order', type: 'number', col: 3, default: 0 },
      { key: 'startDate', label: 'Show from', type: 'datetime', col: 4 },
      { key: 'endDate', label: 'Show until', type: 'datetime', col: 4 },
      { key: 'isActive', label: 'Active', type: 'checkbox', col: 4, default: true },
      { key: 'image', label: 'Banner image (wide, e.g. 1920×700)', type: 'image', required: true, col: 12 },
    ]
  }
};
