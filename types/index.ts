export type PropertyType = 'apartment' | 'house' | 'villa' | 'land';
export type ListingType = 'sale' | 'lease';
export type PropertyStatus = 'active' | 'pending' | 'sold' | 'leased';

export interface Property {
  id: string;
  title: string;
  description: string;
  type: PropertyType;
  listingType: ListingType;
  status: PropertyStatus;
  price: number;          // USD — sale price or annual lease rate
  priceUnit: 'total' | 'sqft' | 'month';
  size: number;           // square feet
  address: string;
  city: string;
  state: string;
  zip: string;
  latitude: number;
  longitude: number;
  images: string[];       // Supabase Storage URLs
  features: string[];
  parkingSpaces?: number;
  yearBuilt?: number;
  zoning?: string;
  agentId: string;
  agent?: Agent;
  createdAt: string;
  updatedAt: string;
}

export interface Agent {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  avatar?: string;
  company: string;
  bio?: string;
  licenseNumber: string;
  propertiesCount?: number;
}

export interface User {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  savedProperties: string[];
  role: 'buyer' | 'agent' | 'admin';
  createdAt: string;
}

export interface Inquiry {
  id: string;
  propertyId: string;
  userId: string;
  agentId: string;
  message: string;
  phone?: string;
  type: 'message' | 'call';
  status: 'pending' | 'replied' | 'closed';
  createdAt: string;
}

export interface SearchFilters {
  query?: string;
  type?: PropertyType[];
  listingType?: ListingType;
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
