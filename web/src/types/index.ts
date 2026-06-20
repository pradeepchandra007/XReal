export type PropertyType = 'apartment' | 'house' | 'villa' | 'land'
export type ListingType = 'sale' | 'lease'
export type PropertyStatus = 'active' | 'pending' | 'sold' | 'leased'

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
  features: string[]
  parking_spaces?: number
  year_built?: number
  agent_id: string
  agent?: Agent
  created_at: string
  updated_at: string
}

export interface Agent {
  id: string
  name: string
  email: string
  phone: string
  avatar?: string
  company: string
  bio?: string
}

export interface Inquiry {
  id: string
  property_id: string
  user_id: string | null
  agent_id: string | null
  message: string
  phone?: string
  type: 'message' | 'call'
  status: 'pending' | 'replied' | 'closed'
  created_at: string
}
