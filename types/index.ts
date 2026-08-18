export type PropertyType = 'apartment' | 'house' | 'villa' | 'land' | 'orr_plot' | 'commercial';
export type ListingType = 'sale' | 'lease';
export type PropertyStatus = 'active' | 'pending' | 'sold' | 'leased';

export interface Property {
  id: string;
  title: string;
  description: string;
  type: PropertyType;
  listingType: ListingType;
  status: PropertyStatus;
  price: number;
  priceUnit: 'total' | 'sqft' | 'month';
  size: number;
  address: string;
  city: string;
  state: string;
  zip: string;
  latitude: number;
  longitude: number;
  images: string[];
  /** Map of image URL to a CSS object-position, e.g. "50% 30%". Missing = centre. */
  image_positions?: Record<string, string>;
  features: string[];
  parkingSpaces?: number;
  yearBuilt?: number;
  contactPhone?: string;
  agentPhone?: string;
  propertyCondition?: PropertyCondition;
  /** Manual boost: higher sorts first. 0 = normal. */
  priority?: number;
  userId: string;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  city?: string;
  savedProperties: string[];
  createdAt: string;
}

export interface Inquiry {
  id: string;
  propertyId: string;
  userId: string;
  message: string;
  phone?: string;
  type: 'message' | 'call';
  status: 'pending' | 'replied' | 'closed';
  createdAt: string;
}

export type PropertyCondition = 'new' | 'resale';

export interface SearchFilters {
  query?: string;
  /**
   * Multiple search terms, OR'd together ("kompally or gandipet").
   * Takes precedence over `query` when non-empty.
   */
  queries?: string[];
  type?: PropertyType[];
  listingType?: ListingType;
  /** Brand new vs resale — maps to properties.property_condition */
  condition?: PropertyCondition;
  minPrice?: number;
  maxPrice?: number;
  minSize?: number;
  maxSize?: number;
  city?: string;
  state?: string;
  radius?: number;        // miles from center
  latitude?: number;
  longitude?: number;
}
