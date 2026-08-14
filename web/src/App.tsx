import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import Layout from './components/Layout'
import Home from './pages/Home'
// TODO: restore map — temporarily disabled
// import MapView from './pages/MapView'
import Listings from './pages/Listings'
import PropertyDetail from './pages/PropertyDetail'
import Auth from './pages/Auth'
import AuthCallback from './pages/AuthCallback'
import Profile from './pages/Profile'
import Saved from './pages/Saved'
import Inquiries from './pages/Inquiries'
// TODO: restore post listing — temporarily disabled
// import PostListing from './pages/PostListing'
import PaymentCallback from './pages/PaymentCallback'
import MyListings from './pages/MyListings'
import Pricing from './pages/Pricing'
import Terms from './pages/Terms'
import RefundPolicy from './pages/RefundPolicy'
import Contact from './pages/Contact'
import Assistant from './pages/Assistant'
import GetApp from './pages/GetApp'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/listings" element={<Listings />} />
            {/* TODO: restore map — temporarily disabled
            <Route path="/map" element={<MapView />} />
            */}
            {/* Old bookmarks and deep links land here while the map is off */}
            <Route path="/map" element={<Navigate to="/listings" replace />} />
            <Route path="/property/:id" element={<PropertyDetail />} />
            <Route path="/saved" element={<Saved />} />
            <Route path="/inquiries" element={<Inquiries />} />
            <Route path="/profile" element={<Profile />} />
            {/* TODO: restore post listing — temporarily disabled
            <Route path="/post-listing" element={<PostListing />} />
            */}
            {/* Old bookmarks/deep links land here while post listing is off */}
            <Route path="/post-listing" element={<Navigate to="/" replace />} />
            <Route path="/payment-callback" element={<PaymentCallback />} />
            <Route path="/my-listings" element={<MyListings />} />
            <Route path="/pricing" element={<Pricing />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/refund-policy" element={<RefundPolicy />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/app" element={<GetApp />} />
            <Route path="/assistant" element={<Assistant />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
