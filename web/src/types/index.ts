export type PropertyType = 'apartment' | 'house' | 'villa' | 'land' | 'orr_plot' | 'commercial'
export type ListingType = 'sale' | 'lease'
export type PropertyStatus = 'active' | 'pending' | 'sold' | 'leased'
export type PropertyCondition = 'new' | 'resale'

export interface Property {
  id: string
  title: string
  description: string
  type: PropertyType
  listing_type: ListingType
  status: PropertyStatus
  price: number
  price_unit: 'total' | 'sqft' | 'month'
  size: number
  address: string
  city: string
  state: string
  zip: string
  latitude: number
  longitude: number
  images: string[]
  /** Map of image URL to a CSS object-position, e.g. "50% 30%". Missing = centre. */
  image_positions?: Record<string, string>
  features: string[]
  parking_spaces?: number
  year_built?: number
  contact_phone?: string
  agent_phone?: string
  property_condition?: PropertyCondition
  bhk?: string
  /** Manual boost: higher sorts first. 0 = normal. */
  priority?: number
  user_id: string
  created_at: string
  updated_at: string
}

export interface Inquiry {
  id: string
  property_id: string
  user_id: string | null
  message: string
  phone?: string
  type: 'message' | 'call'
  status: 'pending' | 'replied' | 'closed'
  created_at: string
}
